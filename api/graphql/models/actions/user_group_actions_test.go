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

func albumTitles(albums []*models.Album) []string {
	titles := make([]string, len(albums))
	for i, a := range albums {
		titles[i] = a.Title
	}
	return titles
}

func userNames(users []*models.User) []string {
	names := make([]string, len(users))
	for i, u := range users {
		names[i] = u.Username
	}
	return names
}

func TestUserGroups(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	son, err := models.RegisterUser(db, "son", &password, false)
	require.NoError(t, err)
	julian, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)

	// The admin owns the family photos, julian owns his own folder
	family := models.Album{Title: "family", Path: "/photos/family"}
	require.NoError(t, db.Save(&family).Error)
	holiday := models.Album{Title: "holiday", Path: "/photos/family/holiday", ParentAlbumID: &family.ID}
	require.NoError(t, db.Save(&holiday).Error)
	require.NoError(t, db.Model(&admin).Association("Albums").Append(&family, &holiday))

	julianAlbum := models.Album{Title: "julian", Path: "/photos/julian"}
	require.NoError(t, db.Save(&julianAlbum).Error)
	require.NoError(t, db.Model(&julian).Association("Albums").Append(&julianAlbum))

	media := []models.Media{
		{Title: "family photo", Path: "/photos/family/a.jpg", AlbumID: family.ID, DateShot: time.Now()},
		{Title: "holiday photo", Path: "/photos/family/holiday/b.jpg", AlbumID: holiday.ID, DateShot: time.Now()},
		{Title: "julian photo", Path: "/photos/julian/c.jpg", AlbumID: julianAlbum.ID, DateShot: time.Now()},
	}
	require.NoError(t, db.Save(&media).Error)

	sees := func(t *testing.T, user *models.User) []string {
		t.Helper()
		myMedia, err := actions.MyMedia(db, user, &models.Ordering{OrderBy: strPtr("title")}, nil)
		require.NoError(t, err)
		return mediaTitles(myMedia)
	}

	t.Run("without a group a user sees only their own photos", func(t *testing.T) {
		assert.Empty(t, sees(t, son))
		assert.Equal(t, []string{"julian photo"}, sees(t, julian))

		canView, err := son.CanViewAlbum(db, &family)
		require.NoError(t, err)
		assert.False(t, canView)
	})

	t.Run("group names must be unique and not empty", func(t *testing.T) {
		_, err := actions.CreateUserGroup(db, "  ")
		assert.EqualError(t, err, "group name must not be empty")
	})

	group, err := actions.CreateUserGroup(db, " Family ")
	require.NoError(t, err)
	assert.Equal(t, "Family", group.Name)

	t.Run("duplicate group names are refused", func(t *testing.T) {
		_, err := actions.CreateUserGroup(db, "Family")
		assert.EqualError(t, err, `a group named "Family" already exists`)
	})

	_, err = actions.UserGroupAddMember(db, group.ID, son.ID)
	require.NoError(t, err)
	_, err = actions.UserGroupAddAlbum(db, group.ID, &family)
	require.NoError(t, err)

	t.Run("members see the group's albums and sub-albums", func(t *testing.T) {
		assert.Equal(t, []string{"family photo", "holiday photo"}, sees(t, son))

		timeline, err := actions.MyTimeline(db, son, nil, nil, nil)
		require.NoError(t, err)
		assert.ElementsMatch(t, []string{"family photo", "holiday photo"}, mediaTitles(timeline))

		search, err := actions.Search(db, "holiday", son.ID, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"holiday photo"}, mediaTitles(search.Media))
		assert.Equal(t, []string{"holiday"}, albumTitles(search.Albums))

		onlyRoot := true
		roots, err := actions.MyAlbums(db, son, nil, nil, &onlyRoot, nil, nil)
		require.NoError(t, err)
		// With a single top-level album, Photoview lists its sub-albums instead
		assert.Equal(t, []string{"holiday"}, albumTitles(roots))

		album, err := actions.Album(db, son, holiday.ID)
		require.NoError(t, err)
		path, err := actions.AlbumPath(db, son, album)
		require.NoError(t, err)
		assert.Equal(t, []string{"family"}, albumTitles(path))
	})

	t.Run("members do not see other users' private albums", func(t *testing.T) {
		assert.NotContains(t, sees(t, son), "julian photo")
		assert.Equal(t, []string{"julian photo"}, sees(t, julian))

		_, err := actions.Album(db, son, julianAlbum.ID)
		assert.EqualError(t, err, "forbidden")
	})

	t.Run("a group grants viewing, not ownership", func(t *testing.T) {
		owns, err := son.OwnsAlbum(db, &family)
		require.NoError(t, err)
		assert.False(t, owns)

		_, err = actions.SetAlbumCover(db, son, media[0].ID)
		assert.EqualError(t, err, "forbidden")
	})

	t.Run("own and group albums are listed together", func(t *testing.T) {
		_, err := actions.UserGroupAddMember(db, group.ID, julian.ID)
		require.NoError(t, err)
		defer actions.UserGroupRemoveMember(db, group.ID, julian.ID)

		onlyRoot := true
		roots, err := actions.MyAlbums(db, julian, &models.Ordering{OrderBy: strPtr("title")}, nil, &onlyRoot, nil, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"family", "julian"}, albumTitles(roots))
	})

	t.Run("new sub-albums inherit the parent's groups", func(t *testing.T) {
		newAlbum := models.Album{Title: "new", Path: "/photos/family/new", ParentAlbumID: &family.ID}
		require.NoError(t, db.Save(&newAlbum).Error)

		canView, err := son.CanViewAlbum(db, &newAlbum)
		require.NoError(t, err)
		assert.True(t, canView, "a parent the group can see is enough for single album checks")

		require.NoError(t, models.InheritParentGroups(db, &newAlbum))
		require.NoError(t, models.InheritParentGroups(db, &newAlbum), "running twice must not fail")

		var count int64
		require.NoError(t, db.Table("user_group_albums").
			Where("user_group_id = ? AND album_id = ?", group.ID, newAlbum.ID).Count(&count).Error)
		assert.EqualValues(t, 1, count)
	})

	t.Run("lists group members, root albums and a user's groups", func(t *testing.T) {
		members, err := actions.UserGroupMembers(db, group)
		require.NoError(t, err)
		assert.Equal(t, []string{"son"}, userNames(members))

		roots, err := models.GroupRootAlbums(db, group.ID)
		require.NoError(t, err)
		assert.Equal(t, []string{"family"}, albumTitles(roots))

		groups, err := actions.UserGroupsOfUser(db, son)
		require.NoError(t, err)
		require.Len(t, groups, 1)
		assert.Equal(t, "Family", groups[0].Name)
	})

	t.Run("rename", func(t *testing.T) {
		renamed, err := actions.RenameUserGroup(db, group.ID, "Familie")
		require.NoError(t, err)
		assert.Equal(t, "Familie", renamed.Name)
	})

	t.Run("removed members lose access", func(t *testing.T) {
		_, err := actions.UserGroupRemoveMember(db, group.ID, son.ID)
		require.NoError(t, err)
		assert.Empty(t, sees(t, son))

		_, err = actions.UserGroupAddMember(db, group.ID, son.ID)
		require.NoError(t, err)
	})

	t.Run("removing a sub-album keeps the rest of the group's albums", func(t *testing.T) {
		_, err := actions.UserGroupRemoveAlbum(db, group.ID, holiday.ID)
		require.NoError(t, err)
		assert.Equal(t, []string{"family photo"}, sees(t, son))

		roots, err := models.GroupRootAlbums(db, group.ID)
		require.NoError(t, err)
		assert.Equal(t, []string{"family"}, albumTitles(roots))

		// The admin still owns everything
		assert.Equal(t, []string{"family photo", "holiday photo"}, sees(t, admin))
	})

	t.Run("deleting an album removes it from groups", func(t *testing.T) {
		extra := models.Album{Title: "extra", Path: "/photos/extra"}
		require.NoError(t, db.Save(&extra).Error)
		_, err := actions.UserGroupAddAlbum(db, group.ID, &extra)
		require.NoError(t, err)

		require.NoError(t, db.Delete(&extra).Error)

		var count int64
		require.NoError(t, db.Table("user_group_albums").Where("album_id = ?", extra.ID).Count(&count).Error)
		assert.Zero(t, count)
	})

	t.Run("deleting the group removes access but keeps albums and users", func(t *testing.T) {
		_, err := actions.DeleteUserGroup(db, group.ID)
		require.NoError(t, err)

		assert.Empty(t, sees(t, son))
		assert.Equal(t, []string{"family photo", "holiday photo"}, sees(t, admin))

		var count int64
		require.NoError(t, db.Table("user_group_members").Count(&count).Error)
		assert.Zero(t, count)

		_, err = actions.UserGroupAddMember(db, group.ID, son.ID)
		assert.EqualError(t, err, "group not found")
	})
}

func strPtr(s string) *string { return &s }
