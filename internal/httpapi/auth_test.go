package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func authRequest(handler http.Handler, path, body string, session *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if session != nil {
		r.AddCookie(session)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func assertStatus(t *testing.T, w *httptest.ResponseRecorder, want int) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("status = %d, want %d: %s", w.Code, want, w.Body)
	}
}

func sessionFrom(t *testing.T, w *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	assertStatus(t, w, http.StatusNoContent)
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteStrictMode {
		t.Fatal("expected one protected session cookie")
	}
	return cookies[0]
}

func assertConfigStatus(t *testing.T, handler http.Handler, session *http.Cookie, want int) {
	t.Helper()
	assertStatus(t, authGet(handler, "/api/config", session), want)
}

func authGet(handler http.Handler, path string, session *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodGet, path, nil)
	if session != nil {
		r.AddCookie(session)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func loginRequest(handler http.Handler, password string) *httptest.ResponseRecorder {
	return authRequest(handler, "/api/auth", fmt.Sprintf(`{"password":%q}`, password), nil)
}

func setupRequest(handler http.Handler, password, confirm string) *httptest.ResponseRecorder {
	return authRequest(handler, "/api/auth/setup", fmt.Sprintf(`{"password":%q,"confirmPassword":%q}`, password, confirm), nil)
}

func changeRequest(handler http.Handler, session *http.Cookie, current, password, confirm string) *httptest.ResponseRecorder {
	return authRequest(handler, "/api/auth/password", fmt.Sprintf(`{"currentPassword":%q,"password":%q,"confirmPassword":%q}`, current, password, confirm), session)
}

func TestPasswordLogin(t *testing.T) {
	handler := newTestHandlerWithOptions(t, stubManager{}, Options{AuthPassword: "secret"})
	assertConfigStatus(t, handler, nil, http.StatusUnauthorized)

	session := sessionFrom(t, loginRequest(handler, "secret"))
	assertConfigStatus(t, handler, session, http.StatusOK)
	tampered := *session
	tampered.Value += "0"
	assertConfigStatus(t, handler, &tampered, http.StatusUnauthorized)

	assertStatus(t, loginRequest(handler, "wrong"), http.StatusUnauthorized)
	assertStatus(t, loginRequest(handler, "wrong"), http.StatusTooManyRequests)
}

func TestFirstSetupAllowsOnlyOneWinner(t *testing.T) {
	opts := Options{AuthDir: t.TempDir()}
	handler := newTestHandlerWithOptions(t, stubManager{}, opts)
	assertConfigStatus(t, handler, nil, http.StatusUnauthorized)
	assertStatus(t, loginRequest(handler, "uninitialized"), http.StatusConflict)
	assertStatus(t, setupRequest(handler, "short", "short"), http.StatusBadRequest)
	assertStatus(t, setupRequest(handler, "long-setup-password", "mismatched-password"), http.StatusBadRequest)

	type attempt struct {
		password string
		result   *httptest.ResponseRecorder
	}
	start := make(chan struct{})
	results := make(chan attempt, 2)
	for _, password := range []string{"first-setup-password", "second-setup-password"} {
		go func() {
			<-start
			results <- attempt{password, setupRequest(handler, password, password)}
		}()
	}
	close(start)
	winner, loser := <-results, <-results
	if winner.result.Code == http.StatusConflict {
		winner, loser = loser, winner
	}
	session := sessionFrom(t, winner.result)
	assertStatus(t, loser.result, http.StatusConflict)
	assertConfigStatus(t, handler, session, http.StatusOK)

	restarted := newTestHandlerWithOptions(t, stubManager{}, opts)
	assertStatus(t, setupRequest(restarted, loser.password, loser.password), http.StatusConflict)
	assertConfigStatus(t, restarted, session, http.StatusUnauthorized)
	assertConfigStatus(t, restarted, sessionFrom(t, loginRequest(restarted, winner.password)), http.StatusOK)
	assertStatus(t, loginRequest(restarted, loser.password), http.StatusUnauthorized)
}

func TestUpgradeMigratesActivePassword(t *testing.T) {
	for _, tc := range []struct{ name, env, expected string }{
		{"stored hash", "", "legacy-password"},
		{"environment overrides legacy hash once", "env-password", "env-password"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.WriteFile(filepath.Join(dir, passwordFile), newPasswordRecord("legacy-password")[1:], 0o600); err != nil {
				t.Fatal(err)
			}
			handler := newTestHandlerWithOptions(t, stubManager{}, Options{AuthDir: dir, AuthPassword: tc.env})
			assertConfigStatus(t, handler, sessionFrom(t, loginRequest(handler, tc.expected)), http.StatusOK)
			restarted := newTestHandlerWithOptions(t, stubManager{}, Options{AuthDir: dir, AuthPassword: "different-environment"})
			assertConfigStatus(t, restarted, sessionFrom(t, loginRequest(restarted, tc.expected)), http.StatusOK)
			assertStatus(t, loginRequest(restarted, "different-environment"), http.StatusUnauthorized)
		})
	}
}

