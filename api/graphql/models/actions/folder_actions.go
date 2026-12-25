package actions

import (
	"os"
	"path"
	"sort"
	"strconv"
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/utils"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

var (
	ErrFolderNotAllowed = errors.New("you may not open this folder")
	ErrFolderNotFound   = errors.New("folder not found")
	ErrFolderProtected  = errors.New("this folder holds the folder of a user or a group and can't be excluded")
)

// folderAccess is what decides which folders a user may see and change in
// the folder explorer: an admin every folder below the top-level albums, a
// user the folders of the albums they own and those of their groups, and the
// folders below them, excluded ones included.
type folderAccess struct {
	db    *gorm.DB
	user  *models.User
	roots []*models.Album
}

func newFolderAccess(db *gorm.DB, user *models.User) (*folderAccess, error) {
	var roots []*models.Album
	query := db.Order("path")
	if user.Admin {
		query = query.Where("parent_album_id IS NULL")
	} else {
		browsable := models.BrowsableAlbumIDs(db, user.ID)
		query = query.Where("id IN (?)", browsable).
			Where("parent_album_id IS NULL OR parent_album_id NOT IN (?)", browsable)
	}
	if err := query.Find(&roots).Error; err != nil {
		return nil, err
	}
	return &folderAccess{db: db, user: user, roots: roots}, nil
}

// allowed tells whether the user may see and change the folder.
func (a *folderAccess) allowed(folder string) bool {
	for _, root := range a.roots {
		if models.IsPathInside(folder, root.Path) {
			return true
		}
	}
	return false
}

// protectedRoots are the folders of users and groups, see
// models.Folder.Protected: excluding one would remove its album, and with it
// the user's or the group's folder setting itself.
func protectedRoots(db *gorm.DB) ([]string, error) {
	var paths []string
	err := db.Raw(`
		SELECT albums.path FROM albums WHERE albums.parent_album_id IS NULL
		UNION
		SELECT albums.path FROM albums JOIN user_albums ON user_albums.album_id = albums.id
			WHERE NOT EXISTS (SELECT 1 FROM user_albums parent
				WHERE parent.user_id = user_albums.user_id AND parent.album_id = albums.parent_album_id)
		UNION
		SELECT albums.path FROM albums JOIN user_group_albums ON user_group_albums.album_id = albums.id
			WHERE NOT EXISTS (SELECT 1 FROM user_group_albums parent
				WHERE parent.user_group_id = user_group_albums.user_group_id AND parent.album_id = albums.parent_album_id)`).
		Scan(&paths).Error
	return paths, err
}

func isProtected(folder string, roots []string) bool {
	for _, root := range roots {
		if models.IsPathInside(root, folder) {
			return true
		}
	}
	return false
}

// folderEntries describes the given folders for the explorer.
func folderEntries(db *gorm.DB, folders []string, canEdit bool) ([]*models.Folder, error) {
	settings, err := models.LoadFolderSettings(db)
	if err != nil {
		return nil, err
	}
	protected, err := protectedRoots(db)
	if err != nil {
		return nil, err
	}

	albumIDs := map[string]int{}
	if len(folders) > 0 {
		hashes := make([]string, len(folders))
		for i, f := range folders {
			hashes[i] = models.MD5Hash(f)
		}
		var albums []models.Album
		if err := db.Select("id", "path").Where("path_hash IN (?)", hashes).Find(&albums).Error; err != nil {
			return nil, err
		}
		for _, album := range albums {
			albumIDs[album.Path] = album.ID
		}
	}

	entries := make([]*models.Folder, len(folders))
	for i, folder := range folders {
		entry := &models.Folder{
			Path:          folder,
			Name:          path.Base(folder),
			EffectiveMode: settings.Mode(folder),
			CanEdit:       canEdit,
			Protected:     isProtected(folder, protected),
		}
		if mode, ok := settings[folder]; ok {
			entry.Mode = &mode
		}
		if id, ok := albumIDs[folder]; ok {
			entry.AlbumID = &id
		}
		entry.HasSubfolders, entry.FileCount = readFolder(folder)
		entries[i] = entry
	}
	return entries, nil
}

// readFolder tells whether the folder has visible subfolders, and how many
// visible files it holds directly.
func readFolder(folder string) (hasSubfolders bool, files int) {
	items, err := os.ReadDir(folder)
	if err != nil {
		return false, 0
	}
	for _, item := range items {
		if strings.HasPrefix(item.Name(), ".") {
			continue
		}
		if isDir(path.Join(folder, item.Name()), item) {
			hasSubfolders = true
		} else {
			files++
		}
	}
	return hasSubfolders, files
}

func isDir(p string, item os.DirEntry) bool {
	if item.IsDir() {
		return true
	}
	if item.Type()&os.ModeSymlink != 0 {
		isLink, err := utils.IsDirSymlink(p)
		return err == nil && isLink
	}
	return false
}

// FolderRoots are the top folders of the user's explorer.
func FolderRoots(db *gorm.DB, user *models.User) ([]*models.Folder, error) {
	access, err := newFolderAccess(db, user)
	if err != nil {
		return nil, err
	}
	folders := make([]string, 0, len(access.roots))
	for _, root := range access.roots {
		// a folder below another root is reached through that one
		nested := false
		for _, other := range access.roots {
			if other.Path != root.Path && models.IsPathInside(root.Path, other.Path) {
				nested = true
				break
			}
		}
		if !nested {
			folders = append(folders, path.Clean(root.Path))
		}
	}
	return folderEntries(db, folders, true)
}

// FolderChildren are the subfolders of the folder, sorted by name.
func FolderChildren(db *gorm.DB, user *models.User, folder string) ([]*models.Folder, error) {
	folder = path.Clean(folder)
	access, err := newFolderAccess(db, user)
	if err != nil {
		return nil, err
	}
	if !access.allowed(folder) {
		return nil, ErrFolderNotAllowed
	}

	items, err := os.ReadDir(folder)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, ErrFolderNotFound
		}
		return nil, errors.Wrapf(err, "read folder %s", folder)
	}
	var folders []string
	for _, item := range items {
		p := path.Join(folder, item.Name())
		if strings.HasPrefix(item.Name(), ".") || !isDir(p, item) {
			continue
		}
		folders = append(folders, p)
	}
	sort.Slice(folders, func(i, j int) bool {
		return strings.ToLower(folders[i]) < strings.ToLower(folders[j])
	})
	return folderEntries(db, folders, true)
}

