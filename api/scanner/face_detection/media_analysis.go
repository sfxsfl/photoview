package face_detection

import (
	"sync"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// The states of the face analysis of a photo.
const (
	// the face service is to analyze the photo
	AnalysisPending = "PENDING"
	// the face service analyzed the photo with the model of the settings
	AnalysisDone = "DONE"
	// the face service could not read the photo
	AnalysisFailed = "FAILED"
	// the built-in model finds the faces while scanning; it keeps no record
	AnalysisBuiltIn = "BUILT_IN"
)

// MediaAnalysis is how far the face analysis of a photo got.
type MediaAnalysis struct {
	State      string
	Faces      int
	Error      *string
	AnalyzedAt *time.Time
	// the face service is paused in the settings
	Paused bool
	// the face service asked for photos in the last few minutes
	ServiceOnline bool
}

// priority holds the photos a user asked to analyze, and since when: the face
// service gets them before all others. It is lost on a restart; the photos
// then wait in the queue as any other.
var (
	priorityMutex sync.Mutex
	priority      = map[int]time.Time{}
)

const priorityTTL = time.Hour

// priorityIDs returns the photos asked for in the last hour.
func priorityIDs() []int {
	priorityMutex.Lock()
	defer priorityMutex.Unlock()
	ids := make([]int, 0, len(priority))
	for id, since := range priority {
		if time.Since(since) > priorityTTL {
			delete(priority, id)
			continue
		}
		ids = append(ids, id)
	}
	return ids
}

func isPriority(mediaID int) bool {
	priorityMutex.Lock()
	defer priorityMutex.Unlock()
	since, ok := priority[mediaID]
	return ok && time.Since(since) <= priorityTTL
}

func dropPriority(mediaID int) {
	priorityMutex.Lock()
	delete(priority, mediaID)
	priorityMutex.Unlock()
}

// priorityFirst orders the photos asked for before all others.
func priorityFirst(db *gorm.DB, ids []int) *gorm.DB {
	if len(ids) == 0 {
		return db
	}
	return db.Order(clause.OrderBy{Expression: clause.Expr{
		SQL:                "CASE WHEN media.id IN ? THEN 0 ELSE 1 END",
		Vars:               []interface{}{ids},
		WithoutParentheses: true,
	}})
}

// MediaAnalysisState tells how far the face analysis of the photo got.
func MediaAnalysisState(db *gorm.DB, mediaID int) (MediaAnalysis, error) {
	if !ExternalFaceEngine() {
		return MediaAnalysis{State: AnalysisBuiltIn}, nil
	}
	config := CurrentServiceConfig()
	s := MediaAnalysis{
		State:         AnalysisPending,
		Paused:        config.Paused,
		ServiceOnline: time.Since(ServiceLastSeen()) < 5*time.Minute,
	}
	var analysis models.FaceAnalysis
	if err := db.Where("media_id = ? AND engine = ?", mediaID, config.Model).Limit(1).Find(&analysis).Error; err != nil {
		return s, err
	}
	if analysis.ID == 0 {
		return s, nil
	}
	s.Faces = analysis.Faces
	s.AnalyzedAt = &analysis.UpdatedAt
	s.State = AnalysisDone
	if analysis.Error != nil {
		s.State = AnalysisFailed
		s.Error = analysis.Error
	}
	return s, nil
}

// AnalyzeMedia has the faces of the photo found again. The face service gets
// the photo next, also from a folder left out of face recognition. Faces
// recognition gave a person are recognized anew; faces a user gave their
// person, "is not" answers and places without a face stay, see applyExternal. The built-in
// model searches a photo only while it has no faces found yet.
func AnalyzeMedia(db *gorm.DB, media *models.Media) error {
	if !ExternalFaceEngine() {
		if GlobalFaceDetector == nil {
			return ErrNotExternal
		}
		return GlobalFaceDetector.DetectFaces(db, media)
	}
	if err := db.Where("media_id = ?", media.ID).Delete(&models.FaceAnalysis{}).Error; err != nil {
		return err
	}
	priorityMutex.Lock()
	priority[media.ID] = time.Now()
	priorityMutex.Unlock()
	return nil
}
