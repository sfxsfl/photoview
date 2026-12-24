package resolvers

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner/face_detection"
	"github.com/photoview/photoview/api/test_utils"
)

func setupFaceMutationTest(t *testing.T) (*mutationResolver, context.Context, *models.User) {
	t.Helper()

	test_utils.FilesystemTest(t)
	db := test_utils.DatabaseTest(t)
	face_detection.InitializeFaceDetector(db)

	pass := "1234"
	user, err := models.RegisterUser(db, "test_user", &pass, true)
	if err != nil {
		t.Fatal("register user error:", err)
	}

	if err := db.AutoMigrate(&models.ImageFace{}, &models.FaceGroup{}, &models.Media{}, &models.Album{}); err != nil {
		t.Fatal("automigrate error:", err)
	}

	r := &mutationResolver{
		Resolver: &Resolver{
			database: db,
		},
	}

	return r, auth.AddUserToContext(context.Background(), user), user
}

func createFaceMutationFixtures(t *testing.T, r *mutationResolver) {
	t.Helper()

	db := r.database

	testAlbum := models.Album{Title: "Test Album", Path: "/test-album"}
	if err := db.Create(&testAlbum).Error; err != nil {
		t.Fatal(err)
	}

	// the persons belong to the user who owns the photos
	var owner models.User
	if err := db.Where("username = ?", "test_user").First(&owner).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&owner).Association("Albums").Append(&testAlbum); err != nil {
		t.Fatal(err)
	}

	testMedia := []models.Media{
		{Model: models.Model{ID: 1}, Path: "test1", AlbumID: testAlbum.ID},
		{Model: models.Model{ID: 2}, Path: "test2", AlbumID: testAlbum.ID},
		{Model: models.Model{ID: 3}, Path: "test3", AlbumID: testAlbum.ID},
		{Model: models.Model{ID: 4}, Path: "test4", AlbumID: testAlbum.ID},
	}
	if err := db.Create(&testMedia).Error; err != nil {
		t.Fatal(err)
	}

	testFaceGroups := []models.FaceGroup{
		{Model: models.Model{ID: 1}, OwnerUserID: &owner.ID},
		{Model: models.Model{ID: 2}, OwnerUserID: &owner.ID},
		{Model: models.Model{ID: 3}, OwnerUserID: &owner.ID},
		{Model: models.Model{ID: 4}, OwnerUserID: &owner.ID},
	}
	if err := db.Create(&testFaceGroups).Error; err != nil {
		t.Fatal(err)
	}
}

func setupNonAdminUserWithAlbum(t *testing.T, r *mutationResolver) (*models.User, context.Context) {
	t.Helper()
	db := r.database

	pass := "5678"
	user, err := models.RegisterUser(db, "test_nonadmin", &pass, false)
	if err != nil {
		t.Fatal("register non-admin user error:", err)
	}

	var album models.Album
	if err := db.Where("path = ?", "/test-album").First(&album).Error; err != nil {
		t.Fatal("find fixture album error:", err)
	}

	if err := db.Model(user).Association("Albums").Append(&album); err != nil {
		t.Fatal("link non-admin user to album error:", err)
	}

	// the persons of the fixture photos are now this user's
	if err := db.Model(&models.FaceGroup{}).Where("id <= 4").Update("owner_user_id", user.ID).Error; err != nil {
		t.Fatal(err)
	}

	return user, auth.AddUserToContext(context.Background(), user)
}

