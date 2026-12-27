package models

import "gorm.io/gorm"

// PersonCollection puts people and photos together by hand under one name,
// e.g. "KB 85" for a club: its photos are those that show one of its persons
// and those added one by one, such as group photos of people without a name.
// Nothing about the persons or faces changes. Like a person it belongs to one
// user or to one group (see FaceScope): whoever sees the persons of that
// scope sees the collection, but only the photos they may see anyway.
type PersonCollection struct {
	Model
	Name             string                   `gorm:"not null"`
	OwnerUserID      *int                     `gorm:"index"`
	OwnerUserGroupID *int                     `gorm:"index"`
	Persons          []PersonCollectionPerson `gorm:"constraint:OnDelete:CASCADE;"`
	Media            []PersonCollectionMedia  `gorm:"constraint:OnDelete:CASCADE;"`
}

// PersonCollectionPerson is a person of a collection: all their photos
// belong to it, also ones found later.
type PersonCollectionPerson struct {
	PersonCollectionID int `gorm:"primaryKey;autoIncrement:false"`
	FaceGroupID        int `gorm:"primaryKey;autoIncrement:false;index"`
}

// PersonCollectionMedia is a photo added to a collection by hand.
type PersonCollectionMedia struct {
	PersonCollectionID int    `gorm:"primaryKey;autoIncrement:false"`
	MediaID            int    `gorm:"primaryKey;autoIncrement:false;index"`
	Media              *Media `gorm:"constraint:OnDelete:CASCADE;"`
}

// TableName keeps the name the queries use (gorm would say "people").
func (PersonCollectionPerson) TableName() string { return "person_collection_persons" }

// TableName keeps a plain plural (gorm would say "person_collection_media").
func (PersonCollectionMedia) TableName() string { return "person_collection_media" }

// Scope returns the scope the collection belongs to.
func (c *PersonCollection) Scope() FaceScope {
	var s FaceScope
	if c.OwnerUserID != nil {
		s.UserID = *c.OwnerUserID
	}
	if c.OwnerUserGroupID != nil {
		s.UserGroupID = *c.OwnerUserGroupID
	}
	return s
}

// SetScope makes the collection belong to the scope.
func (c *PersonCollection) SetScope(s FaceScope) {
	c.OwnerUserID, c.OwnerUserGroupID = nil, nil
	if s.UserGroupID != 0 {
		id := s.UserGroupID
		c.OwnerUserGroupID = &id
	} else if s.UserID != 0 {
		id := s.UserID
		c.OwnerUserID = &id
	}
}

// VisiblePersonCollectionIDs is a subquery of the collections the user sees:
// their own and those of their groups, as for persons.
func VisiblePersonCollectionIDs(db *gorm.DB, userID int) *gorm.DB {
	return db.Table("person_collections").Select("person_collections.id").
		Where("person_collections.owner_user_id = ? OR person_collections.owner_user_group_id IN (?)", userID, userGroupIDs(db, userID))
}

// MovePersonCollectionPersons makes collections that hold one of the source
// persons hold the destination instead, as when the persons are merged.
func MovePersonCollectionPersons(tx *gorm.DB, sourceIDs []int, destID int) error {
	var rows []PersonCollectionPerson
	if err := tx.Where("face_group_id IN (?)", sourceIDs).Find(&rows).Error; err != nil {
		return err
	}
	for _, row := range rows {
		var count int64
		if err := tx.Model(&PersonCollectionPerson{}).
			Where("person_collection_id = ? AND face_group_id = ?", row.PersonCollectionID, destID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			if err := tx.Create(&PersonCollectionPerson{PersonCollectionID: row.PersonCollectionID, FaceGroupID: destID}).Error; err != nil {
				return err
			}
		}
		if err := tx.Where("person_collection_id = ? AND face_group_id = ?", row.PersonCollectionID, row.FaceGroupID).
			Delete(&PersonCollectionPerson{}).Error; err != nil {
			return err
		}
	}
	return nil
}
