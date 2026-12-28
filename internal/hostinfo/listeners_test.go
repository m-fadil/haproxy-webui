package hostinfo

import (
	"encoding/binary"
	"slices"
	"testing"
)

func TestParseListeners(t *testing.T) {
	if binary.NativeEndian.Uint16([]byte{1, 0}) != 1 {
		t.Skip("fixture was captured on a little-endian host")
	}
	table := `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000    99        0 645602 1
   1: 30BF4464:FED5 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 622309 1
   2: 0100007F:1F91 0100007F:A000 01 00000000:00000000 00:00000000 00000000    99        0 645603 1
   3: 00000000000000000000000000000000:2328 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 646591 1
   4: 5C117AFD0000E0A10000000033BF2E70:E199 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 622312 1
   5: bad 0 0A 0 0 0 0 0
`
	want := []Listener{
		{Address: "0.0.0.0", Port: 8080, UID: 99},
		{Address: "100.68.191.48", Port: 65237, UID: 0},
		{Address: "::", Port: 9000, UID: 1000},
		{Address: "fd7a:115c:a1e0::702e:bf33", Port: 57753, UID: 0},
	}
	if got := parseListeners(table); !slices.Equal(got, want) {
		t.Fatalf("listeners = %+v, want %+v", got, want)
	}
}
