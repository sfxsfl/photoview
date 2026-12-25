package scanner_test

import (
	"path"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner"
	"github.com/photoview/photoview/api/scanner/scanner_cache"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A folder excluded in the folder explorer, and all below it, gets no album.
func TestScanSkipsExcludedFolders(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)

	pass := "1234"
	owner, err := models.RegisterUser(db, "owner", &pass, true)
	require.NoError(t, err)
	root, err := scanner.NewRootAlbum(db, "./test_media", owner)
	require.NoError(t, err)

	all, scanErrs := scanner.FindAlbumsForUser(db, owner, scanner_cache.MakeAlbumCache())
	require.Empty(t, scanErrs)

	// a sub-album with photos of its own
	var excluded string
	for _, a := range all {
		if a.ParentAlbumID != nil && *a.ParentAlbumID == root.ID {
			excluded = a.Path
			break
		}
	}
	require.NotEmpty(t, excluded, "test_media must contain sub-albums")
	require.NoError(t, db.Create(&models.FolderSetting{
		Path: excluded, PathHash: models.MD5Hash(excluded), Mode: models.FolderModeExclude,
	}).Error)

	scanned, scanErrs := scanner.FindAlbumsForUser(db, owner, scanner_cache.MakeAlbumCache())
	require.Empty(t, scanErrs)
	assert.Less(t, len(scanned), len(all))
	for _, a := range scanned {
		assert.False(t, models.IsPathInside(a.Path, excluded), "%s is excluded", a.Path)
	}

	var left int64
	require.NoError(t, db.Model(&models.Album{}).Where("path = ?", path.Clean(excluded)).Count(&left).Error)
	assert.Zero(t, left, "the scan removes the album of the excluded folder")
}
