package face_detection

import (
	"errors"
	"log"
	"sync"
	"time"

	"gorm.io/gorm"
)

// RebuildStatus tells how far rebuilding the face recognition got.
type RebuildStatus struct {
	Running bool
	// photos searched, of Total
	Done  int
	Total int
	// faces that stayed with their named person
	Kept int
	// faces given to a person by the recognition
	Assigned int
	// persons without a name, made for faces that matched no one
	NewPersons int
	// faces taken from a named person, as they didn't look like its other faces
	Outliers int
	// photos that couldn't be searched: they keep their faces
	Failed     int
	Error      *string
	StartedAt  *time.Time
	FinishedAt *time.Time
}

var (
	ErrRebuildRunning   = errors.New("the face recognition is being rebuilt already")
	ErrFaceDetectionOff = errors.New("face detection is disabled")
	rebuildMutex        sync.Mutex
	rebuildStatus       RebuildStatus
)

// CurrentRebuildStatus returns how far the last rebuild got.
func CurrentRebuildStatus() RebuildStatus {
	rebuildMutex.Lock()
	defer rebuildMutex.Unlock()
	return rebuildStatus
}

func updateRebuildStatus(update func(*RebuildStatus)) {
	rebuildMutex.Lock()
	defer rebuildMutex.Unlock()
	update(&rebuildStatus)
}

// rebuilder is implemented by the face detector of builds with face detection
type rebuilder interface {
	RebuildFaces(db *gorm.DB) error
}

// StartRebuild searches all photos for faces again, in the background, and
// sorts them into persons anew. Persons with a name keep their faces, where
// the new faces are found at the same place as the old ones.
func StartRebuild(db *gorm.DB) error {
	detector, ok := GlobalFaceDetector.(rebuilder)
	if !ok || GlobalFaceDetector == nil {
		return ErrFaceDetectionOff
	}

	rebuildMutex.Lock()
	if rebuildStatus.Running {
		rebuildMutex.Unlock()
		return ErrRebuildRunning
	}
	now := time.Now()
	rebuildStatus = RebuildStatus{Running: true, StartedAt: &now}
	rebuildMutex.Unlock()

	go func() {
		err := detector.RebuildFaces(db)
		updateRebuildStatus(func(s *RebuildStatus) {
			s.Running = false
			finished := time.Now()
			s.FinishedAt = &finished
			if err != nil {
				msg := err.Error()
				s.Error = &msg
			}
		})
		if err != nil {
			log.Printf("Rebuilding the face recognition failed: %v\n", err)
		} else {
			s := CurrentRebuildStatus()
			log.Printf("Rebuilt the face recognition: %d photos, %d faces kept, %d assigned, %d new persons, %d outliers, %d photos failed\n",
				s.Done, s.Kept, s.Assigned, s.NewPersons, s.Outliers, s.Failed)
		}
	}()

	return nil
}
