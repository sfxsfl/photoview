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
	for _, tag := range models.NormalizeTags(tags) {
		if err := syncTagShares(db, user.ID, models.TagKey(tag)); err != nil {
			return nil, err
		}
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
	if err := syncTagShares(db, user.ID, models.TagKey(tag)); err != nil {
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
	// SharedWithGroupIDs: the groups that see the tag. For the user's own:
	// those they shared it with, or for an admin all of their groups. For the
	// tag of others: the groups of the user it reaches them through, an
	// admin's groups they are in or the groups it was shared with
	SharedWithGroupIDs []int
	// CanShare: the user's own tag, which they share tag by tag; an admin's
	// are seen by their groups anyway
	CanShare bool
	// CanDelete: the user may delete or rename the tag: their own, and for an admin the
	// one read from the files
	CanDelete bool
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
	ownersOf := map[string]map[int]bool{}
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
			if ownersOf[row.NameKey] == nil {
				ownersOf[row.NameKey] = map[int]bool{}
			}
			ownersOf[row.NameKey][*row.OwnerUserID] = true
		}
		if row.CreatedAt.After(info.LastUsed) {
			info.LastUsed = row.CreatedAt
		}
	}
	via, err := groupsSharingTags(db, user, ownerIDs, myGroupIDs)
	if err != nil {
		return nil, err
	}

	for key, info := range byKey {
		info.Count = len(media[key])
		info.CanDelete = info.Own || (user.Admin && info.FromFile)
		if !info.Own {
			info.SharedWithGroupIDs = via(key, ownersOf[key])
		}
		for name := range sharedBy[key] {
			info.SharedBy = append(info.SharedBy, name)
		}
		sort.Strings(info.SharedBy)
		if info.Own {
			// an admin's are seen by their groups anyway; sharing them shares
			// their photos
			info.CanShare = true
			if user.Admin {
				info.SharedWithGroupIDs = myGroupIDs
			} else if ids := sharedWith[key]; ids != nil {
				info.SharedWithGroupIDs = ids
			}
		}
	}
	sort.Slice(tags, func(i, j int) bool {
		return strings.ToLower(tags[i].Name) < strings.ToLower(tags[j].Name)
	})
	return tags, nil
}

