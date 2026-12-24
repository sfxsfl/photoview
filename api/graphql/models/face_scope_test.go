package models_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// The family setup: admin owns all pictures, each user their own folder, the
// group Family the family folder.
type familySetup struct {
	admin, stefan, dagmar                                 *models.User
	family                                                *models.UserGroup
	root, familyAlbum, stefanAlbum, whatsapp, dagmarAlbum models.Album
}

func newFamilySetup(t *testing.T, db *gorm.DB) familySetup {
	t.Helper()
	pass := "secret"
	var s familySetup
	var err error
	s.admin, err = models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	s.stefan, err = models.RegisterUser(db, "stefan", &pass, true)
	require.NoError(t, err)
	s.dagmar, err = models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)

	album := func(a *models.Album, path string, parent *models.Album) {
		a.Title, a.Path = path, path
		if parent != nil {
			a.ParentAlbumID = &parent.ID
		}
		require.NoError(t, db.Create(a).Error)
	}
	album(&s.root, "/Bilder", nil)
	album(&s.familyAlbum, "/Bilder/Family", &s.root)
	album(&s.stefanAlbum, "/Bilder/Stefan", &s.root)
	album(&s.whatsapp, "/Bilder/Stefan/WhatsApp", &s.stefanAlbum)
	album(&s.dagmarAlbum, "/Bilder/Dagmar", &s.root)

	own := func(u *models.User, albums ...*models.Album) {
		for _, a := range albums {
			require.NoError(t, db.Model(u).Association("Albums").Append(a))
		}
	}
	own(s.admin, &s.root, &s.familyAlbum, &s.stefanAlbum, &s.whatsapp, &s.dagmarAlbum)
	own(s.stefan, &s.stefanAlbum, &s.whatsapp)
	own(s.dagmar, &s.dagmarAlbum)

	s.family = &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(s.family).Error)
	require.NoError(t, db.Model(s.family).Association("Members").Append(s.stefan, s.dagmar))
	require.NoError(t, db.Model(s.family).Association("Albums").Append(&s.familyAlbum))

	return s
}

func (s familySetup) photo(t *testing.T, db *gorm.DB, album *models.Album, name string) *models.Media {
	media := &models.Media{Title: name, Path: album.Path + "/" + name, AlbumID: album.ID, Type: models.MediaTypePhoto}
	require.NoError(t, db.Create(media).Error)
	return media
}

func TestLoadFaceScopes(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	s := newFamilySetup(t, db)

	scopes, err := models.LoadFaceScopes(db)
	require.NoError(t, err)

	assert.Equal(t, models.FaceScope{UserID: s.admin.ID}, scopes.ForAlbum(s.root.ID))
	assert.Equal(t, models.FaceScope{UserGroupID: s.family.ID}, scopes.ForAlbum(s.familyAlbum.ID),
		"a group's folder belongs to the group")
	assert.Equal(t, models.FaceScope{UserID: s.stefan.ID}, scopes.ForAlbum(s.stefanAlbum.ID),
		"of admin and stefan, stefan's own folder is closer")
	assert.Equal(t, models.FaceScope{UserID: s.stefan.ID}, scopes.ForAlbum(s.whatsapp.ID))
	assert.Equal(t, models.FaceScope{UserID: s.dagmar.ID}, scopes.ForAlbum(s.dagmarAlbum.ID))
}

func TestSyncFaceGroupOwners(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	s := newFamilySetup(t, db)

	face := func(group *models.FaceGroup, media *models.Media) *models.ImageFace {
		f := &models.ImageFace{FaceGroupID: group.ID, MediaID: media.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}
	label := func(l string) *string { return &l }

	// persons from before owners existed, with faces of several owners
	alicia := &models.FaceGroup{Label: label("Alicia")}
	tante := &models.FaceGroup{Label: label("Tante")}
	unnamed := &models.FaceGroup{}
	require.NoError(t, db.Create(alicia).Error)
	require.NoError(t, db.Create(tante).Error)
	require.NoError(t, db.Create(unnamed).Error)

	face(alicia, s.photo(t, db, &s.familyAlbum, "a1.jpg"))
	face(alicia, s.photo(t, db, &s.familyAlbum, "a2.jpg"))
	aliciaWhatsApp := face(alicia, s.photo(t, db, &s.whatsapp, "a3.jpg"))
	face(tante, s.photo(t, db, &s.dagmarAlbum, "t1.jpg"))
	face(tante, s.photo(t, db, &s.dagmarAlbum, "t2.jpg"))
	tanteWhatsApp := face(tante, s.photo(t, db, &s.whatsapp, "t3.jpg"))
	face(unnamed, s.photo(t, db, &s.root, "u1.jpg"))

	// dagmar pinned alicia, stefan pinned tante
	require.NoError(t, db.Create(&models.PinnedFaceGroup{UserID: s.dagmar.ID, FaceGroupID: alicia.ID}).Error)
	require.NoError(t, db.Create(&models.PinnedFaceGroup{UserID: s.stefan.ID, FaceGroupID: tante.ID}).Error)
	// stefan said his whatsapp alicia isn't tante
	require.NoError(t, models.RejectFaces(db, []int{aliciaWhatsApp.ID}, tante.ID))

	moved, err := models.SyncFaceGroupOwners(db)
	require.NoError(t, err)
	assert.Equal(t, 2, moved, "the two whatsapp faces move")

	reload := func(g *models.FaceGroup) {
		require.NoError(t, db.First(g, g.ID).Error)
	}
	reload(alicia)
	reload(tante)
	reload(unnamed)
	assert.Equal(t, models.FaceScope{UserGroupID: s.family.ID}, alicia.Scope(), "most of alicia is on family photos")
	assert.Equal(t, models.FaceScope{UserID: s.dagmar.ID}, tante.Scope())
	assert.Equal(t, models.FaceScope{UserID: s.admin.ID}, unnamed.Scope())

	personOf := func(f *models.ImageFace) models.FaceGroup {
		var current models.ImageFace
		require.NoError(t, db.First(&current, f.ID).Error)
		var g models.FaceGroup
		require.NoError(t, db.First(&g, current.FaceGroupID).Error)
		return g
	}
	stefansAlicia := personOf(aliciaWhatsApp)
	assert.Equal(t, "Alicia", *stefansAlicia.Label, "the name goes with the faces")
	assert.Equal(t, models.FaceScope{UserID: s.stefan.ID}, stefansAlicia.Scope())
	stefansTante := personOf(tanteWhatsApp)
	assert.Equal(t, "Tante", *stefansTante.Label)
	assert.Equal(t, models.FaceScope{UserID: s.stefan.ID}, stefansTante.Scope())

	var pins []models.PinnedFaceGroup
	require.NoError(t, db.Order("user_id").Find(&pins).Error)
	require.Len(t, pins, 2)
	for _, p := range pins {
		switch p.UserID {
		case s.dagmar.ID:
			assert.Equal(t, alicia.ID, p.FaceGroupID, "dagmar sees the family alicia")
		case s.stefan.ID:
			assert.Equal(t, stefansTante.ID, p.FaceGroupID, "stefan's pin goes to his tante")
		}
	}

	var rejections []models.FaceRejection
	require.NoError(t, db.Find(&rejections).Error)
	require.Len(t, rejections, 1)
	assert.Equal(t, stefansTante.ID, rejections[0].FaceGroupID, "the rejection holds for stefan's tante")

	again, err := models.SyncFaceGroupOwners(db)
	require.NoError(t, err)
	assert.Equal(t, 0, again)
}
