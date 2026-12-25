package actions_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestFolderSettingsMode(t *testing.T) {
	s := models.FolderSettings{
		"/Bilder/Stefan":                  models.FolderModeNoFaces,
		"/Bilder/Stefan/Familie":          models.FolderModeNormal,
		"/Bilder/Stefan/WhatsApp":         models.FolderModeExclude,
		"/Bilder/Stefan/WhatsApp/Wichtig": models.FolderModeNormal,
	}
	assert.Equal(t, models.FolderModeNormal, s.Mode("/Bilder"))
	assert.Equal(t, models.FolderModeNoFaces, s.Mode("/Bilder/Stefan"))
	assert.Equal(t, models.FolderModeNoFaces, s.Mode("/Bilder/Stefan/Urlaub/2020"))
	assert.Equal(t, models.FolderModeNormal, s.Mode("/Bilder/Stefan/Familie/Oma"))
	// an excluded folder takes all below with it
	assert.Equal(t, models.FolderModeExclude, s.Mode("/Bilder/Stefan/WhatsApp/Wichtig"))
	assert.True(t, s.FacesExcluded("/Bilder/Stefan/WhatsApp"))
	assert.False(t, s.Excluded("/Bilder/Stefan/WhatsAppX"))
}

func TestFolderExplorer(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	base := t.TempDir()
	mkdir := func(rel string) string {
		p := filepath.Join(base, rel)
		require.NoError(t, os.MkdirAll(p, 0o755))
		return p
	}
	bilder := mkdir("Bilder")
	stefanDir := mkdir("Bilder/Stefan")
	whatsapp := mkdir("Bilder/Stefan/WhatsApp")
	urlaub := mkdir("Bilder/Stefan/Urlaub")
	mkdir("Bilder/Stefan/.hidden")
	dagmarDir := mkdir("Bilder/Dagmar")
	require.NoError(t, os.WriteFile(filepath.Join(stefanDir, "a.jpg"), []byte("x"), 0o644))

	pass := "secret"
	admin, err := models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	dagmar, err := models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)

	album := func(p string, parent *models.Album, owners ...*models.User) *models.Album {
		a := &models.Album{Title: filepath.Base(p), Path: p}
		if parent != nil {
			a.ParentAlbumID = &parent.ID
		}
		require.NoError(t, db.Create(a).Error)
		for _, o := range owners {
			require.NoError(t, db.Model(o).Association("Albums").Append(a))
		}
		return a
	}
	bilderAlbum := album(bilder, nil, admin)
	stefanAlbum := album(stefanDir, bilderAlbum, admin, stefan)
	whatsappAlbum := album(whatsapp, stefanAlbum, admin, stefan)
	urlaubAlbum := album(urlaub, stefanAlbum, admin, stefan)
	album(dagmarDir, bilderAlbum, admin, dagmar)

	person := "Alicia"
	group := &models.FaceGroup{Label: &person, OwnerUserID: &stefan.ID}
	require.NoError(t, db.Create(group).Error)
	photo := func(a *models.Album, name string) *models.Media {
		m := &models.Media{Title: name, Path: filepath.Join(a.Path, name), AlbumID: a.ID, Type: models.MediaTypePhoto}
		require.NoError(t, db.Create(m).Error)
		require.NoError(t, db.Create(&models.ImageFace{FaceGroupID: group.ID, MediaID: m.ID}).Error)
		return m
	}
	chat := photo(whatsappAlbum, "chat.jpg")
	beach := photo(urlaubAlbum, "beach.jpg")

	names := func(folders []*models.Folder) []string {
		result := []string{}
		for _, f := range folders {
			result = append(result, f.Name)
		}
		return result
	}

	t.Run("roots", func(t *testing.T) {
		roots, err := actions.FolderRoots(db, admin)
		require.NoError(t, err)
		assert.Equal(t, []string{"Bilder"}, names(roots))
		assert.True(t, roots[0].HasSubfolders)
		assert.True(t, roots[0].Protected)

		roots, err = actions.FolderRoots(db, stefan)
		require.NoError(t, err)
		assert.Equal(t, []string{"Stefan"}, names(roots))
		assert.Equal(t, 1, roots[0].FileCount)
	})

	t.Run("children, sorted and without hidden folders", func(t *testing.T) {
		children, err := actions.FolderChildren(db, stefan, stefanDir)
		require.NoError(t, err)
		assert.Equal(t, []string{"Urlaub", "WhatsApp"}, names(children))
		assert.Equal(t, models.FolderModeNormal, children[0].EffectiveMode)
		assert.Nil(t, children[0].Mode)
		require.NotNil(t, children[1].AlbumID)
		assert.Equal(t, whatsappAlbum.ID, *children[1].AlbumID)
	})

	t.Run("only own folders", func(t *testing.T) {
		_, err := actions.FolderChildren(db, dagmar, stefanDir)
		assert.ErrorIs(t, err, actions.ErrFolderNotAllowed)
		_, err = actions.FolderChildren(db, stefan, bilder)
		assert.ErrorIs(t, err, actions.ErrFolderNotAllowed)
		_, err = actions.FolderChildren(db, stefan, stefanDir+"/../Dagmar")
		assert.ErrorIs(t, err, actions.ErrFolderNotAllowed)
		_, err = actions.SetFolderMode(db, dagmar, whatsapp, ptr(models.FolderModeExclude))
		assert.ErrorIs(t, err, actions.ErrFolderNotAllowed)
	})

	t.Run("the folder of a user can't be excluded", func(t *testing.T) {
		_, err := actions.SetFolderMode(db, admin, stefanDir, ptr(models.FolderModeExclude))
		assert.ErrorIs(t, err, actions.ErrFolderProtected)
		_, err = actions.SetFolderMode(db, admin, bilder, ptr(models.FolderModeExclude))
		assert.ErrorIs(t, err, actions.ErrFolderProtected)
	})

	t.Run("no face recognition removes the faces", func(t *testing.T) {
		result, err := actions.SetFolderMode(db, stefan, urlaub, ptr(models.FolderModeNoFaces))
		require.NoError(t, err)
		assert.Equal(t, models.FolderModeNoFaces, result.Folder.EffectiveMode)
		var faces int64
		db.Model(&models.ImageFace{}).Where("media_id = ?", beach.ID).Count(&faces)
		assert.Zero(t, faces)
		// the person still has a face elsewhere
		assert.NoError(t, db.First(&models.FaceGroup{}, group.ID).Error)

		// taken back in, the photos are searched again
		result, err = actions.SetFolderMode(db, stefan, urlaub, nil)
		require.NoError(t, err)
		assert.Nil(t, result.Folder.Mode)
		require.Len(t, result.DetectFaces, 1)
		assert.Equal(t, beach.ID, result.DetectFaces[0].ID)
		assert.False(t, result.NeedsScan)
	})

	t.Run("excluding removes the folder from Photoview", func(t *testing.T) {
		result, err := actions.SetFolderMode(db, stefan, whatsapp, ptr(models.FolderModeExclude))
		require.NoError(t, err)
		assert.Equal(t, models.FolderModeExclude, result.Folder.EffectiveMode)
		assert.Nil(t, result.Folder.AlbumID)

		assert.Error(t, db.First(&models.Album{}, whatsappAlbum.ID).Error)
		var count int64
		db.Model(&models.Media{}).Where("id = ?", chat.ID).Count(&count)
		assert.Zero(t, count)
		// Alicia lost her last face
		db.Model(&models.FaceGroup{}).Where("id = ?", group.ID).Count(&count)
		assert.Zero(t, count)
		// the files stay
		_, err = os.Stat(whatsapp)
		assert.NoError(t, err)

		// it still shows in the explorer
		children, err := actions.FolderChildren(db, stefan, stefanDir)
		require.NoError(t, err)
		assert.Equal(t, []string{"Urlaub", "WhatsApp"}, names(children))
		assert.Equal(t, models.FolderModeExclude, *children[1].Mode)

		result, err = actions.SetFolderMode(db, stefan, whatsapp, nil)
		require.NoError(t, err)
		assert.True(t, result.NeedsScan)
	})
}

func ptr[T any](v T) *T { return &v }
