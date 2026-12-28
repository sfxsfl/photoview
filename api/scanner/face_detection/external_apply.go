//go:build !no_face_detection

package face_detection

import (
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// applyExternal replaces the found faces of the photo with the faces the
// face service found, and records the analysis. With analysisErr the photo
// keeps its faces and is only recorded as failed.
func (fd *faceDetector) applyExternal(db *gorm.DB, media *models.Media, model string, found []foundFace, analysisErr string) error {
	if analysisErr != "" {
		return db.Transaction(func(tx *gorm.DB) error {
			return saveFaceAnalysis(tx, media.ID, model, 0, &analysisErr)
		})
	}

	scope, err := models.MediaFaceScope(db, media)
	if err != nil {
		return err
	}
	named, err := namedFaceGroups(db)
	if err != nil {
		return err
	}

	// places the user said show no face
	var dismissed []models.DismissedFace
	if err := db.Where("media_id = ?", media.ID).Find(&dismissed).Error; err != nil {
		return err
	}
	dismissedRects := make([]models.FaceRectangle, len(dismissed))
	for i := range dismissed {
		dismissedRects[i] = dismissed[i].Rectangle
	}
	found = withoutDismissed(found, dismissedRects)

	// the photo's faces before; faces added by hand stay
	var oldImageFaces []models.ImageFace
	// A photo a user asked to analyze again gets persons anew, except for
	// faces a user gave their person: face recognition may have been wrong.
	asked := isPriority(media.ID)
	if err := db.Select("id", "face_group_id", "rectangle", "confirmed").
		Where("media_id = ? AND manual = ?", media.ID, false).Find(&oldImageFaces).Error; err != nil {
		return err
	}
	old := make([]oldFace, len(oldImageFaces))
	oldConfirmed := make(map[int]bool, len(oldImageFaces))
	oldIDs := make([]int, len(oldImageFaces))
	oldGroups := map[int]bool{}
	for i, f := range oldImageFaces {
		keep := named[int32(f.FaceGroupID)] && (f.Confirmed || !asked)
		old[i] = oldFace{id: f.ID, rectangle: f.Rectangle, faceGroupID: int32(f.FaceGroupID), named: keep}
		oldConfirmed[f.ID] = f.Confirmed
		oldIDs[i] = f.ID
		oldGroups[f.FaceGroupID] = true
	}

	// what the user said the old faces aren't
	rejected := map[int]map[int32]bool{}
	if len(oldIDs) > 0 {
		var rejections []models.FaceRejection
		if err := db.Where("image_face_id IN (?)", oldIDs).Find(&rejections).Error; err != nil {
			return err
		}
		for _, r := range rejections {
			if rejected[r.ImageFaceID] == nil {
				rejected[r.ImageFaceID] = map[int32]bool{}
			}
			rejected[r.ImageFaceID][int32(r.FaceGroupID)] = true
		}
	}

	// the largest faces first: their descriptors are the most reliable
	width := func(f *foundFace) float64 { return f.rectangle.MaxX - f.rectangle.MinX }
	sort.SliceStable(found, func(i, j int) bool { return width(&found[i]) > width(&found[j]) })
	faces := matchOldFaces(media.ID, scope, old, found)

	learned := fd.learnedModels(db)

	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	// the samples without the photo's old faces
	isOld := make(map[int]bool, len(oldIDs))
	for _, id := range oldIDs {
		isOld[id] = true
	}
	samples := make([]faceSample, 0, len(fd.samples)+len(faces))
	for _, s := range fd.samples {
		if !isOld[s.imageFaceID] {
			samples = append(samples, s)
		}
	}

	// A face found again at the place of an old one keeps the old one's id:
	// pages that still show the photo can go on naming it, and the face
	// chosen to show a person stays chosen. Only old faces not found again
	// are deleted.
	kept := map[int]bool{}
	for i := range faces {
		if faces[i].oldFaceID != 0 {
			kept[faces[i].oldFaceID] = true
		}
	}
	var goneIDs []int
	for _, id := range oldIDs {
		if !kept[id] {
			goneIDs = append(goneIDs, id)
		}
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		if len(goneIDs) > 0 {
			if err := tx.Where("image_face_id IN (?)", goneIDs).Delete(&models.FaceRejection{}).Error; err != nil {
				return errors.Wrap(err, "delete old face rejections")
			}
			if err := tx.Where("id IN (?)", goneIDs).Delete(&models.ImageFace{}).Error; err != nil {
				return errors.Wrap(err, "delete old faces")
			}
		}

		// the faces without a person get theirs together, besides the persons
		// faces kept
		var queries []faceQuery
		var queried []int
		keptPersons := map[int32]bool{}
		for i := range faces {
			if faces[i].faceGroupID != 0 {
				keptPersons[faces[i].faceGroupID] = true
			}
		}
		for i := range faces {
			if faces[i].faceGroupID != 0 {
				continue
			}
			notThese := map[int32]bool{}
			for id := range rejected[faces[i].oldFaceID] {
				notThese[id] = true
			}
			for id := range keptPersons {
				notThese[id] = true
			}
			queries = append(queries, faceQuery{
				descriptor: faces[i].found.descriptor,
				model:      faces[i].found.model,
				mediaID:    media.ID,
				scope:      scope,
				small:      faces[i].found.small,
				named:      named,
				rejected:   notThese,
				learned:    learned,
			})
			queried = append(queried, i)
		}
		matches := map[int]int32{}
		for k, match := range classifyFaces(samples, queries) {
			matches[queried[k]] = match
		}

		for i := range faces {
			f := &faces[i]
			groupID := int(f.faceGroupID)
			// a face keeps being confirmed while it keeps its person
			confirmed := groupID != 0 && oldConfirmed[f.oldFaceID]
			if groupID == 0 {
				match := matches[i]
				if match >= 0 {
					groupID = int(match)
				} else {
					group := models.FaceGroup{}
					group.SetScope(scope)
					if err := tx.Create(&group).Error; err != nil {
						return errors.Wrap(err, "create person")
					}
					groupID = group.ID
				}
			}

			imageFace := models.ImageFace{
				FaceGroupID: groupID,
				MediaID:     media.ID,
				Descriptor:  models.FaceDescriptor(f.found.descriptor),
				Rectangle:   f.found.rectangle,
				FaceModel:   f.found.model,
				Confirmed:   confirmed,
			}
			if f.oldFaceID != 0 {
				imageFace.ID = f.oldFaceID
				if err := tx.Model(&models.ImageFace{}).Where("id = ?", f.oldFaceID).
					Select("face_group_id", "descriptor", "rectangle", "face_model", "confirmed").
					Updates(&imageFace).Error; err != nil {
					return errors.Wrap(err, "update face")
				}
				// its rejections stay with it, except for the person it is now
				if err := tx.Where("image_face_id = ? AND face_group_id = ?", f.oldFaceID, groupID).
					Delete(&models.FaceRejection{}).Error; err != nil {
					return errors.Wrap(err, "update face rejections")
				}
			} else if err := tx.Create(&imageFace).Error; err != nil {
				return errors.Wrap(err, "save face")
			}
			samples = append(samples, faceSample{
				descriptor:  f.found.descriptor,
				model:       f.found.model,
				faceGroupID: int32(groupID),
				imageFaceID: imageFace.ID,
				mediaID:     media.ID,
				scope:       scope,
				confirmed:   confirmed,
			})
		}

		// a person added by hand that is now found by face is there once
		if err := models.DeleteReplacedManualFaces(tx, []int{media.ID}); err != nil {
			return errors.Wrap(err, "delete replaced manual faces")
		}

		// persons of the old faces left without faces
		if len(oldGroups) > 0 {
			groupIDs := make([]int, 0, len(oldGroups))
			for id := range oldGroups {
				groupIDs = append(groupIDs, id)
			}
			var emptyIDs []int
			if err := tx.Model(&models.FaceGroup{}).
				Where("id IN (?)", groupIDs).
				Where("NOT EXISTS (SELECT 1 FROM image_faces WHERE image_faces.face_group_id = face_groups.id)").
				Pluck("id", &emptyIDs).Error; err != nil {
				return err
			}
			if len(emptyIDs) > 0 {
				if err := models.ForgetFaceGroups(tx, emptyIDs); err != nil {
					return err
				}
				if err := tx.Where("id IN (?)", emptyIDs).Delete(&models.FaceGroup{}).Error; err != nil {
					return err
				}
			}
		}

		return saveFaceAnalysis(tx, media.ID, model, len(faces), nil)
	})
	if err != nil {
		return err
	}

	// manual faces replaced above have no samples; the photo's samples are
	// the faces just saved
	fd.samples = samples
	return nil
}

func saveFaceAnalysis(tx *gorm.DB, mediaID int, model string, faces int, analysisErr *string) error {
	if err := tx.Where("media_id = ?", mediaID).Delete(&models.FaceAnalysis{}).Error; err != nil {
		return err
	}
	return tx.Create(&models.FaceAnalysis{MediaID: mediaID, Engine: model, Faces: faces, Error: analysisErr}).Error
}
