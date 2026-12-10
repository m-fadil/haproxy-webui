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
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	sessionCookie = "haproxy_webui_session"
	sessionTTL    = 8 * time.Hour
	saltSize      = 16
	keySize       = 32
	maxPassword   = 1024
)

type passwordAuth struct {
	dir, setupToken string
	configured      [sha256.Size]byte
	envPassword     bool
	stored          []byte // Random salt followed by the derived key.
	sessionKey      [keySize]byte
	mu              sync.Mutex // Serializes first setup and password attempts.
	retryAt         time.Time
}

func newPasswordAuth(dir, password string) (*passwordAuth, error) {
	a := &passwordAuth{dir: dir}
	rand.Read(a.sessionKey[:])
	if password != "" {
		if len(password) > maxPassword {
			return nil, errors.New("WEBUI_AUTH_PASSWORD exceeds 1024 bytes")
		}
		a.envPassword = true
		a.configured = sha256.Sum256([]byte(password))
		return a, nil
	}

	stored, err := os.ReadFile(filepath.Join(dir, ".webui-password"))
	if err == nil {
		if len(stored) != saltSize+keySize {
			return nil, errors.New("invalid stored WebUI password hash")
		}
		a.stored = stored
		return a, nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}

	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	a.setupToken = rand.Text()
	if err := writePrivate(dir, ".webui-setup-token", []byte(a.setupToken+"\n")); err != nil {
		return nil, err
	}
	return a, nil
}

// writePrivate publishes a complete credential file with mode 0600.
func writePrivate(dir, name string, data []byte) error {
	file, err := os.CreateTemp(dir, ".webui-auth-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if _, err := file.Write(data); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), filepath.Join(dir, name))
}

func passwordKey(password string, salt []byte) []byte {
	key, err := pbkdf2.Key(sha256.New, password, salt, 600_000, keySize)
	if err != nil {
		panic(err) // Fixed, valid parameters.
	}
	return key
}

func (s *server) handleAuthStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	s.auth.mu.Lock()
	setup := s.auth.setupToken != ""
	s.auth.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]bool{
		"setupRequired": setup,
		"authenticated": s.auth.authenticated(r),
	})
}

func (s *server) handleAuth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "Content-Type must be application/json.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	var input struct {
		Password   string `json:"password"`
		SetupToken string `json:"setupToken"`
	}
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || len(input.Password) == 0 || len(input.Password) > maxPassword {
		writeError(w, http.StatusBadRequest, "Provide a password of 1–1024 bytes.")
		return
	}

	a := s.auth
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.setupToken != "" {
		if !hmac.Equal([]byte(input.SetupToken), []byte(a.setupToken)) {
			writeError(w, http.StatusForbidden, "A valid setup token is required.")
			return
		}
		if len([]rune(input.Password)) < 12 {
			writeError(w, http.StatusBadRequest, "Choose a password of at least 12 characters.")
			return
		}
		stored := make([]byte, saltSize, saltSize+keySize)
		rand.Read(stored)
		stored = append(stored, passwordKey(input.Password, stored)...)
		if err := writePrivate(a.dir, ".webui-password", stored); err != nil {
			s.logger.Error("save WebUI password", "error", err)
			writeError(w, http.StatusInternalServerError, "Could not save password.")
			return
		}
		a.stored = stored
		a.setupToken = ""
		if err := os.Remove(filepath.Join(a.dir, ".webui-setup-token")); err != nil && !errors.Is(err, os.ErrNotExist) {
			s.logger.Warn("remove spent WebUI setup token", "error", err)
		}
	} else {
		if input.SetupToken != "" {
			writeError(w, http.StatusConflict, "Setup is already complete. Sign in with your password.")
			return
		}
		if time.Now().Before(a.retryAt) {
			w.Header().Set("Retry-After", "1")
			writeError(w, http.StatusTooManyRequests, "Wait a second before trying again.")
			return
		}
		var valid bool
		if a.envPassword {
			key := sha256.Sum256([]byte(input.Password))
			valid = hmac.Equal(key[:], a.configured[:])
		} else {
			valid = hmac.Equal(passwordKey(input.Password, a.stored[:saltSize]), a.stored[saltSize:])
		}
		if !valid {
			a.retryAt = time.Now().Add(time.Second)
			writeError(w, http.StatusUnauthorized, "Incorrect password.")
			return
		}
	}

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
	cookie, err := r.Cookie(sessionCookie)
	if err != nil {
		return false
	}
	payload, signature, ok := strings.Cut(cookie.Value, ".")
	if !ok {
		return false
	}
	nonce, signature, ok := strings.Cut(signature, ".")
	if !ok || len(signature) != sha256.Size*2 {
		return false
	}
	expiry, err := strconv.ParseInt(payload, 10, 64)
	return err == nil && time.Now().Unix() < expiry &&
		hmac.Equal([]byte(a.sign(payload+"."+nonce)), []byte(signature))
}
