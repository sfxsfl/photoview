package actions_test

import (
	"os"
	"path"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func tagNames(counts []*models.TagCount) []string {
	names := make([]string, len(counts))
	for i, c := range counts {
		names[i] = c.Name
	}
	return names
}

func TestNormalizeTags(t *testing.T) {
	assert.Equal(t, "Urlaub 2018", models.NormalizeTag("  Urlaub   2018 "))
	assert.Equal(t, []string{"Griechenland", "Urlaub"},
		models.NormalizeTags([]string{"Griechenland", " griechenland ", "", "Urlaub"}))
	long := models.NormalizeTag(string(make([]rune, 0)) + "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
	assert.Len(t, long, models.MaxTagLength)
}

// tagFixture: admin and owner are in the group Family, other is not. The
// owner sees their folder and foreign.jpg of other, shared with them.
type tagFixture struct {
	*selectionFixture
	family        *models.UserGroup
	a, b, foreign *models.Media
}

func newTagFixture(t *testing.T) *tagFixture {
	f := &tagFixture{selectionFixture: newSelectionFixture(t)}
	f.a = f.media(t, &f.album, "a.jpg")
	f.b = f.media(t, &f.subAlbum, "b.jpg")
	f.foreign = f.media(t, &f.otherA, "foreign.jpg")
	var err error
	f.family, err = actions.CreateUserGroup(f.db, "Family")
	require.NoError(t, err)
	for _, user := range []*models.User{f.admin, f.owner} {
		_, err = actions.UserGroupAddMember(f.db, f.family.ID, user.ID)
		require.NoError(t, err)
	}
	_, err = actions.ShareMedia(f.db, f.other, f.foreign.ID, actions.ShareTarget{UserID: &f.owner.ID})
	require.NoError(t, err)
	return f
}

// tagsOf are the tags the user sees on the photo
func (f *tagFixture) tagsOf(t *testing.T, user *models.User, m *models.Media) []string {
	tags, err := models.TagsOfMedia(f.db, user, []int{m.ID})
	require.NoError(t, err)
	names := []string{}
	for _, tag := range tags[m.ID] {
		names = append(names, tag.Name)
	}
	return names
}

func TestMediaTags(t *testing.T) {
	f := newTagFixture(t)
	a, b, foreign := f.a, f.b, f.foreign

	t.Run("a user tags several photos at once, for themselves", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a, b), []string{"Griechenland", "Urlaub 2018"})
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018"}, f.tagsOf(t, f.owner, a))
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018"}, f.tagsOf(t, f.owner, b))
		// private: not even the admin, who sees the photos, sees them
		assert.Empty(t, f.tagsOf(t, f.admin, a))
	})

	t.Run("a tag in other case keeps the spelling it has, and is not added twice", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a), []string{"griechenland", "  konfirmation "})
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "konfirmation", "Urlaub 2018"}, f.tagsOf(t, f.owner, a))
	})

	t.Run("an empty tag is refused", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a), []string{"  "})
		assert.Error(t, err)
	})

	t.Run("everybody tags the photos they see, not others", func(t *testing.T) {
		// foreign.jpg is shared with the owner
		_, err := actions.AddMediaTags(f.db, f.owner, ids(foreign), []string{"Frankreich"})
		require.NoError(t, err)
		assert.Equal(t, []string{"Frankreich"}, f.tagsOf(t, f.owner, foreign))
		assert.Empty(t, f.tagsOf(t, f.other, foreign))

		// the other user does not see a.jpg
		_, err = actions.AddMediaTags(f.db, f.other, ids(foreign, a), []string{"Paris"})
		assert.Error(t, err)
		assert.Empty(t, f.tagsOf(t, f.other, foreign))

		canEdit, err := actions.CanEditTags(f.db, f.owner, foreign)
		require.NoError(t, err)
		assert.True(t, canEdit)
		canEdit, err = actions.CanEditTags(f.db, nil, foreign)
		require.NoError(t, err)
		assert.False(t, canEdit)
	})

	t.Run("the admin's tags, shared with Family, are seen there, and only the admin removes them", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.admin, ids(a, foreign), []string{"Familienfest"})
		require.NoError(t, err)
		// private until shared, also for an admin
		assert.NotContains(t, f.tagsOf(t, f.owner, a), "Familienfest")
		_, err = actions.ShareTag(f.db, f.admin, "Familienfest", group(f.family), true)
		require.NoError(t, err)
		assert.Contains(t, f.tagsOf(t, f.owner, a), "Familienfest")
		assert.Contains(t, f.tagsOf(t, f.owner, foreign), "Familienfest")
		// not in Family
		assert.Empty(t, f.tagsOf(t, f.other, foreign))

		infos, err := models.TagsOfMedia(f.db, f.owner, ids(a))
		require.NoError(t, err)
		for _, info := range infos[a.ID] {
			assert.Equal(t, info.Name != "Familienfest", info.CanRemove, info.Name)
		}

		_, err = actions.RemoveMediaTag(f.db, f.owner, ids(a), "familienfest")
		require.NoError(t, err)
		assert.Contains(t, f.tagsOf(t, f.owner, a), "Familienfest")
	})

	t.Run("a tag shared with a group is seen by its members", func(t *testing.T) {
		info, err := actions.ShareTag(f.db, f.owner, "urlaub 2018", group(f.family), true)
		require.NoError(t, err)
		assert.Equal(t, []int{f.family.ID}, info.SharedWithGroupIDs)
		assert.Equal(t, []string{"Urlaub 2018"}, f.tagsOf(t, f.admin, b))
		assert.NotContains(t, f.tagsOf(t, f.admin, a), "Griechenland")

		// only their own tags
		_, err = actions.ShareTag(f.db, f.owner, "Familienfest", group(f.family), true)
		assert.ErrorIs(t, err, actions.ErrTagNotOwn)
		_, err = actions.ShareTag(f.db, f.other, "Urlaub 2018", group(f.family), true)
		assert.ErrorIs(t, err, actions.ErrTagNotOwn)

		// with a single user, who then sees the photos with it too
		assert.False(t, f.sees(t, f.other, b))
		info, err = actions.ShareTag(f.db, f.owner, "Urlaub 2018", person(f.other), true)
		require.NoError(t, err)
		assert.Equal(t, []int{f.other.ID}, info.SharedWithUserIDs)
		assert.True(t, f.sees(t, f.other, b))
		assert.Equal(t, []string{"Urlaub 2018"}, f.tagsOf(t, f.other, b))
		otherTags, err := actions.UserTags(f.db, f.other)
		require.NoError(t, err)
		require.Len(t, otherTags, 1)
		assert.Equal(t, []int{f.other.ID}, otherTags[0].SharedWithUserIDs)
		assert.Equal(t, []string{"owner"}, otherTags[0].SharedBy)
		_, err = actions.ShareTag(f.db, f.owner, "Urlaub 2018", person(f.other), false)
		require.NoError(t, err)
		assert.False(t, f.sees(t, f.other, b))

		info, err = actions.ShareTag(f.db, f.owner, "Urlaub 2018", group(f.family), false)
		require.NoError(t, err)
		assert.Empty(t, info.SharedWithGroupIDs)
		assert.Empty(t, f.tagsOf(t, f.admin, b))
	})

	t.Run("tags read from the file are seen by everybody, only the admin removes them", func(t *testing.T) {
		require.NoError(t, models.SetFileTags(f.db, foreign.ID, []string{"Eiffelturm"}))
		assert.Contains(t, f.tagsOf(t, f.other, foreign), "Eiffelturm")
		assert.Contains(t, f.tagsOf(t, f.owner, foreign), "Eiffelturm")
		assert.Equal(t, []string{"Eiffelturm"}, f.tagsOf(t, nil, foreign))

		_, err := actions.RemoveMediaTag(f.db, f.other, ids(foreign), "Eiffelturm")
		require.NoError(t, err)
		assert.Contains(t, f.tagsOf(t, f.other, foreign), "Eiffelturm")
		_, err = actions.RemoveMediaTag(f.db, f.admin, ids(foreign), "Eiffelturm")
		require.NoError(t, err)
		assert.NotContains(t, f.tagsOf(t, f.other, foreign), "Eiffelturm")
	})

	t.Run("suggestions: what the user sees, those starting with the text first", func(t *testing.T) {
		all, err := actions.TagSuggestions(f.db, f.owner, "", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"Familienfest", "Griechenland", "Urlaub 2018", "Frankreich", "konfirmation"}, tagNames(all))
		assert.Equal(t, 2, all[0].Count)

		found, err := actions.TagSuggestions(f.db, f.owner, "REI", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"Frankreich"}, tagNames(found))

		found, err = actions.TagSuggestions(f.db, f.owner, "k", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"konfirmation", "Frankreich"}, tagNames(found))

		// the other user sees none of these
		none, err := actions.TagSuggestions(f.db, f.other, "", 0)
		require.NoError(t, err)
		assert.Empty(t, none)

		// LIKE wildcards are only text
		none, err = actions.TagSuggestions(f.db, f.owner, "%", 0)
		require.NoError(t, err)
		assert.Empty(t, none)
	})

	t.Run("the photos with a tag, also found by search", func(t *testing.T) {
		media, err := actions.MediaWithTag(f.db, f.owner, "GRIECHENLAND", nil)
		require.NoError(t, err)
		assert.ElementsMatch(t, []string{"a.jpg", "b.jpg"}, mediaTitles(media))

		// the admin sees the photos, not the owner's tag
		media, err = actions.MediaWithTag(f.db, f.admin, "Griechenland", nil)
		require.NoError(t, err)
		assert.Empty(t, media)

		result, err := actions.Search(f.db, "griech", f.owner.ID, nil, nil)
		require.NoError(t, err)
		require.Len(t, result.Tags, 1)
		assert.Equal(t, "Griechenland", result.Tags[0].Name)
		assert.Equal(t, 2, result.Tags[0].Count)
	})

	t.Run("the selection tells the tags the user sees; everybody may tag", func(t *testing.T) {
		info, err := actions.MediaSelectionInfo(f.db, f.owner, ids(a, b))
		require.NoError(t, err)
		assert.True(t, info.CanTag)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018", "Familienfest", "konfirmation"}, tagNames(info.Tags))
		// the admin's Familienfest stays
		for _, tag := range info.Tags {
			assert.Equal(t, tag.Name != "Familienfest", tag.CanRemove, tag.Name)
		}

		info, err = actions.MediaSelectionInfo(f.db, f.owner, ids(a, foreign))
		require.NoError(t, err)
		assert.True(t, info.CanTag)
	})

	t.Run("the tags page: all tags A to Z, the latest given first", func(t *testing.T) {
		tags, err := actions.UserTags(f.db, f.owner)
		require.NoError(t, err)
		names := []string{}
		for _, tag := range tags {
			names = append(names, tag.Name)
		}
		assert.Equal(t, []string{"Familienfest", "Frankreich", "Griechenland", "konfirmation", "Urlaub 2018"}, names)
		assert.False(t, tags[0].Own)
		assert.False(t, tags[0].CanShare)
		assert.Equal(t, []string{"admin"}, tags[0].SharedBy)
		// the admin's tag reaches the owner through Family
		assert.Equal(t, []int{f.family.ID}, tags[0].SharedWithGroupIDs)
		// the own private Frankreich: no group
		assert.Empty(t, tags[1].SharedWithGroupIDs)
		assert.True(t, tags[2].Own)
		assert.True(t, tags[2].CanShare)
		assert.Equal(t, 2, tags[2].Count)

		// the admin's own tag, shared with Family
		adminTags, err := actions.UserTags(f.db, f.admin)
		require.NoError(t, err)
		require.Len(t, adminTags, 1)
		assert.Equal(t, []int{f.family.ID}, adminTags[0].SharedWithGroupIDs)
		assert.True(t, adminTags[0].CanShare)

		recent, err := actions.RecentTags(f.db, f.owner, 2)
		require.NoError(t, err)
		require.Len(t, recent, 2)
		// own first, the latest given first: Frankreich after konfirmation
		assert.Equal(t, "Frankreich", recent[0].Name)
		assert.True(t, recent[0].Own && recent[1].Own)
	})

	t.Run("removes the user's tag from several photos", func(t *testing.T) {
		_, err := actions.RemoveMediaTag(f.db, f.owner, ids(a, b), "urlaub 2018")
		require.NoError(t, err)
		assert.Equal(t, []string{"Familienfest", "Griechenland", "konfirmation"}, f.tagsOf(t, f.owner, a))
		assert.Equal(t, []string{"Griechenland"}, f.tagsOf(t, f.owner, b))
	})

	t.Run("reading the file replaces only the keywords of the file", func(t *testing.T) {
		require.NoError(t, models.SetFileTags(f.db, b.ID, []string{"Kreta", "Griechenland"}))
		assert.Equal(t, []string{"Griechenland", "Kreta"}, f.tagsOf(t, f.owner, b))

		require.NoError(t, models.SetFileTags(f.db, b.ID, []string{"Rhodos"}))
		// Griechenland was given in Photoview and stays
		assert.Equal(t, []string{"Griechenland", "Rhodos"}, f.tagsOf(t, f.owner, b))
	})

	t.Run("tags go with their photo", func(t *testing.T) {
		require.NoError(t, f.db.Delete(&models.Media{}, b.ID).Error)
		var count int64
		require.NoError(t, f.db.Model(&models.MediaTag{}).Where("media_id = ?", b.ID).Count(&count).Error)
		assert.Zero(t, count)
	})
}

