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

// Persons of private photos stay private; the persons of a group's photos
// are seen, and may be changed, by all members.
func TestFaceGroupsPerOwner(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	admin, err := models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	stefan, err := models.RegisterUser(db, "stefan", &pass, true)
	require.NoError(t, err)
	dagmar, err := models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)

	album := func(path string, owner *models.User) *models.Album {
		a := &models.Album{Title: path, Path: path}
		require.NoError(t, db.Create(a).Error)
		require.NoError(t, db.Model(owner).Association("Albums").Append(a))
		return a
	}
	familyAlbum := album("/Bilder/Family", admin)
	whatsapp := album("/Bilder/Stefan/WhatsApp", stefan)
	dagmarAlbum := album("/Bilder/Dagmar", dagmar)

	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan, dagmar))
	require.NoError(t, db.Model(family).Association("Albums").Append(familyAlbum))

	label := func(l string) *string { return &l }
	person := func(name string, scope models.FaceScope) *models.FaceGroup {
		g := &models.FaceGroup{Label: label(name)}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g
	}
	face := func(g *models.FaceGroup, a *models.Album, name string) *models.ImageFace {
		m := &models.Media{Title: name, Path: a.Path + "/" + name, AlbumID: a.ID, Type: models.MediaTypePhoto}
		require.NoError(t, db.Create(m).Error)
		f := &models.ImageFace{FaceGroupID: g.ID, MediaID: m.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}

	familyAlicia := person("Alicia", models.FaceScope{UserGroupID: family.ID})
	stefansAlicia := person("Alicia", models.FaceScope{UserID: stefan.ID})
	dagmarsTante := person("Tante", models.FaceScope{UserID: dagmar.ID})
	face(familyAlicia, familyAlbum, "a1.jpg")
	privateFace := face(stefansAlicia, whatsapp, "a2.jpg")
	face(dagmarsTante, dagmarAlbum, "t1.jpg")

	r := &Resolver{database: db}
	ctxOf := func(u *models.User) context.Context { return auth.AddUserToContext(context.Background(), u) }
	names := func(u *models.User) []int {
		groups, err := (&queryResolver{r}).MyFaceGroups(ctxOf(u), nil, nil, nil, nil, nil)
		require.NoError(t, err)
		ids := []int{}
		for _, g := range groups {
			ids = append(ids, g.ID)
		}
		return ids
	}

	t.Run("each user sees their own persons and their groups'", func(t *testing.T) {
		assert.ElementsMatch(t, []int{familyAlicia.ID, stefansAlicia.ID}, names(stefan))
		assert.ElementsMatch(t, []int{familyAlicia.ID, dagmarsTante.ID}, names(dagmar))
		assert.ElementsMatch(t, []int{}, names(admin),
			"admin owns the family folder, but is no member: the group's persons are the members'")
	})

	t.Run("nobody opens another user's person", func(t *testing.T) {
		g, err := (&queryResolver{r}).FaceGroup(ctxOf(dagmar), stefansAlicia.ID)
		require.NoError(t, err)
		assert.Zero(t, g.ID)
	})

	t.Run("members rename the group's persons, not other users'", func(t *testing.T) {
		m := &mutationResolver{r}
		_, err := m.SetFaceGroupLabel(ctxOf(dagmar), familyAlicia.ID, label("Alicia F."))
		require.NoError(t, err)
		_, err = m.SetFaceGroupLabel(ctxOf(dagmar), stefansAlicia.ID, label("hacked"))
		assert.ErrorIs(t, err, ErrFaceGroupNotFound)
	})

	t.Run("faces don't move between owners", func(t *testing.T) {
		m := &mutationResolver{r}
		_, err := m.MoveImageFaces(ctxOf(stefan), []int{privateFace.ID}, familyAlicia.ID)
		assert.ErrorIs(t, err, ErrFaceGroupOtherOwner)
		_, err = m.CombineFaceGroups(ctxOf(stefan), familyAlicia.ID, []int{stefansAlicia.ID})
		assert.ErrorIs(t, err, ErrFaceGroupOtherOwner)
	})

	t.Run("the owner group's name is shown", func(t *testing.T) {
		fr := &faceGroupResolver{r}
		name, err := fr.OwnerGroupName(context.Background(), familyAlicia)
		require.NoError(t, err)
		require.NotNil(t, name)
		assert.Equal(t, "Family", *name)
		name, err = fr.OwnerGroupName(context.Background(), stefansAlicia)
		require.NoError(t, err)
		assert.Nil(t, name)
	})
}

