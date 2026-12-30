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
	person := func(label string) *models.FaceGroup {
		g := &models.FaceGroup{Label: &label}
		require.NoError(t, db.Create(g).Error)
		return g
	}
	face := func(m *models.Media, g *models.FaceGroup) *models.ImageFace {
		f := &models.ImageFace{MediaID: m.ID, FaceGroupID: g.ID}
		require.NoError(t, db.Create(f).Error)
		return f
	}
	// one Stefan for everybody, on a family photo and on his own
	stefanPerson := person("Stefan")
	anna := person("Anna")
	p1, p2, p3 := photo("p1.jpg"), photo("p2.jpg"), photo("p3.jpg")
	familyPhoto := &models.Media{Title: "f.jpg", Path: path.Join(familyDir, "f.jpg"), AlbumID: familyAlbum.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	require.NoError(t, db.Create(familyPhoto).Error)
	face(familyPhoto, stefanPerson)
	stefanOnP1 := face(p1, stefanPerson)
	face(p1, anna)
	face(p2, stefanPerson)
	face(p3, anna)

	t.Run("only a member shares only their own photos", func(t *testing.T) {
		_, _, err := actions.PublishPersons(db, admin, stefanPerson.ID, family.ID)
		assert.ErrorIs(t, err, actions.ErrPublishNotGroupPerson, "the admin is no member")
		person, group, err := actions.PublishPersons(db, mama, stefanPerson.ID, family.ID)
		require.NoError(t, err)
		candidates, err := actions.PublishCandidates(db, mama, person, group)
		require.NoError(t, err)
		assert.Empty(t, candidates, "mama owns none of the photos")
		groups, err := actions.ShareGroups(db, mama, person)
		require.NoError(t, err)
		assert.Empty(t, groups)
		_, err = actions.PublishPersonMedia(db, mama, stefanPerson.ID, family.ID, []int{p1.ID})
		assert.ErrorIs(t, err, actions.ErrPublishNotPersonPhoto)
	})

	stefans, group, err := actions.PublishPersons(db, stefan, stefanPerson.ID, family.ID)
	require.NoError(t, err)
	candidates, err := actions.PublishCandidates(db, stefan, stefans, group)
	require.NoError(t, err)
	assert.ElementsMatch(t, []int{p1.ID, p2.ID}, ids(candidates...), "only his own photos with Stefan")
	groups, err := actions.ShareGroups(db, stefan, stefans)
	require.NoError(t, err)
	require.Len(t, groups, 1)
	assert.Equal(t, "Family", groups[0].Name)

	_, err = actions.PublishPersonMedia(db, stefan, stefanPerson.ID, family.ID, []int{p3.ID})
	assert.ErrorIs(t, err, actions.ErrPublishNotPersonPhoto)

	outcome, err := actions.PublishPersonMedia(db, stefan, stefanPerson.ID, family.ID, []int{p1.ID})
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
	assert.Equal(t, stefanPerson.ID, f.FaceGroupID, "still the one Stefan")
	candidates, err = actions.PublishCandidates(db, stefan, stefans, group)
	require.NoError(t, err)
	assert.ElementsMatch(t, []int{p2.ID}, ids(candidates...), "a shared photo is not offered again")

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
	assert.Equal(t, stefanPerson.ID, f.FaceGroupID)
	var pubs int64
	require.NoError(t, db.Model(&models.PublishedMedia{}).Count(&pubs).Error)
	assert.Zero(t, pubs)
}
