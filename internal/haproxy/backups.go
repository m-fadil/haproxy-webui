package haproxy

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"time"
)

// Backup is one saved copy of a previously active config.
type Backup struct {
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
}

// Backups lists saved configs, newest first.
func (m *Manager) Backups() ([]Backup, error) {
	names, err := m.backupNames()
	if err != nil {
		return nil, err
	}
	slices.Reverse(names)

	backups := make([]Backup, 0, len(names))
	for _, name := range names {
		info, err := os.Stat(filepath.Join(m.opts.BackupDir, name))
		if errors.Is(err, os.ErrNotExist) {
			continue // pruned by a concurrent apply
		}
		if err != nil {
			return nil, err
		}
		backups = append(backups, Backup{Name: name, CreatedAt: info.ModTime()})
	}
	return backups, nil
}

// ReadBackup returns one backup's content. Names that are not plain .cfg file
// names are reported as os.ErrNotExist, so requests cannot leave BackupDir.
func (m *Manager) ReadBackup(name string) (string, error) {
	if filepath.Base(name) != name || filepath.Ext(name) != ".cfg" {
		return "", os.ErrNotExist
	}
	data, err := os.ReadFile(filepath.Join(m.opts.BackupDir, name))
	return string(data), err
}

// backupNames returns .cfg file names, oldest first. A missing directory is
// not an error.
func (m *Manager) backupNames() ([]string, error) {
	entries, err := os.ReadDir(m.opts.BackupDir) // sorted by name
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() && filepath.Ext(entry.Name()) == ".cfg" {
			names = append(names, entry.Name())
		}
	}
	return names, nil
}
