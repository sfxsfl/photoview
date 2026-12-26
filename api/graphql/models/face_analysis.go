package models

// FaceAnalysis records that the external face service analyzed a photo with
// a model. Photos without one for the current model wait in its queue.
type FaceAnalysis struct {
	Model
	MediaID int   `gorm:"not null;uniqueIndex"`
	Media   Media `gorm:"constraint:OnDelete:CASCADE;"`
	// the model of the external face service, e.g. buffalo_l
	Engine string `gorm:"size:32;not null"`
	// the faces found
	Faces int `gorm:"not null;default:0"`
	// why the photo could not be analyzed, or nil
	Error *string
}
