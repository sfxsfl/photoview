package actions

import (
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// visibleUntrashedMedia limits a query on the media table to media the user
// can see that isn't in the trash and has a checksum.
func visibleUntrashedMedia(db *gorm.DB, query *gorm.DB, user *models.User) *gorm.DB {
	return query.
		Where("(media.album_id IN (?) OR media.id IN (?))", models.ViewableAlbumIDs(db, user.ID), models.SharedMediaIDs(db, user.ID)).
		Where("media.trashed = ?", false).
		Where("media.checksum IS NOT NULL")
}

// MyDuplicateMedia returns sets of files with identical content among the
// media the user can see, ordered by the path of their first file.
// Pagination counts sets, not files.
func MyDuplicateMedia(db *gorm.DB, user *models.User, paginate *models.Pagination) ([]*models.DuplicateMediaSet, error) {
	return MyDuplicateMediaMatching(db, user, paginate, models.DuplicateMatchContent)
}

// MyDuplicateMediaMatching finds duplicates by content, or by file name:
// files with the same name, ignoring case, whose contents differ.
func MyDuplicateMediaMatching(db *gorm.DB, user *models.User, paginate *models.Pagination, match models.DuplicateMatch) ([]*models.DuplicateMediaSet, error) {
	if match == models.DuplicateMatchFileName {
		return duplicateMediaByName(db, user, paginate)
	}

	checksumQuery := visibleUntrashedMedia(db, db.Table("media"), user).
		Group("media.checksum").
		Having("COUNT(*) > 1").
		Order("MIN(media.path)")

	if paginate != nil {
		if paginate.Limit != nil {
			checksumQuery = checksumQuery.Limit(*paginate.Limit)
		}
		if paginate.Offset != nil {
			checksumQuery = checksumQuery.Offset(*paginate.Offset)
		}
	}

	var checksums []string
	if err := checksumQuery.Pluck("media.checksum", &checksums).Error; err != nil {
		return nil, errors.Wrap(err, "find duplicate checksums")
	}

	sets := make([]*models.DuplicateMediaSet, 0, len(checksums))
	if len(checksums) == 0 {
		return sets, nil
	}

	var media []*models.Media
	if err := visibleUntrashedMedia(db, db.Model(&models.Media{}), user).
		Preload("Album").Preload("Exif").
		Where("media.checksum IN ?", checksums).
		Order("media.path").
		Find(&media).Error; err != nil {
		return nil, errors.Wrap(err, "load duplicate media")
	}

	setByChecksum := make(map[string]*models.DuplicateMediaSet, len(checksums))
	for _, checksum := range checksums {
		set := &models.DuplicateMediaSet{Key: checksum, Checksum: &checksum}
		setByChecksum[checksum] = set
		sets = append(sets, set)
	}
	for _, m := range media {
		set := setByChecksum[*m.Checksum]
		set.Media = append(set.Media, m)
	}

	return sets, nil
}

// visibleUntrashedMediaAnyChecksum is visibleUntrashedMedia without needing a checksum.
func visibleUntrashedMediaAnyChecksum(db *gorm.DB, query *gorm.DB, user *models.User) *gorm.DB {
	return query.
		Where("(media.album_id IN (?) OR media.id IN (?))", models.ViewableAlbumIDs(db, user.ID), models.SharedMediaIDs(db, user.ID)).
		Where("media.trashed = ?", false)
}

func duplicateMediaByName(db *gorm.DB, user *models.User, paginate *models.Pagination) ([]*models.DuplicateMediaSet, error) {
	nameQuery := visibleUntrashedMediaAnyChecksum(db, db.Table("media"), user).
		Group("LOWER(media.title)").
		Having("COUNT(*) > 1").
		Order("LOWER(media.title)")

	if paginate != nil {
		if paginate.Limit != nil {
			nameQuery = nameQuery.Limit(*paginate.Limit)
		}
		if paginate.Offset != nil {
			nameQuery = nameQuery.Offset(*paginate.Offset)
		}
	}

	var names []string
	if err := nameQuery.Pluck("LOWER(media.title)", &names).Error; err != nil {
		return nil, errors.Wrap(err, "find duplicate file names")
	}

	sets := make([]*models.DuplicateMediaSet, 0, len(names))
	if len(names) == 0 {
		return sets, nil
	}

	var media []*models.Media
	if err := visibleUntrashedMediaAnyChecksum(db, db.Model(&models.Media{}), user).
		Preload("Album").Preload("Exif").
		Where("LOWER(media.title) IN ?", names).
		Order("media.path").
		Find(&media).Error; err != nil {
		return nil, errors.Wrap(err, "load duplicate media")
	}

	setByName := make(map[string]*models.DuplicateMediaSet, len(names))
	for _, name := range names {
		set := &models.DuplicateMediaSet{Key: name}
		setByName[name] = set
		sets = append(sets, set)
	}
	for _, m := range media {
		if set := setByName[strings.ToLower(m.Title)]; set != nil {
			set.Media = append(set.Media, m)
		}
	}

	return sets, nil
}

// TrashDuplicates keeps the given media and moves every other copy of it the
// user can see into the trash. The user must own all of those copies;
// otherwise nothing is trashed.
func TrashDuplicates(db *gorm.DB, user *models.User, keepMediaID int) ([]*models.Media, error) {
	var keep models.Media
	if err := db.Preload("Album").First(&keep, keepMediaID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("media not found")
		}
		return nil, err
	}

	canView, err := user.CanViewMedia(db, &keep)
	if err != nil {
		return nil, err
	}
	if !canView {
		return nil, errors.New("forbidden")
	}

	if keep.Checksum == nil {
		return nil, errors.New("the checksum of this media is not known yet, scan again first")
	}

	var copies []*models.Media
	if err := visibleUntrashedMedia(db, db.Model(&models.Media{}), user).
		Preload("Album").
		Where("media.checksum = ?", *keep.Checksum).
		Where("media.id != ?", keep.ID).
		Find(&copies).Error; err != nil {
		return nil, err
	}

	if len(copies) == 0 {
		return copies, nil
	}

	notOwned := 0
	ids := make([]int, len(copies))
	for i, m := range copies {
		owns, err := user.OwnsAlbum(db, &m.Album)
		if err != nil {
			return nil, err
		}
		if !owns {
			notOwned++
		}
		ids[i] = m.ID
	}

	if notOwned > 0 {
		return nil, errors.Errorf("%d of the copies are in folders you don't own, nothing was moved to the trash", notOwned)
	}

	if err := db.Model(&models.Media{}).Where("id IN ?", ids).Update("trashed", true).Error; err != nil {
		return nil, err
	}

	for _, m := range copies {
		m.Trashed = true
	}

	return copies, nil
}

// TrashMedia moves the given media into the trash, e.g. the smaller versions
// of a photo found by file name. The user must own the folders of all of
// them, or be an admin; otherwise nothing is trashed. Trashed media is hidden
// for everyone and lands in the trash of the folder's owner.
func TrashMedia(db *gorm.DB, user *models.User, mediaIDs []int) ([]*models.Media, error) {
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
			return nil, errors.Errorf("%q is in a folder you don't own, nothing was moved to the trash", m.Path)
		}
	}

	if err := db.Model(&models.Media{}).Where("id IN ?", mediaIDs).Update("trashed", true).Error; err != nil {
		return nil, err
	}
	for _, m := range media {
		m.Trashed = true
	}

	return media, nil
}