func TestCombineFaceGroups(t *testing.T) {
	t.Run("merges face groups when media does not overlap", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2},
			{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 3},
			{Model: models.Model{ID: 4}, FaceGroupID: 3, MediaID: 4},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.CombineFaceGroups(ctx, 1, []int{2, 3})
		if err != nil {
			t.Fatal("CombineFaceGroups failed:", err)
		}
		if result == nil || result.ID != 1 {
			t.Fatalf("expected destination face group 1, got %#v", result)
		}

		var imageFaces []*models.ImageFace
		if err := r.database.Where("face_group_id = ?", 1).Find(&imageFaces).Error; err != nil {
			t.Fatal("failed to query destination image faces:", err)
		}

		if len(imageFaces) != 4 {
			t.Fatalf("expected 4 image faces after merge, got %d", len(imageFaces))
		}
	})

	t.Run("merges shared photos by keeping the larger face", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		small := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}
		large := models.FaceRectangle{MinX: 0.1, MaxX: 0.5, MinY: 0.1, MaxY: 0.5}
		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: small},
			{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2, Rectangle: large},
			{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 2, Rectangle: small},
			{Model: models.Model{ID: 4}, FaceGroupID: 2, MediaID: 3, Rectangle: small},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.CombineFaceGroups(ctx, 1, []int{2})
		if err != nil {
			t.Fatal("CombineFaceGroups failed:", err)
		}
		if result == nil || result.ID != 1 {
			t.Fatalf("expected destination face group 1, got %#v", result)
		}

		expectFaceGroups(t, r, map[int]int{1: 1, 2: 1, 3: 2, 4: 1})
		expectFaceGroupExists(t, r, 2, true)
	})

	t.Run("swaps in a larger face from the source", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		small := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}
		large := models.FaceRectangle{MinX: 0.1, MaxX: 0.5, MinY: 0.1, MaxY: 0.5}
		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: small},
			{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 1, Rectangle: large},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		if _, err := r.CombineFaceGroups(ctx, 1, []int{2}); err != nil {
			t.Fatal("CombineFaceGroups failed:", err)
		}

		expectFaceGroups(t, r, map[int]int{1: 2, 2: 1})
		expectFaceGroupExists(t, r, 2, true)
	})

	t.Run("merges multiple sources that share a photo", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		small := models.FaceRectangle{MinX: 0.1, MaxX: 0.2, MinY: 0.1, MaxY: 0.2}
		large := models.FaceRectangle{MinX: 0.1, MaxX: 0.5, MinY: 0.1, MaxY: 0.5}
		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1, Rectangle: small},
			{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 2, Rectangle: small},
			{Model: models.Model{ID: 3}, FaceGroupID: 3, MediaID: 2, Rectangle: large},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		if _, err := r.CombineFaceGroups(ctx, 1, []int{2, 3}); err != nil {
			t.Fatal("CombineFaceGroups failed:", err)
		}

		expectFaceGroups(t, r, map[int]int{1: 1, 2: 2, 3: 1})
		expectFaceGroupExists(t, r, 2, true)
		expectFaceGroupExists(t, r, 3, false)
	})

	t.Run("non-admin user merges owned face groups", func(t *testing.T) {
		r, _, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		_, ctx := setupNonAdminUserWithAlbum(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2},
			{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 3},
			{Model: models.Model{ID: 4}, FaceGroupID: 3, MediaID: 4},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.CombineFaceGroups(ctx, 1, []int{2, 3})
		if err != nil {
			t.Fatal("CombineFaceGroups failed for non-admin user:", err)
		}
		if result == nil || result.ID != 1 {
			t.Fatalf("expected destination face group 1, got %#v", result)
		}

		var imageFaces []*models.ImageFace
		if err := r.database.Where("face_group_id = ?", 1).Find(&imageFaces).Error; err != nil {
			t.Fatal("failed to query destination image faces:", err)
		}
		if len(imageFaces) != 4 {
			t.Fatalf("expected 4 image faces after non-admin merge, got %d", len(imageFaces))
		}
	})
}

