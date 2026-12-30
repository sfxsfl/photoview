package models

import (
	"log"
	"strings"

	"gorm.io/gorm"
)

// SyncFaceGroupOwners makes every person one for everybody: a person exists
// once, whoever's photos show them, and what users may see only limits the
// photos shown of them. Persons from the time they belonged to one user or
// group (see FaceScope) lose that owner, and persons of the same name become
// one, the person with the most faces. Pins, hidden persons, rejections,
// views and collections follow. It returns the number of faces moved; with
// nothing left to do it reads little.
func SyncFaceGroupOwners(db *gorm.DB) (int, error) {
	moved := 0
	err := db.Transaction(func(tx *gorm.DB) error {
		var err error
		moved, err = makePersonsGlobal(tx)
		return err
	})
	return moved, err
}

func makePersonsGlobal(tx *gorm.DB) (int, error) {
	// collections of people are ones for everybody too
	if err := tx.Model(&PersonCollection{}).
		Where("owner_user_id IS NOT NULL OR owner_user_group_id IS NOT NULL").
		Updates(map[string]interface{}{"owner_user_id": nil, "owner_user_group_id": nil}).Error; err != nil {
		return 0, err
	}

	var owned int64
	if err := tx.Model(&FaceGroup{}).
		Where("owner_user_id IS NOT NULL OR owner_user_group_id IS NOT NULL").
		Count(&owned).Error; err != nil {
		return 0, err
	}
	if owned == 0 {
		return 0, nil
	}

	// the named persons by name, the one with the most faces first
	var named []FaceGroup
	if err := tx.Model(&FaceGroup{}).
		Where("label IS NOT NULL AND TRIM(label) <> ''").
		Order("(SELECT COUNT(*) FROM image_faces WHERE image_faces.face_group_id = face_groups.id) DESC").
		Order("id").
		Find(&named).Error; err != nil {
		return 0, err
	}
	byName := map[string][]int{}
	names := []string{}
	for _, g := range named {
		name := strings.ToLower(strings.TrimSpace(*g.Label))
		if _, ok := byName[name]; !ok {
			names = append(names, name)
		}
		byName[name] = append(byName[name], g.ID)
	}

	moved := 0
	for _, name := range names {
		ids := byName[name]
		if len(ids) < 2 {
			continue
		}
		n, err := mergeFaceGroupsInto(tx, ids[0], ids[1:])
		if err != nil {
			return 0, err
		}
		moved += n
	}

	// showing one person as part of another was for persons of two owners
	if err := tx.Where("1 = 1").Delete(&FaceGroupLink{}).Error; err != nil {
		return 0, err
	}
	if err := tx.Model(&FaceGroup{}).
		Where("owner_user_id IS NOT NULL OR owner_user_group_id IS NOT NULL").
		Updates(map[string]interface{}{"owner_user_id": nil, "owner_user_group_id": nil}).Error; err != nil {
		return 0, err
	}
	if err := deleteEmptyFaceGroups(tx); err != nil {
		return 0, err
	}
	return moved, nil
}

// mergeFaceGroupsInto moves the faces of the source persons, and what refers
// to them, to the destination. It returns the number of faces moved.
func mergeFaceGroupsInto(tx *gorm.DB, destID int, sourceIDs []int) (int, error) {
	result := tx.Model(&ImageFace{}).Where("face_group_id IN (?)", sourceIDs).Update("face_group_id", destID)
	if result.Error != nil {
		return 0, result.Error
	}

	// rows unique per user, or per face, with the destination already: dropped
	perUser := []struct {
		table  string
		column string
	}{
		{"pinned_face_groups", "user_id"},
		{"hidden_face_groups", "user_id"},
		{"face_rejections", "image_face_id"},
	}
	for _, t := range perUser {
		if err := tx.Exec("DELETE FROM "+t.table+" WHERE face_group_id IN (?) AND "+t.column+" IN (SELECT "+t.column+" FROM "+t.table+" WHERE face_group_id = ?)", sourceIDs, destID).Error; err != nil {
			return 0, err
		}
		// one source row per user is kept, the others go
		if err := tx.Exec("DELETE FROM "+t.table+" WHERE face_group_id IN (?) AND id NOT IN (SELECT MIN(id) FROM "+t.table+" WHERE face_group_id IN (?) GROUP BY "+t.column+")", sourceIDs, sourceIDs).Error; err != nil {
			return 0, err
		}
		if err := tx.Exec("UPDATE "+t.table+" SET face_group_id = ? WHERE face_group_id IN (?)", destID, sourceIDs).Error; err != nil {
			return 0, err
		}
	}

	if err := MovePersonViewPersons(tx, sourceIDs, destID); err != nil {
		return 0, err
	}
	if err := MovePersonCollectionPersons(tx, sourceIDs, destID); err != nil {
		return 0, err
	}
	if err := tx.Model(&PublishedMedia{}).Where("face_group_id IN (?)", sourceIDs).Update("face_group_id", destID).Error; err != nil {
		return 0, err
	}
	if err := tx.Model(&PublishedMedia{}).Where("origin_face_group_id IN (?)", sourceIDs).Update("origin_face_group_id", destID).Error; err != nil {
		return 0, err
	}
	return int(result.RowsAffected), nil
}

// deleteEmptyFaceGroups removes persons without faces, and what refers to them.
func deleteEmptyFaceGroups(tx *gorm.DB) error {
	var ids []int
	if err := tx.Model(&FaceGroup{}).
		Where("NOT EXISTS (SELECT 1 FROM image_faces WHERE image_faces.face_group_id = face_groups.id)").
		Pluck("id", &ids).Error; err != nil {
		return err
	}
	for start := 0; start < len(ids); start += 500 {
		batch := ids[start:min(start+500, len(ids))]
		if err := ForgetFaceGroups(tx, batch); err != nil {
			return err
		}
		if err := tx.Where("id IN (?)", batch).Delete(&FaceGroup{}).Error; err != nil {
			return err
		}
	}
	return nil
}

// SyncFaceGroupOwnersOnStart is called when the database is migrated.
func SyncFaceGroupOwnersOnStart(db *gorm.DB) {
	moved, err := SyncFaceGroupOwners(db)
	if err != nil {
		log.Printf("Failed to make the persons ones for everybody: %v\n", err)
		return
	}
	if moved > 0 {
		log.Printf("Put %d faces into the one person of their name\n", moved)
	}
}

// DeleteEmptyFaceGroups removes persons left without faces, e.g. after the
// photos of a folder were left out of face recognition.
func DeleteEmptyFaceGroups(tx *gorm.DB) error {
	return deleteEmptyFaceGroups(tx)
}
