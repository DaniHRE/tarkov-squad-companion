package main

import (
	"context"
	"fmt"
	"github.com/DaniHRE/tarkov-squad-companion/internal/notice"
	"github.com/DaniHRE/tarkov-squad-companion/internal/updater"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
	"time"
)

// ===== AUTO-UPDATE METHODS =====

// initializeUpdater initializes the updater and background checker
func (a *App) initializeUpdater() {
	// Determine update channel
	channel := updater.ChannelStable
	if a.config.UpdateSettings.UpdateChannel == "beta" {
		channel = updater.ChannelBeta
	}

	// Create updater
	a.updater = updater.NewUpdater(a, channel)

	// Setup update event handlers
	a.setupUpdateEventHandlers()

	// Always create the background checker so SetAutoUpdateCheck works at runtime.
	// If auto-check is disabled in config, the checker is created but not started.
	checkInterval := time.Duration(a.config.UpdateSettings.CheckInterval) * time.Hour
	a.updateChecker = updater.NewBackgroundChecker(a.updater, a, checkInterval)

	a.updateChecker.OnUpdateFound(func(info *updater.UpdateInfo) {
		a.logInfo(fmt.Sprintf("Update available: %s", info.Version))
		a.emitEvent("update:available", info)
	})

	if a.config.UpdateSettings.EnableAutoCheck {
		a.updateChecker.Start()
		a.logDebug("Background update checker started")
	} else {
		a.updateChecker.SetEnabled(false)
		a.logDebug("Background update checker created (disabled)")
	}
}

// setupUpdateEventHandlers sets up event handlers from updater to forward to frontend
func (a *App) setupUpdateEventHandlers() {
	if a.updater == nil {
		return
	}

	// Forward updater events to Wails events
	a.updater.OnEvent("update:available", func(data interface{}) {
		if info, ok := data.(*updater.UpdateInfo); ok {
			a.rememberOfferedRelease(info)
		}
		a.emitEvent("update:available", data)
	})

	a.updater.OnEvent("update:downloading", func(data interface{}) {
		a.emitEvent("update:downloading", data)
	})

	a.updater.OnEvent("update:installing", func(data interface{}) {
		a.emitEvent("update:installing", data)
	})

	a.updater.OnEvent("update:ready", func(data interface{}) {
		a.emitEvent("update:ready", data)
	})
}

// CheckForUpdates checks for available updates
func (a *App) CheckForUpdates() (*updater.UpdateInfo, error) {
	if a.updater == nil {
		return nil, fmt.Errorf("updater not initialized")
	}

	a.logInfo("Checking for updates...")
	return a.updater.CheckForUpdates()
}

// DownloadUpdate downloads and installs an update
func (a *App) DownloadUpdate(version string) error {
	if a.updater == nil {
		return fmt.Errorf("updater not initialized")
	}

	a.logInfo(fmt.Sprintf("Downloading update: %s", version))
	return a.updater.DownloadAndInstall(version)
}

// initializeNotices starts the status-notice fetcher. Notices reach users
// without a release: edit notices/status.json on the repo's main branch and
// running apps pick the change up within the fetch interval.
func (a *App) initializeNotices() {
	fetcher := notice.NewFetcher(notice.NoticeURL, notice.DefaultInterval, a)
	fetcher.OnUpdate(func(active []notice.Notice) {
		a.emitEvent("notice:updated", a.filterDismissed(active))
	})
	a.noticeFetcher = fetcher
	fetcher.Start()
	a.logDebug("Notice fetcher started")
}

// filterDismissed removes notices the user has dismissed.
func (a *App) filterDismissed(notices []notice.Notice) []notice.Notice {
	if a.config == nil || len(a.config.DismissedNotices) == 0 {
		return notices
	}
	dismissed := make(map[string]bool, len(a.config.DismissedNotices))
	for _, id := range a.config.DismissedNotices {
		dismissed[id] = true
	}
	kept := make([]notice.Notice, 0, len(notices))
	for _, n := range notices {
		if !dismissed[n.ID] {
			kept = append(kept, n)
		}
	}
	return kept
}

// GetActiveNotices returns the currently visible status notices
func (a *App) GetActiveNotices() []notice.Notice {
	if a.noticeFetcher == nil {
		return []notice.Notice{}
	}
	return a.filterDismissed(a.noticeFetcher.Last())
}

