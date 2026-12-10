package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"haproxy-webui/internal/config"
	"haproxy-webui/internal/haproxy"
	"haproxy-webui/internal/httpapi"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("load config", "error", err)
		os.Exit(1)
	}

	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	manager := haproxy.New(haproxy.Options{
		ConfigPath:      cfg.HAProxyConfig,
		Binary:          cfg.HAProxyBinary,
		MasterSocket:    cfg.MasterSocket,
		BackupDir:       cfg.BackupDir,
		ValidateTimeout: cfg.ValidateTimeout,
		ReloadTimeout:   cfg.ReloadTimeout,
	})

	handler, err := httpapi.New(manager, httpapi.Options{
		WebDir:       cfg.WebDir,
		AllowedHosts: cfg.AllowedHosts,
		AuthDir:      filepath.Dir(cfg.HAProxyConfig),
		AuthPassword: cfg.AuthPassword,
	}, logger)
	if err != nil {
		logger.Error("initialize WebUI authentication", "error", err)
		os.Exit(1)
	}

	server := &http.Server{
		Addr:              cfg.Addr(),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	serveErr := make(chan error, 1)
	go func() {
		serveErr <- server.ListenAndServe()
	}()

	logger.Info("listening",
		"addr", cfg.Addr(),
		"webDir", cfg.WebDir,
		"config", cfg.HAProxyConfig,
		"masterSocket", cfg.MasterSocket,
	)

	select {
	case err := <-serveErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server", "error", err)
			os.Exit(1)
		}
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Error("shutdown", "error", err)
		os.Exit(1)
	}
}
