package models

import (
	"sort"
	"strings"
	"unicode/utf8"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// MaxTagLength is the most characters a tag may have.
const MaxTagLength = 60

// MediaTag is a short text given to a photo or video to find it by, like
// "Griechenland" or "Konfirmation". Tags are compared without case: NameKey
// is the lower case name.
//
// A tag belongs to the user who gave it (OwnerUserID) and is theirs only,
// unless they share it with a group (MediaTagShare); an admin's tags are seen
// by the groups the admin is a member of. Tags read from the keywords in the
// file have no owner and are marked FromFile: everybody who sees the photo
// sees them, and reading the file again replaces only them.
type MediaTag struct {
	Model
	MediaID     int    `gorm:"not null;uniqueIndex:idx_media_tags_media_owner_key"`
	Media       *Media `gorm:"constraint:OnDelete:CASCADE;"`
	Name        string `gorm:"not null"`
	NameKey     string `gorm:"not null;index;uniqueIndex:idx_media_tags_media_owner_key"`
	FromFile    bool   `gorm:"not null;default:false"`
	OwnerUserID *int   `gorm:"index;uniqueIndex:idx_media_tags_media_owner_key"`
	OwnerUser   *User  `gorm:"constraint:OnDelete:CASCADE;"`
}

// MediaTagShare shows the owner's tag to the members of a group, on the
// photos they can see themselves. With Photos the group also sees the photos
// with the tag that lie in the owner's folders, through media shares made for
// it (MediaShare.TagShareID); the folders stay as they are.
type MediaTagShare struct {
	Model
	OwnerUserID int        `gorm:"not null;uniqueIndex:idx_media_tag_shares_owner_key_group"`
	OwnerUser   *User      `gorm:"constraint:OnDelete:CASCADE;"`
	NameKey     string     `gorm:"not null;uniqueIndex:idx_media_tag_shares_owner_key_group"`
	UserGroupID int        `gorm:"not null;index;uniqueIndex:idx_media_tag_shares_owner_key_group"`
	UserGroup   *UserGroup `gorm:"constraint:OnDelete:CASCADE;"`
	Photos      bool       `gorm:"not null;default:false"`
}

// DismissedFileTag is a keyword of files an admin deleted or renamed as a
// tag: reading the files again does not bring it back, or gives it under the
// new name RenamedTo. The files stay as they are.
type DismissedFileTag struct {
	Model
	NameKey string `gorm:"not null;uniqueIndex"`
	// RenamedTo: the name the keyword is given as, "" when it was deleted
	RenamedTo string `gorm:"not null;default:''"`
}

// WhereTagVisible limits a query of media_tags to the tags the user sees:
// those read from the files, their own, those of admins in a group with them
// and those shared with one of their groups. Without a user, e.g. for a
// shared link, only those read from the files.
func WhereTagVisible(db *gorm.DB, query *gorm.DB, user *User) *gorm.DB {
	if user == nil {
		return query.Where("media_tags.from_file = ?", true)
	}
	myGroups := db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)
	adminsWithMe := db.Table("users").Select("users.id").
		Joins("JOIN user_group_members ON user_group_members.user_id = users.id").
		Where("users.admin = ?", true).
		Where("user_group_members.user_group_id IN (?)", myGroups)
	sharedWithMe := db.Table("media_tag_shares").Select("1").
		Where("media_tag_shares.owner_user_id = media_tags.owner_user_id").
		Where("media_tag_shares.name_key = media_tags.name_key").
		Where("media_tag_shares.user_group_id IN (?)", myGroups)
	return query.Where(db.
		Where("media_tags.from_file = ?", true).
		Or("media_tags.owner_user_id = ?", user.ID).
		Or("media_tags.owner_user_id IN (?)", adminsWithMe).
		Or("EXISTS (?)", sharedWithMe))
}

