package routes

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/mux"
	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/test_utils"
	"github.com/photoview/photoview/api/utils"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMediaExport(t *testing.T) {
	db := test_utils.DatabaseTest(t)
	cache := t.TempDir()
	original := utils.GetTestCachePath()
	utils.ConfigureTestCache(cache)
	t.Cleanup(func() { utils.ConfigureTestCache(original) })

	password := "1234"
	owner, err := models.RegisterUser(db, "owner", &password, false)
	require.NoError(t, err)
	stranger, err := models.RegisterUser(db, "stranger", &password, false)
	require.NoError(t, err)

	root := t.TempDir()
	sub := path.Join(root, "sub")
	require.NoError(t, os.Mkdir(sub, 0o755))
	write := func(p, content string) {
		require.NoError(t, os.WriteFile(p, []byte(content), 0o644))
	}
	write(path.Join(root, "a.jpg"), "jpeg a")
	write(path.Join(root, "raw.CR2"), "raw data")
	write(path.Join(sub, "a.jpg"), "jpeg sub a")

	album := models.Album{Title: "root", Path: root}
	require.NoError(t, db.Create(&album).Error)
	subAlbum := models.Album{Title: "sub", Path: sub, ParentAlbumID: &album.ID}
	require.NoError(t, db.Create(&subAlbum).Error)
	require.NoError(t, db.Model(owner).Association("Albums").Append(&album, &subAlbum))

	jpeg := models.Media{Title: "a.jpg", Path: path.Join(root, "a.jpg"), AlbumID: album.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	raw := models.Media{Title: "raw.CR2", Path: path.Join(root, "raw.CR2"), AlbumID: album.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	subJpeg := models.Media{Title: "a.jpg", Path: path.Join(sub, "a.jpg"), AlbumID: subAlbum.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
	require.NoError(t, db.Create(&jpeg).Error)
	require.NoError(t, db.Create(&raw).Error)
	require.NoError(t, db.Create(&subJpeg).Error)

	// the high resolution JPEG Photoview made of the RAW photo
	highRes := models.MediaURL{MediaID: raw.ID, MediaName: "raw_highres.jpg", Purpose: models.PhotoHighRes, ContentType: "image/jpeg"}
	require.NoError(t, db.Create(&highRes).Error)
	cacheDir := path.Join(cache, strconv.Itoa(album.ID), strconv.Itoa(raw.ID))
	require.NoError(t, os.MkdirAll(cacheDir, 0o755))
	write(path.Join(cacheDir, "raw_highres.jpg"), "converted jpeg")

	serve := func(user *models.User, req *http.Request) *httptest.ResponseRecorder {
		router := mux.NewRouter()
		RegisterDownloadRoutes(db, router)
		if user != nil {
			req = req.WithContext(auth.AddUserToContext(req.Context(), user))
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	get := func(user *models.User, media *models.Media, format string) *httptest.ResponseRecorder {
		return serve(user, httptest.NewRequest(http.MethodGet, "/media/"+strconv.Itoa(media.ID)+"/"+format, nil))
	}
	postZip := func(user *models.User, format string, media ...*models.Media) *httptest.ResponseRecorder {
		ids := make([]string, len(media))
		for i, m := range media {
			ids[i] = strconv.Itoa(m.ID)
		}
		form := url.Values{"ids": {strings.Join(ids, ",")}}
		req := httptest.NewRequest(http.MethodPost, "/media/"+format, strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		return serve(user, req)
	}
	zipContent := func(t *testing.T, rec *httptest.ResponseRecorder) map[string]string {
		reader, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
		require.NoError(t, err)
		files := map[string]string{}
		for _, f := range reader.File {
			r, err := f.Open()
			require.NoError(t, err)
			data, err := io.ReadAll(r)
			require.NoError(t, err)
			files[f.Name] = string(data)
		}
		return files
	}

	t.Run("a JPEG photo is exported as it is", func(t *testing.T) {
		rec := get(owner, &jpeg, "jpg")
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "jpeg a", rec.Body.String())
		assert.Contains(t, rec.Header().Get("Content-Disposition"), `filename=a.jpg`)
	})

	t.Run("a RAW photo is exported as JPEG with its own name", func(t *testing.T) {
		rec := get(owner, &raw, "jpg")
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "converted jpeg", rec.Body.String())
		assert.Contains(t, rec.Header().Get("Content-Disposition"), `filename=raw.jpg`)
	})

	t.Run("the original of a RAW photo is the RAW file", func(t *testing.T) {
		rec := get(owner, &raw, "original")
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "raw data", rec.Body.String())
		assert.Contains(t, rec.Header().Get("Content-Disposition"), `filename=raw.CR2`)
	})

	t.Run("an unknown format is refused", func(t *testing.T) {
		assert.Equal(t, http.StatusBadRequest, get(owner, &jpeg, "png").Code)
	})

	t.Run("others can't export the photo", func(t *testing.T) {
		assert.Equal(t, http.StatusForbidden, get(stranger, &jpeg, "jpg").Code)
		assert.Equal(t, http.StatusForbidden, get(nil, &jpeg, "jpg").Code)
	})

	t.Run("a ZIP file holds all files with unique names", func(t *testing.T) {
		rec := postZip(owner, "jpg", &jpeg, &raw, &subJpeg)
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "application/zip", rec.Header().Get("Content-Type"))
		assert.Contains(t, rec.Header().Get("Content-Disposition"), ".zip")

		files := zipContent(t, rec)
		names := make([]string, 0, len(files))
		for name := range files {
			names = append(names, name)
		}
		sort.Strings(names)
		assert.Equal(t, []string{"a (2).jpg", "a.jpg", "raw.jpg"}, names)
		assert.Equal(t, "jpeg a", files["a.jpg"])
		assert.Equal(t, "jpeg sub a", files["a (2).jpg"])
		assert.Equal(t, "converted jpeg", files["raw.jpg"])
	})

	t.Run("a ZIP file of originals", func(t *testing.T) {
		rec := postZip(owner, "original", &raw)
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, map[string]string{"raw.CR2": "raw data"}, zipContent(t, rec))
	})

	t.Run("a ZIP file is refused when one file isn't allowed", func(t *testing.T) {
		other := t.TempDir()
		write(path.Join(other, "secret.jpg"), "secret")
		otherAlbum := models.Album{Title: "other", Path: other}
		require.NoError(t, db.Create(&otherAlbum).Error)
		require.NoError(t, db.Model(stranger).Association("Albums").Append(&otherAlbum))
		secret := models.Media{Title: "secret.jpg", Path: path.Join(other, "secret.jpg"), AlbumID: otherAlbum.ID, Type: models.MediaTypePhoto, DateShot: time.Now()}
		require.NoError(t, db.Create(&secret).Error)

		rec := postZip(owner, "jpg", &jpeg, &secret)
		assert.Equal(t, http.StatusForbidden, rec.Code)
		assert.NotContains(t, rec.Body.String(), "secret")
	})

	t.Run("invalid ids are refused", func(t *testing.T) {
		form := url.Values{"ids": {"1,abc"}}
		req := httptest.NewRequest(http.MethodPost, "/media/jpg", strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		assert.Equal(t, http.StatusBadRequest, serve(owner, req).Code)

		req = httptest.NewRequest(http.MethodPost, "/media/jpg", strings.NewReader(""))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		assert.Equal(t, http.StatusBadRequest, serve(owner, req).Code)
	})
}

func TestUniqueName(t *testing.T) {
	taken := map[string]bool{}
	assert.Equal(t, "a.jpg", uniqueName(taken, "a.jpg"))
	assert.Equal(t, "A (2).JPG", uniqueName(taken, "A.JPG"))
	assert.Equal(t, "a (3).jpg", uniqueName(taken, "a.jpg"))
	assert.Equal(t, "b", uniqueName(taken, "b"))
}
