package scanner_tasks_test

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/scanner_tasks"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSaveEXIFStoresTheDateTaken(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)

	file, err := filepath.Abs("../test_media/library/lilac_lilac_bush_lilac.jpg")
	require.NoError(t, err)

	album := models.Album{Title: "library", Path: filepath.Dir(file)}
	require.NoError(t, db.Save(&album).Error)

	// a new media starts with the date of its file, e.g. when it was copied
	copied := time.Date(2026, 12, 19, 13, 0, 0, 0, time.UTC)
	media := models.Media{Title: "lilac", Path: file, AlbumID: album.ID, DateShot: copied, Type: models.MediaTypePhoto}
	require.NoError(t, db.Save(&media).Error)

	require.NoError(t, scanner_tasks.SaveEXIF(db, &media))

	var stored models.Media
	require.NoError(t, db.Preload("Exif").First(&stored, media.ID).Error)
	require.NotNil(t, stored.Exif)
	require.NotNil(t, stored.Exif.DateShot)

	assert.True(t, stored.Exif.DateShot.Before(copied), "the photo was taken before it was copied")
	assert.True(t, stored.DateShot.Equal(*stored.Exif.DateShot),
		"media date %v should be the EXIF date %v", stored.DateShot, *stored.Exif.DateShot)
}

func TestRefreshEXIFOnce(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)

	file, err := filepath.Abs("../test_media/library/lilac_lilac_bush_lilac.jpg")
	require.NoError(t, err)

	album := models.Album{Title: "library", Path: filepath.Dir(file)}
	require.NoError(t, db.Save(&album).Error)

	// scanned while reading EXIF data failed: no EXIF data, the file's date
	copied := time.Date(2026, 12, 19, 13, 0, 0, 0, time.UTC)
	media := models.Media{Title: "lilac", Path: file, AlbumID: album.ID, DateShot: copied, Type: models.MediaTypePhoto}
	require.NoError(t, db.Save(&media).Error)
	_, err = models.GetSiteInfo(db)
	require.NoError(t, err)

	scanner_tasks.RefreshEXIFOnce(db)

	var stored models.Media
	require.NoError(t, db.Preload("Exif").First(&stored, media.ID).Error)
	require.NotNil(t, stored.Exif)
	require.NotNil(t, stored.Exif.DateShot)
	assert.True(t, stored.DateShot.Equal(*stored.Exif.DateShot))
	assert.True(t, stored.DateShot.Before(copied))

	// once: a date changed afterwards stays
	require.NoError(t, db.Model(&stored).Update("date_shot", copied).Error)
	scanner_tasks.RefreshEXIFOnce(db)
	require.NoError(t, db.First(&stored, media.ID).Error)
	assert.True(t, stored.DateShot.Equal(copied), "the EXIF data is read again only once")

	// with EXIF data stored already, it is updated in place
	exifID := *stored.ExifID
	require.NoError(t, scanner_tasks.RefreshEXIF(db, &stored))
	require.NoError(t, db.First(&stored, media.ID).Error)
	assert.Equal(t, exifID, *stored.ExifID)
	assert.False(t, stored.DateShot.Equal(copied))
}
