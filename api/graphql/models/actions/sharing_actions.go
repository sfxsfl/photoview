package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// ShareTarget names who to share with: exactly one of a group or a user.
type ShareTarget struct {
	GroupID *int
	UserID  *int
}

func preloadShare(query *gorm.DB) *gorm.DB {
	return query.Preload("SharedBy").Preload("UserGroup").Preload("User")
}

// CanManageAlbumShares reports whether the user may share the album and see
// who it is shared with: its owners and admins.
func CanManageAlbumShares(db *gorm.DB, user *models.User, album *models.Album) (bool, error) {
	if user.Admin {
		return true, nil
	}
	return user.OwnsAlbum(db, album)
}

// CanManageMediaShares reports whether the user may share the media and see
// who it is shared with: the owners of its album and admins.
func CanManageMediaShares(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	if user.Admin {
		return true, nil
	}

	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return false, err
	}
	return user.OwnsAlbum(db, &album)
}

func validateShareTarget(db *gorm.DB, user *models.User, target ShareTarget) error {
	if (target.GroupID == nil) == (target.UserID == nil) {
		return errors.New("share with either a group or a user")
	}

	if target.GroupID != nil {
		if _, err := findUserGroup(db, *target.GroupID); err != nil {
			return err
		}
		return nil
	}

	if *target.UserID == user.ID {
		return errors.New("you can't share with yourself")
	}

	var count int64
	if err := db.Model(&models.User{}).Where("id = ?", *target.UserID).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return errors.New("user not found")
	}
	return nil
}

// whereShareTarget limits a query on a share table to shares with the target.
func whereShareTarget(query *gorm.DB, target ShareTarget) *gorm.DB {
	if target.GroupID != nil {
		return query.Where("user_group_id = ?", *target.GroupID)
	}
	return query.Where("user_id = ?", *target.UserID)
}

// ShareAlbum shares the album, including its sub-albums, with a group or user.
// Sharing it again with the same target returns the existing share.
func ShareAlbum(db *gorm.DB, user *models.User, albumID int, target ShareTarget) (*models.AlbumShare, error) {
	var album models.Album
	if err := db.First(&album, albumID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("album not found")
		}
		return nil, err
	}

	canManage, err := CanManageAlbumShares(db, user, &album)
	if err != nil {
		return nil, err
	}
	if !canManage {
		return nil, errors.New("only the owner of an album can share it")
	}

	if err := validateShareTarget(db, user, target); err != nil {
		return nil, err
	}

	var share models.AlbumShare
	err = whereShareTarget(db.Where("album_id = ?", albumID), target).First(&share).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		share = models.AlbumShare{
			AlbumID:     albumID,
			SharedByID:  user.ID,
			UserGroupID: target.GroupID,
			UserID:      target.UserID,
		}
		if err := db.Create(&share).Error; err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}

	if err := preloadShare(db).Preload("Album").First(&share, share.ID).Error; err != nil {
		return nil, err
	}
	return &share, nil
}

// ShareMedia shares a single media with a group or user.
// Sharing it again with the same target returns the existing share.
func ShareMedia(db *gorm.DB, user *models.User, mediaID int, target ShareTarget) (*models.MediaShare, error) {
	var media models.Media
	if err := db.First(&media, mediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("media not found")
		}
		return nil, err
	}

	canManage, err := CanManageMediaShares(db, user, &media)
	if err != nil {
		return nil, err
	}
	if !canManage {
		return nil, errors.New("only the owner of a photo can share it")
	}

	if err := validateShareTarget(db, user, target); err != nil {
		return nil, err
	}

	var share models.MediaShare
	// a share made for a tag goes with the tag: one by hand stays
	err = whereShareTarget(db.Where("media_id = ? AND tag_share_id IS NULL", mediaID), target).First(&share).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		share = models.MediaShare{
			MediaID:     mediaID,
			SharedByID:  user.ID,
			UserGroupID: target.GroupID,
			UserID:      target.UserID,
		}
		if err := db.Create(&share).Error; err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}

	if err := preloadShare(db).Preload("Media").First(&share, share.ID).Error; err != nil {
		return nil, err
	}
	return &share, nil
}

// UnshareAlbum removes an album share. The album's owners, admins and the
// user who created the share may remove it.
func UnshareAlbum(db *gorm.DB, user *models.User, shareID int) (*models.AlbumShare, error) {
	var share models.AlbumShare
	if err := preloadShare(db).Preload("Album").First(&share, shareID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("share not found")
		}
		return nil, err
	}

	if share.SharedByID != user.ID {
		canManage, err := CanManageAlbumShares(db, user, &share.Album)
		if err != nil {
			return nil, err
		}
		if !canManage {
			return nil, errors.New("forbidden")
		}
	}

	if err := db.Delete(&share).Error; err != nil {
		return nil, err
	}
	return &share, nil
}

