package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// The actions for photos the user marked in a gallery: what they may do with
// all of them, and doing it for all of them at once.

// albumRights remembers what the user may do in each album, so a selection
// of many photos from few albums asks the database only once per album.
type albumRights struct {
	db    *gorm.DB
	user  *models.User
	owned map[int]bool
}

func newAlbumRights(db *gorm.DB, user *models.User) *albumRights {
	return &albumRights{db: db, user: user, owned: map[int]bool{}}
}

func (r *albumRights) owns(album *models.Album) (bool, error) {
	if owns, ok := r.owned[album.ID]; ok {
		return owns, nil
	}
	owns, err := r.user.OwnsAlbum(r.db, album)
	if err != nil {
		return false, err
	}
	r.owned[album.ID] = owns
	return owns, nil
}

// canChange tells whether the user may change the files of the album's
// folder: admins everywhere, other users in their own folders, as for uploads.
func (r *albumRights) canChange(album *models.Album) (bool, error) {
	if r.user.Admin {
		return true, nil
	}
	return r.owns(album)
}

// viewableMedia loads the media of the ids that the user can see, with their albums.
func viewableMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
	var media []*models.Media
	if len(mediaIDs) == 0 {
		return media, nil
	}
	for start := 0; start < len(mediaIDs); start += 500 {
		ids := mediaIDs[start:min(start+500, len(mediaIDs))]
		var part []*models.Media
		query := models.WhereMediaViewable(db, db.Preload("Album"), user.ID).Where("media.id IN ?", ids)
		if err := query.Find(&part).Error; err != nil {
			return nil, err
		}
		media = append(media, part...)
	}
	return media, nil
}

// allViewableMedia is viewableMedia, failing if the user can't see one of them.
func allViewableMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
	media, err := viewableMedia(db, user, uniqueIDs(mediaIDs))
	if err != nil {
		return nil, err
	}
	if len(media) != len(uniqueIDs(mediaIDs)) {
		return nil, errors.New("media not found")
	}
	return media, nil
}

func uniqueIDs(ids []int) []int {
	seen := make(map[int]bool, len(ids))
	unique := make([]int, 0, len(ids))
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	return unique
}

// MediaSelectionInfo tells what the user may do with every one of the
// selected media they can see. Media they can't see are left out of it.
func MediaSelectionInfo(db *gorm.DB, user *models.User, mediaIDs []int) (*models.MediaSelectionInfo, error) {
	media, err := viewableMedia(db, user, uniqueIDs(mediaIDs))
	if err != nil {
		return nil, err
	}

	info := &models.MediaSelectionInfo{Count: len(media), Tags: []*models.TagCount{}}
	if len(media) == 0 {
		return info, nil
	}

	tags, err := SelectionTags(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}
	info.Tags = tags

	info.CanMove, info.CanShare, info.CanTrash, info.CanRestore = true, true, true, true
	// everybody gives their own tags to the photos they see
	info.CanTag = true
	rights := newAlbumRights(db, user)
	for _, m := range media {
		owns, err := rights.owns(&m.Album)
		if err != nil {
			return nil, err
		}
		canChange := user.Admin || owns

		info.CanMove = info.CanMove && canChange && !m.Trashed
		// see CanManageMediaShares
		info.CanShare = info.CanShare && canChange && !m.Trashed
		// see TrashMedia: the owners of the folders and admins
		info.CanTrash = info.CanTrash && canChange && !m.Trashed
		info.CanRestore = info.CanRestore && canChange && m.Trashed
	}
	return info, nil
}

// FavoriteMediaList marks or unmarks the media as favorites of the user.
// The user must be able to see all of them; otherwise nothing changes.
func FavoriteMediaList(db *gorm.DB, user *models.User, mediaIDs []int, favorite bool) ([]*models.Media, error) {
	media, err := allViewableMedia(db, user, mediaIDs)
	if err != nil {
		return nil, err
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		for _, m := range media {
			if _, err := user.FavoriteMedia(tx, m.ID, favorite); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return media, nil
}

// RestoreMedia takes the given media out of the trash. Like TrashMedia, the
// user must own the folders of all of them, or be an admin; otherwise nothing
// is restored.
func RestoreMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
	mediaIDs = uniqueIDs(mediaIDs)
	if len(mediaIDs) == 0 {
		return []*models.Media{}, nil
	}

	var media []*models.Media
	if err := db.Preload("Album").Where("id IN ?", mediaIDs).Find(&media).Error; err != nil {
		return nil, err
	}
	if len(media) != len(mediaIDs) {
		return nil, errors.New("media not found")
	}

	rights := newAlbumRights(db, user)
	for _, m := range media {
		may, err := rights.canChange(&m.Album)
		if err != nil {
			return nil, err
		}
		if !may {
			return nil, errors.Errorf("%q is in a folder you don't own, nothing was restored", m.Path)
		}
	}

	if err := db.Model(&models.Media{}).Where("id IN ?", mediaIDs).Update("trashed", false).Error; err != nil {
		return nil, err
	}
	for _, m := range media {
		m.Trashed = false
	}
	return media, nil
}

// ShareMediaList shares each of the media with a group or user, see
// ShareMedia. The user must be allowed to share all of them; otherwise
// nothing is shared. It returns how many media are shared with the target.
func ShareMediaList(db *gorm.DB, user *models.User, mediaIDs []int, target ShareTarget) (int, error) {
	mediaIDs = uniqueIDs(mediaIDs)
	err := db.Transaction(func(tx *gorm.DB) error {
		for _, id := range mediaIDs {
			if _, err := ShareMedia(tx, user, id, target); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(mediaIDs), nil
}
