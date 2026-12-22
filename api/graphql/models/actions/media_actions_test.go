package actions_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
)

func TestMyMedia(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	user, err := models.RegisterUser(db, "user", &password, false)
	assert.NoError(t, err)

	rootAlbum := models.Album{
		Title: "root",
		Path:  "/photos",
	}

	assert.NoError(t, db.Save(&rootAlbum).Error)

	childAlbum := models.Album{
		Title:         "subalbum",
		Path:          "/photos/subalbum",
		ParentAlbumID: &rootAlbum.ID,
	}

	assert.NoError(t, db.Save(&childAlbum).Error)

	assert.NoError(t, db.Model(&user).Association("Albums").Append(&rootAlbum))
	assert.NoError(t, db.Model(&user).Association("Albums").Append(&childAlbum))

	media := []models.Media{
		{
			Title:   "pic1",
			Path:    "/photos/pic1",
			AlbumID: rootAlbum.ID,
		},
		{
			Title:   "pic2",
			Path:    "/photos/pic2",
			AlbumID: rootAlbum.ID,
		},
		{
			Title:   "pic3",
			Path:    "/photos/subalbum/pic3",
			AlbumID: childAlbum.ID,
		},
		{
			Title:   "pic4",
			Path:    "/photos/subalbum/pic4",
			AlbumID: childAlbum.ID,
		},
	}

	assert.NoError(t, db.Save(&media).Error)

	anotherUser, err := models.RegisterUser(db, "user2", &password, false)
	assert.NoError(t, err)

	anotherAlbum := models.Album{
		Title: "AnotherAlbum",
		Path:  "/another",
	}

	assert.NoError(t, db.Save(&anotherAlbum).Error)

	anotherMedia := models.Media{
		Title:   "anotherPic",
		Path:    "/another/anotherPic",
		AlbumID: anotherAlbum.ID,
	}

	assert.NoError(t, db.Save(&anotherMedia).Error)

	assert.NoError(t, db.Model(&anotherUser).Association("Albums").Append(&anotherAlbum))

	t.Run("Simple query", func(t *testing.T) {
		myMedia, err := actions.MyMedia(db, user, nil, nil)

		assert.NoError(t, err)
		assert.Len(t, myMedia, 4)
	})
}

func TestRotateMedia(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	owner, err := models.RegisterUser(db, "owner", &password, false)
	assert.NoError(t, err)
	stranger, err := models.RegisterUser(db, "stranger", &password, false)
	assert.NoError(t, err)

	album := models.Album{Title: "album", Path: "/photos"}
	assert.NoError(t, db.Save(&album).Error)
	assert.NoError(t, db.Model(&owner).Association("Albums").Append(&album))

	photo := models.Media{Title: "pic.jpg", Path: "/photos/pic.jpg", AlbumID: album.ID, Type: models.MediaTypePhoto}
	assert.NoError(t, db.Save(&photo).Error)
	video := models.Media{Title: "clip.mp4", Path: "/photos/clip.mp4", AlbumID: album.ID, Type: models.MediaTypeVideo}
	assert.NoError(t, db.Save(&video).Error)

	blurhash := "LKO2?U%2Tw=w]~RBVZRi};RPxuwH"
	assert.NoError(t, db.Model(&photo).Update("blurhash", blurhash).Error)

	urls := []models.MediaURL{
		{MediaID: photo.ID, MediaName: "pic.jpg", Width: 400, Height: 300, Purpose: models.MediaOriginal, ContentType: "image/jpeg"},
		{MediaID: photo.ID, MediaName: "thumbnail_pic.jpg", Width: 400, Height: 300, Purpose: models.PhotoThumbnail, ContentType: "image/jpeg"},
	}
	assert.NoError(t, db.Create(&urls).Error)

	group := models.FaceGroup{}
	assert.NoError(t, db.Save(&group).Error)
	face := models.ImageFace{
		FaceGroupID: group.ID,
		MediaID:     photo.ID,
		Rectangle:   models.FaceRectangle{MinX: 0.1, MaxX: 0.3, MinY: 0.2, MaxY: 0.5},
	}
	assert.NoError(t, db.Save(&face).Error)

	t.Run("refuses users who do not own the album", func(t *testing.T) {
		_, _, err := actions.RotateMedia(db, stranger, photo.ID, 90)
		assert.EqualError(t, err, "forbidden")
	})

	t.Run("refuses odd angles and videos", func(t *testing.T) {
		_, _, err := actions.RotateMedia(db, owner, photo.ID, 45)
		assert.ErrorIs(t, err, actions.ErrInvalidRotation)

		_, _, err = actions.RotateMedia(db, owner, video.ID, 90)
		assert.Error(t, err)
	})

	t.Run("turns the photo, its faces and drops the cached images", func(t *testing.T) {
		media, cacheFiles, err := actions.RotateMedia(db, owner, photo.ID, -90)
		assert.NoError(t, err)
		assert.Equal(t, 270, media.Rotation)
		assert.Len(t, cacheFiles, 1)
		assert.Contains(t, cacheFiles[0], "thumbnail_pic.jpg")

		var stored models.Media
		assert.NoError(t, db.First(&stored, photo.ID).Error)
		assert.Equal(t, 270, stored.Rotation)
		assert.Nil(t, stored.Blurhash)

		var purposes []models.MediaPurpose
		assert.NoError(t, db.Model(&models.MediaURL{}).Where("media_id = ?", photo.ID).Pluck("purpose", &purposes).Error)
		assert.Equal(t, []models.MediaPurpose{models.MediaOriginal}, purposes)

		var storedFace models.ImageFace
		assert.NoError(t, db.First(&storedFace, face.ID).Error)
		assert.InDelta(t, face.Rectangle.Rotated(270).MinX, storedFace.Rectangle.MinX, 1e-6)
		assert.InDelta(t, face.Rectangle.Rotated(270).MaxY, storedFace.Rectangle.MaxY, 1e-6)

		media, _, err = actions.RotateMedia(db, owner, photo.ID, 180)
		assert.NoError(t, err)
		assert.Equal(t, 90, media.Rotation)
	})
}
