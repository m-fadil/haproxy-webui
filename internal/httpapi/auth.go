package httpapi

import (
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	passwordFile    = ".webui-password"
	passwordVersion = 1
	sessionCookie   = "haproxy_webui_session"
	sessionTTL      = 8 * time.Hour
	saltSize        = 16
	keySize         = 32
	maxPassword     = 1024
)

type passwordAuth struct {
	dir        string
	initErr    error // Immutable after startup; failed storage must never open setup.
	mu         sync.Mutex
	stored     []byte // Version, random salt, derived key; nil only before setup.
	sessionKey [keySize]byte
	retryAt    time.Time
}

func newPasswordAuth(dir, password string) *passwordAuth {
	a := &passwordAuth{dir: dir}
	rand.Read(a.sessionKey[:])
	a.initErr = a.load(password)
	return a
}

func (a *passwordAuth) load(password string) error {
	path := filepath.Join(a.dir, passwordFile)
	stored, err := os.ReadFile(path)
	switch {
	case err == nil:
		switch {
		case len(stored) == 1+saltSize+keySize && stored[0] == passwordVersion:
			a.stored = stored
			return nil
		case len(stored) == saltSize+keySize:
			// Before versioning, an environment password took precedence over this hash.
			if password == "" {
				return a.save(append([]byte{passwordVersion}, stored...))
			}
		default:
			return errors.New("invalid stored WebUI password hash")
		}
	case errors.Is(err, os.ErrNotExist):
		// A dangling link is a storage error, not an uninitialized installation.
		if _, statErr := os.Lstat(path); !errors.Is(statErr, os.ErrNotExist) {
			return err
		}
		if err := os.MkdirAll(a.dir, 0o700); err != nil {
			return err
		}
		if password == "" {
			return nil
		}
	default:
		return err
	}

	if len(password) > maxPassword {
		return errors.New("WEBUI_AUTH_PASSWORD exceeds 1024 bytes")
	}
	return a.save(newPasswordRecord(password))
}

// save is called during startup or under mu. Publish to disk before changing
// the in-memory hash or invalidating sessions.
func (a *passwordAuth) save(stored []byte) error {
	file, err := os.CreateTemp(a.dir, ".webui-auth-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if _, err := file.Write(stored); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	if err := os.Rename(file.Name(), filepath.Join(a.dir, passwordFile)); err != nil {
		return err
	}
	a.stored = stored
	return nil
}

func newPasswordRecord(password string) []byte {
	stored := make([]byte, 1+saltSize, 1+saltSize+keySize)
	stored[0] = passwordVersion
	rand.Read(stored[1:])
	return append(stored, passwordKey(password, stored[1:])...)
}

func passwordKey(password string, salt []byte) []byte {
	key, err := pbkdf2.Key(sha256.New, password, salt, 600_000, keySize)
	if err != nil {
		panic(err) // Fixed, valid parameters.
	}
	return key
}

type newPasswordInput struct {
	Password        string `json:"password"`
	ConfirmPassword string `json:"confirmPassword"`
}

func (input newPasswordInput) valid(w http.ResponseWriter) bool {
	if len(input.Password) > maxPassword || utf8.RuneCountInString(input.Password) < 12 {
		writeError(w, http.StatusBadRequest, "Choose a password of at least 12 characters and at most 1024 bytes.")
		return false
	}
	if input.Password != input.ConfirmPassword {
		writeError(w, http.StatusBadRequest, "Passwords do not match.")
		return false
	}
	return true
}

func (s *server) authAvailable(w http.ResponseWriter) bool {
	w.Header().Set("Cache-Control", "no-store")
	if s.auth.initErr != nil {
		writeError(w, http.StatusServiceUnavailable, "Password storage is unavailable. Check the server logs and restart after fixing it.")
		return false
	}
	return true
}

func decodeAuth(w http.ResponseWriter, r *http.Request, input any) bool {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "Content-Type must be application/json.")
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 24<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(input); err != nil || decoder.Decode(new(json.RawMessage)) != io.EOF {
		writeError(w, http.StatusBadRequest, "Invalid password request.")
		return false
	}
	return true
}

func (s *server) handleAuthStatus(w http.ResponseWriter, r *http.Request) {
	if !s.authAvailable(w) {
		return
	}
	a := s.auth
	a.mu.Lock()
	setup, authenticated := a.stored == nil, a.sessionValid(r)
	a.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]bool{"setupRequired": setup, "authenticated": authenticated})
}

