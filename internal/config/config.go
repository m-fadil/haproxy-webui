package config

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Config holds process configuration read from the environment.
type Config struct {
	Host            string
	Port            int
	WebDir          string
	HAProxyConfig   string
	HAProxyBinary   string
	MasterSocket    string
	BackupDir       string
	ValidateTimeout time.Duration
	ReloadTimeout   time.Duration
	AllowedHosts    []string
	AuthUser        string
	AuthPassword    string
}

// Addr returns the host:port address to listen on.
func (c Config) Addr() string {
	return net.JoinHostPort(c.Host, strconv.Itoa(c.Port))
}

// Load reads .env (when present) and environment variables, applies defaults,
// and validates the resulting configuration.
func Load() (Config, error) {
	if err := loadDotEnv(".env"); err != nil {
		return Config{}, fmt.Errorf("read .env: %w", err)
	}

	host := env("HOST", "127.0.0.1")
	port, err := envInt("PORT", 3001)
	if err != nil {
		return Config{}, err
	}
	if port < 1 || port > 65535 {
		return Config{}, fmt.Errorf("PORT must be between 1 and 65535")
	}

	webDir, err := resolvePath(env("WEB_DIR", "./dist"))
	if err != nil {
		return Config{}, fmt.Errorf("WEB_DIR: %w", err)
	}
	configPath, err := resolvePath(env("HAPROXY_CONFIG", "./data/haproxy.cfg"))
	if err != nil {
		return Config{}, fmt.Errorf("HAPROXY_CONFIG: %w", err)
	}
	backupDir, err := resolvePath(env("HAPROXY_BACKUP_DIR", "./data/backups"))
	if err != nil {
		return Config{}, fmt.Errorf("HAPROXY_BACKUP_DIR: %w", err)
	}
	validateTimeout, err := envMillis("HAPROXY_VALIDATE_TIMEOUT_MS", 10*time.Second)
	if err != nil {
		return Config{}, err
	}
	reloadTimeout, err := envMillis("HAPROXY_RELOAD_TIMEOUT_MS", 15*time.Second)
	if err != nil {
		return Config{}, err
	}

	authUser := strings.TrimSpace(os.Getenv("WEBUI_AUTH_USER"))
	authPassword := os.Getenv("WEBUI_AUTH_PASSWORD")
	if (authUser == "") != (authPassword == "") {
		return Config{}, errors.New("WEBUI_AUTH_USER and WEBUI_AUTH_PASSWORD must be set together")
	}

	return Config{
		Host:            host,
		Port:            port,
		WebDir:          webDir,
		HAProxyConfig:   configPath,
		HAProxyBinary:   env("HAPROXY_BIN", "haproxy"),
		MasterSocket:    env("HAPROXY_MASTER_SOCKET", "/var/run/haproxy/master.sock"),
		BackupDir:       backupDir,
		ValidateTimeout: validateTimeout,
		ReloadTimeout:   reloadTimeout,
		AllowedHosts:    envList("ALLOWED_HOSTS"),
		AuthUser:        authUser,
		AuthPassword:    authPassword,
	}, nil
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func envList(key string) []string {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return nil
	}

	var values []string
	for _, part := range strings.Split(raw, ",") {
		if value := strings.TrimSpace(part); value != "" {
			values = append(values, value)
		}
	}
	return values
}

func envInt(key string, fallback int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil {
		return 0, fmt.Errorf("%s must be an integer", key)
	}
	return value, nil
}

func envMillis(key string, fallback time.Duration) (time.Duration, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		return 0, fmt.Errorf("%s must be a positive integer in milliseconds", key)
	}
	return time.Duration(value) * time.Millisecond, nil
}

func resolvePath(value string) (string, error) {
	if value == "" {
		return "", errors.New("path is empty")
	}
	if filepath.IsAbs(value) {
		return filepath.Clean(value), nil
	}
	workingDir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	return filepath.Join(workingDir, value), nil
}
