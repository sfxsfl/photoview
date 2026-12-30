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

func (s familySetup) face(t *testing.T, db *gorm.DB, group *models.FaceGroup, media *models.Media) *models.ImageFace {
	f := &models.ImageFace{FaceGroupID: group.ID, MediaID: media.ID}
	require.NoError(t, db.Create(f).Error)
	return f
}

func visibleIDs(t *testing.T, db *gorm.DB, query *gorm.DB) []int {
	var ids []int
	require.NoError(t, db.Model(&models.FaceGroup{}).Where("id IN (?)", query).Order("id").Pluck("id", &ids).Error)
	return ids
}

// A person is one for everybody: who sees them depends only on the photos
// the user may see.
func TestVisibleFaceGroups(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	s := newFamilySetup(t, db)
	label := func(l string) *string { return &l }

	dagmar := &models.FaceGroup{Label: label("Dagmar")}
	friend := &models.FaceGroup{Label: label("Freund")}
	trashed := &models.FaceGroup{}
	for _, g := range []*models.FaceGroup{dagmar, friend, trashed} {
		require.NoError(t, db.Create(g).Error)
	}
	s.face(t, db, dagmar, s.photo(t, db, &s.familyAlbum, "d1.jpg"))
	s.face(t, db, dagmar, s.photo(t, db, &s.whatsapp, "d2.jpg"))
	s.face(t, db, friend, s.photo(t, db, &s.whatsapp, "f1.jpg"))
	gone := s.photo(t, db, &s.familyAlbum, "x.jpg")
	require.NoError(t, db.Model(gone).Update("trashed", true).Error)
	s.face(t, db, trashed, gone)

	assert.Equal(t, []int{dagmar.ID, friend.ID}, visibleIDs(t, db, models.VisibleFaceGroupIDs(db, s.stefan.ID)))
	assert.Equal(t, []int{dagmar.ID}, visibleIDs(t, db, models.VisibleFaceGroupIDs(db, s.dagmar.ID)),
		"stefan's private friend is not dagmar's to see")
	assert.Equal(t, []int{dagmar.ID, friend.ID}, visibleIDs(t, db, models.VisibleFaceGroupIDs(db, s.admin.ID)),
		"the admin owns all folders")

	// changing: the admin everywhere, others on photos they own
	assert.Equal(t, []int{dagmar.ID, friend.ID}, visibleIDs(t, db, models.EditableFaceGroupIDs(db, s.admin)))
	assert.Equal(t, []int{dagmar.ID, friend.ID}, visibleIDs(t, db, models.EditableFaceGroupIDs(db, s.stefan)))
	s.dagmar.Admin = false
	assert.Empty(t, visibleIDs(t, db, models.EditableFaceGroupIDs(db, s.dagmar)),
		"a member of Family only looks at the family photos")
}

// Persons of the time they belonged to one owner become one person per name.
func TestSyncFaceGroupOwners(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	s := newFamilySetup(t, db)
	label := func(l string) *string { return &l }
	person := func(name *string, scope models.FaceScope) *models.FaceGroup {
		g := &models.FaceGroup{Label: name}
		g.SetScope(scope)
		require.NoError(t, db.Create(g).Error)
		return g
	}
	family := models.FaceScope{UserGroupID: s.family.ID}
	own := models.FaceScope{UserID: s.stefan.ID}

	familyStefan := person(label("Stefan"), family)
	ownStefan := person(label("stefan "), own)
	unnamed := person(nil, own)
	s.face(t, db, familyStefan, s.photo(t, db, &s.familyAlbum, "s1.jpg"))
	s.face(t, db, ownStefan, s.photo(t, db, &s.whatsapp, "s2.jpg"))
	s.face(t, db, ownStefan, s.photo(t, db, &s.whatsapp, "s3.jpg"))
	unnamedFace := s.face(t, db, unnamed, s.photo(t, db, &s.whatsapp, "u.jpg"))

	// both pinned by stefan, the family one hidden by dagmar; a link
	require.NoError(t, db.Create(&models.PinnedFaceGroup{UserID: s.stefan.ID, FaceGroupID: familyStefan.ID}).Error)
	require.NoError(t, db.Create(&models.PinnedFaceGroup{UserID: s.stefan.ID, FaceGroupID: ownStefan.ID}).Error)
	require.NoError(t, db.Create(&models.HiddenFaceGroup{UserID: s.dagmar.ID, FaceGroupID: familyStefan.ID}).Error)
	require.NoError(t, db.Create(&models.FaceGroupLink{UserID: s.stefan.ID, FaceGroupID: familyStefan.ID, PrimaryFaceGroupID: ownStefan.ID}).Error)
	require.NoError(t, models.RejectFaces(db, []int{unnamedFace.ID}, familyStefan.ID))

	moved, err := models.SyncFaceGroupOwners(db)
	require.NoError(t, err)
	assert.Equal(t, 1, moved, "the family Stefan joins the Stefan with the most faces")

	var groups []models.FaceGroup
	require.NoError(t, db.Order("id").Find(&groups).Error)
	require.Len(t, groups, 2)
	assert.Equal(t, ownStefan.ID, groups[0].ID)
	assert.Equal(t, unnamed.ID, groups[1].ID)
	for _, g := range groups {
		assert.True(t, g.Scope().IsZero(), "for everybody")
	}

	var count int64
	db.Model(&models.ImageFace{}).Where("face_group_id = ?", ownStefan.ID).Count(&count)
	assert.EqualValues(t, 3, count)

	var pins []models.PinnedFaceGroup
	require.NoError(t, db.Find(&pins).Error)
	require.Len(t, pins, 1, "stefan's two pins are one")
	assert.Equal(t, ownStefan.ID, pins[0].FaceGroupID)

	var hidden []models.HiddenFaceGroup
	require.NoError(t, db.Find(&hidden).Error)
	require.Len(t, hidden, 1)
	assert.Equal(t, ownStefan.ID, hidden[0].FaceGroupID, "dagmar still has Stefan hidden")

	var rejections []models.FaceRejection
	require.NoError(t, db.Find(&rejections).Error)
	require.Len(t, rejections, 1)
	assert.Equal(t, ownStefan.ID, rejections[0].FaceGroupID)

	db.Model(&models.FaceGroupLink{}).Count(&count)
	assert.Zero(t, count, "links are not needed any more")

	again, err := models.SyncFaceGroupOwners(db)
	require.NoError(t, err)
	assert.Equal(t, 0, again)
}
