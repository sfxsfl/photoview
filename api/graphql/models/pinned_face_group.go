package models

// PinnedFaceGroup is a person a user pinned to the side menu for quick access.
type PinnedFaceGroup struct {
	Model
	UserID      int       `gorm:"not null;uniqueIndex:idx_pinned_face_group"`
	User        User      `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID int       `gorm:"not null;uniqueIndex:idx_pinned_face_group;index"`
	FaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
}
