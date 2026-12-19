package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

// GuestUser returns the account guests sign in as, or nil if guest login is off.
// An account that was deleted or made admin since it was chosen turns guest login off.
func GuestUser(db *gorm.DB) (*models.User, error) {
	siteInfo, err := models.GetSiteInfo(db)
	if err != nil {
		return nil, err
	}
	if siteInfo.GuestUserID == nil {
		return nil, nil
	}

	var users []*models.User
	if err := db.Where("id = ?", *siteInfo.GuestUserID).Limit(1).Find(&users).Error; err != nil {
		return nil, err
	}
	if len(users) == 0 || users[0].Admin {
		return nil, nil
	}
	return users[0], nil
}

// SetGuestUser chooses the account guests sign in as; nil turns guest login off.
func SetGuestUser(db *gorm.DB, userID *int) (*models.User, error) {
	var user *models.User
	if userID != nil {
		var found models.User
		if err := db.First(&found, *userID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, errors.New("user not found")
			}
			return nil, err
		}
		if found.Admin {
			return nil, errors.New("an admin account cannot be the guest account")
		}
		user = &found
	}

	// Make sure the row exists before updating it
	if _, err := models.GetSiteInfo(db); err != nil {
		return nil, err
	}

	if err := db.Session(&gorm.Session{AllowGlobalUpdate: true}).
		Model(&models.SiteInfo{}).
		Update("guest_user_id", userID).Error; err != nil {
		return nil, err
	}

	return user, nil
}

// AuthorizeGuest returns the guest account to sign in as, or an error if guest login is off.
func AuthorizeGuest(db *gorm.DB) (*models.User, error) {
	user, err := GuestUser(db)
	if err != nil {
		return nil, err
	}
	if user == nil {
		return nil, errors.New("guest login is disabled")
	}
	return user, nil
}
