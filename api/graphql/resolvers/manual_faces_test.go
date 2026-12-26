package resolvers

import (
	"context"
	"math"
	"testing"

	"github.com/photoview/photoview/api/graphql/models"
)

func TestAddPersonToMedia(t *testing.T) {
	setup := func(t *testing.T) (*mutationResolver, context.Context) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		jens := "Jens"
		if err := r.database.Model(&models.FaceGroup{}).Where("id = 2").Update("label", &jens).Error; err != nil {
			t.Fatal(err)
		}
		if err := r.database.Create(&models.ImageFace{FaceGroupID: 2, MediaID: 1}).Error; err != nil {
			t.Fatal(err)
		}
		return r, ctx
	}

	t.Run("adds a known person by name, ignoring case", func(t *testing.T) {
		r, ctx := setup(t)
		label := " jens "
		group, err := r.AddPersonToMedia(ctx, 3, nil, &label)
		if err != nil {
			t.Fatal(err)
		}
		if group.ID != 2 {
			t.Fatalf("expected the existing person Jens (2), got %d", group.ID)
		}
		var face models.ImageFace
		if err := r.database.Where("media_id = 3").First(&face).Error; err != nil {
			t.Fatal(err)
		}
		if !face.Manual || face.FaceGroupID != 2 || face.Rectangle != models.ManualFaceRectangle {
			t.Errorf("expected a manual face of Jens over the whole photo, got %+v", face)
		}
	})

	t.Run("a new name makes a new person", func(t *testing.T) {
		r, ctx := setup(t)
		label := "Kurt"
		group, err := r.AddPersonToMedia(ctx, 3, nil, &label)
		if err != nil {
			t.Fatal(err)
		}
		if group.ID <= 4 || group.Label == nil || *group.Label != "Kurt" {
			t.Fatalf("expected a new person Kurt, got %+v", group)
		}
	})

	t.Run("a person is on a photo once", func(t *testing.T) {
		r, ctx := setup(t)
		id := 2
		if _, err := r.AddPersonToMedia(ctx, 1, &id, nil); err == nil {
			t.Fatal("expected an error: Jens is already on photo 1")
		}
	})

	t.Run("not on photos of others", func(t *testing.T) {
		r, ctx := setup(t)
		other := models.Album{Title: "Other", Path: "/other"}
		if err := r.database.Create(&other).Error; err != nil {
			t.Fatal(err)
		}
		media := models.Media{Path: "/other/x.jpg", AlbumID: other.ID}
		if err := r.database.Create(&media).Error; err != nil {
			t.Fatal(err)
		}
		label := "Kurt"
		if _, err := r.AddPersonToMedia(ctx, media.ID, nil, &label); err == nil {
			t.Fatal("expected an error for a photo the user can't see")
		}
	})
}

func TestDismissImageFaces(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)
	rect := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.3, MaxY: 0.4}
	faces := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: rect},
		{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 1, Rectangle: models.ManualFaceRectangle, Manual: true},
		{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 2},
	}
	if err := r.database.Create(&faces).Error; err != nil {
		t.Fatal(err)
	}
	if err := models.RejectFaces(r.database, []int{1}, 3); err != nil {
		t.Fatal(err)
	}

	count, err := r.DismissImageFaces(ctx, []int{1, 2})
	if err != nil {
		t.Fatal(err)
	}
	if count != 2 {
		t.Fatalf("expected 2 dismissed faces, got %d", count)
	}

	var left []int
	r.database.Model(&models.ImageFace{}).Order("id").Pluck("id", &left)
	if len(left) != 1 || left[0] != 3 {
		t.Errorf("expected only face 3 left, got %v", left)
	}
	var dismissed []models.DismissedFace
	r.database.Find(&dismissed)
	// the rectangle is stored with less precision
	if len(dismissed) != 1 || dismissed[0].MediaID != 1 || math.Abs(dismissed[0].Rectangle.MinY-rect.MinY) > 1e-6 {
		t.Errorf("expected only the found face remembered as dismissed, got %+v", dismissed)
	}
	expectFaceGroupExists(t, r, 1, false)
	expectFaceGroupExists(t, r, 2, true)
}

