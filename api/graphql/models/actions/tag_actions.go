package actions

import (
	"sort"
	"strings"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CanEditTags tells whether the user may give the media tags: everybody
// signed in who sees it, as their tags are their own.
func CanEditTags(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	return user != nil, nil
}

// FolderAlbumID is the album of the media's folder, if the user may open it.
func FolderAlbumID(db *gorm.DB, user *models.User, media *models.Media) (*int, error) {
	if user == nil {
		return nil, nil
	}
	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return nil, err
	}
	canView, err := user.CanViewAlbum(db, &album)
	if err != nil || !canView {
		return nil, err
	}
	return &album.ID, nil
}

// taggableMedia loads the media, failing unless the user sees all of them.
func taggableMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
	return allViewableMedia(db, user, mediaIDs)
}

func mediaIDsOf(media []*models.Media) []int {
	result := make([]int, len(media))
	for i, m := range media {
		result[i] = m.ID
	}
	return result
}

// AddMediaTags gives the tags to all of the media.
func AddMediaTags(db *gorm.DB, user *models.User, mediaIDs []int, tags []string) ([]*models.Media, error) {
	if len(models.NormalizeTags(tags)) == 0 {
		return nil, errors.New("the tag is empty")
	}
	media, err := taggableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	if err := models.AddMediaTags(db, mediaIDsOf(media), tags, &user.ID); err != nil {
		return nil, err
	}
	return media, nil
}

// RemoveMediaTag takes the user's tag from all of the media; an admin also
// the tag read from their files. Tags of others stay.
func RemoveMediaTag(db *gorm.DB, user *models.User, mediaIDs []int, tag string) ([]*models.Media, error) {
	media, err := taggableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	if err := models.RemoveMediaTag(db, user, mediaIDsOf(media), tag); err != nil {
		return nil, err
	}
	return media, nil
}

// tagCounts counts the tags the user sees on the media of the query, the
// most used first.
func tagCounts(db *gorm.DB, user *models.User, mediaIDs *gorm.DB, where func(*gorm.DB) *gorm.DB, limit int) ([]*models.TagCount, error) {
	query := models.WhereTagVisible(db, db.Model(&models.MediaTag{}), user).
		Select("MIN(media_tags.name) AS name, COUNT(DISTINCT media_tags.media_id) AS count").
		Where("media_tags.media_id IN (?)", mediaIDs).
		Group("media_tags.name_key").
		Order("count DESC").Order("name")
	if where != nil {
		query = where(query)
	}
	if limit > 0 {
		query = query.Limit(limit)
	}
	counts := []*models.TagCount{}
	err := query.Scan(&counts).Error
	return counts, err
}

// viewableMediaIDs is a subquery of the ids of the media outside the trash the user can see.
func viewableMediaIDs(db *gorm.DB, user *models.User) *gorm.DB {
	query := models.WhereMediaViewable(db, db.Model(&models.Media{}).Select("media.id"), user.ID)
	return models.WhereNotTrashed(query)
}

// TagSuggestions are the tags of the photos the user can see containing the
// text, those starting with it and the most used first.
func TagSuggestions(db *gorm.DB, user *models.User, text string, limit int) ([]*models.TagCount, error) {
	key := models.TagKey(text)
	if limit <= 0 || limit > 200 {
		limit = 20
	}
	counts, err := tagCounts(db, user, viewableMediaIDs(db, user), func(q *gorm.DB) *gorm.DB {
		if key == "" {
			return q
		}
		return q.Where("media_tags.name_key LIKE ? ESCAPE '!'", "%"+escapeLike(key)+"%")
	}, 0)
	if err != nil {
		return nil, err
	}
	if key != "" {
		// those starting with the text first, keeping the order by use
		var starting, others []*models.TagCount
		for _, c := range counts {
			if strings.HasPrefix(strings.ToLower(c.Name), key) {
				starting = append(starting, c)
			} else {
				others = append(others, c)
			}
		}
		counts = append(starting, others...)
	}
	if len(counts) > limit {
		counts = counts[:limit]
	}
	return counts, nil
}

func escapeLike(s string) string {
	return strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(s)
}

