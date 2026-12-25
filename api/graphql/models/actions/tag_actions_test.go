package actions_test

import (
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

func TestMediaTags(t *testing.T) {
	f := newSelectionFixture(t)
	a := f.media(t, &f.album, "a.jpg")
	b := f.media(t, &f.subAlbum, "b.jpg")
	foreign := f.media(t, &f.otherA, "foreign.jpg")

	tagsOf := func(m *models.Media) []string {
		tags, err := models.TagNamesOfMedia(f.db, []int{m.ID})
		require.NoError(t, err)
		return tags[m.ID]
	}

	t.Run("the owner tags several photos at once", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a, b), []string{"Griechenland", "Urlaub 2018"})
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018"}, tagsOf(a))
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018"}, tagsOf(b))
	})

	t.Run("a tag in other case keeps the spelling it has, and is not added twice", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a), []string{"griechenland", "  konfirmation "})
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "konfirmation", "Urlaub 2018"}, tagsOf(a))
	})

	t.Run("an empty tag is refused", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a), []string{"  "})
		assert.Error(t, err)
	})

	t.Run("others may not tag, and nothing changes", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.owner, ids(a, foreign), []string{"Frankreich"})
		assert.Error(t, err)
		assert.NotContains(t, tagsOf(a), "Frankreich")

		_, err = actions.ShareMedia(f.db, f.other, foreign.ID, actions.ShareTarget{UserID: &f.owner.ID})
		require.NoError(t, err)
		_, err = actions.AddMediaTags(f.db, f.owner, ids(foreign), []string{"Frankreich"})
		assert.ErrorContains(t, err, "no tags were changed")

		canEdit, err := actions.CanEditTags(f.db, f.owner, foreign)
		require.NoError(t, err)
		assert.False(t, canEdit)
		canEdit, err = actions.CanEditTags(f.db, f.owner, a)
		require.NoError(t, err)
		assert.True(t, canEdit)
	})

	t.Run("admins tag everywhere", func(t *testing.T) {
		_, err := actions.AddMediaTags(f.db, f.admin, ids(foreign), []string{"Frankreich"})
		require.NoError(t, err)
		assert.Equal(t, []string{"Frankreich"}, tagsOf(foreign))
	})

	t.Run("suggestions: what the user can see, those starting with the text first", func(t *testing.T) {
		// the owner sees foreign.jpg, shared with them
		all, err := actions.TagSuggestions(f.db, f.owner, "", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018", "Frankreich", "konfirmation"}, tagNames(all))
		assert.Equal(t, 2, all[0].Count)

		found, err := actions.TagSuggestions(f.db, f.owner, "REI", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"Frankreich"}, tagNames(found))

		// konfirmation starts with k, Frankreich only has it
		found, err = actions.TagSuggestions(f.db, f.owner, "k", 0)
		require.NoError(t, err)
		assert.Equal(t, []string{"konfirmation", "Frankreich"}, tagNames(found))

		// a user who can see no photo gets no tag
		password := "1234"
		nobody, err := models.RegisterUser(f.db, "nobody", &password, false)
		require.NoError(t, err)
		none, err := actions.TagSuggestions(f.db, nobody, "", 0)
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

		media, err = actions.MediaWithTag(f.db, f.other, "Griechenland", nil)
		require.NoError(t, err)
		assert.Empty(t, media)

		result, err := actions.Search(f.db, "griech", f.owner.ID, nil, nil)
		require.NoError(t, err)
		require.Len(t, result.Tags, 1)
		assert.Equal(t, "Griechenland", result.Tags[0].Name)
		assert.Equal(t, 2, result.Tags[0].Count)
	})

	t.Run("the selection tells its tags and whether they may be changed", func(t *testing.T) {
		info, err := actions.MediaSelectionInfo(f.db, f.owner, ids(a, b))
		require.NoError(t, err)
		assert.True(t, info.CanTag)
		assert.Equal(t, []string{"Griechenland", "Urlaub 2018", "konfirmation"}, tagNames(info.Tags))
		assert.Equal(t, 1, info.Tags[2].Count)

		info, err = actions.MediaSelectionInfo(f.db, f.owner, ids(a, foreign))
		require.NoError(t, err)
		assert.False(t, info.CanTag)
	})

	t.Run("removes a tag from several photos", func(t *testing.T) {
		_, err := actions.RemoveMediaTag(f.db, f.owner, ids(a, b), "urlaub 2018")
		require.NoError(t, err)
		assert.Equal(t, []string{"Griechenland", "konfirmation"}, tagsOf(a))
		assert.Equal(t, []string{"Griechenland"}, tagsOf(b))
	})

	t.Run("reading the file replaces only the keywords of the file", func(t *testing.T) {
		require.NoError(t, models.SetFileTags(f.db, b.ID, []string{"Kreta", "Griechenland"}))
		assert.Equal(t, []string{"Griechenland", "Kreta"}, tagsOf(b))

		require.NoError(t, models.SetFileTags(f.db, b.ID, []string{"Rhodos"}))
		// Griechenland was given in Photoview and stays
		assert.Equal(t, []string{"Griechenland", "Rhodos"}, tagsOf(b))
	})

	t.Run("tags go with their photo", func(t *testing.T) {
		require.NoError(t, f.db.Delete(&models.Media{}, b.ID).Error)
		var count int64
		require.NoError(t, f.db.Model(&models.MediaTag{}).Where("media_id = ?", b.ID).Count(&count).Error)
		assert.Zero(t, count)
	})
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