// FolderModeResult is what changing a folder's mode did.
type FolderModeResult struct {
	Folder *models.Folder
	// NeedsScan is set when photos come back into Photoview, which the
	// scanner has to find again
	NeedsScan bool
	// DetectFaces are the photos face recognition takes in again
	DetectFaces []*models.Media
}

// SetFolderMode sets what Photoview does with the folder, or with nil lets it
// do what its parent does. Excluding a folder removes it and all below from
// Photoview at once: its photos, and their faces, favorites and shares; the
// files stay on the disk. Leaving it out of face recognition removes the
// faces found in its photos.
func SetFolderMode(db *gorm.DB, user *models.User, folder string, mode *models.FolderMode) (*FolderModeResult, error) {
	folder = path.Clean(folder)
	access, err := newFolderAccess(db, user)
	if err != nil {
		return nil, err
	}
	if !access.allowed(folder) {
		return nil, ErrFolderNotAllowed
	}
	if info, err := os.Stat(folder); err != nil || !info.IsDir() {
		return nil, ErrFolderNotFound
	}
	if mode != nil && !mode.IsValid() {
		return nil, errors.Errorf("invalid folder mode %q", *mode)
	}
	if mode != nil && *mode == models.FolderModeExclude {
		protected, err := protectedRoots(db)
		if err != nil {
			return nil, err
		}
		if isProtected(folder, protected) {
			return nil, ErrFolderProtected
		}
	}

	before, err := models.LoadFolderSettings(db)
	if err != nil {
		return nil, err
	}

	result := &FolderModeResult{}
	var removedAlbumIDs []int
	err = db.Transaction(func(tx *gorm.DB) error {
		hash := models.MD5Hash(folder)
		if err := tx.Where("path_hash = ?", hash).Delete(&models.FolderSetting{}).Error; err != nil {
			return err
		}
		if mode != nil {
			if err := tx.Create(&models.FolderSetting{Path: folder, PathHash: hash, Mode: *mode}).Error; err != nil {
				return err
			}
		}

		after, err := models.LoadFolderSettings(tx)
		if err != nil {
			return err
		}

		albums, err := albumsInFolder(tx, folder)
		if err != nil {
			return err
		}

		var noFaces []int
		var facesBack []int
		for _, album := range albums {
			switch {
			case after.Excluded(album.Path):
				removedAlbumIDs = append(removedAlbumIDs, album.ID)
			case after.FacesExcluded(album.Path):
				noFaces = append(noFaces, album.ID)
			case before.FacesExcluded(album.Path):
				facesBack = append(facesBack, album.ID)
			}
		}

		if err := removeFacesOfAlbums(tx, noFaces); err != nil {
			return err
		}
		if err := deleteAlbums(tx, removedAlbumIDs); err != nil {
			return err
		}
		if len(noFaces) > 0 || len(removedAlbumIDs) > 0 {
			if err := models.DeleteEmptyFaceGroups(tx); err != nil {
				return err
			}
		}

		for start := 0; start < len(facesBack); start += 500 {
			ids := facesBack[start:min(start+500, len(facesBack))]
			var media []*models.Media
			if err := tx.Where("album_id IN (?) AND type = ?", ids, models.MediaTypePhoto).Find(&media).Error; err != nil {
				return err
			}
			result.DetectFaces = append(result.DetectFaces, media...)
		}

		// an excluded folder that comes back, or one below it, is found by
		// the scanner again
		result.NeedsScan = before.Excluded(folder) && !after.Excluded(folder)
		return nil
	})
	if err != nil {
		return nil, err
	}

	for _, id := range removedAlbumIDs {
		cachePath := path.Join(utils.MediaCachePath(), strconv.Itoa(id))
		_ = os.RemoveAll(cachePath)
	}

	entries, err := folderEntries(db, []string{folder}, true)
	if err != nil {
		return nil, err
	}
	result.Folder = entries[0]
	return result, nil
}

