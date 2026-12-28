//go:build !no_face_detection

package face_detection

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

const (
	// the models are learned anew this long after users changed faces at the
	// earliest: a user going through faces changes many in a row
	relearnAfterChange = 5 * time.Minute
	// and at the latest after this long, e.g. for persons named since
	relearnAlways = 30 * time.Minute
)

// learnAsync learns the models in the background; tests learn them at once.
var learnAsync = true

// learnedState holds the learned models of the persons.
type learnedState struct {
	mutex     sync.Mutex
	models    map[learnedKey]*personModel
	trainedAt time.Time
	changedAt time.Time
	learning  bool
}

// learnedModels returns the learned models, and starts learning them anew
// when users changed faces since. Until the new models are learned, the old
// ones are used.
func (fd *faceDetector) learnedModels(db *gorm.DB) map[learnedKey]*personModel {
	l := &fd.learned
	l.mutex.Lock()
	since := time.Since(l.trainedAt)
	stale := l.trainedAt.IsZero() || since > relearnAlways ||
		(l.changedAt.After(l.trainedAt) && since > relearnAfterChange)
	start := stale && !l.learning
	if start {
		l.learning = true
	}
	l.mutex.Unlock()

	if start {
		// the request db comes from may end before the models are learned
		db = db.WithContext(context.Background())
		if learnAsync {
			go fd.learn(db)
		} else {
			fd.learn(db)
		}
	}

	l.mutex.Lock()
	defer l.mutex.Unlock()
	return l.models
}

// learn trains the models of all persons anew.
func (fd *faceDetector) learn(db *gorm.DB) {
	start := time.Now()
	learned, err := fd.trainModels(db)

	l := &fd.learned
	l.mutex.Lock()
	defer l.mutex.Unlock()
	l.learning = false
	l.trainedAt = start
	if err != nil {
		log.Printf("ERROR learned face recognition: %v", err)
		return
	}
	l.models = learned
	log.Printf("FACES learned face recognition: models of %d persons learned in %s", len(learned), time.Since(start).Round(time.Millisecond))
}

func (fd *faceDetector) trainModels(db *gorm.DB) (map[learnedKey]*personModel, error) {
	named, err := namedFaceGroups(db)
	if err != nil {
		return nil, err
	}
	rejected, err := allRejections(db)
	if err != nil {
		return nil, err
	}
	fd.mutex.Lock()
	samples := append([]faceSample(nil), fd.samples...)
	fd.mutex.Unlock()
	return trainPersonModels(samples, named, rejected), nil
}

// facesChanged records that users changed faces: the models are learned anew.
func (fd *faceDetector) facesChanged() {
	fd.learned.mutex.Lock()
	fd.learned.changedAt = time.Now()
	fd.learned.mutex.Unlock()
}

// allRejections returns, per face, the persons users said it isn't.
func allRejections(db *gorm.DB) (map[int]map[int32]bool, error) {
	var rejections []models.FaceRejection
	if err := db.Select("image_face_id", "face_group_id").Find(&rejections).Error; err != nil {
		return nil, err
	}
	rejected := map[int]map[int32]bool{}
	for _, r := range rejections {
		if rejected[r.ImageFaceID] == nil {
			rejected[r.ImageFaceID] = map[int32]bool{}
		}
		rejected[r.ImageFaceID][int32(r.FaceGroupID)] = true
	}
	return rejected, nil
}

// LearnedModel tells what the learned model of a person learned from.
type LearnedModel struct {
	// the person's confirmed faces
	Positives int
	// faces users said aren't the person, and confirmed faces of others
	Negatives int
	TrainedAt time.Time
}

// LearnedModelOf returns what the person's learned model learned from, nil
// when the person has no model (yet).
func LearnedModelOf(faceGroupID int) *LearnedModel {
	fd, ok := GlobalFaceDetector.(*faceDetector)
	if !ok {
		return nil
	}
	fd.learned.mutex.Lock()
	defer fd.learned.mutex.Unlock()
	var best *personModel
	for key, m := range fd.learned.models {
		if key.faceGroupID == int32(faceGroupID) && (best == nil || m.positives > best.positives) {
			best = m
		}
	}
	if best == nil {
		return nil
	}
	return &LearnedModel{Positives: best.positives, Negatives: best.negatives, TrainedAt: fd.learned.trainedAt}
}
