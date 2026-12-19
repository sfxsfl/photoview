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
// Exactly one of UserGroupID and UserID is set.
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
}
