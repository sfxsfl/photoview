package actions

import (
	"errors"
	"strings"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

var (
	ErrPersonCollectionNotFound   = errors.New("this group of people no longer exists; please reload the page")
	ErrPersonCollectionName       = errors.New("give the group a name")
	ErrPersonCollectionEmpty      = errors.New("choose at least one person or photo for the group")
	ErrPersonCollectionPersonGone = errors.New("one of the persons no longer exists; please reload the page")
	ErrPersonCollectionOwner      = errors.New("these persons belong to different owners: a group holds the persons of one owner's photos")
	ErrPersonCollectionMediaGone  = errors.New("one of the photos is not one of yours; please reload the page")
	ErrPersonCollectionNameTaken  = errors.New("there is a group of people with this name already")
)

// MyPersonCollections returns the collections the user sees, by name.
func MyPersonCollections(db *gorm.DB, user *models.User) ([]*models.PersonCollection, error) {
	var collections []*models.PersonCollection
	err := db.
		Where("id IN (?)", models.VisiblePersonCollectionIDs(db, user.ID)).
		Order("LOWER(name)").Order("id").
		Find(&collections).Error
	return collections, err
}

// GetPersonCollection returns a collection the user sees.
func GetPersonCollection(db *gorm.DB, user *models.User, id int) (*models.PersonCollection, error) {
	var collection models.PersonCollection
	if err := db.
		Where("id = ?", id).
		Where("id IN (?)", models.VisiblePersonCollectionIDs(db, user.ID)).
		Find(&collection).Error; err != nil {
		return nil, err
	}
	if collection.ID == 0 {
		return nil, ErrPersonCollectionNotFound
	}
	return &collection, nil
}

// nameTaken reports whether another collection of the scope has the name,
// ignoring case.
func nameTaken(tx *gorm.DB, scope models.FaceScope, name string, exceptID int) (bool, error) {
	query := tx.Model(&models.PersonCollection{}).
		Where("LOWER(name) = LOWER(?)", name).
		Where("id <> ?", exceptID)
	if scope.UserGroupID != 0 {
		query = query.Where("owner_user_group_id = ?", scope.UserGroupID)
	} else {
		query = query.Where("owner_user_id = ? AND owner_user_group_id IS NULL", scope.UserID)
	}
	var count int64
	err := query.Count(&count).Error
	return count > 0, err
}

// visiblePersons loads the persons the user sees, or reports one missing.
func visiblePersons(tx *gorm.DB, user *models.User, ids []int) ([]*models.FaceGroup, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	var persons []*models.FaceGroup
	if err := tx.
		Where("id IN (?)", ids).
		Where("id IN (?)", models.VisibleFaceGroupIDs(tx, user.ID)).
		Find(&persons).Error; err != nil {
		return nil, err
	}
	if len(persons) != len(ids) {
		return nil, ErrPersonCollectionPersonGone
	}
	return persons, nil
}

// visibleMedia loads the photos of the user's own and their groups' folders,
// or reports one missing.
func visibleMedia(tx *gorm.DB, user *models.User, ids []int) ([]*models.Media, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	var media []*models.Media
	if err := tx.
		Where("id IN (?)", ids).
		Where("album_id IN (?)", models.BrowsableAlbumIDs(tx, user.ID)).
		Find(&media).Error; err != nil {
		return nil, err
	}
	if len(media) != len(ids) {
		return nil, ErrPersonCollectionMediaGone
	}
	return media, nil
}

// collectionScope works out whose collection a new one is: that of its
// persons, else that of the faces on its first photo, else the user's own.
func collectionScope(tx *gorm.DB, user *models.User, persons []*models.FaceGroup, media []*models.Media) (models.FaceScope, error) {
	if len(persons) > 0 {
		return persons[0].Scope(), nil
	}
	if len(media) > 0 {
		scope, err := models.MediaFaceScope(tx, media[0])
		if err != nil {
			return models.FaceScope{}, err
		}
		if !scope.IsZero() {
			return scope, nil
		}
	}
	return models.FaceScope{UserID: user.ID}, nil
}

// addToCollection adds persons and photos the collection does not hold yet.
// The persons must belong to the collection's owner.
func addToCollection(tx *gorm.DB, collection *models.PersonCollection, persons []*models.FaceGroup, media []*models.Media) error {
	for _, person := range persons {
		if person.Scope() != collection.Scope() {
			return ErrPersonCollectionOwner
		}
	}
	for _, person := range persons {
		var count int64
		if err := tx.Model(&models.PersonCollectionPerson{}).
			Where("person_collection_id = ? AND face_group_id = ?", collection.ID, person.ID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			if err := tx.Create(&models.PersonCollectionPerson{PersonCollectionID: collection.ID, FaceGroupID: person.ID}).Error; err != nil {
				return err
			}
		}
	}
	for _, m := range media {
		var count int64
		if err := tx.Model(&models.PersonCollectionMedia{}).
			Where("person_collection_id = ? AND media_id = ?", collection.ID, m.ID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			if err := tx.Create(&models.PersonCollectionMedia{PersonCollectionID: collection.ID, MediaID: m.ID}).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

// CreatePersonCollection creates a collection of the persons and photos. It
// belongs to the owner of the persons: all of them must have the same one.
func CreatePersonCollection(db *gorm.DB, user *models.User, name string, personIDs, mediaIDs []int) (*models.PersonCollection, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, ErrPersonCollectionName
	}
	personIDs, mediaIDs = uniqueInts(personIDs), uniqueInts(mediaIDs)
	if len(personIDs) == 0 && len(mediaIDs) == 0 {
		return nil, ErrPersonCollectionEmpty
	}

	var collection *models.PersonCollection
	err := db.Transaction(func(tx *gorm.DB) error {
		persons, err := visiblePersons(tx, user, personIDs)
		if err != nil {
			return err
		}
		media, err := visibleMedia(tx, user, mediaIDs)
		if err != nil {
			return err
		}
		scope, err := collectionScope(tx, user, persons, media)
		if err != nil {
			return err
		}

		if taken, err := nameTaken(tx, scope, name, 0); err != nil {
			return err
		} else if taken {
			return ErrPersonCollectionNameTaken
		}

		collection = &models.PersonCollection{Name: name}
		collection.SetScope(scope)
		if err := tx.Create(collection).Error; err != nil {
			return err
		}
		return addToCollection(tx, collection, persons, media)
	})
	if err != nil {
		return nil, err
	}
	return collection, nil
}

// RenamePersonCollection gives a collection the user sees another name.
func RenamePersonCollection(db *gorm.DB, user *models.User, id int, name string) (*models.PersonCollection, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, ErrPersonCollectionName
	}
	collection, err := GetPersonCollection(db, user, id)
	if err != nil {
		return nil, err
	}
	if taken, err := nameTaken(db, collection.Scope(), name, collection.ID); err != nil {
		return nil, err
	} else if taken {
		return nil, ErrPersonCollectionNameTaken
	}
	if err := db.Model(collection).Update("name", name).Error; err != nil {
		return nil, err
	}
	collection.Name = name
	return collection, nil
}

// AddToPersonCollection adds persons and photos to a collection the user
// sees. The persons must belong to the collection's owner; the photos must
// be in the user's own or their groups' folders.
func AddToPersonCollection(db *gorm.DB, user *models.User, id int, personIDs, mediaIDs []int) (*models.PersonCollection, error) {
	var collection *models.PersonCollection
	err := db.Transaction(func(tx *gorm.DB) error {
		var err error
		if collection, err = GetPersonCollection(tx, user, id); err != nil {
			return err
		}
		persons, err := visiblePersons(tx, user, uniqueInts(personIDs))
		if err != nil {
			return err
		}
		media, err := visibleMedia(tx, user, uniqueInts(mediaIDs))
		if err != nil {
			return err
		}
		return addToCollection(tx, collection, persons, media)
	})
	if err != nil {
		return nil, err
	}
	return collection, nil
}

// RemoveFromPersonCollection takes persons and photos added by hand out of
// a collection the user sees. The persons and photos stay as they are.
func RemoveFromPersonCollection(db *gorm.DB, user *models.User, id int, personIDs, mediaIDs []int) (*models.PersonCollection, error) {
	var collection *models.PersonCollection
	err := db.Transaction(func(tx *gorm.DB) error {
		var err error
		if collection, err = GetPersonCollection(tx, user, id); err != nil {
			return err
		}
		if len(personIDs) > 0 {
			if err := tx.Where("person_collection_id = ? AND face_group_id IN (?)", collection.ID, personIDs).
				Delete(&models.PersonCollectionPerson{}).Error; err != nil {
				return err
			}
		}
		if len(mediaIDs) > 0 {
			if err := tx.Where("person_collection_id = ? AND media_id IN (?)", collection.ID, mediaIDs).
				Delete(&models.PersonCollectionMedia{}).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return collection, nil
}

// DeletePersonCollection deletes a collection the user sees; its persons and
// photos stay as they are.
func DeletePersonCollection(db *gorm.DB, user *models.User, id int) error {
	return db.Transaction(func(tx *gorm.DB) error {
		collection, err := GetPersonCollection(tx, user, id)
		if err != nil {
			return err
		}
		if err := tx.Where("person_collection_id = ?", collection.ID).Delete(&models.PersonCollectionPerson{}).Error; err != nil {
			return err
		}
		if err := tx.Where("person_collection_id = ?", collection.ID).Delete(&models.PersonCollectionMedia{}).Error; err != nil {
			return err
		}
		return tx.Delete(collection).Error
	})
}

// PersonCollectionPersons returns the persons of the collection the user
// sees, by name.
func PersonCollectionPersons(db *gorm.DB, user *models.User, collection *models.PersonCollection) ([]*models.FaceGroup, error) {
	var persons []*models.FaceGroup
	err := db.
		Joins("JOIN person_collection_persons ON person_collection_persons.face_group_id = face_groups.id").
		Where("person_collection_persons.person_collection_id = ?", collection.ID).
		Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Order("face_groups.label").Order("face_groups.id").
		Find(&persons).Error
	return persons, err
}

// PersonCollectionAddedMedia is a subquery of the ids of the photos added to
// the collection by hand.
func PersonCollectionAddedMedia(db *gorm.DB, collection *models.PersonCollection) *gorm.DB {
	return db.Model(&models.PersonCollectionMedia{}).
		Select("media_id").
		Where("person_collection_id = ?", collection.ID)
}

// PersonCollectionMedia selects the photos of the collection the user may
// see: those in their own or their groups' folders, not in the trash, that
// show one of its persons or were added by hand. With year, only photos
// taken that year.
func PersonCollectionMedia(db *gorm.DB, user *models.User, collection *models.PersonCollection, year *int) *gorm.DB {
	personFaces := db.Model(&models.ImageFace{}).
		Select("image_faces.media_id").
		Joins("JOIN person_collection_persons ON person_collection_persons.face_group_id = image_faces.face_group_id").
		Where("person_collection_persons.person_collection_id = ?", collection.ID).
		Where("image_faces.face_group_id IN (?)", models.VisibleFaceGroupIDs(db, user.ID))

	query := db.Model(&models.Media{}).
		Where("media.trashed = ?", false).
		Where("media.album_id IN (?)", models.BrowsableAlbumIDs(db, user.ID)).
		Where(db.Where("media.id IN (?)", personFaces).Or("media.id IN (?)", PersonCollectionAddedMedia(db, collection)))

	if year != nil {
		from := time.Date(*year, time.January, 1, 0, 0, 0, 0, time.UTC)
		query = query.Where("media.date_shot >= ? AND media.date_shot < ?", from, from.AddDate(1, 0, 0))
	}
	return query
}

// MediaPersonCollections returns the collections the user sees that the
// photo was added to by hand.
func MediaPersonCollections(db *gorm.DB, user *models.User, mediaID int) ([]*models.PersonCollection, error) {
	var collections []*models.PersonCollection
	err := db.
		Where("id IN (?)", models.VisiblePersonCollectionIDs(db, user.ID)).
		Where("id IN (?)", db.Model(&models.PersonCollectionMedia{}).Select("person_collection_id").Where("media_id = ?", mediaID)).
		Order("LOWER(name)").Order("id").
		Find(&collections).Error
	return collections, err
}