func TestMoveImageFaces(t *testing.T) {
	t.Run("moves image faces when destination does not contain selected media", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 2},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.MoveImageFaces(ctx, []int{1}, 2)
		if err != nil {
			t.Fatal("MoveImageFaces failed:", err)
		}
		if result == nil || result.ID != 2 {
			t.Fatalf("expected destination face group 2, got %#v", result)
		}

		var movedFace models.ImageFace
		if err := r.database.First(&movedFace, 1).Error; err != nil {
			t.Fatal(err)
		}
		if movedFace.FaceGroupID != 2 {
			t.Fatalf("expected image face to move to group 2, got group %d", movedFace.FaceGroupID)
		}
	})

	t.Run("rejects move when destination already contains selected media", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 1},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.MoveImageFaces(ctx, []int{1}, 2)
		if err == nil {
			t.Fatal("expected MoveImageFaces to reject duplicate media, got nil error")
		}
		if result != nil {
			t.Fatalf("expected nil result when move is rejected, got %#v", result)
		}
		if !strings.Contains(err.Error(), "duplicate images") {
			t.Fatalf("expected duplicate image validation error, got: %v", err)
		}

		var originalFace models.ImageFace
		if err := r.database.First(&originalFace, 1).Error; err != nil {
			t.Fatal(err)
		}
		if originalFace.FaceGroupID != 1 {
			t.Fatalf("expected rejected move to leave image face in group 1, got group %d", originalFace.FaceGroupID)
		}
	})

	t.Run("rejects move when selected faces contain duplicate media", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 3, MediaID: 1},
			{Model: models.Model{ID: 3}, FaceGroupID: 2, MediaID: 2},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.MoveImageFaces(ctx, []int{1, 2}, 2)
		if err == nil {
			t.Fatal("expected MoveImageFaces to reject duplicate selected media, got nil error")
		}
		if result != nil {
			t.Fatalf("expected nil result when move is rejected, got %#v", result)
		}
		if !strings.Contains(err.Error(), "duplicate images") {
			t.Fatalf("expected duplicate image validation error, got: %v", err)
		}
	})

	t.Run("non-admin user moves owned image faces", func(t *testing.T) {
		r, _, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		_, ctx := setupNonAdminUserWithAlbum(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 2},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		result, err := r.MoveImageFaces(ctx, []int{1}, 2)
		if err != nil {
			t.Fatal("MoveImageFaces failed for non-admin user:", err)
		}
		if result == nil || result.ID != 2 {
			t.Fatalf("expected destination face group 2, got %#v", result)
		}

		var movedFace models.ImageFace
		if err := r.database.First(&movedFace, 1).Error; err != nil {
			t.Fatal(err)
		}
		if movedFace.FaceGroupID != 2 {
			t.Fatalf("expected image face to move to group 2, got group %d", movedFace.FaceGroupID)
		}
	})
}

func TestGetUserOwnedImageFaces(t *testing.T) {
	t.Run("returns empty when image face IDs list is empty", func(t *testing.T) {
		r, _, user := setupFaceMutationTest(t)

		faces, err := getUserOwnedImageFaces(r.database, user, []int{})
		if err != nil {
			t.Fatal("unexpected error:", err)
		}
		if len(faces) != 0 {
			t.Fatalf("expected 0 faces for empty input, got %d", len(faces))
		}
	})

	t.Run("non-admin user with no album associations returns empty", func(t *testing.T) {
		r, _, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)

		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}

		pass := "5678"
		userNoAlbums, err := models.RegisterUser(r.database, "test_noalbums", &pass, false)
		if err != nil {
			t.Fatal("register user error:", err)
		}

		faces, err := getUserOwnedImageFaces(r.database, userNoAlbums, []int{1})
		if err != nil {
			t.Fatal("unexpected error:", err)
		}
		if len(faces) != 0 {
			t.Fatalf("expected 0 faces for user with no albums, got %d", len(faces))
		}
	})
}

func expectFaceGroups(t *testing.T, r *mutationResolver, want map[int]int) {
	t.Helper()
	for faceID, groupID := range want {
		var face models.ImageFace
		if err := r.database.First(&face, faceID).Error; err != nil {
			t.Fatal(err)
		}
		if face.FaceGroupID != groupID {
			t.Errorf("image face %d: expected group %d, got %d", faceID, groupID, face.FaceGroupID)
		}
	}
}

func expectFaceGroupExists(t *testing.T, r *mutationResolver, groupID int, want bool) {
	t.Helper()
	var count int64
	if err := r.database.Model(&models.FaceGroup{}).Where("id = ?", groupID).Count(&count).Error; err != nil {
		t.Fatal(err)
	}
	if (count > 0) != want {
		t.Errorf("face group %d: expected exists=%v, got count %d", groupID, want, count)
	}
}

func TestCombineFaceGroupsMovesPins(t *testing.T) {
	r, ctx, user := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)

	testDataList := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
		{Model: models.Model{ID: 2}, FaceGroupID: 2, MediaID: 2},
	}
	if err := r.database.Create(&testDataList).Error; err != nil {
		t.Fatal(err)
	}
	if err := r.database.Create(&models.PinnedFaceGroup{UserID: user.ID, FaceGroupID: 2}).Error; err != nil {
		t.Fatal(err)
	}

	if _, err := r.CombineFaceGroups(ctx, 1, []int{2}); err != nil {
		t.Fatal("CombineFaceGroups failed:", err)
	}

	var pins []models.PinnedFaceGroup
	if err := r.database.Where("user_id = ?", user.ID).Find(&pins).Error; err != nil {
		t.Fatal(err)
	}
	if len(pins) != 1 || pins[0].FaceGroupID != 1 {
		t.Fatalf("expected the pin to move to face group 1, got %+v", pins)
	}
}

