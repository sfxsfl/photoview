//go:build !no_face_detection

package face_detection

import (
	"log"
	"sort"
	"sync"

	"github.com/Kagami/go-face"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/media_encoding"
	"github.com/photoview/photoview/api/utils"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

type faceDetector struct {
	mutex   sync.Mutex
	rec     *face.Recognizer
	samples []faceSample
}

// Each descriptor is the mean of the descriptors of this many slightly moved
// copies of the face: more stable, at the cost of time per face.
const faceJittering = 10

func InitializeFaceDetector(db *gorm.DB) error {
	if utils.EnvDisableFaceRecognition.GetBool() {
		log.Printf("Face detection disabled (%s=1)\n", utils.EnvDisableFaceRecognition.GetName())
		return nil
	}

	if err := LoadServiceConfig(db); err != nil {
		return errors.Wrap(err, "load face service settings")
	}

	if ExternalFaceEngine() {
		log.Println("Face detection by the external face service: the photos wait in its queue")
		samples, err := getSamplesFromDatabase(db)
		if err != nil {
			return errors.Wrap(err, "get face detection samples from database")
		}
		GlobalFaceDetector = &faceDetector{samples: samples}
		return nil
	}

	log.Println("Initializing face detector")

	rec, err := face.NewRecognizerWithConfig(utils.FaceRecognitionModelsPath(), 150, 0.25, faceJittering)
	if err != nil {
		return errors.Wrap(err, "initialize facedetect recognizer")
	}

	samples, err := getSamplesFromDatabase(db)
	if err != nil {
		return errors.Wrap(err, "get face detection samples from database")
	}

	GlobalFaceDetector = &faceDetector{
		rec:     rec,
		samples: samples,
	}

	return nil
}

func getSamplesFromDatabase(db *gorm.DB) ([]faceSample, error) {
	scopes, err := models.LoadFaceScopes(db)
	if err != nil {
		return nil, err
	}

	var imageFaces []*models.ImageFace
	// faces added by hand have no descriptor to compare
	if err := db.Preload("Media", func(db *gorm.DB) *gorm.DB { return db.Select("id", "album_id") }).
		Where("manual = ?", false).
		Find(&imageFaces).Error; err != nil {
		return nil, err
	}

	samples := make([]faceSample, len(imageFaces))
	for i, imgFace := range imageFaces {
		samples[i] = faceSample{
			descriptor:  imgFace.Descriptor,
			model:       imgFace.FaceModel,
			faceGroupID: int32(imgFace.FaceGroupID),
			imageFaceID: imgFace.ID,
			mediaID:     imgFace.MediaID,
			scope:       scopes.ForAlbum(imgFace.Media.AlbumID),
			confirmed:   imgFace.Confirmed,
		}
	}

	return samples, nil
}

// namedFaceGroups returns the persons that have a name
func namedFaceGroups(db *gorm.DB) (map[int32]bool, error) {
	var ids []int32
	if err := db.Model(&models.FaceGroup{}).Where("label IS NOT NULL AND label <> ''").Pluck("id", &ids).Error; err != nil {
		return nil, err
	}
	named := make(map[int32]bool, len(ids))
	for _, id := range ids {
		named[id] = true
	}
	return named, nil
}

// ReloadFacesFromDatabase replaces the in-memory face descriptors with the ones in the database
func (fd *faceDetector) ReloadFacesFromDatabase(db *gorm.DB) error {
	samples, err := getSamplesFromDatabase(db)
	if err != nil {
		return err
	}

	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	fd.samples = samples

	return nil
}

// findFaces searches the faces on the photo. The media needs its MediaURL loaded.
func (fd *faceDetector) findFaces(media *models.Media) ([]foundFace, error) {
	if fd.rec == nil {
		return nil, errExternalEngine
	}
	imagePath, cleanup, err := faceSearchImage(media)
	if err != nil {
		return nil, err
	}
	defer cleanup()

	imageData, err := faceImageData(imagePath)
	if err != nil {
		return nil, err
	}

	dimension, err := media_encoding.GetPhotoDimensions(imagePath)
	if err != nil {
		return nil, err
	}

	fd.mutex.Lock()
	faces, err := fd.rec.Recognize(imageData)
	fd.mutex.Unlock()
	if err != nil {
		return nil, errors.Wrap(err, "error read faces")
	}

	found := make([]foundFace, len(faces))
	for i, f := range faces {
		found[i] = foundFace{
			descriptor: append([]float32(nil), f.Descriptor[:]...),
			// Converts a pixel absolute rectangle to a relative FaceRectangle.
			rectangle: models.FaceRectangle{
				MinX: float64(f.Rectangle.Min.X) / float64(dimension.Width),
				MaxX: float64(f.Rectangle.Max.X) / float64(dimension.Width),
				MinY: float64(f.Rectangle.Min.Y) / float64(dimension.Height),
				MaxY: float64(f.Rectangle.Max.Y) / float64(dimension.Height),
			},
			small: f.Rectangle.Dx() < smallFaceWidth,
		}
	}

	// the largest faces first: their descriptors are the most reliable
	sort.SliceStable(found, func(i, j int) bool {
		return found[i].rectangle.MaxX-found[i].rectangle.MinX > found[j].rectangle.MaxX-found[j].rectangle.MinX
	})

	return found, nil
}

// DetectFaces finds the faces in the given image and saves them to the database
func (fd *faceDetector) DetectFaces(db *gorm.DB, media *models.Media) error {
	// the external face service picks the photo up from its queue
	if fd.rec == nil {
		return nil
	}

	// Faces are found once per photo. A scan creates new thumbnails e.g. when
	// the cache moved; detecting the faces again would add every face a
	// second time, and undo what the user corrected.
	// Faces added by hand don't count: the photo may not have been searched
	// yet. A place the user said shows no face means it was.
	var existing, dismissed int64
	if err := db.Model(&models.ImageFace{}).Where("media_id = ? AND manual = ?", media.ID, false).Count(&existing).Error; err != nil {
		return err
	}
	if err := db.Model(&models.DismissedFace{}).Where("media_id = ?", media.ID).Count(&dismissed).Error; err != nil {
		return err
	}
	if existing+dismissed > 0 {
		return nil
	}

	if err := db.Model(media).Preload("MediaURL").First(&media).Error; err != nil {
		return err
	}

	faces, err := fd.findFaces(media)
	if err != nil {
		return err
	}
	if len(faces) == 0 {
		return nil
	}

	named, err := namedFaceGroups(db)
	if err != nil {
		return err
	}

	scope, err := models.MediaFaceScope(db, media)
	if err != nil {
		return err
	}

	for i := range faces {
		if err := fd.classifyFace(db, &faces[i], media, scope, named); err != nil {
			return err
		}
	}

	// a person added by hand is now found by face: the found face replaces it
	return models.DeleteReplacedManualFaces(db, []int{media.ID})
}

func (fd *faceDetector) classifyFace(db *gorm.DB, found *foundFace, media *models.Media, scope models.FaceScope, named map[int32]bool) error {
	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	match := classifyFace(fd.samples, faceQuery{
		descriptor: found.descriptor,
		model:      found.model,
		mediaID:    media.ID,
		scope:      scope,
		small:      found.small,
		named:      named,
	})

	imageFace := models.ImageFace{
		MediaID:    media.ID,
		Descriptor: models.FaceDescriptor(found.descriptor),
		Rectangle:  found.rectangle,
		FaceModel:  found.model,
	}

	var faceGroup models.FaceGroup

	// If no match add it new to samples
	if match < 0 {
		faceGroup = models.FaceGroup{
			ImageFaces: []models.ImageFace{imageFace},
		}
		faceGroup.SetScope(scope)

		if err := db.Create(&faceGroup).Error; err != nil {
			return err
		}
		imageFace = faceGroup.ImageFaces[0]
	} else {
		if err := db.First(&faceGroup, int(match)).Error; err != nil {
			return err
		}

		if err := db.Model(&faceGroup).Association("ImageFaces").Append(&imageFace); err != nil {
			return err
		}
	}

	fd.samples = append(fd.samples, faceSample{
		descriptor:  found.descriptor,
		model:       found.model,
		faceGroupID: int32(faceGroup.ID),
		imageFaceID: imageFace.ID,
		mediaID:     media.ID,
		scope:       scope,
	})

	return nil
}

func (fd *faceDetector) MergeCategories(sourceID int32, destID int32) {
	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	for i := range fd.samples {
		if fd.samples[i].faceGroupID == sourceID {
			fd.samples[i].faceGroupID = destID
		}
	}
}

func (fd *faceDetector) MergeImageFaces(imageFaceIDs []int, destFaceGroupID int32) {
	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	moved := make(map[int]bool, len(imageFaceIDs))
	for _, id := range imageFaceIDs {
		moved[id] = true
	}
	for i := range fd.samples {
		if moved[fd.samples[i].imageFaceID] {
			fd.samples[i].faceGroupID = destFaceGroupID
		}
	}
}

// ConfirmImageFaces records that a user gave the faces their person.
func (fd *faceDetector) ConfirmImageFaces(imageFaceIDs []int) {
	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	confirmed := make(map[int]bool, len(imageFaceIDs))
	for _, id := range imageFaceIDs {
		confirmed[id] = true
	}
	for i := range fd.samples {
		if confirmed[fd.samples[i].imageFaceID] {
			fd.samples[i].confirmed = true
		}
	}
}

// RemoveImageFaces forgets the descriptors of deleted faces.
func (fd *faceDetector) RemoveImageFaces(imageFaceIDs []int) {
	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	removed := make(map[int]bool, len(imageFaceIDs))
	for _, id := range imageFaceIDs {
		removed[id] = true
	}
	kept := fd.samples[:0]
	for _, s := range fd.samples {
		if !removed[s.imageFaceID] {
			kept = append(kept, s)
		}
	}
	fd.samples = kept
}

func (fd *faceDetector) RecognizeUnlabeledFaces(tx *gorm.DB, user *models.User) ([]*models.ImageFace, error) {
	// the unnamed persons the user sees
	var unlabeledFaceGroupIDs []int32
	err := tx.Model(&models.FaceGroup{}).
		Where("face_groups.label IS NULL").
		Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(tx, user.ID)).
		Pluck("face_groups.id", &unlabeledFaceGroupIDs).Error
	if err != nil {
		return nil, err
	}
	unlabeled := make(map[int32]bool, len(unlabeledFaceGroupIDs))
	for _, id := range unlabeledFaceGroupIDs {
		unlabeled[id] = true
	}

	rejected := map[int]map[int32]bool{}
	var rejections []models.FaceRejection
	if err := tx.Find(&rejections).Error; err != nil {
		return nil, err
	}
	for _, r := range rejections {
		if rejected[r.ImageFaceID] == nil {
			rejected[r.ImageFaceID] = map[int32]bool{}
		}
		rejected[r.ImageFaceID][int32(r.FaceGroupID)] = true
	}

	named, err := namedFaceGroups(tx)
	if err != nil {
		return nil, err
	}

	fd.mutex.Lock()
	defer fd.mutex.Unlock()

	// the faces of unnamed persons are compared with all others, one by one
	var known, unrecognized []faceSample
	for _, s := range fd.samples {
		if unlabeled[s.faceGroupID] {
			unrecognized = append(unrecognized, s)
		} else {
			known = append(known, s)
		}
	}

	updatedImageFaces := make([]*models.ImageFace, 0)

	for _, s := range unrecognized {
		match := classifyFace(known, faceQuery{
			descriptor: s.descriptor,
			model:      s.model,
			mediaID:    s.mediaID,
			scope:      s.scope,
			named:      named,
			rejected:   rejected[s.imageFaceID],
		})

		if match >= 0 && match != s.faceGroupID {
			var imageFace models.ImageFace
			if err := tx.First(&imageFace, s.imageFaceID).Error; err != nil {
				return nil, err
			}

			if err := tx.Model(&imageFace).Update("face_group_id", int(match)).Error; err != nil {
				return nil, err
			}

			updatedImageFaces = append(updatedImageFaces, &imageFace)
			s.faceGroupID = match
		}

		known = append(known, s)
	}

	fd.samples = known

	return updatedImageFaces, nil
}
