package models

import "gorm.io/gorm"

// PersonView is a saved selection of a user's photos by the people on them:
// the photos that show all included persons and none of the excluded ones,
// e.g. "Alicia and not Patrick". It is listed in the user's side menu.
type PersonView struct {
	Model
	UserID  int                `gorm:"not null;index"`
	User    User               `gorm:"constraint:OnDelete:CASCADE;"`
	Name    string             `gorm:"not null"`
	Persons []PersonViewPerson `gorm:"constraint:OnDelete:CASCADE;"`
}

// PersonViewPerson is a person a view includes or, with Exclude, leaves out.
type PersonViewPerson struct {
	PersonViewID int  `gorm:"primaryKey;autoIncrement:false"`
	FaceGroupID  int  `gorm:"primaryKey;autoIncrement:false;index"`
	Exclude      bool `gorm:"not null"`
}

// TableName keeps the name the queries use (gorm would say "people").
func (PersonViewPerson) TableName() string { return "person_view_persons" }

// ForgetFaceGroups removes what refers to persons that are about to be
// deleted: pins, hiding, links, rejections and their place in views and collections.
func ForgetFaceGroups(tx *gorm.DB, faceGroupIDs []int) error {
	if len(faceGroupIDs) == 0 {
		return nil
	}
	for _, model := range []any{&PinnedFaceGroup{}, &HiddenFaceGroup{}, &FaceRejection{}, &PersonViewPerson{}, &PersonCollectionPerson{}} {
		if err := tx.Where("face_group_id IN (?)", faceGroupIDs).Delete(model).Error; err != nil {
			return err
		}
	}
	return tx.Where("face_group_id IN (?) OR primary_face_group_id IN (?)", faceGroupIDs, faceGroupIDs).Delete(&FaceGroupLink{}).Error
}

// MovePersonViewPersons makes views that use one of the source persons use
// the destination instead, as when the persons are merged.
func MovePersonViewPersons(tx *gorm.DB, sourceIDs []int, destID int) error {
	var rows []PersonViewPerson
	if err := tx.Where("face_group_id IN (?)", sourceIDs).Find(&rows).Error; err != nil {
		return err
	}
	for _, row := range rows {
		var count int64
		if err := tx.Model(&PersonViewPerson{}).
			Where("person_view_id = ? AND face_group_id = ?", row.PersonViewID, destID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			if err := tx.Create(&PersonViewPerson{PersonViewID: row.PersonViewID, FaceGroupID: destID, Exclude: row.Exclude}).Error; err != nil {
				return err
			}
		}
		if err := tx.Where("person_view_id = ? AND face_group_id = ?", row.PersonViewID, row.FaceGroupID).
			Delete(&PersonViewPerson{}).Error; err != nil {
			return err
		}
	}
	return nil
}
