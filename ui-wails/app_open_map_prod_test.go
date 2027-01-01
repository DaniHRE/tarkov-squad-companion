//go:build !dev

package main

import (
	"os"
	"os/exec"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestMapWindowChildHelper(t *testing.T) {
	if os.Getenv("TSC_MAP_WINDOW_HELPER") != "1" {
		return
	}
	time.Sleep(600 * time.Millisecond)
}

func TestMapWindowArgsUseManualMapAndRemoteID(t *testing.T) {
	status := AppStatus{
		ManualMapOverride:    "interchange",
		CurrentNormalizedMap: "customs",
		CurrentMap:           "woods",
	}
	got := mapWindowArgs("AB12", status, false)
	want := []string{"--map-window", "--remote-id=AB12", "--map-name=interchange"}
	if len(got) != len(want) {
		t.Fatalf("args = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("args = %v, want %v", got, want)
		}
	}

	if got := mapWindowArgs("", AppStatus{CurrentMap: "woods"}, true); strings.Join(got, " ") != "--map-window --show-map-preferences --map-name=woods" {
		t.Fatalf("fallback args = %v", got)
	}
	if got := mapWindowArgs("your_remote_id_here", AppStatus{}, false); strings.Join(got, " ") != "--map-window" {
		t.Fatalf("unconfigured args = %v", got)
	}
}

func TestProductionMapWindowEnvironmentRemovesOnlyViteServerVars(t *testing.T) {
	got := productionMapWindowEnvironment([]string{
		"PATH=C:\\Windows",
		"WAILS_VITE_DEV_SERVER_URL=http://localhost:5173",
		"WAILS_VITE_DEV_SERVER_TIMEOUT=1000",
		"WAILS_APP_MODE=production",
	})
	want := []string{"PATH=C:\\Windows", "WAILS_APP_MODE=production"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("filtered environment = %v, want %v", got, want)
	}
}

func TestMapWindowProcessAllowsOnlyOneConcurrentChildAndReleasesSlot(t *testing.T) {
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	app := NewApp(t.TempDir())
	commands := []*exec.Cmd{
		exec.Command(executable, "-test.run=^TestMapWindowChildHelper$"),
		exec.Command(executable, "-test.run=^TestMapWindowChildHelper$"),
	}
	for _, cmd := range commands {
		cmd.Env = append(os.Environ(), "TSC_MAP_WINDOW_HELPER=1")
	}

	start := make(chan struct{})
	results := make(chan error, len(commands))
	var wg sync.WaitGroup
	for _, cmd := range commands {
		wg.Add(1)
		go func(cmd *exec.Cmd) {
			defer wg.Done()
			<-start
			_, err := app.startMapWindowProcess(cmd)
			results <- err
		}(cmd)
	}
	close(start)
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatalf("startMapWindowProcess: %v", err)
		}
	}

	started := 0
	for _, cmd := range commands {
		if cmd.Process != nil {
			started++
		}
	}
	if started != 1 {
		t.Fatalf("started child count = %d, want exactly one", started)
	}

	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		app.mapWindowMu.Lock()
		open := app.mapWindowCmd != nil
		app.mapWindowMu.Unlock()
		if !open {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("map window process slot remained occupied after child exit")
}
