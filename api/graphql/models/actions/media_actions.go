package actions

import (
	"errors"
	"fmt"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

func MyMedia(db *gorm.DB, user *models.User, order *models.Ordering, paginate *models.Pagination) ([]*models.Media, error) {
	if err := user.FillAlbums(db); err != nil {
		return nil, err
	}

	query := db.Where("media.album_id IN (SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?)",
		user.ID)
	query = models.WhereNotTrashed(query)
	query = models.FormatSQL(query, order, paginate)

	var media []*models.Media
	if err := query.Find(&media).Error; err != nil {
		return nil, err
	}

	return media, nil
}

// MyTrashedMedia lists the trashed media in the albums owned by the user.
func MyTrashedMedia(db *gorm.DB, user *models.User, order *models.Ordering,
	paginate *models.Pagination) ([]*models.Media, error) {

	query := db.
		Where("media.album_id IN (SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?)",
			user.ID).
		Where("media.trashed = ?", true)
	query = models.FormatSQL(query, order, paginate)

	var media []*models.Media
	if err := query.Find(&media).Error; err != nil {
		return nil, err
	}

	return media, nil
}

// SetMediaTrashed moves a media owned by the user to the trash, or restores it from there.
// Only the database is updated, the media file on disk is never touched.
func SetMediaTrashed(db *gorm.DB, user *models.User, mediaID int, trashed bool) (*models.Media, error) {
	var media models.Media
	if err := db.First(&media, mediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("media not found")
		}
		return nil, fmt.Errorf("get media from database: %w", err)
	}

	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return nil, fmt.Errorf("get album of media from database: %w", err)
	}

	ownsAlbum, err := user.OwnsAlbum(db, &album)
	if err != nil {
		return nil, err
	}

	if !ownsAlbum {
		return nil, errors.New("forbidden")
	}

	if err := db.Model(&media).Update("trashed", trashed).Error; err != nil {
		return nil, fmt.Errorf("update trashed state of media: %w", err)
	}

	return &media, nil
}
