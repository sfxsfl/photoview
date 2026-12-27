package actions_test

import (
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPersonCollections(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	dagmar, err := models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)
	gast, err := models.RegisterUser(db, "gast", &pass, false)
	require.NoError(t, err)

	// the family's photos, which stefan and dagmar see, and stefan's own
	family := models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(&family).Error)
	require.NoError(t, db.Create(&models.UserGroupMember{UserGroupID: family.ID, UserID: stefan.ID}).Error)
	require.NoError(t, db.Create(&models.UserGroupMember{UserGroupID: family.ID, UserID: dagmar.ID}).Error)
	familyAlbum := models.Album{Title: "Family", Path: "/Bilder/Family"}
	require.NoError(t, db.Create(&familyAlbum).Error)
	require.NoError(t, db.Create(&models.UserGroupAlbum{UserGroupID: family.ID, AlbumID: familyAlbum.ID}).Error)
	privateAlbum := models.Album{Title: "Stefan", Path: "/Bilder/Stefan"}
	require.NoError(t, db.Create(&privateAlbum).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(&privateAlbum))

	familyScope := models.FaceScope{UserGroupID: family.ID}
	person := func(name string, scope models.FaceScope) *models.FaceGroup {
		g := &models.FaceGroup{Label: &name}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g
	}
	jens, tom, ute := person("Jens", familyScope), person("Tom", familyScope), person("Ute", familyScope)
	unnamed := &models.FaceGroup{}
	unnamed.SetScope(familyScope)
	require.NoError(t, db.Create(unnamed).Error)
	stefansOwn := person("Privat", models.FaceScope{UserID: stefan.ID})

	photo := func(album *models.Album, name string, year int, persons ...*models.FaceGroup) *models.Media {
		m := &models.Media{Title: name, Path: album.Path + "/" + name, AlbumID: album.ID, Type: models.MediaTypePhoto,
			DateShot: time.Date(year, 6, 1, 12, 0, 0, 0, time.UTC)}
		require.NoError(t, db.Create(m).Error)
		for _, p := range persons {
			require.NoError(t, db.Create(&models.ImageFace{FaceGroupID: p.ID, MediaID: m.ID}).Error)
		}
		return m
	}
	photo(&familyAlbum, "jens.jpg", 2010, jens)
	photo(&familyAlbum, "tom.jpg", 2012, tom)
	photo(&familyAlbum, "ute.jpg", 2014, ute)
	crowd := photo(&familyAlbum, "crowd.jpg", 2016, unnamed, unnamed)
	private := photo(&privateAlbum, "private.jpg", 2018)

	titles := func(user *models.User, collection *models.PersonCollection) []string {
		var media []*models.Media
		require.NoError(t, actions.OrderPhotos(actions.PersonCollectionMedia(db, user, collection, nil), nil, nil).Find(&media).Error)
		result := []string{}
		for _, m := range media {
			result = append(result, m.Title)
		}
		return result
	}

	kb, err := actions.CreatePersonCollection(db, stefan, " KB 85 ", []int{jens.ID, tom.ID}, []int{crowd.ID})
	require.NoError(t, err)
	assert.Equal(t, "KB 85", kb.Name)
	assert.Equal(t, familyScope, kb.Scope(), "it belongs to the owner of its persons")

	t.Run("photos of its persons and those added by hand", func(t *testing.T) {
		assert.Equal(t, []string{"crowd.jpg", "tom.jpg", "jens.jpg"}, titles(stefan, kb))
		// the faces stay as they were
		var faces int64
		require.NoError(t, db.Model(&models.ImageFace{}).Where("face_group_id = ?", unnamed.ID).Count(&faces).Error)
		assert.Equal(t, int64(2), faces)
	})

	t.Run("seen like the persons, with only the photos one may see", func(t *testing.T) {
		_, err := actions.AddToPersonCollection(db, stefan, kb.ID, nil, []int{private.ID})
		require.NoError(t, err)
		assert.Contains(t, titles(stefan, kb), "private.jpg")

		mine, err := actions.MyPersonCollections(db, dagmar)
		require.NoError(t, err)
		require.Len(t, mine, 1)
		assert.NotContains(t, titles(dagmar, mine[0]), "private.jpg", "stefan's private photo stays private")
		assert.Contains(t, titles(dagmar, mine[0]), "crowd.jpg")

		_, err = actions.GetPersonCollection(db, gast, kb.ID)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionNotFound)
		_, err = actions.AddToPersonCollection(db, gast, kb.ID, []int{ute.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionNotFound)

		// a photo dagmar can't browse can't be added by her
		_, err = actions.AddToPersonCollection(db, dagmar, kb.ID, nil, []int{private.ID})
		assert.ErrorIs(t, err, actions.ErrPersonCollectionMediaGone)

		collections, err := actions.MediaPersonCollections(db, dagmar, crowd.ID)
		require.NoError(t, err)
		assert.Len(t, collections, 1)
	})

	t.Run("persons of one owner only", func(t *testing.T) {
		_, err := actions.AddToPersonCollection(db, stefan, kb.ID, []int{stefansOwn.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionOwner)
		_, err = actions.CreatePersonCollection(db, stefan, "mixed", []int{jens.ID, stefansOwn.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionOwner)
	})

	t.Run("rules", func(t *testing.T) {
		_, err := actions.CreatePersonCollection(db, stefan, " ", []int{jens.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionName)
		_, err = actions.CreatePersonCollection(db, stefan, "leer", nil, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionEmpty)
		_, err = actions.CreatePersonCollection(db, gast, "fremd", []int{jens.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionPersonGone)
		_, err = actions.CreatePersonCollection(db, dagmar, "kb 85", nil, []int{crowd.ID})
		assert.ErrorIs(t, err, actions.ErrPersonCollectionNameTaken, "one name per owner, ignoring case")
		other, err := actions.CreatePersonCollection(db, stefan, "KB 85", []int{stefansOwn.ID}, nil)
		require.NoError(t, err, "another owner may use the name")
		_, err = actions.RenamePersonCollection(db, stefan, other.ID, "Andere")
		require.NoError(t, err)
		require.NoError(t, actions.DeletePersonCollection(db, stefan, other.ID))
	})

	t.Run("a collection of photos only is its first photo's owner's", func(t *testing.T) {
		c, err := actions.CreatePersonCollection(db, dagmar, "Gruppenfotos", nil, []int{crowd.ID})
		require.NoError(t, err)
		assert.Equal(t, familyScope, c.Scope())
		require.NoError(t, actions.DeletePersonCollection(db, stefan, c.ID), "group members may delete it")
	})

	t.Run("add twice, remove, rename", func(t *testing.T) {
		_, err := actions.AddToPersonCollection(db, dagmar, kb.ID, []int{jens.ID, ute.ID}, []int{crowd.ID})
		require.NoError(t, err)
		persons, err := actions.PersonCollectionPersons(db, dagmar, kb)
		require.NoError(t, err)
		assert.Len(t, persons, 3)

		_, err = actions.RemoveFromPersonCollection(db, dagmar, kb.ID, []int{ute.ID}, []int{crowd.ID, private.ID})
		require.NoError(t, err)
		assert.Equal(t, []string{"tom.jpg", "jens.jpg"}, titles(stefan, kb))

		renamed, err := actions.RenamePersonCollection(db, dagmar, kb.ID, "Kerbburschen 85")
		require.NoError(t, err)
		assert.Equal(t, "Kerbburschen 85", renamed.Name)
	})

	t.Run("merged and deleted persons", func(t *testing.T) {
		require.NoError(t, models.MovePersonCollectionPersons(db, []int{tom.ID}, ute.ID))
		persons, err := actions.PersonCollectionPersons(db, stefan, kb)
		require.NoError(t, err)
		names := []string{}
		for _, p := range persons {
			names = append(names, *p.Label)
		}
		assert.Equal(t, []string{"Jens", "Ute"}, names)

		require.NoError(t, models.ForgetFaceGroups(db, []int{jens.ID}))
		persons, err = actions.PersonCollectionPersons(db, stefan, kb)
		require.NoError(t, err)
		assert.Len(t, persons, 1)
	})

	t.Run("delete", func(t *testing.T) {
		require.NoError(t, actions.DeletePersonCollection(db, stefan, kb.ID))
		_, err := actions.GetPersonCollection(db, stefan, kb.ID)
		assert.ErrorIs(t, err, actions.ErrPersonCollectionNotFound)
		var left int64
		require.NoError(t, db.Model(&models.PersonCollectionPerson{}).Count(&left).Error)
		assert.Zero(t, left)
	})
}