// DismissNotice hides a notice for this user permanently (by ID, persisted)
func (a *App) DismissNotice(id string) error {
	if a.config == nil {
		return fmt.Errorf("config not loaded")
	}
	if id == "" {
		return fmt.Errorf("notice id is required")
	}
	for _, existing := range a.config.DismissedNotices {
		if existing == id {
			return nil // already dismissed
		}
	}
	a.config.DismissedNotices = append(a.config.DismissedNotices, id)
	if err := a.SaveConfig(a.config); err != nil {
		return fmt.Errorf("failed to persist dismissed notice: %w", err)
	}
	// Re-emit so the UI hides it immediately
	if a.noticeFetcher != nil {
		a.emitEvent("notice:updated", a.GetActiveNotices())
	}
	a.logInfo(fmt.Sprintf("Notice dismissed: %s", id))
	return nil
}

// GetUpdateStatus returns the current update status
func (a *App) GetUpdateStatus() map[string]interface{} {
	if a.updater == nil {
		return map[string]interface{}{
			"checking":        false,
			"downloading":     false,
			"installing":      false,
			"updateAvailable": false,
			"currentVersion":  updater.Version,
			"error":           "Updater not initialized",
		}
	}

	status := a.updater.GetStatus()
	return map[string]interface{}{
		"checking":         status.Checking,
		"downloading":      status.Downloading,
		"installing":       status.Installing,
		"updateAvailable":  status.UpdateAvailable,
		"currentVersion":   status.CurrentVersion,
		"latestVersion":    status.LatestVersion,
		"downloadProgress": status.DownloadProgress,
		"error":            status.Error,
		"lastChecked":      status.LastChecked,
	}
}

// SetUpdateChannel sets the update channel (stable or beta), persists the
// choice to config immediately, and rechecks the new channel right away so
// the user immediately sees what that channel offers.
func (a *App) SetUpdateChannel(channel string) error {
	if a.updater == nil {
		return fmt.Errorf("updater not initialized")
	}
	if a.config == nil {
		return fmt.Errorf("config not loaded")
	}

	var ch updater.UpdateChannel
	if channel == "beta" {
		ch = updater.ChannelBeta
	} else {
		channel = "stable"
		ch = updater.ChannelStable
	}

	a.updater.SetChannel(ch)
	a.config.UpdateSettings.UpdateChannel = channel
	if err := a.SaveConfig(a.config); err != nil {
		return fmt.Errorf("failed to persist update channel: %w", err)
	}

	a.logInfo(fmt.Sprintf("Update channel set to: %s", channel))
	if a.updateChecker != nil {
		a.updateChecker.CheckNow()
	}
	return nil
}

// ListBetaVersions returns published beta versions for the Settings picker
func (a *App) ListBetaVersions() ([]updater.VersionOption, error) {
	if a.updater == nil {
		return nil, fmt.Errorf("updater not initialized")
	}
	return a.updater.ListBetaVersions(context.Background())
}

// SetAutoUpdateCheck enables or disables automatic update checking
func (a *App) SetAutoUpdateCheck(enabled bool) error {
	if a.updateChecker == nil {
		return fmt.Errorf("update checker not initialized")
	}

	a.updateChecker.SetEnabled(enabled)
	if enabled && !a.updateChecker.IsRunning() {
		a.updateChecker.Start()
	}
	a.logInfo(fmt.Sprintf("Auto-update checking: %v", enabled))
	return nil
}

// OpenReleaseURL opens the GitHub releases page in the default browser
func (a *App) OpenReleaseURL() error {
	url := fmt.Sprintf("https://github.com/%s/%s/releases", updater.GitHubOwner, updater.GitHubRepo)
	wailsRuntime.BrowserOpenURL(a.ctx, url)
	a.logInfo("Opened GitHub releases page")
	return nil
}

// OpenURL opens an arbitrary URL in the default browser (used by notice links)
func (a *App) OpenURL(url string) error {
	if url == "" {
		return fmt.Errorf("url is required")
	}
	wailsRuntime.BrowserOpenURL(a.ctx, url)
	return nil
}

// RestartApplication restarts the application to apply updates
func (a *App) RestartApplication() error {
	if a.updater == nil {
		return fmt.Errorf("updater not initialized")
	}

	a.logInfo("Restarting application to apply update...")

	// Call the updater's restart method
	if err := a.updater.RestartApplication(); err != nil {
		a.logError(fmt.Sprintf("Failed to restart application: %v", err))
		return err
	}

	// Give the restart script a moment to launch
	time.Sleep(500 * time.Millisecond)

	// Exit the current application
	wailsRuntime.Quit(a.ctx)

	return nil
}
