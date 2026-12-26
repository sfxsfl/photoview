//go:build !no_face_detection

package face_detection

import (
	"log"
	"path"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// RebuildFaces searches all photos for faces again and sorts them into
// persons anew; see StartRebuild. The database changes only at the end, in
// one transaction: until then the old faces stay as they are.
func (fd *faceDetector) RebuildFaces(db *gorm.DB) error {
	// the external face service analyzes all photos again, one by one
	if fd.rec == nil {
		var photos int64
		if err := db.Model(&models.Media{}).Where("type = ? AND trashed = ?", models.MediaTypePhoto, false).Count(&photos).Error; err != nil {
			return err
		}
		if err := resetExternalAnalyses(db); err != nil {
			return err
		}
		// all photos are handed to the face service; it reports its progress
		// in its log
		updateRebuildStatus(func(s *RebuildStatus) { s.Total, s.Done = int(photos), int(photos) })
		return nil
	}

	var mediaIDs []int
	if err := db.Model(&models.Media{}).Where("type = ?", models.MediaTypePhoto).Order("id").Pluck("id", &mediaIDs).Error; err != nil {
		return errors.Wrap(err, "list photos")
	}
	updateRebuildStatus(func(s *RebuildStatus) { s.Total = len(mediaIDs) })

	// every person belongs to the owner of its photos: named persons are
	// kept per owner
	if _, err := models.SyncFaceGroupOwners(db); err != nil {
		return errors.Wrap(err, "sort persons by owner")
	}
	scopes, err := models.LoadFaceScopes(db)
	if err != nil {
		return err
	}

	oldByMedia, rejected, err := loadOldFaces(db)
	if err != nil {
		return err
	}
	// places the user said show no face
	dismissed, err := models.DismissedFaceRectangles(db)
	if err != nil {
		return errors.Wrap(err, "load dismissed faces")
	}

	// folders left out of face recognition in the folder explorer
	folders, err := models.LoadFolderSettings(db)
	if err != nil {
		return errors.Wrap(err, "load folder settings")
	}

	var faces []rebuiltFace
	var searched []int
	for i, mediaID := range mediaIDs {
		var media models.Media
		if err := db.Preload("MediaURL").First(&media, mediaID).Error; err != nil {
			// removed meanwhile
			updateRebuildStatus(func(s *RebuildStatus) { s.Done = i + 1 })
			continue
		}

		if folders.FacesExcluded(path.Dir(media.Path)) {
			updateRebuildStatus(func(s *RebuildStatus) { s.Done = i + 1 })
			continue
		}

		found, err := fd.findFaces(&media)
		if err != nil {
			log.Printf("Rebuilding faces: %s keeps its faces: %v\n", media.Path, err)
			updateRebuildStatus(func(s *RebuildStatus) { s.Done = i + 1; s.Failed++ })
			continue
		}

		found = withoutDismissed(found, dismissed[mediaID])
		faces = append(faces, matchOldFaces(mediaID, scopes.ForAlbum(media.AlbumID), oldByMedia[mediaID], found)...)
		searched = append(searched, mediaID)
		updateRebuildStatus(func(s *RebuildStatus) { s.Done = i + 1 })

		if (i+1)%500 == 0 {
			log.Printf("Rebuilding faces: searched %d of %d photos\n", i+1, len(mediaIDs))
		}
	}

	named, err := namedFaceGroups(db)
	if err != nil {
		return err
	}

	var stats RebuildStatus
	assignPersons(faces, named, rejected, &stats)
	updateRebuildStatus(func(s *RebuildStatus) {
		s.Kept, s.Assigned, s.NewPersons, s.Outliers = stats.Kept, stats.Assigned, stats.NewPersons, stats.Outliers
	})

	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	err = db.Transaction(func(tx *gorm.DB) error {
		return saveRebuiltFaces(tx, searched, faces, rejected)
	})
	if err != nil {
		return err
	}

	samples, err := getSamplesFromDatabase(db)
	if err != nil {
		return err
	}
	fd.samples = samples

	return nil
}

// loadOldFaces returns the faces before the rebuild by photo, and per face
// the persons the user said it isn't.
func loadOldFaces(db *gorm.DB) (map[int][]oldFace, map[int]map[int32]bool, error) {
	named, err := namedFaceGroups(db)
	if err != nil {
		return nil, nil, err
	}

	var imageFaces []models.ImageFace
	// faces added by hand stay as they are
	if err := db.Select("id", "media_id", "face_group_id", "rectangle").Where("manual = ?", false).Find(&imageFaces).Error; err != nil {
		return nil, nil, errors.Wrap(err, "load faces")
	}
	byMedia := map[int][]oldFace{}
	for _, f := range imageFaces {
		byMedia[f.MediaID] = append(byMedia[f.MediaID], oldFace{
			id:          f.ID,
			rectangle:   f.Rectangle,
			faceGroupID: int32(f.FaceGroupID),
			named:       named[int32(f.FaceGroupID)],
		})
	}

	var rejections []models.FaceRejection
	if err := db.Find(&rejections).Error; err != nil {
		return nil, nil, errors.Wrap(err, "load face rejections")
	}
	rejected := map[int]map[int32]bool{}
	for _, r := range rejections {
		if rejected[r.ImageFaceID] == nil {
			rejected[r.ImageFaceID] = map[int32]bool{}
		}
		rejected[r.ImageFaceID][int32(r.FaceGroupID)] = true
	}

	return byMedia, rejected, nil
}

func saveRebuiltFaces(tx *gorm.DB, searched []int, faces []rebuiltFace, rejected map[int]map[int32]bool) error {
	const batch = 500

	// the old faces of the photos searched, and what the user said about them
	for start := 0; start < len(searched); start += batch {
		ids := searched[start:min(start+batch, len(searched))]
		// faces added by hand are kept
		oldFaceIDs := tx.Model(&models.ImageFace{}).Select("id").Where("media_id IN (?) AND manual = ?", ids, false)
		if err := tx.Where("image_face_id IN (?)", oldFaceIDs).Delete(&models.FaceRejection{}).Error; err != nil {
			return errors.Wrap(err, "delete old face rejections")
		}
		if err := tx.Where("media_id IN (?) AND manual = ?", ids, false).Delete(&models.ImageFace{}).Error; err != nil {
			return errors.Wrap(err, "delete old faces")
		}
	}

	// the persons made by the rebuild
	newPersons := map[int32]int{}
	for i := range faces {
		id := faces[i].faceGroupID
		if id < firstNewPersonID {
			continue
		}
		if _, ok := newPersons[id]; ok {
			continue
		}
		group := models.FaceGroup{}
		group.SetScope(faces[i].scope)
		if err := tx.Create(&group).Error; err != nil {
			return errors.Wrap(err, "create person")
		}
		newPersons[id] = group.ID
	}

	imageFaces := make([]models.ImageFace, len(faces))
	for i := range faces {
		groupID := int(faces[i].faceGroupID)
		if id, ok := newPersons[faces[i].faceGroupID]; ok {
			groupID = id
		}
		imageFaces[i] = models.ImageFace{
			FaceGroupID: groupID,
			MediaID:     faces[i].mediaID,
			Descriptor:  models.FaceDescriptor(faces[i].found.descriptor),
			Rectangle:   faces[i].found.rectangle,
			FaceModel:   faces[i].found.model,
		}
	}
	if len(imageFaces) > 0 {
		if err := tx.CreateInBatches(&imageFaces, 200).Error; err != nil {
			return errors.Wrap(err, "save faces")
		}
	}

	// what the user said a face isn't stays true for the face at its place
	var rejections []models.FaceRejection
	for i := range faces {
		for groupID := range rejected[faces[i].oldFaceID] {
			if groupID != faces[i].faceGroupID {
				rejections = append(rejections, models.FaceRejection{ImageFaceID: imageFaces[i].ID, FaceGroupID: int(groupID)})
			}
		}
	}
	if len(rejections) > 0 {
		// only for persons that still exist
		existing := tx.Model(&models.FaceGroup{}).Select("id")
		var keep []models.FaceRejection
		var ids []int
		if err := existing.Pluck("id", &ids).Error; err != nil {
			return err
		}
		exists := map[int]bool{}
		for _, id := range ids {
			exists[id] = true
		}
		for _, r := range rejections {
			if exists[r.FaceGroupID] {
				keep = append(keep, r)
			}
		}
		if len(keep) > 0 {
			if err := tx.CreateInBatches(&keep, 200).Error; err != nil {
				return errors.Wrap(err, "save face rejections")
			}
		}
	}

	// a person added by hand that is now found by face is there once
	for start := 0; start < len(searched); start += batch {
		if err := models.DeleteReplacedManualFaces(tx, searched[start:min(start+batch, len(searched))]); err != nil {
			return errors.Wrap(err, "delete replaced manual faces")
		}
	}

	// persons left without faces, and what refers to them
	emptyGroups := tx.Model(&models.FaceGroup{}).Select("id").
		Where("NOT EXISTS (SELECT 1 FROM image_faces WHERE image_faces.face_group_id = face_groups.id)")
	var emptyIDs []int
	if err := emptyGroups.Pluck("id", &emptyIDs).Error; err != nil {
		return err
	}
	for start := 0; start < len(emptyIDs); start += batch {
		ids := emptyIDs[start:min(start+batch, len(emptyIDs))]
		if err := models.ForgetFaceGroups(tx, ids); err != nil {
			return err
		}
		if err := tx.Where("id IN (?)", ids).Delete(&models.FaceGroup{}).Error; err != nil {
			return err
		}
	}

	return nil
}
