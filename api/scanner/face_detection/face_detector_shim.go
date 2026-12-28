//go:build no_face_detection

package face_detection

import (
	"log"
	"time"

	"gorm.io/gorm"
)

func InitializeFaceDetector(db *gorm.DB) error {
	log.Printf("Face detection disabled (at build-time)")
	return nil
}

// LearnedModel tells what the learned model of a person learned from.
type LearnedModel struct {
	Positives int
	Negatives int
	TrainedAt time.Time
}

// LearnedModelOf returns nil: face detection is off.
func LearnedModelOf(faceGroupID int) *LearnedModel { return nil }

// CurrentFaceClusters returns no groups: face detection is off.
func CurrentFaceClusters() FaceClusters { return FaceClusters{} }

// StartFaceClustering fails: face detection is off.
func StartFaceClustering(db *gorm.DB) error { return ErrFaceDetectionOff }
