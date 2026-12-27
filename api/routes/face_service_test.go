package routes

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"

	"github.com/photoview/photoview/api/scanner/face_detection"
)

func TestFaceServiceAuth(t *testing.T) {
	router := mux.NewRouter()
	RegisterFaceServiceRoutes(nil, router.PathPrefix("/faces").Subrouter())

	request := func(auth string) int {
		req := httptest.NewRequest(http.MethodGet, "/faces/queue?model=buffalo_l", nil)
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec.Code
	}

	t.Setenv(face_detection.EnvFaceAPIKey, "")
	if code := request("Bearer secret"); code != http.StatusServiceUnavailable {
		t.Errorf("expected 503 without a key set, got %d", code)
	}

	t.Setenv(face_detection.EnvFaceAPIKey, "secret")
	t.Setenv(face_detection.EnvFaceEngine, "")
	if code := request(""); code != http.StatusUnauthorized {
		t.Errorf("expected 401 without a token, got %d", code)
	}
	if code := request("Bearer wrong"); code != http.StatusUnauthorized {
		t.Errorf("expected 401 for a wrong token, got %d", code)
	}
	// the right key, but face detection is not external
	if code := request("Bearer secret"); code != http.StatusConflict {
		t.Errorf("expected 409 while not external, got %d", code)
	}
}
