package routes

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/gorilla/mux"
	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUploadRoutes(t *testing.T) {
	db := test_utils.DatabaseTest(t)

	dir := t.TempDir()
	password := "1234"
	owner, err := models.RegisterUser(db, "julian", &password, false)
	require.NoError(t, err)
	other, err := models.RegisterUser(db, "gast", &password, false)
	require.NoError(t, err)
	admin, err := models.RegisterUser(db, "admin", &password, true)
	require.NoError(t, err)

	album := models.Album{Title: "julian", Path: dir}
	require.NoError(t, db.Model(owner).Association("Albums").Append(&album))

	var scanned []string
	router := mux.NewRouter()
	RegisterUploadRoutes(db, router, func(owners []*models.User) {
		for _, o := range owners {
			scanned = append(scanned, o.Username)
		}
	})

	type file struct{ name, content string }
	upload := func(user *models.User, query string, files ...file) (*httptest.ResponseRecorder, UploadResult) {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		for _, f := range files {
			part, err := form.CreateFormFile("files", f.name)
			require.NoError(t, err)
			part.Write([]byte(f.content))
		}
		require.NoError(t, form.Close())

		req := httptest.NewRequest("POST", "/album/"+itoa(album.ID)+query, &body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		if user != nil {
			req = req.WithContext(auth.AddUserToContext(req.Context(), user))
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		var result UploadResult
		if rec.Code == http.StatusOK {
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
		}
		return rec, result
	}

	t.Run("the owner uploads into the folder, existing names get a number", func(t *testing.T) {
		scanned = nil
		rec, result := upload(owner, "", file{"rose.jpg", "one"}, file{"rose.jpg", "two"}, file{"notes.txt", "x"})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		assert.Equal(t, []string{"rose.jpg", "rose (2).jpg"}, result.Uploaded)
		assert.Equal(t, []UploadSkipped{{Name: "notes.txt", Reason: "not a photo or video"}}, result.Skipped)
		assert.Equal(t, []string{"julian"}, scanned, "the owner's folders are scanned")

		content, err := os.ReadFile(filepath.Join(dir, "rose (2).jpg"))
		require.NoError(t, err)
		assert.Equal(t, "two", string(content))

		leftovers, _ := filepath.Glob(filepath.Join(dir, ".upload-*"))
		assert.Empty(t, leftovers, "temporary files are removed")
	})

	t.Run("file names cannot leave the folder", func(t *testing.T) {
		rec, result := upload(owner, "", file{"../../evil.jpg", "x"})
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, []string{"evil.jpg"}, result.Uploaded)
		assert.FileExists(t, filepath.Join(dir, "evil.jpg"))
	})

	t.Run("into a new subfolder", func(t *testing.T) {
		rec, result := upload(owner, "?folder=Urlaub%202024", file{"beach.png", "x"})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		assert.Equal(t, []string{"beach.png"}, result.Uploaded)
		assert.FileExists(t, filepath.Join(dir, "Urlaub 2024", "beach.png"))

		rec, result = upload(owner, "?folder=Urlaub%202024%2FTag%201%2F", file{"sunset.jpg", "x"})
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		assert.Equal(t, []string{"sunset.jpg"}, result.Uploaded)
		assert.FileExists(t, filepath.Join(dir, "Urlaub 2024", "Tag 1", "sunset.jpg"), "nested folders for folder uploads")

		rec, _ = upload(owner, "?folder=..%2Fescape", file{"beach.png", "x"})
		assert.Equal(t, http.StatusBadRequest, rec.Code)
		rec, _ = upload(owner, "?folder=ok%2F..%2F..%2Fescape", file{"beach.png", "x"})
		assert.Equal(t, http.StatusBadRequest, rec.Code)
		rec, _ = upload(owner, "?folder=ok%2F.git", file{"beach.png", "x"})
		assert.Equal(t, http.StatusBadRequest, rec.Code)
		rec, _ = upload(owner, "?folder=.hidden", file{"beach.png", "x"})
		assert.Equal(t, http.StatusBadRequest, rec.Code)
	})

	t.Run("other users cannot upload into the folder", func(t *testing.T) {
		scanned = nil
		rec, _ := upload(other, "", file{"spam.jpg", "x"})
		assert.Equal(t, http.StatusForbidden, rec.Code)
		assert.NoFileExists(t, filepath.Join(dir, "spam.jpg"))

		rec, _ = upload(nil, "", file{"spam.jpg", "x"})
		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Empty(t, scanned)
	})

	t.Run("admins can upload anywhere, the owner's scan picks it up", func(t *testing.T) {
		scanned = nil
		rec, result := upload(admin, "", file{"from-admin.mp4", "x"})
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, []string{"from-admin.mp4"}, result.Uploaded)
		assert.Equal(t, []string{"julian"}, scanned)
	})

	t.Run("a read-only folder gives a clear error", func(t *testing.T) {
		if os.Geteuid() == 0 {
			t.Skip("root can write into read-only folders")
		}
		require.NoError(t, os.Chmod(dir, 0o555))
		defer os.Chmod(dir, 0o755)

		rec, _ := upload(owner, "", file{"late.jpg", "x"})
		assert.Equal(t, http.StatusInternalServerError, rec.Code)
		assert.Contains(t, rec.Body.String(), "not writable")
	})
}

func itoa(i int) string {
	b, _ := json.Marshal(i)
	return string(b)
}
