package models

import (
	"gorm.io/gorm"
)

// UserGroup gives its members view access to a set of albums.
//
// Like user_albums, user_group_albums holds every album the group can see,
// sub-albums included, not just the top-level ones the admin picked: the
// scanner copies a parent's groups to each new sub-album. A group grants
// viewing only; ownership (user_albums) is what lets a user scan, change
// covers or create share links.
//
// The table is not called "groups" because GROUPS is a reserved word in MySQL 8.
type UserGroup struct {
	Model
	Name    string  `gorm:"not null;unique;size:128"`
	Members []User  `gorm:"many2many:user_group_members;constraint:OnDelete:CASCADE;"`
	Albums  []Album `gorm:"many2many:user_group_albums;constraint:OnDelete:CASCADE;"`
}

// UserGroupMember is the join table between groups and their members.
type UserGroupMember struct {
	UserGroupID int `gorm:"primaryKey;autoIncrement:false"`
	UserID      int `gorm:"primaryKey;autoIncrement:false;index"`
}

// UserGroupAlbum is the join table between groups and the albums they can see.
type UserGroupAlbum struct {
	UserGroupID int `gorm:"primaryKey;autoIncrement:false"`
	AlbumID     int `gorm:"primaryKey;autoIncrement:false;index"`
}

// ViewableAlbumIDs is a subquery of the IDs of every album the user can view:
// the albums they own and the albums of every group they are a member of.
func ViewableAlbumIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Raw(`
		SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?
		UNION
		SELECT user_group_albums.album_id FROM user_group_albums
			JOIN user_group_members ON user_group_members.user_group_id = user_group_albums.user_group_id
			WHERE user_group_members.user_id = ?`,
		userID, userID)
}

// ViewableAlbums returns every album the user can view, see ViewableAlbumIDs.
func (user *User) ViewableAlbums(db *gorm.DB) ([]Album, error) {
	var albums []Album
	err := db.Where("id IN (?)", ViewableAlbumIDs(db, user.ID)).Find(&albums).Error
	return albums, err
}

// CanViewAlbum reports whether the user owns the album or one of its parents,
// or can see it through a group.
func (user *User) CanViewAlbum(db *gorm.DB, album *Album) (bool, error) {
	filter := func(query *gorm.DB) *gorm.DB {
		return query.Where("id IN (?)", ViewableAlbumIDs(db, user.ID))
	}

	viewableParents, err := album.GetParents(db, filter)
	if err != nil {
		return false, err
	}

	return len(viewableParents) > 0, nil
}

// AddAlbumTreeToGroup gives the group access to the album and all its current
// sub-albums. Albums the group already has are skipped.
func AddAlbumTreeToGroup(db *gorm.DB, groupID int, album *Album) error {
	tree, err := album.GetChildren(db, nil) // includes the album itself
	if err != nil {
		return err
	}

	for _, a := range tree {
		if err := db.Exec(`
			INSERT INTO user_group_albums (user_group_id, album_id)
			SELECT ?, ? WHERE NOT EXISTS (
				SELECT 1 FROM user_group_albums WHERE user_group_id = ? AND album_id = ?)`,
			groupID, a.ID, groupID, a.ID).Error; err != nil {
			return err
		}
	}

	return nil
}

// RemoveAlbumTreeFromGroup takes the album and all its sub-albums away from the group.
func RemoveAlbumTreeFromGroup(db *gorm.DB, groupID int, album *Album) error {
	tree, err := album.GetChildren(db, nil)
	if err != nil {
		return err
	}

	ids := make([]int, len(tree))
	for i, a := range tree {
		ids[i] = a.ID
	}

	return db.Exec("DELETE FROM user_group_albums WHERE user_group_id = ? AND album_id IN (?)", groupID, ids).Error
}

// InheritParentGroups gives an album every group its parent album has.
// The scanner calls it for each album it visits, so new sub-albums of a
// group's album become visible to the group too.
func InheritParentGroups(db *gorm.DB, album *Album) error {
	if album.ParentAlbumID == nil {
		return nil
	}

	return db.Exec(`
		INSERT INTO user_group_albums (user_group_id, album_id)
		SELECT parent.user_group_id, ? FROM user_group_albums parent
		WHERE parent.album_id = ? AND NOT EXISTS (
			SELECT 1 FROM user_group_albums existing
			WHERE existing.user_group_id = parent.user_group_id AND existing.album_id = ?)`,
		album.ID, *album.ParentAlbumID, album.ID).Error
}

// GroupRootAlbums returns the top-level albums of a group: those whose parent
// the group can't see.
func GroupRootAlbums(db *gorm.DB, groupID int) ([]*Album, error) {
	groupAlbumIDs := db.Table("user_group_albums").Select("album_id").Where("user_group_id = ?", groupID)

	var albums []*Album
	err := db.
		Where("id IN (?)", groupAlbumIDs).
		Where("parent_album_id IS NULL OR parent_album_id NOT IN (?)", groupAlbumIDs).
		Order("path ASC").
		Find(&albums).Error

	return albums, err
}
