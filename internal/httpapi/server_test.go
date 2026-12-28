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
	"time"

	"haproxy-webui/internal/haproxy"
	"haproxy-webui/internal/hostinfo"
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

func (s stubManager) Apply(context.Context, string, *string) (haproxy.ApplyResult, error) {
	return s.apply, s.applyErr
}

func (s stubManager) Backups() ([]haproxy.Backup, error) {
	return nil, nil
}

func (s stubManager) ReadBackup(string) (string, error) {
	return "", os.ErrNotExist
}

func (s stubManager) DeleteBackup(string) error {
	return os.ErrNotExist
}

func (s stubManager) Reload(context.Context) haproxy.Reload {
	return s.reload
}

func newTestHandler(t *testing.T, manager Manager) http.Handler {
	t.Helper()

	handler := newTestHandlerWithOptions(t, manager, Options{AuthPassword: "test-password"})
	login := authRequest(handler, "/api/auth", `{"password":"test-password"}`, nil)
	if login.Code != http.StatusNoContent {
		t.Fatalf("login status = %d: %s", login.Code, login.Body)
	}
	session := login.Result().Cookies()[0]
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.AddCookie(session)
		handler.ServeHTTP(w, r)
	})
}

func newTestHandlerWithOptions(t *testing.T, manager Manager, opts Options) http.Handler {
	t.Helper()

	webDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(webDir, "index.html"), []byte("<html>ok</html>"), 0o644); err != nil {
		t.Fatalf("write index: %v", err)
	}
	opts.WebDir = webDir
	if len(opts.AllowedHosts) == 0 {
		// httptest.NewRequest uses example.com as the default Host header.
		opts.AllowedHosts = []string{"example.com"}
	}
	if opts.AuthDir == "" {
		opts.AuthDir = t.TempDir()
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return New(manager, opts, logger)
}

func TestHealth(t *testing.T) {
	handler := newTestHandlerWithOptions(t, stubManager{meta: haproxy.Meta{ConfigPath: "/tmp/haproxy.cfg"}}, Options{AuthPassword: "secret"})
	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	if strings.TrimSpace(recorder.Body.String()) != `{"status":"ok"}` {
		t.Fatalf("unexpected public health response: %s", recorder.Body)
	}
}

