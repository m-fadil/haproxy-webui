package hostinfo

import "testing"

func TestTailnetDomain(t *testing.T) {
	cases := []struct {
		fqdn string
		want string
	}{
		{fqdn: "haproxy.tailnet.ts.net", want: "tailnet.ts.net"},
		{fqdn: "haproxy.example-com.ts.net", want: "example-com.ts.net"},
		{fqdn: "haproxy.example.com", want: ""},
		{fqdn: "ts.net", want: ""},
		{fqdn: "", want: ""},
	}
	for _, testCase := range cases {
		if got := tailnetDomain(testCase.fqdn); got != testCase.want {
			t.Errorf("tailnetDomain(%q) = %q, want %q", testCase.fqdn, got, testCase.want)
		}
	}
}
