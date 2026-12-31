package models

// AlbumShare lets a group or a single user view an album and its sub-albums.
// Exactly one of UserGroupID and UserID is set.
type AlbumShare struct {
	Model
	AlbumID     int        `gorm:"not null;index"`
	Album       Album      `gorm:"constraint:OnDelete:CASCADE;"`
	SharedByID  int        `gorm:"not null;index"`
	SharedBy    User       `gorm:"constraint:OnDelete:CASCADE;"`
	UserGroupID *int       `gorm:"index"`
	UserGroup   *UserGroup `gorm:"constraint:OnDelete:CASCADE;"`
	UserID      *int       `gorm:"index"`
	User        *User      `gorm:"constraint:OnDelete:CASCADE;"`
}

// MediaShare lets a group or a single user view a single media.
// Exactly one of UserGroupID and UserID is set. A share made because the
// owner shared a tag of the media together with its photos names that tag
// share (TagShareID); it goes with the tag share, the tag or the tag on the
// media.
type MediaShare struct {
	Model
	MediaID     int        `gorm:"not null;index"`
	Media       Media      `gorm:"constraint:OnDelete:CASCADE;"`
	SharedByID  int        `gorm:"not null;index"`
	SharedBy    User       `gorm:"constraint:OnDelete:CASCADE;"`
	UserGroupID *int       `gorm:"index"`
	UserGroup   *UserGroup `gorm:"constraint:OnDelete:CASCADE;"`
	UserID      *int       `gorm:"index"`
	User        *User      `gorm:"constraint:OnDelete:CASCADE;"`
	TagShareID  *int       `gorm:"index"`
}
