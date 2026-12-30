package main

import (
	"os"
	"strings"
)

// StartupDirectoryCheck describes a configured local folder without exposing
// filesystem APIs to the renderer.
type StartupDirectoryCheck struct {
	Path  string `json:"path"`
	State string `json:"state"`
}

// StartupPathChecks is the result of validating the folders used by tracking.
type StartupPathChecks struct {
	Screenshots StartupDirectoryCheck `json:"screenshots"`
	Logs        StartupDirectoryCheck `json:"logs"`
}

// CheckStartupPaths checks configured screenshot and log folders for existence,
// directory type, and read access. Missing folders do not prevent app startup.
func (a *App) CheckStartupPaths() StartupPathChecks {
	a.stateMutex.RLock()
	var screenshotsPath, logsPath string
	if a.config != nil {
		screenshotsPath = a.config.ScreenshotDir
		logsPath = a.config.LogsDir
	}
	a.stateMutex.RUnlock()

	return StartupPathChecks{
		Screenshots: checkStartupDirectory(screenshotsPath),
		Logs:        checkStartupDirectory(logsPath),
	}
}

func checkStartupDirectory(path string) StartupDirectoryCheck {
	path = strings.TrimSpace(path)
	if path == "" {
		return StartupDirectoryCheck{State: "not_configured"}
	}

	result := StartupDirectoryCheck{Path: path}
	info, err := os.Stat(path)
	if os.IsNotExist(err) {
		result.State = "missing"
		return result
	}
	if err != nil {
		result.State = "unavailable"
		return result
	}
	if !info.IsDir() {
		result.State = "not_directory"
		return result
	}
	if _, err := os.ReadDir(path); err != nil {
		result.State = "unreadable"
		return result
	}
	result.State = "ready"
	return result
}
