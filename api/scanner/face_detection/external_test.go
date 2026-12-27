//go:build !no_face_detection

package face_detection

import (
	"math"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"gorm.io/gorm"
)

// embedding returns a descriptor of length 1 at the given cosine similarity
// to the unit vector of dimension base, turned towards dimension other.
func embedding(base, other int, similarity float64) []float32 {
	e := make([]float32, 512)
	e[base] = float32(similarity)
	e[other] = float32(math.Sqrt(1 - similarity*similarity))
	return e
}

func setupExternalTest(t *testing.T) *gorm.DB {
	t.Helper()
	t.Setenv(EnvFaceEngine, "external")
	db := test_utils.DatabaseTest(t)
	previous := GlobalFaceDetector
	t.Cleanup(func() { GlobalFaceDetector = previous })
	if err := InitializeFaceDetector(db); err != nil {
		t.Fatal(err)
	}

	pass := "1234"
	owner, err := models.RegisterUser(db, "owner", &pass, true)
	if err != nil {
		t.Fatal(err)
	}
	album := models.Album{Title: "album", Path: "/photos"}
	if err := db.Create(&album).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(owner).Association("Albums").Append(&album); err != nil {
		t.Fatal(err)
	}
	media := []models.Media{
		{Model: models.Model{ID: 1}, Title: "1", Path: "/photos/1.jpg", AlbumID: album.ID, Type: models.MediaTypePhoto},
		{Model: models.Model{ID: 2}, Title: "2", Path: "/photos/2.jpg", AlbumID: album.ID, Type: models.MediaTypePhoto},
		{Model: models.Model{ID: 3}, Title: "3", Path: "/photos/3.jpg", AlbumID: album.ID, Type: models.MediaTypePhoto, Rotation: 90},
		{Model: models.Model{ID: 4}, Title: "4", Path: "/photos/4.mp4", AlbumID: album.ID, Type: models.MediaTypeVideo},
	}
	if err := db.Create(&media).Error; err != nil {
		t.Fatal(err)
	}

	// Jens, named, with a face of the built-in model on photo 2
	jens := "Jens"
	group := models.FaceGroup{Model: models.Model{ID: 10}, Label: &jens, OwnerUserID: &owner.ID}
	if err := db.Create(&group).Error; err != nil {
		t.Fatal(err)
	}
	old := models.ImageFace{
		Model: models.Model{ID: 100}, FaceGroupID: 10, MediaID: 2,
		Descriptor: make(models.FaceDescriptor, 128),
		Rectangle:  models.FaceRectangle{MinX: 0.1, MaxX: 0.3, MinY: 0.1, MaxY: 0.3},
	}
	if err := db.Create(&old).Error; err != nil {
		t.Fatal(err)
	}
	if err := GlobalFaceDetector.ReloadFacesFromDatabase(db); err != nil {
		t.Fatal(err)
	}
	return db
}