// MigrateTagOwners gives the tags given before tags had owners to the first
// admin, and drops the index that allowed a tag on a photo only once. It
// does nothing once that is done.
func MigrateTagOwners(db *gorm.DB) error {
	if db.Migrator().HasIndex(&MediaTag{}, "idx_media_tags_media_key") {
		if err := db.Migrator().DropIndex(&MediaTag{}, "idx_media_tags_media_key"); err != nil {
			return err
		}
	}
	var admin User
	err := db.Where("admin = ?", true).Order("id").Limit(1).Find(&admin).Error
	if err != nil || admin.ID == 0 {
		return err
	}
	return db.Model(&MediaTag{}).
		Where("owner_user_id IS NULL AND from_file = ?", false).
		Update("owner_user_id", admin.ID).Error
}

// NormalizeTag trims a tag and joins its words with single spaces. It
// returns "" for a tag that is empty, and cuts it to MaxTagLength characters.
func NormalizeTag(name string) string {
	name = strings.Join(strings.Fields(name), " ")
	if utf8.RuneCountInString(name) > MaxTagLength {
		name = strings.TrimSpace(string([]rune(name)[:MaxTagLength]))
	}
	return name
}

// TagKey is the key tags are compared by.
func TagKey(name string) string {
	return strings.ToLower(NormalizeTag(name))
}

// NormalizeTags normalizes the tags, without empty ones and doubles.
func NormalizeTags(names []string) []string {
	seen := map[string]bool{}
	var tags []string
	for _, name := range names {
		name = NormalizeTag(name)
		key := strings.ToLower(name)
		if name == "" || seen[key] {
			continue
		}
		seen[key] = true
		tags = append(tags, name)
	}
	return tags
}

// existingTagNames returns for each key the spelling the tag already has
// among the owner's tags and those read from files, so "griechenland"
// becomes "Griechenland" when that one exists.
func existingTagNames(db *gorm.DB, keys []string, ownerUserID *int) (map[string]string, error) {
	names := map[string]string{}
	if len(keys) == 0 {
		return names, nil
	}
	query := db.Model(&MediaTag{}).Select("name_key, MIN(name) AS name").
		Where("name_key IN ?", keys)
	if ownerUserID != nil {
		query = query.Where("owner_user_id = ? OR from_file = ?", *ownerUserID, true)
	} else {
		query = query.Where("from_file = ?", true)
	}
	var rows []struct{ NameKey, Name string }
	err := query.Group("name_key").Scan(&rows).Error
	for _, row := range rows {
		names[row.NameKey] = row.Name
	}
	return names, err
}

// AddMediaTags gives the user's tags to every one of the media; without a
// user they are tags read from the file. A tag the media has from the same
// owner already stays as it is.
func AddMediaTags(db *gorm.DB, mediaIDs []int, names []string, ownerUserID *int) error {
	names = NormalizeTags(names)
	if len(names) == 0 || len(mediaIDs) == 0 {
		return nil
	}
	keys := make([]string, len(names))
	for i, name := range names {
		keys[i] = strings.ToLower(name)
	}
	spelling, err := existingTagNames(db, keys, ownerUserID)
	if err != nil {
		return err
	}

	// the unique index does not stop doubles without an owner, as NULLs
	// differ: leave out those there are already
	have := map[[2]any]bool{}
	var existing []MediaTag
	query := db.Select("media_id", "name_key").Where("media_id IN ? AND name_key IN ?", mediaIDs, keys)
	if ownerUserID != nil {
		query = query.Where("owner_user_id = ?", *ownerUserID)
	} else {
		query = query.Where("owner_user_id IS NULL")
	}
	if err := query.Find(&existing).Error; err != nil {
		return err
	}
	for _, tag := range existing {
		have[[2]any{tag.MediaID, tag.NameKey}] = true
	}

	tags := make([]MediaTag, 0, len(mediaIDs)*len(names))
	for _, id := range mediaIDs {
		for i, name := range names {
			if have[[2]any{id, keys[i]}] {
				continue
			}
			if existing, ok := spelling[keys[i]]; ok {
				name = existing
			}
			tags = append(tags, MediaTag{MediaID: id, Name: name, NameKey: keys[i], FromFile: ownerUserID == nil, OwnerUserID: ownerUserID})
		}
	}
	if len(tags) == 0 {
		return nil
	}
	return db.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(tags, 500).Error
}

