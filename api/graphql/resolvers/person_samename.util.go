package resolvers

import (
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// normalizedLabel is how names are compared: "Samuel " is "samuel".
func normalizedLabel(label string) string {
	return strings.ToLower(strings.TrimSpace(label))
}

// sameScope keeps the persons of the scope of the person.
func sameScope(query *gorm.DB, g *models.FaceGroup) *gorm.DB {
	if g.OwnerUserID != nil {
		query = query.Where("face_groups.owner_user_id = ?", *g.OwnerUserID)
	} else {
		query = query.Where("face_groups.owner_user_id IS NULL")
	}
	if g.OwnerUserGroupID != nil {
		query = query.Where("face_groups.owner_user_group_id = ?", *g.OwnerUserGroupID)
	} else {
		query = query.Where("face_groups.owner_user_group_id IS NULL")
	}
	return query
}

const faceCountOrder = "(SELECT COUNT(*) FROM image_faces WHERE image_faces.face_group_id = face_groups.id) DESC"

// sameNameFaceGroup finds the person of the same scope as the person whose
// name is label, the one with the most faces; nil when there is none.
func sameNameFaceGroup(db *gorm.DB, user *models.User, faceGroupID int, label string) (*models.FaceGroup, error) {
	name := normalizedLabel(label)
	if name == "" {
		return nil, nil
	}
	group, err := userOwnedFaceGroup(db, user, faceGroupID)
	if err != nil {
		return nil, err
	}

	var found []*models.FaceGroup
	query := sameScope(db.Model(&models.FaceGroup{}), group).
		Where("face_groups.id <> ?", group.ID).
		Where("face_groups.label IS NOT NULL AND LOWER(TRIM(face_groups.label)) = ?", name).
		Order(faceCountOrder).Order("face_groups.id").
		Limit(1)
	if err := query.Find(&found).Error; err != nil {
		return nil, err
	}
	if len(found) == 0 {
		return nil, nil
	}
	return found[0], nil
}

// sameNameMerges groups the named persons the user sees by scope and name:
// for each name with more than one person, the person with the most faces
// first, then the others.
func sameNameMerges(db *gorm.DB, user *models.User) ([][]int, error) {
	var groups []*models.FaceGroup
	if err := db.Model(&models.FaceGroup{}).
		Where("face_groups.id IN (?)", models.VisibleFaceGroupIDs(db, user.ID)).
		Where("face_groups.label IS NOT NULL AND TRIM(face_groups.label) <> ''").
		Order(faceCountOrder).Order("face_groups.id").
		Find(&groups).Error; err != nil {
		return nil, err
	}

	type key struct {
		scope models.FaceScope
		name  string
	}
	order := []key{}
	byKey := map[key][]int{}
	for _, g := range groups {
		k := key{g.Scope(), normalizedLabel(*g.Label)}
		if _, ok := byKey[k]; !ok {
			order = append(order, k)
		}
		byKey[k] = append(byKey[k], g.ID)
	}

	merges := [][]int{}
	for _, k := range order {
		if ids := byKey[k]; len(ids) > 1 {
			merges = append(merges, ids)
		}
	}
	return merges, nil
}
