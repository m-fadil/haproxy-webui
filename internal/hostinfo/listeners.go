package hostinfo

import (
	"encoding/binary"
	"net/netip"
	"os"
	"strconv"
	"strings"
)

// Listener is one listening TCP socket in the backend's network namespace.
type Listener struct {
	Address string `json:"address"`
	Port    uint16 `json:"port"`
	UID     int    `json:"uid"`
}

// listeners returns nil when the kernel tables are unavailable, so callers can
// tell "unknown" from "nothing is listening".
func listeners() []Listener {
	v4, err := os.ReadFile("/proc/net/tcp")
	if err != nil {
		return nil
	}
	// tcp6 is absent when IPv6 is disabled.
	v6, _ := os.ReadFile("/proc/net/tcp6")
	return append(parseListeners(string(v4)), parseListeners(string(v6))...)
}

func parseListeners(table string) []Listener {
	found := []Listener{}
	for line := range strings.Lines(table) {
		fields := strings.Fields(line)
		if len(fields) < 8 || fields[3] != "0A" { // TCP_LISTEN
			continue
		}
		hexAddr, hexPort, _ := strings.Cut(fields[1], ":")
		addr, ok := parseKernelAddr(hexAddr)
		port, portErr := strconv.ParseUint(hexPort, 16, 16)
		uid, uidErr := strconv.Atoi(fields[7])
		if !ok || portErr != nil || uidErr != nil {
			continue
		}
		found = append(found, Listener{Address: addr.String(), Port: uint16(port), UID: uid})
	}
	return found
}

// parseKernelAddr decodes an address printed as native-endian 32-bit words.
func parseKernelAddr(value string) (netip.Addr, bool) {
	raw := make([]byte, 0, 16)
	for ; len(value) >= 8; value = value[8:] {
		word, err := strconv.ParseUint(value[:8], 16, 32)
		if err != nil {
			return netip.Addr{}, false
		}
		raw = binary.NativeEndian.AppendUint32(raw, uint32(word))
	}
	addr, ok := netip.AddrFromSlice(raw)
	return addr.Unmap(), ok && value == ""
}
