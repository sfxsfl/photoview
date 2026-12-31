package actions

import (
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// Sharing a tag with a group or a user shares the photos with it: they see
// the tag, and the photos with it they could not see so far. Each of those
// photos gets a media share naming the tag share; the folders stay as they
// are. Only photos in the owner's own folders are shown, never one in a
// folder that is also another user's (an admin's aside), so an admin does not
// show another user's private photos. The media shares follow the tag: taken
// from a photo, given to another, deleted, renamed or no longer shared, they
// follow at once.

// ErrTagNotOwn is returned when sharing a tag the user did not give.
var ErrTagNotOwn = errors.New("only your own tags can be shared")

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

// targetAlbumIDs is a subquery of the albums the group or user sees: for a
// group its folders and the albums shared with it, for a user all they see.
func targetAlbumIDs(db *gorm.DB, target ShareTarget) *gorm.DB {
	if target.UserID != nil {
		return models.ViewableAlbumIDs(db, *target.UserID)
	}
	return db.Raw(`
		WITH RECURSIVE shared_album_tree(id) AS (
			SELECT album_shares.album_id FROM album_shares WHERE album_shares.user_group_id = ?
			UNION
			SELECT albums.id FROM albums JOIN shared_album_tree ON albums.parent_album_id = shared_album_tree.id
		)
		SELECT user_group_albums.album_id FROM user_group_albums WHERE user_group_albums.user_group_id = ?
		UNION
		SELECT shared_album_tree.id FROM shared_album_tree`,
		*target.GroupID, *target.GroupID)
}

// whereTargetSeesWithoutTags limits a query on media to the media the group
// or user sees without tags shared with them (see), or to the others.
func whereTargetSeesWithoutTags(db *gorm.DB, query *gorm.DB, target ShareTarget, see bool) *gorm.DB {
	shared := db.Table("media_shares").Select("media_id").Where("tag_share_id IS NULL")
	if target.UserID != nil {
		shared = shared.Where("user_id = ? OR user_group_id IN (?)", *target.UserID,
			db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", *target.UserID))
	} else {
		shared = shared.Where("user_group_id = ?", *target.GroupID)
	}
	condition := "(media.album_id IN (?) OR media.id IN (?))"
	if !see {
		condition = "NOT " + condition
	}
	return query.Where(condition, targetAlbumIDs(db, target), shared)
}

// targetOf is who the tag share is with.
func targetOf(share *models.MediaTagShare) ShareTarget {
	return ShareTarget{GroupID: share.UserGroupID, UserID: share.UserID}
}

// syncTagSharePhotos makes the media shares of the tag share match the
// photos with the tag the group or user should see through it.
func syncTagSharePhotos(db *gorm.DB, share *models.MediaTagShare) error {
	target := targetOf(share)
	var want []int
	query := whereShareableByOwner(db, taggedMedia(db, share.OwnerUserID, share.NameKey), share.OwnerUserID)
	query = whereTargetSeesWithoutTags(db, query, target, false)
	if err := query.Order("media.id").Pluck("media.id", &want).Error; err != nil {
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
	shareID := share.ID
	add := make([]models.MediaShare, 0, len(wanted))
	for _, id := range want {
		if wanted[id] {
			add = append(add, models.MediaShare{
				MediaID:     id,
				SharedByID:  share.OwnerUserID,
				UserGroupID: target.GroupID,
				UserID:      target.UserID,
				TagShareID:  &shareID,
			})
		}
	}
	return db.CreateInBatches(add, 500).Error
}

// syncTagShares brings the photos of every share of the owner's tag up to date.
func syncTagShares(db *gorm.DB, ownerID int, key string) error {
	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id = ? AND name_key = ?", ownerID, key).Find(&shares).Error; err != nil {
		return err
	}
	for i := range shares {
		if err := syncTagSharePhotos(db, &shares[i]); err != nil {
			return err
		}
	}
	return nil
}

// whereTagShareTarget limits a query on media_tag_shares to the target.
func whereTagShareTarget(query *gorm.DB, target ShareTarget) *gorm.DB {
	if target.GroupID != nil {
		return query.Where("user_group_id = ?", *target.GroupID)
	}
	return query.Where("user_id = ?", *target.UserID)
}

// deleteTagShares stops sharing the owner's tag, with its photos: with the
// target, or with everybody when it is nil.
func deleteTagShares(db *gorm.DB, ownerID int, key string, target *ShareTarget) error {
	shares := db.Model(&models.MediaTagShare{}).Select("id").
		Where("owner_user_id = ? AND name_key = ?", ownerID, key)
	if target != nil {
		shares = whereTagShareTarget(shares, *target)
	}
	if err := db.Where("tag_share_id IN (?)", shares).Delete(&models.MediaShare{}).Error; err != nil {
		return err
	}
	query := db.Where("owner_user_id = ? AND name_key = ?", ownerID, key)
	if target != nil {
		query = whereTagShareTarget(query, *target)
	}
	return query.Delete(&models.MediaTagShare{}).Error
}

// createTagShare shares the owner's tag with the target, and its photos.
func createTagShare(db *gorm.DB, ownerID int, key string, target ShareTarget) error {
	var share models.MediaTagShare
	err := whereTagShareTarget(db.Where("owner_user_id = ? AND name_key = ?", ownerID, key), target).
		First(&share).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		share = models.MediaTagShare{OwnerUserID: ownerID, NameKey: key, UserGroupID: target.GroupID, UserID: target.UserID}
		err = db.Create(&share).Error
	}
	if err != nil {
		return err
	}
	return syncTagSharePhotos(db, &share)
}

// ownsTag reports whether the user gave the tag to a photo.
func ownsTag(db *gorm.DB, user *models.User, key string) (bool, error) {
	var own int64
	err := db.Model(&models.MediaTag{}).Where("owner_user_id = ? AND name_key = ?", user.ID, key).Count(&own).Error
	return own > 0, err
}

// ShareTag shares the user's tag, and with it its photos, with a group or a
// user, or stops doing so.
func ShareTag(db *gorm.DB, user *models.User, tag string, target ShareTarget, shared bool) (*TagInfo, error) {
	key := models.TagKey(tag)
	own, err := ownsTag(db, user, key)
	if err != nil {
		return nil, err
	}
	if !own {
		return nil, ErrTagNotOwn
	}
	if err := validateShareTarget(db, user, target); err != nil {
		return nil, err
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		if !shared {
			return deleteTagShares(tx, user.ID, key, &target)
		}
		return createTagShare(tx, user.ID, key, target)
	})
	if err != nil {
		return nil, err
	}

	tags, err := UserTags(db, user)
	if err != nil {
		return nil, err
	}
	for _, info := range tags {
		if models.TagKey(info.Name) == key {
			return info, nil
		}
	}
	return nil, ErrTagNotOwn
}

