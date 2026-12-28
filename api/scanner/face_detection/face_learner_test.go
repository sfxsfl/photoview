package face_detection

import (
	"math"
	"math/rand"
	"testing"

	_ "github.com/photoview/photoview/api/test_utils/flags"
)

// unitAround returns n descriptors of length 1 scattered around center.
func unitAround(rng *rand.Rand, center []float32, spread float64, n int) [][]float32 {
	result := make([][]float32, n)
	for k := range result {
		d := make([]float32, len(center))
		var norm float64
		for i := range d {
			d[i] = center[i] + float32(rng.NormFloat64()*spread)
			norm += float64(d[i] * d[i])
		}
		for i := range d {
			d[i] /= float32(math.Sqrt(norm))
		}
		result[k] = d
	}
	return result
}

func randomUnit(rng *rand.Rand, dim int) []float32 {
	return unitAround(rng, make([]float32, dim), 1, 1)[0]
}

func init() {
	// the tests check the models right away
	learnAsync = false
}

func TestTrainPersonModel(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	const dim = 128
	a, b := randomUnit(rng, dim), randomUnit(rng, dim)
	// two persons that look alike: their centers close together
	for i := range b {
		b[i] = 0.6*a[i] + 0.4*b[i]
	}

	model := trainPersonModel(unitAround(rng, a, 0.06, 40), unitAround(rng, b, 0.06, 200))
	if model == nil {
		t.Fatal("expected a model")
	}

	wrong := 0
	for _, d := range unitAround(rng, a, 0.06, 100) {
		if model.probability(d) < learnedReject {
			wrong++
		}
	}
	for _, d := range unitAround(rng, b, 0.06, 100) {
		if model.probability(d) >= learnedReject {
			wrong++
		}
	}
	if wrong > 5 {
		t.Errorf("expected at most 5 of 200 faces told wrongly, got %d", wrong)
	}

	if trainPersonModel(nil, unitAround(rng, b, 0.06, 5)) != nil {
		t.Error("expected no model without examples")
	}
}

func TestTrainPersonModels(t *testing.T) {
	rng := rand.New(rand.NewSource(2))
	const dim = 64
	a, b := randomUnit(rng, dim), randomUnit(rng, dim)

	var samples []faceSample
	id := 0
	add := func(descriptors [][]float32, group int32, confirmed bool) {
		for _, d := range descriptors {
			id++
			samples = append(samples, faceSample{descriptor: d, model: "m", faceGroupID: group, imageFaceID: id, mediaID: id, confirmed: confirmed})
		}
	}
	add(unitAround(rng, a, 0.05, 6), 1, true)
	add(unitAround(rng, b, 0.05, 4), 2, true)
	// faces of b users said aren't person 1
	add(unitAround(rng, b, 0.05, 3), 3, false)
	rejected := map[int]map[int32]bool{11: {1: true}, 12: {1: true}, 13: {1: true}}
	named := map[int32]bool{1: true, 2: true}

	learned := trainPersonModels(samples, named, rejected)
	m := learned[learnedKey{1, "m"}]
	if m == nil {
		t.Fatal("expected a model of person 1")
	}
	if m.positives != 6 || m.negatives != 7 {
		t.Errorf("expected 6 examples and 7 counter-examples, got %d and %d", m.positives, m.negatives)
	}
	// person 2 has too few confirmed faces
	if learned[learnedKey{2, "m"}] != nil {
		t.Error("expected no model of person 2")
	}

	t.Run("too few counter-examples", func(t *testing.T) {
		learned := trainPersonModels(samples[:8], named, nil)
		if learned[learnedKey{1, "m"}] != nil {
			t.Error("expected no model with 2 counter-examples")
		}
	})

	t.Run("persons without a name have no model", func(t *testing.T) {
		learned := trainPersonModels(samples, map[int32]bool{2: true}, rejected)
		if len(learned) != 0 {
			t.Errorf("expected no models, got %d", len(learned))
		}
	})
}

// A face closer to the faces of one person may still be another's: the model
// learned what tells the two apart.
func TestClassifyFaceWithLearnedModel(t *testing.T) {
	at := func(x, y float32) []float32 {
		d := make([]float32, 128)
		d[0], d[1] = x, y
		return d
	}
	var samples []faceSample
	id := 0
	add := func(d []float32, group int32) {
		id++
		samples = append(samples, faceSample{descriptor: d, faceGroupID: group, imageFaceID: id, mediaID: id, confirmed: true})
	}
	// person 1 seen from many sides (y), person 2 always the same, a bit off
	// in x
	for _, y := range []float32{-0.5, -0.25, 0, 0.25, 0.5} {
		add(at(0, y), 1)
	}
	for _, y := range []float32{-0.02, -0.01, 0, 0.01, 0.02, 0.03} {
		add(at(0.15, y), 2)
	}
	named := map[int32]bool{1: true, 2: true}
	q := faceQuery{descriptor: at(0.15, 0.45), mediaID: 999, named: named}

	if got := classifyFace(samples, q); got != 1 {
		t.Fatalf("expected person 1 by distance alone, got %d", got)
	}

	q.learned = trainPersonModels(samples, named, nil)
	if q.learned[learnedKey{1, ""}] == nil {
		t.Fatal("expected a model of person 1")
	}
	if got := classifyFace(samples, q); got == 1 {
		t.Errorf("expected the learned model to tell the face isn't person 1")
	}
	if got := classifyFaces(samples, []faceQuery{q}); got[0] == 1 {
		t.Errorf("expected the learned model to tell the face isn't person 1 together")
	}
}
