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

// A person is one for everybody: each user sees them with the photos they
// may see, and only an admin and who owns photos of them change them.
func TestFaceGroupsForEverybody(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "secret"
	admin, err := models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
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
	require.NoError(t, db.Model(family).Association("Members").Append(admin, stefan, dagmar))
	require.NoError(t, db.Model(family).Association("Albums").Append(familyAlbum))

	label := func(l string) *string { return &l }
	person := func(name string) *models.FaceGroup {
		g := &models.FaceGroup{Label: label(name)}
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

	alicia := person("Alicia")
	friend := person("Freund")
	tante := person("Tante")
	face(alicia, familyAlbum, "a1.jpg")
	face(alicia, whatsapp, "a2.jpg")
	friendFace := face(friend, whatsapp, "f1.jpg")
	face(tante, dagmarAlbum, "t1.jpg")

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

	t.Run("each user sees the persons on the photos they may see", func(t *testing.T) {
		assert.ElementsMatch(t, []int{alicia.ID, friend.ID}, names(stefan))
		assert.ElementsMatch(t, []int{alicia.ID, tante.ID}, names(dagmar))
		assert.ElementsMatch(t, []int{alicia.ID}, names(admin))
	})

	t.Run("one Alicia, with the photos each user may see", func(t *testing.T) {
		fr := &faceGroupResolver{r}
		count := func(u *models.User) int {
			n, err := fr.ImageFaceCount(ctxOf(u), alicia)
			require.NoError(t, err)
			return n
		}
		assert.Equal(t, 2, count(stefan))
		assert.Equal(t, 1, count(dagmar), "not stefan's private photo")
	})

	t.Run("nobody opens a person only on another user's private photos", func(t *testing.T) {
		g, err := (&queryResolver{r}).FaceGroup(ctxOf(dagmar), friend.ID)
		require.NoError(t, err)
		assert.Zero(t, g.ID)
	})

	t.Run("the pages know who may rename a person", func(t *testing.T) {
		fr := &faceGroupResolver{r}
		for user, want := range map[*models.User]bool{dagmar: false, stefan: true, admin: true} {
			got, err := fr.CanEdit(ctxOf(user), &models.FaceGroup{Model: models.Model{ID: alicia.ID}})
			require.NoError(t, err)
			assert.Equal(t, want, got, user.Username)
		}
		groups := []*models.FaceGroup{{Model: models.Model{ID: alicia.ID}}, {Model: models.Model{ID: tante.ID}}}
		require.NoError(t, preloadFaceGroups(db, dagmar, groups))
		assert.False(t, groups[0].Preloaded.CanEdit)
		assert.True(t, groups[1].Preloaded.CanEdit, "dagmar owns her Tante's photo")
	})

	t.Run("the admin and who owns photos of a person rename them", func(t *testing.T) {
		m := &mutationResolver{r}
		_, err := m.SetFaceGroupLabel(ctxOf(dagmar), alicia.ID, label("hacked"))
		assert.ErrorIs(t, err, ErrFaceGroupNotEditable, "dagmar only looks at the family photos")
		_, err = m.SetFaceGroupLabel(ctxOf(stefan), alicia.ID, label("Alicia F."))
		require.NoError(t, err, "stefan owns a photo of Alicia")
		_, err = m.SetFaceGroupLabel(ctxOf(admin), alicia.ID, label("Alicia"))
		require.NoError(t, err)
	})

	t.Run("faces move between any persons", func(t *testing.T) {
		m := &mutationResolver{r}
		_, err := m.MoveImageFaces(ctxOf(stefan), []int{friendFace.ID}, alicia.ID)
		require.NoError(t, err)
		var got models.ImageFace
		require.NoError(t, db.First(&got, friendFace.ID).Error)
		assert.Equal(t, alicia.ID, got.FaceGroupID)
	})

	t.Run("no owner group is shown any more", func(t *testing.T) {
		fr := &faceGroupResolver{r}
		name, err := fr.OwnerGroupName(context.Background(), alicia)
		require.NoError(t, err)
		assert.Nil(t, name)
	})
}

// Members of a group who do not own its folder look at the persons on its
// photos, are not offered to change them, and are told why when trying; the
// admin who owns the folder may change them.
func TestFacesOnlyChangedByAdminAndOwner(t *testing.T) {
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
	require.NoError(t, db.Create(alicia).Error)
	media := &models.Media{Title: "a.jpg", Path: "/Bilder/Family/a.jpg", AlbumID: familyAlbum.ID, Type: models.MediaTypePhoto}
	require.NoError(t, db.Create(media).Error)
	face := &models.ImageFace{FaceGroupID: alicia.ID, MediaID: media.ID}
	require.NoError(t, db.Create(face).Error)

	r := &Resolver{database: db}
	ctxOf := func(u *models.User) context.Context { return auth.AddUserToContext(context.Background(), u) }
	mr := &mediaResolver{r}

	canEdit, err := mr.CanEditFaces(ctxOf(stefan), media)
	require.NoError(t, err)
	assert.False(t, canEdit, "a member who does not own the folder")
	canEdit, err = mr.CanEditFaces(ctxOf(admin), media)
	require.NoError(t, err)
	assert.True(t, canEdit, "the admin who owns it, also without being a member")

	m := &mutationResolver{r}
	label := "Paula"
	_, err = m.AssignImageFaces(ctxOf(stefan), []int{face.ID}, nil, &label)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	_, err = m.AddPersonToMedia(ctxOf(stefan), media.ID, nil, &label)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	_, err = m.AnalyzeMediaFaces(ctxOf(stefan), media.ID)
	assert.ErrorIs(t, err, ErrFacesOfOtherGroup)
	analysis, err := mr.FaceAnalysis(ctxOf(stefan), media)
	require.NoError(t, err)
	assert.Nil(t, analysis, "no analysis state for who may not change the persons")
	_, err = m.AssignImageFaces(ctxOf(stefan), []int{999999}, nil, &label)
	assert.ErrorIs(t, err, ErrFacesGone)

	result, err := m.AssignImageFaces(ctxOf(admin), []int{face.ID}, nil, &label)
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
