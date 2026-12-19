package actions

import (
	"path/filepath"
	"sort"
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// CanUploadToAlbum reports whether the user may add files to the album's folder:
// admins everywhere, other users (also the guest account) in folders they own.
func CanUploadToAlbum(db *gorm.DB, user *models.User, album *models.Album) (bool, error) {
	if user == nil {
		return false, nil
	}
	if user.Admin {
		return true, nil
	}
	return user.OwnsAlbum(db, album)
}

// AlbumOwners returns the users owning the album, whose scans pick up new files in it.
func AlbumOwners(db *gorm.DB, album *models.Album) ([]*models.User, error) {
	var owners []*models.User
	err := db.Where("id IN (SELECT user_id FROM user_albums WHERE album_id = ?)", album.ID).Find(&owners).Error
	return owners, err
}

// UploadFolder is a folder the user may upload into, with a readable path for choosing it.
type UploadFolder struct {
	Album *models.Album
	Label string
}

// UploadFolders lists the folders the user may upload into: their own folders,
// every folder for admins. Labels start at the top-level folder, e.g. "julian/Holiday".
func UploadFolders(db *gorm.DB, user *models.User) ([]*UploadFolder, error) {
	query := db.Model(&models.Album{})
	if !user.Admin {
		query = query.Where("id IN (SELECT album_id FROM user_albums WHERE user_id = ?)", user.ID)
	}

	var albums []*models.Album
	if err := query.Order("path").Find(&albums).Error; err != nil {
		return nil, err
	}

	inSet := make(map[int]bool, len(albums))
	for _, album := range albums {
		inSet[album.ID] = true
	}

	// Top-level folders of the set: their parent is not in it
	var roots []*models.Album
	for _, album := range albums {
		if album.ParentAlbumID == nil || !inSet[*album.ParentAlbumID] {
			roots = append(roots, album)
		}
	}
	// Longest path first, so nested roots win
	sort.Slice(roots, func(i, j int) bool { return len(roots[i].Path) > len(roots[j].Path) })

	folders := make([]*UploadFolder, 0, len(albums))
	for _, album := range albums {
		label := album.Title
		for _, root := range roots {
			if album.Path == root.Path || strings.HasPrefix(album.Path, root.Path+string(filepath.Separator)) {
				label = root.Title + filepath.ToSlash(strings.TrimPrefix(album.Path, root.Path))
				break
			}
		}
		folders = append(folders, &UploadFolder{Album: album, Label: label})
	}

	sort.SliceStable(folders, func(i, j int) bool {
		return strings.ToLower(folders[i].Label) < strings.ToLower(folders[j].Label)
	})
	return folders, nil
}
