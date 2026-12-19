package scanner_tasks

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"

	"gorm.io/gorm"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/scanner/scanner_task"
)

// ChecksumTask stores a SHA-256 checksum of every media file, so duplicates
// can be found by their content.
type ChecksumTask struct {
	scanner_task.ScannerTaskBase
}

func (t ChecksumTask) AfterMediaFound(ctx scanner_task.TaskContext, media *models.Media, newMedia bool) error {
	if err := UpdateChecksum(ctx.GetDB(), media); err != nil {
		// A missing checksum only keeps the file out of the duplicate search
		log.Warn(ctx, "Failed to compute checksum", "path", media.Path, "error", err)
	}

	return nil
}

// UpdateChecksum computes and saves the checksum of the media file, unless
// the file's size and modification time show it is unchanged since the last time.
func UpdateChecksum(db *gorm.DB, media *models.Media) error {
	info, err := os.Stat(media.Path)
	if err != nil {
		return err
	}

	size := info.Size()
	modTime := info.ModTime().UnixNano()

	if media.Checksum != nil && media.FileSize != nil && media.FileModTime != nil &&
		*media.FileSize == size && *media.FileModTime == modTime {
		return nil
	}

	checksum, err := fileChecksum(media.Path)
	if err != nil {
		return err
	}

	if err := db.Model(media).Updates(map[string]any{
		"checksum":      checksum,
		"file_size":     size,
		"file_mod_time": modTime,
	}).Error; err != nil {
		return fmt.Errorf("save checksum: %w", err)
	}

	media.Checksum = &checksum
	media.FileSize = &size
	media.FileModTime = &modTime

	return nil
}

func fileChecksum(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()

	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", fmt.Errorf("read %q: %w", path, err)
	}

	return hex.EncodeToString(hash.Sum(nil)), nil
}
