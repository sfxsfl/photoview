package scanner_tasks_test

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/scanner_tasks"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMain(m *testing.M) {
	test_utils.IntegrationTestRun(m)
}

func TestUpdateChecksum(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	file := filepath.Join(t.TempDir(), "photo.jpg")
	require.NoError(t, os.WriteFile(file, []byte("hello"), 0644))

	album := models.Album{Title: "album", Path: filepath.Dir(file)}
	require.NoError(t, db.Save(&album).Error)
	media := models.Media{Title: "photo", Path: file, AlbumID: album.ID, DateShot: time.Now()}
	require.NoError(t, db.Save(&media).Error)

	load := func() models.Media {
		var m models.Media
		require.NoError(t, db.First(&m, media.ID).Error)
		return m
	}

	// sha256("hello")
	const helloSum = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"

	require.NoError(t, scanner_tasks.UpdateChecksum(db, &media))
	stored := load()
	require.NotNil(t, stored.Checksum)
	assert.Equal(t, helloSum, *stored.Checksum)
	assert.EqualValues(t, 5, *stored.FileSize)

	t.Run("an unchanged file is not read again", func(t *testing.T) {
		require.NoError(t, db.Model(&media).Update("checksum", "not-recomputed").Error)
		m := load()
		require.NoError(t, scanner_tasks.UpdateChecksum(db, &m))
		assert.Equal(t, "not-recomputed", *load().Checksum)
	})

	t.Run("a changed file gets a new checksum", func(t *testing.T) {
		require.NoError(t, os.WriteFile(file, []byte("hello world"), 0644))
		later := time.Now().Add(time.Minute)
		require.NoError(t, os.Chtimes(file, later, later))

		m := load()
		require.NoError(t, scanner_tasks.UpdateChecksum(db, &m))
		stored := load()
		// sha256("hello world")
		assert.Equal(t, "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9", *stored.Checksum)
		assert.EqualValues(t, 11, *stored.FileSize)
	})

	t.Run("a missing file is an error", func(t *testing.T) {
		m := load()
		m.Path = filepath.Join(t.TempDir(), "gone.jpg")
		assert.Error(t, scanner_tasks.UpdateChecksum(db, &m))
	})
}
