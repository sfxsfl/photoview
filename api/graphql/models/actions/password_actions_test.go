package actions_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChangeMyPassword(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	start := "set-by-admin"
	julian, err := models.RegisterUser(db, "julian", &start, false)
	require.NoError(t, err)
	gast, err := models.RegisterUser(db, "gast", &start, false)
	require.NoError(t, err)

	t.Run("needs the current password", func(t *testing.T) {
		err := actions.ChangeMyPassword(db, julian, "wrong", "my-new-secret")
		assert.EqualError(t, err, "the current password is wrong")

		_, err = models.AuthorizeUser(db, "julian", start)
		assert.NoError(t, err, "the password is unchanged")
	})

	t.Run("refuses short passwords", func(t *testing.T) {
		err := actions.ChangeMyPassword(db, julian, start, "abc")
		assert.EqualError(t, err, "the new password must have at least 6 characters")
	})

	t.Run("sets the new password", func(t *testing.T) {
		require.NoError(t, actions.ChangeMyPassword(db, julian, start, "my-new-secret"))

		_, err := models.AuthorizeUser(db, "julian", "my-new-secret")
		assert.NoError(t, err)
		_, err = models.AuthorizeUser(db, "julian", start)
		assert.Error(t, err, "the old password no longer works")
	})

	t.Run("the guest account cannot change its own password", func(t *testing.T) {
		_, err := actions.SetGuestUser(db, &gast.ID)
		require.NoError(t, err)

		isGuest, err := actions.IsGuestAccount(db, gast)
		require.NoError(t, err)
		assert.True(t, isGuest)
		isGuest, err = actions.IsGuestAccount(db, julian)
		require.NoError(t, err)
		assert.False(t, isGuest)

		err = actions.ChangeMyPassword(db, gast, start, "taken-over")
		assert.EqualError(t, err, "the guest account's password can only be changed by an admin")
	})
}
