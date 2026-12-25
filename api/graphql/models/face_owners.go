package models

import (
	"log"
	"sort"

	"gorm.io/gorm"
)

// SyncFaceGroupOwners makes every face belong to a person of the scope of its
// photo, see FaceScope. Persons from before scopes existed get the scope most
// of their faces have; their faces of other scopes move to a person of that
// scope with the same name, made when there is none. The same happens when a
// folder changes hands later, e.g. when it is added to a group. Pins and what
// the user said a face isn't follow the faces. It returns the number of
// faces moved.
func SyncFaceGroupOwners(db *gorm.DB) (int, error) {
	moved := 0
	err := db.Transaction(func(tx *gorm.DB) error {
		var err error
		moved, err = syncFaceGroupOwners(tx)
		return err
	})
	return moved, err
}

func syncFaceGroupOwners(tx *gorm.DB) (int, error) {
	scopes, err := LoadFaceScopes(tx)
	if err != nil {
		return 0, err
	}

	type faceRow struct {
		ID          int
		FaceGroupID int
		AlbumID     int
	}
	var faces []faceRow
	if err := tx.Table("image_faces").
		Select("image_faces.id, image_faces.face_group_id, media.album_id").
		Joins("JOIN media ON media.id = image_faces.media_id").
		Scan(&faces).Error; err != nil {
		return 0, err
	}

	var groups []FaceGroup
	if err := tx.Find(&groups).Error; err != nil {
		return 0, err
	}
	groupByID := make(map[int]*FaceGroup, len(groups))
	for i := range groups {
		groupByID[groups[i].ID] = &groups[i]
	}

	// persons without a scope get the one most of their faces have
	counts := map[int]map[FaceScope]int{}
	for _, f := range faces {
		s := scopes.ForAlbum(f.AlbumID)
		if s.IsZero() {
			continue
		}
		if counts[f.FaceGroupID] == nil {
			counts[f.FaceGroupID] = map[FaceScope]int{}
		}
		counts[f.FaceGroupID][s]++
	}
	for i := range groups {
		g := &groups[i]
		if !g.Scope().IsZero() || len(counts[g.ID]) == 0 {
			continue
		}
		var best FaceScope
		bestCount := -1
		for s, c := range counts[g.ID] {
			if c > bestCount || (c == bestCount && scopeLess(s, best)) {
				best, bestCount = s, c
			}
		}
		g.SetScope(best)
		if err := tx.Model(g).Select("owner_user_id", "owner_user_group_id").Updates(g).Error; err != nil {
			return 0, err
		}
	}

	// named persons by scope and name, to join instead of making a new one
	type scopedName struct {
		scope FaceScope
		label string
	}
	named := map[scopedName]int{}
	for i := range groups {
		g := &groups[i]
		if g.Label == nil || *g.Label == "" || g.Scope().IsZero() {
			continue
		}
		key := scopedName{g.Scope(), *g.Label}
		if id, ok := named[key]; !ok || g.ID < id {
			named[key] = g.ID
		}
	}

	// faces in a person of another scope than their photo's
	targets := map[faceSplit]int{}
	movedTo := map[int][]int{} // target person -> faces
	faceScope := map[int]FaceScope{}
	for _, f := range faces {
		s := scopes.ForAlbum(f.AlbumID)
		faceScope[f.ID] = s
		g := groupByID[f.FaceGroupID]
		if g == nil || s.IsZero() || g.Scope() == s {
			continue
		}

		key := faceSplit{g.ID, s}
		target, ok := targets[key]
		if !ok {
			if g.Label != nil && *g.Label != "" {
				target, ok = named[scopedName{s, *g.Label}]
			}
			if !ok {
				person := FaceGroup{Label: g.Label}
				person.SetScope(s)
				if err := tx.Create(&person).Error; err != nil {
					return 0, err
				}
				groups = append(groups, person)
				target = person.ID
				if person.Label != nil && *person.Label != "" {
					named[scopedName{s, *person.Label}] = person.ID
				}
			}
			targets[key] = target
		}
		movedTo[target] = append(movedTo[target], f.ID)
	}

	moved := 0
	targetIDs := make([]int, 0, len(movedTo))
	for id := range movedTo {
		targetIDs = append(targetIDs, id)
	}
	sort.Ints(targetIDs)
	for _, target := range targetIDs {
		ids := movedTo[target]
		for start := 0; start < len(ids); start += 500 {
			batch := ids[start:min(start+500, len(ids))]
			if err := tx.Model(&ImageFace{}).Where("id IN (?)", batch).Update("face_group_id", target).Error; err != nil {
				return 0, err
			}
		}
		moved += len(ids)
	}

	if moved > 0 {
		if err := followFaces(tx, targets, faceScope); err != nil {
			return 0, err
		}
	}

	if err := deleteEmptyFaceGroups(tx); err != nil {
		return 0, err
	}

	return moved, nil
}

