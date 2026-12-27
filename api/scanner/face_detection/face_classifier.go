package face_detection

import (
	"math"
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
)

// A face found on a photo
type foundFace struct {
	descriptor []float32
	// the model that made the descriptor, "" for the built-in one
	model     string
	rectangle models.FaceRectangle
	// too small for a reliable descriptor
	small bool
}

// A face the classifier compares new faces with.
type faceSample struct {
	descriptor []float32
	// the model that made the descriptor: only descriptors of one model can
	// be compared
	model       string
	faceGroupID int32
	imageFaceID int
	mediaID     int
	// whose person the face is: faces are compared within one scope only
	scope models.FaceScope
	// a user gave the face its person
	confirmed bool
}

// faceMetric holds the limits for the descriptors of one model. The
// distances are squared euclidean distances between face descriptors.
type faceMetric struct {
	// a face joins a person with a name up to this distance
	namedMax float32
	// faces without a name are grouped together only when they are this close
	unnamedMax float32
	// faces this small give unreliable descriptors: they need to be very close
	smallMax float32
	// a face of a named person that is further than this from the person's
	// other faces, as mean of the nearest ones, was most likely given to it by
	// mistake
	outlier float32
}

// dlib, the built-in model, treats faces closer than 0.6 (0.36 squared) as
// the same person; children and siblings are often closer than that, so the
// limits here are stricter.
var dlibMetric = faceMetric{namedMax: 0.20, unnamedMax: 0.15, smallMax: 0.12, outlier: 0.25}

// ArcFace, the model of the external face service, makes descriptors of
// length 1: the squared distance is 2·(1 − cosine similarity). Faces of one
// person have a similarity from about 0.4 on, of different persons mostly
// below 0.25. The limits come from the settings, see externalMetric; this is
// the outlier limit.
var arcFaceMetric = faceMetric{outlier: 1.30}

// metricFor returns the limits for the descriptors of the model: "" is the
// built-in dlib model, any other is an external model.
func metricFor(model string) faceMetric {
	if model == "" {
		return dlibMetric
	}
	return externalMetric()
}

const (
	// the best person must be clearly closer than the next one: its distance
	// at most this part of the distance to the second best person
	clearMatchRatio = 0.85
	// a person's distance is the mean of its nearest faces, not of only the
	// nearest one: one wrong face then doesn't pull in more wrong faces
	nearestFacesPerPerson = 3
	// a named person with at least this many confirmed faces is recognized
	// by its confirmed faces only
	minConfirmedFaces = 3
	// faces narrower than this many pixels in the image searched count as small
	smallFaceWidth = 60
)

func descriptorDistance(a, b []float32) float32 {
	if len(a) != len(b) {
		return float32(math.Inf(1))
	}
	var sum float32
	for i := range a {
		d := a[i] - b[i]
		sum += d * d
	}
	return sum
}

type faceQuery struct {
	descriptor []float32
	model      string
	// the photo the face is on: a person appears at most once on a photo
	mediaID int
	scope   models.FaceScope
	small   bool
	// persons that have a name
	named map[int32]bool
	// persons the user said this face isn't
	rejected map[int32]bool
}

// classifyFace returns the person the face belongs to, or -1 when no person
// matches clearly enough.
func classifyFace(samples []faceSample, q faceQuery) int32 {
	// persons already on the photo
	taken := map[int32]bool{}
	for i := range samples {
		if samples[i].mediaID == q.mediaID && samples[i].scope == q.scope {
			taken[samples[i].faceGroupID] = true
		}
	}

	usable := func(s *faceSample) bool {
		return s.scope == q.scope && s.model == q.model && !taken[s.faceGroupID] && !q.rejected[s.faceGroupID]
	}

	// A named person with enough faces a user confirmed is recognized by
	// these only: faces recognition gave the person wrongly would otherwise
	// pull in more wrong faces, e.g. of a relative who looks alike.
	confirmed := map[int32]int{}
	for i := range samples {
		s := &samples[i]
		if s.confirmed && q.named[s.faceGroupID] && usable(s) {
			confirmed[s.faceGroupID]++
		}
	}

	nearest := map[int32][]float32{}
	for i := range samples {
		s := &samples[i]
		if !usable(s) {
			continue
		}
		if !s.confirmed && confirmed[s.faceGroupID] >= minConfirmedFaces {
			continue
		}
		nearest[s.faceGroupID] = insertNearest(nearest[s.faceGroupID], descriptorDistance(s.descriptor, q.descriptor))
	}

	type candidate struct {
		faceGroupID int32
		distance    float32
	}
	candidates := make([]candidate, 0, len(nearest))
	for id, distances := range nearest {
		var sum float32
		for _, d := range distances {
			sum += d
		}
		candidates = append(candidates, candidate{id, sum / float32(len(distances))})
	}
	if len(candidates) == 0 {
		return -1
	}
	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].distance != candidates[j].distance {
			return candidates[i].distance < candidates[j].distance
		}
		return candidates[i].faceGroupID < candidates[j].faceGroupID
	})

	best := candidates[0]
	second := float32(math.Inf(1))
	if len(candidates) > 1 {
		second = candidates[1].distance
	}

	metric := metricFor(q.model)
	limit := metric.unnamedMax
	if q.named[best.faceGroupID] {
		limit = metric.namedMax
	}
	if q.small {
		limit = min(limit, metric.smallMax)
	}

	if best.distance > limit || best.distance > clearMatchRatio*second {
		return -1
	}
	return best.faceGroupID
}

// insertNearest keeps the nearestFacesPerPerson smallest distances, sorted.
func insertNearest(distances []float32, d float32) []float32 {
	i := sort.Search(len(distances), func(i int) bool { return distances[i] > d })
	if i >= nearestFacesPerPerson {
		return distances
	}
	distances = append(distances, 0)
	copy(distances[i+1:], distances[i:])
	distances[i] = d
	if len(distances) > nearestFacesPerPerson {
		distances = distances[:nearestFacesPerPerson]
	}
	return distances
}