func TestDeleteTag(t *testing.T) {
	f := newTagFixture(t)
	_, err := actions.AddMediaTags(f.db, f.owner, ids(f.a, f.b), []string{"Urlaub"})
	require.NoError(t, err)
	_, err = actions.ShareTag(f.db, f.owner, "Urlaub", group(f.family), true)
	require.NoError(t, err)
	_, err = actions.AddMediaTags(f.db, f.admin, ids(f.a), []string{"Urlaub"})
	require.NoError(t, err)
	_, err = actions.ShareTag(f.db, f.admin, "Urlaub", group(f.family), true)
	require.NoError(t, err)
	require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))

	t.Run("a user deletes their tag from all photos, others' stay", func(t *testing.T) {
		count, err := actions.DeleteTag(f.db, f.owner, "urlaub")
		require.NoError(t, err)
		assert.Equal(t, 2, count)
		// the admin's on a.jpg stays, b.jpg has none left
		assert.Equal(t, []string{"Urlaub"}, f.tagsOf(t, f.owner, f.a))
		assert.Empty(t, f.tagsOf(t, f.owner, f.b))
		var shares int64
		require.NoError(t, f.db.Model(&models.MediaTagShare{}).Where("owner_user_id = ?", f.owner.ID).
			Count(&shares).Error)
		assert.Zero(t, shares)

		// nothing of theirs left
		_, err = actions.DeleteTag(f.db, f.owner, "Urlaub")
		assert.ErrorIs(t, err, actions.ErrTagNotDeletable)
		// the photos stay
		var photos int64
		require.NoError(t, f.db.Model(&models.Media{}).Count(&photos).Error)
		assert.EqualValues(t, 3, photos)
	})

	t.Run("an admin deletes it also from the files, and reading them again does not bring it back", func(t *testing.T) {
		tags, err := actions.UserTags(f.db, f.admin)
		require.NoError(t, err)
		for _, tag := range tags {
			assert.True(t, tag.CanDelete, tag.Name)
		}
		ownerTags, err := actions.UserTags(f.db, f.other)
		require.NoError(t, err)
		for _, tag := range ownerTags {
			assert.False(t, tag.CanDelete, tag.Name)
		}

		count, err := actions.DeleteTag(f.db, f.admin, "Urlaub")
		require.NoError(t, err)
		assert.Equal(t, 2, count)
		assert.Equal(t, []string{"Paris"}, f.tagsOf(t, f.other, f.foreign))

		require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))
		assert.Equal(t, []string{"Paris"}, f.tagsOf(t, f.other, f.foreign))

		// given by hand it is a tag again
		_, err = actions.AddMediaTags(f.db, f.other, ids(f.foreign), []string{"Urlaub"})
		require.NoError(t, err)
		assert.Equal(t, []string{"Paris", "Urlaub"}, f.tagsOf(t, f.other, f.foreign))
	})
}

