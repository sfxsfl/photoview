package routes

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/mux"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/scanner"
	"gorm.io/gorm"
)

// The export of photos and videos the user marked in a gallery: one file at
// a time, or many in a ZIP file.
//
//	GET  /download/media/{media_id}/{format}  one file
//	POST /download/media/{format}             a ZIP file of the media in the form field "ids", comma separated
//
// format is "jpg", a file every program can open (the high resolution JPEG
// Photoview made of a RAW or HEIC photo, the web version of a video, else
// the original file), or "original", the file as it is on disk.

const (
	exportJPG      = "jpg"
	exportOriginal = "original"
	maxExportFiles = 10000
)

func registerMediaDownloadRoutes(db *gorm.DB, router *mux.Router) {
	router.HandleFunc("/media/{media_id}/{format}", func(w http.ResponseWriter, r *http.Request) {
		format := mux.Vars(r)["format"]
		if format != exportJPG && format != exportOriginal {
			http.Error(w, "invalid format", http.StatusBadRequest)
			return
		}
		mediaID, err := strconv.Atoi(mux.Vars(r)["media_id"])
		if err != nil || mediaID <= 0 {
			http.Error(w, "invalid media id", http.StatusBadRequest)
			return
		}

		var media models.Media
		if err := db.First(&media, mediaID).Error; err != nil {
			http.Error(w, "404", http.StatusNotFound)
			return
		}
		if ok, response, status, err := authenticateMedia(&media, db, r); !ok {
			if err != nil {
				log.Warn(r.Context(), "Unauthorized media export", "reason", err)
			}
			http.Error(w, response, status)
			return
		}

		file, err := exportFile(r, db, &media, format)
		if err != nil {
			log.Error(r.Context(), "Could not export media", "media", media.ID, "error", err)
			http.Error(w, internalServerError, http.StatusInternalServerError)
			return
		}

		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", attachment(file.name))
		http.ServeFile(w, r, file.path)
	}).Methods(http.MethodGet)

	router.HandleFunc("/media/{format}", func(w http.ResponseWriter, r *http.Request) {
		format := mux.Vars(r)["format"]
		if format != exportJPG && format != exportOriginal {
			http.Error(w, "invalid format", http.StatusBadRequest)
			return
		}

		ids, err := parseMediaIDs(r.FormValue("ids"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		var media []*models.Media
		if err := db.Where("id IN ?", ids).Find(&media).Error; err != nil {
			http.Error(w, internalServerError, http.StatusInternalServerError)
			return
		}
		if len(media) != len(ids) {
			http.Error(w, "404", http.StatusNotFound)
			return
		}
		// keep the order the user saw them in
		byID := make(map[int]*models.Media, len(media))
		for _, m := range media {
			byID[m.ID] = m
		}
		for i, id := range ids {
			media[i] = byID[id]
		}

		// every file must be allowed before the ZIP file starts
		for _, m := range media {
			if ok, response, status, err := authenticateMedia(m, db, r); !ok {
				if err != nil {
					log.Warn(r.Context(), "Unauthorized media export", "reason", err)
				}
				http.Error(w, response, status)
				return
			}
		}

		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", attachment(fmt.Sprintf("Photoview %s.zip", time.Now().Format("2006-01-02 15-04"))))

		zipWriter := zip.NewWriter(w)
		names := map[string]bool{}
		for _, m := range media {
			file, err := exportFile(r, db, m, format)
			if err != nil {
				// the response has started: leave the file out and go on
				log.Error(r.Context(), "Could not export media into ZIP file", "media", m.ID, "error", err)
				continue
			}
			if err := addToZip(zipWriter, file, uniqueName(names, file.name)); err != nil {
				log.Error(r.Context(), "Could not write ZIP file", "media", m.ID, "error", err)
				return
			}
		}
		if err := zipWriter.Close(); err != nil {
			log.Error(r.Context(), "Could not finish ZIP file", "error", err)
		}
	}).Methods(http.MethodPost)
}

func parseMediaIDs(value string) ([]int, error) {
	var ids []int
	seen := map[int]bool{}
	for _, part := range strings.Split(value, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		id, err := strconv.Atoi(part)
		if err != nil || id <= 0 {
			return nil, errors.New("invalid media id")
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil, errors.New("no media given")
	}
	if len(ids) > maxExportFiles {
		return nil, fmt.Errorf("at most %d files at once", maxExportFiles)
	}
	return ids, nil
}

type exportedFile struct {
	path    string
	name    string
	modTime time.Time
}

// exportFile finds the file to export for the media in the format.
func exportFile(r *http.Request, db *gorm.DB, media *models.Media, format string) (*exportedFile, error) {
	original := &exportedFile{path: media.Path, name: path.Base(media.Path)}
	if info, err := os.Stat(media.Path); err == nil {
		original.modTime = info.ModTime()
	}
	if format == exportOriginal {
		if original.modTime.IsZero() {
			return nil, fmt.Errorf("original file %s not found", media.Path)
		}
		return original, nil
	}

	purpose, ext := models.PhotoHighRes, ".jpg"
	if media.Type == models.MediaTypeVideo {
		purpose, ext = models.VideoWeb, ".mp4"
	}

	var url models.MediaURL
	err := db.Where("media_id = ? AND purpose = ?", media.ID, purpose).First(&url).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		// the original is fit for the web already, e.g. a JPEG
		if original.modTime.IsZero() {
			return nil, fmt.Errorf("original file %s not found", media.Path)
		}
		return original, nil
	} else if err != nil {
		return nil, err
	}
	url.Media = media

	cached, err := url.CachedPath()
	if err != nil {
		return nil, err
	}
	if _, err := os.Stat(cached); os.IsNotExist(err) {
		if err := scanner.ProcessSingleMediaFunc(r.Context(), db, media); err != nil {
			return nil, fmt.Errorf("generate %s: %w", purpose, err)
		}
	}
	info, err := os.Stat(cached)
	if err != nil {
		return nil, err
	}

	name := strings.TrimSuffix(original.name, path.Ext(original.name)) + ext
	modTime := original.modTime
	if modTime.IsZero() {
		modTime = info.ModTime()
	}
	return &exportedFile{path: cached, name: name, modTime: modTime}, nil
}

func addToZip(zipWriter *zip.Writer, file *exportedFile, name string) error {
	src, err := os.Open(file.path)
	if err != nil {
		return err
	}
	defer src.Close()

	// photos and videos are compressed already: store them as they are
	header := &zip.FileHeader{Name: name, Method: zip.Store, Modified: file.modTime}
	dst, err := zipWriter.CreateHeader(header)
	if err != nil {
		return err
	}
	_, err = io.Copy(dst, src)
	return err
}

// uniqueName makes file names unique within a ZIP file: the second
// "IMG_1.jpg" becomes "IMG_1 (2).jpg".
func uniqueName(taken map[string]bool, name string) string {
	ext := path.Ext(name)
	base := strings.TrimSuffix(name, ext)
	unique := name
	for n := 2; taken[strings.ToLower(unique)]; n++ {
		unique = fmt.Sprintf("%s (%d)%s", base, n, ext)
	}
	taken[strings.ToLower(unique)] = true
	return unique
}

func attachment(name string) string {
	if value := mime.FormatMediaType("attachment", map[string]string{"filename": name}); value != "" {
		return value
	}
	return "attachment"
}
