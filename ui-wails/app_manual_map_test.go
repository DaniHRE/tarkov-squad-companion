package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/DaniHRE/tarkov-squad-companion/internal/config"
)

func TestManualMapOverridePersistsWithoutRunningIntegration(t *testing.T) {
	dataDir := t.TempDir()
	app := NewApp(dataDir)
	app.config = config.DefaultConfig()

	if err := app.SetManualMapOverride("streets"); err != nil {
		t.Fatalf("SetManualMapOverride while stopped: %v", err)
	}

	data, err := os.ReadFile(filepath.Join(dataDir, "config.json"))
	if err != nil {
		t.Fatalf("read saved config: %v", err)
	}
	var saved config.Config
	if err := json.Unmarshal(data, &saved); err != nil {
		t.Fatalf("decode saved config: %v", err)
	}
	if saved.ManualMapOverride != "streets-of-tarkov" {
		t.Fatalf("saved manual map = %q, want streets-of-tarkov", saved.ManualMapOverride)
	}
	if got := app.GetStatus()["manualMapOverride"]; got != "streets-of-tarkov" {
		t.Fatalf("stopped status manual map = %v, want streets-of-tarkov", got)
	}

	if err := app.ClearManualMapOverride(); err != nil {
		t.Fatalf("ClearManualMapOverride while stopped: %v", err)
	}
	data, err = os.ReadFile(filepath.Join(dataDir, "config.json"))
	if err != nil {
		t.Fatalf("read cleared config: %v", err)
	}
	if err := json.Unmarshal(data, &saved); err != nil {
		t.Fatalf("decode cleared config: %v", err)
	}
	if saved.ManualMapOverride != "" {
		t.Fatalf("saved manual map after clear = %q, want empty", saved.ManualMapOverride)
	}
}
