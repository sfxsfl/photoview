package actions

import (
	"errors"
	"strings"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	ErrPersonViewNotFound   = errors.New("this view no longer exists")
	ErrPersonViewName       = errors.New("give the view a name")
	ErrPersonViewNoPerson   = errors.New("choose at least one person the photos show")
	ErrPersonViewBothWays   = errors.New("a person can't be both in and out of the photos")
	ErrPersonViewPersonGone = errors.New("one of the persons no longer exists; please reload the page")
)

// MyPersonViews returns the user's views, oldest first.
func MyPersonViews(db *gorm.DB, user *models.User) ([]*models.PersonView, error) {
	var views []*models.PersonView
	err := db.Where("user_id = ?", user.ID).Order("id").Find(&views).Error
	return views, err
}

// GetPersonView returns the user's view.
func GetPersonView(db *gorm.DB, user *models.User, id int) (*models.PersonView, error) {
	var view models.PersonView
	if err := db.Where("id = ? AND user_id = ?", id, user.ID).Find(&view).Error; err != nil {
		return nil, err
	}
	if view.ID == 0 {
		return nil, ErrPersonViewNotFound
	}
	return &view, nil
}

// SavePersonView creates a view, or with id changes one of the user's views.
// The photos show all included persons and none of the excluded ones; the
// persons must be ones the user sees.
func SavePersonView(db *gorm.DB, user *models.User, id *int, name string, include, exclude []int) (*models.PersonView, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, ErrPersonViewName
	}
	include, exclude = uniqueInts(include), uniqueInts(exclude)
	if len(include) == 0 {
		return nil, ErrPersonViewNoPerson
	}
	in := map[int]bool{}
	for _, p := range include {
		in[p] = true
	}
	for _, p := range exclude {
		if in[p] {
			return nil, ErrPersonViewBothWays
		}
	}

	var view *models.PersonView
	err := db.Transaction(func(tx *gorm.DB) error {
		all := append(append([]int{}, include...), exclude...)
		var visible int64
		if err := tx.Model(&models.FaceGroup{}).
			Where("id IN (?)", all).
			Where("id IN (?)", models.VisibleFaceGroupIDs(tx, user.ID)).
			Count(&visible).Error; err != nil {
			return err
		}
		if int(visible) != len(all) {
			return ErrPersonViewPersonGone
		}

		if id != nil {
			existing, err := GetPersonView(tx, user, *id)
			if err != nil {
				return err
			}
			view = existing
			if err := tx.Model(view).Update("name", name).Error; err != nil {
				return err
			}
			if err := tx.Where("person_view_id = ?", view.ID).Delete(&models.PersonViewPerson{}).Error; err != nil {
				return err
			}
		} else {
			view = &models.PersonView{UserID: user.ID, Name: name}
			if err := tx.Create(view).Error; err != nil {
				return err
			}
		}
		view.Name = name

		persons := make([]models.PersonViewPerson, 0, len(all))
		for _, p := range include {
			persons = append(persons, models.PersonViewPerson{PersonViewID: view.ID, FaceGroupID: p})
		}
		for _, p := range exclude {
			persons = append(persons, models.PersonViewPerson{PersonViewID: view.ID, FaceGroupID: p, Exclude: true})
		}
		return tx.Create(&persons).Error
	})
	if err != nil {
		return nil, err
	}
	return view, nil
}

// DeletePersonView deletes one of the user's views.
func DeletePersonView(db *gorm.DB, user *models.User, id int) error {
	return db.Transaction(func(tx *gorm.DB) error {
		view, err := GetPersonView(tx, user, id)
		if err != nil {
			return err
		}
		if err := tx.Where("person_view_id = ?", view.ID).Delete(&models.PersonViewPerson{}).Error; err != nil {
			return err
		}
		return tx.Delete(view).Error
	})
}

// PersonViewPersons returns the persons of the view the user still sees:
// included ones, or with exclude the excluded ones.
func PersonViewPersons(db *gorm.DB, user *models.User, view *models.PersonView, exclude bool) ([]*models.FaceGroup, error) {
	var groups []*models.FaceGroup
	err := db.
		Joins("JOIN person_view_persons ON person_view_persons.face_group_id = face_groups.id").
		Where("person_view_persons.person_view_id = ? AND person_view_persons.exclude = ?", view.ID, exclude).
		Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Order("face_groups.id").
		Find(&groups).Error
	return groups, err
}

// PersonViewMedia selects the photos of the view: the user's own and their
// groups' photos, not in the trash, that show all included persons and none
// of the excluded ones. With year, only photos taken that year.
func PersonViewMedia(db *gorm.DB, user *models.User, view *models.PersonView, year *int) (*gorm.DB, error) {
	var persons []models.PersonViewPerson
	if err := db.Where("person_view_id = ?", view.ID).Find(&persons).Error; err != nil {
		return nil, err
	}

	query := db.Model(&models.Media{}).
		Where("media.trashed = ?", false).
		Where("media.album_id IN (?)", models.BrowsableAlbumIDs(db, user.ID))

	const facesOf = "SELECT 1 FROM image_faces WHERE image_faces.media_id = media.id AND image_faces.face_group_id = ?"
	included := 0
	for _, p := range persons {
		if p.Exclude {
			query = query.Where("NOT EXISTS ("+facesOf+")", p.FaceGroupID)
		} else {
			query = query.Where("EXISTS ("+facesOf+")", p.FaceGroupID)
			included++
		}
	}
	if included == 0 {
		// all included persons are gone: the view shows nothing, not everything
		query = query.Where("1 = 0")
	}

	if year != nil {
		from := time.Date(*year, time.January, 1, 0, 0, 0, 0, time.UTC)
		query = query.Where("media.date_shot >= ? AND media.date_shot < ?", from, from.AddDate(1, 0, 0))
	}

	return query, nil
}

// OrderPhotos orders a media query as asked: newest first when not given.
func OrderPhotos(query *gorm.DB, order *models.PhotoOrder, seed *int) *gorm.DB {
	if order != nil && *order == models.PhotoOrderRandom {
		s := 1
		if seed != nil {
			s = *seed
		}
		return models.OrderRandomly(query, "media.id", s)
	}
	desc := order == nil || *order != models.PhotoOrderOldestFirst
	return query.
		Order(clause.OrderByColumn{Column: clause.Column{Table: "media", Name: "date_shot"}, Desc: desc}).
		Order(clause.OrderByColumn{Column: clause.Column{Table: "media", Name: "id"}, Desc: desc})
}

func uniqueInts(values []int) []int {
	seen := map[int]bool{}
	result := make([]int, 0, len(values))
	for _, v := range values {
		if !seen[v] {
			seen[v] = true
			result = append(result, v)
		}
	}
	return result
}
