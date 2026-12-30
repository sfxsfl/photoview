package actions_test

import (
	"os"
	"path"
	"strconv"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/photoview/photoview/api/utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type selectionFixture struct {
	db                      *gorm.DB
	admin, owner, other     *models.User
	root, sub, otherRoot    string
	album, subAlbum, otherA models.Album
}

func newSelectionFixture(t *testing.T) *selectionFixture {
	db := test_utils.DatabaseTest(t)
	f := &selectionFixture{db: db}

	password := "1234"
	var err error
	f.admin, err = models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	f.owner, err = models.RegisterUser(db, "owner", &password, false)
	require.NoError(t, err)
	f.other, err = models.RegisterUser(db, "other", &password, false)
	require.NoError(t, err)

	base := t.TempDir()
	f.root = path.Join(base, "owner")
	f.sub = path.Join(f.root, "sub")
	f.otherRoot = path.Join(base, "other")
	require.NoError(t, os.MkdirAll(f.sub, 0o755))
	require.NoError(t, os.MkdirAll(f.otherRoot, 0o755))

	f.album = models.Album{Title: "owner", Path: f.root}
	require.NoError(t, db.Create(&f.album).Error)
	f.subAlbum = models.Album{Title: "sub", Path: f.sub, ParentAlbumID: &f.album.ID}
	require.NoError(t, db.Create(&f.subAlbum).Error)
	f.otherA = models.Album{Title: "other", Path: f.otherRoot}
	require.NoError(t, db.Create(&f.otherA).Error)

	require.NoError(t, db.Model(f.owner).Association("Albums").Append(&f.album, &f.subAlbum))
	require.NoError(t, db.Model(f.admin).Association("Albums").Append(&f.album, &f.subAlbum, &f.otherA))
	require.NoError(t, db.Model(f.other).Association("Albums").Append(&f.otherA))
	return f
}

func (f *selectionFixture) media(t *testing.T, album *models.Album, name string, files ...string) *models.Media {
	for _, file := range append([]string{name}, files...) {
		require.NoError(t, os.WriteFile(path.Join(album.Path, file), []byte(file), 0o644))
	}
	m := &models.Media{Title: name, Path: path.Join(album.Path, name), AlbumID: album.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	require.NoError(t, f.db.Create(m).Error)
	return m
}

func ids(media ...*models.Media) []int {
	result := make([]int, len(media))
	for i, m := range media {
		result[i] = m.ID
	}
	return result
}

func TestMediaSelectionInfo(t *testing.T) {
	f := newSelectionFixture(t)
	own := f.media(t, &f.subAlbum, "own.jpg")
	foreign := f.media(t, &f.otherA, "foreign.jpg")

	t.Run("the owner may move, share and trash", func(t *testing.T) {
		info, err := actions.MediaSelectionInfo(f.db, f.owner, ids(own))
		require.NoError(t, err)
		assert.Equal(t, &models.MediaSelectionInfo{Count: 1, CanMove: true, CanShare: true, CanTrash: true, CanTag: true, Tags: []*models.TagCount{}}, info)
	})

	t.Run("media the user can't see are left out", func(t *testing.T) {
		info, err := actions.MediaSelectionInfo(f.db, f.owner, ids(own, foreign))
		require.NoError(t, err)
		assert.Equal(t, 1, info.Count)
	})

	t.Run("an admin may do everything, also in folders of others", func(t *testing.T) {
		info, err := actions.MediaSelectionInfo(f.db, f.admin, ids(own, foreign))
		require.NoError(t, err)
		assert.Equal(t, &models.MediaSelectionInfo{Count: 2, CanMove: true, CanShare: true, CanTrash: true, CanTag: true, Tags: []*models.TagCount{}}, info)
	})

	t.Run("media shared with a user may only be viewed", func(t *testing.T) {
		_, err := actions.ShareMedia(f.db, f.other, foreign.ID, actions.ShareTarget{UserID: &f.owner.ID})
		require.NoError(t, err)

		info, err := actions.MediaSelectionInfo(f.db, f.owner, ids(own, foreign))
		require.NoError(t, err)
		// tags are everybody's own: they tag what they see
		assert.Equal(t, &models.MediaSelectionInfo{Count: 2, CanTag: true, Tags: []*models.TagCount{}}, info)
	})

	t.Run("trashed media may be restored, nothing else", func(t *testing.T) {
		_, err := actions.TrashMedia(f.db, f.admin, ids(own))
		require.NoError(t, err)

		info, err := actions.MediaSelectionInfo(f.db, f.admin, ids(own))
		require.NoError(t, err)
		assert.Equal(t, &models.MediaSelectionInfo{Count: 1, CanRestore: true, CanTag: true, Tags: []*models.TagCount{}}, info)

		restored, err := actions.RestoreMedia(f.db, f.admin, ids(own))
		require.NoError(t, err)
		require.Len(t, restored, 1)
		assert.False(t, restored[0].Trashed)

		var reloaded models.Media
		require.NoError(t, f.db.First(&reloaded, own.ID).Error)
		assert.False(t, reloaded.Trashed)
	})

	t.Run("restoring fails without owning all media", func(t *testing.T) {
		_, err := actions.RestoreMedia(f.db, f.other, ids(own))
		assert.ErrorContains(t, err, "nothing was restored")
	})
}

func TestFavoriteAndShareMediaList(t *testing.T) {
	f := newSelectionFixture(t)
	a := f.media(t, &f.album, "a.jpg")
	b := f.media(t, &f.subAlbum, "b.jpg")
	foreign := f.media(t, &f.otherA, "foreign.jpg")

	favorites := func(user *models.User) []int {
		var mediaIDs []int
		require.NoError(t, f.db.Model(&models.UserMediaData{}).Where("user_id = ? AND favorite = ?", user.ID, true).
			Order("media_id").Pluck("media_id", &mediaIDs).Error)
		return mediaIDs
	}

	t.Run("marks all media as favorites", func(t *testing.T) {
		_, err := actions.FavoriteMediaList(f.db, f.owner, ids(a, b, a), true)
		require.NoError(t, err)
		assert.Equal(t, ids(a, b), favorites(f.owner))
		assert.Empty(t, favorites(f.admin))
	})

	t.Run("unmarks them again", func(t *testing.T) {
		_, err := actions.FavoriteMediaList(f.db, f.owner, ids(b), false)
		require.NoError(t, err)
		assert.Equal(t, ids(a), favorites(f.owner))
	})

	t.Run("changes nothing if one media can't be seen", func(t *testing.T) {
		_, err := actions.FavoriteMediaList(f.db, f.owner, ids(b, foreign), true)
		assert.EqualError(t, err, "media not found")
		assert.Equal(t, ids(a), favorites(f.owner))
	})

	t.Run("shares all media with a user", func(t *testing.T) {
		count, err := actions.ShareMediaList(f.db, f.owner, ids(a, b), actions.ShareTarget{UserID: &f.other.ID})
		require.NoError(t, err)
		assert.Equal(t, 2, count)

		// sharing again keeps the shares
		count, err = actions.ShareMediaList(f.db, f.owner, ids(a, b), actions.ShareTarget{UserID: &f.other.ID})
		require.NoError(t, err)
		assert.Equal(t, 2, count)

		var shares int64
		require.NoError(t, f.db.Model(&models.MediaShare{}).Count(&shares).Error)
		assert.EqualValues(t, 2, shares)
	})

	t.Run("shares nothing if one media may not be shared", func(t *testing.T) {
		c := f.media(t, &f.album, "c.jpg")
		_, err := actions.ShareMediaList(f.db, f.owner, ids(c, foreign), actions.ShareTarget{UserID: &f.admin.ID})
		assert.Error(t, err)

		var shares int64
		require.NoError(t, f.db.Model(&models.MediaShare{}).Where("user_id = ?", f.admin.ID).Count(&shares).Error)
		assert.Zero(t, shares)
	})
}

func TestMoveMedia(t *testing.T) {
	f := newSelectionFixture(t)
	cache := t.TempDir()
	original := utils.GetTestCachePath()
	utils.ConfigureTestCache(cache)
	t.Cleanup(func() { utils.ConfigureTestCache(original) })

	exists := func(p string) bool {
		_, err := os.Stat(p)
		return err == nil
	}
	reload := func(m *models.Media) *models.Media {
		var reloaded models.Media
		require.NoError(t, f.db.First(&reloaded, m.ID).Error)
		return &reloaded
	}

	t.Run("moves the file with its counterpart and sidecar, keeping faces and favorites", func(t *testing.T) {
		raw := f.media(t, &f.album, "IMG_1.CR2", "IMG_1.JPG", "IMG_1.CR2.xmp")
		sidecar := path.Join(f.root, "IMG_1.CR2.xmp")
		require.NoError(t, f.db.Model(raw).Update("side_car_path", sidecar).Error)
		_, err := f.owner.FavoriteMedia(f.db, raw.ID, true)
		require.NoError(t, err)
		group := models.FaceGroup{Label: ptr("Anna")}
		require.NoError(t, f.db.Create(&group).Error)
		face := models.ImageFace{MediaID: raw.ID, FaceGroupID: group.ID}
		require.NoError(t, f.db.Create(&face).Error)

		cached := path.Join(cache, strconv.Itoa(f.album.ID), strconv.Itoa(raw.ID))
		require.NoError(t, os.MkdirAll(cached, 0o755))
		require.NoError(t, os.WriteFile(path.Join(cached, "thumb.jpg"), []byte("thumb"), 0o644))

		// another photo of a similar name stays where it is
		other := f.media(t, &f.album, "IMG_1.2.jpg")

		outcome, err := actions.MoveMedia(f.db, f.owner, ids(raw), f.subAlbum.ID)
		require.NoError(t, err)
		assert.Len(t, outcome.Result.Moved, 1)
		assert.Zero(t, outcome.Result.Renamed)
		assert.Empty(t, outcome.Result.Failed)

		for _, name := range []string{"IMG_1.CR2", "IMG_1.JPG", "IMG_1.CR2.xmp"} {
			assert.False(t, exists(path.Join(f.root, name)), name)
			assert.True(t, exists(path.Join(f.sub, name)), name)
		}
		assert.True(t, exists(other.Path))

		moved := reload(raw)
		assert.Equal(t, path.Join(f.sub, "IMG_1.CR2"), moved.Path)
		assert.Equal(t, models.MD5Hash(moved.Path), moved.PathHash)
		assert.Equal(t, f.subAlbum.ID, moved.AlbumID)
		require.NotNil(t, moved.SideCarPath)
		assert.Equal(t, path.Join(f.sub, "IMG_1.CR2.xmp"), *moved.SideCarPath)

		var faces int64
		require.NoError(t, f.db.Model(&models.ImageFace{}).Where("media_id = ?", raw.ID).Count(&faces).Error)
		assert.EqualValues(t, 1, faces)
		var favorite models.UserMediaData
		require.NoError(t, f.db.Where("user_id = ? AND media_id = ?", f.owner.ID, raw.ID).First(&favorite).Error)
		assert.True(t, favorite.Favorite)

		assert.False(t, exists(cached))
		assert.True(t, exists(path.Join(cache, strconv.Itoa(f.subAlbum.ID), strconv.Itoa(raw.ID), "thumb.jpg")))
	})

	t.Run("never overwrites a file of the same name", func(t *testing.T) {
		require.NoError(t, os.WriteFile(path.Join(f.sub, "dup.jpg"), []byte("already there"), 0o644))
		dup := f.media(t, &f.album, "dup.jpg")

		outcome, err := actions.MoveMedia(f.db, f.owner, ids(dup), f.subAlbum.ID)
		require.NoError(t, err)
		assert.Equal(t, 1, outcome.Result.Renamed)

		content, err := os.ReadFile(path.Join(f.sub, "dup.jpg"))
		require.NoError(t, err)
		assert.Equal(t, "already there", string(content))

		moved := reload(dup)
		assert.Equal(t, path.Join(f.sub, "dup (2).jpg"), moved.Path)
		assert.Equal(t, "dup (2).jpg", moved.Title)
		assert.True(t, exists(moved.Path))
	})

	t.Run("refuses a target folder the user may not change", func(t *testing.T) {
		m := f.media(t, &f.album, "stay.jpg")
		_, err := actions.MoveMedia(f.db, f.owner, ids(m), f.otherA.ID)
		assert.ErrorIs(t, err, actions.ErrMoveTargetNotAllowed)
		assert.True(t, exists(m.Path))
	})

	t.Run("moves nothing if one media may not be changed", func(t *testing.T) {
		mine := f.media(t, &f.album, "mine.jpg")
		foreign := f.media(t, &f.otherA, "foreign.jpg")
		_, err := actions.ShareMedia(f.db, f.other, foreign.ID, actions.ShareTarget{UserID: &f.owner.ID})
		require.NoError(t, err)

		_, err = actions.MoveMedia(f.db, f.owner, ids(mine, foreign), f.subAlbum.ID)
		assert.ErrorContains(t, err, "nothing was moved")
		assert.True(t, exists(mine.Path))
		assert.True(t, exists(foreign.Path))
	})

	t.Run("admins move between folders of different users", func(t *testing.T) {
		m := f.media(t, &f.otherA, "to_owner.jpg")
		outcome, err := actions.MoveMedia(f.db, f.admin, ids(m), f.album.ID)
		require.NoError(t, err)
		assert.Len(t, outcome.Result.Moved, 1)
		assert.Equal(t, path.Join(f.root, "to_owner.jpg"), reload(m).Path)
	})

	t.Run("a missing file stops the move with a message", func(t *testing.T) {
		gone := f.media(t, &f.album, "gone.jpg")
		require.NoError(t, os.Remove(gone.Path))

		outcome, err := actions.MoveMedia(f.db, f.owner, ids(gone), f.subAlbum.ID)
		require.NoError(t, err)
		assert.Empty(t, outcome.Result.Moved)
		require.Len(t, outcome.Result.Failed, 1)
		assert.Contains(t, outcome.Result.Failed[0], "gone.jpg")
		assert.Equal(t, f.album.ID, reload(gone).AlbumID)
	})

	t.Run("faces are removed when moving into a folder without face recognition", func(t *testing.T) {
		noFaces := path.Join(f.root, "nofaces")
		require.NoError(t, os.Mkdir(noFaces, 0o755))
		noFacesAlbum := models.Album{Title: "nofaces", Path: noFaces, ParentAlbumID: &f.album.ID}
		require.NoError(t, f.db.Create(&noFacesAlbum).Error)
		require.NoError(t, f.db.Model(f.owner).Association("Albums").Append(&noFacesAlbum))
		mode := models.FolderModeNoFaces
		_, err := actions.SetFolderMode(f.db, f.owner, noFaces, &mode)
		require.NoError(t, err)

		m := f.media(t, &f.album, "face.jpg")
		group := models.FaceGroup{}
		require.NoError(t, f.db.Create(&group).Error)
		require.NoError(t, f.db.Create(&models.ImageFace{MediaID: m.ID, FaceGroupID: group.ID}).Error)

		outcome, err := actions.MoveMedia(f.db, f.owner, ids(m), noFacesAlbum.ID)
		require.NoError(t, err)
		assert.Len(t, outcome.Result.Moved, 1)

		var faces, groups int64
		require.NoError(t, f.db.Model(&models.ImageFace{}).Where("media_id = ?", m.ID).Count(&faces).Error)
		assert.Zero(t, faces)
		require.NoError(t, f.db.Model(&models.FaceGroup{}).Where("id = ?", group.ID).Count(&groups).Error)
		assert.Zero(t, groups, "the person without photos is gone")

		// and searched again when moved back
		outcome, err = actions.MoveMedia(f.db, f.owner, ids(m), f.album.ID)
		require.NoError(t, err)
		assert.Equal(t, 1, outcome.Result.FacesToDetect)
		require.Len(t, outcome.DetectFaces, 1)
		assert.Equal(t, path.Join(f.root, "face.jpg"), outcome.DetectFaces[0].Path)
	})
}