// albumsInFolder are the album of the folder and all albums below it.
func albumsInFolder(tx *gorm.DB, folder string) ([]*models.Album, error) {
	var album models.Album
	err := tx.Where("path_hash = ?", models.MD5Hash(folder)).First(&album).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return album.GetChildren(tx, nil) // includes the album itself
}

// removeFacesOfAlbums deletes the faces found in the albums' photos, and what
// the users said about them.
func removeFacesOfAlbums(tx *gorm.DB, albumIDs []int) error {
	for start := 0; start < len(albumIDs); start += 500 {
		ids := albumIDs[start:min(start+500, len(albumIDs))]
		media := tx.Model(&models.Media{}).Select("id").Where("album_id IN (?)", ids)
		faces := tx.Model(&models.ImageFace{}).Select("id").Where("media_id IN (?)", media)
		if err := tx.Where("image_face_id IN (?)", faces).Delete(&models.FaceRejection{}).Error; err != nil {
			return err
		}
		if err := tx.Where("media_id IN (?)", media).Delete(&models.ImageFace{}).Error; err != nil {
			return err
		}
	}
	return nil
}

// deleteAlbums removes the albums from Photoview, the same way the scanner
// removes the albums of folders that are gone.
func deleteAlbums(tx *gorm.DB, albumIDs []int) error {
	for start := 0; start < len(albumIDs); start += 500 {
		ids := albumIDs[start:min(start+500, len(albumIDs))]
		if err := removeFacesOfAlbums(tx, ids); err != nil {
			return err
		}
		if err := tx.Where("album_id IN (?)", ids).Delete(&models.UserAlbums{}).Error; err != nil {
			return err
		}
		if err := tx.Where("id IN (?)", ids).Delete(&models.Album{}).Error; err != nil {
			return err
		}
	}
	return nil
}