func TestCombineFaceGroupsRejectsMissingGroups(t *testing.T) {
	t.Run("a source that no longer exists", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		if err := r.database.Create(&models.ImageFace{FaceGroupID: 1, MediaID: 1}).Error; err != nil {
			t.Fatal(err)
		}

		if _, err := r.CombineFaceGroups(ctx, 1, []int{99}); err != ErrFaceGroupNotFound {
			t.Fatalf("expected ErrFaceGroupNotFound, got %v", err)
		}
	})

	t.Run("a destination that no longer exists", func(t *testing.T) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		if err := r.database.Create(&models.ImageFace{FaceGroupID: 2, MediaID: 2}).Error; err != nil {
			t.Fatal(err)
		}

		if _, err := r.CombineFaceGroups(ctx, 99, []int{2}); err != ErrFaceGroupNotFound {
			t.Fatalf("expected ErrFaceGroupNotFound, got %v", err)
		}

		var face models.ImageFace
		if err := r.database.Where("media_id = ?", 2).First(&face).Error; err != nil {
			t.Fatal(err)
		}
		if face.FaceGroupID != 2 {
			t.Fatalf("expected the face to stay in group 2, got %d", face.FaceGroupID)
		}
	})

	t.Run("a group of another user's photos", func(t *testing.T) {
		r, _, admin := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		_, ctx := setupNonAdminUserWithAlbum(t, r)

		other := models.Album{Title: "Other", Path: "/other-album"}
		if err := r.database.Create(&other).Error; err != nil {
			t.Fatal(err)
		}
		otherMedia := models.Media{Path: "other1", AlbumID: other.ID}
		if err := r.database.Create(&otherMedia).Error; err != nil {
			t.Fatal(err)
		}
		faces := []models.ImageFace{
			{FaceGroupID: 1, MediaID: 1},
			{FaceGroupID: 2, MediaID: otherMedia.ID},
		}
		if err := r.database.Create(&faces).Error; err != nil {
			t.Fatal(err)
		}

		// person 2 is of the other user's photos
		if err := r.database.Model(&models.FaceGroup{}).Where("id = 2").Update("owner_user_id", admin.ID).Error; err != nil {
			t.Fatal(err)
		}

		if _, err := r.CombineFaceGroups(ctx, 1, []int{2}); err != ErrFaceGroupNotFound {
			t.Fatalf("expected ErrFaceGroupNotFound, got %v", err)
		}
	})
}

