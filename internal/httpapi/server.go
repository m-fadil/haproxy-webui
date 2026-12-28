package httpapi

import (
	"context"
	"log/slog"
	"net/http"

	"haproxy-webui/internal/haproxy"
)

// Manager is the HAProxy control surface used by the HTTP layer.
type Manager interface {
	Meta() haproxy.Meta
	Read() (haproxy.ReadResult, error)
	Validate(context.Context, string) (haproxy.Validation, error)
	Apply(ctx context.Context, content string, baseRevision *string) (haproxy.ApplyResult, error)
	Reload(context.Context) haproxy.Reload
	Backups() ([]haproxy.Backup, error)
	ReadBackup(name string) (string, error)
	DeleteBackup(name string) error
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
func New(manager Manager, opts Options, logger *slog.Logger) http.Handler {
	if logger == nil {
		logger = slog.Default()
	}

	auth := newPasswordAuth(opts.AuthDir, opts.AuthPassword)
	if auth.initErr != nil {
		logger.Error("initialize WebUI authentication", "error", auth.initErr)
	} else if auth.stored == nil {
		logger.Info("WebUI password setup required")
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
	mux.HandleFunc("POST /api/auth/setup", s.handleSetup)
	mux.HandleFunc("POST /api/auth/password", s.handleChangePassword)
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("GET /api/backups", s.handleBackups)
	mux.HandleFunc("GET /api/backups/{name}", s.handleBackup)
	mux.HandleFunc("DELETE /api/backups/{name}", s.handleDeleteBackup)
	mux.HandleFunc("GET /api/network", s.handleNetwork)
	mux.HandleFunc("POST /api/test-connection", s.handleTestConnection)
	mux.HandleFunc("POST /api/validate", s.handleValidate)
	mux.HandleFunc("POST /api/apply", s.handleApply)
	mux.HandleFunc("POST /api/reload", s.handleReload)
	mux.HandleFunc("/api/", s.handleAPINotFound)
	mux.HandleFunc("/", s.handleStatic)

	return s.recoverer(s.loggerMiddleware(s.securityHeaders(s.requestGuard(s.authenticate(mux)))))
}
