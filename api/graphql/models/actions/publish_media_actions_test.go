package actions_test

import (
	"os"
	"path"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/photoview/photoview/api/utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func reset(f *models.ImageFace) *models.ImageFace      { *f = models.ImageFace{}; return f }
func resetGroup(g *models.FaceGroup) *models.FaceGroup { *g = models.FaceGroup{}; return g }
func resetMedia(m *models.Media) *models.Media         { *m = models.Media{}; return m }

// Stefan shares photos of himself from his own folder with the family: they
// move into the family's Public folder, stay his to take back, and move back
// when he does.
func TestPublishPersonMedia(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	original := utils.GetTestCachePath()
	utils.ConfigureTestCache(t.TempDir())
	t.Cleanup(func() { utils.ConfigureTestCache(original) })

	pass := "1234"
	admin, err := models.RegisterUser(db, "admin", &pass, true)
	require.NoError(t, err)
	stefan, err := models.RegisterUser(db, "stefan", &pass, false)
	require.NoError(t, err)
	mama, err := models.RegisterUser(db, "mama", &pass, false)
	require.NoError(t, err)

	base := t.TempDir()
	ownDir := path.Join(base, "Stefan", "WhatsApp")
	familyDir := path.Join(base, "Family")
	require.NoError(t, os.MkdirAll(ownDir, 0o755))
	require.NoError(t, os.MkdirAll(familyDir, 0o755))
	own := models.Album{Title: "WhatsApp", Path: ownDir}
	require.NoError(t, db.Create(&own).Error)
	require.NoError(t, db.Model(stefan).Association("Albums").Append(&own))
	familyAlbum := models.Album{Title: "Family", Path: familyDir}
	require.NoError(t, db.Create(&familyAlbum).Error)
	require.NoError(t, db.Model(admin).Association("Albums").Append(&familyAlbum))
	family := &models.UserGroup{Name: "Family"}
	require.NoError(t, db.Create(family).Error)
	require.NoError(t, db.Model(family).Association("Members").Append(stefan, mama))
	require.NoError(t, models.AddAlbumTreeToGroup(db, family.ID, &familyAlbum))

	photo := func(name string) *models.Media {
		p := path.Join(ownDir, name)
		require.NoError(t, os.WriteFile(p, []byte(name), 0o644))
		m := &models.Media{Title: name, Path: p, AlbumID: own.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
		require.NoError(t, db.Create(m).Error)
		return m
	}
	person := func(scope models.FaceScope, label string) *models.FaceGroup {
		g := &models.FaceGroup{Label: &label}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g
	}
	face := func(m *models.Media, g *models.FaceGroup) *models.ImageFace {
		f := &models.ImageFace{MediaID: m.ID, FaceGroupID: g.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}
	privateStefan := person(models.FaceScope{UserID: stefan.ID}, "Stefan")
	familyStefan := person(models.FaceScope{UserGroupID: family.ID}, "Stefan")
	anna := person(models.FaceScope{UserID: stefan.ID}, "Anna")
	p1, p2, p3 := photo("p1.jpg"), photo("p2.jpg"), photo("p3.jpg")
	familyPhoto := &models.Media{Title: "f.jpg", Path: path.Join(familyDir, "f.jpg"), AlbumID: familyAlbum.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	require.NoError(t, db.Create(familyPhoto).Error)
	face(familyPhoto, familyStefan)
	stefanOnP1 := face(p1, privateStefan)
	annaOnP1 := face(p1, anna)
	face(p2, privateStefan)
	face(p3, anna)

	t.Run("only the owner of the photos may share them", func(t *testing.T) {
		for _, u := range []*models.User{admin, mama} {
			_, _, _, err := actions.PublishPersons(db, u, privateStefan.ID, familyStefan.ID)
			assert.ErrorIs(t, err, actions.ErrPublishNotOwnPerson, u.Username)
		}
		_, _, _, err := actions.PublishPersons(db, stefan, privateStefan.ID, anna.ID)
		assert.ErrorIs(t, err, actions.ErrPublishNotGroupPerson)
	})

	source, _, _, err := actions.PublishPersons(db, stefan, privateStefan.ID, familyStefan.ID)
	require.NoError(t, err)
	candidates, err := actions.PublishCandidates(db, stefan, source)
	require.NoError(t, err)
	assert.ElementsMatch(t, []int{p1.ID, p2.ID}, ids(candidates...), "only the photos with Stefan")

	_, err = actions.PublishPersonMedia(db, stefan, privateStefan.ID, familyStefan.ID, []int{p3.ID})
	assert.ErrorIs(t, err, actions.ErrPublishNotPersonPhoto)

	outcome, err := actions.PublishPersonMedia(db, stefan, privateStefan.ID, familyStefan.ID, []int{p1.ID})
	require.NoError(t, err)
	assert.Equal(t, 1, outcome.Moved)
	assert.Empty(t, outcome.Failed)

	publicDir := path.Join(familyDir, "Public")
	_, err = os.Stat(path.Join(publicDir, "p1.jpg"))
	assert.NoError(t, err, "the file is in the Public folder")
	_, err = os.Stat(path.Join(ownDir, "p2.jpg"))
	assert.NoError(t, err, "the photo not chosen stays")

	var public models.Album
	require.NoError(t, db.Where("path_hash = ?", models.MD5Hash(publicDir)).First(&public).Error)
	var moved models.Media
	require.NoError(t, db.First(resetMedia(&moved), p1.ID).Error)
	assert.Equal(t, public.ID, moved.AlbumID)
	var groupAccess int64
	require.NoError(t, db.Table("user_group_albums").Where("user_group_id = ? AND album_id = ?", family.ID, public.ID).Count(&groupAccess).Error)
	assert.EqualValues(t, 1, groupAccess, "the family sees the Public folder")

	var f models.ImageFace
	require.NoError(t, db.First(reset(&f), stefanOnP1.ID).Error)
	assert.Equal(t, familyStefan.ID, f.FaceGroupID, "Stefan's face is the family's Stefan")
	require.NoError(t, db.First(reset(&f), annaOnP1.ID).Error)
	var annaNow models.FaceGroup
	require.NoError(t, db.First(resetGroup(&annaNow), f.FaceGroupID).Error)
	assert.Equal(t, models.FaceScope{UserGroupID: family.ID}, annaNow.Scope(), "other faces on the photo go with it")
	assert.Equal(t, "Anna", *annaNow.Label)

	t.Run("only Stefan can take it back", func(t *testing.T) {
		_, err := actions.UnpublishMedia(db, mama, []int{p1.ID})
		assert.ErrorIs(t, err, actions.ErrUnpublishNotYours)
		_, err = actions.UnpublishMedia(db, admin, []int{p1.ID})
		assert.ErrorIs(t, err, actions.ErrUnpublishNotYours)
		_, err = actions.UnpublishMedia(db, stefan, []int{p2.ID})
		assert.ErrorIs(t, err, actions.ErrUnpublishNotYours, "a photo never shared")
	})

	result, err := actions.UnpublishMedia(db, stefan, []int{p1.ID})
	require.NoError(t, err)
	assert.Len(t, result.Moved, 1)
	assert.Empty(t, result.Failed)
	_, err = os.Stat(path.Join(ownDir, "p1.jpg"))
	assert.NoError(t, err, "the file is back")
	require.NoError(t, db.First(resetMedia(&moved), p1.ID).Error)
	assert.Equal(t, own.ID, moved.AlbumID)
	require.NoError(t, db.First(reset(&f), stefanOnP1.ID).Error)
	assert.Equal(t, privateStefan.ID, f.FaceGroupID, "the face is the own Stefan again")
	require.NoError(t, db.First(reset(&f), annaOnP1.ID).Error)
	require.NoError(t, db.First(resetGroup(&annaNow), f.FaceGroupID).Error)
	assert.Equal(t, models.FaceScope{UserID: stefan.ID}, annaNow.Scope())
	var pubs int64
	require.NoError(t, db.Model(&models.PublishedMedia{}).Count(&pubs).Error)
	assert.Zero(t, pubs)

	t.Run("link the own person to the family's, for Stefan only", func(t *testing.T) {
		require.NoError(t, actions.LinkFaceGroups(db, stefan, familyStefan.ID, []int{privateStefan.ID}))
		personIDs, err := models.PersonFaceGroupIDs(db, stefan.ID, familyStefan.ID)
		require.NoError(t, err)
		assert.Equal(t, []int{familyStefan.ID, privateStefan.ID}, personIDs)
		personIDs, err = models.PersonFaceGroupIDs(db, mama.ID, familyStefan.ID)
		require.NoError(t, err)
		assert.Equal(t, []int{familyStefan.ID}, personIDs, "mama's view is unchanged")

		assert.Error(t, actions.LinkFaceGroups(db, mama, familyStefan.ID, []int{privateStefan.ID}), "mama doesn't see Stefan's own person")
	})
}
