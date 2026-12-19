package actions

import (
	"strings"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

func findUserGroup(db *gorm.DB, groupID int) (*models.UserGroup, error) {
	var group models.UserGroup
	if err := db.First(&group, groupID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("group not found")
		}
		return nil, err
	}
	return &group, nil
}

func cleanGroupName(db *gorm.DB, name string, exceptID int) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", errors.New("group name must not be empty")
	}

	var count int64
	if err := db.Model(&models.UserGroup{}).Where("name = ? AND id != ?", name, exceptID).Count(&count).Error; err != nil {
		return "", err
	}
	if count > 0 {
		return "", errors.Errorf("a group named %q already exists", name)
	}

	return name, nil
}

func UserGroups(db *gorm.DB) ([]*models.UserGroup, error) {
	var groups []*models.UserGroup
	err := db.Order("name ASC").Find(&groups).Error
	return groups, err
}

func CreateUserGroup(db *gorm.DB, name string) (*models.UserGroup, error) {
	name, err := cleanGroupName(db, name, 0)
	if err != nil {
		return nil, err
	}

	group := models.UserGroup{Name: name}
	if err := db.Create(&group).Error; err != nil {
		return nil, err
	}
	return &group, nil
}

func RenameUserGroup(db *gorm.DB, groupID int, name string) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	name, err = cleanGroupName(db, name, groupID)
	if err != nil {
		return nil, err
	}

	if err := db.Model(group).Update("name", name).Error; err != nil {
		return nil, err
	}
	return group, nil
}

// DeleteUserGroup deletes the group. Its members and albums stay; members
// just lose access to albums they could only see through the group.
func DeleteUserGroup(db *gorm.DB, groupID int) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(group).Association("Members").Clear(); err != nil {
			return err
		}
		if err := tx.Model(group).Association("Albums").Clear(); err != nil {
			return err
		}
		return tx.Delete(group).Error
	})
	if err != nil {
		return nil, err
	}

	return group, nil
}

func UserGroupAddMember(db *gorm.DB, groupID int, userID int) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	var user models.User
	if err := db.First(&user, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("user not found")
		}
		return nil, err
	}

	// Association.Append skips users who are already members
	if err := db.Model(group).Association("Members").Append(&user); err != nil {
		return nil, err
	}
	return group, nil
}

func UserGroupRemoveMember(db *gorm.DB, groupID int, userID int) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	if err := db.Exec("DELETE FROM user_group_members WHERE user_group_id = ? AND user_id = ?", groupID, userID).Error; err != nil {
		return nil, err
	}
	return group, nil
}

// UserGroupAddAlbum lets the group see the album and all its sub-albums.
func UserGroupAddAlbum(db *gorm.DB, groupID int, album *models.Album) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	if err := models.AddAlbumTreeToGroup(db, groupID, album); err != nil {
		return nil, err
	}
	return group, nil
}

// UserGroupRemoveAlbum takes the album and its sub-albums away from the group.
// Nothing is deleted: the albums stay with their owners.
func UserGroupRemoveAlbum(db *gorm.DB, groupID int, albumID int) (*models.UserGroup, error) {
	group, err := findUserGroup(db, groupID)
	if err != nil {
		return nil, err
	}

	var album models.Album
	if err := db.First(&album, albumID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("album not found")
		}
		return nil, err
	}

	if err := models.RemoveAlbumTreeFromGroup(db, groupID, &album); err != nil {
		return nil, err
	}
	return group, nil
}

func UserGroupMembers(db *gorm.DB, group *models.UserGroup) ([]*models.User, error) {
	var members []*models.User
	err := db.
		Where("id IN (?)", db.Table("user_group_members").Select("user_id").Where("user_group_id = ?", group.ID)).
		Order("username ASC").
		Find(&members).Error
	return members, err
}

func UserGroupsOfUser(db *gorm.DB, user *models.User) ([]*models.UserGroup, error) {
	var groups []*models.UserGroup
	err := db.
		Where("id IN (?)", db.Table("user_group_members").Select("user_group_id").Where("user_id = ?", user.ID)).
		Order("name ASC").
		Find(&groups).Error
	return groups, err
}