// TagShareTarget is a group or user the user's tag can be shared with.
type TagShareTarget struct {
	Group *models.UserGroup
	User  *models.User
	// Shared: the tag is shared with them
	Shared bool
	// Photos: how many photos have the tag
	Photos int
	// VisiblePhotos: how many of them they see now
	VisiblePhotos int
	// AddablePhotos: how many of them they see in addition when it is shared
	AddablePhotos int
	// HiddenPhotos: how many of them stay hidden from them, in folders of
	// other users
	HiddenPhotos int
}

// TagShareTargets lists the groups and users the user may share their tag
// with, whether it is, and how many of its photos each sees.
func TagShareTargets(db *gorm.DB, user *models.User, tag string) ([]*TagShareTarget, error) {
	key := models.TagKey(tag)
	own, err := ownsTag(db, user, key)
	if err != nil {
		return nil, err
	}
	if !own {
		return nil, ErrTagNotOwn
	}
	groups, users, err := ShareTargets(db, user)
	if err != nil {
		return nil, err
	}
	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id = ? AND name_key = ?", user.ID, key).Find(&shares).Error; err != nil {
		return nil, err
	}
	sharedGroups, sharedUsers := map[int]bool{}, map[int]bool{}
	for _, share := range shares {
		if share.UserGroupID != nil {
			sharedGroups[*share.UserGroupID] = true
		}
		if share.UserID != nil {
			sharedUsers[*share.UserID] = true
		}
	}

	var photos int64
	if err := taggedMedia(db, user.ID, key).Count(&photos).Error; err != nil {
		return nil, err
	}
	count := func(target ShareTarget, shared bool) (*TagShareTarget, error) {
		var visible, addable int64
		if err := whereTargetSeesWithoutTags(db, taggedMedia(db, user.ID, key), target, true).
			Count(&visible).Error; err != nil {
			return nil, err
		}
		query := whereShareableByOwner(db, taggedMedia(db, user.ID, key), user.ID)
		if err := whereTargetSeesWithoutTags(db, query, target, false).Count(&addable).Error; err != nil {
			return nil, err
		}
		info := &TagShareTarget{
			Shared:        shared,
			Photos:        int(photos),
			VisiblePhotos: int(visible),
			AddablePhotos: int(addable),
			HiddenPhotos:  int(photos - visible - addable),
		}
		if shared {
			info.VisiblePhotos += info.AddablePhotos
		}
		return info, nil
	}

	result := make([]*TagShareTarget, 0, len(groups)+len(users))
	for _, group := range groups {
		id := group.ID
		info, err := count(ShareTarget{GroupID: &id}, sharedGroups[id])
		if err != nil {
			return nil, err
		}
		info.Group = group
		result = append(result, info)
	}
	for _, other := range users {
		id := other.ID
		info, err := count(ShareTarget{UserID: &id}, sharedUsers[id])
		if err != nil {
			return nil, err
		}
		info.User = other
		result = append(result, info)
	}
	return result, nil
}

