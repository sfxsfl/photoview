package resolvers

import (
	"path"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"gorm.io/gorm"
)

// publishPlan lists the user's own photos of the person they may share with
// the group.
func publishPlan(db *gorm.DB, user *models.User, personID, groupID int) (*models.PublishPlan, error) {
	person, group, err := actions.PublishPersons(db, user, personID, groupID)
	if err != nil {
		return nil, err
	}
	root, err := actions.GroupRootAlbum(db, group)
	if err != nil {
		return nil, err
	}
	media, err := actions.PublishCandidates(db, user, person, group)
	if err != nil {
		return nil, err
	}
	return &models.PublishPlan{
		GroupName: group.Name,
		Folder:    path.Join(root.Title, actions.PublicFolderName),
		Media:     media,
	}, nil
}

// mediaPublication says who shared the photo into a group's Public folder,
// if anyone; where it came from only to who shared it.
func mediaPublication(db *gorm.DB, user *models.User, mediaID int) (*models.MediaPublication, error) {
	var pubs []models.PublishedMedia
	if err := db.Preload("User").Where("media_id = ?", mediaID).Find(&pubs).Error; err != nil {
		return nil, err
	}
	if len(pubs) == 0 {
		return nil, nil
	}
	p := pubs[0]
	result := &models.MediaPublication{OwnerName: p.User.Username, CanUndo: p.UserID == user.ID}
	if result.CanUndo {
		origin := p.OriginPath
		result.OriginFolder = &origin
	}
	return result, nil
}
