package haproxy

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Validate writes the candidate to a temporary file and runs haproxy -c.
// A missing binary or a failing config is reported as OK=false, not as a Go
// error; only filesystem failures are returned as errors.
func (m *Manager) Validate(ctx context.Context, content string) (Validation, error) {
	dir := filepath.Dir(m.opts.ConfigPath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Validation{}, err
	}

	tmp, err := os.CreateTemp(dir, "."+filepath.Base(m.opts.ConfigPath)+".*.check")
	if err != nil {
		return Validation{}, err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)

	if _, err := tmp.WriteString(content); err != nil {
		_ = tmp.Close()
		return Validation{}, err
	}
	if err := tmp.Close(); err != nil {
		return Validation{}, err
	}

	ctx, cancel := context.WithTimeout(ctx, m.opts.ValidateTimeout)
	defer cancel()

	cmd := exec.CommandContext(ctx, m.opts.Binary, "-c", "-f", tmpPath)
	cmd.Dir = dir
	output, err := cmd.CombinedOutput()
	text := trimOutput(string(output))

	if err == nil {
		return Validation{OK: true, Output: text}, nil
	}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return Validation{
			OK:     false,
			Output: fmt.Sprintf("Validation timed out after %s.\n%s", m.opts.ValidateTimeout, text),
		}, nil
	}
	if strings.TrimSpace(text) == "" {
		text = err.Error()
	}
	return Validation{OK: false, Output: text}, nil
}
