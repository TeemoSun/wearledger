package security

import (
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
)

type Network struct {
	TrustProxy     bool
	TrustedProxies []netip.Prefix
}

func peerIP(r *http.Request) netip.Addr {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, _ := netip.ParseAddr(host)
	return addr.WithZone("").Unmap()
}

func (n Network) trusted(ip netip.Addr) bool {
	if !n.TrustProxy || !ip.IsValid() {
		return false
	}
	for _, prefix := range n.TrustedProxies {
		if prefix.Contains(ip) {
			return true
		}
	}
	return false
}

func (n Network) ClientIP(r *http.Request) string {
	current := peerIP(r)
	if !current.IsValid() {
		return "unknown"
	}
	chain := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(chain) - 1; i >= 0 && n.trusted(current); i-- {
		addr, err := netip.ParseAddr(strings.TrimSpace(chain[i]))
		if err != nil || addr.Zone() != "" {
			break
		}
		current = addr.Unmap()
	}
	return current.String()
}

func lastForwarded(r *http.Request, key string) string {
	values := r.Header.Values(key)
	if len(values) == 0 {
		return ""
	}
	last := values[len(values)-1]
	return strings.TrimSpace(last[strings.LastIndex(last, ",")+1:])
}

func (n Network) Scheme(r *http.Request) string {
	if n.trusted(peerIP(r)) {
		switch proto := strings.ToLower(lastForwarded(r, "X-Forwarded-Proto")); proto {
		case "http", "https":
			return proto
		}
	}
	if r.TLS != nil {
		return "https"
	}
	return "http"
}

func (n Network) SameOrigin(r *http.Request) bool {
	var origin string
	origins := r.Header.Values("Origin")
	if len(origins) > 1 {
		return false
	}
	if len(origins) == 1 {
		origin = origins[0]
	} else {
		referers := r.Header.Values("Referer")
		if len(referers) != 1 {
			return false
		}
		origin = referers[0]
	}
	source, err := url.Parse(origin)
	scheme := n.Scheme(r)
	if err != nil || source.User != nil || !strings.EqualFold(source.Scheme, scheme) || source.Host == "" {
		return false
	}
	if len(origins) == 1 && (source.Path != "" || source.ForceQuery || source.RawQuery != "" || source.Fragment != "") {
		return false
	}
	host := r.Host
	if n.trusted(peerIP(r)) {
		if forwarded := lastForwarded(r, "X-Forwarded-Host"); forwarded != "" {
			host = forwarded
		}
	}
	target, err := url.Parse(scheme + "://" + host)
	if err != nil || target.Host != host || target.User != nil {
		return false
	}
	sourcePort, sourceOK := effectivePort(source, scheme)
	targetPort, targetOK := effectivePort(target, scheme)
	return sourceOK && targetOK && sourcePort == targetPort &&
		source.Hostname() != "" && strings.EqualFold(source.Hostname(), target.Hostname())
}

func effectivePort(u *url.URL, scheme string) (int, bool) {
	if p := u.Port(); p != "" {
		port, err := strconv.Atoi(p)
		return port, err == nil && port > 0 && port <= 65535
	}
	if scheme == "https" {
		return 443, true
	}
	return 80, true
}