func TestUnassignImageFaces(t *testing.T) {
	r, ctx, _ := setupFaceMutationTest(t)
	createFaceMutationFixtures(t, r)

	testDataList := []models.ImageFace{
		{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
		{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2},
		{Model: models.Model{ID: 3}, FaceGroupID: 1, MediaID: 3},
		{Model: models.Model{ID: 4}, FaceGroupID: 2, MediaID: 4},
	}
	if err := r.database.Create(&testDataList).Error; err != nil {
		t.Fatal(err)
	}

	count, err := r.UnassignImageFaces(ctx, []int{2, 3, 4})
	if err != nil {
		t.Fatal("UnassignImageFaces failed:", err)
	}
	if count != 3 {
		t.Fatalf("expected 3 unassigned faces, got %d", count)
	}

	var faces []models.ImageFace
	if err := r.database.Order("id").Find(&faces).Error; err != nil {
		t.Fatal(err)
	}
	if faces[0].FaceGroupID != 1 {
		t.Errorf("face 1 should stay with its person, got group %d", faces[0].FaceGroupID)
	}
	groups := map[int]bool{}
	for _, face := range faces[1:] {
		if face.FaceGroupID <= 4 {
			t.Errorf("face %d should be in a new group, got %d", face.ID, face.FaceGroupID)
		}
		groups[face.FaceGroupID] = true
	}
	if len(groups) != 3 {
		t.Errorf("expected every unassigned face in a group of its own, got %v", groups)
	}

	expectFaceGroupExists(t, r, 1, true)
	expectFaceGroupExists(t, r, 2, false)
}

func TestAssignImageFaces(t *testing.T) {
	setup := func(t *testing.T) (*mutationResolver, context.Context) {
		r, ctx, _ := setupFaceMutationTest(t)
		createFaceMutationFixtures(t, r)
		testDataList := []models.ImageFace{
			{Model: models.Model{ID: 1}, FaceGroupID: 1, MediaID: 1},
			{Model: models.Model{ID: 2}, FaceGroupID: 1, MediaID: 2},
			{Model: models.Model{ID: 3}, FaceGroupID: 1, MediaID: 3},
			{Model: models.Model{ID: 4}, FaceGroupID: 2, MediaID: 3},
		}
		if err := r.database.Create(&testDataList).Error; err != nil {
			t.Fatal(err)
		}
		return r, ctx
	}

	t.Run("moves faces to an existing person, skipping photos it is already on", func(t *testing.T) {
		r, ctx := setup(t)
		destination := 2

		result, err := r.AssignImageFaces(ctx, []int{2, 3}, &destination, nil)
		if err != nil {
			t.Fatal("AssignImageFaces failed:", err)
		}
		if result.FaceGroup.ID != 2 || result.Moved != 1 || result.Skipped != 1 {
			t.Fatalf("expected 1 moved and 1 skipped into group 2, got %+v", result)
		}
		expectFaceGroups(t, r, map[int]int{1: 1, 2: 2, 3: 1, 4: 2})
	})

	t.Run("moves faces to a new person with the given name", func(t *testing.T) {
		r, ctx := setup(t)
		label := "  Alicia "

		result, err := r.AssignImageFaces(ctx, []int{1, 2, 3}, nil, &label)
		if err != nil {
			t.Fatal("AssignImageFaces failed:", err)
		}
		if result.Moved != 3 || result.FaceGroup.Label == nil || *result.FaceGroup.Label != "Alicia" {
			t.Fatalf("expected 3 faces moved to a new person Alicia, got %+v", result)
		}
		id := result.FaceGroup.ID
		expectFaceGroups(t, r, map[int]int{1: id, 2: id, 3: id})
		expectFaceGroupExists(t, r, 1, false)
	})

	t.Run("needs a person or a name", func(t *testing.T) {
		r, ctx := setup(t)
		empty := " "
		if _, err := r.AssignImageFaces(ctx, []int{1}, nil, &empty); err == nil {
			t.Fatal("expected an error without a person or name")
		}
	})
}

func TestFaceGroupYears(t *testing.T) {
	r, ctx, user := setupFaceMutationTest(t)
	db := r.database

	album := models.Album{Title: "Album", Path: "/album"}
	if err := db.Create(&album).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(user).Association("Albums").Append(&album); err != nil {
		t.Fatal(err)
	}

	dates := []time.Time{
		time.Date(2012, 3, 1, 10, 0, 0, 0, time.UTC),
		time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		time.Date(2026, 12, 31, 23, 0, 0, 0, time.UTC),
		time.Date(2014, 6, 1, 12, 0, 0, 0, time.UTC),
	}
	group := models.FaceGroup{}
	if err := db.Create(&group).Error; err != nil {
		t.Fatal(err)
	}
	for i, date := range dates {
		media := models.Media{Path: fmt.Sprintf("/album/%d.jpg", i), AlbumID: album.ID, DateShot: date}
		if err := db.Create(&media).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Create(&models.ImageFace{FaceGroupID: group.ID, MediaID: media.ID}).Error; err != nil {
			t.Fatal(err)
		}
	}

	fr := &faceGroupResolver{Resolver: r.Resolver}

	years, err := fr.Years(ctx, &group)
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(years) != "[2026 2014 2012]" {
		t.Errorf("expected the years newest first, got %v", years)
	}

	year := 2026
	faces, err := fr.ImageFaces(ctx, &group, nil, nil, nil, &year)
	if err != nil {
		t.Fatal(err)
	}
	if len(faces) != 2 {
		t.Fatalf("expected the 2 photos of 2026, got %d", len(faces))
	}

	all, err := fr.ImageFaces(ctx, &group, nil, nil, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 4 {
		t.Errorf("expected all 4 photos without a year, got %d", len(all))
	}
}
