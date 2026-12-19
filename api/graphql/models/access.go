package models

import (
	"gorm.io/gorm"
)

// A user can see an album when they own it (user_albums), when one of their
// groups has it (user_group_albums), or when it or one of its parent albums
// was shared with them or one of their groups (album_shares). A single media
// can also be shared on its own (media_shares).
//
// user_albums and user_group_albums list every album, sub-albums included.
// album_shares only lists the album that was shared, so its sub-albums are
// found recursively here. That keeps sharing independent of the scanner.

// userGroupIDs is a subquery of the IDs of the groups the user is a member of.
func userGroupIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", userID)
}

// BrowsableAlbumIDs is a subquery of the IDs of the albums that make up the
// user's own album tree: the albums they own and their groups' albums.
// Albums shared with the user are left out; they appear under "Shared with me".
func BrowsableAlbumIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Raw(`
		SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?
		UNION
		SELECT user_group_albums.album_id FROM user_group_albums
			JOIN user_group_members ON user_group_members.user_group_id = user_group_albums.user_group_id
			WHERE user_group_members.user_id = ?`,
		userID, userID)
}

// BrowsableAlbums returns the albums of the user's own album tree, see BrowsableAlbumIDs.
func (user *User) BrowsableAlbums(db *gorm.DB) ([]Album, error) {
	var albums []Album
	err := db.Where("id IN (?)", BrowsableAlbumIDs(db, user.ID)).Find(&albums).Error
	return albums, err
}

// ViewableAlbumIDs is a subquery of the IDs of every album the user can view:
// their own and their groups' albums, plus albums shared with them or their
// groups, including all sub-albums of shared albums.
func ViewableAlbumIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Raw(`
		WITH RECURSIVE shared_album_tree(id) AS (
			SELECT album_shares.album_id FROM album_shares
				WHERE album_shares.user_id = ? OR album_shares.user_group_id IN (?)
			UNION
			SELECT albums.id FROM albums JOIN shared_album_tree ON albums.parent_album_id = shared_album_tree.id
		)
		SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?
		UNION
		SELECT user_group_albums.album_id FROM user_group_albums
			JOIN user_group_members ON user_group_members.user_group_id = user_group_albums.user_group_id
			WHERE user_group_members.user_id = ?
		UNION
		SELECT shared_album_tree.id FROM shared_album_tree`,
		userID, userGroupIDs(db, userID), userID, userID)
}

// SharedMediaIDs is a subquery of the IDs of the media that were shared on
// their own with the user or one of their groups.
func SharedMediaIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("media_shares").Select("media_shares.media_id").
		Where("media_shares.user_id = ? OR media_shares.user_group_id IN (?)", userID, userGroupIDs(db, userID))
}

// WhereMediaViewable limits a query on the media table to media the user can view.
func WhereMediaViewable(db *gorm.DB, query *gorm.DB, userID int) *gorm.DB {
	return query.Where("(media.album_id IN (?) OR media.id IN (?))",
		ViewableAlbumIDs(db, userID), SharedMediaIDs(db, userID))
}

// CanViewAlbum reports whether the user can view the album or one of its
// parents, see ViewableAlbumIDs.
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

// CanViewMedia reports whether the user can view the media, through its album
// or because it was shared on its own.
func (user *User) CanViewMedia(db *gorm.DB, media *Media) (bool, error) {
	var count int64
	err := WhereMediaViewable(db, db.Model(&Media{}), user.ID).
		Where("media.id = ?", media.ID).
		Count(&count).Error

	return count > 0, err
}
