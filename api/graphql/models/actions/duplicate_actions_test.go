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

type duplicateSet struct {
	checksum string
	titles   []string
}

func duplicateSets(t *testing.T, sets []*models.DuplicateMediaSet) []duplicateSet {
	t.Helper()
	result := make([]duplicateSet, len(sets))
	for i, set := range sets {
		result[i] = duplicateSet{set.Key, mediaTitles(set.Media)}
	}
	return result
}

func TestDuplicates(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	julian, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	son, err := models.RegisterUser(db, "son", &password, false)
	require.NoError(t, err)

	family := models.Album{Title: "family", Path: "/photos/family"}
	require.NoError(t, db.Save(&family).Error)
	require.NoError(t, db.Model(&admin).Association("Albums").Append(&family))

	julianAlbum := models.Album{Title: "julian", Path: "/photos/julian"}
	require.NoError(t, db.Save(&julianAlbum).Error)
	require.NoError(t, db.Model(&julian).Association("Albums").Append(&julianAlbum))

	// julian and son see the family album through a group
	group, err := actions.CreateUserGroup(db, "Family")
	require.NoError(t, err)
	_, err = actions.UserGroupAddMember(db, group.ID, julian.ID)
	require.NoError(t, err)
	_, err = actions.UserGroupAddMember(db, group.ID, son.ID)
	require.NoError(t, err)
	_, err = actions.UserGroupAddAlbum(db, group.ID, &family)
	require.NoError(t, err)

	sum := func(s string) *string { return &s }
	media := []models.Media{
		{Title: "a1", Path: "/photos/family/a1.jpg", AlbumID: family.ID, Checksum: sum("aaa")},
		{Title: "a2", Path: "/photos/family/a2.jpg", AlbumID: family.ID, Checksum: sum("aaa")},
		{Title: "b1", Path: "/photos/family/b1.jpg", AlbumID: family.ID, Checksum: sum("bbb")},
		{Title: "b-julian", Path: "/photos/julian/b.jpg", AlbumID: julianAlbum.ID, Checksum: sum("bbb")},
		{Title: "unique", Path: "/photos/family/u.jpg", AlbumID: family.ID, Checksum: sum("uuu")},
		{Title: "unscanned1", Path: "/photos/family/n1.jpg", AlbumID: family.ID},
		{Title: "unscanned2", Path: "/photos/family/n2.jpg", AlbumID: family.ID},
	}
	for i := range media {
		media[i].DateShot = time.Now()
	}
	require.NoError(t, db.Save(&media).Error)
	a1, a2, bJulian := &media[0], &media[1], &media[3]

	myDuplicates := func(t *testing.T, user *models.User, paginate *models.Pagination) []duplicateSet {
		t.Helper()
		sets, err := actions.MyDuplicateMedia(db, user, paginate)
		require.NoError(t, err)
		return duplicateSets(t, sets)
	}

	t.Run("each user sees duplicates among the media they can see", func(t *testing.T) {
		assert.Equal(t, []duplicateSet{{"aaa", []string{"a1", "a2"}}}, myDuplicates(t, admin, nil))
		assert.Equal(t, []duplicateSet{{"aaa", []string{"a1", "a2"}}}, myDuplicates(t, son, nil))

		// julian also sees his private copy of b1
		assert.Equal(t, []duplicateSet{
			{"aaa", []string{"a1", "a2"}},
			{"bbb", []string{"b1", "b-julian"}},
		}, myDuplicates(t, julian, nil))
	})

	t.Run("pagination counts sets", func(t *testing.T) {
		one, two := 1, 1
		assert.Equal(t, []duplicateSet{{"bbb", []string{"b1", "b-julian"}}},
			myDuplicates(t, julian, &models.Pagination{Limit: &one, Offset: &two}))
	})

	t.Run("a user without duplicates gets an empty list", func(t *testing.T) {
		loner, err := models.RegisterUser(db, "loner", &password, false)
		require.NoError(t, err)
		sets, err := actions.MyDuplicateMedia(db, loner, nil)
		require.NoError(t, err)
		assert.NotNil(t, sets)
		assert.Empty(t, sets)
	})

	t.Run("cannot keep media the user can't see", func(t *testing.T) {
		_, err := actions.TrashDuplicates(db, admin, bJulian.ID)
		assert.EqualError(t, err, "forbidden")

		_, err = actions.TrashDuplicates(db, admin, 999999)
		assert.EqualError(t, err, "media not found")
	})

	t.Run("cannot keep media without a checksum", func(t *testing.T) {
		_, err := actions.TrashDuplicates(db, admin, media[5].ID)
		assert.EqualError(t, err, "the checksum of this media is not known yet, scan again first")
	})

	t.Run("nothing is trashed if a copy is in a folder the user doesn't own", func(t *testing.T) {
		// julian sees b1 (family, owned by admin) and his own copy
		_, err := actions.TrashDuplicates(db, julian, bJulian.ID)
		assert.EqualError(t, err, "1 of the copies are in folders you don't own, nothing was moved to the trash")

		var trashed int64
		require.NoError(t, db.Model(&models.Media{}).Where("trashed = ?", true).Count(&trashed).Error)
		assert.Zero(t, trashed)
	})

	t.Run("keeps one and trashes the other copies", func(t *testing.T) {
		trashed, err := actions.TrashDuplicates(db, admin, a2.ID)
		require.NoError(t, err)
		assert.Equal(t, []string{"a1"}, mediaTitles(trashed))
		assert.True(t, trashed[0].Trashed)

		require.NoError(t, db.First(a1, a1.ID).Error)
		assert.True(t, a1.Trashed)
		require.NoError(t, db.First(a2, a2.ID).Error)
		assert.False(t, a2.Trashed)

		// trashed copies no longer count as duplicates
		assert.Empty(t, myDuplicates(t, admin, nil))
		assert.Equal(t, []duplicateSet{{"bbb", []string{"b1", "b-julian"}}}, myDuplicates(t, julian, nil))

		// and a set with nothing left to trash is a no-op
		trashed, err = actions.TrashDuplicates(db, admin, a2.ID)
		require.NoError(t, err)
		assert.Empty(t, trashed)
	})
}

