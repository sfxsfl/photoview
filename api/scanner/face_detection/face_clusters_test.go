package face_detection

import (
	"math/rand"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
)

func TestClusterFaces(t *testing.T) {
	stefan := models.FaceScope{UserID: 1}
	family := models.FaceScope{UserGroupID: 1}
	id := 0
	var samples []faceSample
	add := func(x float32, group int32, scope models.FaceScope, confirmed bool) {
		id++
		samples = append(samples, faceSample{descriptor: descriptorAt(x), faceGroupID: group, imageFaceID: id, mediaID: id, scope: scope, confirmed: confirmed})
	}
	// three unnamed persons that look alike, the largest first
	add(0, 10, stefan, false)
	add(0.02, 10, stefan, false)
	add(0.2, 11, stefan, false)
	add(0.25, 12, stefan, false)
	// alike, but another's
	add(0.1, 13, family, false)
	add(0.12, 13, family, false)
	// on their own, one face
	add(3, 14, stefan, false)
	// on their own, two faces
	add(5, 15, stefan, false)
	add(5.01, 15, stefan, false)
	// a named person the first group may be
	for i := 0; i < 3; i++ {
		add(0.15, 1, stefan, true)
	}
	named := map[int32]bool{1: true}

	clusters := clusterFaces(samples, named, nil)
	if len(clusters) != 3 {
		t.Fatalf("expected 3 groups, got %+v", clusters)
	}
	first := clusters[0]
	if len(first.FaceGroupIDs) != 3 || first.FaceGroupIDs[0] != 10 || first.FaceCounts[0] != 2 {
		t.Errorf("expected persons 10, 11 and 12, the largest first, got %+v", first)
	}
	if first.SuggestionID != 1 {
		t.Errorf("expected person 1 suggested, got %d", first.SuggestionID)
	}
	for _, c := range clusters[1:] {
		if len(c.FaceGroupIDs) != 1 || (c.FaceGroupIDs[0] != 15 && c.FaceGroupIDs[0] != 13) {
			t.Errorf("expected person 15 alone and person 13 of the other scope alone, got %+v", c)
		}
		if c.SuggestionID != 0 {
			t.Errorf("expected no suggestion for %+v", c)
		}
	}
	for _, c := range clusters {
		for _, g := range c.FaceGroupIDs {
			if g == 14 || g == 1 {
				t.Errorf("expected neither the lone face nor the named person in a group, got %+v", c)
			}
		}
	}
}

// Long descriptors are first compared in random directions: persons that
// look alike are still grouped, and many persons are grouped quickly.
func TestClusterPersonsLongDescriptors(t *testing.T) {
	rng := rand.New(rand.NewSource(3))
	scope := models.FaceScope{UserID: 1}
	var persons []clusterPerson
	const real = 40
	for r := 0; r < real; r++ {
		center := randomUnit(rng, 512)
		// each real person as three unnamed persons
		for _, d := range unitAround(rng, center, 0.02, 3) {
			persons = append(persons, clusterPerson{faceGroupID: int32(len(persons) + 1), scope: scope, model: "m", centroid: d, faces: 1})
		}
	}
	// and many others, alone
	for _, d := range unitAround(rng, make([]float32, 512), 1, 3000) {
		persons = append(persons, clusterPerson{faceGroupID: int32(len(persons) + 1), scope: scope, model: "m", centroid: d, faces: 1})
	}

	start := time.Now()
	groups := clusterPersons(persons)
	t.Logf("%d persons grouped in %s", len(persons), time.Since(start))
	if len(groups) != real {
		t.Fatalf("expected %d groups, got %d", real, len(groups))
	}
	for _, g := range groups {
		if len(g) != 3 || (g[0]/3 != g[1]/3 || g[0]/3 != g[2]/3) {
			t.Errorf("expected the three persons of one real person, got %v", g)
		}
	}
}