func TestRenameTag(t *testing.T) {
	f := newTagFixture(t)
	_, err := actions.AddMediaTags(f.db, f.owner, ids(f.a, f.b), []string{"Urlaub"})
	require.NoError(t, err)
	_, err = actions.AddMediaTags(f.db, f.owner, ids(f.b), []string{"Griechenland"})
	require.NoError(t, err)
	_, err = actions.ShareTag(f.db, f.owner, "Urlaub", group(f.family), true)
	require.NoError(t, err)
	_, err = actions.AddMediaTags(f.db, f.admin, ids(f.a), []string{"Urlaub"})
	require.NoError(t, err)
	_, err = actions.ShareTag(f.db, f.admin, "Urlaub", group(f.family), true)
	require.NoError(t, err)
	require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))

	t.Run("the new name reaches the groups it was shared with, others' tags stay", func(t *testing.T) {
		assert.Equal(t, []string{"Urlaub"}, f.tagsOf(t, f.admin, f.b))
		count, err := actions.RenameTag(f.db, f.owner, "urlaub", " Urlaub   2018 ")
		require.NoError(t, err)
		assert.Equal(t, 2, count)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018"}, f.tagsOf(t, f.owner, f.b))
		// the admin, in Family, sees the shared tag under its new name
		assert.Equal(t, []string{"Urlaub 2018"}, f.tagsOf(t, f.admin, f.b))
		// the admin's own "Urlaub" on a.jpg stays
		assert.Equal(t, []string{"Urlaub", "Urlaub 2018"}, f.tagsOf(t, f.admin, f.a))
		tags, err := actions.UserTags(f.db, f.owner)
		require.NoError(t, err)
		for _, tag := range tags {
			if tag.Name == "Urlaub 2018" {
				assert.Equal(t, []int{f.family.ID}, tag.SharedWithGroupIDs)
			}
		}
	})

	t.Run("renamed to a tag the photo has, the two become one", func(t *testing.T) {
		count, err := actions.RenameTag(f.db, f.owner, "Urlaub 2018", "griechenland")
		require.NoError(t, err)
		assert.Equal(t, 2, count)
		// with the admin's "Urlaub", shared with Family
		assert.Equal(t, []string{"griechenland", "Urlaub"}, f.tagsOf(t, f.owner, f.a))
		assert.Equal(t, []string{"griechenland"}, f.tagsOf(t, f.owner, f.b))
	})

	t.Run("only one's own, and an empty name is refused", func(t *testing.T) {
		_, err := actions.RenameTag(f.db, f.other, "Urlaub", "Ferien")
		assert.ErrorIs(t, err, actions.ErrTagNotRenamable)
		_, err = actions.RenameTag(f.db, f.owner, "griechenland", "   ")
		assert.ErrorIs(t, err, actions.ErrTagNameEmpty)
	})

	t.Run("an admin renames a tag of the files, reading them again keeps the new name", func(t *testing.T) {
		count, err := actions.RenameTag(f.db, f.admin, "Urlaub", "Ferien")
		require.NoError(t, err)
		assert.Equal(t, 2, count)
		assert.Equal(t, []string{"Ferien", "Paris"}, f.tagsOf(t, f.other, f.foreign))
		assert.Equal(t, []string{"Ferien", "griechenland"}, f.tagsOf(t, f.admin, f.a))

		require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))
		assert.Equal(t, []string{"Ferien", "Paris"}, f.tagsOf(t, f.other, f.foreign))

		// renamed once more, the keyword follows
		_, err = actions.RenameTag(f.db, f.admin, "Ferien", "Sommer")
		require.NoError(t, err)
		require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))
		assert.Equal(t, []string{"Paris", "Sommer"}, f.tagsOf(t, f.other, f.foreign))

		// deleted after renaming, it does not come back
		_, err = actions.DeleteTag(f.db, f.admin, "Sommer")
		require.NoError(t, err)
		require.NoError(t, models.SetFileTags(f.db, f.foreign.ID, []string{"Urlaub", "Paris"}))
		assert.Equal(t, []string{"Paris"}, f.tagsOf(t, f.other, f.foreign))
	})
}