func TestAssignReplacesManualFace(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)
	faces := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: models.ManualFaceRectangle, Manual: true},
		{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 1},
	}
	if err := r.database.Create(&faces).Error; err != nil {
		t.Fatal(err)
	}

	dest := 1
	result, err := r.AssignImageFaces(ctx, []int{2}, &dest, nil)
	if err != nil {
		t.Fatal(err)
	}
	if result.Moved != 1 || result.Skipped != 0 {
		t.Fatalf("expected the found face to replace the manual one, got %+v", result)
	}
	expectFaceGroups(t, r, map[int]int{2: 1})
	var count int64
	r.database.Model(&models.ImageFace{}).Where("id = 1").Count(&count)
	if count != 0 {
		t.Error("expected the manual face to be deleted")
	}
}

func TestDeleteReplacedManualFaces(t *testing.T) {
	r, _, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)
	faces := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Manual: true},
		{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 1},
		{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 1, Manual: true},
		{Model: models.Model{ID: 4}, FaceGroupID: 1, MediaID: 2, Manual: true},
	}
	if err := r.database.Create(&faces).Error; err != nil {
		t.Fatal(err)
	}
	if err := models.DeleteReplacedManualFaces(r.database, []int{1, 2}); err != nil {
		t.Fatal(err)
	}
	var left []int
	r.database.Model(&models.ImageFace{}).Order("id").Pluck("id", &left)
	if len(left) != 3 || left[0] != 2 {
		t.Errorf("expected only face 1 deleted, got %v", left)
	}
}

func TestMergePrefersFoundFace(t *testing.T) {
	small := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}
	faces := []*models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: models.ManualFaceRectangle, Manual: true},
		{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 1, Rectangle: small},
	}
	plan := planFaceGroupMerge(faces, 1)
	if len(plan.toDestination) != 1 || plan.toDestination[0] != 2 {
		t.Errorf("expected the found face to join the destination, got %+v", plan)
	}
}

func TestUnassignRemovesManualFace(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)
	faces := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Manual: true},
		{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2},
	}
	if err := r.database.Create(&faces).Error; err != nil {
		t.Fatal(err)
	}
	count, err := r.UnassignImageFaces(ctx, []int{1})
	if err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("expected 1, got %d", count)
	}
	var left []int
	r.database.Model(&models.ImageFace{}).Pluck("id", &left)
	if len(left) != 1 || left[0] != 2 {
		t.Errorf("expected the manual face deleted, got %v", left)
	}
	var groups int64
	r.database.Model(&models.FaceGroup{}).Count(&groups)
	if groups != 4 {
		t.Errorf("expected no new person, got %d persons", groups)
	}
}

func TestMediaFaceFields(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)
	mr := &mediaResolver{Resolver: r.Resolver}

	var media models.Media
	r.database.First(&media, 1)
	can, err := mr.CanEditFaces(ctx, &media)
	if err != nil || !can {
		t.Errorf("expected the owner to edit faces, got %v %v", can, err)
	}
	if name, err := mr.FaceOwnerGroupName(ctx, &media); err != nil || name != nil {
		t.Errorf("expected no owner group for a user's photo, got %v %v", name, err)
	}

	other := models.Album{Title: "Other", Path: "/other"}
	r.database.Create(&other)
	foreign := models.Media{Path: "/other/x.jpg", AlbumID: other.ID}
	r.database.Create(&foreign)
	if can, _ := mr.CanEditFaces(ctx, &foreign); can {
		t.Error("expected no editing on photos the user can't see")
	}
	if can, _ := mr.CanEditFaces(context.Background(), &media); can {
		t.Error("expected no editing without a user")
	}
}
