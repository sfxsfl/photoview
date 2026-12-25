package actions

import (
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// CanEditTags tells whether the user may add and remove tags of the media:
// the owners of its folder and admins.
func CanEditTags(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	if user == nil {
		return false, nil
	}
	if user.Admin {
		return true, nil
	}
	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return false, err
	}
	return user.OwnsAlbum(db, &album)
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

// taggableMedia loads the media, failing unless the user may tag all of them.
func taggableMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
	media, err := allViewableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	rights := newAlbumRights(db, user)
	for _, m := range media {
		ok, err := rights.canChange(&m.Album)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, errors.Errorf("%q is in a folder you don't own, no tags were changed", m.Title)
		}
	}
	return media, nil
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
	if err := models.AddMediaTags(db, mediaIDsOf(media), tags, false); err != nil {
		return nil, err
	}
	return media, nil
}

// RemoveMediaTag takes the tag from all of the media.
func RemoveMediaTag(db *gorm.DB, user *models.User, mediaIDs []int, tag string) ([]*models.Media, error) {
	media, err := taggableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	if err := models.RemoveMediaTag(db, mediaIDsOf(media), tag); err != nil {
		return nil, err
	}
	return media, nil
}

// tagCounts counts the tags of the media of the query, the most used first.
func tagCounts(db *gorm.DB, mediaIDs *gorm.DB, where func(*gorm.DB) *gorm.DB, limit int) ([]*models.TagCount, error) {
	query := db.Model(&models.MediaTag{}).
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
	counts, err := tagCounts(db, viewableMediaIDs(db, user), func(q *gorm.DB) *gorm.DB {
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
		Where("media.id IN (?)", db.Model(&models.MediaTag{}).Select("media_id").Where("name_key = ?", models.TagKey(tag))).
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
	return tagCounts(db, viewable, nil, 0)
}
