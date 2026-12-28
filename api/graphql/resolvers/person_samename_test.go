package resolvers

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// People of the same name are put together only within one owner: Samuel
// of the family and the user's own Samuel stay apart.
func TestSameNameFaceGroups(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan, mama))

	person := func(scope models.FaceScope, label string) int {
		g := &models.FaceGroup{}
		if label != "" {
			g.Label = &label
		}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g.ID
	}
	own := models.FaceScope{UserID: stefan.ID}
	group := models.FaceScope{UserGroupID: family.ID}
	samuel := person(group, "Samuel")
	samuel2 := person(group, "samuel ")
	unnamed := person(group, "")
	mySamuel := person(own, "Samuel")
	mamasSamuel := person(models.FaceScope{UserID: mama.ID}, "Samuel")
	mySamuel2 := person(own, "Samuel")
	person(own, "Paula")

	found, err := sameNameFaceGroup(db, stefan, unnamed, " SAMUEL")
	require.NoError(t, err)
	require.NotNil(t, found)
	assert.Equal(t, samuel, found.ID, "of the family, not stefan's own")

	found, err = sameNameFaceGroup(db, stefan, samuel, "Samuel")
	require.NoError(t, err)
	require.NotNil(t, found)
	assert.Equal(t, samuel2, found.ID, "not the person itself")

	found, err = sameNameFaceGroup(db, stefan, mySamuel, "Paul")
	require.NoError(t, err)
	assert.Nil(t, found)

	_, err = sameNameFaceGroup(db, stefan, mamasSamuel, "Samuel")
	assert.Error(t, err, "mama's own person is not stefan's")

	merges, err := sameNameMerges(db, stefan)
	require.NoError(t, err)
	assert.ElementsMatch(t, [][]int{{samuel, samuel2}, {mySamuel, mySamuel2}}, merges)

	merges, err = sameNameMerges(db, mama)
	require.NoError(t, err)
	assert.Equal(t, [][]int{{samuel, samuel2}}, merges, "mama's only Samuel stays")
}
