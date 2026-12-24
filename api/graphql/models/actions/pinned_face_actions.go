package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// IsFaceGroupPinned tells whether the user pinned the face group.
func IsFaceGroupPinned(db *gorm.DB, user *models.User, faceGroupID int) (bool, error) {
	var count int64
	err := db.Model(&models.PinnedFaceGroup{}).
		Where("user_id = ? AND face_group_id = ?", user.ID, faceGroupID).
		Count(&count).Error
	return count > 0, err
}

// MyPinnedFaceGroups returns the face groups the user pinned, oldest pin first.
func MyPinnedFaceGroups(db *gorm.DB, user *models.User) ([]*models.FaceGroup, error) {
	var groups []*models.FaceGroup
	err := db.Model(&models.FaceGroup{}).
		Joins("JOIN pinned_face_groups ON pinned_face_groups.face_group_id = face_groups.id").
		Where("pinned_face_groups.user_id = ?", user.ID).
		Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Order("pinned_face_groups.id").
		Find(&groups).Error
	return groups, err
}

// SetFaceGroupPinned pins or unpins the face group for the user. The caller
// checks that the user may see the face group.
func SetFaceGroupPinned(db *gorm.DB, user *models.User, faceGroupID int, pinned bool) error {
	if !pinned {
		return db.Where("user_id = ? AND face_group_id = ?", user.ID, faceGroupID).
			Delete(&models.PinnedFaceGroup{}).Error
	}

	return db.Clauses(clause.OnConflict{DoNothing: true}).
		Create(&models.PinnedFaceGroup{UserID: user.ID, FaceGroupID: faceGroupID}).Error
}

// MovePinsToFaceGroup pins destID for every user who pinned one of sourceIDs,
// so a pinned person stays in the menu after being merged into another one.
func MovePinsToFaceGroup(tx *gorm.DB, sourceIDs []int, destID int) error {
	if len(sourceIDs) == 0 {
		return nil
	}

	var userIDs []int
	if err := tx.Model(&models.PinnedFaceGroup{}).
		Where("face_group_id IN (?)", sourceIDs).
		Distinct().
		Pluck("user_id", &userIDs).Error; err != nil {
		return err
	}

	for _, userID := range userIDs {
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).
			Create(&models.PinnedFaceGroup{UserID: userID, FaceGroupID: destID}).Error; err != nil {
			return err
		}
	}
	return nil
}
