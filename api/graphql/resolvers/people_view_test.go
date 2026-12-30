package resolvers

import (
	"fmt"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Hiding persons changes only the user's people page: other users still see
// them, and persons the user does not see are left alone.
func TestSetFaceGroupsHidden(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan, mama))

	familyAlbum := &models.Album{Title: "Family", Path: "/Bilder/Family"}
	require.NoError(t, db.Create(familyAlbum).Error)
	require.NoError(t, db.Model(family).Association("Albums").Append(familyAlbum))

	// persons are ones for everybody: whose they seem is whose photos show them
	own := models.FaceScope{UserID: stefan.ID}
	group := models.FaceScope{UserGroupID: family.ID}
	person := func(scope models.FaceScope, label string) int {
		g := &models.FaceGroup{}
		if label != "" {
			g.Label = &label
		}
		require.NoError(t, db.Create(g).Error)
		switch {
		case scope.UserGroupID != 0:
			m := &models.Media{Title: label, Path: fmt.Sprintf("/Bilder/Family/%d.jpg", g.ID), AlbumID: familyAlbum.ID, Type: models.MediaTypePhoto}
			require.NoError(t, db.Create(m).Error)
			require.NoError(t, db.Create(&models.ImageFace{FaceGroupID: g.ID, MediaID: m.ID}).Error)
		case scope.UserID == stefan.ID:
			test_utils.FacesOnOwnPhotos(t, db, stefan, g.ID)
		default:
			test_utils.FacesOnOwnPhotos(t, db, mama, g.ID)
		}
		return g.ID
	}
	stranger := person(group, "")
	alicia := person(group, "Alicia")
	mine := person(own, "")
	mamas := person(models.FaceScope{UserID: mama.ID}, "")

	n, err := setFaceGroupsHidden(db, stefan, []int{stranger, mine, mamas}, true)
	require.NoError(t, err)
	assert.Equal(t, 2, n, "mama's own person is not stefan's to hide")

	n, err = setFaceGroupsHidden(db, stefan, []int{stranger, alicia}, true)
	require.NoError(t, err)
	assert.Equal(t, 1, n, "a hidden person counts once")

	ids := func(user *models.User, filter *models.FaceGroupFilter) []int {
		var result []int
		query := filterFaceGroups(db, db.Model(&models.FaceGroup{}).
			Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
			Order("face_groups.id"), user, filter)
		require.NoError(t, query.Pluck("face_groups.id", &result).Error)
		return result
	}
	yes, no := true, false
	assert.Equal(t, []int{stranger, alicia, mine}, ids(stefan, &models.FaceGroupFilter{Hidden: &yes}))
	assert.Empty(t, ids(stefan, &models.FaceGroupFilter{Hidden: &no}))
	assert.Equal(t, []int{stranger, alicia, mamas}, ids(mama, &models.FaceGroupFilter{Hidden: &no}), "mama still sees them")
	assert.Equal(t, []int{mine}, ids(stefan, &models.FaceGroupFilter{Own: &yes}))
	assert.Equal(t, []int{stranger, alicia}, ids(stefan, &models.FaceGroupFilter{UserGroupID: &family.ID}))
	assert.Equal(t, []int{alicia}, ids(stefan, &models.FaceGroupFilter{Named: &yes}))
	assert.Equal(t, []int{stranger, mine}, ids(stefan, &models.FaceGroupFilter{Named: &no}))

	groups := []*models.FaceGroup{{Model: models.Model{ID: stranger}}, {Model: models.Model{ID: mamas}}}
	require.NoError(t, preloadFaceGroups(db, stefan, groups))
	assert.True(t, groups[0].Preloaded.Hidden)
	assert.False(t, groups[1].Preloaded.Hidden)

	owners, err := faceGroupOwners(db, stefan)
	require.NoError(t, err)
	require.Len(t, owners, 1)
	assert.Equal(t, "Family", owners[0].Name)

	t.Run("hidden persons are not asked about when grouping", func(t *testing.T) {
		other := person(own, "")
		now := time.Now()
		state := face_detection.FaceClusters{ComputedAt: &now, Clusters: []face_detection.FaceCluster{
			{FaceGroupIDs: []int{mine, other}, FaceCounts: []int{3, 3}},
		}}
		page, err := faceClusterPage(db, stefan, state, 0, 20)
		require.NoError(t, err)
		require.Len(t, page.Clusters, 1)
		require.Len(t, page.Clusters[0].FaceGroups, 1)
		assert.Equal(t, other, page.Clusters[0].FaceGroups[0].ID)
	})

	n, err = setFaceGroupsHidden(db, stefan, []int{stranger, mine}, false)
	require.NoError(t, err)
	assert.Equal(t, 2, n)
	assert.Equal(t, []int{alicia}, ids(stefan, &models.FaceGroupFilter{Hidden: &yes}))

	t.Run("an admin hides for everybody", func(t *testing.T) {
		admin, err := models.RegisterUser(db, "admin", &pass, true)
		require.NoError(t, err)
		require.NoError(t, db.Model(family).Association("Members").Append(admin))
		n, err := setFaceGroupsHidden(db, admin, []int{stranger}, true)
		require.NoError(t, err)
		assert.Equal(t, 1, n)
		assert.Contains(t, ids(mama, &models.FaceGroupFilter{Hidden: &yes}), stranger, "hidden for mama too")

		n, err = setFaceGroupsHidden(db, mama, []int{stranger}, false)
		require.NoError(t, err)
		assert.Zero(t, n, "mama can't show what the admin hid")
		n, err = setFaceGroupsHidden(db, admin, []int{stranger}, false)
		require.NoError(t, err)
		assert.Equal(t, 1, n)
		assert.NotContains(t, ids(mama, &models.FaceGroupFilter{Hidden: &yes}), stranger)
	})

	// a deleted person leaves no hiding behind
	require.NoError(t, models.ForgetFaceGroups(db, []int{alicia}))
	var count int64
	require.NoError(t, db.Model(&models.HiddenFaceGroup{}).Count(&count).Error)
	assert.Zero(t, count)
}
