package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// When the owner shares a tag with a group together with its photos, the
// group also sees the photos with the tag it could not see so far. Each of
// them gets a media share naming the tag share; the folders stay as they are.
// Only photos in the owner's own folders are shown, never one in a folder
// that is also another user's (an admin's aside), so an admin does not show
// another user's private photos. The media shares follow the tag: removed
// from a photo, deleted, renamed or no longer shared, they follow at once.

// taggedMediaIDs is a subquery of the media with the owner's tag.
func taggedMediaIDs(db *gorm.DB, ownerID int, key string) *gorm.DB {
	return db.Model(&models.MediaTag{}).Select("media_id").
		Where("owner_user_id = ? AND name_key = ?", ownerID, key)
}

// taggedMedia is a query on media of the untrashed media with the owner's tag.
func taggedMedia(db *gorm.DB, ownerID int, key string) *gorm.DB {
	return db.Model(&models.Media{}).
		Where("media.id IN (?)", taggedMediaIDs(db, ownerID, key)).
		Where("media.trashed = ?", false)
}

// whereShareableByOwner limits a query on media to the media in folders the
// owner owns that are no other user's own folders, admins aside.
func whereShareableByOwner(db *gorm.DB, query *gorm.DB, ownerID int) *gorm.DB {
	return query.
		Where("media.album_id IN (?)", db.Table("user_albums").Select("album_id").Where("user_id = ?", ownerID)).
		Where("media.album_id NOT IN (?)", db.Table("user_albums").Select("user_albums.album_id").
			Joins("JOIN users ON users.id = user_albums.user_id").
			Where("user_albums.user_id <> ? AND users.admin = ?", ownerID, false))
}

// groupAlbumIDs is a subquery of the albums the group sees: its folders and
// the albums shared with it, with their sub-albums.
func groupAlbumIDs(db *gorm.DB, groupID int) *gorm.DB {
	return db.Raw(`
		WITH RECURSIVE shared_album_tree(id) AS (
			SELECT album_shares.album_id FROM album_shares WHERE album_shares.user_group_id = ?
			UNION
			SELECT albums.id FROM albums JOIN shared_album_tree ON albums.parent_album_id = shared_album_tree.id
		)
		SELECT user_group_albums.album_id FROM user_group_albums WHERE user_group_albums.user_group_id = ?
		UNION
		SELECT shared_album_tree.id FROM shared_album_tree`,
		groupID, groupID)
}

// whereGroupSeesWithoutTags limits a query on media to the media the group
// sees without tag shares: in its albums, or shared with it by hand.
func whereGroupSeesWithoutTags(db *gorm.DB, query *gorm.DB, groupID int, see bool) *gorm.DB {
	condition := "(media.album_id IN (?) OR media.id IN (?))"
	if !see {
		condition = "NOT " + condition
	}
	return query.Where(condition, groupAlbumIDs(db, groupID),
		db.Table("media_shares").Select("media_id").Where("user_group_id = ? AND tag_share_id IS NULL", groupID))
}

// syncTagSharePhotos makes the media shares of the tag share match the
// photos with the tag the group should see through it.
func syncTagSharePhotos(db *gorm.DB, share *models.MediaTagShare) error {
	if !share.Photos {
		return db.Where("tag_share_id = ?", share.ID).Delete(&models.MediaShare{}).Error
	}
	var want []int
	query := whereShareableByOwner(db, taggedMedia(db, share.OwnerUserID, share.NameKey), share.OwnerUserID)
	query = whereGroupSeesWithoutTags(db, query, share.UserGroupID, false)
	if err := query.Pluck("media.id", &want).Error; err != nil {
		return err
	}
	wanted := make(map[int]bool, len(want))
	for _, id := range want {
		wanted[id] = true
	}

	var have []models.MediaShare
	if err := db.Select("id", "media_id").Where("tag_share_id = ?", share.ID).Find(&have).Error; err != nil {
		return err
	}
	var stale []int
	for _, s := range have {
		if wanted[s.MediaID] {
			delete(wanted, s.MediaID)
		} else {
			stale = append(stale, s.ID)
		}
	}
	if len(stale) > 0 {
		if err := db.Where("id IN ?", stale).Delete(&models.MediaShare{}).Error; err != nil {
			return err
		}
	}
	if len(wanted) == 0 {
		return nil
	}
	groupID, shareID := share.UserGroupID, share.ID
	add := make([]models.MediaShare, 0, len(wanted))
	for _, id := range want {
		if wanted[id] {
			add = append(add, models.MediaShare{
				MediaID:     id,
				SharedByID:  share.OwnerUserID,
				UserGroupID: &groupID,
				TagShareID:  &shareID,
			})
		}
	}
	return db.CreateInBatches(add, 500).Error
}