func TestMigrateTagOwners(t *testing.T) {
	f := newTagFixture(t)
	// given before tags had owners
	require.NoError(t, f.db.Create(&models.MediaTag{MediaID: f.a.ID, Name: "Alt", NameKey: "alt"}).Error)
	require.NoError(t, models.SetFileTags(f.db, f.a.ID, []string{"Datei"}))

	require.NoError(t, models.MigrateTagOwners(f.db))
	require.NoError(t, models.MigrateTagOwners(f.db))

	var tags []models.MediaTag
	require.NoError(t, f.db.Order("name").Find(&tags).Error)
	require.Len(t, tags, 2)
	require.NotNil(t, tags[0].OwnerUserID)
	assert.Equal(t, f.admin.ID, *tags[0].OwnerUserID)
	assert.Nil(t, tags[1].OwnerUserID)
	// the admin's: shared with Family once
	require.NoError(t, actions.MigrateTagShares(f.db))
	assert.Equal(t, []string{"Alt", "Datei"}, f.tagsOf(t, f.owner, f.a))
}

func TestFolderAlbumID(t *testing.T) {
	f := newSelectionFixture(t)
	foreign := f.media(t, &f.otherA, "foreign.jpg")
	_, err := actions.ShareMedia(f.db, f.other, foreign.ID, actions.ShareTarget{UserID: &f.owner.ID})
	require.NoError(t, err)

	id, err := actions.FolderAlbumID(f.db, f.other, foreign)
	require.NoError(t, err)
	require.NotNil(t, id)
	assert.Equal(t, f.otherA.ID, *id)

	// shared on its own: the folder stays closed
	id, err = actions.FolderAlbumID(f.db, f.owner, foreign)
	require.NoError(t, err)
	assert.Nil(t, id)
}

