package face_detection

import (
	"sync"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// ExternalModels are the model packs the face service has.
var ExternalModels = []string{"buffalo_l", "buffalo_s"}

var (
	serviceMutex  sync.Mutex
	serviceConfig = models.DefaultFaceServiceConfig()
	// when the face service last asked for photos
	serviceLastSeen time.Time
)

// LoadServiceConfig reads the settings of the face service from the database.
func LoadServiceConfig(db *gorm.DB) error {
	config, err := models.GetFaceServiceConfig(db)
	if err != nil {
		return err
	}
	serviceMutex.Lock()
	serviceConfig = config
	serviceMutex.Unlock()
	return nil
}

// CurrentServiceConfig returns the settings of the face service.
func CurrentServiceConfig() models.FaceServiceConfig {
	serviceMutex.Lock()
	defer serviceMutex.Unlock()
	return serviceConfig
}

// ErrInvalidSettings are settings of the face service out of range
var ErrInvalidSettings = errors.New("invalid face service settings")

// SaveServiceConfig checks and saves the settings of the face service. They
// apply to the next queue request of the face service, and to the next faces
// Photoview sorts into persons.
func SaveServiceConfig(db *gorm.DB, config models.FaceServiceConfig) error {
	known := false
	for _, m := range ExternalModels {
		known = known || m == config.Model
	}
	switch {
	case !known:
		return errors.Wrapf(ErrInvalidSettings, "unknown model %q", config.Model)
	case config.DetThreshold < 0.2 || config.DetThreshold > 0.95:
		return errors.Wrap(ErrInvalidSettings, "the detection threshold must be between 0.2 and 0.95")
	case config.MinFace < 8 || config.MinFace > 400:
		return errors.Wrap(ErrInvalidSettings, "the smallest face must be between 8 and 400 pixels")
	case config.NamedSimilarity < 0.2 || config.NamedSimilarity > 0.9 || config.UnnamedSimilarity < 0.2 || config.UnnamedSimilarity > 0.9:
		return errors.Wrap(ErrInvalidSettings, "the similarities must be between 0.2 and 0.9")
	case config.UnnamedSimilarity < config.NamedSimilarity:
		return errors.Wrap(ErrInvalidSettings, "unnamed persons need at least the similarity of named persons")
	}
	if err := models.SaveFaceServiceConfig(db, config); err != nil {
		return err
	}
	return LoadServiceConfig(db)
}

func touchService() {
	serviceMutex.Lock()
	serviceLastSeen = time.Now()
	serviceMutex.Unlock()
}

// ServiceLastSeen returns when the face service last asked for photos, the
// zero time when not since Photoview started.
func ServiceLastSeen() time.Time {
	serviceMutex.Lock()
	defer serviceMutex.Unlock()
	return serviceLastSeen
}

// externalMetric returns the limits for ArcFace descriptors from the
// similarities in the settings. The squared distance of descriptors of length
// 1 is 2·(1 − cosine similarity).
func externalMetric() faceMetric {
	config := CurrentServiceConfig()
	distance := func(similarity float64) float32 { return float32(2 * (1 - similarity)) }
	return faceMetric{
		namedMax:   distance(config.NamedSimilarity),
		unnamedMax: distance(config.UnnamedSimilarity),
		smallMax:   distance(min(0.95, config.UnnamedSimilarity+0.05)),
		outlier:    arcFaceMetric.outlier,
	}
}

// RetryFailedAnalyses queues the photos the face service could not read again.
func RetryFailedAnalyses(db *gorm.DB) (int64, error) {
	result := db.Where("error IS NOT NULL").Delete(&models.FaceAnalysis{})
	return result.RowsAffected, result.Error
}
