package main

import (
	"encoding/json"
	"testing"

	"github.com/DaniHRE/tarkov-squad-companion/internal/config"
)

func TestGetStatusReturnsTypedIdleSnapshot(t *testing.T) {
	app := NewApp(t.TempDir())
	app.config = config.DefaultConfig()
	status := app.GetStatus()

	if status.IsRunning || status.Connected || status.Monitoring {
		t.Fatalf("idle status unexpectedly active: %+v", status)
	}
	if status.LastUpdate != "Never" || status.Screenshot.ProcessedCount != 0 || status.Screenshot.PendingCount != 0 {
		t.Fatalf("idle status counters/defaults incorrect: %+v", status)
	}
	if status.QuestTracking.Enabled != app.config.EnableQuestTracking {
		t.Fatalf("quest tracking enabled = %t, want config value %t", status.QuestTracking.Enabled, app.config.EnableQuestTracking)
	}

	encoded, err := json.Marshal(status)
	if err != nil {
		t.Fatalf("marshal status contract: %v", err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(encoded, &fields); err != nil {
		t.Fatalf("decode status contract: %v", err)
	}
	for _, field := range []string{"isRunning", "currentNormalizedMap", "manualMapOverride", "screenshot", "websocket", "questTracking"} {
		if _, ok := fields[field]; !ok {
			t.Errorf("typed status omitted JSON field %q", field)
		}
	}
}
