package face_detection

import (
	"log"
	"os"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/media_encoding"
	"github.com/photoview/photoview/api/scanner/media_encoding/executable_worker"
	"github.com/photoview/photoview/api/scanner/media_type"
	"github.com/pkg/errors"
)

// Faces are searched on an image this many pixels wide or high. The detector
// finds faces from about 80 pixels on: on the 1024 pixel thumbnail many faces
// of group photos are smaller than that, or give poor descriptors.
const faceSearchSize = 2048

// faceSearchImage returns the image to search the faces of the photo on, and
// a function to remove it again. Its orientation matches the thumbnail's, so
// rectangles relative to it fit the thumbnail too. The media needs its
// MediaURL loaded.
func faceSearchImage(media *models.Media) (string, func(), error) {
	noCleanup := func() {}

	var thumbnailPath, highResPath string
	for i := range media.MediaURL {
		url := media.MediaURL[i]
		url.Media = media
		switch url.Purpose {
		case models.PhotoThumbnail:
			if path, err := url.CachedPath(); err == nil {
				thumbnailPath = path
			}
		case models.PhotoHighRes:
			if path, err := url.CachedPath(); err == nil {
				if _, err := os.Stat(path); err == nil {
					highResPath = path
				}
			}
		}
	}
	if thumbnailPath == "" {
		return "", noCleanup, errors.New("thumbnail url is missing")
	}

	source := highResPath
	if source == "" && media.Rotation%360 == 0 {
		// a rotated photo has a rotated high-res image: the original isn't
		if mt := media_type.GetMediaType(media.Path); mt.IsImage() && mt.IsWebCompatible() {
			source = media.Path
		}
	}
	if source == "" || executable_worker.Magick == nil {
		return thumbnailPath, noCleanup, nil
	}

	tmp, err := os.CreateTemp("", "photoview-faces-*.jpg")
	if err != nil {
		return thumbnailPath, noCleanup, nil
	}
	tmp.Close()
	cleanup := func() { os.Remove(tmp.Name()) }

	if _, err := media_encoding.EncodeScaledJpeg(source, tmp.Name(), faceSearchSize); err != nil {
		log.Printf("Searching faces on the thumbnail of %s: %v\n", media.Path, err)
		cleanup()
		return thumbnailPath, noCleanup, nil
	}

	return tmp.Name(), cleanup, nil
}
