package face_detection

import (
	"math"
	"math/rand"
	"sort"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
)

// Grouping the persons without a name: face recognition puts a face to an
// unnamed person only when it is very close, so one real person ends up in
// many small unnamed persons. Grouped by a looser limit, the user names them
// in one go, and merges them.

const (
	// the most groups kept: the ones with the most faces
	maxFaceClusters = 2000
	// the most faces of a named person a group is compared with to suggest it
	maxSuggestionFaces = 50
	// Long descriptors are first compared in this many random directions: the
	// distance there is about the full distance, at a fraction of the time.
	// Only persons close there are compared fully.
	projectedDims = 64
	// how much further than the limit a person may be in the random
	// directions to be compared fully: the estimate is rarely off by more
	projectedSlack = 1.5
)

// projection maps descriptors of one length to projectedDims random
// directions; nil for descriptors short enough to compare fully at once.
type projection [][]float32

func newProjection(dim int) projection {
	if dim <= 2*projectedDims {
		return nil
	}
	rng := rand.New(rand.NewSource(int64(dim)))
	p := make(projection, projectedDims)
	scale := 1 / math.Sqrt(projectedDims)
	for i := range p {
		p[i] = make([]float32, dim)
		for j := range p[i] {
			p[i][j] = float32(rng.NormFloat64() * scale)
		}
	}
	return p
}

func (p projection) apply(v []float32) []float32 {
	if p == nil {
		return nil
	}
	out := make([]float32, len(p))
	for i, row := range p {
		var sum float32
		for j, x := range v {
			sum += row[j] * x
		}
		out[i] = sum
	}
	return out
}

// distanceWithin returns the squared distance of a and b, or a distance
// above limit as soon as the sum passes it.
func distanceWithin(a, b []float32, limit float32) float32 {
	if len(a) != len(b) {
		return float32(math.Inf(1))
	}
	var sum float32
	for i := 0; i < len(a); i += 32 {
		end := min(i+32, len(a))
		for j := i; j < end; j++ {
			d := a[j] - b[j]
			sum += d * d
		}
		if sum > limit {
			return sum
		}
	}
	return sum
}

// FaceCluster are unnamed persons that look alike.
type FaceCluster struct {
	// the persons, the one with the most faces first
	FaceGroupIDs []int
	// the faces of each person, in the order of FaceGroupIDs
	FaceCounts []int
	// a named person the faces may be, 0 for none
	SuggestionID int
}

// FaceClusters is the latest grouping.
type FaceClusters struct {
	Clusters   []FaceCluster
	Computing  bool
	ComputedAt *time.Time
	Error      *string
}

// clusterPerson is an unnamed person to group: the mean of its descriptors.
type clusterPerson struct {
	faceGroupID int32
	scope       models.FaceScope
	model       string
	centroid    []float32
	faces       int
}

// unnamedPersons returns the unnamed persons of the samples with their mean
// descriptor, the one with the most faces first.
func unnamedPersons(samples []faceSample, named map[int32]bool) []clusterPerson {
	type key struct {
		group int32
		model string
	}
	byPerson := map[key]*clusterPerson{}
	for i := range samples {
		s := &samples[i]
		if named[s.faceGroupID] || len(s.descriptor) == 0 {
			continue
		}
		k := key{s.faceGroupID, s.model}
		p := byPerson[k]
		if p == nil {
			p = &clusterPerson{faceGroupID: s.faceGroupID, scope: s.scope, model: s.model, centroid: make([]float32, len(s.descriptor))}
			byPerson[k] = p
		}
		if len(s.descriptor) != len(p.centroid) {
			continue
		}
		for j, v := range s.descriptor {
			p.centroid[j] += v
		}
		p.faces++
	}

	persons := make([]clusterPerson, 0, len(byPerson))
	seen := map[int32]bool{}
	for _, p := range byPerson {
		persons = append(persons, *p)
	}
	sort.Slice(persons, func(i, j int) bool {
		if persons[i].faces != persons[j].faces {
			return persons[i].faces > persons[j].faces
		}
		return persons[i].faceGroupID < persons[j].faceGroupID
	})
	// a person with faces of two models is grouped by the model of most
	kept := persons[:0]
	for _, p := range persons {
		if seen[p.faceGroupID] {
			continue
		}
		seen[p.faceGroupID] = true
		for j := range p.centroid {
			p.centroid[j] /= float32(p.faces)
		}
		if p.model != "" {
			normalize(p.centroid)
		}
		kept = append(kept, p)
	}
	return kept
}

func normalize(v []float32) {
	var sum float64
	for _, x := range v {
		sum += float64(x) * float64(x)
	}
	if sum == 0 {
		return
	}
	n := float32(math.Sqrt(sum))
	for i := range v {
		v[i] /= n
	}
}

