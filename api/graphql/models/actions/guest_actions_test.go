package actions_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGuestLogin(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	gast, err := models.RegisterUser(db, "gast", &password, false)
	require.NoError(t, err)

	t.Run("is off by default", func(t *testing.T) {
		user, err := actions.GuestUser(db)
		require.NoError(t, err)
		assert.Nil(t, user)

		_, err = actions.AuthorizeGuest(db)
		assert.EqualError(t, err, "guest login is disabled")
	})

	t.Run("refuses admin accounts and unknown users", func(t *testing.T) {
		_, err := actions.SetGuestUser(db, &admin.ID)
		assert.EqualError(t, err, "an admin account cannot be the guest account")

		unknown := 999999
		_, err = actions.SetGuestUser(db, &unknown)
		assert.EqualError(t, err, "user not found")

		user, err := actions.GuestUser(db)
		require.NoError(t, err)
		assert.Nil(t, user)
	})

	t.Run("signs in as the chosen account", func(t *testing.T) {
		user, err := actions.SetGuestUser(db, &gast.ID)
		require.NoError(t, err)
		assert.Equal(t, gast.ID, user.ID)

		user, err = actions.AuthorizeGuest(db)
		require.NoError(t, err)
		assert.Equal(t, "gast", user.Username)
	})

	t.Run("is off again when the account becomes admin", func(t *testing.T) {
		require.NoError(t, db.Model(gast).Update("admin", true).Error)
		defer db.Model(gast).Update("admin", false)

		_, err := actions.AuthorizeGuest(db)
		assert.EqualError(t, err, "guest login is disabled")
	})

	t.Run("can be turned off", func(t *testing.T) {
		user, err := actions.SetGuestUser(db, nil)
		require.NoError(t, err)
		assert.Nil(t, user)

		_, err = actions.AuthorizeGuest(db)
		assert.EqualError(t, err, "guest login is disabled")
	})
}
