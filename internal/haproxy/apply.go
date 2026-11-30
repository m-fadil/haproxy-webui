package haproxy

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// Apply validates, backs up, writes atomically, and reloads HAProxy. It
// serializes all applies so concurrent requests cannot interleave writes.
func (m *Manager) Apply(ctx context.Context, content string) (ApplyResult, error) {
	m.applyMu.Lock()
	defer m.applyMu.Unlock()

	validation, err := m.Validate(ctx, content)
	if err != nil {
		return ApplyResult{Validation: validation}, err
	}

	result := ApplyResult{
		Validation: validation,
		ConfigPath: m.opts.ConfigPath,
	}
	if !validation.OK {
		return result, ErrInvalidConfig
	}

	previous, backupPath, err := m.backup()
	if err != nil {
		return result, err
	}
	result.Backup = backupPath

	if err := m.writeAtomic(content); err != nil {
		return result, err
	}

	result.Reload = m.Reload(ctx)
	if result.Reload.OK {
		result.OK = true
		return result, nil
	}

	if previous != nil {
		if err := m.writeAtomic(*previous); err != nil {
			return result, fmt.Errorf("%w: rollback failed: %v", ErrReloadFailed, err)
		}
		rollbackReload := m.Reload(ctx)
		result.RolledBack = true
		result.RollbackReload = &rollbackReload
		return result, ErrReloadFailed
	}

	return result, ErrReloadFailed
}

// backup copies the current config to the backup directory. A missing config
// returns nil values; it is not an error.
func (m *Manager) backup() (*string, *string, error) {
	data, err := os.ReadFile(m.opts.ConfigPath)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	if err := os.MkdirAll(m.opts.BackupDir, 0o755); err != nil {
		return nil, nil, err
	}

	stamp := time.Now().UTC().Format("20060102T150405.000Z")
	file, err := os.CreateTemp(m.opts.BackupDir, stamp+"-*.cfg")
	if err != nil {
		return nil, nil, err
	}
	backupPath := file.Name()

	if _, err := file.Write(data); err != nil {
		_ = file.Close()
		_ = os.Remove(backupPath)
		return nil, nil, err
	}
	if err := file.Close(); err != nil {
		_ = os.Remove(backupPath)
		return nil, nil, err
	}

	previous := string(data)
	return &previous, &backupPath, nil
}

// writeAtomic writes content to a temporary file in the config directory,
// preserves the existing mode, and renames it over the active config.
func (m *Manager) writeAtomic(content string) error {
	dir := filepath.Dir(m.opts.ConfigPath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}

	mode := os.FileMode(0o644)
	info, err := os.Stat(m.opts.ConfigPath)
	switch {
	case err == nil:
		mode = info.Mode().Perm()
	case !errors.Is(err, os.ErrNotExist):
		return err
	}

	file, err := os.CreateTemp(dir, "."+filepath.Base(m.opts.ConfigPath)+".*.tmp")
	if err != nil {
		return err
	}
	tempPath := file.Name()
	defer os.Remove(tempPath)

	if err := file.Chmod(mode); err != nil {
		_ = file.Close()
		return err
	}
	if _, err := file.WriteString(content); err != nil {
		_ = file.Close()
		return err
	}
	if err := file.Sync(); err != nil {
		_ = file.Close()
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}

	return os.Rename(tempPath, m.opts.ConfigPath)
}
