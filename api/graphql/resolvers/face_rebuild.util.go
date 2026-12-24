package resolvers

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
)

func faceRebuildStatus(s face_detection.RebuildStatus) *models.FaceRebuildStatus {
	return &models.FaceRebuildStatus{
		Running:    s.Running,
		Done:       s.Done,
		Total:      s.Total,
		Kept:       s.Kept,
		Assigned:   s.Assigned,
		NewPersons: s.NewPersons,
		Outliers:   s.Outliers,
		Failed:     s.Failed,
		Error:      s.Error,
		StartedAt:  s.StartedAt,
		FinishedAt: s.FinishedAt,
	}
}
