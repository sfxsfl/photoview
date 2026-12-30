package models

import (
	"bytes"
	"database/sql/driver"
	"encoding/binary"
	"fmt"
	"strconv"
	"strings"

	"github.com/photoview/photoview/api/database/drivers"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

type FaceGroup struct {
	Model
	Label *string
	// The person belongs to one user, or to the members of one group: see
	// FaceScope. Both are nil only before SyncFaceGroupOwners ran.
	OwnerUserID      *int `gorm:"index"`
	OwnerUserGroupID *int `gorm:"index"`
	// CoverImageFaceID is the face chosen to show the person, e.g. in the
	// circle on the people page; nil, or a face no longer of the person,
	// shows the newest face.
	CoverImageFaceID *int
	ImageFaces       []ImageFace `gorm:"constraint:OnDelete:CASCADE;"`
	// Preloaded holds what the people page shows of the person, read for a
	// whole page of persons at once; nil when it is to be read by itself.
	Preloaded *FaceGroupPreload `gorm:"-"`
}

// FaceGroupPreload is what a user sees of a person, read for many persons at
// once.
type FaceGroupPreload struct {
	ImageFaceCount int
	CoverFace      *ImageFace
	OwnerGroupName *string
	// Hidden says the user hid the person from their people page
	Hidden bool
	// CanEdit says the user may rename or merge the person
	CanEdit bool
}

type ImageFace struct {
	Model
	FaceGroupID int `gorm:"not null;index"`
	FaceGroup   *FaceGroup
	MediaID     int            `gorm:"not null;index"`
	Media       Media          `gorm:"constraint:OnDelete:CASCADE;"`
	Descriptor  FaceDescriptor `gorm:"not null"`
	Rectangle   FaceRectangle  `gorm:"not null"`
	// Manual faces were added by hand, by the name only: they have no
	// descriptor, their rectangle is the whole photo, and face recognition
	// leaves them out.
	Manual bool `gorm:"not null;default:false"`
	// FaceModel names the model that made the descriptor: "" for the built-in
	// dlib model, else the model of the external face service, e.g.
	// buffalo_l. Only descriptors of one model can be compared.
	FaceModel string `gorm:"size:32;not null;default:''"`
	// Confirmed faces were given their person by a user, rather than by face
	// recognition: they are the examples a named person is recognized by, and
	// analyzing the photo again keeps their person.
	Confirmed bool `gorm:"not null;default:false"`
}

// ManualFaceRectangle is the rectangle of a face added by hand: the whole photo.
var ManualFaceRectangle = FaceRectangle{MinX: 0, MaxX: 1, MinY: 0, MaxY: 1}

func (f *ImageFace) FillMedia(db *gorm.DB) error {
	if f.Media.ID != 0 {
		// media already exists
		return nil
	}

	if err := db.Model(&f).Association("Media").Find(&f.Media); err != nil {
		return err
	}

	return nil
}

// FaceDescriptor describes a face: 128 numbers for the built-in dlib model,
// 512 for the ArcFace models of the external face service.
type FaceDescriptor []float32

// GormDataType datatype used in database
func (FaceDescriptor) GormDBDataType(db *gorm.DB, field *schema.Field) string {
	switch drivers.GetDatabaseDriverType(db) {
	case drivers.MYSQL, drivers.SQLITE:
		return "BLOB"
	case drivers.POSTGRES:
		return "BYTEA"
	}
	return ""
}

// Scan tells GORM how to convert database data to Go format
func (fd *FaceDescriptor) Scan(value interface{}) error {
	byteValue, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("invalid face descriptor type %T", value)
	}
	values := make([]float32, len(byteValue)/4)
	if err := binary.Read(bytes.NewReader(byteValue), binary.LittleEndian, values); err != nil {
		return err
	}
	*fd = values
	return nil
}

// Value tells GORM how to save into the database
func (fd FaceDescriptor) Value() (driver.Value, error) {
	buf := new(bytes.Buffer)
	if err := binary.Write(buf, binary.LittleEndian, []float32(fd)); err != nil {
		return nil, err
	}

	// a face added by hand has no descriptor: an empty value, not NULL
	if buf.Len() == 0 {
		return []byte{}, nil
	}
	return buf.Bytes(), nil
}

// FaceRectangle stores a relative rectangle of a face in an image.
type FaceRectangle struct {
	MinX, MaxX float64
	MinY, MaxY float64
}

// Rotated returns the rectangle in the image rotated clockwise by degrees,
// a multiple of 90.
func (fr FaceRectangle) Rotated(degrees int) FaceRectangle {
	turns := ((degrees/90)%4 + 4) % 4
	for i := 0; i < turns; i++ {
		// a point (x, y) moves to (1-y, x)
		fr = FaceRectangle{
			MinX: 1 - fr.MaxY, MaxX: 1 - fr.MinY,
			MinY: fr.MinX, MaxY: fr.MaxX,
		}
	}
	return fr
}

// GormDataType datatype used in database
func (fr FaceRectangle) GormDataType() string {
	return "VARCHAR(64)"
}

// Scan tells GORM how to convert database data to Go format
func (fr *FaceRectangle) Scan(value interface{}) error {
	stringArray, ok := value.(string)
	if !ok {
		byteArray := value.([]uint8)
		stringArray = string(byteArray)
	}

	slices := strings.Split(stringArray, ":")

	if len(slices) != 4 {
		return fmt.Errorf("invalid face rectangle format, expected 4 values, got %d", len(slices))
	}

	var err error

	fr.MinX, err = strconv.ParseFloat(slices[0], 32)
	if err != nil {
		return err
	}

	fr.MaxX, err = strconv.ParseFloat(slices[1], 32)
	if err != nil {
		return err
	}

	fr.MinY, err = strconv.ParseFloat(slices[2], 32)
	if err != nil {
		return err
	}

	fr.MaxY, err = strconv.ParseFloat(slices[3], 32)
	if err != nil {
		return err
	}

	return nil
}

// Value tells GORM how to save into the database
func (fr FaceRectangle) Value() (driver.Value, error) {
	result := fmt.Sprintf("%f:%f:%f:%f", fr.MinX, fr.MaxX, fr.MinY, fr.MaxY)
	return result, nil
}
