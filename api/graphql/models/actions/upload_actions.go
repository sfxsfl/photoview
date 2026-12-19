package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// CanUploadToAlbum reports whether the user may add files to the album's folder:
// admins everywhere, other users (also the guest account) in folders they own.
func CanUploadToAlbum(db *gorm.DB, user *models.User, album *models.Album) (bool, error) {
	if user == nil {
		return false, nil
	}
	if user.Admin {
		return true, nil
	}
	return user.OwnsAlbum(db, album)
}

// AlbumOwners returns the users owning the album, whose scans pick up new files in it.
func AlbumOwners(db *gorm.DB, album *models.Album) ([]*models.User, error) {
	var owners []*models.User
	err := db.Where("id IN (SELECT user_id FROM user_albums WHERE album_id = ?)", album.ID).Find(&owners).Error
	return owners, err
}
