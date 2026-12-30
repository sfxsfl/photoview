package test_utils

import (
	"fmt"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// FacesOnOwnPhotos gives each person a face on a photo of a folder of the
// user: persons are ones for everybody, and a user sees those on the photos
// they may see. It returns the faces, one per person.
func FacesOnOwnPhotos(t *testing.T, db *gorm.DB, user *models.User, faceGroupIDs ...int) []*models.ImageFace {
	t.Helper()
	path := fmt.Sprintf("/test-faces/%s", user.Username)
	var album models.Album
	if err := db.Where("path = ?", path).Find(&album).Error; err != nil {
		t.Fatal(err)
	}
	if album.ID == 0 {
		album = models.Album{Title: user.Username, Path: path}
		if err := db.Create(&album).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Model(user).Association("Albums").Append(&album); err != nil {
			t.Fatal(err)
		}
	}

	faces := make([]*models.ImageFace, 0, len(faceGroupIDs))
	for _, id := range faceGroupIDs {
		var n int64
		db.Model(&models.Media{}).Where("album_id = ?", album.ID).Count(&n)
		name := fmt.Sprintf("%d.jpg", n)
		media := &models.Media{Title: name, Path: path + "/" + name, AlbumID: album.ID, Type: models.MediaTypePhoto}
		if err := db.Create(media).Error; err != nil {
			t.Fatal(err)
		}
		face := &models.ImageFace{FaceGroupID: id, MediaID: media.ID}
		if err := db.Create(face).Error; err != nil {
			t.Fatal(err)
		}
		faces = append(faces, face)
	}
	return faces
}
