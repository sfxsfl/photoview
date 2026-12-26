package face_detection

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
)

func rect(minX, minY, size float64) models.FaceRectangle {
	return models.FaceRectangle{MinX: minX, MaxX: minX + size, MinY: minY, MaxY: minY + size}
}

func TestMatchOldFaces(t *testing.T) {
	old := []oldFace{
		{id: 1, rectangle: rect(0.1, 0.1, 0.2), faceGroupID: 7, named: true},
		{id: 2, rectangle: rect(0.6, 0.1, 0.2), faceGroupID: 8, named: false},
	}
	found := []foundFace{
		{rectangle: rect(0.11, 0.12, 0.2)}, // at face 1
		{rectangle: rect(0.61, 0.1, 0.19)}, // at face 2, an unnamed person
		{rectangle: rect(0.4, 0.6, 0.1)},   // new
	}

	faces := matchOldFaces(5, models.FaceScope{UserID: 1}, old, found)

	if faces[0].oldFaceID != 1 || faces[0].faceGroupID != 7 {
		t.Errorf("the face at the named face keeps its person: %+v", faces[0])
	}
	if faces[1].oldFaceID != 2 || faces[1].faceGroupID != 0 {
		t.Errorf("the face at the unnamed face is recognized anew: %+v", faces[1])
	}
	if faces[2].oldFaceID != 0 || faces[2].faceGroupID != 0 {
		t.Errorf("a new face has no old one: %+v", faces[2])
	}
	if faces[2].mediaID != 5 {
		t.Errorf("expected media 5, got %d", faces[2].mediaID)
	}
}

func TestAssignPersons(t *testing.T) {
	at := func(d float32) foundFace { return foundFace{descriptor: descriptorAt(d), rectangle: rect(0, 0, 0.2)} }
	faces := []rebuiltFace{
		// person 7 kept four faces; the last one doesn't look like the others
		{mediaID: 1, found: at(0.0), faceGroupID: 7},
		{mediaID: 2, found: at(0.05), faceGroupID: 7},
		{mediaID: 3, found: at(0.1), faceGroupID: 7},
		{mediaID: 4, found: at(0.9), faceGroupID: 7},
		// looks like person 7
		{mediaID: 5, found: at(0.07)},
		// looks like person 7, but the user said it isn't
		{mediaID: 6, found: at(0.07), oldFaceID: 60},
		// two faces like no one, like each other
		{mediaID: 7, found: at(3.0)},
		{mediaID: 8, found: at(3.05)},
	}
	rejected := map[int]map[int32]bool{60: {7: true}}

	var status RebuildStatus
	assignPersons(faces, map[int32]bool{7: true}, rejected, &status)

	if faces[3].faceGroupID == 7 {
		t.Error("the outlier should have left person 7")
	}
	if faces[4].faceGroupID != 7 {
		t.Errorf("expected the similar face in person 7, got %d", faces[4].faceGroupID)
	}
	if faces[5].faceGroupID == 7 {
		t.Error("a rejected face must not join person 7")
	}
	if faces[6].faceGroupID < firstNewPersonID || faces[6].faceGroupID != faces[7].faceGroupID {
		t.Errorf("expected the two similar faces in one new person, got %d and %d", faces[6].faceGroupID, faces[7].faceGroupID)
	}
	if status.Kept != 3 || status.Outliers != 1 || status.Assigned != 2 {
		t.Errorf("unexpected status %+v", status)
	}
}

func TestWithoutDismissed(t *testing.T) {
	glass := models.FaceRectangle{MinX: 0.5, MaxX: 0.6, MinY: 0.5, MaxY: 0.6}
	found := []foundFace{
		{rectangle: models.FaceRectangle{MinX: 0.51, MaxX: 0.61, MinY: 0.5, MaxY: 0.6}},
		{rectangle: models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}},
	}
	kept := withoutDismissed(found, []models.FaceRectangle{glass})
	if len(kept) != 1 || kept[0].rectangle.MinX != 0.1 {
		t.Errorf("expected only the face away from the dismissed place, got %+v", kept)
	}
	if len(withoutDismissed(found, nil)) != 2 {
		t.Error("expected all faces without dismissed places")
	}
}
