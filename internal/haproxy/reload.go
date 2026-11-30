package haproxy

import (
	"context"
	"errors"
	"fmt"
	"net"
	"regexp"
	"strings"
	"time"
)

var reloadStatusPattern = regexp.MustCompile(`Success=([01])`)

// Reload sends the synchronous "reload" command to the HAProxy master CLI.
// It is serialized with Apply so reloads cannot interleave with config writes.
func (m *Manager) Reload(ctx context.Context) Reload {
	m.applyMu.Lock()
	defer m.applyMu.Unlock()
	return m.reload(ctx)
}

// reload performs the master CLI exchange. Callers must hold applyMu.
func (m *Manager) reload(ctx context.Context) Reload {
	ctx, cancel := context.WithTimeout(ctx, m.opts.ReloadTimeout)
	defer cancel()

	var dialer net.Dialer
	conn, err := dialer.DialContext(ctx, "unix", m.opts.MasterSocket)
	if err != nil {
		return Reload{
			OK:     false,
			Output: fmt.Sprintf("Cannot connect to master socket %s: %v", m.opts.MasterSocket, err),
		}
	}
	defer conn.Close()

	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	} else {
		_ = conn.SetDeadline(time.Now().Add(m.opts.ReloadTimeout))
	}

	if _, err := conn.Write([]byte("reload\n")); err != nil {
		return Reload{OK: false, Output: fmt.Sprintf("Failed to send reload: %v", err)}
	}

	var output strings.Builder
	buf := make([]byte, 4096)
	matched := false

	for {
		n, readErr := conn.Read(buf)
		if n > 0 {
			output.Write(buf[:n])
			if !matched && reloadStatusPattern.MatchString(output.String()) {
				matched = true
				// Give the master a short window to append startup logs.
				_ = conn.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
			}
		}
		if readErr != nil {
			break
		}
	}

	text := trimOutput(strings.TrimSpace(output.String()))
	if text == "" {
		text = "Master socket closed without a response."
	}
	if !matched && errors.Is(ctx.Err(), context.DeadlineExceeded) {
		text = fmt.Sprintf("Timed out waiting for reload after %s.\n%s", m.opts.ReloadTimeout, text)
	}

	matches := reloadStatusPattern.FindAllStringSubmatch(text, -1)
	ok := len(matches) > 0 && matches[len(matches)-1][1] == "1"
	return Reload{OK: ok, Output: text}
}
