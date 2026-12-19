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

func TestSharing(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	julian, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	son, err := models.RegisterUser(db, "son", &password, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &password, false)
	require.NoError(t, err)

	// julian owns his folder with a sub-folder, and a private folder
	julianAlbum := models.Album{Title: "julian", Path: "/photos/julian"}
	require.NoError(t, db.Save(&julianAlbum).Error)
	holiday := models.Album{Title: "holiday", Path: "/photos/julian/holiday", ParentAlbumID: &julianAlbum.ID}
	require.NoError(t, db.Save(&holiday).Error)
	private := models.Album{Title: "private", Path: "/photos/private"}
	require.NoError(t, db.Save(&private).Error)
	require.NoError(t, db.Model(&julian).Association("Albums").Append(&julianAlbum, &holiday, &private))

	media := []models.Media{
		{Title: "julian photo", Path: "/photos/julian/a.jpg", AlbumID: julianAlbum.ID},
		{Title: "holiday photo", Path: "/photos/julian/holiday/b.jpg", AlbumID: holiday.ID},
		{Title: "private 1", Path: "/photos/private/c.jpg", AlbumID: private.ID},
		{Title: "private 2", Path: "/photos/private/d.jpg", AlbumID: private.ID},
	}
	for i := range media {
		media[i].DateShot = time.Now()
	}
	require.NoError(t, db.Save(&media).Error)
	private1, private2 := &media[2], &media[3]

	// son is in the family group, mama is not
	family, err := actions.CreateUserGroup(db, "Family")
	require.NoError(t, err)
	_, err = actions.UserGroupAddMember(db, family.ID, son.ID)
	require.NoError(t, err)

	sees := func(t *testing.T, user *models.User) []string {
		t.Helper()
		myMedia, err := actions.MyMedia(db, user, &models.Ordering{OrderBy: strPtr("title")}, nil)
		require.NoError(t, err)
		return mediaTitles(myMedia)
	}
	group := func(id int) actions.ShareTarget { return actions.ShareTarget{GroupID: &id} }
	user := func(id int) actions.ShareTarget { return actions.ShareTarget{UserID: &id} }

	t.Run("nothing is shared at first", func(t *testing.T) {
		assert.Empty(t, sees(t, son))
		items, err := actions.SharedWithMe(db, son)
		require.NoError(t, err)
		assert.Empty(t, items.Albums)
		assert.Empty(t, items.Media)
	})

	t.Run("share targets must be valid", func(t *testing.T) {
		_, err := actions.ShareAlbum(db, julian, julianAlbum.ID, actions.ShareTarget{})
		assert.EqualError(t, err, "share with either a group or a user")

		g, u := family.ID, son.ID
		_, err = actions.ShareAlbum(db, julian, julianAlbum.ID, actions.ShareTarget{GroupID: &g, UserID: &u})
		assert.EqualError(t, err, "share with either a group or a user")

		_, err = actions.ShareAlbum(db, julian, julianAlbum.ID, user(julian.ID))
		assert.EqualError(t, err, "you can't share with yourself")

		_, err = actions.ShareAlbum(db, julian, julianAlbum.ID, user(999999))
		assert.EqualError(t, err, "user not found")

		_, err = actions.ShareAlbum(db, julian, julianAlbum.ID, group(999999))
		assert.EqualError(t, err, "group not found")
	})

	t.Run("only owners and admins can share", func(t *testing.T) {
		_, err := actions.ShareAlbum(db, son, julianAlbum.ID, group(family.ID))
		assert.EqualError(t, err, "only the owner of an album can share it")

		_, err = actions.ShareMedia(db, son, private1.ID, user(mama.ID))
		assert.EqualError(t, err, "only the owner of a photo can share it")

		canShare, err := actions.CanManageAlbumShares(db, admin, &julianAlbum)
		require.NoError(t, err)
		assert.True(t, canShare)
	})

	albumShare, err := actions.ShareAlbum(db, julian, julianAlbum.ID, group(family.ID))
	require.NoError(t, err)
	assert.Equal(t, "julian", albumShare.SharedBy.Username)
	assert.Equal(t, "Family", albumShare.UserGroup.Name)

	t.Run("sharing twice returns the same share", func(t *testing.T) {
		again, err := actions.ShareAlbum(db, julian, julianAlbum.ID, group(family.ID))
		require.NoError(t, err)
		assert.Equal(t, albumShare.ID, again.ID)
	})

	t.Run("group members see a shared album and its sub-albums", func(t *testing.T) {
		assert.Equal(t, []string{"holiday photo", "julian photo"}, sees(t, son))
		assert.Empty(t, sees(t, mama))

		_, err := actions.Album(db, son, holiday.ID)
		require.NoError(t, err)
		_, err = actions.Album(db, son, private.ID)
		assert.EqualError(t, err, "forbidden")

		timeline, err := actions.MyTimeline(db, son, nil, nil, nil)
		require.NoError(t, err)
		assert.Len(t, timeline, 2)
	})

	t.Run("shared albums are listed under shared with me, not among own albums", func(t *testing.T) {
		albums, err := actions.MyAlbums(db, son, nil, nil, nil, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, albums)

		items, err := actions.SharedWithMe(db, son)
		require.NoError(t, err)
		require.Len(t, items.Albums, 1)
		assert.Equal(t, "julian", items.Albums[0].Album.Title)
		assert.Equal(t, "julian", items.Albums[0].SharedBy.Username)

		// julian doesn't see his own share as shared with him
		items, err = actions.SharedWithMe(db, julian)
		require.NoError(t, err)
		assert.Empty(t, items.Albums)
	})

	t.Run("only those who can manage shares see who an album is shared with", func(t *testing.T) {
		shares, err := actions.AlbumSharedWith(db, julian, &julianAlbum)
		require.NoError(t, err)
		require.Len(t, shares, 1)
		assert.Equal(t, "Family", shares[0].UserGroup.Name)

		shares, err = actions.AlbumSharedWith(db, son, &julianAlbum)
		require.NoError(t, err)
		assert.Empty(t, shares)
	})

	t.Run("a single photo can be shared with a user", func(t *testing.T) {
		mediaShare, err := actions.ShareMedia(db, julian, private1.ID, user(mama.ID))
		require.NoError(t, err)
		assert.Equal(t, "private 1", mediaShare.Media.Title)

		assert.Equal(t, []string{"private 1"}, sees(t, mama))

		canView, err := mama.CanViewMedia(db, private1)
		require.NoError(t, err)
		assert.True(t, canView)
		canView, err = mama.CanViewMedia(db, private2)
		require.NoError(t, err)
		assert.False(t, canView)

		// the photo's album stays closed
		_, err = actions.Album(db, mama, private.ID)
		assert.EqualError(t, err, "forbidden")

		items, err := actions.SharedWithMe(db, mama)
		require.NoError(t, err)
		require.Len(t, items.Media, 1)
		assert.Equal(t, "private 1", items.Media[0].Media.Title)

		search, err := actions.Search(db, "private", mama.ID, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"private 1"}, mediaTitles(search.Media))
	})

	t.Run("trashed media disappears from shared with me", func(t *testing.T) {
		require.NoError(t, db.Model(private1).Update("trashed", true).Error)
		defer db.Model(private1).Update("trashed", false)

		items, err := actions.SharedWithMe(db, mama)
		require.NoError(t, err)
		assert.Empty(t, items.Media)
		assert.Empty(t, sees(t, mama))
	})

	t.Run("shared by me lists everything the user shared", func(t *testing.T) {
		items, err := actions.SharedByMe(db, julian)
		require.NoError(t, err)
		assert.Len(t, items.Albums, 1)
		assert.Len(t, items.Media, 1)

		items, err = actions.SharedByMe(db, son)
		require.NoError(t, err)
		assert.Empty(t, items.Albums)
		assert.Empty(t, items.Media)
	})

	t.Run("share targets leave out the user themselves", func(t *testing.T) {
		groups, users, err := actions.ShareTargets(db, julian)
		require.NoError(t, err)
		assert.Len(t, groups, 1)
		assert.Equal(t, []string{"admin", "mama", "son"}, userNames(users))
	})

	t.Run("only owners, admins and the sharer can unshare", func(t *testing.T) {
		_, err := actions.UnshareAlbum(db, son, albumShare.ID)
		assert.EqualError(t, err, "forbidden")

		_, err = actions.UnshareAlbum(db, julian, albumShare.ID)
		require.NoError(t, err)
		assert.Empty(t, sees(t, son))

		_, err = actions.UnshareAlbum(db, julian, albumShare.ID)
		assert.EqualError(t, err, "share not found")
	})

	t.Run("deleting an album or media deletes its shares", func(t *testing.T) {
		share, err := actions.ShareAlbum(db, admin, private.ID, user(son.ID))
		require.NoError(t, err)
		require.NoError(t, db.Delete(&models.Media{}, private2.ID).Error)
		require.NoError(t, db.Delete(&models.Media{}, private1.ID).Error)
		require.NoError(t, db.Delete(&private).Error)

		var count int64
		require.NoError(t, db.Model(&models.AlbumShare{}).Where("id = ?", share.ID).Count(&count).Error)
		assert.Zero(t, count)
		require.NoError(t, db.Model(&models.MediaShare{}).Count(&count).Error)
		assert.Zero(t, count)
	})
}