// UnshareMedia removes a media share. The owners of the media's album, admins
// and the user who created the share may remove it.
func UnshareMedia(db *gorm.DB, user *models.User, shareID int) (*models.MediaShare, error) {
	var share models.MediaShare
	if err := preloadShare(db).Preload("Media").First(&share, shareID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("share not found")
		}
		return nil, err
	}

	if share.SharedByID != user.ID {
		canManage, err := CanManageMediaShares(db, user, &share.Media)
		if err != nil {
			return nil, err
		}
		if !canManage {
			return nil, errors.New("forbidden")
		}
	}

	if err := db.Delete(&share).Error; err != nil {
		return nil, err
	}
	return &share, nil
}

// AlbumSharedWith lists who the album is shared with. Only users who may
// manage its shares get the list; for others it is empty.
func AlbumSharedWith(db *gorm.DB, user *models.User, album *models.Album) ([]*models.AlbumShare, error) {
	canManage, err := CanManageAlbumShares(db, user, album)
	if err != nil || !canManage {
		return []*models.AlbumShare{}, err
	}

	var shares []*models.AlbumShare
	err = preloadShare(db).Preload("Album").Where("album_id = ?", album.ID).Order("id").Find(&shares).Error
	return shares, err
}

// MediaSharedWith lists who the media is shared with on its own. Only users
// who may manage its shares get the list; for others it is empty.
func MediaSharedWith(db *gorm.DB, user *models.User, media *models.Media) ([]*models.MediaShare, error) {
	canManage, err := CanManageMediaShares(db, user, media)
	if err != nil || !canManage {
		return []*models.MediaShare{}, err
	}

	var shares []*models.MediaShare
	err = preloadShare(db).Preload("Media").Where("media_id = ? AND tag_share_id IS NULL", media.ID).Order("id").Find(&shares).Error
	return shares, err
}

// SharedWithMe lists the albums and media others shared with the user or
// their groups. Each album or media appears once, even when it was shared
// several times; trashed media is left out.
func SharedWithMe(db *gorm.DB, user *models.User) (*models.SharedItems, error) {
	forMe := func(query *gorm.DB) *gorm.DB {
		return preloadShare(query).
			Where("shared_by_id != ?", user.ID).
			Where("user_id = ? OR user_group_id IN (?)", user.ID,
				db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)).
			Order("id")
	}

	var albumShares []*models.AlbumShare
	if err := forMe(db.Model(&models.AlbumShare{})).Preload("Album").Find(&albumShares).Error; err != nil {
		return nil, err
	}

	// photos shared with a tag are found through the tag
	var mediaShares []*models.MediaShare
	if err := forMe(db.Model(&models.MediaShare{})).
		Where("tag_share_id IS NULL").
		Preload("Media").
		Where("media_id IN (?)", models.NotTrashedMediaIDs(db)).
		Find(&mediaShares).Error; err != nil {
		return nil, err
	}

	items := &models.SharedItems{Albums: []*models.AlbumShare{}, Media: []*models.MediaShare{}}

	seenAlbums := make(map[int]bool)
	for _, share := range albumShares {
		if !seenAlbums[share.AlbumID] {
			seenAlbums[share.AlbumID] = true
			items.Albums = append(items.Albums, share)
		}
	}

	seenMedia := make(map[int]bool)
	for _, share := range mediaShares {
		if !seenMedia[share.MediaID] {
			seenMedia[share.MediaID] = true
			items.Media = append(items.Media, share)
		}
	}

	return items, nil
}

// SharedByMe lists every share the user created.
func SharedByMe(db *gorm.DB, user *models.User) (*models.SharedItems, error) {
	items := &models.SharedItems{}

	if err := preloadShare(db).Preload("Album").
		Where("shared_by_id = ?", user.ID).Order("id").
		Find(&items.Albums).Error; err != nil {
		return nil, err
	}

	// photos shared with a tag are listed as the tag share
	if err := preloadShare(db).Preload("Media").
		Where("shared_by_id = ? AND tag_share_id IS NULL", user.ID).Order("id").
		Find(&items.Media).Error; err != nil {
		return nil, err
	}

	if items.Albums == nil {
		items.Albums = []*models.AlbumShare{}
	}
	if items.Media == nil {
		items.Media = []*models.MediaShare{}
	}
	return items, nil
}

// ShareTargets lists the groups and users the user can share with: every
// group, and every user except themselves.
func ShareTargets(db *gorm.DB, user *models.User) ([]*models.UserGroup, []*models.User, error) {
	groups, err := UserGroups(db)
	if err != nil {
		return nil, nil, err
	}

	var users []*models.User
	if err := db.Where("id != ?", user.ID).Order("username ASC").Find(&users).Error; err != nil {
		return nil, nil, err
	}

	return groups, users, nil
}