func TestExternalQueue(t *testing.T) {
	db := setupExternalTest(t)

	items, pending, err := ExternalQueue(db, 10)
	if err != nil {
		t.Fatal(err)
	}
	// photos only, the photo with a named person first
	if pending != 3 || len(items) != 3 || items[0].ID != 2 || items[1].ID != 1 || items[2].ID != 3 {
		t.Fatalf("expected photos 2, 1, 3, got %+v (pending %d)", items, pending)
	}
	if items[2].Rotation != 90 || items[0].Path != "/photos/2.jpg" {
		t.Errorf("expected path and rotation, got %+v", items)
	}

	if err := ApplyExternalResult(db, ExternalResult{MediaID: 1, Model: "buffalo_l", Error: "unreadable"}); err != nil {
		t.Fatal(err)
	}
	items, pending, err = ExternalQueue(db, 10)
	if err != nil {
		t.Fatal(err)
	}
	if pending != 2 || len(items) != 2 {
		t.Fatalf("expected photo 1 out of the queue, got %+v", items)
	}
	// another model analyzes all photos again
	config := CurrentServiceConfig()
	config.Model = "buffalo_s"
	if err := SaveServiceConfig(db, config); err != nil {
		t.Fatal(err)
	}
	if items, _, _ := ExternalQueue(db, 10); len(items) != 3 {
		t.Errorf("expected 3 photos for another model, got %d", len(items))
	}
	// paused: no photos
	config.Paused = true
	if err := SaveServiceConfig(db, config); err != nil {
		t.Fatal(err)
	}
	if items, pending, _ := ExternalQueue(db, 10); len(items) != 0 || pending != 3 {
		t.Errorf("expected no photos while paused, got %d (pending %d)", len(items), pending)
	}
	config.Model, config.Paused = "buffalo_l", false
	if err := SaveServiceConfig(db, config); err != nil {
		t.Fatal(err)
	}
	if ServiceLastSeen().IsZero() {
		t.Error("expected the queue request to be recorded")
	}

	status, err := ExternalAnalysisStatus(db)
	if err != nil {
		t.Fatal(err)
	}
	if status.Photos != 3 || status.Analyzed != 1 || status.Failed != 1 || status.Pending != 2 {
		t.Errorf("unexpected status %+v", status)
	}

	failures, err := ExternalFailures(db, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(failures) != 1 || failures[0].MediaID != 1 || failures[0].Path != "/photos/1.jpg" || failures[0].Error != "unreadable" {
		t.Errorf("expected the failure of photo 1, got %+v", failures)
	}
	if n, err := RetryFailedAnalyses(db); err != nil || n != 1 {
		t.Errorf("expected 1 photo queued again, got %d (%v)", n, err)
	}

	if err := resetExternalAnalyses(db); err != nil {
		t.Fatal(err)
	}
	if items, _, _ := ExternalQueue(db, 10); len(items) != 3 {
		t.Errorf("expected all photos queued again, got %d", len(items))
	}
}

func TestApplyExternalResult(t *testing.T) {
	db := setupExternalTest(t)
	facesOf := func(mediaID int) []models.ImageFace {
		var faces []models.ImageFace
		if err := db.Where("media_id = ?", mediaID).Order("id").Find(&faces).Error; err != nil {
			t.Fatal(err)
		}
		return faces
	}

	// photo 2: the face at the place of Jens' old face stays Jens; another
	// face becomes a new person
	err := ApplyExternalResult(db, ExternalResult{MediaID: 2, Model: "buffalo_l", Source: "original", Faces: []ExternalFace{
		{Box: [4]float64{0.12, 0.1, 0.32, 0.3}, Score: 0.9, Size: 200, Embedding: embedding(0, 1, 1)},
		{Box: [4]float64{0.6, 0.6, 0.8, 0.8}, Score: 0.9, Size: 200, Embedding: embedding(5, 6, 1)},
	}})
	if err != nil {
		t.Fatal(err)
	}
	faces := facesOf(2)
	if len(faces) != 2 {
		t.Fatalf("expected 2 faces, got %+v", faces)
	}
	var jensFace, otherFace models.ImageFace
	for _, f := range faces {
		if f.FaceGroupID == 10 {
			jensFace = f
		} else {
			otherFace = f
		}
	}
	if jensFace.ID == 0 || jensFace.FaceModel != "buffalo_l" || len(jensFace.Descriptor) != 512 {
		t.Fatalf("expected Jens to keep the face, with an ArcFace descriptor, got %+v", faces)
	}
	if otherFace.ID == 0 || otherFace.FaceGroupID == 10 {
		t.Fatalf("expected the other face to be a new person, got %+v", faces)
	}
	if jensFace.ID != 100 {
		t.Errorf("expected Jens' face found again to keep its id 100, got %d", jensFace.ID)
	}

	// analyzed again, a little differently: the faces keep their ids, and
	// what the user said a face isn't stays with it
	if err := db.Create(&models.FaceRejection{ImageFaceID: otherFace.ID, FaceGroupID: 10}).Error; err != nil {
		t.Fatal(err)
	}
	err = ApplyExternalResult(db, ExternalResult{MediaID: 2, Model: "buffalo_l", Source: "original", Faces: []ExternalFace{
		{Box: [4]float64{0.13, 0.11, 0.33, 0.31}, Score: 0.9, Size: 200, Embedding: embedding(0, 1, 1)},
		{Box: [4]float64{0.61, 0.6, 0.81, 0.8}, Score: 0.9, Size: 200, Embedding: embedding(5, 6, 1)},
	}})
	if err != nil {
		t.Fatal(err)
	}
	again := facesOf(2)
	if len(again) != 2 || again[0].ID != faces[0].ID || again[1].ID != faces[1].ID {
		t.Fatalf("expected the faces to keep their ids %d and %d, got %+v", faces[0].ID, faces[1].ID, again)
	}
	var kept int64
	db.Model(&models.FaceRejection{}).Where("image_face_id = ?", otherFace.ID).Count(&kept)
	if kept != 1 {
		t.Errorf("expected the rejection to stay with the face, got %d", kept)
	}

	// photo 1: a face like Jens' is recognized; it is upright already
	err = ApplyExternalResult(db, ExternalResult{MediaID: 1, Model: "buffalo_l", Source: "original", Faces: []ExternalFace{
		{Box: [4]float64{0.4, 0.4, 0.6, 0.6}, Size: 200, Embedding: embedding(0, 2, 0.7)},
		{Box: [4]float64{0.0, 0.0, 0.1, 0.1}, Size: 200, Embedding: embedding(9, 10, 1)},
	}})
	if err != nil {
		t.Fatal(err)
	}
	faces = facesOf(1)
	if len(faces) != 2 {
		t.Fatalf("expected 2 faces, got %+v", faces)
	}
	recognized := false
	for _, f := range faces {
		if f.FaceGroupID == 10 && f.Rectangle.MinX > 0.39 {
			recognized = true
		}
	}
	if !recognized {
		t.Errorf("expected the face like Jens' to be Jens, got %+v", faces)
	}

	// photo 3 is turned by 90°: rectangles of the original are turned too;
	// the user said the second place shows no face
	if err := db.Create(&models.DismissedFace{MediaID: 3, Rectangle: models.FaceRectangle{MinX: 0.7, MaxX: 0.9, MinY: 0.0, MaxY: 0.2}}).Error; err != nil {
		t.Fatal(err)
	}
	err = ApplyExternalResult(db, ExternalResult{MediaID: 3, Model: "buffalo_l", Source: "original", Faces: []ExternalFace{
		{Box: [4]float64{0.0, 0.5, 0.2, 0.7}, Size: 200, Embedding: embedding(20, 21, 1)},
		{Box: [4]float64{0.0, 0.1, 0.2, 0.3}, Size: 200, Embedding: embedding(30, 31, 1)},
	}})
	if err != nil {
		t.Fatal(err)
	}
	faces = facesOf(3)
	if len(faces) != 1 {
		t.Fatalf("expected the dismissed place left out, got %+v", faces)
	}
	want := models.FaceRectangle{MinX: 1 - 0.7, MaxX: 1 - 0.5, MinY: 0.0, MaxY: 0.2}
	got := faces[0].Rectangle
	if math.Abs(got.MinX-want.MinX) > 1e-6 || math.Abs(got.MaxX-want.MaxX) > 1e-6 || math.Abs(got.MinY-want.MinY) > 1e-6 || math.Abs(got.MaxY-want.MaxY) > 1e-6 {
		t.Errorf("expected the rectangle turned to %+v, got %+v", want, got)
	}

	// a person left without faces is deleted
	var unnamedGroups int64
	db.Model(&models.FaceGroup{}).Where("label IS NULL").Count(&unnamedGroups)
	if unnamedGroups != 3 {
		t.Errorf("expected 3 unnamed persons, got %d", unnamedGroups)
	}

	// invalid results change nothing
	if err := ApplyExternalResult(db, ExternalResult{MediaID: 1, Model: "buffalo_l", Faces: []ExternalFace{{Box: [4]float64{0.5, 0.5, 0.4, 0.6}, Embedding: embedding(0, 1, 1)}}}); err == nil {
		t.Error("expected an error for an empty rectangle")
	}
	if err := ApplyExternalResult(db, ExternalResult{MediaID: 99, Model: "buffalo_l"}); err != ErrUnknownMedia {
		t.Errorf("expected ErrUnknownMedia, got %v", err)
	}
	if err := ApplyExternalResult(db, ExternalResult{MediaID: 1, Model: "bad model!"}); err == nil {
		t.Error("expected an error for an invalid model name")
	}
	if len(facesOf(1)) != 2 {
		t.Error("expected photo 1 to keep its faces")
	}
}

func TestSaveServiceConfig(t *testing.T) {
	db := setupExternalTest(t)
	t.Cleanup(func() { _ = LoadServiceConfig(db) })
	valid := models.DefaultFaceServiceConfig()

	invalid := []func(c *models.FaceServiceConfig){
		func(c *models.FaceServiceConfig) { c.Model = "other" },
		func(c *models.FaceServiceConfig) { c.DetThreshold = 0.1 },
		func(c *models.FaceServiceConfig) { c.MinFace = 2 },
		func(c *models.FaceServiceConfig) { c.NamedSimilarity = 0.95 },
		func(c *models.FaceServiceConfig) { c.UnnamedSimilarity = 0.3 },
	}
	for i, change := range invalid {
		c := valid
		change(&c)
		if err := SaveServiceConfig(db, c); err == nil {
			t.Errorf("case %d: expected an error for %+v", i, c)
		}
	}

	c := valid
	c.NamedSimilarity, c.UnnamedSimilarity = 0.6, 0.7
	if err := SaveServiceConfig(db, c); err != nil {
		t.Fatal(err)
	}
	if got, _ := models.GetFaceServiceConfig(db); got.NamedSimilarity != 0.6 {
		t.Errorf("expected the settings saved, got %+v", got)
	}
	// the limits follow: similarity 0.6 is the squared distance 0.8
	if m := metricFor("buffalo_l"); math.Abs(float64(m.namedMax)-0.8) > 1e-6 || math.Abs(float64(m.unnamedMax)-0.6) > 1e-6 {
		t.Errorf("unexpected limits %+v", m)
	}
	if m := metricFor(""); m != dlibMetric {
		t.Errorf("expected the dlib limits, got %+v", m)
	}
}

func TestExternalOff(t *testing.T) {
	t.Setenv(EnvFaceEngine, "")
	if _, _, err := ExternalQueue(nil, 1); err != ErrNotExternal {
		t.Errorf("expected ErrNotExternal, got %v", err)
	}
}
