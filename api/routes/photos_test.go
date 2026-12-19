package routes

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path"
	"testing"
	"time"

	"github.com/gorilla/mux"
	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/scanner"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/photoview/photoview/api/utils"
	"github.com/stretchr/testify/assert"
	"gorm.io/gorm"
)

func TestPhotoRoutes(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	user, err := models.RegisterUser(db, "testuser", nil, false)
	assert.NoError(t, err)
	album := models.Album{Title: "test_album", Path: "/photos"}
	assert.NoError(t, db.Model(&user).Association("Albums").Append(&album))

	media := models.Media{
		Title:    "test_media",
		Path:     "/photos/test_image.jpg",
		AlbumID:  album.ID,
		DateShot: time.Now(),
		Type:     models.MediaTypePhoto,
	}
	assert.NoError(t, db.Save(&media).Error)

	mediaURL := models.MediaURL{
		MediaID:     media.ID,
		Media:       &media,
		MediaName:   "test_image.jpg",
		Width:       1000,
		Height:      800,
		Purpose:     models.PhotoThumbnail,
		ContentType: "image/jpeg",
		FileSize:    1024,
	}
	assert.NoError(t, db.Save(&mediaURL).Error)

	tempDir := t.TempDir()
	orig := utils.MediaCachePath()
	utils.ConfigureTestCache(tempDir)
	defer utils.ConfigureTestCache(orig)

	router := mux.NewRouter()
	RegisterPhotoRoutes(db, router)

	// -- Test cases --

	// Non-existent media_name => 404 (no auth required)
	t.Run("media not found", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/does_not_exist.jpg", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusNotFound, rec.Code)
		assert.Equal(t, "404 - Media not found", rec.Body.String())
	})

	// Missing auth => 403
	t.Run("auth failure", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/test_image.jpg", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusForbidden, rec.Code)
		assert.Contains(t, rec.Body.String(), "unauthorized")
	})

	// Cache miss + scan error => 500
	t.Run("scan failure yields 500", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/test_image.jpg", nil)
		ctx := auth.AddUserToContext(req.Context(), user)
		req = req.WithContext(ctx)

		// ensure no cached file
		cachedPath, err := mediaURL.CachedPath()
		assert.NoError(t, err)
		os.Remove(cachedPath)

		// mock scan to fail
		origScan := scanner.ProcessSingleMediaFunc
		scanner.ProcessSingleMediaFunc = func(ctx context.Context, db *gorm.DB, m *models.Media) error {
			return fmt.Errorf("scan error")
		}
		defer func() { scanner.ProcessSingleMediaFunc = origScan }()

		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusInternalServerError, rec.Code)
		assert.Contains(t, rec.Body.String(), "server error")
	})

	// Cache hit => 200 with correct body and headers
	t.Run("cache hit serves file", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/test_image.jpg", nil)
		ctx := auth.AddUserToContext(req.Context(), user)
		req = req.WithContext(ctx)

		// pre-create cached file
		cachedPath, err := mediaURL.CachedPath()
		assert.NoError(t, err)
		assert.NoError(t, os.MkdirAll(path.Dir(cachedPath), 0755))
		content := []byte("cached-binary")
		assert.NoError(t, os.WriteFile(cachedPath, content, 0644))

		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "cached-binary", rec.Body.String())
		assert.Equal(t, "private, max-age=31536000, immutable", rec.Header().Get("Cache-Control"))
		assert.Equal(t, "image/jpeg", rec.Header().Get("Content-Type"))
	})

	// Trashed media is only served to admins, so they can review and restore it
	t.Run("trashed media", func(t *testing.T) {
		assert.NoError(t, db.Model(&media).Update("trashed", true).Error)
		defer db.Model(&media).Update("trashed", false)

		// the cached file from the previous test is still in place
		cachedPath, err := mediaURL.CachedPath()
		assert.NoError(t, err)
		assert.NoError(t, os.MkdirAll(path.Dir(cachedPath), 0755))
		assert.NoError(t, os.WriteFile(cachedPath, []byte("cached-binary"), 0644))

		t.Run("is not found for a regular user", func(t *testing.T) {
			req := httptest.NewRequest("GET", "/test_image.jpg", nil)
			req = req.WithContext(auth.AddUserToContext(req.Context(), user))

			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusNotFound, rec.Code)
		})

		t.Run("is not found without a user", func(t *testing.T) {
			req := httptest.NewRequest("GET", "/test_image.jpg", nil)

			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusNotFound, rec.Code)
		})

		t.Run("is served to an admin", func(t *testing.T) {
			admin, err := models.RegisterUser(db, "testadmin", nil, true)
			assert.NoError(t, err)
			assert.NoError(t, db.Model(&admin).Association("Albums").Append(&album))

			req := httptest.NewRequest("GET", "/test_image.jpg", nil)
			req = req.WithContext(auth.AddUserToContext(req.Context(), admin))

			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusOK, rec.Code)
			assert.Equal(t, "cached-binary", rec.Body.String())
		})
	})

	// Group members can see the photos of the group's albums
	t.Run("group member", func(t *testing.T) {
		cachedPath, err := mediaURL.CachedPath()
		assert.NoError(t, err)
		assert.NoError(t, os.MkdirAll(path.Dir(cachedPath), 0755))
		assert.NoError(t, os.WriteFile(cachedPath, []byte("cached-binary"), 0644))

		member, err := models.RegisterUser(db, "groupmember", nil, false)
		assert.NoError(t, err)

		request := func() int {
			req := httptest.NewRequest("GET", "/test_image.jpg", nil)
			req = req.WithContext(auth.AddUserToContext(req.Context(), member))
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			return rec.Code
		}

		assert.Equal(t, http.StatusForbidden, request(), "not in a group yet")

		group := models.UserGroup{Name: "family"}
		assert.NoError(t, db.Create(&group).Error)
		assert.NoError(t, db.Model(&group).Association("Members").Append(member))
		assert.NoError(t, models.AddAlbumTreeToGroup(db, group.ID, &album))

		assert.Equal(t, http.StatusOK, request())
	})

	// A single shared photo can be seen without access to its album
	t.Run("shared media", func(t *testing.T) {
		cachedPath, err := mediaURL.CachedPath()
		assert.NoError(t, err)
		assert.NoError(t, os.MkdirAll(path.Dir(cachedPath), 0755))
		assert.NoError(t, os.WriteFile(cachedPath, []byte("cached-binary"), 0644))

		recipient, err := models.RegisterUser(db, "recipient", nil, false)
		assert.NoError(t, err)

		request := func() int {
			req := httptest.NewRequest("GET", "/test_image.jpg", nil)
			req = req.WithContext(auth.AddUserToContext(req.Context(), recipient))
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			return rec.Code
		}

		assert.Equal(t, http.StatusForbidden, request(), "not shared yet")

		assert.NoError(t, db.Create(&models.MediaShare{MediaID: media.ID, SharedByID: user.ID, UserID: &recipient.ID}).Error)
		assert.Equal(t, http.StatusOK, request())
	})
}
