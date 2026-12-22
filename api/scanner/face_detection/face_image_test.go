package face_detection

import (
	"bytes"
	"image"
	"image/color"
	_ "image/jpeg"
	"os"
	"testing"

	_ "github.com/photoview/photoview/api/test_utils/flags"
)

func TestFaceImageDataTurnsGrayscaleIntoColour(t *testing.T) {
	// a black and white photo, stored as a one channel JPEG
	path := "../test_media/orient/left_arrow_normal_web.jpg"

	data, err := faceImageData(path)
	if err != nil {
		t.Fatal(err)
	}

	config, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if format != "jpeg" || config.ColorModel == color.GrayModel {
		t.Errorf("got %s in %v, want a colour jpeg", format, config.ColorModel)
	}
	if config.Width != 400 || config.Height != 280 {
		t.Errorf("got %dx%d, want the size of the photo", config.Width, config.Height)
	}
}

func TestFaceImageDataKeepsColourPhotos(t *testing.T) {
	path := "../test_media/library/faces/boy1.jpg"

	data, err := faceImageData(path)
	if err != nil {
		t.Fatal(err)
	}

	original, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(data, original) {
		t.Error("a colour photo should be read as it is")
	}
}
