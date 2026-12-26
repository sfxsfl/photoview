package face_detection

import (
	"math"
	"sort"

	"github.com/photoview/photoview/api/graphql/models"
)

// A face of a photo before the rebuild
type oldFace struct {
	id          int
	rectangle   models.FaceRectangle
	faceGroupID int32
	named       bool
}

// A face found by the rebuild
type rebuiltFace struct {
	mediaID int
	// whose persons the faces of the photo belong to
	scope models.FaceScope
	found foundFace
	// the face at the same place before the rebuild, or 0
	oldFaceID int
	// the person, 0 while not known; ids from firstNewPersonID on are persons
	// made by the rebuild
	faceGroupID int32
}

// New faces this close to an old one, by intersection over union, are at the
// same place.
const samePlaceOverlap = 0.4

// A face of a named person that is further than this from the person's other
// faces, as mean of the nearest ones, was most likely given to it by mistake.
const outlierDistance = 0.25

// ids of persons made by the rebuild, apart from the ids in the database
const firstNewPersonID int32 = 1 << 30

func overlap(a, b models.FaceRectangle) float64 {
	w := math.Min(a.MaxX, b.MaxX) - math.Max(a.MinX, b.MinX)
	h := math.Min(a.MaxY, b.MaxY) - math.Max(a.MinY, b.MinY)
	if w <= 0 || h <= 0 {
		return 0
	}
	intersection := w * h
	area := func(r models.FaceRectangle) float64 { return (r.MaxX - r.MinX) * (r.MaxY - r.MinY) }
	return intersection / (area(a) + area(b) - intersection)
}

// withoutDismissed leaves out the found faces at a place the user said shows
// no face.
func withoutDismissed(found []foundFace, dismissed []models.FaceRectangle) []foundFace {
	if len(dismissed) == 0 {
		return found
	}
	kept := make([]foundFace, 0, len(found))
	for _, f := range found {
		isDismissed := false
		for _, d := range dismissed {
			if overlap(f.rectangle, d) >= samePlaceOverlap {
				isDismissed = true
				break
			}
		}
		if !isDismissed {
			kept = append(kept, f)
		}
	}
	return kept
}

// matchOldFaces pairs the faces found on a photo with its faces before the
// rebuild: a found face at the place of a face of a named person stays with
// that person.
func matchOldFaces(mediaID int, scope models.FaceScope, old []oldFace, found []foundFace) []rebuiltFace {
	faces := make([]rebuiltFace, len(found))
	for i := range found {
		faces[i] = rebuiltFace{mediaID: mediaID, scope: scope, found: found[i]}
	}

	// the best overlapping pairs first; each face is paired once
	type pair struct {
		newIndex, oldIndex int
		overlap            float64
	}
	var pairs []pair
	for i := range found {
		for j := range old {
			if o := overlap(found[i].rectangle, old[j].rectangle); o >= samePlaceOverlap {
				pairs = append(pairs, pair{i, j, o})
			}
		}
	}
	sort.SliceStable(pairs, func(a, b int) bool { return pairs[a].overlap > pairs[b].overlap })

	usedOld := map[int]bool{}
	usedPerson := map[int32]bool{}
	for _, p := range pairs {
		if faces[p.newIndex].oldFaceID != 0 || usedOld[p.oldIndex] {
			continue
		}
		o := old[p.oldIndex]
		usedOld[p.oldIndex] = true
		faces[p.newIndex].oldFaceID = o.id
		// a person is on a photo once
		if o.named && !usedPerson[o.faceGroupID] {
			usedPerson[o.faceGroupID] = true
			faces[p.newIndex].faceGroupID = o.faceGroupID
		}
	}

	return faces
}

// assignPersons gives every face a person. Faces that kept their named person
// but don't look like its other faces lose it first. The others are
// recognized one by one, the largest first; faces that match no one get a new
// person. rejected holds, per old face id, the persons the user said it isn't.
func assignPersons(faces []rebuiltFace, named map[int32]bool, rejected map[int]map[int32]bool, status *RebuildStatus) {
	// outliers among the faces each named person kept
	byPerson := map[int32][]int{}
	for i := range faces {
		if faces[i].faceGroupID != 0 {
			byPerson[faces[i].faceGroupID] = append(byPerson[faces[i].faceGroupID], i)
		}
	}
	var outliers []int
	for _, indexes := range byPerson {
		if len(indexes) < 3 {
			// two faces: no telling which one is wrong
			continue
		}
		// fewer nearest faces in small persons: the wrong faces must not
		// make up the nearest faces of the right ones
		k := min(nearestFacesPerPerson, (len(indexes)-1)/2)
		for _, i := range indexes {
			var nearest []float32
			for _, j := range indexes {
				if i != j {
					nearest = insertNearest(nearest, descriptorDistance(&faces[i].found.descriptor, &faces[j].found.descriptor))
				}
			}
			var sum float32
			for _, d := range nearest[:k] {
				sum += d
			}
			if sum/float32(k) > outlierDistance {
				outliers = append(outliers, i)
			}
		}
	}
	for _, i := range outliers {
		faces[i].faceGroupID = 0
	}
	status.Outliers = len(outliers)

	samples := make([]faceSample, 0, len(faces))
	var pending []int
	for i := range faces {
		if faces[i].faceGroupID != 0 {
			samples = append(samples, faceSample{descriptor: faces[i].found.descriptor, faceGroupID: faces[i].faceGroupID, mediaID: faces[i].mediaID, scope: faces[i].scope})
			status.Kept++
		} else {
			pending = append(pending, i)
		}
	}

	width := func(f *rebuiltFace) float64 { return f.found.rectangle.MaxX - f.found.rectangle.MinX }
	sort.SliceStable(pending, func(a, b int) bool { return width(&faces[pending[a]]) > width(&faces[pending[b]]) })

	nextPerson := firstNewPersonID
	for _, i := range pending {
		f := &faces[i]
		match := classifyFace(samples, faceQuery{
			descriptor: f.found.descriptor,
			mediaID:    f.mediaID,
			scope:      f.scope,
			small:      f.found.small,
			named:      named,
			rejected:   rejected[f.oldFaceID],
		})
		if match < 0 {
			match = nextPerson
			nextPerson++
			status.NewPersons++
		} else {
			status.Assigned++
		}
		f.faceGroupID = match
		samples = append(samples, faceSample{descriptor: f.found.descriptor, faceGroupID: match, mediaID: f.mediaID, scope: f.scope})
	}
}
