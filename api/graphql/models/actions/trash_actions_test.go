package actions_test

import (
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func mediaTitles(media []*models.Media) []string {
	titles := make([]string, len(media))
	for i, m := range media {
		titles[i] = m.Title
	}
	return titles
}

func TestTrashMedia(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)

	other, err := models.RegisterUser(db, "other", &password, false)
	require.NoError(t, err)

	album := models.Album{Title: "album", Path: "/photos"}
	require.NoError(t, db.Save(&album).Error)
	require.NoError(t, db.Model(&admin).Association("Albums").Append(&album))

	media := []models.Media{
		{Title: "keep", Path: "/photos/keep.jpg", AlbumID: album.ID, DateShot: time.Now()},
		{Title: "trash", Path: "/photos/trash.jpg", AlbumID: album.ID, DateShot: time.Now()},
	}
	require.NoError(t, db.Save(&media).Error)
	keep, trash := &media[0], &media[1]

	t.Run("media starts outside the trash", func(t *testing.T) {
		trashed, err := actions.MyTrashedMedia(db, admin, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, trashed)
	})

	t.Run("cannot trash media of an album the user does not own", func(t *testing.T) {
		_, err := actions.SetMediaTrashed(db, other, trash.ID, true)
		assert.EqualError(t, err, "forbidden")
	})

	t.Run("cannot trash media that does not exist", func(t *testing.T) {
		_, err := actions.SetMediaTrashed(db, admin, 999999, true)
		assert.EqualError(t, err, "media not found")
	})

	t.Run("trashed media is hidden from the gallery", func(t *testing.T) {
		result, err := actions.SetMediaTrashed(db, admin, trash.ID, true)
		require.NoError(t, err)
		assert.True(t, result.Trashed)

		myMedia, err := actions.MyMedia(db, admin, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"keep"}, mediaTitles(myMedia))

		timeline, err := actions.MyTimeline(db, admin, nil, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"keep"}, mediaTitles(timeline))

		search, err := actions.Search(db, "trash", admin.ID, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, search.Media)

		trashed, err := actions.MyTrashedMedia(db, admin, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"trash"}, mediaTitles(trashed))
	})

	t.Run("the file is not part of the trash, only the database record", func(t *testing.T) {
		var stored models.Media
		require.NoError(t, db.First(&stored, trash.ID).Error)
		assert.Equal(t, "/photos/trash.jpg", stored.Path)
		assert.True(t, stored.Trashed)
	})

	t.Run("album cover skips trashed media", func(t *testing.T) {
		// "trash" has the highest id, so it would be the automatic cover
		thumbnail, err := album.Thumbnail(db)
		require.NoError(t, err)
		require.NotNil(t, thumbnail)
		assert.Equal(t, keep.ID, thumbnail.ID)

		// An explicit cover in the trash falls back to the automatic cover
		album.CoverID = &trash.ID
		thumbnail, err = album.Thumbnail(db)
		require.NoError(t, err)
		require.NotNil(t, thumbnail)
		assert.Equal(t, keep.ID, thumbnail.ID)
		album.CoverID = nil
	})

	t.Run("album with only trashed media is treated as empty", func(t *testing.T) {
		_, err := actions.SetMediaTrashed(db, admin, keep.ID, true)
		require.NoError(t, err)

		albums, err := actions.MyAlbums(db, admin, nil, nil, nil, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, albums)

		thumbnail, err := album.Thumbnail(db)
		require.NoError(t, err)
		assert.Nil(t, thumbnail)

		_, err = actions.SetMediaTrashed(db, admin, keep.ID, false)
		require.NoError(t, err)
	})

	t.Run("restored media is visible again", func(t *testing.T) {
		result, err := actions.SetMediaTrashed(db, admin, trash.ID, false)
		require.NoError(t, err)
		assert.False(t, result.Trashed)

		myMedia, err := actions.MyMedia(db, admin, nil, nil)
		require.NoError(t, err)
		assert.ElementsMatch(t, []string{"keep", "trash"}, mediaTitles(myMedia))

		trashed, err := actions.MyTrashedMedia(db, admin, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, trashed)
	})
}

// The owner of a folder and admins may trash and restore its media; the
// trash of the owner lists it, admins see all trashed media.
func TestTrashByOwnerAndAdmin(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	owner, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	viewer, err := models.RegisterUser(db, "mama", &password, false)
	require.NoError(t, err)

	album := models.Album{Title: "faces", Path: "/photos/julian/faces"}
	require.NoError(t, db.Save(&album).Error)
	require.NoError(t, db.Model(&owner).Association("Albums").Append(&album))

	media := []models.Media{
		{Title: "a", Path: "/photos/julian/faces/a.jpg", AlbumID: album.ID, DateShot: time.Now()},
		{Title: "b", Path: "/photos/julian/faces/b.jpg", AlbumID: album.ID, DateShot: time.Now()},
	}
	require.NoError(t, db.Save(&media).Error)
	a, b := &media[0], &media[1]

	may := func(user *models.User, m *models.Media) bool {
		ok, err := actions.CanTrashMedia(db, user, m)
		require.NoError(t, err)
		return ok
	}
	assert.True(t, may(owner, a), "the owner")
	assert.True(t, may(admin, a), "an admin, though not the owner")
	assert.False(t, may(viewer, a), "another user")
	assert.False(t, may(nil, a), "nobody logged in")

	_, err = actions.TrashMedia(db, viewer, []int{a.ID})
	assert.Error(t, err)

	_, err = actions.TrashMedia(db, owner, []int{a.ID})
	require.NoError(t, err)
	_, err = actions.SetMediaTrashed(db, admin, b.ID, true)
	require.NoError(t, err)

	trashed, err := actions.MyTrashedMedia(db, owner, nil, nil)
	require.NoError(t, err)
	assert.ElementsMatch(t, []string{"a", "b"}, mediaTitles(trashed), "both land in the owner's trash")

	trashed, err = actions.MyTrashedMedia(db, admin, nil, nil)
	require.NoError(t, err)
	assert.ElementsMatch(t, []string{"a", "b"}, mediaTitles(trashed), "admins see all trashed media")

	trashed, err = actions.MyTrashedMedia(db, viewer, nil, nil)
	require.NoError(t, err)
	assert.Empty(t, trashed)

	_, err = actions.RestoreMedia(db, viewer, []int{a.ID})
	assert.Error(t, err)
	_, err = actions.RestoreMedia(db, admin, []int{a.ID})
	require.NoError(t, err)
	_, err = actions.RestoreMedia(db, owner, []int{b.ID})
	require.NoError(t, err)

	trashed, err = actions.MyTrashedMedia(db, owner, nil, nil)
	require.NoError(t, err)
	assert.Empty(t, trashed)
}