// TagShare is the user's tag shared with one group or user, for the list of
// what the user shares.
type TagShare struct {
	ID    int
	Tag   string
	Group *models.UserGroup
	User  *models.User
	// Photos: how many photos have the tag
	Photos int
	// VisiblePhotos: how many of them they see, through the tag or otherwise
	VisiblePhotos int
	// Thumbnail: a photo with the tag
	Thumbnail *models.Media
}

// MyTagShares lists the user's tags shared with groups and users, A to Z.
func MyTagShares(db *gorm.DB, user *models.User) ([]*TagShare, error) {
	var shares []models.MediaTagShare
	if err := db.Preload("UserGroup").Preload("User").
		Where("owner_user_id = ?", user.ID).Find(&shares).Error; err != nil {
		return nil, err
	}
	result := []*TagShare{}
	names := map[string]string{}
	thumbnails := map[string]*models.Media{}
	for _, share := range shares {
		name, ok := names[share.NameKey]
		if !ok {
			var tag models.MediaTag
			if err := db.Where("owner_user_id = ? AND name_key = ?", user.ID, share.NameKey).
				Order("id").Limit(1).Find(&tag).Error; err != nil {
				return nil, err
			}
			name = tag.Name
			names[share.NameKey] = name
			var media []*models.Media
			if err := taggedMedia(db, user.ID, share.NameKey).
				Order("media.date_shot DESC").Order("media.id DESC").Limit(1).Find(&media).Error; err != nil {
				return nil, err
			}
			if len(media) > 0 {
				thumbnails[share.NameKey] = media[0]
			}
		}
		if name == "" {
			continue
		}
		var photos, visible, throughTag int64
		if err := taggedMedia(db, user.ID, share.NameKey).Count(&photos).Error; err != nil {
			return nil, err
		}
		if err := whereTargetSeesWithoutTags(db, taggedMedia(db, user.ID, share.NameKey), targetOf(&share), true).
			Count(&visible).Error; err != nil {
			return nil, err
		}
		if err := db.Model(&models.MediaShare{}).Where("tag_share_id = ?", share.ID).Count(&throughTag).Error; err != nil {
			return nil, err
		}
		result = append(result, &TagShare{
			ID:            share.ID,
			Tag:           name,
			Group:         share.UserGroup,
			User:          share.User,
			Photos:        int(photos),
			VisiblePhotos: int(visible + throughTag),
			Thumbnail:     thumbnails[share.NameKey],
		})
	}
	sort.SliceStable(result, func(i, j int) bool {
		return models.TagKey(result[i].Tag) < models.TagKey(result[j].Tag)
	})
	return result, nil
}

// tagShareVersion is the last change of how tags are shared that
// MigrateTagShares applies to the tags there are.
const tagShareVersion = 1

// MigrateTagShares applies, once, the changes of how tags are shared:
//
//  1. The tags of an admin used to be seen by the groups the admin is in
//     without being shared. They are shared with those groups now, and with
//     them their photos, as sharing a tag does.
//  2. Tags shared before show their photos too.
func MigrateTagShares(db *gorm.DB) error {
	siteInfo, err := models.GetSiteInfo(db)
	if err != nil {
		return err
	}
	if siteInfo.TagShareVersion >= tagShareVersion {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		var rows []struct {
			OwnerUserID int
			NameKey     string
			UserGroupID int
		}
		if err := tx.Table("media_tags").
			Select("DISTINCT media_tags.owner_user_id, media_tags.name_key, user_group_members.user_group_id").
			Joins("JOIN users ON users.id = media_tags.owner_user_id").
			Joins("JOIN user_group_members ON user_group_members.user_id = media_tags.owner_user_id").
			Where("users.admin = ?", true).
			Scan(&rows).Error; err != nil {
			return err
		}
		for _, row := range rows {
			groupID := row.UserGroupID
			if err := createTagShare(tx, row.OwnerUserID, row.NameKey, ShareTarget{GroupID: &groupID}); err != nil {
				return err
			}
		}
		var shares []models.MediaTagShare
		if err := tx.Find(&shares).Error; err != nil {
			return err
		}
		for i := range shares {
			if err := syncTagSharePhotos(tx, &shares[i]); err != nil {
				return err
			}
		}
		return tx.Model(&models.SiteInfo{}).Where("1 = 1").Update("tag_share_version", tagShareVersion).Error
	})
}
