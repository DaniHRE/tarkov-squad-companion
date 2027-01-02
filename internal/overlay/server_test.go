package overlay

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

type nopLogger struct{}

func (nopLogger) Debug(string)   {}
func (nopLogger) Info(string)    {}
func (nopLogger) Warning(string) {}
func (nopLogger) Error(string)   {}

func freePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	return port
}

func serverReady(addr string, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		conn, err := net.DialTimeout("tcp", addr, 50*time.Millisecond)
		if err == nil {
			conn.Close()
			return true
		}
		time.Sleep(10 * time.Millisecond)
	}
	return false
}

func startOverlay(t *testing.T) (*Server, int) {
	t.Helper()
	log := nopLogger{}
	for i := 0; i < 8; i++ {
		port := freePort(t)
		s := NewServer(port, log)
		if err := s.Start(); err != nil {
			t.Fatalf("Start: %v", err)
		}
		addr := fmt.Sprintf("127.0.0.1:%d", port)
		if serverReady(addr, 400*time.Millisecond) {
			t.Cleanup(func() { _ = s.Stop() })
			return s, port
		}
		_ = s.Stop()
	}
	t.Fatal("could not start overlay server")
	return nil, 0
}

func dialOverlay(t *testing.T, port int) *websocket.Conn {
	t.Helper()
	url := fmt.Sprintf("ws://127.0.0.1:%d/ws", port)
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial overlay: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}

func drain(conn *websocket.Conn) {
	_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			return
		}
	}
}

// TestConcurrentBroadcastDoesNotPanic exercises concurrent local map updates
// while the overlay viewer is connected. gorilla/websocket panics on
// concurrent WriteMessage; an unrecovered panic in a broadcast goroutine
// takes down the whole desktop app.
func TestConcurrentBroadcastDoesNotPanic(t *testing.T) {
	s, port := startOverlay(t)
	conn := dialOverlay(t, port)
	go drain(conn)

	// Wait until the server has registered the client so broadcasts go somewhere.
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		s.clientsMu.RLock()
		n := len(s.clients)
		s.clientsMu.RUnlock()
		if n > 0 {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}

	const goroutines = 32
	var wg sync.WaitGroup
	wg.Add(goroutines + 2)
	for i := 0; i < goroutines; i++ {
		go func(i int) {
			defer wg.Done()
			s.SetCurrentMap("customs")
		}(i)
	}
	// Overlap a second viewer connect (sendFullState) and /tarkov-companion/state with broadcasts.
	go func() {
		defer wg.Done()
		url := fmt.Sprintf("ws://127.0.0.1:%d/ws", port)
		c, _, err := websocket.DefaultDialer.Dial(url, nil)
		if err != nil {
			return
		}
		_ = c.SetReadDeadline(time.Now().Add(200 * time.Millisecond))
		_, _, _ = c.ReadMessage()
		_ = c.Close()
	}()
	go func() {
		defer wg.Done()
		resp, err := http.Get(fmt.Sprintf("http://127.0.0.1:%d/tarkov-companion/state", port))
		if err != nil {
			return
		}
		_ = resp.Body.Close()
	}()
	wg.Wait()
}

// TestAcceptsGzip covers the cases a substring check gets wrong. "gzip;q=0"
// names gzip in order to refuse it, and "*" accepts it without naming it.
// Getting this wrong means forwarding compressed bytes to a caller that said it
// could not decode them.
func TestAcceptsGzip(t *testing.T) {
	for _, tc := range []struct {
		header string
		want   bool
	}{
		{"", false},
		{"gzip", true},
		{"gzip, deflate, br", true},
		{"GZIP", true},
		{" gzip ; q=0.8 ", true},
		{"gzip;q=0", false},   // explicit refusal
		{"gzip;q=0.0", false}, // same, spelled out
		{"deflate, gzip;q=0", false},
		{"identity", false},
		{"deflate, br", false},
		{"*", true}, // accepted without being named
		{"*;q=0", false},
		{"gzip;q=0, *", false}, // explicit gzip entry wins over the wildcard
		{"*, gzip", true},
	} {
		if got := acceptsGzip(tc.header); got != tc.want {
			t.Errorf("acceptsGzip(%q) = %v, want %v", tc.header, got, tc.want)
		}
	}
}

func TestHandleAcceptCookies(t *testing.T) {
	s := NewServer(0, nopLogger{})
	s.consentFile = filepath.Join(t.TempDir(), "accepted")
	s.cookiesAccepted = false

	getRec := httptest.NewRecorder()
	s.handleAcceptCookies(getRec, httptest.NewRequest(http.MethodGet, "/tarkov-companion/accept-cookies", nil))
	if getRec.Result().StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("GET status %d, want 405", getRec.Result().StatusCode)
	}

	cross := httptest.NewRequest(http.MethodPost, "/tarkov-companion/accept-cookies", nil)
	cross.Header.Set("X-Tarkov-Companion-Accept-Cookies", "1")
	cross.Header.Set("Origin", "https://evil.example")
	crossRec := httptest.NewRecorder()
	s.handleAcceptCookies(crossRec, cross)
	if crossRec.Result().StatusCode != http.StatusForbidden {
		t.Fatalf("cross-origin POST status %d, want 403", crossRec.Result().StatusCode)
	}

	req := httptest.NewRequest(http.MethodPost, "/tarkov-companion/accept-cookies", nil)
	req.Header.Set("X-Tarkov-Companion-Accept-Cookies", "1")
	rec := httptest.NewRecorder()
	s.handleAcceptCookies(rec, req)

	resp := rec.Result()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status %d, want 200", resp.StatusCode)
	}
	var got *http.Cookie
	for _, c := range resp.Cookies() {
		if c.Name == "CookieConsent" {
			got = c
		}
	}
	if got == nil || got.Value != "true" {
		t.Fatal("missing Set-Cookie: CookieConsent=true")
	}
	if !got.Partitioned || !got.Secure || got.SameSite != http.SameSiteNoneMode {
		t.Errorf("cookie must be Partitioned+Secure+SameSite=None so the iframe can keep it; got partitioned=%v secure=%v samesite=%v",
			got.Partitioned, got.Secure, got.SameSite)
	}
	if !s.hasCookieConsent() {
		t.Error("consent was not remembered in memory")
	}
	if _, err := os.Stat(s.consentFile); err != nil {
		t.Errorf("consent file not written: %v", err)
	}

	header := cookieConsentCookie().String()
	if !strings.Contains(header, "Partitioned") {
		t.Errorf("serialized cookie missing Partitioned: %s", header)
	}
}

