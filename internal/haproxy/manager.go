package haproxy

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

var (
	// ErrInvalidConfig means haproxy -c rejected the candidate configuration.
	ErrInvalidConfig = errors.New("invalid config")
	// ErrReloadFailed means the master CLI rejected the reload.
	ErrReloadFailed = errors.New("HAProxy reload failed")
	// ErrStaleConfig means the file changed after the caller read it.
	ErrStaleConfig = errors.New("config changed on disk")
)

// Options contains the paths and timeouts used by Manager.
type Options struct {
	ConfigPath      string
	Binary          string
	MasterSocket    string
	BackupDir       string
	ValidateTimeout time.Duration
	ReloadTimeout   time.Duration
}

// Manager owns configuration writes and reloads. Apply is serialized so
// concurrent HTTP requests cannot interleave file writes and reloads.
type Manager struct {
	opts    Options
	applyMu sync.Mutex
}

// New creates a Manager from explicit options.
func New(opts Options) *Manager {
	return &Manager{opts: opts}
}

// Meta reports which configured paths exist.
func (m *Manager) Meta() Meta {
	meta := Meta{
		ConfigPath: m.opts.ConfigPath,
		Binary:     m.opts.Binary,
		Socket:     m.opts.MasterSocket,
		BackupDir:  m.opts.BackupDir,
	}
	meta.ConfigExists = fileExists(m.opts.ConfigPath)
	meta.SocketExists = fileExists(m.opts.MasterSocket)

	if strings.ContainsRune(m.opts.Binary, os.PathSeparator) {
		meta.BinaryExists = fileExists(m.opts.Binary)
	} else if _, err := exec.LookPath(m.opts.Binary); err == nil {
		meta.BinaryExists = true
	}

	return meta
}

// Read returns the active configuration. A missing file is not an error; the
// UI uses the empty content to let the user create it.
func (m *Manager) Read() (ReadResult, error) {
	data, err := os.ReadFile(m.opts.ConfigPath)
	if errors.Is(err, os.ErrNotExist) {
		return ReadResult{Content: ""}, nil
	}
	if err != nil {
		return ReadResult{}, err
	}

	info, err := os.Stat(m.opts.ConfigPath)
	if err != nil {
		return ReadResult{}, err
	}
	mtime := info.ModTime()
	return ReadResult{Content: string(data), MTime: &mtime, Revision: revision(data)}, nil
}

func revision(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
