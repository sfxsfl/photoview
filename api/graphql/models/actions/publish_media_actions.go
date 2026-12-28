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
	ErrPublishNotOwnPerson   = errors.New("only the owner of the private photos can share them: this person is not of your own photos")
	ErrPublishNotGroupPerson = errors.New("the other person must be one of the photos of a group you are a member of")
	ErrPublishGroupNoFolder  = errors.New("the group has no folder to put a Public folder in")
	ErrPublishNotPersonPhoto = errors.New("a photo to share does not show the person, or is not yours to share")
	ErrUnpublishNotYours     = errors.New("only who shared a photo can take it back")
	ErrUnpublishOriginGone   = errors.New("the folder the photo came from no longer exists")
)

// PublishPersons checks that the user may share the photos of their own
// person source with the group of person target, and returns the group.
func PublishPersons(db *gorm.DB, user *models.User, sourceID, targetID int) (source, target *models.FaceGroup, group *models.UserGroup, err error) {
	source, target = &models.FaceGroup{}, &models.FaceGroup{}
	if err := db.First(source, sourceID).Error; err != nil {
		return nil, nil, nil, err
	}
	if err := db.First(target, targetID).Error; err != nil {
		return nil, nil, nil, err
	}
	if source.Scope() != (models.FaceScope{UserID: user.ID}) {
		return nil, nil, nil, ErrPublishNotOwnPerson
	}
	scope := target.Scope()
	if scope.UserGroupID == 0 {
		return nil, nil, nil, ErrPublishNotGroupPerson
	}
	if member, err := models.UserInScope(db, user.ID, scope); err != nil {
		return nil, nil, nil, err
	} else if !member {
		return nil, nil, nil, ErrPublishNotGroupPerson
	}
	group = &models.UserGroup{}
	if err := db.First(group, scope.UserGroupID).Error; err != nil {
		return nil, nil, nil, err
	}
	return source, target, group, nil
}

// PublishCandidates returns the photos that show the user's own person and
// lie in folders the user owns, newest first: those they may share.
func PublishCandidates(db *gorm.DB, user *models.User, source *models.FaceGroup) ([]*models.Media, error) {
	var media []*models.Media
	err := db.Preload("Album").
		Where("media.id IN (?)", db.Model(&models.ImageFace{}).Select("media_id").Where("face_group_id = ?", source.ID)).
		Where("media.album_id IN (?)", db.Table("user_albums").Select("album_id").Where("user_id = ?", user.ID)).
		Where("media.trashed = ?", false).
		Order("media.date_shot DESC").Order("media.id DESC").
		Find(&media).Error
	return media, err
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

// PublishPersonMedia moves the user's photos of their own person source into
// the Public folder of the group of person target, where all members see
// them, and gives the person's faces on them to target. The photos stay the
// user's: UnpublishMedia moves them back. Moving stops at the first photo
// that can't be moved.
func PublishPersonMedia(db *gorm.DB, user *models.User, sourceID, targetID int, mediaIDs []int) (*PublishOutcome, error) {
	source, target, group, err := PublishPersons(db, user, sourceID, targetID)
	if err != nil {
		return nil, err
	}
	candidates, err := PublishCandidates(db, user, source)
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
			if err := tx.Model(&models.ImageFace{}).
				Where("media_id = ? AND face_group_id = ?", m.ID, source.ID).
				Update("face_group_id", target.ID).Error; err != nil {
				return err
			}
			if err := tx.Where("media_id = ?", m.ID).Delete(&models.PublishedMedia{}).Error; err != nil {
				return err
			}
			return tx.Create(&models.PublishedMedia{
				MediaID:           m.ID,
				UserID:            user.ID,
				UserGroupID:       group.ID,
				OriginPath:        origin,
				OriginFaceGroupID: &source.ID,
				FaceGroupID:       &target.ID,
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
// came from, and gives the faces of the group's person on them back to the
// user's own person. Nothing is moved if one of them is not the user's to
// take back.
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
			if p.FaceGroupID != nil && p.OriginFaceGroupID != nil {
				var count int64
				if err := tx.Model(&models.FaceGroup{}).
					Where("id = ? AND owner_user_id = ?", *p.OriginFaceGroupID, user.ID).
					Count(&count).Error; err != nil {
					return err
				}
				if count > 0 {
					if err := tx.Model(&models.ImageFace{}).
						Where("media_id = ? AND face_group_id = ?", m.ID, *p.FaceGroupID).
						Update("face_group_id", *p.OriginFaceGroupID).Error; err != nil {
						return err
					}
				}
			}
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

// LinkFaceGroups shows the persons as part of person primary, for the user
// only. A person already shown as part of another one moves to primary, and
// so do the persons shown as part of a linked one.
func LinkFaceGroups(db *gorm.DB, user *models.User, primaryID int, faceGroupIDs []int) error {
	visible := models.VisibleFaceGroupIDs(db, user.ID)
	all := append([]int{primaryID}, faceGroupIDs...)
	var count int64
	if err := db.Model(&models.FaceGroup{}).Where("id IN (?)", all).Where("id IN (?)", visible).Count(&count).Error; err != nil {
		return err
	}
	if int(count) != len(uniqueInts(all)) {
		return errors.New("you do not see one of these persons")
	}
	return db.Transaction(func(tx *gorm.DB) error {
		// primary may itself be part of a person: link to that one
		var up []models.FaceGroupLink
		if err := tx.Where("user_id = ? AND face_group_id = ?", user.ID, primaryID).Find(&up).Error; err != nil {
			return err
		}
		if len(up) > 0 {
			primaryID = up[0].PrimaryFaceGroupID
		}
		for _, id := range uniqueInts(faceGroupIDs) {
			if id == primaryID {
				continue
			}
			if err := tx.Model(&models.FaceGroupLink{}).
				Where("user_id = ? AND primary_face_group_id = ?", user.ID, id).
				Update("primary_face_group_id", primaryID).Error; err != nil {
				return err
			}
			if err := tx.Where("user_id = ? AND face_group_id = ?", user.ID, id).Delete(&models.FaceGroupLink{}).Error; err != nil {
				return err
			}
			if err := tx.Create(&models.FaceGroupLink{UserID: user.ID, FaceGroupID: id, PrimaryFaceGroupID: primaryID}).Error; err != nil {
				return err
			}
		}
		return nil
	})
}