func TestAllowedOverlayOriginRequiresTrustedOrigin(t *testing.T) {
	for _, tc := range []struct {
		origin string
		want   bool
	}{
		{"", true},
		{"http://wails.localhost", true},
		{"http://wails.localhost:34115", false},
		{"http://localhost:44444", true},
		{"http://127.0.0.1:44444", true},
		{"http://[::1]:44444", true},
		{"http://localhost:44445", false},
		{"https://localhost:44444", false},
		{"http://localhost.attacker.invalid:44444", false},
		{"https://evil.example", false},
		{"null", false},
	} {
		if got := allowedOverlayOrigin(tc.origin, 44444); got != tc.want {
			t.Errorf("allowedOverlayOrigin(%q) = %v, want %v", tc.origin, got, tc.want)
		}
	}
}

func TestOverlayWebSocketRejectsCrossOrigin(t *testing.T) {
	_, port := startOverlay(t)
	url := fmt.Sprintf("ws://127.0.0.1:%d/ws", port)
	dialer := websocket.Dialer{}

	for _, tc := range []struct {
		origin string
		wantOK bool
	}{
		{origin: fmt.Sprintf("http://localhost:%d", port), wantOK: true},
		{origin: "https://evil.example", wantOK: false},
		{origin: fmt.Sprintf("http://localhost:%d", port+1), wantOK: false},
	} {
		header := http.Header{"Origin": []string{tc.origin}}
		conn, response, err := dialer.Dial(url, header)
		if tc.wantOK {
			if err != nil {
				t.Errorf("allowed local origin %q was rejected: %v", tc.origin, err)
				continue
			}
			conn.Close()
			continue
		}
		if err == nil {
			conn.Close()
			t.Errorf("cross-origin %q unexpectedly opened a WebSocket", tc.origin)
			continue
		}
		if response == nil || response.StatusCode != http.StatusForbidden {
			t.Errorf("cross-origin %q response = %v, want HTTP 403", tc.origin, response)
		}
	}
}

func TestHandleStateRejectsCrossOrigin(t *testing.T) {
	s := NewServer(44444, nopLogger{})
	req := httptest.NewRequest(http.MethodGet, "/tarkov-companion/state", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	s.handleState(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("cross-origin state request status = %d, want 403", rec.Code)
	}
}

func TestHandleStateReturnsSessionToWailsOrigin(t *testing.T) {
	s := NewServer(44444, nopLogger{})
	s.SetCurrentMap("interchange")
	s.SetSelfRemoteID("NEW456")
	req := httptest.NewRequest(http.MethodGet, "/tarkov-companion/state", nil)
	req.Header.Set("Origin", "http://wails.localhost")
	rec := httptest.NewRecorder()
	s.handleState(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("trusted Wails state request status = %d, want 200", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://wails.localhost" {
		t.Errorf("allowed origin = %q, want exact Wails origin", got)
	}
	var state map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &state); err != nil {
		t.Fatalf("decode state: %v", err)
	}
	if state["currentMap"] != "interchange" || state["selfRemoteId"] != "NEW456" {
		t.Errorf("state = %#v, want latest map and local session ID", state)
	}
}

func TestMapRefreshLogPreflightAndStateValidation(t *testing.T) {
	s := NewServer(44444, nopLogger{})
	preflight := httptest.NewRequest(http.MethodOptions, "/tarkov-companion/map-refresh-log", nil)
	preflight.Header.Set("Origin", "http://wails.localhost")
	rec := httptest.NewRecorder()
	s.handleMapRefreshLog(rec, preflight)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("trusted preflight status = %d, want 204", rec.Code)
	}
	if rec.Header().Get("Access-Control-Allow-Origin") != "http://wails.localhost" {
		t.Fatal("preflight did not echo the trusted Wails origin")
	}

	request := httptest.NewRequest(http.MethodPost, "/tarkov-companion/map-refresh-log", strings.NewReader(`{"state":"requested"}`))
	request.Header.Set("Origin", "http://wails.localhost")
	request.Header.Set("Content-Type", "application/json")
	result := httptest.NewRecorder()
	s.handleMapRefreshLog(result, request)
	if result.Code != http.StatusNoContent {
		t.Fatalf("valid refresh log status = %d, want 204", result.Code)
	}

	request = httptest.NewRequest(http.MethodPost, "/tarkov-companion/map-refresh-log", strings.NewReader(`{"state":"failed","reason":"untrusted"}`))
	request.Header.Set("Origin", "http://wails.localhost")
	result = httptest.NewRecorder()
	s.handleMapRefreshLog(result, request)
	if result.Code != http.StatusBadRequest {
		t.Fatalf("unknown refresh failure reason status = %d, want 400", result.Code)
	}
}
