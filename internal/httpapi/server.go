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
	Apply(context.Context, string) (haproxy.ApplyResult, error)
	Reload(context.Context) haproxy.Reload
}

type server struct {
	manager Manager
	webDir  string
	logger  *slog.Logger
}

// New builds the HTTP handler. API routes are explicit; any other GET path is
// treated as a static file with an index.html SPA fallback.
func New(manager Manager, webDir string, logger *slog.Logger) http.Handler {
	if logger == nil {
		logger = slog.Default()
	}

	s := &server{
		manager: manager,
		webDir:  webDir,
		logger:  logger,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("POST /api/validate", s.handleValidate)
	mux.HandleFunc("POST /api/apply", s.handleApply)
	mux.HandleFunc("POST /api/reload", s.handleReload)
	mux.HandleFunc("/api/", s.handleAPINotFound)
	mux.HandleFunc("/", s.handleStatic)

	return s.recoverer(s.loggerMiddleware(s.securityHeaders(mux)))
}