func TestNetwork(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	// Cancel the request so Detect skips live reverse-DNS lookups.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	request := httptest.NewRequest(http.MethodGet, "/api/network", nil).WithContext(ctx)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}
	var info hostinfo.Info
	if err := json.Unmarshal(recorder.Body.Bytes(), &info); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if info.Hostname == "" {
		t.Fatal("expected a hostname")
	}
	if info.Addresses == nil {
		t.Fatal("expected an addresses array")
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
	request.Header.Set("Content-Type", "application/json")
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

func TestApplyStaleRevision(t *testing.T) {
	configPath := filepath.Join(t.TempDir(), "haproxy.cfg")
	if err := os.WriteFile(configPath, []byte("current\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	// "true" accepts any config, so only the revision check can reject this.
	handler := newTestHandler(t, haproxy.New(haproxy.Options{
		ConfigPath: configPath, Binary: "true", ValidateTimeout: time.Second,
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/apply", strings.NewReader(`{"content":"new","baseRevision":"outdated"}`))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body=%s", recorder.Code, recorder.Body)
	}
}

func TestBackupTraversalNotFound(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "haproxy.cfg"), []byte("secret"), 0o644); err != nil {
		t.Fatal(err)
	}
	handler := newTestHandler(t, haproxy.New(haproxy.Options{BackupDir: filepath.Join(dir, "backups")}))

	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(method, "/api/backups/..%2Fhaproxy.cfg", nil))
		if recorder.Code != http.StatusNotFound {
			t.Fatalf("%s status = %d, want 404; body=%s", method, recorder.Code, recorder.Body)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "haproxy.cfg")); err != nil {
		t.Fatalf("config outside the backup directory: %v", err)
	}
}

func TestDeleteBackup(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a.cfg")
	if err := os.WriteFile(path, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	manager := haproxy.New(haproxy.Options{BackupDir: dir})

	anonymous := httptest.NewRecorder()
	newTestHandlerWithOptions(t, manager, Options{AuthPassword: "secret"}).
		ServeHTTP(anonymous, httptest.NewRequest(http.MethodDelete, "/api/backups/a.cfg", nil))
	if _, err := os.Stat(path); err != nil || anonymous.Code != http.StatusUnauthorized {
		t.Fatalf("without a session: status %d, file %v", anonymous.Code, err)
	}

	recorder := httptest.NewRecorder()
	newTestHandler(t, manager).
		ServeHTTP(recorder, httptest.NewRequest(http.MethodDelete, "/api/backups/a.cfg", nil))
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) || recorder.Code != http.StatusNoContent {
		t.Fatalf("status %d, file %v", recorder.Code, err)
	}
}

func TestConnectionTest(t *testing.T) {
	target := httptest.NewServer(http.NotFoundHandler())
	defer target.Close()
	post := func(handler http.Handler, address string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, "/api/test-connection", strings.NewReader(`{"address":"`+address+`"}`))
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder
	}

	handler := newTestHandler(t, stubManager{})
	open := post(handler, target.Listener.Addr().String())
	if open.Code != http.StatusOK || !strings.Contains(open.Body.String(), `"ok":true`) {
		t.Fatalf("open port: %d %s", open.Code, open.Body)
	}
	for _, address := range []string{"", "host", ":80", "host:0", "host:http", "host:70000"} {
		if got := post(handler, address); got.Code != http.StatusBadRequest {
			t.Errorf("address %q: status = %d, want 400", address, got.Code)
		}
	}
	anonymous := newTestHandlerWithOptions(t, stubManager{}, Options{AuthPassword: "secret"})
	if got := post(anonymous, "127.0.0.1:1"); got.Code != http.StatusUnauthorized {
		t.Fatalf("without a session: status = %d, want 401", got.Code)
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
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestInvalidJSON(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{`))
	request.Header.Set("Content-Type", "application/json")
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

func TestUnsupportedContentType(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{"content":"global"}`))
	request.Header.Set("Content-Type", "text/plain")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("status = %d, want 415; body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestRequestBodyTooLarge(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	body := `{"content":"` + strings.Repeat("a", maxBodyBytes) + `"}`
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want 413; body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestReloadFailure(t *testing.T) {
	handler := newTestHandler(t, stubManager{
		reload: haproxy.Reload{OK: false, Output: "cannot connect to master socket"},
	})
	request := httptest.NewRequest(http.MethodPost, "/api/reload", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502; body=%s", recorder.Code, recorder.Body.String())
	}
	var payload reloadErrorResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if payload.Error == "" {
		t.Fatal("expected error message")
	}
	if payload.Reload.OK || !strings.Contains(payload.Reload.Output, "cannot connect") {
		t.Fatalf("unexpected reload payload: %+v", payload.Reload)
	}
}

func TestApplyRollbackError(t *testing.T) {
	handler := newTestHandler(t, stubManager{
		apply: haproxy.ApplyResult{
			Validation:    haproxy.Validation{OK: true},
			Reload:        haproxy.Reload{OK: false, Output: "reload failed"},
			RollbackError: "failed to restore the previous config: disk full",
		},
		applyErr: haproxy.ErrReloadFailed,
	})
	request := httptest.NewRequest(http.MethodPost, "/api/apply", strings.NewReader(`{"content":"new"}`))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502; body=%s", recorder.Code, recorder.Body.String())
	}
	var payload applyErrorResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if payload.RolledBack {
		t.Fatal("did not expect a successful rollback")
	}
	if !strings.Contains(payload.RollbackError, "disk full") || !strings.Contains(payload.Error, "restoring") {
		t.Fatalf("unexpected rollback error payload: %+v", payload)
	}
}

func TestHostNotAllowed(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	request.Host = "evil.example"
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", recorder.Code)
	}
}

func TestCrossSiteRequestRejected(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{"content":"global"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Sec-Fetch-Site", "cross-site")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", recorder.Code)
	}
}

func TestCrossOriginRequestRejected(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{"content":"global"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Origin", "http://evil.example")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", recorder.Code)
	}
}

func TestLoopbackOriginAllowed(t *testing.T) {
	handler := newTestHandler(t, stubManager{})
	request := httptest.NewRequest(http.MethodPost, "/api/validate", strings.NewReader(`{"content":"global"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Origin", "http://localhost:5173")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestWithinDir(t *testing.T) {
	webDir := filepath.Join(string(os.PathSeparator), "srv", "web")
	cases := []struct {
		name string
		file string
		want bool
	}{
		{name: "index", file: filepath.Join(webDir, "index.html"), want: true},
		{name: "asset", file: filepath.Join(webDir, "assets", "app.js"), want: true},
		{name: "parent escape", file: filepath.Join(webDir, "..", "secret"), want: false},
		{name: "sibling prefix", file: filepath.Join(string(os.PathSeparator), "srv", "webapp", "x"), want: false},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			if got := withinDir(webDir, testCase.file); got != testCase.want {
				t.Fatalf("withinDir(%q, %q) = %v, want %v", webDir, testCase.file, got, testCase.want)
			}
		})
	}
}

func TestStaticMissingIndex(t *testing.T) {
	webDir := t.TempDir()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	handler := New(stubManager{}, Options{
		WebDir:       webDir,
		AllowedHosts: []string{"example.com"},
		AuthDir:      t.TempDir(),
	}, logger)
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503; body=%s", recorder.Code, recorder.Body.String())
	}
}