// clusterPersons groups the persons: each joins the group whose first person
// is closest, if within the distance limit of named persons, else starts a
// group. The persons with the most faces go first, as their means are the
// most reliable. A group is compared by its first person, not by the mean of
// all: the mean of the faces of many persons looks like everyone a bit, and
// would take in ever more persons. Returns the groups of two persons or
// more, or one person of more than one face, as indexes into persons.
func clusterPersons(persons []clusterPerson) [][]int {
	type cluster struct {
		members []int
		// the mean descriptor of the first person
		leader []float32
		// the leader in the random directions
		projected []float32
		faces     int
	}
	type scopeModel struct {
		scope models.FaceScope
		model string
	}
	byScope := map[scopeModel][]*cluster{}
	var all []*cluster
	projections := map[int]projection{}

	for i := range persons {
		p := &persons[i]
		key := scopeModel{p.scope, p.model}
		limit := metricFor(p.model).namedMax
		proj, ok := projections[len(p.centroid)]
		if !ok {
			proj = newProjection(len(p.centroid))
			projections[len(p.centroid)] = proj
		}
		projected := proj.apply(p.centroid)

		var best *cluster
		bestDistance := float32(math.Inf(1))
		for _, c := range byScope[key] {
			if projected != nil && distanceWithin(c.projected, projected, limit*projectedSlack) > limit*projectedSlack {
				continue
			}
			if d := distanceWithin(c.leader, p.centroid, min(limit, bestDistance)); d < bestDistance && d <= limit {
				best, bestDistance = c, d
			}
		}
		if best == nil {
			best = &cluster{leader: p.centroid, projected: projected}
			byScope[key] = append(byScope[key], best)
			all = append(all, best)
		}
		best.members = append(best.members, i)
		best.faces += p.faces
	}

	var result [][]int
	for _, c := range all {
		if len(c.members) > 1 || c.faces > 1 {
			result = append(result, c.members)
		}
	}
	faces := func(members []int) int {
		n := 0
		for _, i := range members {
			n += persons[i].faces
		}
		return n
	}
	sort.SliceStable(result, func(i, j int) bool { return faces(result[i]) > faces(result[j]) })
	if len(result) > maxFaceClusters {
		result = result[:maxFaceClusters]
	}
	return result
}

// suggestPerson returns the named person the faces of a group may be, -1 for
// none: the closest person, with a looser limit than face recognition, as a
// user decides.
func suggestPerson(references []faceSample, persons []clusterPerson, members []int, named map[int32]bool, learned map[learnedKey]*personModel) int32 {
	first := persons[members[0]]
	mean := make([]float32, len(first.centroid))
	faces := 0
	for _, i := range members {
		p := persons[i]
		for j, v := range p.centroid {
			mean[j] += v * float32(p.faces)
		}
		faces += p.faces
	}
	for j := range mean {
		mean[j] /= float32(faces)
	}
	if first.model != "" {
		normalize(mean)
	}

	q := faceQuery{descriptor: mean, model: first.model, mediaID: -1, scope: first.scope, named: named, learned: learned}
	candidates := personCandidates(references, q)
	if len(candidates) == 0 {
		return -1
	}
	best := candidates[0]
	second := float32(math.Inf(1))
	if len(candidates) > 1 {
		second = candidates[1].distance
	}
	if best.distance > metricFor(q.model).namedMax*learnedLimitFactor || best.distance > clearMatchRatio*second {
		return -1
	}
	return best.faceGroupID
}

// suggestionReferences returns the faces of the named persons to compare
// with: of each person its confirmed faces, else all, at most
// maxSuggestionFaces, spread over all.
func suggestionReferences(samples []faceSample, named map[int32]bool) []faceSample {
	type key struct {
		group     int32
		model     string
		confirmed bool
	}
	byKey := map[key][]faceSample{}
	for _, s := range samples {
		if named[s.faceGroupID] && len(s.descriptor) > 0 {
			k := key{s.faceGroupID, s.model, s.confirmed}
			byKey[k] = append(byKey[k], s)
		}
	}
	var references []faceSample
	for k, faces := range byKey {
		if !k.confirmed && len(byKey[key{k.group, k.model, true}]) >= minConfirmedFaces {
			continue
		}
		if len(faces) > maxSuggestionFaces {
			spread := make([]faceSample, maxSuggestionFaces)
			for i := range spread {
				spread[i] = faces[i*len(faces)/maxSuggestionFaces]
			}
			faces = spread
		}
		references = append(references, faces...)
	}
	return references
}

// clusterFaces groups the unnamed persons of the samples, and suggests a
// named person for each group.
func clusterFaces(samples []faceSample, named map[int32]bool, learned map[learnedKey]*personModel) []FaceCluster {
	persons := unnamedPersons(samples, named)
	groups := clusterPersons(persons)
	references := suggestionReferences(samples, named)

	clusters := make([]FaceCluster, len(groups))
	for i, members := range groups {
		c := FaceCluster{FaceGroupIDs: make([]int, len(members)), FaceCounts: make([]int, len(members))}
		for j, m := range members {
			c.FaceGroupIDs[j] = int(persons[m].faceGroupID)
			c.FaceCounts[j] = persons[m].faces
		}
		if s := suggestPerson(references, persons, members, named, learned); s >= 0 {
			c.SuggestionID = int(s)
		}
		clusters[i] = c
	}
	return clusters
}
