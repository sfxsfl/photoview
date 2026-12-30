package actions

import (
	"os"
	"path"
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// PublicFolderName is the folder of a group that its members share their own
// photos in.
const PublicFolderName = "Public"

var (
	ErrPublishNotOwnPerson   = errors.New("you have no photos of your own of this person to share")
	ErrPublishNotGroupPerson = errors.New("you can only share photos with a group you are a member of")
	ErrPublishGroupNoFolder  = errors.New("the group has no folder to put a Public folder in")
	ErrPublishNotPersonPhoto = errors.New("a photo to share does not show the person, or is not yours to share")
	ErrUnpublishNotYours     = errors.New("only who shared a photo can take it back")
	ErrUnpublishOriginGone   = errors.New("the folder the photo came from no longer exists")
)

// PublishPersons checks that the user may share their own photos of the
// person with the group: the user sees the person and is a member of the
// group. It returns both.
func PublishPersons(db *gorm.DB, user *models.User, personID, groupID int) (person *models.FaceGroup, group *models.UserGroup, err error) {
	var persons []*models.FaceGroup
	if err := db.Where("id = ?", personID).
		Where("id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Find(&persons).Error; err != nil {
		return nil, nil, err
	}
	if len(persons) == 0 {
		return nil, nil, ErrPublishNotOwnPerson
	}
	var groups []*models.UserGroup
	if err := db.Where("id = ?", groupID).
		Where("id IN (?)", db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)).
		Find(&groups).Error; err != nil {
		return nil, nil, err
	}
	if len(groups) == 0 {
		return nil, nil, ErrPublishNotGroupPerson
	}
	return persons[0], groups[0], nil
}

// PublishCandidates returns the photos that show the person, lie in folders
// the user owns and are not in a folder of the group yet, newest first: those
// the user may share with the group.
func PublishCandidates(db *gorm.DB, user *models.User, person *models.FaceGroup, group *models.UserGroup) ([]*models.Media, error) {
	var media []*models.Media
	err := db.Preload("Album").
		Where("media.id IN (?)", db.Model(&models.ImageFace{}).Select("media_id").Where("face_group_id = ?", person.ID)).
		Where("media.album_id IN (?)", db.Table("user_albums").Select("album_id").Where("user_id = ?", user.ID)).
		Where("media.album_id NOT IN (?)", db.Table("user_group_albums").Select("album_id").Where("user_group_id = ?", group.ID)).
		Where("media.trashed = ?", false).
		Order("media.date_shot DESC").Order("media.id DESC").
		Find(&media).Error
	return media, err
}

// ShareGroups returns the groups the user may share their own photos of the
// person with: groups they are a member of, with a folder, that do not have
// all of these photos yet.
func ShareGroups(db *gorm.DB, user *models.User, person *models.FaceGroup) ([]*models.UserGroup, error) {
	var groups []*models.UserGroup
	if err := db.
		Where("id IN (?)", db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)).
		Where("id IN (?)", db.Table("user_group_albums").Select("user_group_id")).
		Order("name").
		Find(&groups).Error; err != nil {
		return nil, err
	}
	result := []*models.UserGroup{}
	for _, g := range groups {
		media, err := PublishCandidates(db, user, person, g)
		if err != nil {
			return nil, err
		}
		if len(media) > 0 {
			result = append(result, g)
		}
	}
	return result, nil
}

// GroupRootAlbum returns the group's first folder, by path: the one its
// Public folder is in.
func GroupRootAlbum(db *gorm.DB, group *models.UserGroup) (*models.Album, error) {
	groupAlbums := db.Table("user_group_albums").Select("album_id").Where("user_group_id = ?", group.ID)
	var roots []*models.Album
	if err := db.Where("id IN (?)", groupAlbums).
		Where("parent_album_id IS NULL OR parent_album_id NOT IN (?)", groupAlbums).
		Find(&roots).Error; err != nil {
		return nil, err
	}
	if len(roots) == 0 {
		return nil, ErrPublishGroupNoFolder
	}
	sort.Slice(roots, func(i, j int) bool { return roots[i].Path < roots[j].Path })
	return roots[0], nil
}

// PublicAlbum returns the Public folder of the group, made when there is
// none: in the group's first folder, owned like it.
func PublicAlbum(db *gorm.DB, group *models.UserGroup) (*models.Album, error) {
	root, err := GroupRootAlbum(db, group)
	if err != nil {
		return nil, err
	}

	publicPath := path.Join(root.Path, PublicFolderName)
	if err := os.MkdirAll(publicPath, 0o775); err != nil {
		return nil, errors.Wrap(err, "make the Public folder")
	}

	var album models.Album
	err = db.Transaction(func(tx *gorm.DB) error {
		var found []models.Album
		if err := tx.Where("path_hash = ?", models.MD5Hash(publicPath)).Find(&found).Error; err != nil {
			return err
		}
		if len(found) > 0 {
			album = found[0]
		} else {
			album = models.Album{Title: PublicFolderName, ParentAlbumID: &root.ID, Path: publicPath}
			if err := tx.Create(&album).Error; err != nil {
				return err
			}
			var owners []models.User
			if err := tx.Model(root).Association("Owners").Find(&owners); err != nil {
				return err
			}
			if len(owners) > 0 {
				if err := tx.Model(&album).Association("Owners").Append(owners); err != nil {
					return err
				}
			}
		}
		return models.InheritParentGroups(tx, &album)
	})
	if err != nil {
		return nil, err
	}
	return &album, nil
}