// groupsSharingTags tells for the tags of others which of the user's groups
// they reach the user through: the groups the user shares with an admin who
// gave the tag, and those the tag was shared with.
func groupsSharingTags(db *gorm.DB, user *models.User, ownerIDs map[int]bool, myGroupIDs []int) (func(key string, owners map[int]bool) []int, error) {
	none := func(string, map[int]bool) []int { return []int{} }
	if len(ownerIDs) == 0 || len(myGroupIDs) == 0 {
		return none, nil
	}
	ids := make([]int, 0, len(ownerIDs))
	for id := range ownerIDs {
		ids = append(ids, id)
	}

	// the groups each admin among them shares with the user
	var adminGroups []struct{ UserID, UserGroupID int }
	if err := db.Table("user_group_members").Select("user_group_members.user_id, user_group_members.user_group_id").
		Joins("JOIN users ON users.id = user_group_members.user_id").
		Where("users.admin = ? AND user_group_members.user_id IN ? AND user_group_members.user_group_id IN ?", true, ids, myGroupIDs).
		Scan(&adminGroups).Error; err != nil {
		return nil, err
	}
	byAdmin := map[int][]int{}
	for _, row := range adminGroups {
		byAdmin[row.UserID] = append(byAdmin[row.UserID], row.UserGroupID)
	}

	var shares []models.MediaTagShare
	if err := db.Where("owner_user_id IN ? AND user_group_id IN ?", ids, myGroupIDs).Find(&shares).Error; err != nil {
		return nil, err
	}
	byShare := map[string]map[int][]int{}
	for _, share := range shares {
		if byShare[share.NameKey] == nil {
			byShare[share.NameKey] = map[int][]int{}
		}
		byShare[share.NameKey][share.OwnerUserID] = append(byShare[share.NameKey][share.OwnerUserID], share.UserGroupID)
	}

	return func(key string, owners map[int]bool) []int {
		seen := map[int]bool{}
		result := []int{}
		for owner := range owners {
			for _, id := range append(byAdmin[owner], byShare[key][owner]...) {
				if !seen[id] {
					seen[id] = true
					result = append(result, id)
				}
			}
		}
		sort.Ints(result)
		return result
	}, nil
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
// stops doing so. With photos set, the group also sees the photos with the
// tag in the user's folders, or no longer; nil leaves that as it is.
func ShareTag(db *gorm.DB, user *models.User, tag string, groupID int, shared bool, photos *bool) (*TagInfo, error) {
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

	err := db.Transaction(func(tx *gorm.DB) error {
		if !shared {
			return deleteTagShares(tx, user.ID, key, &groupID)
		}
		share := models.MediaTagShare{OwnerUserID: user.ID, NameKey: key, UserGroupID: groupID}
		if err := tx.Where(&share).FirstOrCreate(&share).Error; err != nil {
			return err
		}
		if photos != nil && share.Photos != *photos {
			share.Photos = *photos
			if err := tx.Model(&share).Update("photos", *photos).Error; err != nil {
				return err
			}
		}
		return syncTagSharePhotos(tx, &share)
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

// ErrTagNotDeletable is returned when deleting a tag the user may not delete.
var ErrTagNotDeletable = errors.New("only your own tags can be deleted, and by admins those read from the files")

// DeleteTag takes the user's tag away from all photos, and stops sharing it;
// for an admin also where it was read from the files, which then is not read
// again. Tags of others with the same name stay, and the photos and their
// files stay as they are. It returns from how many photos it was taken.
func DeleteTag(db *gorm.DB, user *models.User, tag string) (int, error) {
	key := models.TagKey(tag)
	deletable := db.Model(&models.MediaTag{}).Where("name_key = ?", key)
	if user.Admin {
		deletable = deletable.Where("owner_user_id = ? OR from_file = ?", user.ID, true)
	} else {
		deletable = deletable.Where("owner_user_id = ?", user.ID)
	}
	var mediaIDs []int
	if err := deletable.Distinct("media_id").Pluck("media_id", &mediaIDs).Error; err != nil {
		return 0, err
	}
	if len(mediaIDs) == 0 {
		return 0, ErrTagNotDeletable
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		var fromFile int64
		if user.Admin {
			if err := tx.Model(&models.MediaTag{}).Where("name_key = ? AND from_file = ?", key, true).
				Count(&fromFile).Error; err != nil {
				return err
			}
		}
		query := tx.Where("name_key = ?", key)
		if user.Admin {
			query = query.Where("owner_user_id = ? OR from_file = ?", user.ID, true)
		} else {
			query = query.Where("owner_user_id = ?", user.ID)
		}
		if err := query.Delete(&models.MediaTag{}).Error; err != nil {
			return err
		}
		if err := deleteTagShares(tx, user.ID, key, nil); err != nil {
			return err
		}
		if fromFile > 0 {
			return tx.Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "name_key"}},
				DoUpdates: clause.Assignments(map[string]interface{}{"renamed_to": ""}),
			}).Create(&models.DismissedFileTag{NameKey: key}).Error
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(mediaIDs), nil
}

// ErrTagNotRenamable is returned when renaming a tag the user may not rename.
var ErrTagNotRenamable = errors.New("only your own tags can be renamed, and by admins those read from the files")

// ErrTagNameEmpty is returned when the new name of a tag is empty.
var ErrTagNameEmpty = errors.New("the tag is empty")

// RenameTag gives the user's tag a new name on all photos; for an admin also
// where it was read from the files, which are then read under the new name.
// The groups it was shared with see it under the new name. Where the photo
// already has the new tag the two become one. Tags of others with the old
// name stay, and the photos and their files stay as they are. It returns on
// how many photos it was renamed.
func RenameTag(db *gorm.DB, user *models.User, tag string, newName string) (int, error) {
	key := models.TagKey(tag)
	newName = models.NormalizeTag(newName)
	if newName == "" {
		return 0, ErrTagNameEmpty
	}
	newKey := strings.ToLower(newName)

	renamable := func(tx *gorm.DB, key string) *gorm.DB {
		query := tx.Model(&models.MediaTag{}).Where("name_key = ?", key)
		if user.Admin {
			return query.Where("owner_user_id = ? OR (owner_user_id IS NULL AND from_file = ?)", user.ID, true)
		}
		return query.Where("owner_user_id = ?", user.ID)
	}
	var mediaIDs []int
	if err := renamable(db, key).Distinct("media_id").Pluck("media_id", &mediaIDs).Error; err != nil {
		return 0, err
	}
	if len(mediaIDs) == 0 {
		return 0, ErrTagNotRenamable
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		var rows []models.MediaTag
		if err := renamable(tx, key).Find(&rows).Error; err != nil {
			return err
		}
		fromFile := false
		for _, row := range rows {
			fromFile = fromFile || row.OwnerUserID == nil
			if newKey != key {
				// the photo already has the new tag of the same owner
				same := tx.Model(&models.MediaTag{}).Where("media_id = ? AND name_key = ?", row.MediaID, newKey)
				if row.OwnerUserID == nil {
					same = same.Where("owner_user_id IS NULL")
				} else {
					same = same.Where("owner_user_id = ?", *row.OwnerUserID)
				}
				var count int64
				if err := same.Count(&count).Error; err != nil {
					return err
				}
				if count > 0 {
					if err := tx.Delete(&models.MediaTag{}, row.ID).Error; err != nil {
						return err
					}
					continue
				}
			}
			if err := tx.Model(&models.MediaTag{}).Where("id = ?", row.ID).
				Updates(map[string]interface{}{"name": newName, "name_key": newKey}).Error; err != nil {
				return err
			}
		}
		// the new spelling for the same tag also where the photo had it already
		if err := renamable(tx, newKey).Update("name", newName).Error; err != nil {
			return err
		}

		if newKey != key {
			var shares []models.MediaTagShare
			if err := tx.Where("owner_user_id = ? AND name_key = ?", user.ID, key).Find(&shares).Error; err != nil {
				return err
			}
			if err := deleteTagShares(tx, user.ID, key, nil); err != nil {
				return err
			}
			for _, share := range shares {
				moved := models.MediaTagShare{OwnerUserID: user.ID, NameKey: newKey, UserGroupID: share.UserGroupID}
				if err := tx.Where(&moved).FirstOrCreate(&moved).Error; err != nil {
					return err
				}
				if share.Photos && !moved.Photos {
					if err := tx.Model(&moved).Update("photos", true).Error; err != nil {
						return err
					}
				}
			}
		}
		if err := syncTagShares(tx, user.ID, newKey); err != nil {
			return err
		}

		if fromFile {
			// keywords renamed before, and this one, are read under the new name
			if err := tx.Model(&models.DismissedFileTag{}).
				Where("renamed_to <> ? AND LOWER(renamed_to) = ?", "", key).
				Update("renamed_to", newName).Error; err != nil {
				return err
			}
			if err := tx.Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "name_key"}},
				DoUpdates: clause.Assignments(map[string]interface{}{"renamed_to": newName}),
			}).Create(&models.DismissedFileTag{NameKey: key, RenamedTo: newName}).Error; err != nil {
				return err
			}
			// a keyword deleted before under the new name is a tag again
			if newKey != key {
				if err := tx.Where("name_key = ? AND renamed_to = ?", newKey, "").
					Delete(&models.DismissedFileTag{}).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(mediaIDs), nil
}