// group is a share with the group
func group(g *models.UserGroup) actions.ShareTarget {
	return actions.ShareTarget{GroupID: &g.ID}
}

// person is a share with the user
func person(u *models.User) actions.ShareTarget {
	return actions.ShareTarget{UserID: &u.ID}
}

// sees tells whether the user can view the media
func (f *tagFixture) sees(t *testing.T, user *models.User, m *models.Media) bool {
	var count int64
	require.NoError(t, models.WhereMediaViewable(f.db, f.db.Model(&models.Media{}).Where("media.id = ?", m.ID), user.ID).
		Count(&count).Error)
	return count > 0
}

func TestShareTagPhotos(t *testing.T) {
	f := newTagFixture(t)
	friends, err := actions.CreateUserGroup(f.db, "Friends")
	require.NoError(t, err)
	for _, user := range []*models.User{f.owner, f.other} {
		_, err = actions.UserGroupAddMember(f.db, friends.ID, user.ID)
		require.NoError(t, err)
	}
	_, err = actions.AddMediaTags(f.db, f.owner, ids(f.a, f.b, f.foreign), []string{"Urlaub"})
	require.NoError(t, err)
	require.False(t, f.sees(t, f.other, f.a))

	targetOf := func(t *testing.T, user *models.User, tag string, group *models.UserGroup) *actions.TagShareTarget {
		targets, err := actions.TagShareTargets(f.db, user, tag)
		require.NoError(t, err)
		for _, target := range targets {
			if target.Group != nil && target.Group.ID == group.ID {
				return target
			}
		}
		t.Fatalf("group %s not listed", group.Name)
		return nil
	}

	t.Run("before, the owner is told how many photos the group would see", func(t *testing.T) {
		targets, err := actions.TagShareTargets(f.db, f.owner, "Urlaub")
		require.NoError(t, err)
		// all groups and the other users
		assert.Len(t, targets, 4)
		target := targetOf(t, f.owner, "Urlaub", friends)
		assert.False(t, target.Shared)
		assert.Equal(t, 3, target.Photos)
		assert.Equal(t, 0, target.VisiblePhotos)
		assert.Equal(t, 2, target.AddablePhotos)
		// foreign.jpg lies in the folder of other, who shared it with owner only
		assert.Equal(t, 1, target.HiddenPhotos)
	})

	t.Run("sharing the tag shows its photos, not the rest of the folder", func(t *testing.T) {
		rest := f.media(t, &f.album, "rest.jpg")
		_, err := actions.ShareTag(f.db, f.owner, "Urlaub", group(friends), true)
		require.NoError(t, err)
		assert.True(t, f.sees(t, f.other, f.a))
		assert.True(t, f.sees(t, f.other, f.b))
		assert.False(t, f.sees(t, f.other, rest))
		target := targetOf(t, f.owner, "Urlaub", friends)
		assert.True(t, target.Shared)
		assert.Equal(t, 2, target.VisiblePhotos)
		// the folder stays unshared
		var albumShares int64
		require.NoError(t, f.db.Model(&models.AlbumShare{}).Count(&albumShares).Error)
		assert.Zero(t, albumShares)
	})

	t.Run("the photos are not listed as shared one by one, the tag is", func(t *testing.T) {
		withMe, err := actions.SharedWithMe(f.db, f.other)
		require.NoError(t, err)
		assert.Empty(t, withMe.Media)
		media, err := actions.SharedWithMeMedia(f.db, f.other, nil, nil, nil)
		require.NoError(t, err)
		assert.Empty(t, media)
		byMe, err := actions.SharedByMe(f.db, f.owner)
		require.NoError(t, err)
		assert.Empty(t, byMe.Media)

		shares, err := actions.MyTagShares(f.db, f.owner)
		require.NoError(t, err)
		require.Len(t, shares, 1)
		assert.Equal(t, "Urlaub", shares[0].Tag)
		assert.Equal(t, friends.ID, shares[0].Group.ID)
		assert.Equal(t, 3, shares[0].Photos)
		// foreign.jpg stays hidden
		assert.Equal(t, 2, shares[0].VisiblePhotos)
		assert.NotNil(t, shares[0].Thumbnail)
	})

	t.Run("the photos follow the tag", func(t *testing.T) {
		_, err := actions.RemoveMediaTag(f.db, f.owner, ids(f.b), "Urlaub")
		require.NoError(t, err)
		assert.False(t, f.sees(t, f.other, f.b))
		_, err = actions.AddMediaTags(f.db, f.owner, ids(f.b), []string{"urlaub"})
		require.NoError(t, err)
		assert.True(t, f.sees(t, f.other, f.b))

		_, err = actions.RenameTag(f.db, f.owner, "Urlaub", "Ferien")
		require.NoError(t, err)
		assert.True(t, f.sees(t, f.other, f.b))
		assert.True(t, targetOf(t, f.owner, "Ferien", friends).Shared)
	})

	t.Run("no longer shared or deleted, the photos are hidden again; shares by hand stay", func(t *testing.T) {
		_, err := actions.ShareMedia(f.db, f.owner, f.a.ID, actions.ShareTarget{GroupID: &friends.ID})
		require.NoError(t, err)

		_, err = actions.ShareTag(f.db, f.owner, "Ferien", group(friends), false)
		require.NoError(t, err)
		assert.False(t, f.sees(t, f.other, f.b))

		_, err = actions.ShareTag(f.db, f.owner, "Ferien", group(friends), true)
		require.NoError(t, err)
		assert.True(t, f.sees(t, f.other, f.b))
		_, err = actions.DeleteTag(f.db, f.owner, "Ferien")
		require.NoError(t, err)
		assert.False(t, f.sees(t, f.other, f.b))
		assert.True(t, f.sees(t, f.other, f.a), "shared by hand")
		var left int64
		require.NoError(t, f.db.Model(&models.MediaShare{}).Where("tag_share_id IS NOT NULL").Count(&left).Error)
		assert.Zero(t, left)
	})

	t.Run("an admin shows only photos of their own folders, not another user's", func(t *testing.T) {
		adminRoot := path.Join(t.TempDir(), "admin")
		require.NoError(t, os.MkdirAll(adminRoot, 0o755))
		adminAlbum := models.Album{Title: "admin", Path: adminRoot}
		require.NoError(t, f.db.Create(&adminAlbum).Error)
		require.NoError(t, f.db.Model(f.admin).Association("Albums").Append(&adminAlbum))
		mine := f.media(t, &adminAlbum, "mine.jpg")

		_, err := actions.AddMediaTags(f.db, f.admin, ids(mine, f.foreign), []string{"Griechenland"})
		require.NoError(t, err)
		assert.False(t, f.sees(t, f.owner, mine))

		target := targetOf(t, f.admin, "Griechenland", f.family)
		assert.False(t, target.Shared)
		assert.Equal(t, 1, target.AddablePhotos)
		// foreign.jpg is in the folder of other: the admin may not show it
		assert.Equal(t, 1, target.HiddenPhotos)

		_, err = actions.ShareTag(f.db, f.admin, "Griechenland", group(f.family), true)
		require.NoError(t, err)
		assert.True(t, f.sees(t, f.owner, mine))
		var shared []int
		require.NoError(t, f.db.Model(&models.MediaShare{}).Where("tag_share_id IS NOT NULL").
			Pluck("media_id", &shared).Error)
		assert.Equal(t, []int{mine.ID}, shared)
	})
}

