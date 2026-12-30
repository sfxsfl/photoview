package models

import (
	"gorm.io/gorm"
)

// FaceScope was the owner of a person: one user, for photos in their own
// folders, or one group. Persons are now ones for everybody (see
// SyncFaceGroupOwners): every scope is the zero scope, and what a user may
// see only limits which photos of a person they see. The type stays for the
// person collections, which still belong to a user or a group.
type FaceScope struct {
	UserID      int
	UserGroupID int
}

// IsZero reports the scope of everybody.
func (s FaceScope) IsZero() bool {
	return s.UserID == 0 && s.UserGroupID == 0
}

// Scope returns the scope the person belongs to.
func (g *FaceGroup) Scope() FaceScope {
	var s FaceScope
	if g.OwnerUserID != nil {
		s.UserID = *g.OwnerUserID
	}
	if g.OwnerUserGroupID != nil {
		s.UserGroupID = *g.OwnerUserGroupID
	}
	return s
}

// SetScope makes the person belong to the scope.
func (g *FaceGroup) SetScope(s FaceScope) {
	g.OwnerUserID, g.OwnerUserGroupID = nil, nil
	if s.UserGroupID != 0 {
		id := s.UserGroupID
		g.OwnerUserGroupID = &id
	} else if s.UserID != 0 {
		id := s.UserID
		g.OwnerUserID = &id
	}
}

// VisibleFaceGroupIDs is a subquery of the persons the user sees: those on
// at least one photo of the user's own or their groups' albums that is not in
// the trash. An admin who owns all folders sees all persons.
func VisibleFaceGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	// DISTINCT keeps Postgres from checking the subquery again for every row
	// of a query that joins the faces themselves: on many faces that took
	// minutes instead of milliseconds.
	return db.Table("image_faces").Distinct("image_faces.face_group_id").
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where("media.album_id IN (?)", BrowsableAlbumIDs(db, userID)).
		Where("media.trashed = ?", false)
}

// EditableAlbumIDs is a subquery of the albums whose faces the user may
// change, which then changes them for everybody: an admin those of their own
// and their groups' albums, any other user those of the albums they own.
// Members of a group who do not own its folders only look at its persons.
func EditableAlbumIDs(db *gorm.DB, user *User) *gorm.DB {
	if user.Admin {
		return BrowsableAlbumIDs(db, user.ID)
	}
	return db.Table("user_albums").Select("user_albums.album_id").Where("user_albums.user_id = ?", user.ID)
}

// EditableFaceGroupIDs is a subquery of the persons the user may rename or
// merge: those with at least one face the user may change.
func EditableFaceGroupIDs(db *gorm.DB, user *User) *gorm.DB {
	// DISTINCT for the same reason as in VisibleFaceGroupIDs.
	return db.Table("image_faces").Distinct("image_faces.face_group_id").
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where("media.album_id IN (?)", EditableAlbumIDs(db, user)).
		Where("media.trashed = ?", false)
}

// UserInScope reports whether the user's persons include those of the scope;
// with persons for everybody, every user's do.
func UserInScope(db *gorm.DB, userID int, scope FaceScope) (bool, error) {
	return true, nil
}

// FaceScopes gives the scope of the photos of each album.
type FaceScopes struct{}

// ForAlbum returns the scope of the photos of the album: everybody's.
func (s *FaceScopes) ForAlbum(albumID int) FaceScope {
	return FaceScope{}
}

// LoadFaceScopes returns the scopes of the albums.
func LoadFaceScopes(db *gorm.DB) (*FaceScopes, error) {
	return &FaceScopes{}, nil
}

// MediaFaceScope returns the scope of the faces on the media: everybody's.
func MediaFaceScope(db *gorm.DB, media *Media) (FaceScope, error) {
	return FaceScope{}, nil
}
