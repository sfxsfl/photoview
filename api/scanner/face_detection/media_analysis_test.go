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