// SearchTags are the tags matching a search, see TagSuggestions.
func SearchTags(db *gorm.DB, user *models.User, query string, limit int) ([]*models.TagCount, error) {
	if models.TagKey(query) == "" {
		return []*models.TagCount{}, nil
	}
	return TagSuggestions(db, user, query, limit)
}

// MediaWithTag lists the photos and videos the user can see that have the tag, the newest first.
func MediaWithTag(db *gorm.DB, user *models.User, tag string, paginate *models.Pagination) ([]*models.Media, error) {
	query := db.Where("media.id IN (?)", viewableMediaIDs(db, user)).
		Where("media.id IN (?)", models.WhereTagVisible(db, db.Model(&models.MediaTag{}), user).
			Select("media_tags.media_id").Where("media_tags.name_key = ?", models.TagKey(tag))).
		Order("media.date_shot DESC").Order("media.id DESC")
	query = models.FormatSQL(query, nil, paginate)

	var media []*models.Media
	err := query.Find(&media).Error
	return media, err
}

// SelectionTags counts the tags of the selected media the user can see.
func SelectionTags(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.TagCount, error) {
	if len(mediaIDs) == 0 {
		return []*models.TagCount{}, nil
	}
	viewable := models.WhereMediaViewable(db, db.Model(&models.Media{}).Select("media.id"), user.ID).
		Where("media.id IN ?", uniqueIDs(mediaIDs))
	counts, err := tagCounts(db, user, viewable, nil, 0)
	if err != nil {
		return nil, err
	}

	// those the user may take away: theirs, for an admin also those of the files
	removable := db.Model(&models.MediaTag{}).Distinct("name_key").Where("media_id IN (?)", viewable)
	if user.Admin {
		removable = removable.Where("owner_user_id = ? OR from_file = ?", user.ID, true)
	} else {
		removable = removable.Where("owner_user_id = ?", user.ID)
	}
	var keys []string
	if err := removable.Pluck("name_key", &keys).Error; err != nil {
		return nil, err
	}
	canRemove := map[string]bool{}
	for _, key := range keys {
		canRemove[key] = true
	}
	for _, count := range counts {
		count.CanRemove = canRemove[models.TagKey(count.Name)]
	}
	return counts, nil
}

// TagInfo is a tag the user sees, for the tags page.
type TagInfo struct {
	Name  string
	Count int
	// Own: the user gave it to photos
	Own bool
	// FromFile: read from the keywords in files
	FromFile bool
	// SharedWithGroupIDs: the groups that see the user's tag: those it is
	// shared with, or for an admin all of their groups
	SharedWithGroupIDs []int
	// CanShare: the user's own tag, which they share tag by tag; an admin's
	// are seen by their groups anyway
	CanShare bool
	// SharedBy: the other users whose tag it is
	SharedBy []string
	// LastUsed: when it was given last
	LastUsed time.Time
}

// tagRow is one tag the user sees on a photo they see.
type tagRow struct {
	Name        string
	NameKey     string
	MediaID     int
	FromFile    bool
	OwnerUserID *int
	CreatedAt   time.Time
}

