package database_test

import (
	"testing"

	"github.com/photoview/photoview/api/database"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRemoveDuplicateImageFaces(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	album := models.Album{Title: "a", Path: "/a"}
	require.NoError(t, db.Create(&album).Error)
	media := []models.Media{{Path: "/a/1.jpg", AlbumID: album.ID}, {Path: "/a/2.jpg", AlbumID: album.ID}}
	require.NoError(t, db.Create(&media).Error)

	alicia, other := "Alicia", "Other"
	groups := []models.FaceGroup{{Label: &alicia}, {Label: &other}, {}}
	require.NoError(t, db.Create(&groups).Error)

	left := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}
	leftAgain := models.FaceRectangle{MinX: 0.105, MaxX: 0.2, MinY: 0.1, MaxY: 0.195}
	right := models.FaceRectangle{MinX: 0.6, MaxX: 0.7, MinY: 0.1, MaxY: 0.2}

	faces := []models.ImageFace{
		// photo 1: the user moved the left face to "Other"; a later scan found it again for Alicia
		{FaceGroupID: groups[1].ID, MediaID: media[0].ID, Rectangle: left},
		{FaceGroupID: groups[0].ID, MediaID: media[0].ID, Rectangle: right},
		{FaceGroupID: groups[0].ID, MediaID: media[0].ID, Rectangle: leftAgain},
		{FaceGroupID: groups[0].ID, MediaID: media[0].ID, Rectangle: right},
		// photo 2: the same box as on photo 1 is a different face
		{FaceGroupID: groups[2].ID, MediaID: media[1].ID, Rectangle: left},
		{FaceGroupID: groups[2].ID, MediaID: media[1].ID, Rectangle: left},
	}
	require.NoError(t, db.Create(&faces).Error)

	removed, err := database.RemoveDuplicateImageFaces(db)
	require.NoError(t, err)
	assert.Equal(t, 3, removed)

	var remaining []models.ImageFace
	require.NoError(t, db.Order("id").Find(&remaining).Error)
	ids := []int{}
	for _, f := range remaining {
		ids = append(ids, f.ID)
	}
	assert.Equal(t, []int{faces[0].ID, faces[1].ID, faces[4].ID}, ids)

	var groupCount int64
	require.NoError(t, db.Model(&models.FaceGroup{}).Count(&groupCount).Error)
	assert.Equal(t, int64(3), groupCount, "every person still has a face")

	removed, err = database.RemoveDuplicateImageFaces(db)
	require.NoError(t, err)
	assert.Equal(t, 0, removed, "running it again changes nothing")
}