func (s *server) handleSetup(w http.ResponseWriter, r *http.Request) {
	var input newPasswordInput
	if !s.authAvailable(w) || !decodeAuth(w, r, &input) || !input.valid(w) {
		return
	}
	a := s.auth
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.stored != nil {
		writeError(w, http.StatusConflict, "Setup is already complete. Sign in with your password.")
		return
	}
	s.savePassword(w, r, input.Password)
}

func (s *server) handleAuth(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Password string `json:"password"`
	}
	if !s.authAvailable(w) || !decodeAuth(w, r, &input) {
		return
	}
	a := s.auth
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.stored == nil {
		writeError(w, http.StatusConflict, "Set up a password before signing in.")
		return
	}
	if a.checkPassword(w, input.Password, http.StatusUnauthorized, "Incorrect password.") {
		a.issueSession(w, r)
	}
}

func (s *server) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	var input struct {
		CurrentPassword string `json:"currentPassword"`
		newPasswordInput
	}
	if !decodeAuth(w, r, &input) || !input.valid(w) {
		return
	}
	a := s.auth
	a.mu.Lock()
	defer a.mu.Unlock()
	// A concurrent password change may have invalidated the session since middleware ran.
	if !a.sessionValid(r) {
		writeError(w, http.StatusUnauthorized, "Sign in to continue.")
		return
	}
	if a.checkPassword(w, input.CurrentPassword, http.StatusForbidden, "Incorrect current password.") {
		s.savePassword(w, r, input.Password)
	}
}

// checkPassword and issueSession require mu. Login and password changes share
// the same throttle so they cannot be used to bypass each other's limit.
func (a *passwordAuth) checkPassword(w http.ResponseWriter, password string, failureStatus int, failure string) bool {
	if len(password) == 0 || len(password) > maxPassword {
		writeError(w, http.StatusBadRequest, "Provide a password of 1–1024 bytes.")
		return false
	}
	if time.Now().Before(a.retryAt) {
		w.Header().Set("Retry-After", "1")
		writeError(w, http.StatusTooManyRequests, "Wait a second before trying again.")
		return false
	}
	salt, key := a.stored[1:1+saltSize], a.stored[1+saltSize:]
	if !hmac.Equal(passwordKey(password, salt), key) {
		a.retryAt = time.Now().Add(time.Second)
		writeError(w, failureStatus, failure)
		return false
	}
	return true
}

func (s *server) savePassword(w http.ResponseWriter, r *http.Request, password string) {
	if err := s.auth.save(newPasswordRecord(password)); err != nil {
		s.logger.Error("save WebUI password", "error", err)
		writeError(w, http.StatusInternalServerError, "Could not save password.")
		return
	}
	rand.Read(s.auth.sessionKey[:])
	s.auth.issueSession(w, r)
}

func (a *passwordAuth) issueSession(w http.ResponseWriter, r *http.Request) {
	expiry := time.Now().Add(sessionTTL)
	payload := fmt.Sprintf("%d.%s", expiry.Unix(), rand.Text())
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: payload + "." + a.sign(payload), Path: "/",
		Expires: expiry, HttpOnly: true, SameSite: http.SameSiteStrictMode,
		Secure: r.TLS != nil || strings.HasPrefix(r.Header.Get("Origin"), "https://"),
	})
	w.WriteHeader(http.StatusNoContent)
}

func (a *passwordAuth) sign(payload string) string {
	mac := hmac.New(sha256.New, a.sessionKey[:])
	mac.Write([]byte(payload))
	return hex.EncodeToString(mac.Sum(nil))
}

func (a *passwordAuth) authenticated(r *http.Request) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.sessionValid(r)
}

func (a *passwordAuth) sessionValid(r *http.Request) bool {
	if a.initErr != nil || a.stored == nil {
		return false
	}
	cookie, err := r.Cookie(sessionCookie)
	if err != nil {
		return false
	}
	cut := strings.LastIndexByte(cookie.Value, '.')
	if cut < 0 || len(cookie.Value)-cut-1 != sha256.Size*2 {
		return false
	}
	payload, signature := cookie.Value[:cut], cookie.Value[cut+1:]
	expiryText, _, ok := strings.Cut(payload, ".")
	expiry, err := strconv.ParseInt(expiryText, 10, 64)
	return ok && err == nil && time.Now().Unix() < expiry &&
		hmac.Equal([]byte(a.sign(payload)), []byte(signature))
}
