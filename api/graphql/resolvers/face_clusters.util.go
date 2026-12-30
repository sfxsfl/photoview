package resolvers

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"gorm.io/gorm"
)

// the most persons of a group shown at once: a user checks each face before
// naming them; a larger group is shown in parts
const maxClusterPersons = 48

// faceClusterPage returns the page of the groups the user may change: of
// each group the persons that are theirs and still have no name. A person
// named or merged since the grouping is left out.
func faceClusterPage(db *gorm.DB, user *models.User, state face_detection.FaceClusters, offset, limit int) (*models.FaceClusterList, error) {
	list := &models.FaceClusterList{
		Computing:  state.Computing,
		ComputedAt: state.ComputedAt,
		Clusters:   []*models.FaceCluster{},
	}

	var ids []int
	for _, c := range state.Clusters {
		ids = append(ids, c.FaceGroupIDs...)
		if c.SuggestionID != 0 {
			ids = append(ids, c.SuggestionID)
		}
	}
	// whether the user may name or merge each person, and whether it has a
	// name: naming changes a person for everybody
	named := map[int]bool{}
	const chunk = 500
	for start := 0; start < len(ids); start += chunk {
		var rows []struct {
			ID    int
			Label *string
		}
		if err := db.Model(&models.FaceGroup{}).Select("id", "label").
			Where("id IN (?)", ids[start:min(start+chunk, len(ids))]).
			Where("id IN (?)", models.EditableFaceGroupIDs(db, user)).
			Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			named[r.ID] = r.Label != nil && *r.Label != ""
		}
		// the user hid these from their people page: they are not asked about
		var hidden []int
		if err := models.HiddenFaceGroupIDs(db, user.ID).
			Where("face_group_id IN (?)", ids[start:min(start+chunk, len(ids))]).
			Pluck("face_group_id", &hidden).Error; err != nil {
			return nil, err
		}
		for _, id := range hidden {
			if !named[id] {
				delete(named, id)
			}
		}
	}

	type visibleCluster struct {
		ids        []int
		faces      int
		suggestion int
	}
	var visible []visibleCluster
	for _, c := range state.Clusters {
		v := visibleCluster{}
		for i, id := range c.FaceGroupIDs {
			if isNamed, ok := named[id]; ok && !isNamed {
				v.ids = append(v.ids, id)
				v.faces += c.FaceCounts[i]
			}
		}
		if len(v.ids) == 0 || (len(v.ids) == 1 && v.faces < 2) {
			continue
		}
		if named[c.SuggestionID] {
			v.suggestion = c.SuggestionID
		}
		counts := map[int]int{}
		for i, id := range c.FaceGroupIDs {
			counts[id] = c.FaceCounts[i]
		}
		for start := 0; start < len(v.ids); start += maxClusterPersons {
			part := visibleCluster{ids: v.ids[start:min(start+maxClusterPersons, len(v.ids))], suggestion: v.suggestion}
			for _, id := range part.ids {
				part.faces += counts[id]
			}
			if len(part.ids) == 1 && part.faces < 2 {
				continue
			}
			visible = append(visible, part)
		}
	}
	list.Total = len(visible)
	if offset >= len(visible) {
		return list, nil
	}
	page := visible[offset:min(offset+limit, len(visible))]

	// the persons of the page, read at once
	var pageIDs []int
	for _, v := range page {
		pageIDs = append(pageIDs, v.ids...)
		if v.suggestion != 0 {
			pageIDs = append(pageIDs, v.suggestion)
		}
	}
	var groups []*models.FaceGroup
	if len(pageIDs) > 0 {
		if err := db.Where("id IN (?)", pageIDs).Find(&groups).Error; err != nil {
			return nil, err
		}
	}
	if err := preloadFaceGroups(db, user, groups); err != nil {
		return nil, err
	}
	byID := make(map[int]*models.FaceGroup, len(groups))
	for _, g := range groups {
		byID[g.ID] = g
	}

	for _, v := range page {
		cluster := &models.FaceCluster{FaceGroups: []*models.FaceGroup{}, FaceCount: v.faces}
		for _, id := range v.ids {
			if g := byID[id]; g != nil {
				cluster.FaceGroups = append(cluster.FaceGroups, g)
			}
		}
		if v.suggestion != 0 {
			cluster.Suggestion = byID[v.suggestion]
		}
		list.Clusters = append(list.Clusters, cluster)
	}
	return list, nil
}
