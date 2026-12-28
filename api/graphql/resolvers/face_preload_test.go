package resolvers

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The people page reads count, picture and group of all persons at once: the
// same as reading them person by person.
func TestPreloadFaceGroups(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	album := &models.Album{Title: "Bilder", Path: "/Bilder"}
	require.NoError(t, db.Create(album).Error)
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan))
	require.NoError(t, db.Model(family).Association("Albums").Append(album))

	label := func(l string) *string { return &l }
	person := func(name *string) *models.FaceGroup {
		g := &models.FaceGroup{Label: name}
		g.SetScope(models.FaceScope{UserGroupID: family.ID})
		require.NoError(t, db.Create(g).Error)
		return g
	}
	n := 0
	face := func(g *models.FaceGroup, day int, trashed bool) *models.ImageFace {
		n++
		shot := time.Date(2020, 1, day, 0, 0, 0, 0, time.UTC)
		m := &models.Media{Title: "p", Path: fmt.Sprintf("/Bilder/%d.jpg", n), AlbumID: album.ID, Type: models.MediaTypePhoto, DateShot: shot, Trashed: trashed}
		require.NoError(t, db.Create(m).Error)
		f := &models.ImageFace{FaceGroupID: g.ID, MediaID: m.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}

	dagmar := person(label("Dagmar"))
	face(dagmar, 1, false)
	chosen := face(dagmar, 2, false)
	face(dagmar, 3, false)
	face(dagmar, 4, true) // in the trash
	require.NoError(t, db.Model(dagmar).Update("cover_image_face_id", chosen.ID).Error)
	alicia := person(label("Alicia"))
	trashedCover := face(alicia, 9, true)
	face(alicia, 5, false)
	require.NoError(t, db.Model(alicia).Update("cover_image_face_id", trashedCover.ID).Error)
	unnamed := person(nil)
	face(unnamed, 6, false)

	r := &Resolver{database: db}
	ctx := auth.AddUserToContext(context.Background(), stefan)
	q := &queryResolver{r}
	fr := &faceGroupResolver{r}

	groups, err := q.MyFaceGroups(ctx, nil, nil, nil, nil, nil)
	require.NoError(t, err)
	require.Len(t, groups, 3)
	for _, g := range groups {
		require.NotNil(t, g.Preloaded)
		single := *g
		single.Preloaded = nil

		count, err := fr.ImageFaceCount(ctx, g)
		require.NoError(t, err)
		want, err := fr.ImageFaceCount(ctx, &single)
		require.NoError(t, err)
		assert.Equal(t, want, count, "count of %d", g.ID)

		cover, err := fr.CoverFace(ctx, g)
		require.NoError(t, err)
		wantCover, err := fr.CoverFace(ctx, &single)
		require.NoError(t, err)
		require.NotNil(t, cover)
		assert.Equal(t, wantCover.ID, cover.ID, "cover of %d", g.ID)
		assert.NotZero(t, cover.Media.ID, "the cover comes with its photo")

		name, err := fr.OwnerGroupName(ctx, g)
		require.NoError(t, err)
		require.NotNil(t, name)
		assert.Equal(t, "Family", *name)
	}
	byID := map[int]*models.FaceGroup{}
	for _, g := range groups {
		byID[g.ID] = g
	}
	assert.Equal(t, 3, byID[dagmar.ID].Preloaded.ImageFaceCount)
	assert.Equal(t, chosen.ID, byID[dagmar.ID].Preloaded.CoverFace.ID)

	named, err := q.MyFaceGroups(ctx, nil, func(b bool) *bool { return &b }(true), nil, nil, nil)
	require.NoError(t, err)
	assert.Len(t, named, 2, "only persons with a name")

	search := "DAG"
	found, err := q.MyFaceGroups(ctx, nil, nil, &search, nil, nil)
	require.NoError(t, err)
	require.Len(t, found, 1, "the name contains the search, case ignored")
	assert.Equal(t, dagmar.ID, found[0].ID)
	percent := "%"
	none, err := q.MyFaceGroups(ctx, nil, nil, &percent, nil, nil)
	require.NoError(t, err)
	assert.Empty(t, none, "% is searched for, not a wildcard")

	byName := models.FaceGroupOrderName
	ordered, err := q.MyFaceGroups(ctx, nil, nil, nil, nil, &byName)
	require.NoError(t, err)
	require.Len(t, ordered, 3)
	assert.Equal(t, []int{alicia.ID, dagmar.ID, unnamed.ID}, []int{ordered[0].ID, ordered[1].ID, ordered[2].ID}, "named by name, then the others")

	no := false
	unnamedOnly, err := q.MyFaceGroups(ctx, nil, nil, nil, &models.FaceGroupFilter{Named: &no}, nil)
	require.NoError(t, err)
	require.Len(t, unnamedOnly, 1)
	assert.Equal(t, unnamed.ID, unnamedOnly[0].ID)
}
