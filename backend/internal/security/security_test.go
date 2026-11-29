package security

import (
	"net/http/httptest"
	"net/netip"
	"strconv"
	"testing"
	"time"
)

func TestSessionTokens(t *testing.T) {
	now := time.Unix(1800000000, 0)
	tokens := NewTokens("test-only-token-signing-key")
	access, err := tokens.Access(100, 2, "session-id", now)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := tokens.ParseAccess(access, now.Add(29*time.Minute))
	if err != nil || claims.UserID != 100 || claims.TokenVersion != 2 || claims.SessionID != "session-id" {
		t.Fatalf("access claims: %+v, %v", claims, err)
	}
	if _, err := tokens.ParseAccess(access, now.Add(AccessTTL)); err == nil {
		t.Fatal("accepted expired access token")
	}
	if _, err := NewTokens("different-test-signing-key").ParseAccess(access, now); err == nil {
		t.Fatal("accepted access token with another signature")
	}
	csrf := tokens.CSRF(100, 2)
	if !tokens.ValidCSRF(csrf, 100, 2) || tokens.ValidCSRF(csrf, 100, 3) || tokens.ValidCSRF(csrf, 101, 2) {
		t.Fatal("CSRF token was not bound to the user and token version")
	}
}

func TestSlidingLoginWindow(t *testing.T) {
	now := time.Unix(1800000000, 0)
	limiter := NewLoginLimiter()
	for i := 0; i < 5; i++ {
		if !limiter.Begin("one", now) {
			t.Fatal("blocked before five failures")
		}
		limiter.Finish("one", true, now)
	}
	if limiter.Begin("one", now.Add(LoginWindow-time.Second)) || !limiter.Begin("two", now) {
		t.Fatal("incorrect per-IP blocking")
	}
	limiter.Finish("two", false, now)
	if !limiter.Begin("one", now.Add(LoginWindow)) {
		t.Fatal("expired failures counted against the limit")
	}
	limiter.Finish("one", false, now.Add(LoginWindow))
	for i := 0; i < 5; i++ {
		if !limiter.Begin("one", now.Add(LoginWindow)) {
			t.Fatal("rejected in-flight attempt early")
		}
	}
	if limiter.Begin("one", now.Add(LoginWindow)) {
		t.Fatal("did not cap concurrent attempts per client")
	}
}

func TestLoginLimiterBoundsClientsAndPrunesExpiredFailures(t *testing.T) {
	now := time.Unix(1800000000, 0)
	limiter := NewLoginLimiter()
	if maxClients != 10_000 {
		t.Fatalf("unexpected client cap: %d", maxClients)
	}
	for i := range maxClients {
		ip := strconv.Itoa(i)
		if !limiter.Begin(ip, now) {
			t.Fatalf("client %d rejected before reaching the maximum", i)
		}
		if i != 0 {
			limiter.Finish(ip, true, now)
		}
	}
	if limiter.Begin("new", now.Add(LoginWindow-time.Second)) || len(limiter.clients) != maxClients {
		t.Fatal("client cap was exceeded")
	}
	if !limiter.Begin("new", now.Add(LoginWindow)) || len(limiter.clients) != 2 {
		t.Fatal("expired failures were not pruned or the in-flight entry was lost")
	}
	limiter.Finish("new", false, now.Add(LoginWindow))
	limiter.Finish("0", false, now.Add(LoginWindow))
	if len(limiter.clients) != 0 {
		t.Fatal("finished clients without failures were retained")
	}
}

func TestTrustedProxyAndOrigin(t *testing.T) {
	network := Network{TrustProxy: true, TrustedProxies: []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")}}
	req := httptest.NewRequest("POST", "http://internal:8080/api/auth/login", nil)
	req.RemoteAddr = "10.0.0.2:1234"
	req.Header.Set("X-Forwarded-For", "198.51.100.10, 192.0.2.9, 10.0.0.3")
	req.Header.Set("X-Forwarded-Host", "untrusted.test, ledger.test")
	req.Header.Set("X-Forwarded-Proto", "http, https")
	req.Header.Set("Origin", "https://ledger.test:443")
	if got := network.ClientIP(req); got != "192.0.2.9" || !network.SameOrigin(req) || network.Scheme(req) != "https" {
		t.Fatalf("trusted proxy context: ip=%s, origin=%t, scheme=%s", got, network.SameOrigin(req), network.Scheme(req))
	}
	req.Header.Set("Origin", "https://ledger.test:444")
	if network.SameOrigin(req) {
		t.Fatal("accepted incompatible origin port")
	}
	req.Header.Del("Origin")
	req.Header.Set("Referer", "https://ledger.test/login?next=%2F")
	if !network.SameOrigin(req) {
		t.Fatal("rejected same-origin Referer")
	}
	req.RemoteAddr = "192.0.2.1:7341"
	if got := network.ClientIP(req); got != "192.0.2.1" || network.SameOrigin(req) || network.Scheme(req) != "http" {
		t.Fatalf("accepted forwarded headers from untrusted peer: %s", got)
	}
	req.Header.Del("Referer")
	if network.SameOrigin(req) {
		t.Fatal("accepted missing origin and referer")
	}
}
