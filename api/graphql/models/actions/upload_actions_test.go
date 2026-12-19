package actions_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUploadFolders(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	password := "1234"
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)
	julian, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	gast, err := models.RegisterUser(db, "gast", &password, false)
	require.NoError(t, err)

	family := models.Album{Title: "Bilder - Family", Path: "/photos/family"}
	require.NoError(t, db.Model(admin).Association("Albums").Append(&family))
	julianRoot := models.Album{Title: "Bilder - Julian", Path: "/photos/julian"}
	require.NoError(t, db.Save(&julianRoot).Error)
	holiday := models.Album{Title: "holiday", Path: "/photos/julian/Urlaub 2024", ParentAlbumID: &julianRoot.ID}
	require.NoError(t, db.Save(&holiday).Error)
	require.NoError(t, db.Model(julian).Association("Albums").Append(&julianRoot, &holiday))

	labels := func(user *models.User) []string {
		folders, err := actions.UploadFolders(db, user)
		require.NoError(t, err)
		result := []string{}
		for _, f := range folders {
			result = append(result, f.Label)
		}
		return result
	}

	assert.Equal(t, []string{"Bilder - Julian", "Bilder - Julian/Urlaub 2024"}, labels(julian),
		"own folders, labelled by their path on disk below the top-level folder")
	assert.Equal(t, []string{"Bilder - Family", "Bilder - Julian", "Bilder - Julian/Urlaub 2024"}, labels(admin),
		"admins may upload anywhere")
	assert.Empty(t, labels(gast), "no own folder, nothing to upload into")
}
