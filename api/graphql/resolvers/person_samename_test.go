package resolvers

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// People of the same name are offered to be put together, and are, as far as
// the user sees and may change them.
func TestSameNameFaceGroups(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)

	person := func(label string, owner *models.User) int {
		g := &models.FaceGroup{}
		if label != "" {
			g.Label = &label
		}
		require.NoError(t, db.Create(g).Error)
		test_utils.FacesOnOwnPhotos(t, db, owner, g.ID)
		return g.ID
	}
	samuel := person("Samuel", stefan)
	test_utils.FacesOnOwnPhotos(t, db, stefan, samuel)
	samuel2 := person("samuel ", stefan)
	unnamed := person("", stefan)
	mamasSamuel := person("Samuel", mama)
	person("Paula", stefan)

	found, err := sameNameFaceGroup(db, stefan, unnamed, " SAMUEL")
	require.NoError(t, err)
	require.NotNil(t, found)
	assert.Equal(t, samuel, found.ID, "the one with the most faces")

	found, err = sameNameFaceGroup(db, stefan, samuel, "Samuel")
	require.NoError(t, err)
	require.NotNil(t, found)
	assert.Equal(t, samuel2, found.ID, "not the person itself")

	found, err = sameNameFaceGroup(db, stefan, unnamed, "Paul")
	require.NoError(t, err)
	assert.Nil(t, found)

	_, err = sameNameFaceGroup(db, stefan, mamasSamuel, "Samuel")
	assert.Error(t, err, "mama's person is only on her own photos")

	merges, err := sameNameMerges(db, stefan)
	require.NoError(t, err)
	assert.Equal(t, [][]int{{samuel, samuel2}}, merges, "not mama's Samuel, stefan may not change her")

	merges, err = sameNameMerges(db, mama)
	require.NoError(t, err)
	assert.Empty(t, merges)
}
