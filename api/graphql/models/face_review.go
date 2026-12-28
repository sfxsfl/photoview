package models

// ReviewFace is a face of a person to check: doubt is how little it looks
// like the person's reference faces.
type ReviewFace struct {
	ImageFace *ImageFace
	Doubt     float64
}

// FaceReview is what there is to check of a person.
type FaceReview struct {
	Faces       []*ReviewFace
	Confirmed   int
	Unconfirmed int
}
