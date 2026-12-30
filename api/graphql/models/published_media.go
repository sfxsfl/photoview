package models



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

// FaceGroupLink is from the time persons belonged to one user or group: it
// showed a person of another user or group as part of a person, for one user.
// Persons are ones for everybody now; SyncFaceGroupOwners empties the table,
// which stays for databases that have it.
type FaceGroupLink struct {
	Model
	UserID             int       `gorm:"not null;uniqueIndex:idx_face_group_link"`
	User               User      `gorm:"constraint:OnDelete:CASCADE;"`
	FaceGroupID        int       `gorm:"not null;uniqueIndex:idx_face_group_link"`
	FaceGroup          FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
	PrimaryFaceGroupID int       `gorm:"not null;index"`
	PrimaryFaceGroup   FaceGroup `gorm:"constraint:OnDelete:CASCADE;"`
}
