package updater

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

type updaterSafetyLogger struct{}

func (updaterSafetyLogger) Debug(string)   {}
func (updaterSafetyLogger) Info(string)    {}
func (updaterSafetyLogger) Warning(string) {}
func (updaterSafetyLogger) Error(string)   {}

func TestDownloadFileRejectsOversizedResponse(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Length", fmt.Sprint(maxUpdaterPayloadSize+1))
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	file, err := os.CreateTemp(t.TempDir(), "oversized-*.zip")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()

	u := NewUpdater(updaterSafetyLogger{}, ChannelStable)
	err = u.downloadFile(context.Background(), server.URL, file)
	if err == nil || !strings.Contains(err.Error(), "exceeds") {
		t.Fatalf("downloadFile error = %v, want size-limit error", err)
	}
}

func TestDownloadAndInstallRejectsConcurrentOperation(t *testing.T) {
	entered := make(chan struct{})
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(entered)
		<-release
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("[]"))
	}))
	defer server.Close()

	u := NewUpdater(updaterSafetyLogger{}, ChannelStable)
	u.releaseClient = &ReleaseClient{baseURL: server.URL, httpClient: server.Client()}
	firstResult := make(chan error, 1)
	go func() { firstResult <- u.DownloadAndInstall("1.0.1") }()
	select {
	case <-entered:
	case <-time.After(2 * time.Second):
		t.Fatal("first operation did not reach the release provider")
	}

	if err := u.DownloadAndInstall("1.0.2"); err == nil || !strings.Contains(err.Error(), "already in progress") {
		t.Fatalf("concurrent DownloadAndInstall error = %v, want operation-in-progress", err)
	}
	close(release)
	if err := <-firstResult; err == nil {
		t.Fatal("first operation should fail because the test release list is empty")
	}
	status := u.GetStatus()
	if status.Downloading || status.Installing || status.Error == "" {
		t.Fatalf("failed operation left inconsistent status: %+v", status)
	}
}
