package models_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIsSystemFile(t *testing.T) {
	assert.True(t, models.IsSystemFile("/photos/2003/Thumbs.db"))
	assert.True(t, models.IsSystemFile("/photos/2003/THUMBS.DB"))
	assert.True(t, models.IsSystemFile("/photos/desktop.ini"))
	assert.False(t, models.IsSystemFile("/photos/2003/thumbs.db.jpg"))
	assert.False(t, models.IsSystemFile("/photos/2003/IMG_0001.jpg"))
}

func TestDeleteSystemFileMedia(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	s := newFamilySetup(t, db)
	thumbs := s.photo(t, db, &s.familyAlbum, "Thumbs.db")
	photo := s.photo(t, db, &s.familyAlbum, "IMG_0001.jpg")

	models.DeleteSystemFileMedia(db)

	var left []int
	require.NoError(t, db.Model(&models.Media{}).Where("id IN (?)", []int{thumbs.ID, photo.ID}).Pluck("id", &left).Error)
	assert.Equal(t, []int{photo.ID}, left)
}
