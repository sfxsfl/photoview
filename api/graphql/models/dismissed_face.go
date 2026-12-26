package models

import "gorm.io/gorm"

// DismissedFace is a place on a photo the user said shows no face, e.g. a
// glass taken for one. Face detection does not find a face there again.
type DismissedFace struct {
	Model
	MediaID   int           `gorm:"not null;index"`
	Media     Media         `gorm:"constraint:OnDelete:CASCADE;"`
	Rectangle FaceRectangle `gorm:"not null"`
}

// DismissedFaceRectangles returns the dismissed places of the photos, by photo.
func DismissedFaceRectangles(db *gorm.DB) (map[int][]FaceRectangle, error) {
	var dismissed []DismissedFace
	if err := db.Select("media_id", "rectangle").Find(&dismissed).Error; err != nil {
		return nil, err
	}
	byMedia := map[int][]FaceRectangle{}
	for _, d := range dismissed {
		byMedia[d.MediaID] = append(byMedia[d.MediaID], d.Rectangle)
	}
	return byMedia, nil
}

// DeleteReplacedManualFaces deletes the faces added by hand on the photos
// whose person also has a found face there: a person is on a photo once.
func DeleteReplacedManualFaces(db *gorm.DB, mediaIDs []int) error {
	if len(mediaIDs) == 0 {
		return nil
	}
	// the ids first: MySQL can't delete from a table its subquery reads
	var ids []int
	if err := db.Table("image_faces AS hand").
		Joins("JOIN image_faces AS found ON found.media_id = hand.media_id AND found.face_group_id = hand.face_group_id AND found.manual = ?", false).
		Where("hand.media_id IN (?)", mediaIDs).
		Where("hand.manual = ?", true).
		Pluck("hand.id", &ids).Error; err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	return db.Where("id IN (?)", ids).Delete(&ImageFace{}).Error
}
