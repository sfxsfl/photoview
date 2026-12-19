package routes

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"

	"github.com/gorilla/mux"
	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/models"
	"github.com/photoview/photoview/api/graphql/models/actions"
	"gorm.io/gorm"
)

// MaxUploadFileSize is the largest file accepted by the upload route.
var MaxUploadFileSize int64 = 4 << 30 // 4 GiB

// uploadExtensions are the file types the upload route accepts: photos, raw files and videos.
var uploadExtensions = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true, ".bmp": true,
	".tif": true, ".tiff": true, ".heic": true, ".heif": true, ".avif": true, ".jxl": true,
	".dng": true, ".cr2": true, ".cr3": true, ".crw": true, ".nef": true, ".nrw": true,
	".arw": true, ".srf": true, ".sr2": true, ".orf": true, ".rw2": true, ".raf": true,
	".pef": true, ".srw": true, ".x3f": true, ".3fr": true, ".erf": true, ".kdc": true,
	".mrw": true, ".raw": true,
	".mp4": true, ".m4v": true, ".mov": true, ".avi": true, ".mkv": true, ".webm": true,
	".3gp": true, ".mts": true, ".m2ts": true, ".mpg": true, ".mpeg": true, ".wmv": true,
}

type UploadSkipped struct {
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

type UploadResult struct {
	Uploaded []string        `json:"uploaded"`
	Skipped  []UploadSkipped `json:"skipped"`
}

// RegisterUploadRoutes adds POST /album/{album_id}: multipart files ("files") are saved into the
// album's folder, or into a new or existing subfolder given by the "folder" query parameter.
// The folder may be nested ("Holiday/Day 1"), so whole folders can be uploaded file by file.
// afterUpload is called with the album's owners so their scans pick up the new files.
func RegisterUploadRoutes(db *gorm.DB, router *mux.Router, afterUpload func(owners []*models.User)) {
	router.HandleFunc("/album/{album_id}", func(w http.ResponseWriter, r *http.Request) {
		user := auth.UserFromContext(r.Context())
		if user == nil {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}

		albumID, err := strconv.Atoi(mux.Vars(r)["album_id"])
		if err != nil || albumID <= 0 {
			http.Error(w, "invalid album id", http.StatusBadRequest)
			return
		}

		var album models.Album
		if err := db.First(&album, albumID).Error; errors.Is(err, gorm.ErrRecordNotFound) {
			http.Error(w, "album not found", http.StatusNotFound)
			return
		} else if err != nil {
			log.Printf("ERROR: find album for upload: %v\n", err)
			http.Error(w, internalServerError, http.StatusInternalServerError)
			return
		}

		canUpload, err := actions.CanUploadToAlbum(db, user, &album)
		if err != nil {
			log.Printf("ERROR: check upload permission: %v\n", err)
			http.Error(w, internalServerError, http.StatusInternalServerError)
			return
		}
		if !canUpload {
			http.Error(w, "you may only upload into your own folders", http.StatusForbidden)
			return
		}

		targetDir := album.Path
		if folder := r.URL.Query().Get("folder"); strings.TrimSpace(folder) != "" {
			relative, err := cleanFolderPath(folder)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			targetDir = filepath.Join(album.Path, relative)
			if err := os.MkdirAll(targetDir, 0o755); err != nil {
				log.Printf("WARN: create upload folder %q: %v\n", targetDir, err)
				http.Error(w, writeErrorMessage(err), http.StatusInternalServerError)
				return
			}
		}

		reader, err := r.MultipartReader()
		if err != nil {
			http.Error(w, "expected a multipart upload", http.StatusBadRequest)
			return
		}

		result := UploadResult{Uploaded: []string{}, Skipped: []UploadSkipped{}}
		for {
			part, err := reader.NextPart()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				http.Error(w, "broken upload: "+err.Error(), http.StatusBadRequest)
				return
			}
			if part.FormName() != "files" || part.FileName() == "" {
				part.Close()
				continue
			}

			saved, reason, err := saveUploadedFile(targetDir, part.FileName(), part)
			part.Close()
			if err != nil {
				log.Printf("WARN: save uploaded file into %q: %v\n", targetDir, err)
				if len(result.Uploaded) == 0 {
					http.Error(w, writeErrorMessage(err), http.StatusInternalServerError)
					return
				}
				result.Skipped = append(result.Skipped, UploadSkipped{Name: part.FileName(), Reason: writeErrorMessage(err)})
				continue
			}
			if reason != "" {
				result.Skipped = append(result.Skipped, UploadSkipped{Name: part.FileName(), Reason: reason})
				continue
			}
			result.Uploaded = append(result.Uploaded, saved)
		}

		if len(result.Uploaded) > 0 && afterUpload != nil {
			owners, err := actions.AlbumOwners(db, &album)
			if err != nil {
				log.Printf("WARN: find album owners to scan after upload: %v\n", err)
			} else {
				afterUpload(owners)
			}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(result)
	}).Methods(http.MethodPost)
}

// cleanFolderPath checks every part of a relative folder path like "Holiday/Day 1"
// and returns it joined for the file system.
func cleanFolderPath(folder string) (string, error) {
	var parts []string
	for _, part := range strings.Split(strings.ReplaceAll(folder, `\`, "/"), "/") {
		if strings.TrimSpace(part) == "" {
			continue
		}
		name, err := cleanFolderName(part)
		if err != nil {
			return "", err
		}
		parts = append(parts, name)
	}
	if len(parts) == 0 {
		return "", errors.New("invalid folder name")
	}
	if len(parts) > 20 {
		return "", errors.New("the folder is nested too deeply")
	}
	return filepath.Join(parts...), nil
}

func cleanFolderName(name string) (string, error) {
	name = strings.TrimSpace(name)
	switch {
	case name == "", name == ".", name == "..":
		return "", errors.New("invalid folder name")
	case strings.ContainsAny(name, `/\`), strings.ContainsRune(name, 0):
		return "", errors.New("the folder name must not contain / or \\")
	case strings.HasPrefix(name, "."):
		return "", errors.New("the folder name must not start with a dot")
	case len(name) > 200:
		return "", errors.New("the folder name is too long")
	}
	return name, nil
}

// saveUploadedFile writes the file into dir under its own base name, adding " (2)", " (3)" and so on
// if a file of that name exists. It returns the saved name, or a reason why the file was skipped.
func saveUploadedFile(dir string, fileName string, content io.Reader) (saved string, skipReason string, err error) {
	name := filepath.Base(strings.ReplaceAll(fileName, `\`, "/"))
	if name == "" || name == "." || name == "/" || strings.HasPrefix(name, ".") {
		return "", "invalid file name", nil
	}
	ext := strings.ToLower(filepath.Ext(name))
	if !uploadExtensions[ext] {
		return "", "not a photo or video", nil
	}

	// Write to a hidden temporary file first, the scanner ignores it until it is complete
	random := make([]byte, 8)
	rand.Read(random)
	tmpPath := filepath.Join(dir, ".upload-"+hex.EncodeToString(random)+".part")
	tmp, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return "", "", err
	}
	written, err := io.Copy(tmp, io.LimitReader(content, MaxUploadFileSize+1))
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(tmpPath)
		return "", "", err
	}
	if written > MaxUploadFileSize {
		os.Remove(tmpPath)
		return "", fmt.Sprintf("larger than %d MiB", MaxUploadFileSize>>20), nil
	}

	base := strings.TrimSuffix(name, filepath.Ext(name))
	for i := 1; ; i++ {
		candidate := name
		if i > 1 {
			candidate = fmt.Sprintf("%s (%d)%s", base, i, filepath.Ext(name))
		}
		// A hard link fails if the target exists, so concurrent uploads never overwrite each other
		err := os.Link(tmpPath, filepath.Join(dir, candidate))
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			// Some file systems have no hard links: fall back to a rename after checking
			if _, statErr := os.Lstat(filepath.Join(dir, candidate)); statErr == nil {
				continue
			}
			if err := os.Rename(tmpPath, filepath.Join(dir, candidate)); err != nil {
				os.Remove(tmpPath)
				return "", "", err
			}
			return candidate, "", nil
		}
		os.Remove(tmpPath)
		return candidate, "", nil
	}
}

func writeErrorMessage(err error) string {
	if errors.Is(err, os.ErrPermission) || errors.Is(err, syscall.EROFS) {
		return "the folder is not writable: ask the admin to mount it read-write"
	}
	return "could not save the file"
}
