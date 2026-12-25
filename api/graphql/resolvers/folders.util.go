package resolvers

import (
	"context"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/scanner/scanner_queue"
	"gorm.io/gorm"
)

// reloadFaceDetector lets face recognition forget the faces removed with a
// folder, so new photos are not matched against them.
func reloadFaceDetector(ctx context.Context, db *gorm.DB) {
	if face_detection.GlobalFaceDetector == nil {
		return
	}
	if err := face_detection.GlobalFaceDetector.ReloadFacesFromDatabase(db); err != nil {
		log.Warn(ctx, "Could not reload faces after changing a folder", "error", err)
	}
}

// detectFacesInBackground searches photos for faces again, e.g. those of a
// folder taken back into face recognition.
func detectFacesInBackground(db *gorm.DB, media []*models.Media) {
	if face_detection.GlobalFaceDetector == nil || len(media) == 0 {
		return
	}
	go func() {
		for _, m := range media {
			if err := face_detection.GlobalFaceDetector.DetectFaces(db, m); err != nil {
				log.Warn(context.Background(), "Could not detect faces", "path", m.Path, "error", err)
			}
		}
	}()
}

// scanAllUsersInBackground lets the scanner find the photos of a folder that
// is no longer excluded. Every user is scanned, even when the folder of one of
// them is missing, and without keeping the request waiting while the folders
// are walked.
func scanAllUsersInBackground(db *gorm.DB) {
	go func() {
		var users []*models.User
		if err := db.Find(&users).Error; err != nil {
			log.Warn(context.Background(), "Could not list users to scan", "error", err)
			return
		}
		for _, user := range users {
			if err := scanner_queue.AddUserToQueue(user); err != nil {
				log.Warn(context.Background(), "Scanning a user found problems", "user", user.Username, "error", err)
			}
		}
	}()
}
