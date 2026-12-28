package hostinfo

import (
	"context"
	"net"
	"os"
	"testing"
)

func TestConnect(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()
	if got := Connect(context.Background(), address); !got.OK || got.Error != "" {
		t.Fatalf("open port: %+v", got)
	}
	_ = listener.Close()
	if got := Connect(context.Background(), address); got.OK || got.Error != "connection refused" {
		t.Fatalf("closed port: %+v", got)
	}
}

func TestConnectError(t *testing.T) {
	dial := func(err error) error { return &net.OpError{Op: "dial", Net: "tcp", Err: err} }
	for want, err := range map[string]error{
		"DNS name not found": dial(&net.DNSError{IsNotFound: true}),
		"DNS lookup failed":  dial(&net.DNSError{IsTimeout: true}),
		"timed out":          dial(os.ErrDeadlineExceeded),
	} {
		if got := connectError(err); got != want {
			t.Errorf("connectError(%v) = %q, want %q", err, got, want)
		}
	}
}
