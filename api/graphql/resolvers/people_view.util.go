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
	if filter.Own != nil && *filter.Own {
		query = query.Where("face_groups.owner_user_id = ?", user.ID)
	}
	if filter.UserGroupID != nil {
		query = query.Where("face_groups.owner_user_group_id = ?", *filter.UserGroupID)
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
			result := tx.Where("user_id = ? AND face_group_id IN (?)", user.ID, already).Delete(&models.HiddenFaceGroup{})
			changed = int(result.RowsAffected)
			return result.Error
		}
		isHidden := make(map[int]bool, len(already))
		for _, id := range already {
			isHidden[id] = true
		}
		var rows []models.HiddenFaceGroup
		for _, id := range visible {
			if !isHidden[id] {
				rows = append(rows, models.HiddenFaceGroup{UserID: user.ID, FaceGroupID: id})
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
		Where("id IN (?)", db.Table("face_groups").Select("owner_user_group_id").Where("owner_user_group_id IS NOT NULL")).
		Order("name ASC").
		Find(&groups).Error
	return groups, err
}