// RemoveMediaTag takes the user's tag from every one of the media; an admin
// also takes it away where it was read from the file. Tags of others stay.
func RemoveMediaTag(db *gorm.DB, user *User, mediaIDs []int, name string) error {
	if len(mediaIDs) == 0 {
		return nil
	}
	query := db.Where("media_id IN ? AND name_key = ?", mediaIDs, TagKey(name))
	if user.Admin {
		query = query.Where("owner_user_id = ? OR from_file = ?", user.ID, true)
	} else {
		query = query.Where("owner_user_id = ?", user.ID)
	}
	return query.Delete(&MediaTag{}).Error
}

// SetFileTags replaces the tags of the media read from its file, leaving out
// those an admin deleted. Tags given in Photoview stay, also when the file has
// the same keyword.
func SetFileTags(db *gorm.DB, mediaID int, keywords []string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("media_id = ? AND from_file = ?", mediaID, true).Delete(&MediaTag{}).Error; err != nil {
			return err
		}
		keywords = NormalizeTags(keywords)
		if len(keywords) == 0 {
			return nil
		}
		keys := make([]string, len(keywords))
		for i, keyword := range keywords {
			keys[i] = strings.ToLower(keyword)
		}
		var renamed []DismissedFileTag
		if err := tx.Where("name_key IN ? AND renamed_to <> ?", keys, "").Find(&renamed).Error; err != nil {
			return err
		}
		for _, rename := range renamed {
			for i := range keywords {
				if keys[i] == rename.NameKey {
					keywords[i] = rename.RenamedTo
					keys[i] = strings.ToLower(rename.RenamedTo)
				}
			}
		}
		var dismissed []string
		if err := tx.Model(&DismissedFileTag{}).Where("name_key IN ? AND renamed_to = ?", keys, "").
			Pluck("name_key", &dismissed).Error; err != nil {
			return err
		}
		skip := map[string]bool{}
		for _, key := range dismissed {
			skip[key] = true
		}
		var kept []string
		for i, keyword := range keywords {
			if !skip[keys[i]] {
				kept = append(kept, keyword)
			}
		}
		kept = NormalizeTags(kept)
		return AddMediaTags(tx, []int{mediaID}, kept, nil)
	})
}

// MediaTagInfo is a tag of a photo as the user sees it.
type MediaTagInfo struct {
	Name string
	// Own: the user gave it
	Own bool
	// FromFile: read from the keywords in the file
	FromFile bool
	// CanRemove: the user may take it away, their own and, for an admin, those
	// read from the file
	CanRemove bool
}

// TagsOfMedia returns the tags the user sees on each media, sorted, each
// name once.
func TagsOfMedia(db *gorm.DB, user *User, mediaIDs []int) (map[int][]*MediaTagInfo, error) {
	result := map[int][]*MediaTagInfo{}
	if len(mediaIDs) == 0 {
		return result, nil
	}
	var tags []MediaTag
	query := WhereTagVisible(db, db.Model(&MediaTag{}), user).
		Select("media_tags.media_id", "media_tags.name", "media_tags.name_key", "media_tags.from_file", "media_tags.owner_user_id").
		Where("media_tags.media_id IN ?", mediaIDs)
	if err := query.Find(&tags).Error; err != nil {
		return nil, err
	}
	byKey := map[int]map[string]*MediaTagInfo{}
	for _, tag := range tags {
		if byKey[tag.MediaID] == nil {
			byKey[tag.MediaID] = map[string]*MediaTagInfo{}
		}
		info := byKey[tag.MediaID][tag.NameKey]
		if info == nil {
			info = &MediaTagInfo{Name: tag.Name}
			byKey[tag.MediaID][tag.NameKey] = info
			result[tag.MediaID] = append(result[tag.MediaID], info)
		}
		own := user != nil && tag.OwnerUserID != nil && *tag.OwnerUserID == user.ID
		info.Own = info.Own || own
		info.FromFile = info.FromFile || tag.FromFile
		info.CanRemove = info.CanRemove || own || (tag.FromFile && user != nil && user.Admin)
	}
	for id := range result {
		sort.Slice(result[id], func(i, j int) bool {
			return strings.ToLower(result[id][i].Name) < strings.ToLower(result[id][j].Name)
		})
	}
	return result, nil
}