// the part of a person in a scope
type faceSplit struct {
	groupID int
	scope   FaceScope
}

func scopeLess(a, b FaceScope) bool {
	if a.UserGroupID != b.UserGroupID {
		return a.UserGroupID > b.UserGroupID // groups first
	}
	return a.UserID < b.UserID
}

// followFaces moves pins and rejections of split persons to the part the
// user, or the face, now belongs to.
func followFaces(tx *gorm.DB, targets map[faceSplit]int, faceScope map[int]FaceScope) error {
	type key = faceSplit

	var groups []FaceGroup
	if err := tx.Find(&groups).Error; err != nil {
		return err
	}
	scopeOf := map[int]FaceScope{}
	for i := range groups {
		scopeOf[groups[i].ID] = groups[i].Scope()
	}

	// a rejection says a face isn't a person: it holds for the part of the
	// person in the face's scope
	var rejections []FaceRejection
	if err := tx.Find(&rejections).Error; err != nil {
		return err
	}
	for _, r := range rejections {
		s := faceScope[r.ImageFaceID]
		if scopeOf[r.FaceGroupID] == s {
			continue
		}
		target, ok := targets[key{r.FaceGroupID, s}]
		if !ok {
			if err := tx.Delete(&FaceRejection{}, r.ID).Error; err != nil {
				return err
			}
			continue
		}
		var exists int64
		tx.Model(&FaceRejection{}).Where("image_face_id = ? AND face_group_id = ?", r.ImageFaceID, target).Count(&exists)
		if exists > 0 {
			if err := tx.Delete(&FaceRejection{}, r.ID).Error; err != nil {
				return err
			}
		} else if err := tx.Model(&FaceRejection{}).Where("id = ?", r.ID).Update("face_group_id", target).Error; err != nil {
			return err
		}
	}

	// a pin goes to the part of the person the user sees
	type member struct{ UserGroupID, UserID int }
	var members []member
	if err := tx.Table("user_group_members").Select("user_group_id, user_id").Scan(&members).Error; err != nil {
		return err
	}
	inGroup := map[member]bool{}
	for _, m := range members {
		inGroup[m] = true
	}
	sees := func(userID int, s FaceScope) bool {
		return s.UserID == userID || (s.UserGroupID != 0 && inGroup[member{s.UserGroupID, userID}])
	}

	var pins []PinnedFaceGroup
	if err := tx.Find(&pins).Error; err != nil {
		return err
	}
	for _, p := range pins {
		if sees(p.UserID, scopeOf[p.FaceGroupID]) {
			continue
		}
		target := 0
		for k, id := range targets {
			if k.groupID == p.FaceGroupID && sees(p.UserID, k.scope) && (target == 0 || k.scope.UserID == p.UserID) {
				target = id
			}
		}
		var exists int64
		if target != 0 {
			tx.Model(&PinnedFaceGroup{}).Where("user_id = ? AND face_group_id = ?", p.UserID, target).Count(&exists)
		}
		if target == 0 || exists > 0 {
			if err := tx.Delete(&PinnedFaceGroup{}, p.ID).Error; err != nil {
				return err
			}
		} else if err := tx.Model(&PinnedFaceGroup{}).Where("id = ?", p.ID).Update("face_group_id", target).Error; err != nil {
			return err
		}
	}

	return nil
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
		log.Printf("Failed to sort the faces into the persons of their owners: %v\n", err)
		return
	}
	if moved > 0 {
		log.Printf("Moved %d faces to the persons of the owner of their photo\n", moved)
	}
}

// DeleteEmptyFaceGroups removes persons left without faces, e.g. after the
// photos of a folder were left out of face recognition.
func DeleteEmptyFaceGroups(tx *gorm.DB) error {
	return deleteEmptyFaceGroups(tx)
}
