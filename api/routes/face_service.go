package routes

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gorilla/mux"
	"gorm.io/gorm"

	"github.com/photoview/photoview/api/log"
	"github.com/photoview/photoview/api/scanner/face_detection"
)

// RegisterFaceServiceRoutes serves the external face service: the queue of
// photos to analyze, an image of a photo, and the faces it found. The service
// authenticates with the key in PHOTOVIEW_FACE_API_KEY as bearer token.
func RegisterFaceServiceRoutes(db *gorm.DB, router *mux.Router) {
	router.Use(faceServiceAuth)

	router.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) {
		status, err := face_detection.ExternalAnalysisStatus(db)
		if err != nil {
			faceServiceError(w, r, err)
			return
		}
		writeJSON(w, status)
	}).Methods(http.MethodGet)

	router.HandleFunc("/queue", func(w http.ResponseWriter, r *http.Request) {
		limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
		if limit <= 0 {
			limit = 50
		}
		items, pending, err := face_detection.ExternalQueue(db, limit)
		if err != nil {
			faceServiceError(w, r, err)
			return
		}
		// the settings: the face service applies them to the photos it gets
		config := face_detection.CurrentServiceConfig()
		writeJSON(w, map[string]any{
			"items":   items,
			"pending": pending,
			"config": map[string]any{
				"model":         config.Model,
				"det_threshold": config.DetThreshold,
				"min_face":      config.MinFace,
				"paused":        config.Paused,
			},
		})
	}).Methods(http.MethodGet)

	router.HandleFunc("/image/{id:[0-9]+}", func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.Atoi(mux.Vars(r)["id"])
		imagePath, cleanup, err := face_detection.ExternalImage(db, id)
		if err != nil {
			faceServiceError(w, r, err)
			return
		}
		defer cleanup()
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, imagePath)
	}).Methods(http.MethodGet)

	router.HandleFunc("/result", func(w http.ResponseWriter, r *http.Request) {
		var result face_detection.ExternalResult
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20))
		if err := decoder.Decode(&result); err != nil {
			http.Error(w, "invalid json: "+err.Error(), http.StatusBadRequest)
			return
		}
		if err := face_detection.ApplyExternalResult(db, result); err != nil {
			faceServiceError(w, r, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	}).Methods(http.MethodPost)
}

func faceServiceAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := face_detection.FaceAPIKey()
		if key == "" {
			http.Error(w, "the face service is off: PHOTOVIEW_FACE_API_KEY is not set", http.StatusServiceUnavailable)
			return
		}
		given, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || subtle.ConstantTimeCompare([]byte(strings.TrimSpace(given)), []byte(key)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func faceServiceError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, face_detection.ErrNotExternal):
		http.Error(w, err.Error(), http.StatusConflict)
	case errors.Is(err, face_detection.ErrUnknownMedia):
		http.Error(w, err.Error(), http.StatusNotFound)
	case errors.Is(err, face_detection.ErrInvalidResult):
		http.Error(w, err.Error(), http.StatusBadRequest)
	default:
		log.Error(r.Context(), "face service request failed", "error", err)
		http.Error(w, internalServerError, http.StatusInternalServerError)
	}
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		http.Error(w, internalServerError, http.StatusInternalServerError)
	}
}
