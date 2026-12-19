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
