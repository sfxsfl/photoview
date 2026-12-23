package database

import (
	"log"

	"gorm.io/gorm"
)

// ApplyExifDates sets the date of each media to the date its EXIF data says it
// was taken. A scanner bug saved the media before taking over that date, so
// media kept the date of its file, e.g. when it was copied, and the timeline
// mixed old and new photos. It returns the number of media corrected.
func ApplyExifDates(db *gorm.DB) (int64, error) {
	exifDate := "(SELECT media_exif.date_shot FROM media_exif WHERE media_exif.id = media.exif_id)"

	result := db.Exec(
		"UPDATE media SET date_shot = " + exifDate +
			" WHERE media.exif_id IS NOT NULL AND EXISTS (SELECT 1 FROM media_exif" +
			" WHERE media_exif.id = media.exif_id AND media_exif.date_shot IS NOT NULL" +
			" AND media_exif.date_shot <> media.date_shot)")

	return result.RowsAffected, result.Error
}

func applyExifDates(db *gorm.DB) {
	corrected, err := ApplyExifDates(db)
	if err != nil {
		log.Printf("Failed to apply EXIF dates to media: %v\n", err)
		return
	}
	if corrected > 0 {
		log.Printf("Set the date of %d media to the date of their EXIF data\n", corrected)
	}
}
