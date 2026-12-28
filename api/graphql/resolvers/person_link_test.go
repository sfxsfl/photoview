package resolvers

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Stefan of the user's own photos, linked to Stefan of the family's photos,
// is one person for the user, with the photos of both; for mama nothing
// changes.
func TestLinkedFaceGroups(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)
	familyAlbum := &models.Album{Title: "Family", Path: "/Family"}
	require.NoError(t, db.Create(familyAlbum).Error)
	own := &models.Album{Title: "Stefan", Path: "/Stefan"}
	require.NoError(t, db.Create(own).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(own))
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan, mama))
	require.NoError(t, db.Model(family).Association("Albums").Append(familyAlbum))

	person := func(scope models.FaceScope) *models.FaceGroup {
		label := "Stefan"
		g := &models.FaceGroup{Label: &label}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g
	}
	n := 0
	faces := func(g *models.FaceGroup, album *models.Album, count int) {
		for i := 0; i < count; i++ {
			n++
			m := &models.Media{Title: "p", Path: fmt.Sprintf("%s/%d.jpg", album.Path, n), AlbumID: album.ID, Type: models.MediaTypePhoto, DateShot: time.Date(2020, 1, n, 0, 0, 0, 0, time.UTC)}
			require.NoError(t, db.Create(m).Error)
			require.NoError(t, db.Create(&models.ImageFace{FaceGroupID: g.ID, MediaID: m.ID}).Error)
		}
	}
	familyStefan := person(models.FaceScope{UserGroupID: family.ID})
	faces(familyStefan, familyAlbum, 2)
	ownStefan := person(models.FaceScope{UserID: stefan.ID})
	faces(ownStefan, own, 3)

	r := &Resolver{database: db}
	q := &queryResolver{r}
	fr := &faceGroupResolver{r}
	ctx := auth.AddUserToContext(context.Background(), stefan)

	listed := func(ctx context.Context) map[int]int {
		groups, err := q.MyFaceGroups(ctx, nil, nil, nil, nil, nil)
		require.NoError(t, err)
		counts := map[int]int{}
		for _, g := range groups {
			counts[g.ID] = g.Preloaded.ImageFaceCount
		}
		return counts
	}
	assert.Equal(t, map[int]int{familyStefan.ID: 2, ownStefan.ID: 3}, listed(ctx))

	require.NoError(t, actions.LinkFaceGroups(db, stefan, familyStefan.ID, []int{ownStefan.ID}))
	assert.Equal(t, map[int]int{familyStefan.ID: 5}, listed(ctx), "one Stefan with the photos of both")

	single := &models.FaceGroup{Model: familyStefan.Model, Label: familyStefan.Label}
	count, err := fr.ImageFaceCount(ctx, single)
	require.NoError(t, err)
	assert.Equal(t, 5, count)
	imageFaces, err := fr.ImageFaces(ctx, single, nil, nil, nil, nil)
	require.NoError(t, err)
	assert.Len(t, imageFaces, 5)
	linked, err := fr.LinkedFaceGroups(ctx, single)
	require.NoError(t, err)
	require.Len(t, linked, 1)
	assert.Equal(t, ownStefan.ID, linked[0].ID)
	to, err := fr.LinkedTo(ctx, ownStefan)
	require.NoError(t, err)
	require.NotNil(t, to)
	assert.Equal(t, familyStefan.ID, to.ID)

	mamaCtx := auth.AddUserToContext(context.Background(), mama)
	assert.Equal(t, map[int]int{familyStefan.ID: 2}, listed(mamaCtx), "mama sees only the family's Stefan, as before")

	m := &mutationResolver{r}
	_, err = m.UnlinkFaceGroup(ctx, ownStefan.ID)
	require.NoError(t, err)
	assert.Equal(t, map[int]int{familyStefan.ID: 2, ownStefan.ID: 3}, listed(ctx))
}
