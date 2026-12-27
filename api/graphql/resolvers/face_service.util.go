package resolvers

import (
	"gorm.io/gorm"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
)

func faceServiceStatus(db *gorm.DB) (*models.FaceServiceStatus, error) {
	config := face_detection.CurrentServiceConfig()
	counts, err := face_detection.ExternalAnalysisStatus(db)
	if err != nil {
		return nil, err
	}
	failures, err := face_detection.ExternalFailures(db, 20)
	if err != nil {
		return nil, err
	}

	status := &models.FaceServiceStatus{
		External: face_detection.ExternalFaceEngine(),
		KeySet:   face_detection.FaceAPIKey() != "",
		Settings: &models.FaceServiceSettings{
			Model:             config.Model,
			Models:            face_detection.ExternalModels,
			DetThreshold:      config.DetThreshold,
			MinFace:           config.MinFace,
			NamedSimilarity:   config.NamedSimilarity,
			UnnamedSimilarity: config.UnnamedSimilarity,
			Paused:            config.Paused,
		},
		Photos:    int(counts.Photos),
		Analyzed:  int(counts.Analyzed),
		Failed:    int(counts.Failed),
		Pending:   int(counts.Pending),
		Faces:     int(counts.Faces),
		PerMinute: counts.PerMinute,
		Failures:  make([]*models.FaceServiceFailure, len(failures)),
	}
	if seen := face_detection.ServiceLastSeen(); !seen.IsZero() {
		status.LastSeen = &seen
	}
	for i, f := range failures {
		status.Failures[i] = &models.FaceServiceFailure{MediaID: f.MediaID, Path: f.Path, Error: f.Error}
	}
	return status, nil
}
