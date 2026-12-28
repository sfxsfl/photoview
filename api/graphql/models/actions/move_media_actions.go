package actions

import (
	"fmt"
	"io"
	"os"
	"path"
	"strconv"
	"strings"
	"syscall"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/utils"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

var (
	ErrMoveTargetNotAllowed = errors.New("you may not move files into this folder")
	ErrMoveTargetMissing    = errors.New("the target folder no longer exists on disk")
)

// MoveMediaOutcome is what MoveMedia did. DetectFaces are the photos that
// came from a folder without face recognition into one with it.
type MoveMediaOutcome struct {
	Result      *models.MoveMediaResult
	DetectFaces []*models.Media
}

// MoveMedia moves the files of the given media on disk into the folder of
// the target album, together with the files that belong to them: the
// counterpart JPG of a RAW photo and sidecar files, i.e. files of the same
// folder named like the media file with another extension that Photoview
// doesn't show on their own. A file of the same name in the target folder is
// never overwritten: the moved files get a free name, e.g. "IMG_1 (2).jpg".
//
// The media keep their faces, favorites and shares; only their path and
// album change. The user must be allowed to change both the folders of all
// media and the target folder (admins everywhere, users in their own
// folders); otherwise nothing is moved. Moving stops at the first file that
// can't be moved; the media moved before it stay moved.
func MoveMedia(db *gorm.DB, user *models.User, mediaIDs []int, targetAlbumID int) (*MoveMediaOutcome, error) {
	var target models.Album
	if err := db.First(&target, targetAlbumID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("target album not found")
		}
		return nil, err
	}

	rights := newAlbumRights(db, user)
	if ok, err := rights.canChange(&target); err != nil {
		return nil, err
	} else if !ok {
		return nil, ErrMoveTargetNotAllowed
	}
	if info, err := os.Stat(target.Path); err != nil || !info.IsDir() {
		return nil, ErrMoveTargetMissing
	}

	media, err := allViewableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	for _, m := range media {
		if m.Trashed {
			return nil, errors.Errorf("%q is in the trash, nothing was moved", m.Title)
		}
		ok, err := rights.canChange(&m.Album)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, errors.Errorf("%q is in a folder you may not change, nothing was moved", m.Title)
		}
	}

	settings, err := models.LoadFolderSettings(db)
	if err != nil {
		return nil, err
	}
	targetNoFaces := settings.FacesExcluded(target.Path)

	outcome := &MoveMediaOutcome{Result: &models.MoveMediaResult{
		Moved:  []*models.Media{},
		Failed: []string{},
	}}
	facesRemoved := false

	for _, m := range media {
		if m.AlbumID == target.ID {
			continue
		}

		sourceNoFaces := settings.FacesExcluded(path.Dir(m.Path))
		renamed, err := moveMediaFiles(db, m, &target)
		if err != nil {
			log.Warn(nil, "Could not move media", "media", m.Path, "target", target.Path, "error", err)
			outcome.Result.Failed = append(outcome.Result.Failed, fmt.Sprintf("%s: %v", m.Title, err))
			break
		}
		if renamed {
			outcome.Result.Renamed++
		}
		outcome.Result.Moved = append(outcome.Result.Moved, m)

		if targetNoFaces && !sourceNoFaces {
			if err := removeFacesOfMedia(db, m.ID); err != nil {
				return nil, err
			}
			facesRemoved = true
		} else if sourceNoFaces && !targetNoFaces && m.Type == models.MediaTypePhoto {
			outcome.DetectFaces = append(outcome.DetectFaces, m)
		}
	}

	if facesRemoved {
		if err := models.DeleteEmptyFaceGroups(db); err != nil {
			return nil, err
		}
	}
	if len(outcome.Result.Moved) > 0 {
		moved := make([]int, len(outcome.Result.Moved))
		for i, m := range outcome.Result.Moved {
			moved[i] = m.ID
		}
		// moved by hand elsewhere, a shared photo is no longer one to take back
		if err := db.Where("media_id IN (?)", moved).Delete(&models.PublishedMedia{}).Error; err != nil {
			return nil, err
		}
		if err := afterMediaMoved(db); err != nil {
			return nil, err
		}
	}
	outcome.Result.FacesToDetect = len(outcome.DetectFaces)
	return outcome, nil
}

// afterMediaMoved gives the faces on photos that moved into a folder of
// another owner, e.g. from a user's own folder into one of a group, to a
// person of the new owner: the one of the same name, made when there is none.
func afterMediaMoved(db *gorm.DB) error {
	if _, err := models.SyncFaceGroupOwners(db); err != nil {
		return errors.Wrap(err, "give the faces of the moved photos to the persons of their new folder")
	}
	return nil
}

func removeFacesOfMedia(db *gorm.DB, mediaID int) error {
	return db.Transaction(func(tx *gorm.DB) error {
		faces := tx.Model(&models.ImageFace{}).Select("id").Where("media_id = ?", mediaID)
		if err := tx.Where("image_face_id IN (?)", faces).Delete(&models.FaceRejection{}).Error; err != nil {
			return err
		}
		return tx.Where("media_id = ?", mediaID).Delete(&models.ImageFace{}).Error
	})
}

