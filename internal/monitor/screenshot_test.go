package monitor

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

type monitorTestLogger struct{}

func (monitorTestLogger) Debug(string)   {}
func (monitorTestLogger) Info(string)    {}
func (monitorTestLogger) Warning(string) {}
func (monitorTestLogger) Error(string)   {}

func TestScreenshotMonitorCanRestartAfterStop(t *testing.T) {
	dir := t.TempDir()
	m := NewScreenshotMonitor(dir, 10*time.Millisecond, monitorTestLogger{})

	if err := m.StartMonitoring(); err != nil {
		t.Fatalf("first StartMonitoring: %v", err)
	}
	if !m.IsMonitoring() {
		t.Fatal("monitor should be active after start")
	}
	if err := m.StartMonitoring(); err == nil {
		t.Fatal("second StartMonitoring should report already active")
	}

	m.StopMonitoring()
	if m.IsMonitoring() {
		t.Fatal("monitor should be stopped")
	}
	if err := m.StartMonitoring(); err != nil {
		t.Fatalf("StartMonitoring after stop: %v", err)
	}
	defer m.StopMonitoring()

	if err := os.WriteFile(filepath.Join(dir, "capture.png"), []byte("image"), 0600); err != nil {
		t.Fatalf("create screenshot: %v", err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if m.GetStatus()["processedCount"] == 1 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("restarted watcher did not process a new file: status=%v", m.GetStatus())
}

func TestScreenshotMonitorRejectsNonDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(path, []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	m := NewScreenshotMonitor(path, time.Millisecond, monitorTestLogger{})
	if err := m.StartMonitoring(); err == nil {
		t.Fatal("StartMonitoring should reject a file path")
	}
	if m.IsMonitoring() {
		t.Fatal("monitor should stay stopped after invalid path")
	}
}
