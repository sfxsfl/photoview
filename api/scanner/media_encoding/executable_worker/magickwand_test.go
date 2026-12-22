package executable_worker

import (
	"path/filepath"
	"testing"
)

func TestMagickWandEncodeJpegRotated(t *testing.T) {
	wand := newMagickWand()
	defer wand.Terminate()

	input := "../../test_media/orient/left_arrow_normal_web.jpg"
	w, h, err := wand.IdentifyDimension(input)
	if err != nil {
		t.Fatalf("identify: %v", err)
	}

	for _, degrees := range []int{90, 180, 270} {
		output := filepath.Join(t.TempDir(), "rotated.jpg")
		if err := wand.EncodeJpegRotated(input, output, 90, degrees); err != nil {
			t.Fatalf("rotate by %d: %v", degrees, err)
		}
		rw, rh, err := wand.IdentifyDimension(output)
		if err != nil {
			t.Fatalf("identify rotated: %v", err)
		}
		wantW, wantH := w, h
		if degrees%180 != 0 {
			wantW, wantH = h, w
		}
		if rw != wantW || rh != wantH {
			t.Errorf("rotated by %d: got %dx%d, want %dx%d", degrees, rw, rh, wantW, wantH)
		}
	}
}
