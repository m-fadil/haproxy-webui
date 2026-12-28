package haproxy

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type fakeMaster struct {
	listener net.Listener
	result   atomic.Value
	wg       sync.WaitGroup
}

func newFakeMaster(t *testing.T) *fakeMaster {
	t.Helper()

	socketPath := filepath.Join(t.TempDir(), "master.sock")
	listener, err := net.Listen("unix", socketPath)
	if err != nil {
		t.Fatalf("listen unix socket: %v", err)
	}

	master := &fakeMaster{listener: listener}
	master.result.Store("1")
	go master.serve()

	t.Cleanup(func() {
		_ = listener.Close()
		master.wg.Wait()
	})

	return master
}

func (m *fakeMaster) socketPath() string {
	return m.listener.Addr().String()
}

func (m *fakeMaster) setResult(value string) {
	m.result.Store(value)
}

func (m *fakeMaster) serve() {
	for {
		conn, err := m.listener.Accept()
		if err != nil {
			return
		}
		m.wg.Add(1)
		go func() {
			defer m.wg.Done()
			defer conn.Close()

			buf := make([]byte, 4096)
			n, _ := conn.Read(buf)
			if !strings.Contains(string(buf[:n]), "reload") {
				return
			}
			status := m.result.Load().(string)
			_, _ = fmt.Fprintf(conn, "Success=%s\n", status)
			if status == "0" {
				_, _ = fmt.Fprintln(conn, "[ALERT] simulated reload failure")
			}
		}()
	}
}

func writeFakeHAProxy(t *testing.T) string {
	t.Helper()

	path := filepath.Join(t.TempDir(), "haproxy")
	script := `#!/bin/sh
file=""
while [ "$#" -gt 0 ]; do
  if [ "$1" = "-f" ]; then
    shift
    file="$1"
  fi
  shift
done
if [ -z "$file" ]; then
  echo "missing -f" >&2
  exit 2
fi
if grep -q INVALID "$file"; then
  echo "config: simulated parse error" >&2
  exit 1
fi
echo "Configuration file is valid"
`
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake haproxy: %v", err)
	}
	return path
}

func newTestManager(t *testing.T, initial string) (*Manager, string, *fakeMaster) {
	t.Helper()

	dir := t.TempDir()
	configPath := filepath.Join(dir, "haproxy.cfg")
	if err := os.WriteFile(configPath, []byte(initial), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}

	master := newFakeMaster(t)
	manager := New(Options{
		ConfigPath:      configPath,
		Binary:          writeFakeHAProxy(t),
		MasterSocket:    master.socketPath(),
		BackupDir:       filepath.Join(dir, "backups"),
		ValidateTimeout: 2 * time.Second,
		ReloadTimeout:   2 * time.Second,
	})

	return manager, configPath, master
}

func readFile(t *testing.T, path string) string {
	t.Helper()

	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	return string(data)
}

func TestValidate(t *testing.T) {
	manager, _, _ := newTestManager(t, "old\n")
	ctx := context.Background()

	valid, err := manager.Validate(ctx, "global\n    maxconn 100\n")
	if err != nil {
		t.Fatalf("validate valid: %v", err)
	}
	if !valid.OK || !strings.Contains(valid.Output, "Configuration file is valid") {
		t.Fatalf("unexpected valid result: %+v", valid)
	}

	invalid, err := manager.Validate(ctx, "global\n# INVALID\n")
	if err != nil {
		t.Fatalf("validate invalid: %v", err)
	}
	if invalid.OK || !strings.Contains(invalid.Output, "simulated parse error") {
		t.Fatalf("unexpected invalid result: %+v", invalid)
	}
}

func TestApplySuccess(t *testing.T) {
	manager, configPath, _ := newTestManager(t, "old\n")

	result, err := manager.Apply(context.Background(), "new\n", nil)
	if err != nil {
		t.Fatalf("apply: %v", err)
	}
	if !result.OK || !result.Validation.OK || !result.Reload.OK {
		t.Fatalf("unexpected result: %+v", result)
	}
	if got := readFile(t, configPath); got != "new\n" {
		t.Fatalf("config = %q, want new", got)
	}
	if result.Backup == nil {
		t.Fatal("expected backup path")
	}
	if _, err := os.Stat(*result.Backup); err != nil {
		t.Fatalf("backup missing: %v", err)
	}
}

