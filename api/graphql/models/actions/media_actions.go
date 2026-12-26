package actions

import (
	"errors"
	"fmt"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

func MyMedia(db *gorm.DB, user *models.User, order *models.Ordering, paginate *models.Pagination) ([]*models.Media, error) {
	query := db.Where("(media.album_id IN (?) OR media.id IN (?))", models.ViewableAlbumIDs(db, user.ID), models.SharedMediaIDs(db, user.ID))
	query = models.WhereNotTrashed(query)
	query = models.FormatSQL(query, order, paginate)

	var media []*models.Media
	if err := query.Find(&media).Error; err != nil {
		return nil, err
	}

	return media, nil
}

// MyTrashedMedia lists the trashed media in the albums owned by the user, for
// admins all trashed media.
func MyTrashedMedia(db *gorm.DB, user *models.User, order *models.Ordering,
	paginate *models.Pagination) ([]*models.Media, error) {

	// admins see the trash of every folder; the others the trash of the
	// folders they own
	query := db.Where("media.trashed = ?", true)
	if !user.Admin {
		query = query.Where("media.album_id IN (SELECT user_albums.album_id FROM user_albums WHERE user_albums.user_id = ?)",
			user.ID)
	}
	query = models.FormatSQL(query, order, paginate)

	var media []*models.Media
	if err := query.Find(&media).Error; err != nil {
		return nil, err
	}

	return media, nil
}

// SetMediaTrashed moves a media to the trash, or restores it from there: the
// owner of its folder and admins may.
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

	may, err := newAlbumRights(db, user).canChange(&album)
	if err != nil {
		return nil, err
	}

	if !may {
		return nil, errors.New("forbidden")
	}

	if err := db.Model(&media).Update("trashed", trashed).Error; err != nil {
		return nil, fmt.Errorf("update trashed state of media: %w", err)
	}

	return &media, nil
}

// ErrInvalidRotation is returned for a rotation that is no multiple of 90 degrees
var ErrInvalidRotation = errors.New("rotation must be a multiple of 90 degrees")

// RotateMedia turns a photo clockwise by degrees (a multiple of 90, negative
// turns it counterclockwise). Only the database changes: the face rectangles
// turn with the photo, and the cached thumbnail and high-res image are
// removed, so the next processing of the photo generates them rotated. It
// returns the paths of the cache files to delete, after the change committed.
func RotateMedia(db *gorm.DB, user *models.User, mediaID int, degrees int) (*models.Media, []string, error) {
	if degrees%90 != 0 {
		return nil, nil, ErrInvalidRotation
	}

	var media models.Media
	if err := db.First(&media, mediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, errors.New("media not found")
		}
		return nil, nil, fmt.Errorf("get media from database: %w", err)
	}

	if media.Type != models.MediaTypePhoto {
		return nil, nil, errors.New("only photos can be rotated")
	}

	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return nil, nil, fmt.Errorf("get album of media from database: %w", err)
	}

	ownsAlbum, err := user.OwnsAlbum(db, &album)
	if err != nil {
		return nil, nil, err
	}
	if !ownsAlbum {
		return nil, nil, errors.New("forbidden")
	}

	turn := ((degrees % 360) + 360) % 360
	if turn == 0 {
		return &media, nil, nil
	}

	var cacheFiles []string
	err = db.Transaction(func(tx *gorm.DB) error {
		var faces []models.ImageFace
		if err := tx.Where("media_id = ?", media.ID).Find(&faces).Error; err != nil {
			return fmt.Errorf("get faces of media: %w", err)
		}
		for _, face := range faces {
			if err := tx.Model(&models.ImageFace{}).Where("id = ?", face.ID).
				Update("rectangle", face.Rectangle.Rotated(turn)).Error; err != nil {
				return fmt.Errorf("rotate face rectangle: %w", err)
			}
		}

		var urls []models.MediaURL
		if err := tx.Where("media_id = ? AND purpose IN ?", media.ID,
			[]models.MediaPurpose{models.PhotoThumbnail, models.PhotoHighRes}).Find(&urls).Error; err != nil {
			return fmt.Errorf("get cached images of media: %w", err)
		}
		for _, url := range urls {
			url.Media = &media
			if path, err := url.CachedPath(); err == nil {
				cacheFiles = append(cacheFiles, path)
			}
			if err := tx.Delete(&models.MediaURL{}, url.ID).Error; err != nil {
				return fmt.Errorf("delete cached image of media: %w", err)
			}
		}

		media.Rotation = (media.Rotation + turn) % 360
		return tx.Model(&media).Updates(map[string]interface{}{
			"rotation": media.Rotation,
			"blurhash": nil,
		}).Error
	})
	if err != nil {
		return nil, nil, err
	}
	media.Blurhash = nil

	return &media, cacheFiles, nil
}

// CanTrashMedia tells whether the user may move the media to the trash or
// restore it: the owner of its folder and admins.
func CanTrashMedia(db *gorm.DB, user *models.User, media *models.Media) (bool, error) {
	if user == nil {
		return false, nil
	}
	if user.Admin {
		return true, nil
	}
	var album models.Album
	if err := db.First(&album, media.AlbumID).Error; err != nil {
		return false, fmt.Errorf("get album of media from database: %w", err)
	}
	return newAlbumRights(db, user).canChange(&album)
}