// syncTagShares brings the photos of every share of the owner's tag up to date.
func syncTagShares(db *gorm.DB, ownerID int, key string) error {
	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id = ? AND name_key = ? AND photos = ?", ownerID, key, true).
		Find(&shares).Error; err != nil {
		return err
	}
	for i := range shares {
		if err := syncTagSharePhotos(db, &shares[i]); err != nil {
			return err
		}
	}
	return nil
}

// deleteTagShares stops sharing the owner's tag, with its photos.
func deleteTagShares(db *gorm.DB, ownerID int, key string, groupID *int) error {
	shares := db.Model(&models.MediaTagShare{}).Select("id").
		Where("owner_user_id = ? AND name_key = ?", ownerID, key)
	if groupID != nil {
		shares = shares.Where("user_group_id = ?", *groupID)
	}
	if err := db.Where("tag_share_id IN (?)", shares).Delete(&models.MediaShare{}).Error; err != nil {
		return err
	}
	query := db.Where("owner_user_id = ? AND name_key = ?", ownerID, key)
	if groupID != nil {
		query = query.Where("user_group_id = ?", *groupID)
	}
	return query.Delete(&models.MediaTagShare{}).Error
}

// TagGroupShare is how the user's tag is shared with one of their groups.
type TagGroupShare struct {
	Group *models.UserGroup
	// TagShared: the group sees the tag
	TagShared bool
	// TagSharedAlways: the group sees it anyway, as the tag of an admin in it
	TagSharedAlways bool
	// PhotosShared: the group also sees the photos with the tag
	PhotosShared bool
	// Photos: how many photos have the tag
	Photos int
	// VisiblePhotos: how many of them the group sees now
	VisiblePhotos int
	// AddablePhotos: how many of them the group would see in addition with
	// the photos shared, or sees through the tag
	AddablePhotos int
	// HiddenPhotos: how many of them stay hidden from the group, in folders of
	// other users
	HiddenPhotos int
}

// TagShareGroups tells for each of the user's groups how their tag is shared
// with it, and how many of its photos the group sees.
func TagShareGroups(db *gorm.DB, user *models.User, tag string) ([]*TagGroupShare, error) {
	key := models.TagKey(tag)
	var own int64
	if err := db.Model(&models.MediaTag{}).Where("owner_user_id = ? AND name_key = ?", user.ID, key).
		Count(&own).Error; err != nil {
		return nil, err
	}
	if own == 0 {
		return nil, ErrTagNotOwn
	}
	groups, err := UserGroupsOfUser(db, user)
	if err != nil {
		return nil, err
	}
	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id = ? AND name_key = ?", user.ID, key).Find(&shares).Error; err != nil {
		return nil, err
	}
	byGroup := map[int]models.MediaTagShare{}
	for _, share := range shares {
		byGroup[share.UserGroupID] = share
	}

	var photos int64
	if err := taggedMedia(db, user.ID, key).Count(&photos).Error; err != nil {
		return nil, err
	}
	result := make([]*TagGroupShare, 0, len(groups))
	for _, group := range groups {
		share, shared := byGroup[group.ID]
		var visible, addable int64
		if err := whereGroupSeesWithoutTags(db, taggedMedia(db, user.ID, key), group.ID, true).
			Count(&visible).Error; err != nil {
			return nil, err
		}
		query := whereShareableByOwner(db, taggedMedia(db, user.ID, key), user.ID)
		if err := whereGroupSeesWithoutTags(db, query, group.ID, false).Count(&addable).Error; err != nil {
			return nil, err
		}
		info := &TagGroupShare{
			Group:           group,
			TagShared:       shared || user.Admin,
			TagSharedAlways: user.Admin,
			PhotosShared:    shared && share.Photos,
			Photos:          int(photos),
			VisiblePhotos:   int(visible),
			AddablePhotos:   int(addable),
			HiddenPhotos:    int(photos - visible - addable),
		}
		if info.PhotosShared {
			info.VisiblePhotos += info.AddablePhotos
		}
		result = append(result, info)
	}
	return result, nil
}
