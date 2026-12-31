package models

import (
	db_drivers "github.com/photoview/photoview/api/database/drivers"
	"github.com/pkg/errors"
	"gorm.io/gorm"
)

type SiteInfo struct {
	InitialSetup         bool `gorm:"not null"`
	PeriodicScanInterval int  `gorm:"not null"`
	ConcurrentWorkers    int  `gorm:"not null"`
	// GuestUserID is the account the "Guest" button on the login page signs in as, without a password.
	// Guest login is off while it is nil.
	GuestUserID *int
	// ExifRefreshVersion is the last version of reading the EXIF data that
	// was applied to all media; see scanner_tasks.RefreshEXIFOnce
	ExifRefreshVersion int `gorm:"not null;default:0"`
	// TagShareVersion is the last change of how tags are shared that was
	// applied to the tags there are; see actions.MigrateTagShares
	TagShareVersion int `gorm:"not null;default:0"`
}

func (SiteInfo) TableName() string {
	return "site_info"
}

func DefaultSiteInfo(db *gorm.DB) SiteInfo {
	defaultConcurrentWorkers := 3
	if db_drivers.SQLITE.MatchDatabase(db) {
		defaultConcurrentWorkers = 1
	}

	return SiteInfo{
		InitialSetup:         true,
		PeriodicScanInterval: 0,
		ConcurrentWorkers:    defaultConcurrentWorkers,
	}
}

// GetSiteInfo gets the site info row from the database, and creates it if it does not exist
func GetSiteInfo(db *gorm.DB) (*SiteInfo, error) {

	var siteInfo []*SiteInfo

	if err := db.Limit(1).Find(&siteInfo).Error; err != nil {
		return nil, errors.Wrap(err, "get site info from database")
	}

	if len(siteInfo) == 0 {
		newSiteInfo := DefaultSiteInfo(db)

		if err := db.Create(&newSiteInfo).Error; err != nil {
			return nil, errors.Wrap(err, "initialize site_info")
		}

		return &newSiteInfo, nil
	} else {
		return siteInfo[0], nil
	}
}
