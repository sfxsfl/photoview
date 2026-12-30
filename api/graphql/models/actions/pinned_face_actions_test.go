package actions_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPinnedFaceGroups(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	julian, err := models.RegisterUser(db, "julian", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)

	samuel, oma, merged := "Samuel", "Oma", "Sam"
	groups := []models.FaceGroup{
		{Label: &samuel, OwnerUserID: &julian.ID},
		{Label: &oma, OwnerUserID: &julian.ID},
		{Label: &merged, OwnerUserID: &julian.ID},
	}
	require.NoError(t, db.Create(&groups).Error)
	test_utils.FacesOnOwnPhotos(t, db, julian, groups[0].ID, groups[1].ID, groups[2].ID)

	labels := func(user *models.User) []string {
		pinned, err := actions.MyPinnedFaceGroups(db, user)
		require.NoError(t, err)
		result := []string{}
		for _, g := range pinned {
			result = append(result, *g.Label)
		}
		return result
	}

	t.Run("pins per user in pin order, twice is fine", func(t *testing.T) {
		require.NoError(t, actions.SetFaceGroupPinned(db, julian, groups[1].ID, true))
		require.NoError(t, actions.SetFaceGroupPinned(db, julian, groups[0].ID, true))
		require.NoError(t, actions.SetFaceGroupPinned(db, julian, groups[1].ID, true))

		assert.Equal(t, []string{"Oma", "Samuel"}, labels(julian))
		assert.Equal(t, []string{}, labels(mama))

		pinned, err := actions.IsFaceGroupPinned(db, julian, groups[0].ID)
		require.NoError(t, err)
		assert.True(t, pinned)
		pinned, err = actions.IsFaceGroupPinned(db, mama, groups[0].ID)
		require.NoError(t, err)
		assert.False(t, pinned)
	})

	t.Run("unpins", func(t *testing.T) {
		require.NoError(t, actions.SetFaceGroupPinned(db, julian, groups[1].ID, false))
		assert.Equal(t, []string{"Samuel"}, labels(julian))
	})

	t.Run("a merged person keeps the pin", func(t *testing.T) {
		require.NoError(t, actions.MovePinsToFaceGroup(db, []int{groups[0].ID}, groups[2].ID))
		assert.Equal(t, []string{"Samuel", "Sam"}, labels(julian))
		assert.Equal(t, []string{}, labels(mama))
	})
}
