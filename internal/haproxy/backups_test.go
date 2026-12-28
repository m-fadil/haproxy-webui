package haproxy

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestApplyRejectsStaleRevision(t *testing.T) {
	manager, configPath, _ := newTestManager(t, "old\n")
	loaded, err := manager.Read()
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if err := os.WriteFile(configPath, []byte("other tab\n"), 0o644); err != nil {
		t.Fatalf("external write: %v", err)
	}

	result, err := manager.Apply(context.Background(), "new\n", &loaded.Revision)
	if !errors.Is(err, ErrStaleConfig) {
		t.Fatalf("err = %v, want ErrStaleConfig", err)
	}
	if got := readFile(t, configPath); got != "other tab\n" || result.Backup != nil {
		t.Fatalf("stale apply touched disk: config %q, backup %v", got, result.Backup)
	}
}

func TestApplyRevisionTracksDisk(t *testing.T) {
	manager, _, master := newTestManager(t, "old\n")
	loaded, _ := manager.Read()

	first, err := manager.Apply(context.Background(), "new\n", &loaded.Revision)
	if err != nil {
		t.Fatalf("first apply: %v", err)
	}
	master.setResult("0")
	rolledBack, err := manager.Apply(context.Background(), "newer\n", &first.Revision)
	if !errors.Is(err, ErrReloadFailed) || rolledBack.Revision != first.Revision {
		t.Fatalf("rollback: err %v, revision %q, want %q", err, rolledBack.Revision, first.Revision)
	}
}

func TestApplyMissingConfigRevision(t *testing.T) {
	manager, configPath, _ := newTestManager(t, "old\n")
	if err := os.Remove(configPath); err != nil {
		t.Fatal(err)
	}
	loaded, _ := manager.Read()
	if _, err := manager.Apply(context.Background(), "new\n", &loaded.Revision); err != nil {
		t.Fatalf("apply to missing file: %v", err)
	}
	if _, err := manager.Apply(context.Background(), "newer\n", &loaded.Revision); !errors.Is(err, ErrStaleConfig) {
		t.Fatalf("err = %v, want ErrStaleConfig once the file exists", err)
	}
}

func TestBackups(t *testing.T) {
	manager, configPath, _ := newTestManager(t, "one\n")
	if backups, err := manager.Backups(); err != nil || len(backups) != 0 {
		t.Fatalf("without a backup dir: %v, %v", backups, err)
	}

	if err := os.MkdirAll(manager.opts.BackupDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"20260101T000000.000Z-1.cfg", "20260102T000000.000Z-1.cfg", "notes.txt"} {
		if err := os.WriteFile(filepath.Join(manager.opts.BackupDir, name), []byte(name), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	backups, err := manager.Backups()
	if err != nil || len(backups) != 2 || backups[0].Name != "20260102T000000.000Z-1.cfg" {
		t.Fatalf("backups = %+v, %v; want newest first", backups, err)
	}
	if content, err := manager.ReadBackup(backups[0].Name); err != nil || content != backups[0].Name {
		t.Fatalf("content = %q, %v", content, err)
	}
	for _, name := range []string{"../" + filepath.Base(configPath), configPath, "notes.txt", "..", "", "gone.cfg"} {
		if _, err := manager.ReadBackup(name); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("ReadBackup(%q) err = %v, want ErrNotExist", name, err)
		}
		if err := manager.DeleteBackup(name); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("DeleteBackup(%q) err = %v, want ErrNotExist", name, err)
		}
	}
	if got := readFile(t, configPath); got != "one\n" {
		t.Fatalf("active config = %q", got)
	}

	if err := manager.DeleteBackup(backups[0].Name); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if left, err := manager.Backups(); err != nil || len(left) != 1 || left[0] != backups[1] {
		t.Fatalf("after delete: %+v, %v", left, err)
	}
}
