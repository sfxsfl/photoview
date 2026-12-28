package face_detection

import (
	"math"
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
)

// The learned recognition: per named person, a logistic regression on the face
// descriptors that tells the person's faces from the faces that are not theirs.
// It learns from what users said: the faces they confirmed for the person are
// examples, the faces they said aren't the person, and the confirmed faces of
// the other persons, are counter-examples. The distance to the person's faces
// alone can't tell two persons apart who look alike, e.g. siblings; the model
// learns what tells them apart.

const (
	// a person needs this many confirmed faces, and this many counter-examples,
	// for a model
	minLearnPositives = 5
	minLearnNegatives = 5
	// the most examples of each kind a model learns from: more take long and
	// add little
	maxLearnSamples = 500
	// a face the model gives a probability below this isn't the person, however
	// close it is to the person's faces
	learnedReject = 0.5
	// a face the model is this sure of may be a bit further from the person's
	// faces than the distance limit
	learnedAccept = 0.9
	// how much further, as factor of the distance limit
	learnedLimitFactor = 1.2

	learnIterations = 150
	learnRate       = 2.0
	learnMomentum   = 0.9
	learnL2         = 1e-3
)

// learnedKey names the model of a person for the descriptors of one face model.
type learnedKey struct {
	faceGroupID int32
	model       string
}

// personModel tells the faces of one person from other faces.
type personModel struct {
	weights   []float32
	bias      float32
	positives int
	negatives int
}

// probability that the descriptor is a face of the person.
func (m *personModel) probability(descriptor []float32) float32 {
	if len(descriptor) != len(m.weights) {
		return 0.5
	}
	z := m.bias
	for i, w := range m.weights {
		z += w * descriptor[i]
	}
	return float32(1 / (1 + math.Exp(-float64(z))))
}

// trainPersonModel learns to tell positives from negatives. Both kinds count
// the same in total, however many there are of each.
func trainPersonModel(positives, negatives [][]float32) *personModel {
	if len(positives) == 0 || len(negatives) == 0 {
		return nil
	}
	dim := len(positives[0])
	type example struct {
		x      []float32
		y      float64
		weight float64
	}
	examples := make([]example, 0, len(positives)+len(negatives))
	for _, x := range positives {
		if len(x) == dim {
			examples = append(examples, example{x, 1, 0.5 / float64(len(positives))})
		}
	}
	for _, x := range negatives {
		if len(x) == dim {
			examples = append(examples, example{x, 0, 0.5 / float64(len(negatives))})
		}
	}

	// gradient descent with momentum on the weighted logistic loss
	w := make([]float64, dim)
	vw := make([]float64, dim)
	grad := make([]float64, dim)
	var b, vb float64
	for it := 0; it < learnIterations; it++ {
		for i := range grad {
			grad[i] = learnL2 * w[i]
		}
		var gradB float64
		for _, e := range examples {
			z := b
			for i, v := range e.x {
				z += w[i] * float64(v)
			}
			p := 1 / (1 + math.Exp(-z))
			g := e.weight * (p - e.y)
			for i, v := range e.x {
				grad[i] += g * float64(v)
			}
			gradB += g
		}
		for i := range w {
			vw[i] = learnMomentum*vw[i] - learnRate*grad[i]
			w[i] += vw[i]
		}
		vb = learnMomentum*vb - learnRate*gradB
		b += vb
	}

	m := &personModel{weights: make([]float32, dim), bias: float32(b), positives: len(positives), negatives: len(negatives)}
	for i := range w {
		m.weights[i] = float32(w[i])
	}
	return m
}

// spreadDescriptors returns at most n of the descriptors, spread over all.
func spreadDescriptors(descriptors [][]float32, n int) [][]float32 {
	if len(descriptors) <= n {
		return descriptors
	}
	spread := make([][]float32, n)
	for i := range spread {
		spread[i] = descriptors[i*len(descriptors)/n]
	}
	return spread
}

// trainPersonModels learns a model for each named person with enough
// confirmed faces and counter-examples. rejected holds, per face, the persons
// users said it isn't.
func trainPersonModels(samples []faceSample, named map[int32]bool, rejected map[int]map[int32]bool) map[learnedKey]*personModel {
	type scopeModel struct {
		scope models.FaceScope
		model string
	}
	scopeKey := func(s *faceSample) scopeModel {
		return scopeModel{s.scope, s.model}
	}

	positives := map[learnedKey][][]float32{}
	// the confirmed faces of the named persons, by scope and model
	confirmed := map[scopeModel][]int{}
	for i := range samples {
		s := &samples[i]
		if !s.confirmed || !named[s.faceGroupID] || len(s.descriptor) == 0 {
			continue
		}
		key := learnedKey{s.faceGroupID, s.model}
		positives[key] = append(positives[key], s.descriptor)
		confirmed[scopeKey(s)] = append(confirmed[scopeKey(s)], i)
	}

	// the faces users said aren't the person
	rejections := map[learnedKey][][]float32{}
	for i := range samples {
		s := &samples[i]
		for groupID := range rejected[s.imageFaceID] {
			if len(s.descriptor) > 0 {
				key := learnedKey{groupID, s.model}
				rejections[key] = append(rejections[key], s.descriptor)
			}
		}
	}

	// the scope of each person
	personScope := map[learnedKey]scopeModel{}
	for i := range samples {
		s := &samples[i]
		key := learnedKey{s.faceGroupID, s.model}
		if _, ok := positives[key]; ok {
			personScope[key] = scopeKey(s)
		}
	}

	keys := make([]learnedKey, 0, len(positives))
	for key, pos := range positives {
		if len(pos) >= minLearnPositives {
			keys = append(keys, key)
		}
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i].faceGroupID < keys[j].faceGroupID })

	result := make(map[learnedKey]*personModel, len(keys))
	for _, key := range keys {
		var others [][]float32
		for _, i := range confirmed[personScope[key]] {
			if samples[i].faceGroupID != key.faceGroupID {
				others = append(others, samples[i].descriptor)
			}
		}
		// what users said the person isn't counts most: all of it, then the
		// other persons' faces
		negatives := spreadDescriptors(rejections[key], maxLearnSamples)
		negatives = append(negatives, spreadDescriptors(others, maxLearnSamples-len(negatives))...)
		if len(negatives) < minLearnNegatives {
			continue
		}
		if m := trainPersonModel(spreadDescriptors(positives[key], maxLearnSamples), negatives); m != nil {
			result[key] = m
		}
	}
	return result
}
