package models

import "gorm.io/gorm"

// PublishedMedia is a photo its owner moved from their own folder into the
// Public folder of one of their groups, to share it with the group, e.g. the
// photos of a person they also are in the group. It stays theirs: only they
// can take it back, which moves it back to where it came from.
type PublishedMedia struct {
	Model
	MediaID     int       `gorm:"not null;uniqueIndex"`
	Media       Media     `gorm:"constraint:OnDelete:CASCADE;"`
	UserID      int       `gorm:"not null;index"`
	User        User      `gorm:"constraint:OnDelete:CASCADE;"`
	UserGroupID int       `gorm:"not null"`
	UserGroup   UserGroup `gorm:"constraint:OnDelete:CASCADE;"`
	// OriginPath is the folder the photo came from, to move it back to
	OriginPath string `gorm:"not null"`
	// OriginFaceGroupID is the user's own person the photo was shared for,
	// FaceGroupID the group's person it became; taking the photo back gives
	// the face to the own person again. Either may be gone by then.
	OriginFaceGroupID *int
	FaceGroupID       *int
}

// TableName keeps a plain plural (gorm would say "published_media").
func (PublishedMedia) TableName() string { return "published_media" }

// FaceGroupLink shows a person of another scope as part of a person, for
// one user only: e.g. Stefan of the user's own photos as part of Stefan of
// the family's photos. Nothing else changes: the faces, the face recognition
// and what other users see stay as they are.
type FaceGroupLink struct {
	Model
	UserID             int       `gorm:"not null;uniqueIndex:idx_face_group_link"`
	User               User      `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID        int       `gorm:"not null;uniqueIndex:idx_face_group_link"`
	FaceGroup          FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
	PrimaryFaceGroupID int       `gorm:"not null;index"`
	PrimaryFaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
}

// LinkedFaceGroupIDs is a subquery of the persons the user shows as part of
// another person.
func LinkedFaceGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("face_group_links").Select("face_group_id").Where("user_id = ?", userID)
}

// PersonFaceGroupIDs returns the person and the persons the user shows as
// part of them.
func PersonFaceGroupIDs(db *gorm.DB, userID, faceGroupID int) ([]int, error) {
	var linked []int
	if err := db.Model(&FaceGroupLink{}).
		Where("user_id = ? AND primary_face_group_id = ?", userID, faceGroupID).
		Order("face_group_id").
		Pluck("face_group_id", &linked).Error; err != nil {
		return nil, err
	}
	return append([]int{faceGroupID}, linked...), nil
}
