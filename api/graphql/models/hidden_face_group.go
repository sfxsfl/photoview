package models

import "gorm.io/gorm"

// HiddenFaceGroup is a person a user hid from their people page, e.g. a
// stranger on a crowd photo. Only that user's people page leaves the person
// out: their photos, faces and name stay as they are, and other users still
// see the person.
type HiddenFaceGroup struct {
	Model
	UserID      int       `gorm:"not null;uniqueIndex:idx_hidden_face_group"`
	User        User      `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID int       `gorm:"not null;uniqueIndex:idx_hidden_face_group;index"`
	FaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
}

// HiddenFaceGroupIDs is a subquery of the persons the user hid.
func HiddenFaceGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("hidden_face_groups").Select("face_group_id").Where("user_id = ?", userID)
}
