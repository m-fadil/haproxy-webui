// Package hostinfo reports the host network details that are useful when
// writing HAProxy bind and server directives.
package hostinfo

import (
	"context"
	"net"
	"net/netip"
	"os"
	"sort"
	"strings"
	"time"
)

// Address is one non-loopback interface address.
type Address struct {
	Interface string `json:"interface"`
	Address   string `json:"address"`
	Family    string `json:"family"`
	Tailscale bool   `json:"tailscale"`
}

// Info describes the host as seen by the WebUI backend.
type Info struct {
	Hostname  string    `json:"hostname"`
	FQDN      string    `json:"fqdn,omitempty"`
	Tailnet   string    `json:"tailnet,omitempty"`
	Addresses []Address `json:"addresses"`
	// Listeners is null when the listening sockets cannot be read.
	Listeners []Listener `json:"listeners"`
}

const (
	magicDNSAddr = "100.100.100.100:53"
	dnsLimit     = time.Second
)

var (
	tailscaleV4 = netip.MustParsePrefix("100.64.0.0/10")
	tailscaleV6 = netip.MustParsePrefix("fd7a:115c:a1e0::/48")

	// MagicDNS answers PTR queries for tailnet addresses in the shared
	// network namespace, so no Tailscale binary is needed.
	magicResolver = &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, network, magicDNSAddr)
		},
	}
)

// Detect gathers the hostname, interface addresses, and (when reachable) the
// Tailscale MagicDNS name and tailnet domain.
func Detect(ctx context.Context) Info {
	info := Info{Addresses: []Address{}, Listeners: listeners()}
	info.Hostname, _ = os.Hostname()

	interfaces, err := net.Interfaces()
	if err == nil {
		for _, iface := range interfaces {
			addrs, err := iface.Addrs()
			if err != nil {
				continue
			}
			for _, raw := range addrs {
				prefix, err := netip.ParsePrefix(raw.String())
				if err != nil {
					continue
				}
				ip := prefix.Addr().Unmap()
				if ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsMulticast() || ip.IsUnspecified() {
					continue
				}
				family := "IPv6"
				if ip.Is4() {
					family = "IPv4"
				}
				info.Addresses = append(info.Addresses, Address{
					Interface: iface.Name,
					Address:   ip.String(),
					Family:    family,
					Tailscale: tailscaleV4.Contains(ip) || tailscaleV6.Contains(ip),
				})
			}
		}
	}

	sort.Slice(info.Addresses, func(i, j int) bool {
		left, right := info.Addresses[i], info.Addresses[j]
		if left.Tailscale != right.Tailscale {
			return left.Tailscale
		}
		if left.Interface != right.Interface {
			return left.Interface < right.Interface
		}
		return left.Address < right.Address
	})

	dnsCtx, cancel := context.WithTimeout(ctx, dnsLimit)
	defer cancel()

	for _, addr := range info.Addresses {
		if !addr.Tailscale {
			continue
		}
		if name, ok := lookup(dnsCtx, magicResolver, addr.Address); ok {
			info.FQDN = name
			info.Tailnet = tailnetDomain(name)
			break
		}
	}

	if info.FQDN == "" {
		for _, addr := range info.Addresses {
			if addr.Family != "IPv4" {
				continue
			}
			if name, ok := lookup(dnsCtx, net.DefaultResolver, addr.Address); ok {
				info.FQDN = name
				break
			}
		}
	}

	return info
}

func lookup(ctx context.Context, resolver *net.Resolver, address string) (string, bool) {
	names, err := resolver.LookupAddr(ctx, address)
	if err != nil || len(names) == 0 {
		return "", false
	}
	name := strings.TrimSuffix(names[0], ".")
	if name == "" || name == address || !strings.Contains(name, ".") {
		return "", false
	}
	return name, true
}

// tailnetDomain turns "host.tailnet.ts.net" into "tailnet.ts.net".
func tailnetDomain(fqdn string) string {
	if !strings.HasSuffix(fqdn, ".ts.net") {
		return ""
	}
	parts := strings.Split(fqdn, ".")
	if len(parts) < 3 {
		return ""
	}
	return strings.Join(parts[1:], ".")
}