func TestPasswordChangeRevokesSessionsAndSurvivesRestart(t *testing.T) {
	const old, next = "initial-password", "replacement-password"
	opts := Options{AuthDir: t.TempDir(), AuthPassword: old}
	handler := newTestHandlerWithOptions(t, stubManager{}, opts)
	assertStatus(t, changeRequest(handler, nil, old, next, next), http.StatusUnauthorized)
	first := sessionFrom(t, loginRequest(handler, old))
	second := sessionFrom(t, loginRequest(handler, old))
	assertStatus(t, changeRequest(handler, first, old, next, "different-password"), http.StatusBadRequest)
	assertConfigStatus(t, handler, second, http.StatusOK)
	fresh := sessionFrom(t, changeRequest(handler, first, old, next, next))
	assertConfigStatus(t, handler, first, http.StatusUnauthorized)
	assertConfigStatus(t, handler, second, http.StatusUnauthorized)
	assertConfigStatus(t, handler, fresh, http.StatusOK)
	assertStatus(t, changeRequest(handler, fresh, old, "another-password", "another-password"), http.StatusForbidden)
	assertStatus(t, changeRequest(handler, fresh, next, "another-password", "another-password"), http.StatusTooManyRequests)

	restarted := newTestHandlerWithOptions(t, stubManager{}, opts)
	assertConfigStatus(t, restarted, sessionFrom(t, loginRequest(restarted, next)), http.StatusOK)
	assertStatus(t, loginRequest(restarted, old), http.StatusUnauthorized)
}

func TestPasswordChangeWriteFailureKeepsPasswordAndSession(t *testing.T) {
	const old, next = "initial-password", "replacement-password"
	root := t.TempDir()
	dir := filepath.Join(root, "config")
	handler := newTestHandlerWithOptions(t, stubManager{}, Options{AuthDir: dir, AuthPassword: old})
	previous := sessionFrom(t, loginRequest(handler, old))

	// Force a write failure even when the CI runner is root. Keep the old
	// hash untouched in the moved directory so we can verify it after restart.
	moved := filepath.Join(root, "original")
	if err := os.Rename(dir, moved); err != nil {
		t.Fatal(err)
	}
	failed := changeRequest(handler, previous, old, next, next)
	assertStatus(t, failed, http.StatusInternalServerError)
	if len(failed.Result().Cookies()) != 0 {
		t.Fatal("failed rotation issued a new session")
	}
	assertConfigStatus(t, handler, previous, http.StatusOK)
	if err := os.Rename(moved, dir); err != nil {
		t.Fatal(err)
	}
	restarted := newTestHandlerWithOptions(t, stubManager{}, Options{AuthDir: dir})
	assertConfigStatus(t, restarted, sessionFrom(t, loginRequest(restarted, old)), http.StatusOK)
	assertStatus(t, loginRequest(restarted, next), http.StatusUnauthorized)
}

func TestCorruptPasswordDoesNotOpenSetup(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, passwordFile), []byte("corrupt"), 0o600); err != nil {
		t.Fatal(err)
	}
	handler := newTestHandlerWithOptions(t, stubManager{}, Options{AuthDir: dir, AuthPassword: "env-password"})
	assertStatus(t, authGet(handler, "/api/health", nil), http.StatusOK)
	assertStatus(t, authGet(handler, "/api/auth", nil), http.StatusServiceUnavailable)
	assertStatus(t, setupRequest(handler, "new-setup-password", "new-setup-password"), http.StatusServiceUnavailable)
	assertStatus(t, loginRequest(handler, "env-password"), http.StatusServiceUnavailable)
	assertConfigStatus(t, handler, nil, http.StatusUnauthorized)
}