func TestMigrateTagShares(t *testing.T) {
	f := newTagFixture(t)
	adminRoot := path.Join(t.TempDir(), "admin")
	require.NoError(t, os.MkdirAll(adminRoot, 0o755))
	adminAlbum := models.Album{Title: "admin", Path: adminRoot}
	require.NoError(t, f.db.Create(&adminAlbum).Error)
	require.NoError(t, f.db.Model(f.admin).Association("Albums").Append(&adminAlbum))
	mine := f.media(t, &adminAlbum, "mine.jpg")
	// given while an admin's tags were seen by their groups without sharing
	require.NoError(t, models.AddMediaTags(f.db, ids(mine), []string{"Greece"}, &f.admin.ID))
	require.NoError(t, models.AddMediaTags(f.db, ids(f.a), []string{"Privat"}, &f.owner.ID))
	assert.Empty(t, f.tagsOf(t, f.owner, mine))

	require.NoError(t, actions.MigrateTagShares(f.db))
	// shared with Family now, with the photo
	assert.True(t, f.sees(t, f.owner, mine))
	assert.Equal(t, []string{"Greece"}, f.tagsOf(t, f.owner, mine))
	// the tags of others stay private
	assert.Empty(t, f.tagsOf(t, f.admin, f.a))

	// once: unshared afterwards it stays so
	_, err := actions.ShareTag(f.db, f.admin, "Greece", group(f.family), false)
	require.NoError(t, err)
	require.NoError(t, actions.MigrateTagShares(f.db))
	assert.False(t, f.sees(t, f.owner, mine))
}
