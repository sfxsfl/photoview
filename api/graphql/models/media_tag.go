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
// is the lower case name. Tags read from the keywords in the file are marked
// FromFile, so reading the file again replaces only them.
type MediaTag struct {
	Model
	MediaID  int    `gorm:"not null;uniqueIndex:idx_media_tags_media_key"`
	Media    *Media `gorm:"constraint:OnDelete:CASCADE;"`
	Name     string `gorm:"not null"`
	NameKey  string `gorm:"not null;index;uniqueIndex:idx_media_tags_media_key"`
	FromFile bool   `gorm:"not null;default:false"`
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

// existingTagNames returns for each key the spelling the tag already has,
// so "griechenland" becomes "Griechenland" when that one exists.
func existingTagNames(db *gorm.DB, keys []string) (map[string]string, error) {
	names := map[string]string{}
	if len(keys) == 0 {
		return names, nil
	}
	var rows []struct{ NameKey, Name string }
	err := db.Model(&MediaTag{}).Select("name_key, MIN(name) AS name").
		Where("name_key IN ?", keys).Group("name_key").Scan(&rows).Error
	for _, row := range rows {
		names[row.NameKey] = row.Name
	}
	return names, err
}

// AddMediaTags gives the tags to every one of the media. A tag the media
// has already stays as it is.
func AddMediaTags(db *gorm.DB, mediaIDs []int, names []string, fromFile bool) error {
	names = NormalizeTags(names)
	if len(names) == 0 || len(mediaIDs) == 0 {
		return nil
	}
	keys := make([]string, len(names))
	for i, name := range names {
		keys[i] = strings.ToLower(name)
	}
	spelling, err := existingTagNames(db, keys)
	if err != nil {
		return err
	}

	tags := make([]MediaTag, 0, len(mediaIDs)*len(names))
	for _, id := range mediaIDs {
		for i, name := range names {
			if existing, ok := spelling[keys[i]]; ok {
				name = existing
			}
			tags = append(tags, MediaTag{MediaID: id, Name: name, NameKey: keys[i], FromFile: fromFile})
		}
	}
	return db.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(tags, 500).Error
}

// RemoveMediaTag takes the tag from every one of the media.
func RemoveMediaTag(db *gorm.DB, mediaIDs []int, name string) error {
	if len(mediaIDs) == 0 {
		return nil
	}
	return db.Where("media_id IN ? AND name_key = ?", mediaIDs, TagKey(name)).Delete(&MediaTag{}).Error
}

// SetFileTags replaces the tags of the media read from its file. Tags given
// in Photoview stay, also when the file has the same keyword.
func SetFileTags(db *gorm.DB, mediaID int, keywords []string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("media_id = ? AND from_file = ?", mediaID, true).Delete(&MediaTag{}).Error; err != nil {
			return err
		}
		return AddMediaTags(tx, []int{mediaID}, keywords, true)
	})
}

// TagNamesOfMedia returns the tags of each media, sorted.
func TagNamesOfMedia(db *gorm.DB, mediaIDs []int) (map[int][]string, error) {
	result := map[int][]string{}
	if len(mediaIDs) == 0 {
		return result, nil
	}
	var tags []MediaTag
	if err := db.Select("media_id", "name").Where("media_id IN ?", mediaIDs).Find(&tags).Error; err != nil {
		return nil, err
	}
	for _, tag := range tags {
		result[tag.MediaID] = append(result[tag.MediaID], tag.Name)
	}
	for id := range result {
		sort.Slice(result[id], func(i, j int) bool {
			return strings.ToLower(result[id][i]) < strings.ToLower(result[id][j])
		})
	}
	return result, nil
}
