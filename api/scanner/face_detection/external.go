package face_detection

import (
	"log"
	"math"
	"os"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// The external face service (see the face-service folder of the repository)
// finds the faces and computes their descriptors in a container of its own.
// Photoview only keeps the queue of photos to analyze and sorts the faces it
// gets back into persons, as it does with the faces of its built-in model.
const (
	// "external" lets the external face service find the faces
	EnvFaceEngine = "PHOTOVIEW_FACE_ENGINE"
	// the key the external face service sends as bearer token
	EnvFaceAPIKey = "PHOTOVIEW_FACE_API_KEY"
)

// ExternalFaceEngine tells whether the external face service finds the faces.
func ExternalFaceEngine() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv(EnvFaceEngine)), "external")
}

// FaceAPIKey returns the key of the external face service, "" when it has none.
func FaceAPIKey() string {
	return strings.TrimSpace(os.Getenv(EnvFaceAPIKey))
}

var (
	errExternalEngine = errors.New("faces are found by the external face service")
	// ErrNotExternal tells the face service that Photoview doesn't wait for it
	ErrNotExternal = errors.New("face detection is not set to the external face service")
	// ErrInvalidResult is a result of the face service that can't be saved
	ErrInvalidResult = errors.New("invalid face analysis")
	// ErrUnknownMedia is a result for a photo that doesn't exist (any more)
	ErrUnknownMedia = errors.New("unknown media")
)

