package database_test

import (
	"testing"
	"time"

	"github.com/photoview/photoview/api/database"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestApplyExifDates(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	album := models.Album{Title: "a", Path: "/a"}
	require.NoError(t, db.Create(&album).Error)

	copied := time.Date(2026, 12, 19, 13, 0, 0, 0, time.UTC)
	taken := time.Date(2012, 7, 14, 10, 30, 0, 0, time.UTC)

	withDate := models.MediaEXIF{DateShot: &taken}
	withoutDate := models.MediaEXIF{}
	require.NoError(t, db.Create(&withDate).Error)
	require.NoError(t, db.Create(&withoutDate).Error)

	media := []models.Media{
		// kept the date of the file it was copied to
		{Title: "1.jpg", Path: "/a/1.jpg", AlbumID: album.ID, DateShot: copied, ExifID: &withDate.ID},
		// EXIF without a date: the file date stays
		{Title: "2.jpg", Path: "/a/2.jpg", AlbumID: album.ID, DateShot: copied, ExifID: &withoutDate.ID},
		// no EXIF at all
		{Title: "3.jpg", Path: "/a/3.jpg", AlbumID: album.ID, DateShot: copied},
	}
	require.NoError(t, db.Create(&media).Error)

	corrected, err := database.ApplyExifDates(db)
	require.NoError(t, err)
	assert.EqualValues(t, 1, corrected)

	dates := map[string]time.Time{}
	var stored []models.Media
	require.NoError(t, db.Find(&stored).Error)
	for _, m := range stored {
		dates[m.Title] = m.DateShot.UTC()
	}
	assert.Equal(t, taken, dates["1.jpg"])
	assert.Equal(t, copied, dates["2.jpg"])
	assert.Equal(t, copied, dates["3.jpg"])

	// a second run has nothing left to do
	corrected, err = database.ApplyExifDates(db)
	require.NoError(t, err)
	assert.EqualValues(t, 0, corrected)
}
