package actions

import (
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/pkg/errors"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

// MinPasswordLength is the shortest password users may choose for themselves.
const MinPasswordLength = 6

// IsGuestAccount reports whether the user is the account the "Guest" button signs in as.
func IsGuestAccount(db *gorm.DB, user *models.User) (bool, error) {
	guest, err := GuestUser(db)
	if err != nil {
		return false, err
	}
	return guest != nil && guest.ID == user.ID, nil
}

// ChangeMyPassword sets a new password for the user after checking their current one.
// The guest account is refused: anyone may sign in as guest, so only an admin may set its password.
func ChangeMyPassword(db *gorm.DB, user *models.User, currentPassword string, newPassword string) error {
	isGuest, err := IsGuestAccount(db, user)
	if err != nil {
		return err
	}
	if isGuest {
		return errors.New("the guest account's password can only be changed by an admin")
	}

	if len([]rune(newPassword)) < MinPasswordLength {
		return errors.Errorf("the new password must have at least %d characters", MinPasswordLength)
	}

	if _, err := models.AuthorizeUser(db, user.Username, currentPassword); err != nil {
		if errors.Is(err, models.ErrorInvalidUserCredentials) {
			return errors.New("the current password is wrong")
		}
		return err
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(newPassword), 12)
	if err != nil {
		return errors.Wrap(err, "hash password")
	}
	return db.Model(&models.User{}).Where("id = ?", user.ID).Update("password", string(hashed)).Error
}