// UserTags lists the tags the user sees on the photos they see, A to Z.
func UserTags(db *gorm.DB, user *models.User) ([]*TagInfo, error) {
	var rows []tagRow
	err := models.WhereTagVisible(db, db.Model(&models.MediaTag{}), user).
		Select("media_tags.name, media_tags.name_key, media_tags.media_id, media_tags.from_file, media_tags.owner_user_id, media_tags.created_at").
		Where("media_tags.media_id IN (?)", viewableMediaIDs(db, user)).
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}

	myGroupIDs := []int{}
	if err := db.Table("user_group_members").Where("user_id = ?", user.ID).Order("user_group_id").
		Pluck("user_group_id", &myGroupIDs).Error; err != nil {
		return nil, err
	}
	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id = ?", user.ID).Order("user_group_id").Find(&shares).Error; err != nil {
		return nil, err
	}
	sharedWith := map[string][]int{}
	for _, share := range shares {
		sharedWith[share.NameKey] = append(sharedWith[share.NameKey], share.UserGroupID)
	}

	ownerIDs := map[int]bool{}
	for _, row := range rows {
		if row.OwnerUserID != nil && *row.OwnerUserID != user.ID {
			ownerIDs[*row.OwnerUserID] = true
		}
	}
	ownerNames := map[int]string{}
	if len(ownerIDs) > 0 {
		ids := make([]int, 0, len(ownerIDs))
		for id := range ownerIDs {
			ids = append(ids, id)
		}
		var owners []models.User
		if err := db.Select("id", "username").Where("id IN ?", ids).Find(&owners).Error; err != nil {
			return nil, err
		}
		for _, owner := range owners {
			ownerNames[owner.ID] = owner.Username
		}
	}

	byKey := map[string]*TagInfo{}
	media := map[string]map[int]bool{}
	sharedBy := map[string]map[string]bool{}
	var tags []*TagInfo
	for _, row := range rows {
		info := byKey[row.NameKey]
		if info == nil {
			info = &TagInfo{Name: row.Name, SharedWithGroupIDs: []int{}, SharedBy: []string{}}
			byKey[row.NameKey] = info
			media[row.NameKey] = map[int]bool{}
			sharedBy[row.NameKey] = map[string]bool{}
			tags = append(tags, info)
		}
		media[row.NameKey][row.MediaID] = true
		info.FromFile = info.FromFile || row.FromFile
		if row.OwnerUserID != nil && *row.OwnerUserID == user.ID {
			info.Own = true
		} else if row.OwnerUserID != nil {
			sharedBy[row.NameKey][ownerNames[*row.OwnerUserID]] = true
		}
		if row.CreatedAt.After(info.LastUsed) {
			info.LastUsed = row.CreatedAt
		}
	}
	for key, info := range byKey {
		info.Count = len(media[key])
		for name := range sharedBy[key] {
			info.SharedBy = append(info.SharedBy, name)
		}
		sort.Strings(info.SharedBy)
		if info.Own {
			if user.Admin {
				info.SharedWithGroupIDs = myGroupIDs
			} else {
				info.CanShare = true
				if ids := sharedWith[key]; ids != nil {
					info.SharedWithGroupIDs = ids
				}
			}
		}
	}
	sort.Slice(tags, func(i, j int) bool {
		return strings.ToLower(tags[i].Name) < strings.ToLower(tags[j].Name)
	})
	return tags, nil
}

// RecentTags are the tags the user sees that were given last, the user's
// own first.
func RecentTags(db *gorm.DB, user *models.User, limit int) ([]*TagInfo, error) {
	tags, err := UserTags(db, user)
	if err != nil {
		return nil, err
	}
	sort.SliceStable(tags, func(i, j int) bool {
		if tags[i].Own != tags[j].Own {
			return tags[i].Own
		}
		return tags[i].LastUsed.After(tags[j].LastUsed)
	})
	if limit <= 0 || limit > 100 {
		limit = 10
	}
	if len(tags) > limit {
		tags = tags[:limit]
	}
	return tags, nil
}

// ErrTagNotOwn is returned when sharing a tag the user did not give.
var ErrTagNotOwn = errors.New("only your own tags can be shared")

// ErrTagShareGroup is returned when sharing with a group the user is no member of.
var ErrTagShareGroup = errors.New("tags can only be shared with your own groups")

// ShareTag shows the user's tag to the members of one of their groups, or
// stops doing so.
func ShareTag(db *gorm.DB, user *models.User, tag string, groupID int, shared bool) (*TagInfo, error) {
	key := models.TagKey(tag)
	var own int64
	if err := db.Model(&models.MediaTag{}).Where("owner_user_id = ? AND name_key = ?", user.ID, key).
		Count(&own).Error; err != nil {
		return nil, err
	}
	if own == 0 {
		return nil, ErrTagNotOwn
	}
	var member int64
	if err := db.Table("user_group_members").Where("user_id = ? AND user_group_id = ?", user.ID, groupID).
		Count(&member).Error; err != nil {
		return nil, err
	}
	if member == 0 {
		return nil, ErrTagShareGroup
	}

	share := models.MediaTagShare{OwnerUserID: user.ID, NameKey: key, UserGroupID: groupID}
	var err error
	if shared {
		err = db.Clauses(clause.OnConflict{DoNothing: true}).Create(&share).Error
	} else {
		err = db.Where("owner_user_id = ? AND name_key = ? AND user_group_id = ?", user.ID, key, groupID).
			Delete(&models.MediaTagShare{}).Error
	}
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