func TestApplyInvalidKeepsFile(t *testing.T) {
	manager, configPath, _ := newTestManager(t, "old\n")

	result, err := manager.Apply(context.Background(), "# INVALID\n", nil)
	if !errors.Is(err, ErrInvalidConfig) {
		t.Fatalf("err = %v, want ErrInvalidConfig", err)
	}
	if result.Backup != nil {
		t.Fatalf("unexpected backup: %v", *result.Backup)
	}
	if got := readFile(t, configPath); got != "old\n" {
		t.Fatalf("config = %q, want old", got)
	}
}

func TestApplyReloadFailureRollsBack(t *testing.T) {
	manager, configPath, master := newTestManager(t, "old\n")
	master.setResult("0")

	result, err := manager.Apply(context.Background(), "new\n", nil)
	if !errors.Is(err, ErrReloadFailed) {
		t.Fatalf("err = %v, want ErrReloadFailed", err)
	}
	if !result.RolledBack {
		t.Fatal("expected rolledBack")
	}
	if result.RollbackReload == nil || result.RollbackReload.OK {
		t.Fatalf("unexpected rollback reload: %+v", result.RollbackReload)
	}
	if got := readFile(t, configPath); got != "old\n" {
		t.Fatalf("config = %q, want old after rollback", got)
	}
	if result.Backup == nil {
		t.Fatal("expected backup path")
	}
}

func TestApplyReloadFailureWithoutPreviousConfig(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "haproxy.cfg")
	master := newFakeMaster(t)
	master.setResult("0")

	manager := New(Options{
		ConfigPath:      configPath,
		Binary:          writeFakeHAProxy(t),
		MasterSocket:    master.socketPath(),
		BackupDir:       filepath.Join(dir, "backups"),
		ValidateTimeout: 2 * time.Second,
		ReloadTimeout:   2 * time.Second,
	})

	result, err := manager.Apply(context.Background(), "new\n", nil)
	if !errors.Is(err, ErrReloadFailed) {
		t.Fatalf("err = %v, want ErrReloadFailed", err)
	}
	if result.RolledBack {
		t.Fatal("did not expect a rollback without a previous config")
	}
	if result.Backup != nil {
		t.Fatalf("unexpected backup: %v", *result.Backup)
	}
	if got := readFile(t, configPath); got != "new\n" {
		t.Fatalf("config = %q, want new", got)
	}
}

func TestReadMissingConfig(t *testing.T) {
	dir := t.TempDir()
	manager := New(Options{
		ConfigPath: filepath.Join(dir, "missing.cfg"),
		Binary:     "haproxy",
		BackupDir:  filepath.Join(dir, "backups"),
	})

	result, err := manager.Read()
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if result.Content != "" || result.MTime != nil {
		t.Fatalf("unexpected result: %+v", result)
	}
}

func TestBackupRetention(t *testing.T) {
	manager, _, _ := newTestManager(t, "old\n")
	if err := os.MkdirAll(manager.opts.BackupDir, 0o755); err != nil {
		t.Fatalf("create backup dir: %v", err)
	}

	for index := range maxBackups + 5 {
		name := fmt.Sprintf("20200101T000000.%03dZ-old.cfg", index)
		if err := os.WriteFile(filepath.Join(manager.opts.BackupDir, name), []byte("old"), 0o644); err != nil {
			t.Fatalf("write backup: %v", err)
		}
	}

	if _, _, err := manager.backup(); err != nil {
		t.Fatalf("backup: %v", err)
	}

	entries, err := os.ReadDir(manager.opts.BackupDir)
	if err != nil {
		t.Fatalf("read backup dir: %v", err)
	}
	if len(entries) != maxBackups {
		t.Fatalf("backup count = %d, want %d", len(entries), maxBackups)
	}
}
