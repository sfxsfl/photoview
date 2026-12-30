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

func TestPersonViews(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	pass := "secret"
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	dagmar, err := models.RegisterUser(db, "dagmar", &pass, false)
	require.NoError(t, err)

	album := models.Album{Title: "Stefan", Path: "/Bilder/Stefan"}
	require.NoError(t, db.Create(&album).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(&album))

	person := func(name string, owner *models.User) *models.FaceGroup {
		g := &models.FaceGroup{Label: &name, OwnerUserID: &owner.ID}
		require.NoError(t, db.Create(g).Error)
		return g
	}
	alicia, patrick, oma := person("Alicia", stefan), person("Patrick", stefan), person("Oma", stefan)
	dagmarsPerson := person("Tante", dagmar)

	photo := func(name string, year int, persons ...*models.FaceGroup) *models.Media {
		m := &models.Media{Title: name, Path: album.Path + "/" + name, AlbumID: album.ID, Type: models.MediaTypePhoto,
			DateShot: time.Date(year, 6, 1, 12, 0, 0, 0, time.UTC)}
		require.NoError(t, db.Create(m).Error)
		for _, p := range persons {
			require.NoError(t, db.Create(&models.ImageFace{FaceGroupID: p.ID, MediaID: m.ID}).Error)
		}
		return m
	}
	photo("alicia.jpg", 2010, alicia)
	photo("alicia-patrick.jpg", 2012, alicia, patrick)
	photo("alicia-oma.jpg", 2014, alicia, oma)
	photo("all.jpg", 2016, alicia, patrick, oma)
	photo("patrick.jpg", 2018, patrick)

	titles := func(view *models.PersonView, year *int) []string {
		query, err := actions.PersonViewMedia(db, stefan, view, year)
		require.NoError(t, err)
		var media []*models.Media
		require.NoError(t, actions.OrderPhotos(query, nil, nil).Find(&media).Error)
		result := []string{}
		for _, m := range media {
			result = append(result, m.Title)
		}
		return result
	}

	t.Run("A and B", func(t *testing.T) {
		view, err := actions.SavePersonView(db, stefan, nil, "Alicia mit Patrick", []int{alicia.ID, patrick.ID}, nil)
		require.NoError(t, err)
		assert.Equal(t, []string{"all.jpg", "alicia-patrick.jpg"}, titles(view, nil), "newest first")
	})

	t.Run("A and not B", func(t *testing.T) {
		view, err := actions.SavePersonView(db, stefan, nil, "Alicia ohne Patrick", []int{alicia.ID}, []int{patrick.ID})
		require.NoError(t, err)
		assert.Equal(t, []string{"alicia-oma.jpg", "alicia.jpg"}, titles(view, nil))
		year := 2010
		assert.Equal(t, []string{"alicia.jpg"}, titles(view, &year))

		// changed: without oma too
		view, err = actions.SavePersonView(db, stefan, &view.ID, "Alicia allein", []int{alicia.ID}, []int{patrick.ID, oma.ID})
		require.NoError(t, err)
		assert.Equal(t, "Alicia allein", view.Name)
		assert.Equal(t, []string{"alicia.jpg"}, titles(view, nil))

		excluded, err := actions.PersonViewPersons(db, stefan, view, true)
		require.NoError(t, err)
		assert.Len(t, excluded, 2)
	})

	t.Run("rules", func(t *testing.T) {
		_, err := actions.SavePersonView(db, stefan, nil, " ", []int{alicia.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonViewName)
		_, err = actions.SavePersonView(db, stefan, nil, "x", nil, []int{patrick.ID})
		assert.ErrorIs(t, err, actions.ErrPersonViewNoPerson)
		_, err = actions.SavePersonView(db, stefan, nil, "x", []int{alicia.ID}, []int{alicia.ID})
		assert.ErrorIs(t, err, actions.ErrPersonViewBothWays)
		_, err = actions.SavePersonView(db, stefan, nil, "x", []int{dagmarsPerson.ID}, nil)
		assert.ErrorIs(t, err, actions.ErrPersonViewPersonGone, "another user's person")
	})

	t.Run("views are per user", func(t *testing.T) {
		views, err := actions.MyPersonViews(db, stefan)
		require.NoError(t, err)
		assert.Len(t, views, 2)
		views, err = actions.MyPersonViews(db, dagmar)
		require.NoError(t, err)
		assert.Empty(t, views)
		_, err = actions.GetPersonView(db, dagmar, 1)
		assert.ErrorIs(t, err, actions.ErrPersonViewNotFound)
	})

	t.Run("merged persons stay in the view, deleted ones leave it", func(t *testing.T) {
		view, err := actions.SavePersonView(db, stefan, nil, "Oma", []int{oma.ID}, nil)
		require.NoError(t, err)

		oma2 := person("Oma 2", stefan)
		test_utils.FacesOnOwnPhotos(t, db, stefan, oma2.ID)
		require.NoError(t, models.MovePersonViewPersons(db, []int{oma.ID}, oma2.ID))
		included, err := actions.PersonViewPersons(db, stefan, view, false)
		require.NoError(t, err)
		require.Len(t, included, 1)
		assert.Equal(t, oma2.ID, included[0].ID)

		require.NoError(t, models.ForgetFaceGroups(db, []int{oma2.ID}))
		assert.Empty(t, titles(view, nil), "without its person a view shows nothing")

		require.NoError(t, actions.DeletePersonView(db, stefan, view.ID))
		_, err = actions.GetPersonView(db, stefan, view.ID)
		assert.ErrorIs(t, err, actions.ErrPersonViewNotFound)
	})
}
