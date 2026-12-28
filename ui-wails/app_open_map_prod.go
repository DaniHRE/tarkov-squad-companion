//go:build !dev

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// OpenMapWindow launches the production map window as a separate process.
func (a *App) OpenMapWindow() error {
	a.mapWindowToggleMu.Lock()
	defer a.mapWindowToggleMu.Unlock()
	return a.openMapWindow()
}

// ToggleMapWindow opens or closes only the large map viewer.
func (a *App) ToggleMapWindow() error {
	a.mapWindowToggleMu.Lock()
	defer a.mapWindowToggleMu.Unlock()
	closed, closeErr := a.closeMapWindow()
	if closeErr != nil {
		return closeErr
	}
	if closed {
		return nil
	}
	return a.openMapWindow()
}

func (a *App) openMapWindow() error {
	exe, err := os.Executable()
	if err != nil {
		a.logWarning("Could not resolve executable path, falling back to browser")
		return a.openTarkovDevMap()
	}

	cmd := exec.Command(exe, mapWindowArgs(a.config.RemoteID, a.GetStatus())...)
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

func (a *App) closeMapWindow() (bool, error) {
	pid := a.mapWindowPID()
	if pid == 0 {
		return false, nil
	}
	if err := closeMapWindow(pid); err != nil {
		return true, fmt.Errorf("could not close map window: %w", err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if a.mapWindowPID() == 0 {
			return true, nil
		}
		time.Sleep(20 * time.Millisecond)
	}
	return true, fmt.Errorf("map window did not close after WM_CLOSE")
}

func (a *App) handleGlobalMapM(foregroundPID uint32, foregroundImage string) {
	if shouldHandleGlobalMapM(foregroundPID, foregroundImage) {
		if err := a.ToggleMapWindow(); err != nil {
			a.logWarning(fmt.Sprintf("Map shortcut failed: %v", err))
		}
	}
}

func shouldHandleGlobalMapM(foregroundPID uint32, foregroundImage string) bool {
	return foregroundPID != 0 && strings.EqualFold(filepath.Base(foregroundImage), "escapefromtarkov.exe")
}

func mapWindowArgs(remoteID string, status AppStatus) []string {
	args := []string{"--map-window"}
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
