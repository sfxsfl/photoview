package models

import (
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// FaceServiceConfig holds the settings of the external face service, set by
// an admin in the settings. There is one row; the face service gets them with
// every queue request.
type FaceServiceConfig struct {
	ID int `gorm:"primarykey"`
	// the InsightFace model pack, e.g. buffalo_l
	Model string `gorm:"size:32;not null"`
	// how sure the detector must be that it found a face, 0 to 1
	DetThreshold float64 `gorm:"not null"`
	// the smallest face in pixels, at the size the photo is analyzed
	MinFace int `gorm:"not null"`
	// cosine similarity from which a face joins a person with a name
	NamedSimilarity float64 `gorm:"not null"`
	// cosine similarity from which faces form an unnamed person
	UnnamedSimilarity float64 `gorm:"not null"`
	// the face service takes no photos while paused
	Paused bool `gorm:"not null;default:false"`
}

// DefaultFaceServiceConfig are the settings until an admin changes them.
func DefaultFaceServiceConfig() FaceServiceConfig {
	return FaceServiceConfig{
		ID:                1,
		Model:             "buffalo_l",
		DetThreshold:      0.5,
		MinFace:           24,
		NamedSimilarity:   0.48,
		UnnamedSimilarity: 0.55,
	}
}

// GetFaceServiceConfig returns the settings, the defaults when none are saved.
func GetFaceServiceConfig(db *gorm.DB) (FaceServiceConfig, error) {
	var configs []FaceServiceConfig
	if err := db.Limit(1).Find(&configs).Error; err != nil {
		return FaceServiceConfig{}, errors.Wrap(err, "get face service settings")
	}
	if len(configs) == 0 {
		return DefaultFaceServiceConfig(), nil
	}
	return configs[0], nil
}

// SaveFaceServiceConfig saves the settings.
func SaveFaceServiceConfig(db *gorm.DB, config FaceServiceConfig) error {
	config.ID = 1
	return db.Save(&config).Error
}