var modelName = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,32}$`)

// ExternalQueueItem is a photo the face service is to analyze.
type ExternalQueueItem struct {
	ID int `json:"id"`
	// the path of the file in the Photoview container
	Path string `json:"path"`
	// the rotation set by a user, clockwise in degrees; the face service
	// sends rectangles of the original, upright by its EXIF orientation
	Rotation int `json:"rotation"`
}

// ExternalFace is a face found by the face service.
type ExternalFace struct {
	// left, top, right, bottom, relative to the image's width and height
	Box [4]float64 `json:"box"`
	// how sure the detector is that it is a face, 0 to 1
	Score float64 `json:"score"`
	// the face's width in pixels in the image analyzed
	Size float64 `json:"size"`
	// the descriptor, 512 numbers for ArcFace
	Embedding []float32 `json:"embedding"`
}

// ExternalResult is what the face service found on a photo.
type ExternalResult struct {
	MediaID int    `json:"id"`
	Model   string `json:"model"`
	// "original": the file, upright by its EXIF orientation; "photoview": the
	// image served by Photoview, already rotated as the user set
	Source string         `json:"source"`
	Faces  []ExternalFace `json:"faces"`
	// why the photo could not be analyzed; it is then not queued again until
	// the face recognition is rebuilt
	Error string `json:"error"`
}

// externalApplier is implemented by the face detector of builds with face
// detection.
type externalApplier interface {
	applyExternal(db *gorm.DB, media *models.Media, model string, found []foundFace, analysisErr string) error
}

func externalDetector() (externalApplier, error) {
	if !ExternalFaceEngine() || GlobalFaceDetector == nil {
		return nil, ErrNotExternal
	}
	applier, ok := GlobalFaceDetector.(externalApplier)
	if !ok {
		return nil, ErrNotExternal
	}
	return applier, nil
}

// pendingQuery selects the photos not yet analyzed with the model: first the
// photos with faces of named persons, so that the named persons get
// descriptors of the model soon, then the others by id.
func pendingQuery(db *gorm.DB, model string) *gorm.DB {
	return db.Model(&models.Media{}).
		Where("media.type = ? AND media.trashed = ?", models.MediaTypePhoto, false).
		Where("NOT EXISTS (SELECT 1 FROM face_analyses WHERE face_analyses.media_id = media.id AND face_analyses.engine = ?)", model)
}

const namedFacesFirst = "CASE WHEN EXISTS (SELECT 1 FROM image_faces JOIN face_groups ON face_groups.id = image_faces.face_group_id " +
	"WHERE image_faces.media_id = media.id AND face_groups.label IS NOT NULL AND face_groups.label <> '') THEN 0 ELSE 1 END"

// ExternalQueue returns up to limit photos the face service is to analyze
// with the model of the settings, and how many wait in all. While the face
// service is paused, it returns no photos.
func ExternalQueue(db *gorm.DB, limit int) ([]ExternalQueueItem, int64, error) {
	if _, err := externalDetector(); err != nil {
		return nil, 0, err
	}
	touchService()
	config := CurrentServiceConfig()
	model := config.Model
	limit = max(1, min(limit, 500))

	var pending int64
	if err := pendingQuery(db, model).Count(&pending).Error; err != nil {
		return nil, 0, err
	}

	// folders left out of face recognition in the folder explorer
	folders, err := models.LoadFolderSettings(db)
	if err != nil {
		return nil, 0, errors.Wrap(err, "load folder settings")
	}

	items := make([]ExternalQueueItem, 0, limit)
	if config.Paused {
		return items, pending, nil
	}
	// the photos a user asked for come first, also from left out folders
	asked := priorityIDs()
	isAsked := make(map[int]bool, len(asked))
	for _, id := range asked {
		isAsked[id] = true
	}
	for offset := 0; len(items) < limit; offset += limit {
		var page []ExternalQueueItem
		err := priorityFirst(pendingQuery(db, model).
			Select("media.id, media.path, media.rotation"), asked).
			Order(namedFacesFirst).Order("media.id").
			Offset(offset).Limit(limit).
			Scan(&page).Error
		if err != nil {
			return nil, 0, err
		}
		for _, item := range page {
			if folders.FacesExcluded(path.Dir(item.Path)) && !isAsked[item.ID] {
				pending--
				continue
			}
			if len(items) < limit {
				items = append(items, item)
			}
		}
		if len(page) < limit {
			break
		}
	}

	return items, max(pending, int64(len(items))), nil
}

// ApplyExternalResult saves the faces the face service found on a photo:
// they replace the photo's found faces. A new face at the place of an old
// face of a named person stays with the person; the others are recognized
// like newly found faces.
func ApplyExternalResult(db *gorm.DB, r ExternalResult) (err error) {
	// what admins need to follow the face service, in the server log
	start := time.Now()
	asked := isPriority(r.MediaID)
	defer func() {
		took := time.Since(start).Round(time.Millisecond)
		switch {
		case err != nil:
			log.Printf("ERROR face service result for photo %d: %v", r.MediaID, err)
		case r.Error != "":
			log.Printf("WARN face service could not read photo %d: %s", r.MediaID, r.Error)
		case asked:
			log.Printf("FACES photo %d analyzed again on request: %d faces (saved in %s)", r.MediaID, len(r.Faces), took)
		case took >= 2*time.Second:
			log.Printf("SLOW face service result for photo %d: %d faces saved in %s", r.MediaID, len(r.Faces), took)
		}
	}()

	applier, err := externalDetector()
	if err != nil {
		return err
	}
	if !modelName.MatchString(r.Model) {
		return errors.Wrap(ErrInvalidResult, "model name")
	}

	var media models.Media
	if err := db.Select("id", "album_id", "path", "rotation", "type").First(&media, r.MediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrUnknownMedia
		}
		return err
	}

	if r.Error != "" {
		msg := r.Error
		if len(msg) > 500 {
			msg = msg[:500]
		}
		if err := applier.applyExternal(db, &media, r.Model, nil, msg); err != nil {
			return err
		}
		dropPriority(media.ID)
		return nil
	}

	// the folder was left out of face recognition while the face service
	// analyzed the photo: its faces are not kept, unless a user asked
	if !asked {
		excluded, err := models.MediaFacesExcluded(db, &media)
		if err != nil {
			return err
		}
		if excluded {
			if err := applier.applyExternal(db, &media, r.Model, nil, ""); err != nil {
				return err
			}
			dropPriority(media.ID)
			return nil
		}
	}

	found := make([]foundFace, 0, len(r.Faces))
	for i := range r.Faces {
		f, err := externalFoundFace(&r.Faces[i], r.Model)
		if err != nil {
			return errors.Wrapf(ErrInvalidResult, "face %d: %v", i, err)
		}
		if r.Source != "photoview" {
			f.rectangle = f.rectangle.Rotated(media.Rotation)
		}
		found = append(found, f)
	}

	if err := applier.applyExternal(db, &media, r.Model, found, ""); err != nil {
		return err
	}
	dropPriority(media.ID)
	return nil
}

func externalFoundFace(f *ExternalFace, model string) (foundFace, error) {
	if len(f.Embedding) < 64 || len(f.Embedding) > 2048 {
		return foundFace{}, errors.Errorf("descriptor of %d numbers", len(f.Embedding))
	}
	// descriptors of length 1: the limits of arcFaceMetric assume them
	var norm float64
	for _, v := range f.Embedding {
		if math.IsNaN(float64(v)) || math.IsInf(float64(v), 0) {
			return foundFace{}, errors.New("descriptor is not a number")
		}
		norm += float64(v) * float64(v)
	}
	norm = math.Sqrt(norm)
	if norm == 0 {
		return foundFace{}, errors.New("descriptor is zero")
	}
	descriptor := make([]float32, len(f.Embedding))
	for i, v := range f.Embedding {
		descriptor[i] = float32(float64(v) / norm)
	}

	clamp := func(v float64) float64 { return math.Max(0, math.Min(1, v)) }
	rect := models.FaceRectangle{MinX: clamp(f.Box[0]), MinY: clamp(f.Box[1]), MaxX: clamp(f.Box[2]), MaxY: clamp(f.Box[3])}
	if !(rect.MaxX > rect.MinX && rect.MaxY > rect.MinY) {
		return foundFace{}, errors.New("empty rectangle")
	}

	return foundFace{
		descriptor: descriptor,
		model:      model,
		rectangle:  rect,
		small:      f.Size > 0 && f.Size < smallFaceWidth,
	}, nil
}

// ExternalStatus tells how far the face service got with the model.
type ExternalStatus struct {
	Model    string `json:"model"`
	Photos   int64  `json:"photos"`
	Analyzed int64  `json:"analyzed"`
	Failed   int64  `json:"failed"`
	Pending  int64  `json:"pending"`
	Faces    int64  `json:"faces"`
	// photos analyzed per minute, over the last 10 minutes
	PerMinute float64 `json:"perMinute"`
}

// ExternalFailure is a photo the face service could not analyze.
type ExternalFailure struct {
	MediaID int
	Path    string
	Error   string
}

// ExternalAnalysisStatus counts the photos and faces of the model of the
// settings.
func ExternalAnalysisStatus(db *gorm.DB) (ExternalStatus, error) {
	model := CurrentServiceConfig().Model
	s := ExternalStatus{Model: model}
	if err := db.Model(&models.Media{}).Where("type = ? AND trashed = ?", models.MediaTypePhoto, false).Count(&s.Photos).Error; err != nil {
		return s, err
	}
	if err := db.Model(&models.FaceAnalysis{}).Where("engine = ?", model).Count(&s.Analyzed).Error; err != nil {
		return s, err
	}
	if err := db.Model(&models.FaceAnalysis{}).Where("engine = ? AND error IS NOT NULL", model).Count(&s.Failed).Error; err != nil {
		return s, err
	}
	if err := pendingQuery(db, model).Count(&s.Pending).Error; err != nil {
		return s, err
	}
	if err := db.Model(&models.ImageFace{}).Where("face_model = ?", model).Count(&s.Faces).Error; err != nil {
		return s, err
	}
	var recent int64
	if err := db.Model(&models.FaceAnalysis{}).Where("engine = ? AND created_at >= ?", model, time.Now().Add(-10*time.Minute)).Count(&recent).Error; err != nil {
		return s, err
	}
	s.PerMinute = float64(recent) / 10
	return s, nil
}

// ExternalFailures returns up to limit photos the face service could not
// analyze, the latest first.
func ExternalFailures(db *gorm.DB, limit int) ([]ExternalFailure, error) {
	var failures []ExternalFailure
	err := db.Model(&models.FaceAnalysis{}).
		Select("face_analyses.media_id, media.path, face_analyses.error").
		Joins("JOIN media ON media.id = face_analyses.media_id").
		Where("face_analyses.error IS NOT NULL").
		Order("face_analyses.created_at DESC").Limit(limit).
		Scan(&failures).Error
	return failures, err
}

// resetExternalAnalyses queues all photos for the face service again.
func resetExternalAnalyses(db *gorm.DB) error {
	return db.Where("1 = 1").Delete(&models.FaceAnalysis{}).Error
}

// ExternalImage returns the image of the photo the face service analyzes when
// it can't read the original, e.g. a RAW file: upright and rotated as the user
// set, like the thumbnail. Call cleanup when done with it.
func ExternalImage(db *gorm.DB, mediaID int) (string, func(), error) {
	if _, err := externalDetector(); err != nil {
		return "", nil, err
	}
	var media models.Media
	if err := db.Preload("MediaURL").Where("type = ?", models.MediaTypePhoto).First(&media, mediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", nil, ErrUnknownMedia
		}
		return "", nil, err
	}
	return faceSearchImage(&media)
}