func TestDuplicatesByFileName(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)

	album := models.Album{Title: "bilder", Path: "/photos"}
	require.NoError(t, db.Save(&album).Error)
	require.NoError(t, db.Model(&admin).Association("Albums").Append(&album))

	sum := func(s string) *string { return &s }
	media := []models.Media{
		// a WhatsApp copy: same name, other content
		{Title: "IMG-1.jpg", Path: "/photos/a/IMG-1.jpg", AlbumID: album.ID, Checksum: sum("big")},
		{Title: "img-1.JPG", Path: "/photos/b/img-1.JPG", AlbumID: album.ID, Checksum: sum("small")},
		// identical copies have the same name too
		{Title: "same.jpg", Path: "/photos/a/same.jpg", AlbumID: album.ID, Checksum: sum("s")},
		{Title: "same.jpg", Path: "/photos/b/same.jpg", AlbumID: album.ID, Checksum: sum("s")},
		// a checksum not computed yet still counts
		{Title: "new.jpg", Path: "/photos/a/new.jpg", AlbumID: album.ID, Checksum: sum("n")},
		{Title: "new.jpg", Path: "/photos/b/new.jpg", AlbumID: album.ID},
		{Title: "single.jpg", Path: "/photos/a/single.jpg", AlbumID: album.ID, Checksum: sum("x")},
	}
	require.NoError(t, db.Create(&media).Error)

	sets, err := actions.MyDuplicateMediaMatching(db, admin, nil, models.DuplicateMatchFileName)
	require.NoError(t, err)

	assert.Equal(t, []duplicateSet{
		{"img-1.jpg", []string{"IMG-1.jpg", "img-1.JPG"}},
		{"new.jpg", []string{"new.jpg", "new.jpg"}},
		{"same.jpg", []string{"same.jpg", "same.jpg"}},
	}, duplicateSets(t, sets))
	assert.Nil(t, sets[0].Checksum)
}

func TestTrashMediaList(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "owner", &password, false)
	require.NoError(t, err)

	own := models.Album{Title: "own", Path: "/photos"}
	other := models.Album{Title: "other", Path: "/other"}
	require.NoError(t, db.Save(&own).Error)
	require.NoError(t, db.Save(&other).Error)
	require.NoError(t, db.Model(&admin).Association("Albums").Append(&own))

	media := []models.Media{
		{Title: "a.jpg", Path: "/photos/a.jpg", AlbumID: own.ID},
		{Title: "b.jpg", Path: "/photos/b.jpg", AlbumID: own.ID},
		{Title: "c.jpg", Path: "/other/c.jpg", AlbumID: other.ID},
	}
	require.NoError(t, db.Create(&media).Error)

	trashedIDs := func() []int {
		var ids []int
		require.NoError(t, db.Model(&models.Media{}).Where("trashed = ?", true).Order("id").Pluck("id", &ids).Error)
		return ids
	}

	_, err = actions.TrashMedia(db, admin, []int{media[1].ID, media[2].ID})
	assert.Error(t, err)
	assert.Empty(t, trashedIDs())

	_, err = actions.TrashMedia(db, admin, []int{media[0].ID, 9999})
	assert.Error(t, err)
	assert.Empty(t, trashedIDs())

	trashed, err := actions.TrashMedia(db, admin, []int{media[0].ID, media[1].ID})
	require.NoError(t, err)
	assert.Len(t, trashed, 2)
	assert.Equal(t, []int{media[0].ID, media[1].ID}, trashedIDs())
}
