package resolvers

import (
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// filterFaceGroups keeps the persons of query, which selects face_groups,
// that the filter describes for the user.
func filterFaceGroups(db *gorm.DB, query *gorm.DB, user *models.User, filter *models.FaceGroupFilter) *gorm.DB {
	if filter == nil {
		return query
	}
	if filter.Named != nil {
		if *filter.Named {
			query = query.Where("face_groups.label IS NOT NULL AND face_groups.label <> ''")
		} else {
			query = query.Where("(face_groups.label IS NULL OR face_groups.label = '')")
		}
	}
	// persons are ones for everybody: these keep those on the photos of the
	// user's own folders, or of a group's folders
	if filter.Own != nil && *filter.Own {
		query = query.Where("face_groups.id IN (?)", facesOnAlbums(db,
			db.Table("user_albums").Select("user_albums.album_id").Where("user_albums.user_id = ?", user.ID)))
	}
	if filter.UserGroupID != nil {
		query = query.Where("face_groups.id IN (?)", facesOnAlbums(db,
			db.Table("user_group_albums").Select("user_group_albums.album_id").Where("user_group_albums.user_group_id = ?", *filter.UserGroupID)))
	}
	if filter.Hidden != nil {
		if *filter.Hidden {
			query = query.Where("face_groups.id IN (?)", models.HiddenFaceGroupIDs(db, user.ID))
		} else {
			query = query.Where("face_groups.id NOT IN (?)", models.HiddenFaceGroupIDs(db, user.ID))
		}
	}
	return query
}

// facesOnAlbums is a subquery of the persons on photos of the albums, not in
// the trash.
func facesOnAlbums(db *gorm.DB, albumIDs *gorm.DB) *gorm.DB {
	return db.Table("image_faces").Select("image_faces.face_group_id").
		Joins("JOIN media ON media.id = image_faces.media_id").
		Where("media.album_id IN (?)", albumIDs).
		Where("media.trashed = ?", false)
}

// setFaceGroupsHidden hides the persons from the user's people page, or
// shows them again, leaving out those the user does not see. It returns how
// many changed.
func setFaceGroupsHidden(db *gorm.DB, user *models.User, faceGroupIDs []int, hidden bool) (int, error) {
	if len(faceGroupIDs) == 0 {
		return 0, nil
	}
	var visible []int
	if err := db.Model(&models.FaceGroup{}).
		Where("id IN (?)", faceGroupIDs).
		Where("id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Pluck("id", &visible).Error; err != nil {
		return 0, err
	}
	if len(visible) == 0 {
		return 0, nil
	}

	changed := 0
	err := db.Transaction(func(tx *gorm.DB) error {
		var already []int
		if err := models.HiddenFaceGroupIDs(tx, user.ID).Where("face_group_id IN (?)", visible).Pluck("face_group_id", &already).Error; err != nil {
			return err
		}
		if !hidden {
			if len(already) == 0 {
				return nil
			}
			remove := tx.Where("face_group_id IN (?)", already)
			if user.Admin {
				// an admin shows them again for everybody
				remove = remove.Where("(user_id = ? OR for_all = ?)", user.ID, true)
			} else {
				remove = remove.Where("user_id = ?", user.ID)
			}
			result := remove.Delete(&models.HiddenFaceGroup{})
			changed = int(result.RowsAffected)
			return result.Error
		}
		// what an admin hid only for themselves before is now for everybody
		if user.Admin && len(already) > 0 {
			if err := tx.Model(&models.HiddenFaceGroup{}).
				Where("user_id = ? AND face_group_id IN (?) AND for_all = ?", user.ID, already, false).
				Update("for_all", true).Error; err != nil {
				return err
			}
		}
		isHidden := make(map[int]bool, len(already))
		for _, id := range already {
			isHidden[id] = true
		}
		var rows []models.HiddenFaceGroup
		for _, id := range visible {
			if !isHidden[id] {
				// an admin hides strangers for everybody
				rows = append(rows, models.HiddenFaceGroup{UserID: user.ID, FaceGroupID: id, ForAll: user.Admin})
			}
		}
		if len(rows) == 0 {
			return nil
		}
		if err := tx.CreateInBatches(rows, 500).Error; err != nil {
			return err
		}
		changed = len(rows)
		return nil
	})
	return changed, err
}

// faceGroupOwners returns the groups whose persons the user sees.
func faceGroupOwners(db *gorm.DB, user *models.User) ([]*models.UserGroup, error) {
	groups := []*models.UserGroup{}
	err := db.Model(&models.UserGroup{}).
		Where("id IN (?)", db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)).
		Where("id IN (?)", db.Table("user_group_albums").Select("user_group_id")).
		Order("name ASC").
		Find(&groups).Error
	return groups, err
}
