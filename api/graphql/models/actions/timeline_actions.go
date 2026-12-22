package actions

import (
	"time"

	"github.com/photoview/photoview/api/database/drivers"
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

func MyTimeline(db *gorm.DB, user *models.User, paginate *models.Pagination, onlyFavorites *bool,
	fromDate *time.Time) ([]*models.Media, error) {
	return MyTimelineOrdered(db, user, paginate, onlyFavorites, fromDate, nil, nil)
}

// MyTimelineOrdered is MyTimeline, with the newest or oldest photos first or
// in a random order.
func MyTimelineOrdered(db *gorm.DB, user *models.User, paginate *models.Pagination, onlyFavorites *bool,
	fromDate *time.Time, order *models.PhotoOrder, seed *int) ([]*models.Media, error) {

	const albumsTitleASC = "albums.title ASC"

	query := db.
		Joins("JOIN albums ON media.album_id = albums.id").
		Where("(media.album_id IN (?) OR media.id IN (?))", models.ViewableAlbumIDs(db, user.ID), models.SharedMediaIDs(db, user.ID))
	query = models.WhereNotTrashed(query)

	dir := "DESC"
	if order != nil && *order == models.PhotoOrderOldestFirst {
		dir = "ASC"
	}

	switch {
	case order != nil && *order == models.PhotoOrderRandom:
		s := 1
		if seed != nil {
			s = *seed
		}
		query = models.OrderRandomly(query, "media.id", s)
	case drivers.GetDatabaseDriverType(db) == drivers.POSTGRES:
		query = query.
			Order("DATE_TRUNC('year', date_shot) " + dir).
			Order("DATE_TRUNC('month', date_shot) " + dir).
			Order("DATE_TRUNC('day', date_shot) " + dir).
			Order(albumsTitleASC).
			Order("media.date_shot " + dir)
	case drivers.GetDatabaseDriverType(db) == drivers.SQLITE:
		query = query.
			Order("strftime('%Y-%m-%d', media.date_shot) " + dir). // convert to YYYY-MM-DD
			Order(albumsTitleASC).
			Order("TIME(media.date_shot) " + dir)
	default:
		query = query.
			Order("YEAR(media.date_shot) " + dir).
			Order("MONTH(media.date_shot) " + dir).
			Order("DAY(media.date_shot) " + dir).
			Order(albumsTitleASC).
			Order("TIME(media.date_shot) " + dir)
	}

	if fromDate != nil {
		if dir == "ASC" {
			query = query.Where("media.date_shot > ?", fromDate)
		} else {
			query = query.Where("media.date_shot < ?", fromDate)
		}
	}

	if onlyFavorites != nil && *onlyFavorites {
		query = query.
			Where("media.id IN (?)", db.Table("user_media_data").
				Select("user_media_data.media_id").
				Where("user_media_data.user_id = ?", user.ID).
				Where("user_media_data.favorite"))
	}

	query = models.FormatSQL(query, nil, paginate)

	var media []*models.Media
	if err := query.Find(&media).Error; err != nil {
		return nil, err
	}

	return media, nil
}
