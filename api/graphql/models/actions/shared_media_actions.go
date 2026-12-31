package actions

import (
	"sort"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// sharedMediaRow is a media reached through a share: through an album share
// (the media is in the album or one of its sub-albums) or a media share.
type sharedMediaRow struct {
	MediaID      int
	AlbumShareID *int
	MediaShareID *int
}

// sharedMedia returns the untrashed media reached through the album shares and
// media shares matching scope, a condition on the share table aliased "s".
// A media reached through several shares appears once, with the earliest.
func sharedMedia(db *gorm.DB, scope string, scopeArgs []any,
	orderBy *models.SharedMediaOrder, orderDirection *models.OrderDirection) ([]*models.SharedMediaItem, error) {

	args := append(append(append([]any{}, scopeArgs...), false, false), scopeArgs...)

	var rows []sharedMediaRow
	if err := db.Raw(`
		WITH RECURSIVE shared_tree(album_id, share_id) AS (
			SELECT s.album_id, s.id FROM album_shares s WHERE `+scope+`
			UNION
			SELECT albums.id, shared_tree.share_id FROM albums
				JOIN shared_tree ON albums.parent_album_id = shared_tree.album_id
		)
		SELECT media.id AS media_id, shared_tree.share_id AS album_share_id, NULL AS media_share_id
			FROM media JOIN shared_tree ON media.album_id = shared_tree.album_id
			WHERE media.trashed = ?
		UNION ALL
		SELECT media.id AS media_id, NULL AS album_share_id, s.id AS media_share_id
			FROM media_shares s JOIN media ON media.id = s.media_id
			WHERE media.trashed = ? AND s.tag_share_id IS NULL AND `+scope,
		args...).Scan(&rows).Error; err != nil {
		return nil, errors.Wrap(err, "find shared media")
	}

	items := []*models.SharedMediaItem{}
	if len(rows) == 0 {
		return items, nil
	}

	type shareInfo struct {
		sharedBy *models.User
		sharedAt time.Time
	}
	albumShares := map[int]shareInfo{}
	mediaShares := map[int]shareInfo{}

	var albumShareIDs, mediaShareIDs []int
	for _, row := range rows {
		if row.AlbumShareID != nil {
			albumShareIDs = append(albumShareIDs, *row.AlbumShareID)
		}
		if row.MediaShareID != nil {
			mediaShareIDs = append(mediaShareIDs, *row.MediaShareID)
		}
	}

	if len(albumShareIDs) > 0 {
		var shares []*models.AlbumShare
		if err := db.Preload("SharedBy").Where("id IN ?", albumShareIDs).Find(&shares).Error; err != nil {
			return nil, err
		}
		for _, s := range shares {
			albumShares[s.ID] = shareInfo{&s.SharedBy, s.CreatedAt}
		}
	}
	if len(mediaShareIDs) > 0 {
		var shares []*models.MediaShare
		if err := db.Preload("SharedBy").Where("id IN ?", mediaShareIDs).Find(&shares).Error; err != nil {
			return nil, err
		}
		for _, s := range shares {
			mediaShares[s.ID] = shareInfo{&s.SharedBy, s.CreatedAt}
		}
	}

	// The earliest share of each media
	earliest := map[int]shareInfo{}
	for _, row := range rows {
		var info shareInfo
		if row.AlbumShareID != nil {
			info = albumShares[*row.AlbumShareID]
		} else {
			info = mediaShares[*row.MediaShareID]
		}
		if current, ok := earliest[row.MediaID]; !ok || info.sharedAt.Before(current.sharedAt) {
			earliest[row.MediaID] = info
		}
	}

	mediaIDs := make([]int, 0, len(earliest))
	for id := range earliest {
		mediaIDs = append(mediaIDs, id)
	}

	var media []*models.Media
	if err := db.Where("id IN ?", mediaIDs).Find(&media).Error; err != nil {
		return nil, err
	}

	for _, m := range media {
		info := earliest[m.ID]
		items = append(items, &models.SharedMediaItem{Media: m, SharedBy: info.sharedBy, SharedAt: info.sharedAt})
	}

	sortSharedMedia(items, orderBy, orderDirection)
	return items, nil
}

// sortSharedMedia sorts by the date shot or the date shared, newest first
// unless the direction says otherwise.
func sortSharedMedia(items []*models.SharedMediaItem, orderBy *models.SharedMediaOrder, orderDirection *models.OrderDirection) {
	byShared := orderBy != nil && *orderBy == models.SharedMediaOrderDateShared
	ascending := orderDirection != nil && *orderDirection == models.OrderDirectionAsc

	date := func(item *models.SharedMediaItem) time.Time {
		if byShared {
			return item.SharedAt
		}
		return item.Media.DateShot
	}

	sort.SliceStable(items, func(i, j int) bool {
		a, b := date(items[i]), date(items[j])
		if a.Equal(b) {
			return items[i].Media.ID < items[j].Media.ID
		}
		if ascending {
			return a.Before(b)
		}
		return a.After(b)
	})
}

// SharedWithMeMedia lists the media others shared with the user or their
// groups, optionally only that shared by one user.
func SharedWithMeMedia(db *gorm.DB, user *models.User, sharedByID *int,
	orderBy *models.SharedMediaOrder, orderDirection *models.OrderDirection) ([]*models.SharedMediaItem, error) {

	scope := "(s.user_id = ? OR s.user_group_id IN (SELECT user_group_id FROM user_group_members WHERE user_id = ?)) AND s.shared_by_id != ?"
	args := []any{user.ID, user.ID, user.ID}

	if sharedByID != nil {
		scope += " AND s.shared_by_id = ?"
		args = append(args, *sharedByID)
	}

	return sharedMedia(db, scope, args, orderBy, orderDirection)
}

// SharedByMeMedia lists the media the user shared with one group or user.
func SharedByMeMedia(db *gorm.DB, user *models.User, target ShareTarget,
	orderBy *models.SharedMediaOrder, orderDirection *models.OrderDirection) ([]*models.SharedMediaItem, error) {

	if (target.GroupID == nil) == (target.UserID == nil) {
		return nil, errors.New("give either a group or a user")
	}

	scope := "s.shared_by_id = ? AND s.user_id = ?"
	recipient := target.UserID
	if target.GroupID != nil {
		scope = "s.shared_by_id = ? AND s.user_group_id = ?"
		recipient = target.GroupID
	}

	return sharedMedia(db, scope, []any{user.ID, *recipient}, orderBy, orderDirection)
}
