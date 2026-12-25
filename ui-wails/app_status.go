package main

import (
	"encoding/json"
	"fmt"
	"github.com/DaniHRE/tarkov-squad-companion/internal/position"
)

// StatusMap is the stable map selector contract exposed to the renderer.
type StatusMap struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
}

type ScreenshotStatus struct {
	IsMonitoring   bool   `json:"isMonitoring"`
	Directory      string `json:"directory,omitempty"`
	ProcessedCount int    `json:"processedCount"`
	PendingCount   int    `json:"pendingCount"`
	WatcherActive  bool   `json:"watcherActive,omitempty"`
}

type WebsocketStatus struct {
	TotalReconnects     int    `json:"totalReconnects"`
	LastPingTime        string `json:"lastPingTime"`
	LastPingAgo         string `json:"lastPingAgo,omitempty"`
	ConnectionStartTime string `json:"connectionStartTime,omitempty"`
	ConnectionUptime    string `json:"connectionUptime"`
}

type QuestTrackingStatus struct {
	Enabled    bool `json:"enabled"`
	Configured bool `json:"configured"`
}

type IntegrationConfigStatus struct {
	ScreenshotDir           string `json:"screenshotDir"`
	RemoteIDPresent         bool   `json:"remoteIdPresent"`
	QuestTrackingEnabled    bool   `json:"questTrackingEnabled"`
	QuestTrackingConfigured bool   `json:"questTrackingConfigured"`
}

// AppStatus is the typed Wails contract shared with the React renderer.
type AppStatus struct {
	IsRunning            bool                     `json:"isRunning"`
	IsConfigured         bool                     `json:"isConfigured"`
	ManualMapOverride    string                   `json:"manualMapOverride"`
	HasScreenshotDir     bool                     `json:"hasScreenshotDir"`
	HasLogsDir           bool                     `json:"hasLogsDir"`
	Initialized          bool                     `json:"initialized"`
	Connected            bool                     `json:"connected"`
	Monitoring           bool                     `json:"monitoring"`
	CurrentMap           string                   `json:"currentMap"`
	CurrentNormalizedMap string                   `json:"currentNormalizedMap"`
	AvailableMaps        []StatusMap              `json:"availableMaps"`
	LastPosition         *position.PositionData   `json:"lastPosition"`
	LastUpdate           string                   `json:"lastUpdate"`
	Screenshot           ScreenshotStatus         `json:"screenshot"`
	Websocket            WebsocketStatus          `json:"websocket"`
	QuestTracking        QuestTrackingStatus      `json:"questTracking"`
	Config               *IntegrationConfigStatus `json:"config,omitempty"`
}

// GetStatus returns a typed snapshot of the current integration status.
func (a *App) GetStatus() AppStatus {
	a.stateMutex.RLock()
	defer a.stateMutex.RUnlock()

	status := AppStatus{
		IsRunning:         a.isRunning,
		IsConfigured:      a.config.RemoteID != "" && a.config.RemoteID != "your_remote_id_here",
		ManualMapOverride: a.config.ManualMapOverride,
		HasScreenshotDir:  a.config.ScreenshotDir != "",
		HasLogsDir:        a.config.LogsDir != "",
		AvailableMaps:     []StatusMap{},
		LastUpdate:        "Never",
		QuestTracking: QuestTrackingStatus{
			Enabled:    a.config.EnableQuestTracking,
			Configured: a.config.TarkovTrackerToken != "",
		},
	}
	if !a.isRunning || a.integration == nil {
		return status
	}

	// Convert the integration snapshot once at the Wails boundary so the renderer
	// receives a stable typed contract while service composition stays internal.
	raw, err := json.Marshal(a.integration.GetStatus())
	if err != nil {
		a.logError(fmt.Sprintf("Could not encode integration status snapshot: %v", err))
		return status
	}
	var active AppStatus
	if err := json.Unmarshal(raw, &active); err != nil {
		a.logError(fmt.Sprintf("Could not decode integration status snapshot: %v", err))
		return status
	}
	active.IsRunning = status.IsRunning
	active.IsConfigured = status.IsConfigured
	active.HasScreenshotDir = status.HasScreenshotDir
	active.HasLogsDir = status.HasLogsDir
	if active.ManualMapOverride == "" {
		active.ManualMapOverride = status.ManualMapOverride
	}
	if active.QuestTracking == (QuestTrackingStatus{}) {
		active.QuestTracking = status.QuestTracking
	}
	return active
}
