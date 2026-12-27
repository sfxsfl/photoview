package resolvers

import (
	"context"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A person is shown by the face chosen for them, else by the newest one.
func TestFaceGroupCover(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	dagmar, err := models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)

	album := &models.Album{Title: "Stefan", Path: "/Bilder/Stefan"}
	require.NoError(t, db.Create(album).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(album))

	name := "Dagmar"
	person := &models.FaceGroup{Label: &name, OwnerUserID: &stefan.ID}
	require.NoError(t, db.Create(person).Error)
	other := &models.FaceGroup{OwnerUserID: &stefan.ID}
	require.NoError(t, db.Create(other).Error)

	face := func(g *models.FaceGroup, file string, year int) *models.ImageFace {
		m := &models.Media{Title: file, Path: album.Path + "/" + file, AlbumID: album.ID, Type: models.MediaTypePhoto,
			DateShot: time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC)}
		require.NoError(t, db.Create(m).Error)
		f := &models.ImageFace{FaceGroupID: g.ID, MediaID: m.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}
	old := face(person, "old.jpg", 2001)
	newest := face(person, "new.jpg", 2020)
	notHers := face(other, "other.jpg", 2010)

	r := &Resolver{database: db}
	ctx := auth.AddUserToContext(context.Background(), stefan)
	cover := func() int {
		var g models.FaceGroup
		require.NoError(t, db.First(&g, person.ID).Error)
		f, err := (&faceGroupResolver{r}).CoverFace(ctx, &g)
		require.NoError(t, err)
		require.NotNil(t, f)
		return f.ID
	}

	assert.Equal(t, newest.ID, cover(), "the newest face when none is chosen")

	m := &mutationResolver{r}
	_, err = m.SetFaceGroupCover(ctx, person.ID, old.ID)
	require.NoError(t, err)
	assert.Equal(t, old.ID, cover())

	_, err = m.SetFaceGroupCover(ctx, person.ID, notHers.ID)
	assert.ErrorIs(t, err, ErrCoverFaceNotOfPerson)
	_, err = m.SetFaceGroupCover(auth.AddUserToContext(context.Background(), dagmar), person.ID, old.ID)
	assert.ErrorIs(t, err, ErrFaceGroupNotFound, "only who sees the person")

	// the chosen face moved to another person: the newest is shown again
	require.NoError(t, db.Model(old).Update("face_group_id", other.ID).Error)
	assert.Equal(t, newest.ID, cover())
}
