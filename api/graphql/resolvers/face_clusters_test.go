package resolvers

import (
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A user sees the groups of their unnamed persons only, without persons named
// since the grouping.
func TestFaceClusterPage(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	other, err := models.RegisterUser(db, "other", &pass, false)
	require.NoError(t, err)

	person := func(owner *models.User, label string) int {
		g := &models.FaceGroup{}
		if label != "" {
			g.Label = &label
		}
		require.NoError(t, db.Create(g).Error)
		test_utils.FacesOnOwnPhotos(t, db, owner, g.ID)
		return g.ID
	}
	a, b := person(stefan, ""), person(stefan, "")
	namedSince := person(stefan, "Mike")
	alicia := person(stefan, "Alicia")
	others := person(other, "")
	lone := person(stefan, "")

	now := time.Now()
	state := face_detection.FaceClusters{
		ComputedAt: &now,
		Clusters: []face_detection.FaceCluster{
			{FaceGroupIDs: []int{a, namedSince, b}, FaceCounts: []int{5, 4, 1}, SuggestionID: alicia},
			{FaceGroupIDs: []int{others}, FaceCounts: []int{7}},
			// one face left: nothing to group
			{FaceGroupIDs: []int{namedSince, lone}, FaceCounts: []int{3, 1}},
		},
	}

	page, err := faceClusterPage(db, stefan, state, 0, 20)
	require.NoError(t, err)
	assert.Equal(t, 1, page.Total)
	require.Len(t, page.Clusters, 1)
	c := page.Clusters[0]
	require.Len(t, c.FaceGroups, 2)
	assert.Equal(t, a, c.FaceGroups[0].ID)
	assert.Equal(t, b, c.FaceGroups[1].ID)
	assert.Equal(t, 6, c.FaceCount)
	require.NotNil(t, c.Suggestion)
	assert.Equal(t, alicia, c.Suggestion.ID)
	assert.NotNil(t, c.FaceGroups[0].Preloaded, "the persons are read at once")

	t.Run("a large group is shown in parts", func(t *testing.T) {
		var ids, counts []int
		for i := 0; i < maxClusterPersons+2; i++ {
			ids = append(ids, person(stefan, ""))
			counts = append(counts, 1)
		}
		large := face_detection.FaceClusters{ComputedAt: &now, Clusters: []face_detection.FaceCluster{{FaceGroupIDs: ids, FaceCounts: counts, SuggestionID: alicia}}}
		page, err := faceClusterPage(db, stefan, large, 0, 20)
		require.NoError(t, err)
		require.Equal(t, 2, page.Total)
		assert.Len(t, page.Clusters[0].FaceGroups, maxClusterPersons)
		assert.Len(t, page.Clusters[1].FaceGroups, 2)
		assert.Equal(t, 2, page.Clusters[1].FaceCount)
		require.NotNil(t, page.Clusters[1].Suggestion)
	})

	page, err = faceClusterPage(db, other, state, 0, 20)
	require.NoError(t, err)
	require.Len(t, page.Clusters, 1)
	assert.Len(t, page.Clusters[0].FaceGroups, 1)
	assert.Nil(t, page.Clusters[0].Suggestion)

	page, err = faceClusterPage(db, stefan, state, 1, 20)
	require.NoError(t, err)
	assert.Equal(t, 1, page.Total)
	assert.Empty(t, page.Clusters)

}
