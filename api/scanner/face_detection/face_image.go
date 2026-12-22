package face_detection

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"os"

	"github.com/pkg/errors"
)

// faceImageData reads a thumbnail for face detection. The detector only reads
// colour JPEGs, so the thumbnail of a black and white photo, a one channel
// JPEG, is turned into a colour image first.
func faceImageData(path string) ([]byte, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, errors.Wrap(err, "read thumbnail")
	}

	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.ColorModel != color.GrayModel {
		// let the detector report images it can't read
		return data, nil
	}

	gray, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errors.Wrap(err, "decode grayscale thumbnail")
	}

	rgba := image.NewRGBA(gray.Bounds())
	draw.Draw(rgba, rgba.Bounds(), gray, gray.Bounds().Min, draw.Src)

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, rgba, &jpeg.Options{Quality: 95}); err != nil {
		return nil, errors.Wrap(err, "encode thumbnail in colour")
	}

	return buf.Bytes(), nil
}
