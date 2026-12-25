package game

import (
	"strings"
	"testing"
	"time"
)

type watcherTestLogger struct{}

func (watcherTestLogger) Debug(string)   {}
func (watcherTestLogger) Info(string)    {}
func (watcherTestLogger) Warning(string) {}
func (watcherTestLogger) Error(string)   {}

func TestScenePresetDoesNotDetectMapUntilRaidLoading(t *testing.T) {
	watcher := NewWatcher(watcherTestLogger{})
	mapLoaded := make(chan interface{}, 1)
	watcher.OnEvent("mapLoaded", func(data interface{}) { mapLoaded <- data })

	watcher.processLogEvent("application|scene preset path:maps/sandbox_preset.bundle", time.Now(), false)
	if watcher.raidInfo.Map != "" {
		t.Fatalf("scene asset alone set raid map to %q", watcher.raidInfo.Map)
	}
	if watcher.pendingSceneMap == "" {
		t.Fatal("scene asset was not retained as a candidate")
	}

	watcher.processLogEvent("application|LocationLoaded", time.Now(), false)
	select {
	case <-mapLoaded:
	case <-time.After(time.Second):
		t.Fatalf("LocationLoaded did not emit mapLoaded (pending=%q raid=%+v)", watcher.pendingSceneMap, watcher.raidInfo)
	}
	if watcher.raidInfo.Map != "sandbox" || watcher.raidInfo.NormalizedMap != "ground-zero" {
		t.Fatalf("confirmed Sandbox map = %+v", watcher.raidInfo)
	}
}

func TestUnconfirmedScenePresetIsDiscardedWhenProfileReturns(t *testing.T) {
	watcher := NewWatcher(watcherTestLogger{})
	mapLoaded := make(chan interface{}, 1)
	watcher.OnEvent("mapLoaded", func(data interface{}) { mapLoaded <- data })

	watcher.processLogEvent("application|scene preset path:maps/sandbox_preset.bundle", time.Now(), false)
	watcher.processLogEvent("application|SelectProfile ProfileId:PLAYER", time.Now(), false)
	if watcher.pendingSceneMap != "" || watcher.raidInfo.Map != "" {
		t.Fatalf("profile return did not clear scene candidate: pending=%q raid=%+v", watcher.pendingSceneMap, watcher.raidInfo)
	}
	select {
	case <-mapLoaded:
		t.Fatal("unconfirmed scene preset emitted mapLoaded")
	default:
	}
}

func TestConfirmedMapIsClearedWhenProfileReturnsBeforeGameStarted(t *testing.T) {
	watcher := NewWatcher(watcherTestLogger{})
	raidEnded := make(chan interface{}, 1)
	watcher.OnEvent("raidEnded", func(data interface{}) { raidEnded <- data })

	watcher.processLogEvent("application|scene preset path:maps/sandbox_preset.bundle", time.Now(), false)
	watcher.processLogEvent("application|LocationLoaded", time.Now(), false)
	watcher.processLogEvent("application|SelectProfile ProfileId:PLAYER", time.Now(), false)
	select {
	case <-raidEnded:
	case <-time.After(time.Second):
		t.Fatal("profile return did not emit raidEnded")
	}
	if watcher.raidInfo.Map != "" {
		t.Fatalf("profile return retained stale map %q", watcher.raidInfo.Map)
	}
}

func TestSandboxResolverUsesGroundZeroDisplayName(t *testing.T) {
	if got := NewMapResolver().GetDisplayName("sandbox"); !strings.EqualFold(got, "Ground Zero") {
		t.Fatalf("display name for sandbox = %q, want Ground Zero", got)
	}
}
