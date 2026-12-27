package models

import (
	"gorm.io/gorm"
)

// FaceScope says whose persons the faces on a photo belong to: the persons of
// one user, for photos in their own folders, or the persons of one group, for
// photos in the group's folders. The recognition compares faces only within
// a scope, and a user sees only the persons of their scopes: faces on private
// photos never mix with, or name, persons of other users.
type FaceScope struct {
	UserID      int
	UserGroupID int
}

// IsZero reports a photo nobody owns.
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

// VisibleFaceGroupIDs is a subquery of the persons the user sees: their own
// and those of their groups.
func VisibleFaceGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("face_groups").Select("face_groups.id").
		Where("face_groups.owner_user_id = ? OR face_groups.owner_user_group_id IN (?)", userID, userGroupIDs(db, userID))
}

// UserInScope reports whether the user's persons include those of the scope:
// it is the user's own, or that of one of their groups.
func UserInScope(db *gorm.DB, userID int, scope FaceScope) (bool, error) {
	if scope.UserGroupID != 0 {
		var count int64
		err := db.Table("user_group_members").
			Where("user_group_id = ? AND user_id = ?", scope.UserGroupID, userID).
			Count(&count).Error
		return count > 0, err
	}
	return scope.UserID == userID, nil
}

// FaceScopes gives the scope of the photos of each album.
type FaceScopes struct {
	byAlbum map[int]FaceScope
}

// ForAlbum returns the scope of the photos of the album.
func (s *FaceScopes) ForAlbum(albumID int) FaceScope {
	return s.byAlbum[albumID]
}

// LoadFaceScopes works out the scope of every album. An album of a group
// belongs to the group. Otherwise it belongs to its owner; of several owners,
// to the one whose own folder is closest above it: of an admin who owns all
// photos and the user who owns a sub-folder, the user.
func LoadFaceScopes(db *gorm.DB) (*FaceScopes, error) {
	type albumRow struct {
		ID            int
		ParentAlbumID *int
	}
	var albums []albumRow
	if err := db.Table("albums").Select("id, parent_album_id").Scan(&albums).Error; err != nil {
		return nil, err
	}
	parent := make(map[int]int, len(albums))
	for _, a := range albums {
		if a.ParentAlbumID != nil {
			parent[a.ID] = *a.ParentAlbumID
		}
	}

	type ownerRow struct {
		AlbumID int
		UserID  int
	}
	var owners []ownerRow
	if err := db.Table("user_albums").Select("album_id, user_id").Scan(&owners).Error; err != nil {
		return nil, err
	}
	ownedBy := map[int][]int{}
	owns := map[[2]int]bool{}
	for _, o := range owners {
		ownedBy[o.AlbumID] = append(ownedBy[o.AlbumID], o.UserID)
		owns[[2]int{o.UserID, o.AlbumID}] = true
	}

	type groupRow struct {
		AlbumID     int
		UserGroupID int
	}
	var groupAlbums []groupRow
	if err := db.Table("user_group_albums").Select("album_id, user_group_id").Order("user_group_id").Scan(&groupAlbums).Error; err != nil {
		return nil, err
	}
	groupOf := map[int]int{}
	for _, g := range groupAlbums {
		if _, ok := groupOf[g.AlbumID]; !ok {
			groupOf[g.AlbumID] = g.UserGroupID
		}
	}

	scopes := &FaceScopes{byAlbum: make(map[int]FaceScope, len(albums))}
	for _, a := range albums {
		if groupID, ok := groupOf[a.ID]; ok {
			scopes.byAlbum[a.ID] = FaceScope{UserGroupID: groupID}
			continue
		}

		best, bestDepth := 0, -1
		for _, userID := range ownedBy[a.ID] {
			// how far up the user's ownership reaches
			depth := 0
			for id, ok := parent[a.ID]; ok && owns[[2]int{userID, id}]; id, ok = parent[id] {
				depth++
			}
			if bestDepth < 0 || depth < bestDepth || (depth == bestDepth && userID < best) {
				best, bestDepth = userID, depth
			}
		}
		if best != 0 {
			scopes.byAlbum[a.ID] = FaceScope{UserID: best}
		}
	}

	return scopes, nil
}

// MediaFaceScope returns the scope of the faces on the media.
func MediaFaceScope(db *gorm.DB, media *Media) (FaceScope, error) {
	scopes, err := LoadFaceScopes(db)
	if err != nil {
		return FaceScope{}, err
	}
	return scopes.ForAlbum(media.AlbumID), nil
}
