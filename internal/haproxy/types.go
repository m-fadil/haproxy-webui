package haproxy

import "time"

// Meta describes the files and tools the manager depends on.
type Meta struct {
	ConfigPath   string `json:"configPath"`
	Binary       string `json:"binary"`
	Socket       string `json:"socket"`
	BackupDir    string `json:"backupDir"`
	ConfigExists bool   `json:"configExists"`
	BinaryExists bool   `json:"binaryExists"`
	SocketExists bool   `json:"socketExists"`
}

// ReadResult is the current configuration and its modification time.
type ReadResult struct {
	Content string     `json:"content"`
	MTime   *time.Time `json:"mtime"`
}

// Validation is the result of haproxy -c.
type Validation struct {
	OK     bool   `json:"ok"`
	Output string `json:"output"`
}

// Reload is the result of the HAProxy master CLI reload command.
type Reload struct {
	OK     bool   `json:"ok"`
	Output string `json:"output"`
}

// ApplyResult is the full outcome of an apply operation.
type ApplyResult struct {
	OK             bool       `json:"ok"`
	Validation     Validation `json:"validation"`
	Reload         Reload     `json:"reload"`
	Backup         *string    `json:"backup"`
	ConfigPath     string     `json:"configPath"`
	RolledBack     bool       `json:"rolledBack,omitempty"`
	RollbackReload *Reload    `json:"rollbackReload,omitempty"`
	RollbackError  string     `json:"rollbackError,omitempty"`
}
