package resolvers

import (
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
)

func TestFaceServiceSettings(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	t.Cleanup(func() { _ = face_detection.LoadServiceConfig(r.database) })
	query := &queryResolver{Resolver: r.Resolver}

	status, err := query.FaceServiceStatus(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if status.Settings.Model != "buffalo_l" || len(status.Settings.Models) != 2 || status.External {
		t.Fatalf("unexpected status %+v", status)
	}

	model, named := "buffalo_s", 0.5
	status, err = r.UpdateFaceServiceSettings(ctx, models.FaceServiceSettingsInput{Model: &model, NamedSimilarity: &named})
	if err != nil {
		t.Fatal(err)
	}
	if status.Settings.Model != "buffalo_s" || status.Settings.NamedSimilarity != 0.5 || status.Settings.UnnamedSimilarity != 0.55 {
		t.Errorf("expected model and similarity changed, the rest kept, got %+v", status.Settings)
	}

	bad := 0.9
	if _, err := r.UpdateFaceServiceSettings(ctx, models.FaceServiceSettingsInput{NamedSimilarity: &bad}); err == nil {
		t.Error("expected an error: named persons can't need more than unnamed ones")
	}
	if face_detection.CurrentServiceConfig().NamedSimilarity != 0.5 {
		t.Error("expected the invalid change not saved")
	}

	if n, err := r.RetryFailedFaceAnalyses(ctx); err != nil || n != 0 {
		t.Errorf("expected nothing to retry, got %d (%v)", n, err)
	}
}
