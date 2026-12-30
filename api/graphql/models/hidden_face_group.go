package models

import "gorm.io/gorm"

// HiddenFaceGroup is a person a user hid from their people page, e.g. a
// stranger on a crowd photo. Their photos, faces and name stay as they are.
// What an admin hides is hidden for everybody (ForAll); what other users
// hide only from their own people page.
type HiddenFaceGroup struct {
	Model
	UserID      int       `gorm:"not null;uniqueIndex:idx_hidden_face_group"`
	User        User      `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID int       `gorm:"not null;uniqueIndex:idx_hidden_face_group;index"`
	FaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
	// ForAll hides the person from the people page of every user
	ForAll bool `gorm:"not null;default:false"`
}

// HiddenFaceGroupIDs is a subquery of the persons hidden from the user's
// people page: by the user, or by an admin for everybody.
func HiddenFaceGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("hidden_face_groups").Select("face_group_id").Where("(user_id = ? OR for_all = ?)", userID, true)
}
