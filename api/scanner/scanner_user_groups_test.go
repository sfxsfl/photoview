package scanner_test

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner"
	"github.com/photoview/photoview/api/scanner/scanner_cache"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A group that can see a top-level album must see the sub-albums the scanner
// finds below it, including ones that didn't exist when the group got it.
func TestScanGivesSubAlbumsTheParentsGroups(t *testing.T) {
	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)

	pass := "1234"
	owner, err := models.RegisterUser(db, "owner", &pass, true)
	require.NoError(t, err)
	member, err := models.RegisterUser(db, "member", &pass, false)
	require.NoError(t, err)

	root, err := scanner.NewRootAlbum(db, "./test_media", owner)
	require.NoError(t, err)

	group := models.UserGroup{Name: "family"}
	require.NoError(t, db.Create(&group).Error)
	require.NoError(t, db.Model(&group).Association("Members").Append(member))
	require.NoError(t, models.AddAlbumTreeToGroup(db, group.ID, root))

	scannedAlbums, scanErrs := scanner.FindAlbumsForUser(db, owner, scanner_cache.MakeAlbumCache())
	require.Empty(t, scanErrs)
	require.Greater(t, len(scannedAlbums), 1, "test_media must contain sub-albums")

	viewable, err := member.BrowsableAlbums(db)
	require.NoError(t, err)

	viewableIDs := make([]int, len(viewable))
	for i, a := range viewable {
		viewableIDs[i] = a.ID
	}
	for _, album := range scannedAlbums {
		assert.Contains(t, viewableIDs, album.ID, "member must see %s", album.Path)
	}

	// Scanning again must not add duplicates
	_, scanErrs = scanner.FindAlbumsForUser(db, owner, scanner_cache.MakeAlbumCache())
	require.Empty(t, scanErrs)

	var groupRows int64
	require.NoError(t, db.Table("user_group_albums").Where("user_group_id = ?", group.ID).Count(&groupRows).Error)
	assert.EqualValues(t, len(scannedAlbums), groupRows)

	// Viewing doesn't make the member an owner
	owns, err := member.OwnsAlbum(db, root)
	require.NoError(t, err)
	assert.False(t, owns)
}