// moveMediaFiles moves the file of the media and its companion files into
// the target album's folder, then updates the media and moves its cached
// images. It tells whether the files got another name.
func moveMediaFiles(db *gorm.DB, m *models.Media, target *models.Album) (renamed bool, err error) {
	if _, err := os.Stat(m.Path); err != nil {
		return false, errors.New("the file no longer exists")
	}

	dir, name := path.Split(m.Path)
	ext := path.Ext(name)
	base := strings.TrimSuffix(name, ext)

	companions, err := companionFiles(db, m)
	if err != nil {
		return false, err
	}

	// the first free name in the target folder, for the file and its companions
	newBase := base
	for n := 2; ; n++ {
		free := !exists(path.Join(target.Path, newBase+ext))
		for _, c := range companions {
			free = free && !exists(path.Join(target.Path, newBase+strings.TrimPrefix(c, base)))
		}
		if free {
			break
		}
		newBase = fmt.Sprintf("%s (%d)", base, n)
	}

	type move struct{ from, to string }
	moves := []move{{m.Path, path.Join(target.Path, newBase+ext)}}
	for _, c := range companions {
		moves = append(moves, move{path.Join(dir, c), path.Join(target.Path, newBase+strings.TrimPrefix(c, base))})
	}

	var done []move
	undo := func() {
		for i := len(done) - 1; i >= 0; i-- {
			if err := moveFile(done[i].to, done[i].from); err != nil {
				log.Error(nil, "Could not move file back", "file", done[i].to, "error", err)
			}
		}
	}
	for _, mv := range moves {
		if err := moveFile(mv.from, mv.to); err != nil {
			undo()
			return false, err
		}
		done = append(done, mv)
	}

	newPath := moves[0].to
	updates := map[string]any{
		"path":      newPath,
		"path_hash": models.MD5Hash(newPath),
		"album_id":  target.ID,
		"title":     path.Base(newPath),
	}
	var newSideCar *string
	if m.SideCarPath != nil {
		for _, mv := range moves[1:] {
			if mv.from == *m.SideCarPath {
				newSideCar = &mv.to
				updates["side_car_path"] = mv.to
			}
		}
	}
	if err := db.Model(&models.Media{}).Where("id = ?", m.ID).UpdateColumns(updates).Error; err != nil {
		undo()
		return false, errors.Wrap(err, "update media in database")
	}

	oldAlbumID := m.AlbumID
	m.Path, m.PathHash, m.AlbumID, m.Album, m.Title = newPath, models.MD5Hash(newPath), target.ID, *target, path.Base(newPath)
	if newSideCar != nil {
		m.SideCarPath = newSideCar
	}

	moveCachedImages(m.ID, oldAlbumID, target.ID)
	return newBase != base, nil
}

// companionFiles are the names of the files in the folder of the media that
// belong to it: named like its file with another extension (also several,
// as in IMG_1.CR2.xmp), and not shown by Photoview on their own.
func companionFiles(db *gorm.DB, m *models.Media) ([]string, error) {
	dir, name := path.Split(m.Path)
	base := strings.TrimSuffix(name, path.Ext(name))

	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}

	var candidates []string
	for _, item := range items {
		if item.IsDir() || item.Name() == name || !strings.HasPrefix(item.Name(), base+".") {
			continue
		}
		candidates = append(candidates, item.Name())
	}
	if len(candidates) == 0 {
		return nil, nil
	}

	hashes := make([]string, len(candidates))
	for i, c := range candidates {
		hashes[i] = models.MD5Hash(path.Join(dir, c))
	}
	var mediaPaths []string
	if err := db.Model(&models.Media{}).Where("path_hash IN ?", hashes).Pluck("path", &mediaPaths).Error; err != nil {
		return nil, err
	}
	isMedia := make(map[string]bool, len(mediaPaths))
	for _, p := range mediaPaths {
		isMedia[path.Base(p)] = true
	}

	var companions []string
	for _, c := range candidates {
		if !isMedia[c] {
			companions = append(companions, c)
		}
	}
	return companions, nil
}

func exists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}

// moveFile moves a file without ever overwriting another one, also across
// file systems, where it copies the file and removes the original.
func moveFile(from, to string) error {
	if exists(to) {
		return errors.Errorf("%s already exists", path.Base(to))
	}
	err := os.Rename(from, to)
	if err == nil {
		return nil
	}
	var linkErr *os.LinkError
	if !errors.As(err, &linkErr) || !errors.Is(linkErr.Err, syscall.EXDEV) {
		return err
	}

	src, err := os.Open(from)
	if err != nil {
		return err
	}
	defer src.Close()
	info, err := src.Stat()
	if err != nil {
		return err
	}
	dst, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_EXCL, info.Mode().Perm())
	if err != nil {
		return err
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		os.Remove(to)
		return err
	}
	if err := dst.Close(); err != nil {
		os.Remove(to)
		return err
	}
	os.Chtimes(to, info.ModTime(), info.ModTime())
	return os.Remove(from)
}

// moveCachedImages moves the thumbnail and high-res images of the media to
// the cache folder of its new album. If that fails, they are generated again
// the next time they are shown.
func moveCachedImages(mediaID, fromAlbumID, toAlbumID int) {
	from := path.Join(utils.MediaCachePath(), strconv.Itoa(fromAlbumID), strconv.Itoa(mediaID))
	if !exists(from) {
		return
	}
	toAlbum := path.Join(utils.MediaCachePath(), strconv.Itoa(toAlbumID))
	if err := os.MkdirAll(toAlbum, os.ModePerm); err != nil {
		log.Warn(nil, "Could not create cache folder", "folder", toAlbum, "error", err)
		return
	}
	to := path.Join(toAlbum, strconv.Itoa(mediaID))
	os.RemoveAll(to)
	if err := os.Rename(from, to); err != nil {
		log.Warn(nil, "Could not move cached images", "from", from, "to", to, "error", err)
		os.RemoveAll(from)
	}
}
