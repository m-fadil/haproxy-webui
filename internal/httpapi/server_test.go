package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"haproxy-webui/internal/haproxy"
)

type stubManager struct {
	meta        haproxy.Meta
	read        haproxy.ReadResult
	readErr     error
	validation  haproxy.Validation
	validateErr error
	apply       haproxy.ApplyResult
	applyErr    error
	reload      haproxy.Reload
}

func (s stubManager) Meta() haproxy.Meta {
	return s.meta
}

func (s stubManager) Read() (haproxy.ReadResult, error) {
	return s.read, s.readErr
}

func (s stubManager) Validate(context.Context, string) (haproxy.Validation, error) {
	return s.validation, s.validateErr
}

func (s stubManager) Apply(context.Context, string) (haproxy.ApplyResult, error) {
	return s.apply, s.applyErr
}

func (s stubManager) Reload(context.Context) haproxy.Reload {
	return s.reload
}

func newTestHandler(t *testing.T, manager Manager) http.Handler {
	t.Helper()

	webDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(webDir, "index.html"), []byte("<html>ok</html>"), 0o644); err != nil {
		t.Fatalf("write index: %v", err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return New(manager, webDir, logger)
}

func TestHealth(t *testing.T) {
	handler := newTestHandler(t, stubManager{meta: haproxy.Meta{ConfigPath: "/tmp/haproxy.cfg"}})
	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	var meta haproxy.Meta
	if err := json.Unmarshal(recorder.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if meta.ConfigPath != "/tmp/haproxy.cfg" {
		t.Fatalf("configPath = %q", meta.ConfigPath)
	}
}

func TestApplyValidationFailure(t *testing.T) {
	handler := newTestHandler(t, stubManager{
		apply: haproxy.ApplyResult{
			Validation: haproxy.Validation{OK: false, Output: "bad config"},
		},
		applyErr: haproxy.ErrInvalidConfig,
	})
	request := httptest.NewRequest(http.MethodPost, "/api/apply", strings.NewReader(`{"content":"bad"}`))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", recorder.Code, recorder.Body.String())
	}
	var payload applyErrorResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if payload.Validation == nil || payload.Validation.OK {
		t.Fatalf("unexpected validation: %+v", payload.Validation)
	}
	if payload.Reload != nil {
		t.Fatalf("unexpected reload: %+v", payload.Reload)
	}
}

func TestApplyReloadFailure(t *testing.T) {
	handler := newTestHandler(t, stubManager{
		apply: haproxy.ApplyResult{
			Validation: haproxy.Validation{OK: true},
			Reload:     haproxy.Reload{OK: false, Output: "reload failed"},
			RolledBack: true,
		},
		applyErr: haproxy.ErrReloadFailed,
	})
	request := httptest.NewRequest(http.MethodPost, "/api/apply", strings.NewReader(`{"content":"new"}`))
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502; body=%s", recorder.Code, recorder.Body.String())
	}
	var payload applyErrorResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if payload.Reload == nil || payload.Reload.OK {
		t.Fatalf("unexpected reload: %+v", payload.Reload)
	}
	if !payload.RolledBack {
		t.Fatal("expected rolledBack")
	}
}

func TestApplySuccess(t *testing.T) {
	handler := newTestHandler(t, stubManager{
		apply: haproxy.ApplyResult{
			OK:         true,
			Validation: haproxy.Validation{OK: true},
			Reload:     haproxy.Reload{OK: true, Output: "Success=1"},
		},
	})
	request := httptest.NewRequest(http.MethodPost, "/api/apply", strings.NewReader(`{"content":"new"}`))
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestInvalidJSON(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{`))
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", recorder.Code)
	}
}

func TestAPINotFound(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodGet, "/api/unknown", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", recorder.Code)
	}
	if contentType := recorder.Header().Get("Content-Type"); !strings.Contains(contentType, "application/json") {
		t.Fatalf("content-type = %q", contentType)
	}
}

func TestStaticFallback(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodGet, "/some/route", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	if !strings.Contains(recorder.Body.String(), "<html>ok</html>") {
		t.Fatalf("body = %q", recorder.Body.String())
	}
}

func TestReadError(t *testing.T) {
	handler := newTestHandler(t, stubManager{readErr: errors.New("boom")})
	request := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", recorder.Code)
	}
}