// PublishOutcome is what sharing the photos of a person did.
type PublishOutcome struct {
	Moved  int
	Failed []string
}

// PublishPersonMedia moves the user's photos of the person into the Public
// folder of the group, where all members see them. The person stays the
// same, it is one for everybody. The photos stay the user's: UnpublishMedia
// moves them back. Moving stops at the first photo that can't be moved.
func PublishPersonMedia(db *gorm.DB, user *models.User, personID, groupID int, mediaIDs []int) (*PublishOutcome, error) {
	person, group, err := PublishPersons(db, user, personID, groupID)
	if err != nil {
		return nil, err
	}
	candidates, err := PublishCandidates(db, user, person, group)
	if err != nil {
		return nil, err
	}
	byID := make(map[int]*models.Media, len(candidates))
	for _, m := range candidates {
		byID[m.ID] = m
	}
	var media []*models.Media
	for _, id := range mediaIDs {
		m, ok := byID[id]
		if !ok {
			return nil, ErrPublishNotPersonPhoto
		}
		media = append(media, m)
	}

	public, err := PublicAlbum(db, group)
	if err != nil {
		return nil, err
	}

	outcome := &PublishOutcome{Failed: []string{}}
	for _, m := range media {
		if m.AlbumID == public.ID {
			continue
		}
		origin := path.Dir(m.Path)
		if _, err := moveMediaFiles(db, m, public); err != nil {
			log.Warn(nil, "Could not share media", "media", m.Path, "target", public.Path, "error", err)
			outcome.Failed = append(outcome.Failed, m.Title+": "+err.Error())
			break
		}
		err := db.Transaction(func(tx *gorm.DB) error {
			if err := tx.Where("media_id = ?", m.ID).Delete(&models.PublishedMedia{}).Error; err != nil {
				return err
			}
			return tx.Create(&models.PublishedMedia{
				MediaID:           m.ID,
				UserID:            user.ID,
				UserGroupID:       group.ID,
				OriginPath:        origin,
				OriginFaceGroupID: &person.ID,
				FaceGroupID:       &person.ID,
			}).Error
		})
		if err != nil {
			return nil, err
		}
		outcome.Moved++
	}

	if outcome.Moved > 0 {
		if err := afterMediaMoved(db); err != nil {
			return nil, err
		}
	}
	return outcome, nil
}

// UnpublishMedia moves photos the user shared back into the folders they
// came from. Nothing is moved if one of them is not the user's to take back.
func UnpublishMedia(db *gorm.DB, user *models.User, mediaIDs []int) (*models.MoveMediaResult, error) {
	result := &models.MoveMediaResult{Moved: []*models.Media{}, Failed: []string{}}
	var pubs []models.PublishedMedia
	if err := db.Where("media_id IN (?)", mediaIDs).Find(&pubs).Error; err != nil {
		return nil, err
	}
	if len(pubs) != len(mediaIDs) {
		return nil, ErrUnpublishNotYours
	}
	for _, p := range pubs {
		if p.UserID != user.ID {
			return nil, ErrUnpublishNotYours
		}
	}

	for _, p := range pubs {
		var m models.Media
		if err := db.Preload("Album").First(&m, p.MediaID).Error; err != nil {
			return nil, err
		}
		var origin models.Album
		if err := db.Where("path_hash = ?", models.MD5Hash(p.OriginPath)).First(&origin).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				result.Failed = append(result.Failed, m.Title+": "+ErrUnpublishOriginGone.Error())
				break
			}
			return nil, err
		}
		if info, err := os.Stat(origin.Path); err != nil || !info.IsDir() {
			result.Failed = append(result.Failed, m.Title+": "+ErrUnpublishOriginGone.Error())
			break
		}
		renamed, err := moveMediaFiles(db, &m, &origin)
		if err != nil {
			log.Warn(nil, "Could not take shared media back", "media", m.Path, "target", origin.Path, "error", err)
			result.Failed = append(result.Failed, m.Title+": "+err.Error())
			break
		}
		if renamed {
			result.Renamed++
		}
		err = db.Transaction(func(tx *gorm.DB) error {
			return tx.Delete(&p).Error
		})
		if err != nil {
			return nil, err
		}
		result.Moved = append(result.Moved, &m)
	}

	if len(result.Moved) > 0 {
		if err := afterMediaMoved(db); err != nil {
			return nil, err
		}
	}
	return result, nil
}
