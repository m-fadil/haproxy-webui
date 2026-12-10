package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"path/filepath"

	"haproxy-webui/internal/haproxy"
)

// Manager is the HAProxy control surface used by the HTTP layer.
type Manager interface {
	Meta() haproxy.Meta
	Read() (haproxy.ReadResult, error)
	Validate(context.Context, string) (haproxy.Validation, error)
	Apply(context.Context, string) (haproxy.ApplyResult, error)
	Reload(context.Context) haproxy.Reload
}

// Options configures the HTTP server.
type Options struct {
	WebDir       string
	AllowedHosts []string
	AuthDir      string
	AuthPassword string
}

type server struct {
	manager      Manager
	webDir       string
	logger       *slog.Logger
	allowedHosts map[string]struct{}
	auth         *passwordAuth
}

// New builds the HTTP handler. API routes are explicit; any other GET path is
// treated as a static file with an index.html SPA fallback.
func New(manager Manager, opts Options, logger *slog.Logger) (http.Handler, error) {
	if logger == nil {
		logger = slog.Default()
	}

	auth, err := newPasswordAuth(opts.AuthDir, opts.AuthPassword)
	if err != nil {
		return nil, err
	}
	if auth.setupToken != "" {
		logger.Info("WebUI password setup required", "tokenFile", filepath.Join(opts.AuthDir, ".webui-setup-token"))
	}
	allowedHosts := make(map[string]struct{}, len(opts.AllowedHosts))
	for _, host := range opts.AllowedHosts {
		if normalized := normalizeHost(host); normalized != "" {
			allowedHosts[normalized] = struct{}{}
		}
	}

	s := &server{
		manager:      manager,
		webDir:       opts.WebDir,
		logger:       logger,
		allowedHosts: allowedHosts,
		auth:         auth,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/auth", s.handleAuthStatus)
	mux.HandleFunc("POST /api/auth", s.handleAuth)
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("GET /api/network", s.handleNetwork)
	mux.HandleFunc("POST /api/validate", s.handleValidate)
	mux.HandleFunc("POST /api/apply", s.handleApply)
	mux.HandleFunc("POST /api/reload", s.handleReload)
	mux.HandleFunc("/api/", s.handleAPINotFound)
	mux.HandleFunc("/", s.handleStatic)

	return s.recoverer(s.loggerMiddleware(s.securityHeaders(s.requestGuard(s.authenticate(mux))))), nil
}
