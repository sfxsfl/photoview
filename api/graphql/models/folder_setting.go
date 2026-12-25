package models

import (
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// FolderMode is what Photoview does with a folder and, unless they say
// otherwise, its subfolders.
type FolderMode string

const (
	// FolderModeNormal shows the folder's photos and searches them for faces
	FolderModeNormal FolderMode = "NORMAL"
	// FolderModeNoFaces shows the photos, but leaves face recognition out
	FolderModeNoFaces FolderMode = "NO_FACES"
	// FolderModeExclude leaves the folder out of Photoview altogether; the
	// files stay on the disk
	FolderModeExclude FolderMode = "EXCLUDE"
)

func (m FolderMode) IsValid() bool {
	switch m {
	case FolderModeNormal, FolderModeNoFaces, FolderModeExclude:
		return true
	}
	return false
}

func (m *FolderMode) UnmarshalGQL(v any) error {
	str, ok := v.(string)
	if !ok {
		return fmt.Errorf("enums must be strings")
	}
	*m = FolderMode(str)
	if !m.IsValid() {
		return fmt.Errorf("%s is not a valid FolderMode", str)
	}
	return nil
}

func (m FolderMode) MarshalGQL(w io.Writer) {
	fmt.Fprint(w, strconv.Quote(string(m)))
}

// FolderSetting is what a user chose for a folder in the folder explorer. A
// folder without one does what its parent does. An excluded folder takes all
// its subfolders with it; a folder without face recognition may switch it on
// again for a subfolder.
//
// Settings are kept by path rather than by album, since an excluded folder
// has no album.
type FolderSetting struct {
	Model
	Path     string     `gorm:"not null"`
	PathHash string     `gorm:"not null;unique"`
	Mode     FolderMode `gorm:"not null;size:16"`
}

// FolderSettings are all folder settings by path.
type FolderSettings map[string]FolderMode

// LoadFolderSettings returns all folder settings. There are only as many as
// the users set by hand, so they are read at once.
func LoadFolderSettings(db *gorm.DB) (FolderSettings, error) {
	var rows []FolderSetting
	if err := db.Select("path", "mode").Find(&rows).Error; err != nil {
		return nil, err
	}
	settings := FolderSettings{}
	for _, r := range rows {
		settings[path.Clean(r.Path)] = r.Mode
	}
	return settings, nil
}

// Mode is what applies to the folder: excluded when it or any folder above it
// is, otherwise the nearest setting on the way up, and normal without one.
func (s FolderSettings) Mode(folder string) FolderMode {
	nearest := FolderMode("")
	for p := path.Clean(folder); ; p = path.Dir(p) {
		mode, ok := s[p]
		if ok && mode == FolderModeExclude {
			return FolderModeExclude
		}
		if ok && nearest == "" {
			nearest = mode
		}
		if p == "/" || p == "." {
			break
		}
	}
	if nearest == "" {
		return FolderModeNormal
	}
	return nearest
}

// Excluded tells whether the folder is left out of Photoview.
func (s FolderSettings) Excluded(folder string) bool {
	return s.Mode(folder) == FolderModeExclude
}

// FacesExcluded tells whether photos in the folder are left out of face
// recognition, the folder being excluded altogether included.
func (s FolderSettings) FacesExcluded(folder string) bool {
	return s.Mode(folder) != FolderModeNormal
}

// MediaFacesExcluded tells whether face recognition leaves out the media,
// going by the folder of its file.
func MediaFacesExcluded(db *gorm.DB, media *Media) (bool, error) {
	settings, err := LoadFolderSettings(db)
	if err != nil {
		return false, err
	}
	return settings.FacesExcluded(path.Dir(media.Path)), nil
}

// IsPathInside tells whether p is the folder dir or lies below it.
func IsPathInside(p, dir string) bool {
	p, dir = path.Clean(p), path.Clean(dir)
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}

// Folder is a directory as the folder explorer shows it.
type Folder struct {
	Path string
	Name string
	// Mode is what the user set for this folder; nil when it does what its
	// parent does
	Mode *FolderMode
	// EffectiveMode is what applies, inherited from above where not set
	EffectiveMode FolderMode
	HasSubfolders bool
	FileCount     int
	// AlbumID is the album of the folder, when Photoview shows it
	AlbumID *int
	// CanEdit tells whether the user may change the folder's settings
	CanEdit bool
	// Protected folders hold the folder of a user or a group, which can't be
	// excluded without taking it away from them
	Protected bool
}
