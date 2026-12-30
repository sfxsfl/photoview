package models

import (
	"path"
	"strings"

	"github.com/photoview/photoview/api/log"
	"gorm.io/gorm"
)

// systemFileNames are files an operating system puts into photo folders by
// itself. exiftool takes Windows' thumbnail cache Thumbs.db for a FlashPix
// image, so without this list they became photos that never get a
// thumbnail, and blank album covers, as they are often a folder's newest file.
var systemFileNames = []string{
	"thumbs.db",
	"ehthumbs.db",
	"ehthumbs_vista.db",
	"desktop.ini",
	".ds_store",
}

// IsSystemFile reports whether the file is one of systemFileNames, whatever
// its case.
func IsSystemFile(filePath string) bool {
	name := strings.ToLower(path.Base(filePath))
	for _, systemName := range systemFileNames {
		if name == systemName {
			return true
		}
	}
	return false
}

// DeleteSystemFileMedia removes system files that earlier scans took for
// photos. It runs on every start and does nothing once they are gone.
func DeleteSystemFileMedia(db *gorm.DB) {
	result := db.Where("LOWER(title) IN (?)", systemFileNames).Delete(&Media{})
	if result.Error != nil {
		log.Error(nil, "Could not remove system files taken for photos", "error", result.Error)
		return
	}
	if result.RowsAffected > 0 {
		log.Info(nil, "Removed system files taken for photos", "count", result.RowsAffected)
	}
}
