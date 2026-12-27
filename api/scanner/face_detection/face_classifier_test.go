package face_detection

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	_ "github.com/photoview/photoview/api/test_utils/flags"
)

// descriptorAt is a descriptor at a squared distance of d*d from the origin
func descriptorAt(d float32) []float32 {
	desc := make([]float32, 128)
	desc[0] = d
	return desc
}

// descriptorAt2 is like descriptorAt, in the second dimension
func descriptorAt2(d float32) []float32 {
	desc := make([]float32, 128)
	desc[1] = d
	return desc
}

func sample(d float32, group int32, media int) faceSample {
	return faceSample{descriptor: descriptorAt(d), faceGroupID: group, mediaID: media}
}

func TestClassifyFace(t *testing.T) {
	named := map[int32]bool{1: true}

	t.Run("a close face joins the named person", func(t *testing.T) {
		samples := []faceSample{sample(0.1, 1, 10), sample(0.9, 2, 11)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named}); got != 1 {
			t.Errorf("expected person 1, got %d", got)
		}
	})

	t.Run("a person appears once per photo", func(t *testing.T) {
		samples := []faceSample{sample(0.1, 1, 10), sample(0.9, 2, 11)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 10, named: named}); got != -1 {
			t.Errorf("expected no match, as person 1 is on the photo already, got %d", got)
		}
	})

	t.Run("no clear winner between two persons", func(t *testing.T) {
		// distances 0.16 and 0.17: too similar to decide
		samples := []faceSample{sample(0.4, 1, 10), {descriptor: descriptorAt2(0.4123), faceGroupID: 3, mediaID: 12}}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: map[int32]bool{1: true, 3: true}}); got != -1 {
			t.Errorf("expected no match, got %d", got)
		}
	})

	t.Run("persons without a name need a closer face", func(t *testing.T) {
		// 0.4*0.4 = 0.16: close enough for a name, not for an unnamed person
		samples := []faceSample{sample(0.4, 2, 10)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named}); got != -1 {
			t.Errorf("expected no match for the unnamed person, got %d", got)
		}
		samples = []faceSample{sample(0.4, 1, 10)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named}); got != 1 {
			t.Errorf("expected the named person, got %d", got)
		}
	})

	t.Run("small faces need a closer face", func(t *testing.T) {
		samples := []faceSample{sample(0.4, 1, 10)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named, small: true}); got != -1 {
			t.Errorf("expected no match for a small face, got %d", got)
		}
	})

	t.Run("rejected persons are skipped", func(t *testing.T) {
		samples := []faceSample{sample(0.1, 1, 10)}
		q := faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named, rejected: map[int32]bool{1: true}}
		if got := classifyFace(samples, q); got != -1 {
			t.Errorf("expected no match, got %d", got)
		}
	})

	t.Run("one wrong face doesn't pull in more", func(t *testing.T) {
		// person 1: one stray face close by, its real faces far away
		samples := []faceSample{sample(0.05, 1, 10), sample(0.8, 1, 11), sample(0.8, 1, 12)}
		if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, named: named}); got != -1 {
			t.Errorf("expected no match, got %d", got)
		}
	})
}

func TestInsertNearest(t *testing.T) {
	var d []float32
	for _, x := range []float32{5, 1, 4, 2, 3} {
		d = insertNearest(d, x)
	}
	if len(d) != 3 || d[0] != 1 || d[1] != 2 || d[2] != 3 {
		t.Errorf("expected [1 2 3], got %v", d)
	}
}

func TestClassifyFaceWithinScope(t *testing.T) {
	stefan := models.FaceScope{UserID: 2}
	family := models.FaceScope{UserGroupID: 1}
	samples := []faceSample{{descriptor: descriptorAt(0.1), faceGroupID: 1, mediaID: 10, scope: stefan}}

	if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, scope: family, named: map[int32]bool{1: true}}); got != -1 {
		t.Errorf("a family face must not join a private person, got %d", got)
	}
	if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0), mediaID: 99, scope: stefan, named: map[int32]bool{1: true}}); got != 1 {
		t.Errorf("expected stefan's person, got %d", got)
	}
}

// Dagmar (1) got faces of Wilfriede (2), who looks alike, from face
// recognition. Once Dagmar has enough confirmed faces, only these count.
func TestClassifyFaceByConfirmedFaces(t *testing.T) {
	named := map[int32]bool{1: true, 2: true}
	confirmed := func(s faceSample) faceSample { s.confirmed = true; return s }
	wilfriede := descriptorAt2(0.3)
	near := func(group int32, media int) faceSample {
		return faceSample{descriptor: descriptorAt2(0.31), faceGroupID: group, mediaID: media}
	}

	// wrong faces of Dagmar near Wilfriede, Wilfriede's own a bit further away
	samples := []faceSample{
		near(1, 10), near(1, 11), near(1, 12),
		{descriptor: descriptorAt2(0.45), faceGroupID: 2, mediaID: 13, confirmed: true},
		confirmed(sample(0.0, 1, 14)), confirmed(sample(0.01, 1, 15)),
	}
	if got := classifyFace(samples, faceQuery{descriptor: wilfriede, mediaID: 99, named: named}); got != 1 {
		t.Fatalf("with 2 confirmed faces all of Dagmar's count: expected Dagmar, got %d", got)
	}

	samples = append(samples, confirmed(sample(0.02, 1, 16)))
	if got := classifyFace(samples, faceQuery{descriptor: wilfriede, mediaID: 99, named: named}); got != 2 {
		t.Errorf("with 3 confirmed faces only these count: expected Wilfriede, got %d", got)
	}
	if got := classifyFace(samples, faceQuery{descriptor: descriptorAt(0.005), mediaID: 99, named: named}); got != 1 {
		t.Errorf("Dagmar is still recognized by her confirmed faces, got %d", got)
	}
}

// Mike's face (larger, first) looks a bit like Alicia (1), Alicia's face looks
// much more like her: one by one, Mike took Alicia and Alicia got Mike (2).
func TestClassifyFacesTogether(t *testing.T) {
	named := map[int32]bool{1: true, 2: true}
	samples := []faceSample{
		sample(0.0, 1, 10), sample(0.01, 1, 11), sample(0.02, 1, 12),
		{descriptor: descriptorAt2(0.5), faceGroupID: 2, mediaID: 13},
		{descriptor: descriptorAt2(0.51), faceGroupID: 2, mediaID: 14},
	}
	// Mike: about 0.042 from Alicia's faces, 0.09 from his own
	mike := make([]float32, 128)
	mike[0], mike[1] = 0.05, 0.2
	alicia := descriptorAt(0.01)
	queries := []faceQuery{
		{descriptor: mike, mediaID: 99, named: named},
		{descriptor: alicia, mediaID: 99, named: named},
	}
	if got := classifyFace(samples, queries[0]); got != 1 {
		t.Fatalf("by itself Mike's face is closest to Alicia, got %d", got)
	}
	got := classifyFaces(samples, queries)
	if got[1] != 1 {
		t.Errorf("expected Alicia's face to be Alicia, got %d", got[1])
	}
	if got[0] != 2 {
		t.Errorf("expected Mike's face to be Mike, got %v", got)
	}
}
