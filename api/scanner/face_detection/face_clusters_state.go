//go:build !no_face_detection

package face_detection

import (
	"context"
	"log"
	"sync"
	"time"

	"gorm.io/gorm"
)

var (
	clusterMutex sync.Mutex
	clusterState FaceClusters
)

// CurrentFaceClusters returns the latest grouping of the unnamed persons.
func CurrentFaceClusters() FaceClusters {
	clusterMutex.Lock()
	defer clusterMutex.Unlock()
	return clusterState
}

// StartFaceClustering groups the unnamed persons anew in the background,
// unless it is being done already.
func StartFaceClustering(db *gorm.DB) error {
	fd, ok := GlobalFaceDetector.(*faceDetector)
	if !ok {
		return ErrFaceDetectionOff
	}
	clusterMutex.Lock()
	if clusterState.Computing {
		clusterMutex.Unlock()
		return nil
	}
	clusterState.Computing = true
	clusterMutex.Unlock()

	// the request that asked ends before the groups are computed
	db = db.WithContext(context.Background())
	if learnAsync {
		go fd.clusterFaces(db)
	} else {
		fd.clusterFaces(db)
	}
	return nil
}

func (fd *faceDetector) clusterFaces(db *gorm.DB) {
	start := time.Now()
	var clusters []FaceCluster
	named, err := namedFaceGroups(db)
	if err == nil {
		learned := fd.learnedModels(db)
		fd.mutex.Lock()
		samples := append([]faceSample(nil), fd.samples...)
		fd.mutex.Unlock()
		clusters = clusterFaces(samples, named, learned)
	}

	clusterMutex.Lock()
	defer clusterMutex.Unlock()
	clusterState.Computing = false
	if err != nil {
		msg := err.Error()
		clusterState.Error = &msg
		log.Printf("ERROR grouping unnamed persons: %v", err)
		return
	}
	now := time.Now()
	clusterState = FaceClusters{Clusters: clusters, ComputedAt: &now}
	log.Printf("FACES unnamed persons grouped: %d groups in %s", len(clusters), time.Since(start).Round(time.Millisecond))
}
