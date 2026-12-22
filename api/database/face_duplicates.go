package database

import (
	"log"
	"math"

	"github.com/photoview/photoview/api/graphql/models"
	"gorm.io/gorm"
)

// sameFaceTolerance is how far, as a fraction of the photo, two face boxes
// may differ and still be the same face found twice.
const sameFaceTolerance = 0.01

// RemoveDuplicateImageFaces deletes faces that were found a second time on
// the same photo, which earlier scans did whenever they made new thumbnails.
// Of each set the oldest face stays, with the person the user gave it; people
// left without faces are deleted. Returns how many faces were deleted.
func RemoveDuplicateImageFaces(db *gorm.DB) (int, error) {
	type faceRow struct {
		ID          int
		MediaID     int
		FaceGroupID int
		Rectangle   models.FaceRectangle
	}

	var rows []faceRow
	if err := db.Model(&models.ImageFace{}).
		Select("id", "media_id", "face_group_id", "rectangle").
		Order("media_id, id").
		Find(&rows).Error; err != nil {
		return 0, err
	}

	same := func(a, b models.FaceRectangle) bool {
		return math.Abs(a.MinX-b.MinX) <= sameFaceTolerance &&
			math.Abs(a.MaxX-b.MaxX) <= sameFaceTolerance &&
			math.Abs(a.MinY-b.MinY) <= sameFaceTolerance &&
			math.Abs(a.MaxY-b.MaxY) <= sameFaceTolerance
	}

	var duplicates []int
	touchedGroups := map[int]bool{}
	var kept []faceRow
	for i, row := range rows {
		if i == 0 || row.MediaID != rows[i-1].MediaID {
			kept = kept[:0]
		}
		duplicate := false
		for _, k := range kept {
			if same(k.Rectangle, row.Rectangle) {
				duplicate = true
				break
			}
		}
		if duplicate {
			duplicates = append(duplicates, row.ID)
			touchedGroups[row.FaceGroupID] = true
		} else {
			kept = append(kept, row)
		}
	}

	if len(duplicates) == 0 {
		return 0, nil
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		for start := 0; start < len(duplicates); start += 500 {
			end := min(start+500, len(duplicates))
			batch := duplicates[start:end]
			if err := tx.Where("image_face_id IN (?)", batch).Delete(&models.FaceRejection{}).Error; err != nil {
				return err
			}
			if err := tx.Where("id IN (?)", batch).Delete(&models.ImageFace{}).Error; err != nil {
				return err
			}
		}

		for groupID := range touchedGroups {
			var count int64
			if err := tx.Model(&models.ImageFace{}).Where("face_group_id = ?", groupID).Count(&count).Error; err != nil {
				return err
			}
			if count > 0 {
				continue
			}
			if err := tx.Where("face_group_id = ?", groupID).Delete(&models.PinnedFaceGroup{}).Error; err != nil {
				return err
			}
			if err := tx.Where("face_group_id = ?", groupID).Delete(&models.FaceRejection{}).Error; err != nil {
				return err
			}
			if err := tx.Delete(&models.FaceGroup{}, groupID).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}

	return len(duplicates), nil
}

func removeDuplicateImageFaces(db *gorm.DB) {
	removed, err := RemoveDuplicateImageFaces(db)
	if err != nil {
		log.Printf("Failed to remove faces that were found twice: %v\n", err)
		return
	}
	if removed > 0 {
		log.Printf("Removed %d faces that were found twice on the same photo\n", removed)
	}
}
