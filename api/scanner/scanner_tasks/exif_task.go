package scanner_tasks

import (
	"context"
	"errors"
	"fmt"
	stdlog "log"

	"gorm.io/gorm"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/scanner/externaltools/exif"
	"github.com/photoview/photoview/api/scanner/scanner_task"
)

type ExifTask struct {
	scanner_task.ScannerTaskBase
}

func (t ExifTask) AfterMediaFound(ctx scanner_task.TaskContext, media *models.Media, newMedia bool) error {
	if !newMedia {
		return nil
	}

	if err := SaveEXIF(ctx.GetDB(), media); err != nil {
		log.Warn(ctx, "SaveEXIF failed", "title", media.Title, "error", err, "path", media.Path)
	}

	return nil
}

// SaveEXIF scans the media file for exif metadata and saves it in the database if found
func SaveEXIF(tx *gorm.DB, media *models.Media) error {
	// Check if EXIF data already exists
	if media.ExifID != nil {
		var e models.MediaEXIF
		var err error
		if err = tx.First(&e, media.ExifID).Error; err == nil {
			return nil
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return fmt.Errorf("failed to get EXIF for %q from database: %w", media.Path, err)
		}
		log.Warn(
			tx.Statement.Context,
			"EXIF metadata not found in database, will re-parse it",
			"path", media.Path,
			"error", err,
		)
		media.ExifID = nil
	}

	exifData, err := exif.Parse(media.Path)
	if err != nil {
		return fmt.Errorf("failed to parse exif data: %w", err)
	}

	if exifData == nil {
		return nil
	}

	// Add EXIF to database and link to media
	if err := tx.Model(media).Association("Exif").Replace(exifData); err != nil {
		return fmt.Errorf("failed to save media exif to database: %w", err)
	}

	if err := models.SetFileTags(tx, media.ID, exifData.Keywords); err != nil {
		return fmt.Errorf("failed to save the keywords of %s: %w", media.Path, err)
	}

	// The date a photo was taken orders the timeline: it must be set before
	// saving, otherwise the media keeps the date of the file
	if exifData.DateShot != nil && !exifData.DateShot.Equal(media.DateShot) {
		if err := tx.Model(media).Update("date_shot", *exifData.DateShot).Error; err != nil {
			return fmt.Errorf("failed to update EXIF metadata for the media %s: %w", media.Path, err)
		}
		media.DateShot = *exifData.DateShot
	}

	return nil
}

// RefreshEXIF reads the EXIF data of the media again, replaces the stored
// data with it and takes over the date the photo was taken.
func RefreshEXIF(tx *gorm.DB, media *models.Media) error {
	exifData, err := exif.Parse(media.Path)
	if err != nil {
		return fmt.Errorf("failed to parse exif data: %w", err)
	}
	if exifData == nil {
		return nil
	}

	if media.ExifID != nil {
		// all fields, also those that are empty now
		if err := tx.Model(&models.MediaEXIF{}).Where("id = ?", *media.ExifID).
			Select("*").Omit("id", "created_at").Updates(exifData).Error; err != nil {
			return fmt.Errorf("failed to update media exif: %w", err)
		}
	} else if err := tx.Model(media).Association("Exif").Replace(exifData); err != nil {
		return fmt.Errorf("failed to save media exif to database: %w", err)
	}

	if err := models.SetFileTags(tx, media.ID, exifData.Keywords); err != nil {
		return fmt.Errorf("failed to save the keywords of %s: %w", media.Path, err)
	}

	if exifData.DateShot != nil && !exifData.DateShot.Equal(media.DateShot) {
		if err := tx.Model(media).Update("date_shot", *exifData.DateShot).Error; err != nil {
			return fmt.Errorf("failed to update the date of %s: %w", media.Path, err)
		}
		media.DateShot = *exifData.DateShot
	}

	return nil
}

// The version of reading EXIF data. Raise it when reading gets better, e.g.
// reads more dates, so that the next start reads all media again.
// 2: also stores the size and checksum of files scanned before checksums
// existed, for the duplicate search.
// 3: also takes over the keywords of the files as tags.
const exifRefreshVersion = 3

// RefreshEXIFOnce reads the EXIF data of all media again, once per
// exifRefreshVersion. EXIF data used to be read only when a media was found
// first, so media scanned while reading failed, or before reading took the
// date over, never got it.
func RefreshEXIFOnce(db *gorm.DB) {
	siteInfo, err := models.GetSiteInfo(db)
	if err != nil {
		log.Error(context.Background(), "Reading EXIF data again: no site info", "error", err)
		return
	}
	if siteInfo.ExifRefreshVersion >= exifRefreshVersion {
		return
	}

	var mediaIDs []int
	if err := db.Model(&models.Media{}).Order("id").Pluck("id", &mediaIDs).Error; err != nil {
		log.Error(context.Background(), "Reading EXIF data again: listing media failed", "error", err)
		return
	}

	stdlog.Printf("Reading the EXIF data of %d media again\n", len(mediaIDs))
	redated := 0
	for i, id := range mediaIDs {
		var media models.Media
		if err := db.First(&media, id).Error; err != nil {
			continue
		}
		before := media.DateShot
		if err := RefreshEXIF(db, &media); err != nil {
			log.Warn(context.Background(), "Reading EXIF data again failed", "path", media.Path, "error", err)
			continue
		}
		if !media.DateShot.Equal(before) {
			redated++
		}
		// size and checksum of the file, unless known and unchanged
		if err := UpdateChecksum(db, &media); err != nil {
			log.Warn(context.Background(), "Computing the checksum failed", "path", media.Path, "error", err)
		}
		if (i+1)%1000 == 0 {
			stdlog.Printf("Read the EXIF data of %d of %d media again\n", i+1, len(mediaIDs))
		}
	}

	if err := db.Model(&models.SiteInfo{}).Where("1 = 1").Update("exif_refresh_version", exifRefreshVersion).Error; err != nil {
		log.Error(context.Background(), "Reading EXIF data again: saving the version failed", "error", err)
	}
	stdlog.Printf("Read the EXIF data of %d media again: %d got another date\n", len(mediaIDs), redated)
}