func TestSharedMediaLists(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	julian, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &password, false)
	require.NoError(t, err)
	son, err := models.RegisterUser(db, "son", &password, false)
	require.NoError(t, err)

	family, err := actions.CreateUserGroup(db, "Family")
	require.NoError(t, err)
	_, err = actions.UserGroupAddMember(db, family.ID, son.ID)
	require.NoError(t, err)

	mamaAlbum := models.Album{Title: "mama", Path: "/photos/mama"}
	require.NoError(t, db.Save(&mamaAlbum).Error)
	garden := models.Album{Title: "garden", Path: "/photos/mama/garden", ParentAlbumID: &mamaAlbum.ID}
	require.NoError(t, db.Save(&garden).Error)
	require.NoError(t, db.Model(&mama).Association("Albums").Append(&mamaAlbum, &garden))

	julianAlbum := models.Album{Title: "julian", Path: "/photos/julian"}
	require.NoError(t, db.Save(&julianAlbum).Error)
	require.NoError(t, db.Model(&julian).Association("Albums").Append(&julianAlbum))

	day := func(d int) time.Time { return time.Date(2024, 1, d, 12, 0, 0, 0, time.UTC) }
	media := []models.Media{
		{Title: "rose", Path: "/photos/mama/garden/rose.jpg", AlbumID: garden.ID, DateShot: day(3)},
		{Title: "tulip", Path: "/photos/mama/tulip.jpg", AlbumID: mamaAlbum.ID, DateShot: day(1)},
		{Title: "bike", Path: "/photos/julian/bike.jpg", AlbumID: julianAlbum.ID, DateShot: day(2)},
		{Title: "trashed", Path: "/photos/mama/trashed.jpg", AlbumID: mamaAlbum.ID, DateShot: day(4), Trashed: true},
	}
	require.NoError(t, db.Save(&media).Error)
	tulip, bike := &media[1], &media[2]

	// first julian shares a photo with son, later mama shares her whole album
	// with the family and the tulip with son on its own
	shareAt := func(share any, at time.Time) {
		require.NoError(t, db.Model(share).Update("created_at", at).Error)
	}
	bikeShare, err := actions.ShareMedia(db, julian, bike.ID, actions.ShareTarget{UserID: &son.ID})
	require.NoError(t, err)
	shareAt(bikeShare, day(10))
	albumShare, err := actions.ShareAlbum(db, mama, mamaAlbum.ID, actions.ShareTarget{GroupID: &family.ID})
	require.NoError(t, err)
	shareAt(albumShare, day(11))
	tulipShare, err := actions.ShareMedia(db, mama, tulip.ID, actions.ShareTarget{UserID: &son.ID})
	require.NoError(t, err)
	shareAt(tulipShare, day(12))

	titles := func(items []*models.SharedMediaItem) []string {
		result := make([]string, len(items))
		for i, item := range items {
			result[i] = item.Media.Title + "/" + item.SharedBy.Username
		}
		return result
	}
	byShared := models.SharedMediaOrderDateShared
	asc := models.OrderDirectionAsc

	t.Run("lists media of shared albums and sub-albums and single media, newest shot first", func(t *testing.T) {
		items, err := actions.SharedWithMeMedia(db, son, nil, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"rose/mama", "bike/julian", "tulip/mama"}, titles(items))
	})

	t.Run("a media shared twice appears once with its earliest share", func(t *testing.T) {
		items, err := actions.SharedWithMeMedia(db, son, nil, &byShared, &asc)
		require.NoError(t, err)
		// rose and tulip both came with the album on day 11, before the
		// tulip was shared on its own; equal dates are ordered by ID
		assert.Equal(t, []string{"bike/julian", "rose/mama", "tulip/mama"}, titles(items))
		assert.True(t, items[2].SharedAt.Equal(day(11)), "the tulip came first with the album")
	})

	t.Run("filters by who shared", func(t *testing.T) {
		items, err := actions.SharedWithMeMedia(db, son, &julian.ID, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"bike/julian"}, titles(items))
	})

	t.Run("the sharer doesn't see their own shares as shared with them", func(t *testing.T) {
		items, err := actions.SharedWithMeMedia(db, mama, nil, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, items)
	})

	t.Run("lists what a user shared with one recipient", func(t *testing.T) {
		items, err := actions.SharedByMeMedia(db, mama, actions.ShareTarget{GroupID: &family.ID}, nil, &asc)
		require.NoError(t, err)
		assert.Equal(t, []string{"tulip/mama", "rose/mama"}, titles(items))

		items, err = actions.SharedByMeMedia(db, mama, actions.ShareTarget{UserID: &son.ID}, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"tulip/mama"}, titles(items))

		_, err = actions.SharedByMeMedia(db, mama, actions.ShareTarget{}, nil, nil)
		assert.EqualError(t, err, "give either a group or a user")
	})
}
