package face_detection

import (
	"math"
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
)

// A face the classifier compares new faces with.
type faceSample struct {
	descriptor  [128]float32
	faceGroupID int32
	imageFaceID int
	mediaID     int
	// whose person the face is: faces are compared within one scope only
	scope models.FaceScope
}

// The distances are squared euclidean distances between face descriptors.
// dlib, which makes the descriptors, treats faces closer than 0.6 (0.36
// squared) as the same person; children and siblings are often closer than
// that, so the limits here are stricter.
const (
	// a face joins a person with a name up to this distance
	namedPersonMaxDistance = 0.20
	// faces without a name are grouped together only when they are this close
	unnamedPersonMaxDistance = 0.15
	// faces this small give unreliable descriptors: they need to be very close
	smallFaceMaxDistance = 0.12
	// the best person must be clearly closer than the next one: its distance
	// at most this part of the distance to the second best person
	clearMatchRatio = 0.85
	// a person's distance is the mean of its nearest faces, not of only the
	// nearest one: one wrong face then doesn't pull in more wrong faces
	nearestFacesPerPerson = 3
	// faces narrower than this many pixels in the image searched count as small
	smallFaceWidth = 60
)

func descriptorDistance(a, b *[128]float32) float32 {
	var sum float32
	for i := range a {
		d := a[i] - b[i]
		sum += d * d
	}
	return sum
}

type faceQuery struct {
	descriptor [128]float32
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

	nearest := map[int32][]float32{}
	for i := range samples {
		s := &samples[i]
		if s.scope != q.scope || taken[s.faceGroupID] || q.rejected[s.faceGroupID] {
			continue
		}
		nearest[s.faceGroupID] = insertNearest(nearest[s.faceGroupID], descriptorDistance(&s.descriptor, &q.descriptor))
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

	limit := float32(unnamedPersonMaxDistance)
	if q.named[best.faceGroupID] {
		limit = namedPersonMaxDistance
	}
	if q.small {
		limit = min(limit, smallFaceMaxDistance)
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
