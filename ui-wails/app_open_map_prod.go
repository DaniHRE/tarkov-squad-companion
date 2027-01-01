//go:build !dev

package main

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
)

// OpenMapWindow launches the production map window as a separate process.
func (a *App) OpenMapWindow() error {
	return a.openMapWindow()
}

func (a *App) openMapWindow() error {
	exe, err := os.Executable()
	if err != nil {
		a.logWarning("Could not resolve executable path, falling back to browser")
		return a.openTarkovDevMap()
	}

	cmd := exec.Command(exe, mapWindowArgs(a.config.RemoteID, a.GetStatus(), a.config.ShowMapPreferencesButton)...)
	cmd.Env = productionMapWindowEnvironment(os.Environ())
	started, err := a.startMapWindowProcess(cmd)
	if err != nil {
		a.logError(fmt.Sprintf("Failed to spawn map window: %v", err))
		return a.openTarkovDevMap()
	}
	if !started {
		if err := showMapWindow(a.mapWindowPID()); err != nil {
			a.logWarning(fmt.Sprintf("Could not restore map window: %v", err))
			return err
		}
	}
	return nil
}

func (a *App) mapWindowPID() uint32 {
	a.mapWindowMu.Lock()
	defer a.mapWindowMu.Unlock()
	if a.mapWindowCmd == nil || a.mapWindowCmd.Process == nil {
		return 0
	}
	return uint32(a.mapWindowCmd.Process.Pid)
}

func mapWindowArgs(remoteID string, status AppStatus, showMapPreferences bool) []string {
	args := []string{"--map-window"}
	if showMapPreferences {
		args = append(args, "--show-map-preferences")
	}
	if remoteID != "" && remoteID != "your_remote_id_here" {
		args = append(args, "--remote-id="+remoteID)
	}
	mapName := status.ManualMapOverride
	if mapName == "" {
		mapName = status.CurrentNormalizedMap
	}
	if mapName == "" {
		mapName = status.CurrentMap
	}
	if mapName != "" {
		args = append(args, "--map-name="+mapName)
	}
	return args
}

func productionMapWindowEnvironment(environment []string) []string {
	filtered := make([]string, 0, len(environment))
	for _, entry := range environment {
		if !strings.HasPrefix(entry, "WAILS_VITE_DEV_SERVER") {
			filtered = append(filtered, entry)
		}
	}
	return filtered
}

// startMapWindowProcess admits only one live child. The child wait loop clears
// the slot and records its exit so later clicks can open the map again.
func (a *App) startMapWindowProcess(cmd *exec.Cmd) (bool, error) {
	a.mapWindowMu.Lock()
	if a.mapWindowCmd != nil {
		a.mapWindowMu.Unlock()
		a.logInfo("Map window is already open")
		return false, nil
	}
	if err := cmd.Start(); err != nil {
		a.mapWindowMu.Unlock()
		return false, err
	}
	a.mapWindowCmd = cmd
	a.mapWindowMu.Unlock()

	go func() {
		err := cmd.Wait()
		a.mapWindowMu.Lock()
		wasCurrent := a.mapWindowCmd == cmd
		if wasCurrent {
			a.mapWindowCmd = nil
		}
		a.mapWindowMu.Unlock()
		if wasCurrent {
			if err != nil {
				a.logWarning(fmt.Sprintf("Map window process exited with error: %v", err))
			} else {
				a.logInfo("Map window closed")
			}
		}
	}()

	a.logInfo("Opened map window")
	return true, nil
}
