package hostinfo

import (
	"context"
	"errors"
	"net"
	"syscall"
	"time"
)

const connectTimeout = 3 * time.Second

// Connection is the result of one TCP connection attempt.
type Connection struct {
	OK         bool   `json:"ok"`
	DurationMs int64  `json:"durationMs"`
	Error      string `json:"error,omitempty"`
}

// Connect opens a TCP connection to address and closes it without sending data.
func Connect(ctx context.Context, address string) Connection {
	start := time.Now()
	conn, err := (&net.Dialer{Timeout: connectTimeout}).DialContext(ctx, "tcp", address)
	result := Connection{OK: err == nil, DurationMs: time.Since(start).Milliseconds()}
	if err != nil {
		result.Error = connectError(err)
		return result
	}
	_ = conn.Close()
	return result
}

func connectError(err error) string {
	var dnsErr *net.DNSError
	var netErr net.Error
	var opErr *net.OpError
	switch {
	case errors.As(err, &dnsErr) && dnsErr.IsNotFound:
		return "DNS name not found"
	case errors.As(err, &dnsErr):
		return "DNS lookup failed"
	case errors.Is(err, syscall.ECONNREFUSED):
		return "connection refused"
	case errors.As(err, &netErr) && netErr.Timeout():
		return "timed out"
	case errors.As(err, &opErr):
		return opErr.Err.Error()
	default:
		return err.Error()
	}
}
