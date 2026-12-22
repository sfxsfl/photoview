package models

import "gorm.io/gorm"

// FaceRejection remembers that the user removed a face from a person, so
// recognizing unlabeled faces does not put it back.
type FaceRejection struct {
	Model
	ImageFaceID int       `gorm:"not null;uniqueIndex:idx_face_rejection"`
	ImageFace   ImageFace `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID int       `gorm:"not null;uniqueIndex:idx_face_rejection"`
	FaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
}

// RejectFaces records that the image faces do not show the person faceGroupID.
func RejectFaces(tx *gorm.DB, imageFaceIDs []int, faceGroupID int) error {
	for _, id := range imageFaceIDs {
		rejection := FaceRejection{ImageFaceID: id, FaceGroupID: faceGroupID}
		if err := tx.Where(rejection).FirstOrCreate(&rejection).Error; err != nil {
			return err
		}
	}
	return nil
}
