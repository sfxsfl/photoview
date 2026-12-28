package resolvers

import (
	"context"
	"fmt"
	"testing"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The faces least like the person's confirmed faces come first: a face of
// Mike that face recognition gave Alicia.
func TestFaceGroupReview(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	other, err := models.RegisterUser(db, "other", &pass, false)
	require.NoError(t, err)
	album := &models.Album{Title: "Bilder", Path: "/Bilder"}
	require.NoError(t, db.Create(album).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(album))

	name := "Alicia"
	alicia := &models.FaceGroup{Label: &name}
	alicia.SetScope(models.FaceScope{UserID: stefan.ID})
	require.NoError(t, db.Create(alicia).Error)

	n := 0
	face := func(x, y float32, confirmed bool) *models.ImageFace {
		n++
		m := &models.Media{Title: "p", Path: fmt.Sprintf("/Bilder/%d.jpg", n), AlbumID: album.ID, Type: models.MediaTypePhoto}
		require.NoError(t, db.Create(m).Error)
		d := make(models.FaceDescriptor, 512)
		d[0], d[1] = x, y
		f := &models.ImageFace{FaceGroupID: alicia.ID, MediaID: m.ID, Descriptor: d, FaceModel: "buffalo_l", Confirmed: confirmed}
		require.NoError(t, db.Create(f).Error)
		return f
	}
	for i := 0; i < 3; i++ {
		face(1, 0, true)
	}
	near := face(0.95, 0.05, false)
	mike := face(0, 1, false)
	nearer := face(0.99, 0.01, false)

	r := &Resolver{database: db}
	fr := &faceGroupResolver{r}
	limit := 2
	review, err := fr.Review(auth.AddUserToContext(context.Background(), stefan), alicia, &limit)
	require.NoError(t, err)
	assert.Equal(t, 3, review.Confirmed)
	assert.Equal(t, 3, review.Unconfirmed)
	require.Len(t, review.Faces, 2)
	assert.Equal(t, mike.ID, review.Faces[0].ImageFace.ID, "Mike's face is the most doubtful")
	assert.Equal(t, near.ID, review.Faces[1].ImageFace.ID)
	assert.NotZero(t, review.Faces[0].ImageFace.Media.ID)
	_ = nearer

	none, err := fr.Review(auth.AddUserToContext(context.Background(), other), alicia, nil)
	require.NoError(t, err)
	assert.Empty(t, none.Faces, "another user's person is not reviewed")
}
