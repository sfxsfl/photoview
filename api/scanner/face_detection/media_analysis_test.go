package face_detection

import (
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/models"
)

func TestAnalyzeMedia(t *testing.T) {
	db := setupExternalTest(t)
	t.Cleanup(func() { priorityMutex.Lock(); priority = map[int]time.Time{}; priorityMutex.Unlock() })

	state, err := MediaAnalysisState(db, 3)
	if err != nil || state.State != AnalysisPending {
		t.Fatalf("expected photo 3 to wait, got %+v (%v)", state, err)
	}

	// photo 3 is analyzed, with one face
	if err := ApplyExternalResult(db, ExternalResult{MediaID: 3, Model: "buffalo_l", Source: "photoview", Faces: []ExternalFace{
		{Embedding: embedding(0, 1, 1), Box: [4]float64{0.1, 0.1, 0.3, 0.3}, Score: 0.9, Size: 200},
	}}); err != nil {
		t.Fatal(err)
	}
	state, err = MediaAnalysisState(db, 3)
	if err != nil || state.State != AnalysisDone || state.Faces != 1 || state.AnalyzedAt == nil {
		t.Fatalf("expected photo 3 analyzed with one face, got %+v (%v)", state, err)
	}
	var faceID int
	db.Model(&models.ImageFace{}).Where("media_id = 3").Select("id").Scan(&faceID)

	// asked for again, it comes before all other photos, also from a folder
	// left out of face recognition
	if err := db.Create(&models.FolderSetting{Path: "/photos", PathHash: "photos", Mode: models.FolderModeNoFaces}).Error; err != nil {
		t.Fatal(err)
	}
	if err := AnalyzeMedia(db, &models.Media{Model: models.Model{ID: 3}}); err != nil {
		t.Fatal(err)
	}
	items, _, err := ExternalQueue(db, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].ID != 3 {
		t.Fatalf("expected only photo 3, asked for, got %+v", items)
	}
	if state, _ := MediaAnalysisState(db, 3); state.State != AnalysisPending || !state.ServiceOnline {
		t.Errorf("expected photo 3 to wait for the online service, got %+v", state)
	}

	// found again, the face keeps its id
	if err := ApplyExternalResult(db, ExternalResult{MediaID: 3, Model: "buffalo_l", Source: "photoview", Faces: []ExternalFace{
		{Embedding: embedding(0, 1, 1), Box: [4]float64{0.1, 0.1, 0.3, 0.3}, Score: 0.9, Size: 200},
	}}); err != nil {
		t.Fatal(err)
	}
	var again int
	db.Model(&models.ImageFace{}).Where("media_id = 3").Select("id").Scan(&again)
	if again != faceID {
		t.Errorf("expected the face to keep id %d, got %d", faceID, again)
	}
	if ids := priorityIDs(); len(ids) != 0 {
		t.Errorf("expected no photo asked for after the analysis, got %v", ids)
	}
}

// A photo asked for again gets persons anew, except for confirmed faces.
func TestAnalyzeMediaRecognizesAgain(t *testing.T) {
	db := setupExternalTest(t)
	t.Cleanup(func() { priorityMutex.Lock(); priority = map[int]time.Time{}; priorityMutex.Unlock() })

	// photo 1: Jens (10) wrongly, from face recognition; photo 3: Jens, confirmed
	wrong := models.ImageFace{FaceGroupID: 10, MediaID: 1, FaceModel: "buffalo_l",
		Descriptor: models.FaceDescriptor(embedding(7, 8, 1)), Rectangle: models.FaceRectangle{MinX: 0.1, MaxX: 0.3, MinY: 0.1, MaxY: 0.3}}
	right := models.ImageFace{FaceGroupID: 10, MediaID: 3, FaceModel: "buffalo_l", Confirmed: true,
		Descriptor: models.FaceDescriptor(embedding(0, 1, 1)), Rectangle: models.FaceRectangle{MinX: 0.1, MaxX: 0.3, MinY: 0.1, MaxY: 0.3}}
	for _, f := range []*models.ImageFace{&wrong, &right} {
		if err := db.Create(f).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, m := range []int{1, 3} {
		if err := db.Create(&models.FaceAnalysis{MediaID: m, Engine: "buffalo_l", Faces: 1}).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := GlobalFaceDetector.ReloadFacesFromDatabase(db); err != nil {
		t.Fatal(err)
	}

	for _, m := range []int{1, 3} {
		if err := AnalyzeMedia(db, &models.Media{Model: models.Model{ID: m}}); err != nil {
			t.Fatal(err)
		}
		descriptor := embedding(7, 8, 1)
		if m == 3 {
			descriptor = embedding(0, 1, 1)
		}
		if err := ApplyExternalResult(db, ExternalResult{MediaID: m, Model: "buffalo_l", Source: "photoview", Faces: []ExternalFace{
			{Embedding: descriptor, Box: [4]float64{0.1, 0.1, 0.3, 0.3}, Score: 0.9, Size: 200},
		}}); err != nil {
			t.Fatal(err)
		}
	}

	var got models.ImageFace
	db.First(&got, wrong.ID)
	if got.FaceGroupID == 10 || got.Confirmed {
		t.Errorf("expected the face recognition gave Jens to be recognized anew, got %+v", got.FaceGroupID)
	}
	var kept models.ImageFace
	db.First(&kept, right.ID)
	got = kept
	if got.FaceGroupID != 10 || !got.Confirmed {
		t.Errorf("expected the confirmed face to stay with Jens, got group %d confirmed %v", got.FaceGroupID, got.Confirmed)
	}
}