// An admin who owns a group's folder but is no member sees the faces on its
// photos, but is not offered to change them, and is told why when trying.
func TestFacesOfGroupForNonMember(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	admin, err := models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)

	familyAlbum := &models.Album{Title: "Family", Path: "/Bilder/Family"}
	require.NoError(t, db.Create(familyAlbum).Error)
	require.NoError(t, db.Model(admin).Association("Albums").Append(familyAlbum))
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan))
	require.NoError(t, db.Model(family).Association("Albums").Append(familyAlbum))

	name := "Alicia"
	alicia := &models.FaceGroup{Label: &name}
	alicia.SetScope(models.FaceScope{UserGroupID: family.ID})
	require.NoError(t, db.Create(alicia).Error)
	media := &models.Media{Title: "a.jpg", Path: "/Bilder/Family/a.jpg", AlbumID: familyAlbum.ID, Type: models.MediaTypePhoto}
	require.NoError(t, db.Create(media).Error)
	face := &models.ImageFace{FaceGroupID: alicia.ID, MediaID: media.ID}
	require.NoError(t, db.Create(face).Error)

	r := &Resolver{database: db}
	ctxOf := func(u *models.User) context.Context { return auth.AddUserToContext(context.Background(), u) }
	mr := &mediaResolver{r}

	canEdit, err := mr.CanEditFaces(ctxOf(admin), media)
	require.NoError(t, err)
	assert.False(t, canEdit, "the admin is no member of the group")
	canEdit, err = mr.CanEditFaces(ctxOf(stefan), media)
	require.NoError(t, err)
	assert.True(t, canEdit, "a member may")

	m := &mutationResolver{r}
	label := "Paula"
	_, err = m.AssignImageFaces(ctxOf(admin), []int{face.ID}, nil, &label)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	_, err = m.AddPersonToMedia(ctxOf(admin), media.ID, nil, &label)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	_, err = m.AnalyzeMediaFaces(ctxOf(admin), media.ID)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	analysis, err := mr.FaceAnalysis(ctxOf(admin), media)
	require.NoError(t, err)
	assert.Nil(t, analysis, "no analysis state for who may not change the persons")
	_, err = m.AssignImageFaces(ctxOf(admin), []int{999999}, nil, &label)
	assert.ErrorIs(t, err, ErrFacesGone)

	result, err := m.AssignImageFaces(ctxOf(stefan), []int{face.ID}, nil, &label)
	require.NoError(t, err)
	assert.Equal(t, 1, result.Moved)
}

// Faces a user gave their person are confirmed.
func TestConfirmImageFaces(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	album := &models.Album{Title: "Bilder", Path: "/Bilder"}
	require.NoError(t, db.Create(album).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(album))

	name := "Dagmar"
	dagmar := &models.FaceGroup{Label: &name}
	dagmar.SetScope(models.FaceScope{UserID: stefan.ID})
	require.NoError(t, db.Create(dagmar).Error)
	faces := []*models.ImageFace{}
	for i := 0; i < 2; i++ {
		media := &models.Media{Title: "a.jpg", Path: fmt.Sprintf("/Bilder/%d.jpg", i), AlbumID: album.ID, Type: models.MediaTypePhoto}
		require.NoError(t, db.Create(media).Error)
		face := &models.ImageFace{FaceGroupID: dagmar.ID, MediaID: media.ID}
		require.NoError(t, db.Create(face).Error)
		faces = append(faces, face)
	}

	r := &Resolver{database: db}
	ctx := auth.AddUserToContext(context.Background(), stefan)
	m := &mutationResolver{r}

	n, err := m.ConfirmImageFaces(ctx, []int{faces[0].ID})
	require.NoError(t, err)
	assert.Equal(t, 1, n)

	// "someone else" names the face: it is confirmed too
	wilfriede := "Wilfriede"
	_, err = m.AssignImageFaces(ctx, []int{faces[1].ID}, nil, &wilfriede)
	require.NoError(t, err)

	for _, face := range faces {
		var got models.ImageFace
		require.NoError(t, db.First(&got, face.ID).Error)
		assert.True(t, got.Confirmed, "face %d", face.ID)
	}
}
