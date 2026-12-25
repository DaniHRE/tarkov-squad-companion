package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/DaniHRE/tarkov-squad-companion/internal/config"
	"github.com/DaniHRE/tarkov-squad-companion/internal/game"
	"github.com/DaniHRE/tarkov-squad-companion/internal/integration"
	"github.com/DaniHRE/tarkov-squad-companion/internal/notice"
	"github.com/DaniHRE/tarkov-squad-companion/internal/overlay"
	"github.com/DaniHRE/tarkov-squad-companion/internal/position"
	"github.com/DaniHRE/tarkov-squad-companion/internal/tracker"
	"github.com/DaniHRE/tarkov-squad-companion/internal/updater"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct holds the application state
type App struct {
	ctx                    context.Context
	integration            *integration.Integration
	config                 *config.Config
	logger                 *Logger
	updater                *updater.Updater
	releaseNotes           *updater.ReleaseNotes
	updateChecker          *updater.BackgroundChecker
	noticeFetcher          *notice.Fetcher
	overlayServer          *overlay.Server
	stateMutex             sync.RWMutex
	integrationLifecycleMu sync.Mutex
	isRunning              bool
	dataDir                string    // AppData directory for config/logs
	mapWindowCmd           *exec.Cmd // Tracks the spawned map window process to prevent duplicates
	mapWindowMu            sync.Mutex
}

// Logger maintains an in-memory log buffer
type Logger struct {
	entries    []LogEntry
	mutex      sync.RWMutex
	maxEntries int
}

// LogEntry represents a single log message
type LogEntry struct {
	Timestamp string `json:"timestamp"`
	Level     string `json:"level"`
	Message   string `json:"message"`
}

// NewLogger creates a new in-memory logger
func NewLogger(maxEntries int) *Logger {
	return &Logger{
		entries:    make([]LogEntry, 0),
		maxEntries: maxEntries,
	}
}

// Add adds a log entry
func (l *Logger) Add(level, message string) {
	l.mutex.Lock()
	defer l.mutex.Unlock()

	entry := LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     level,
		Message:   message,
	}

	l.entries = append(l.entries, entry)

	// Keep only the last N entries
	if len(l.entries) > l.maxEntries {
		l.entries = l.entries[len(l.entries)-l.maxEntries:]
	}
}

// GetAll returns all log entries
func (l *Logger) GetAll() []LogEntry {
	l.mutex.RLock()
	defer l.mutex.RUnlock()

	// Return a copy
	result := make([]LogEntry, len(l.entries))
	copy(result, l.entries)
	return result
}

// Clear removes all log entries
func (l *Logger) Clear() {
	l.mutex.Lock()
	defer l.mutex.Unlock()
	l.entries = make([]LogEntry, 0)
}

// Info logs an info message
func (l *Logger) Info(msg string) {
	l.Add("INFO", msg)
}

// Debug logs a debug message
func (l *Logger) Debug(msg string) {
	l.Add("DEBUG", msg)
}

// Warning logs a warning message
func (l *Logger) Warning(msg string) {
	l.Add("WARNING", msg)
}

// Error logs an error message
func (l *Logger) Error(msg string) {
	l.Add("ERROR", msg)
}

// NewApp creates a new App application struct.
// dataDir is the directory for config.json and logs (typically %AppData%/TarkovSquadCompanion).
func NewApp(dataDir string) *App {
	return &App{
		logger:       NewLogger(500), // Keep last 500 log entries
		dataDir:      dataDir,
		releaseNotes: updater.NewReleaseNotes(updater.NewReleaseClient(updater.GitHubOwner, updater.GitHubRepo), dataDir, updater.Version),
	}
}

// configFilePath returns the full path to config.json inside the data directory.
func (a *App) configFilePath() string {
	if a.dataDir == "" {
		return "config.json"
	}
	return filepath.Join(a.dataDir, "config.json")
}

// generateRemoteID creates a random 4-character alphanumeric ID,
// matching the format tarkov.dev uses (makeID(4)).
func generateRemoteID() string {
	const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	b := make([]byte, 4)
	for i := range b {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		b[i] = chars[n.Int64()]
	}
	return string(b)
}

// shortID safely truncates an ID for logging.
func shortID(id string) string {
	if len(id) <= 8 {
		return id
	}
	return id[:8]
}

// startup is called when the app starts
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.logInfo("Application started")
	if a.dataDir != "" {
		a.logInfo(fmt.Sprintf("Data directory: %s", a.dataDir))
		// Remove the obsolete local Supabase Auth session when upgrading from
		// a build that included party/social features.
		if err := os.Remove(filepath.Join(a.dataDir, "supabase-session.dat")); err != nil && !os.IsNotExist(err) {
			a.logWarning(fmt.Sprintf("Could not remove obsolete account session file: %v", err))
		}
	}

	// Load configuration
	cfg, err := config.LoadConfig(a.configFilePath())
	if err != nil {
		a.logError(fmt.Sprintf("Failed to load configuration: %v", err))
		// Create default config
		cfg = a.createDefaultConfig()
	} else {
		a.logInfo("Configuration loaded successfully")
	}
	a.config = cfg

	// Auto-generate a Remote ID on first boot so the map works immediately
	if a.config.RemoteID == "" || a.config.RemoteID == "your_remote_id_here" {
		a.config.RemoteID = generateRemoteID()
		a.logInfo(fmt.Sprintf("Generated Remote ID: %s", a.config.RemoteID))
		if err := a.SaveConfig(a.config); err != nil {
			a.logError(fmt.Sprintf("Failed to save generated Remote ID: %v", err))
		}
	}

	// Initialize updater
	a.initializeUpdater()

	// Start overlay server
	a.overlayServer = overlay.NewServer(44444, a.logger)
	a.overlayServer.SetSelfRemoteID(a.config.RemoteID)
	if err := a.overlayServer.Start(); err != nil {
		a.logError(fmt.Sprintf("Failed to start overlay server: %v", err))
	}
	// When the map window reports a session ID, update the config automatically
	a.overlayServer.OnRemoteIDCaptured(func(remoteID string) {
		a.stateMutex.Lock()
		old := a.config.RemoteID
		a.config.RemoteID = remoteID
		a.stateMutex.Unlock()

		if old != remoteID {
			a.logInfo(fmt.Sprintf("Remote ID updated from map: %s", remoteID))
			// Persist to disk
			if err := a.SaveConfig(a.config); err != nil {
				a.logError(fmt.Sprintf("Failed to save captured Remote ID: %v", err))
			}
			a.emitEvent("config:remoteIdUpdated", remoteID)
		}
	})

	// Auto-start only after the setup wizard has finished. LoadConfig no
	// longer fails on a missing Remote ID, so a generated ID plus omitted
	// autoConnect must not start integration during first-run setup.
	if a.config.ShouldAutoStart() {
		a.logInfo("Auto-connect enabled, starting integration...")
		if err := a.StartIntegration(); err != nil {
			a.logError(fmt.Sprintf("Failed to auto-start integration: %v", err))
		}
	}
}

// shutdown is called when the app is closing
func (a *App) shutdown(ctx context.Context) {
	a.logInfo("Application shutting down")
	if a.noticeFetcher != nil {
		a.noticeFetcher.Stop()
	}
	a.stateMutex.RLock()
	running := a.isRunning
	a.stateMutex.RUnlock()
	if running {
		a.StopIntegration()
	}
	if a.updateChecker != nil {
		a.updateChecker.Stop()
	}
	if a.overlayServer != nil {
		a.overlayServer.Stop()
	}
	// Kill any spawned map window process
	a.mapWindowMu.Lock()
	if a.mapWindowCmd != nil && a.mapWindowCmd.Process != nil {
		a.mapWindowCmd.Process.Kill()
		a.mapWindowCmd = nil
	}
	a.mapWindowMu.Unlock()
}

// domReady is called after the front-end dom has been loaded
func (a *App) domReady(ctx context.Context) {
	// Optional: Perform any post-load initialization
}

// beforeClose is called before the application terminates
func (a *App) beforeClose(ctx context.Context) (prevent bool) {
	// Return false to allow close, true to prevent
	return false
}

// createDefaultConfig creates a default configuration
func (a *App) createDefaultConfig() *config.Config {
	return config.DefaultConfig()
}

// ===== CONFIGURATION METHODS =====

// GetConfig returns the current configuration
func (a *App) GetConfig() *config.Config {
	a.stateMutex.RLock()
	defer a.stateMutex.RUnlock()
	return a.config
}

// GetDataDir returns the application data directory path (for display in Settings/About).
func (a *App) GetDataDir() string {
	if a.dataDir == "" {
		return "." // CWD fallback
	}
	return a.dataDir
}

// SaveConfig saves the configuration to disk
func (a *App) SaveConfig(cfg *config.Config) error {
	a.stateMutex.Lock()
	a.config = cfg
	a.stateMutex.Unlock()
	if a.overlayServer != nil {
		a.overlayServer.SetSelfRemoteID(cfg.RemoteID)
	}

	// Save configuration to config.json in the data directory
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		a.logError(fmt.Sprintf("Failed to marshal configuration: %v", err))
		return err
	}

	cfgPath := a.configFilePath()
	if err := os.WriteFile(cfgPath, data, 0644); err != nil {
		a.logError(fmt.Sprintf("Failed to write config file: %v", err))
		return err
	}

	a.logInfo("Configuration saved successfully")

	return nil
}

// GetDefaultScreenshotDir attempts to find the default screenshot directory
func (a *App) GetDefaultScreenshotDir() (string, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}

	if runtime.GOOS == "windows" {
		paths := []string{
			filepath.Join(homeDir, "Documents", "Escape from Tarkov", "Screenshots"),
			filepath.Join(homeDir, "Pictures", "Escape from Tarkov"),
		}

		for _, path := range paths {
			if _, err := os.Stat(path); err == nil {
				return path, nil
			}
		}
		return paths[0], nil
	}

	return filepath.Join(homeDir, "Documents", "Escape from Tarkov", "Screenshots"), nil
}

// GetDefaultLogsDir attempts to find the default logs directory
func (a *App) GetDefaultLogsDir() (string, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}

	if runtime.GOOS == "windows" {
		// Try to find the game installation directory using multiple methods

		// Method 1: Parse BSG Launcher logs for gamesRootDir setting
		if logsDir := a.findLogsFromLauncherSettings(homeDir); logsDir != "" {
			return logsDir, nil
		}

		// Method 2: Search common installation paths
		commonPaths := []string{
			// Common custom installation roots
			"C:\\Tarkov\\Logs",
			"D:\\Tarkov\\Logs",
			"E:\\Tarkov\\Logs",
			"C:\\Games\\Tarkov\\Logs",
			"D:\\Games\\Tarkov\\Logs",
			"C:\\Games\\EscapeFromTarkov\\Logs",
			"D:\\Games\\EscapeFromTarkov\\Logs",
			// BSG default installation paths
			"C:\\Battlestate Games\\EFT\\Logs",
			"D:\\Battlestate Games\\EFT\\Logs",
			"C:\\Battlestate Games\\EFT (live)\\Logs",
			"D:\\Battlestate Games\\EFT (live)\\Logs",
			// Program Files paths (less common)
			"C:\\Program Files\\Escape From Tarkov\\Logs",
			"C:\\Program Files (x86)\\Escape From Tarkov\\Logs",
		}

		for _, path := range commonPaths {
			if _, err := os.Stat(path); err == nil {
				return path, nil
			}
		}

		// Method 3: Search drive roots for Tarkov installations
		if logsDir := a.searchDrivesForTarkovLogs(); logsDir != "" {
			return logsDir, nil
		}

		// Fallback: Return empty string to indicate auto-detect failed
		// User will need to manually browse
		return "", nil
	}

	return filepath.Join(homeDir, ".config", "EscapeFromTarkov", "Logs"), nil
}

// findLogsFromLauncherSettings parses BSG Launcher logs to find gamesRootDir
func (a *App) findLogsFromLauncherSettings(homeDir string) string {
	localAppData := os.Getenv("LOCALAPPDATA")
	if localAppData == "" {
		localAppData = filepath.Join(homeDir, "AppData", "Local")
	}

	launcherLogsDir := filepath.Join(localAppData, "Battlestate Games", "BsgLauncher", "Logs")

	// Find the most recent launcher log file
	entries, err := os.ReadDir(launcherLogsDir)
	if err != nil {
		return ""
	}

	var newestLog string
	var newestTime time.Time

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasPrefix(entry.Name(), "BSG_Launcher_") {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		if info.ModTime().After(newestTime) {
			newestTime = info.ModTime()
			newestLog = filepath.Join(launcherLogsDir, entry.Name())
		}
	}

	if newestLog == "" {
		return ""
	}

	// Read and parse the log file for gamesRootDir
	content, err := os.ReadFile(newestLog)
	if err != nil {
		return ""
	}

	// Look for gamesRootDir in the settings JSON
	// Pattern: "gamesRootDir":"C:\\Battlestate Games"
	contentStr := string(content)
	gamesRootDirPrefix := `"gamesRootDir":"`
	idx := strings.Index(contentStr, gamesRootDirPrefix)
	if idx == -1 {
		return ""
	}

	// Extract the path
	start := idx + len(gamesRootDirPrefix)
	end := strings.Index(contentStr[start:], `"`)
	if end == -1 {
		return ""
	}

	gamesRootDir := contentStr[start : start+end]
	// Unescape the path (JSON escapes backslashes)
	gamesRootDir = strings.ReplaceAll(gamesRootDir, `\\`, `\`)

	// Check for EFT installation in the games root
	possiblePaths := []string{
		filepath.Join(gamesRootDir, "EFT", "Logs"),
		filepath.Join(gamesRootDir, "EFT (live)", "Logs"),
		filepath.Join(gamesRootDir, "Escape From Tarkov", "Logs"),
	}

	for _, path := range possiblePaths {
		if _, err := os.Stat(path); err == nil {
			return path
		}
	}

	return ""
}

// searchDrivesForTarkovLogs searches common drive letters for Tarkov installations
func (a *App) searchDrivesForTarkovLogs() string {
	drives := []string{"C:", "D:", "E:", "F:", "G:"}

	for _, drive := range drives {
		// Check if drive exists
		if _, err := os.Stat(drive + "\\"); err != nil {
			continue
		}

		// Search for common Tarkov folder names at drive root
		tarkovNames := []string{"Tarkov", "EFT", "EscapeFromTarkov", "Escape From Tarkov"}
		for _, name := range tarkovNames {
			logsPath := filepath.Join(drive+"\\", name, "Logs")
			if _, err := os.Stat(logsPath); err == nil {
				// Verify it's actually Tarkov logs by checking for log files
				entries, err := os.ReadDir(logsPath)
				if err == nil && len(entries) > 0 {
					return logsPath
				}
			}
		}

		// Also check Battlestate Games folder on each drive
		bsgPath := filepath.Join(drive+"\\", "Battlestate Games")
		if _, err := os.Stat(bsgPath); err == nil {
			eftPaths := []string{
				filepath.Join(bsgPath, "EFT", "Logs"),
				filepath.Join(bsgPath, "EFT (live)", "Logs"),
			}
			for _, path := range eftPaths {
				if _, err := os.Stat(path); err == nil {
					return path
				}
			}
		}
	}

	return ""
}

// ===== INTEGRATION CONTROL METHODS =====

// StartIntegration initializes and starts the integration
func (a *App) StartIntegration() error {
	a.integrationLifecycleMu.Lock()
	defer a.integrationLifecycleMu.Unlock()

	a.stateMutex.RLock()
	if a.isRunning {
		a.stateMutex.RUnlock()
		return fmt.Errorf("integration is already running")
	}
	if a.config == nil {
		a.stateMutex.RUnlock()
		return fmt.Errorf("application configuration is not loaded")
	}
	cfg := *a.config
	a.stateMutex.RUnlock()

	a.logInfo("Integration lifecycle: stopped -> starting")

	// Validate configuration
	if cfg.RemoteID == "" || cfg.RemoteID == "your_remote_id_here" {
		return fmt.Errorf("remote ID not configured")
	}

	if cfg.ScreenshotDir == "" {
		return fmt.Errorf("screenshot directory not configured")
	}

	a.logInfo("Starting integration...")

	// Create integration instance (pass App as logger since it implements logger.Logger interface)
	candidate := integration.New(&cfg, a)

	// Pass overlay server to integration if it exists
	if a.overlayServer != nil {
		candidate.SetOverlayServer(a.overlayServer)
	}

	// Setup event handlers to emit events to frontend
	a.setupIntegrationEventHandlers(candidate)

	// Initialize integration
	if err := candidate.Initialize(); err != nil {
		a.logError(fmt.Sprintf("Failed to initialize integration: %v", err))
		if cleanupErr := candidate.Shutdown(); cleanupErr != nil {
			a.logError(fmt.Sprintf("Failed to clean up partial integration: %v", cleanupErr))
		}
		a.logWarning("Integration lifecycle: startup rolled back; state=stopped")
		return err
	}

	a.stateMutex.Lock()
	a.integration = candidate
	a.isRunning = true
	a.stateMutex.Unlock()
	a.logInfo("Integration lifecycle: starting -> running")
	a.logInfo("Integration started successfully")
	a.emitEvent("integration:started", nil)

	return nil
}

// StopIntegration stops the integration
func (a *App) StopIntegration() error {
	a.integrationLifecycleMu.Lock()
	defer a.integrationLifecycleMu.Unlock()

	a.stateMutex.RLock()
	if !a.isRunning {
		a.stateMutex.RUnlock()
		return fmt.Errorf("integration is not running")
	}
	current := a.integration
	a.stateMutex.RUnlock()

	a.logInfo("Integration lifecycle: running -> stopping")
	a.logInfo("Stopping integration...")

	if current != nil {
		if err := current.Shutdown(); err != nil {
			a.logError(fmt.Sprintf("Error during shutdown: %v", err))
		}
	}

	a.stateMutex.Lock()
	a.integration = nil
	a.isRunning = false
	a.stateMutex.Unlock()
	a.logInfo("Integration lifecycle: stopping -> stopped")
	a.logInfo("Integration stopped")
	a.emitEvent("integration:stopped", nil)

	return nil
}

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

// IsRunning returns whether the integration is currently running
func (a *App) IsRunning() bool {
	a.stateMutex.RLock()
	defer a.stateMutex.RUnlock()
	return a.isRunning
}

// ===== FILESYSTEM PICKER METHODS =====

// SelectScreenshotDirectory opens a directory picker for screenshot directory
func (a *App) SelectScreenshotDirectory() (string, error) {
	options := wailsRuntime.OpenDialogOptions{
		Title: "Select Screenshot Directory",
	}

	// Set default directory if configured
	if a.config.ScreenshotDir != "" {
		options.DefaultDirectory = a.config.ScreenshotDir
	}

	dir, err := wailsRuntime.OpenDirectoryDialog(a.ctx, options)
	if err != nil {
		return "", err
	}

	return dir, nil
}

// SelectLogsDirectory opens a directory picker for logs directory
func (a *App) SelectLogsDirectory() (string, error) {
	options := wailsRuntime.OpenDialogOptions{
		Title: "Select Logs Directory",
	}

	// Set default directory if configured
	if a.config.LogsDir != "" {
		options.DefaultDirectory = a.config.LogsDir
	}

	dir, err := wailsRuntime.OpenDirectoryDialog(a.ctx, options)
	if err != nil {
		return "", err
	}

	return dir, nil
}

// ===== MAP METHODS =====

// GetAvailableMaps returns the list of maps offered by the manual selector.
//
// The list itself lives in internal/game, derived from the map resolver, so the
// selector cannot offer something the resolver and the tarkov.dev allowlist
// would reject. This binding is only the adapter to the frontend's shape.
func (a *App) GetAvailableMaps() []map[string]string {
	selectable := game.NewMapResolver().GetSelectableMaps()

	maps := make([]map[string]string, 0, len(selectable))
	for _, m := range selectable {
		maps = append(maps, map[string]string{
			"id":          m.NormalizedName,
			"displayName": m.DisplayName,
		})
	}

	return maps
}

// SetManualMapOverride sets a manual map override
func (a *App) SetManualMapOverride(mapName string) error {
	normalized := game.NewMapResolver().GetNormalizedName(mapName)
	if normalized == "" {
		return fmt.Errorf("unknown map: %s", mapName)
	}

	a.stateMutex.Lock()
	a.config.ManualMapOverride = normalized
	cfg := a.config
	if a.integration != nil {
		a.integration.SetManualMapOverride(normalized)
	}
	a.stateMutex.Unlock()

	if err := a.SaveConfig(cfg); err != nil {
		return err
	}
	if a.overlayServer != nil {
		a.overlayServer.SetCurrentMap(normalized)
	}
	a.logInfo(fmt.Sprintf("Manual map override saved: %s", normalized))
	a.emitEvent("map:manualOverride", map[string]string{"map": normalized})

	return nil
}

// ClearManualMapOverride clears the manual map override
func (a *App) ClearManualMapOverride() error {
	a.stateMutex.Lock()
	a.config.ManualMapOverride = ""
	cfg := a.config
	if a.integration != nil {
		a.integration.SetManualMapOverride("")
	}
	a.stateMutex.Unlock()

	if err := a.SaveConfig(cfg); err != nil {
		return err
	}
	if a.overlayServer != nil {
		currentMap := ""
		if a.integration != nil {
			if status := a.integration.GetStatus(); status != nil {
				currentMap, _ = status["currentNormalizedMap"].(string)
			}
		}
		a.overlayServer.SetCurrentMap(currentMap)
	}
	a.logDebug("Manual map override cleared")
	a.emitEvent("map:manualOverride", map[string]string{"map": ""})

	return nil
}

// InjectPosition allows manual injection of position updates for testing
func (a *App) InjectPosition(x, y, z, rotation float64, mapName string) error {
	a.stateMutex.RLock()
	defer a.stateMutex.RUnlock()

	if !a.isRunning || a.integration == nil {
		return fmt.Errorf("integration is not running")
	}

	a.logInfo(fmt.Sprintf("💉 Injecting position: %.2f, %.2f, %.2f on %s", x, y, z, mapName))

	// Create position data
	pos := &position.PositionData{
		X:        x,
		Y:        y,
		Z:        z,
		Rotation: rotation,
		Map:      mapName,
	}

	return a.integration.InjectPosition(pos)
}

// ===== QUEST TRACKING METHODS =====

// ValidateQuestToken validates the TarkovTracker token
func (a *App) ValidateQuestToken() error {
	if a.config.TarkovTrackerToken == "" {
		return fmt.Errorf("no token configured")
	}

	client := tracker.NewClient(tracker.Config{
		BaseURL: a.config.TarkovTrackerURL,
		Token:   a.config.TarkovTrackerToken,
	})
	defer client.Close()

	isValid, err := client.IsValidToken()
	if err != nil {
		a.logError(fmt.Sprintf("Token validation failed: %v", err))
		return err
	}

	if !isValid {
		a.logError("Token is invalid")
		return fmt.Errorf("token is invalid")
	}

	a.logInfo("TarkovTracker token validated successfully")
	return nil
}

// GetQuestProgress retrieves user quest progress from TarkovTracker
func (a *App) GetQuestProgress() (interface{}, error) {
	if a.config.TarkovTrackerToken == "" {
		return nil, fmt.Errorf("no token configured")
	}

	client := tracker.NewClient(tracker.Config{
		BaseURL: a.config.TarkovTrackerURL,
		Token:   a.config.TarkovTrackerToken,
	})
	defer client.Close()

	// Get gameMode from config, default to PvE if not set
	gameMode := a.config.TarkovTrackerGameMode
	if gameMode == "" {
		gameMode = "pve"
	}

	a.logDebug(fmt.Sprintf("Fetching quest progress for game mode: %s", gameMode))
	progress, err := client.GetProgress(gameMode)
	if err != nil {
		a.logError(fmt.Sprintf("Failed to fetch quest progress: %v", err))
		return nil, err
	}

	// Log quest stats for debugging
	totalTasks := len(progress.Data.TasksProgress)
	validTasks := 0
	completedTasks := 0
	inProgressTasks := 0
	failedTasks := 0

	for _, task := range progress.Data.TasksProgress {
		if !task.Invalid {
			validTasks++
			if task.Complete && !task.Failed {
				completedTasks++
			} else if !task.Complete && !task.Failed {
				inProgressTasks++
			}
			if task.Failed {
				failedTasks++
			}
		}
	}

	a.logDebug(fmt.Sprintf("Quest stats for %s mode: Total=%d, Valid=%d, Completed=%d, InProgress=%d, Failed=%d",
		gameMode, totalTasks, validTasks, completedTasks, inProgressTasks, failedTasks))

	return progress, nil
}

// ===== LOGGING METHODS =====

// GetLogs returns all log entries
func (a *App) GetLogs() []LogEntry {
	return a.logger.GetAll()
}

// GetLogStats returns log statistics
func (a *App) GetLogStats() map[string]int {
	entries := a.logger.GetAll()
	stats := map[string]int{
		"total":   len(entries),
		"info":    0,
		"warning": 0,
		"error":   0,
		"debug":   0,
	}

	for _, entry := range entries {
		switch strings.ToLower(entry.Level) {
		case "info":
			stats["info"]++
		case "warning":
			stats["warning"]++
		case "error":
			stats["error"]++
		case "debug":
			stats["debug"]++
		}
	}

	return stats
}

// ClearLogs clears all log entries
func (a *App) ClearLogs() {
	a.logger.Clear()
	a.logInfo("Logs cleared")
}

// ExportLogs exports logs to a file
func (a *App) ExportLogs() (string, error) {
	entries := a.logger.GetAll()

	// Create logs directory inside the data directory
	logsDir := "logs"
	if a.dataDir != "" {
		logsDir = filepath.Join(a.dataDir, "logs")
	}
	if err := os.MkdirAll(logsDir, 0755); err != nil {
		return "", err
	}

	// Generate filename with timestamp
	filename := fmt.Sprintf("tarkov-map-sync-%s.log", time.Now().Format("2006-01-02-150405"))
	filepath := filepath.Join(logsDir, filename)

	// Write logs to file
	var sb strings.Builder
	for _, entry := range entries {
		sb.WriteString(fmt.Sprintf("[%s] [%s] %s\n", entry.Timestamp, entry.Level, entry.Message))
	}

	if err := os.WriteFile(filepath, []byte(sb.String()), 0644); err != nil {
		return "", err
	}

	a.logInfo(fmt.Sprintf("Logs exported to: %s", filepath))
	return filepath, nil
}

// ===== UTILITY METHODS =====

// openTarkovDevMap opens tarkov.dev in the system browser on the current map with the Remote ID.
// Used by both the dev-mode OpenMapWindow and as a fallback in production.
func (a *App) openTarkovDevMap() error {
	url := "https://tarkov.dev"
	if a.config.RemoteID != "" && a.config.RemoteID != "your_remote_id_here" {
		status := a.GetStatus()
		mapPath := ""
		if m := status.ManualMapOverride; m != "" {
			mapPath = m
		} else if m := status.CurrentNormalizedMap; m != "" {
			mapPath = m
		} else if m := status.CurrentMap; m != "" {
			mapPath = m
		}
		if mapPath != "" {
			url = fmt.Sprintf("https://tarkov.dev/map/%s?connection=%s", mapPath, a.config.RemoteID)
		} else {
			url = fmt.Sprintf("https://tarkov.dev/?connection=%s", a.config.RemoteID)
		}
	}
	wailsRuntime.BrowserOpenURL(a.ctx, url)
	return nil
}

// OpenTarkovDevBrowser opens tarkov.dev in the default browser
func (a *App) OpenTarkovDevBrowser() error {
	wailsRuntime.BrowserOpenURL(a.ctx, "https://tarkov.dev")
	a.logInfo("Opened tarkov.dev in browser")
	return nil
}

// TestConnection tests the WebSocket connection
func (a *App) TestConnection() error {
	if a.config.RemoteID == "" || a.config.RemoteID == "your_remote_id_here" {
		return fmt.Errorf("remote ID not configured")
	}

	// This is a simple test - in production you might want more sophisticated testing
	a.logInfo("Testing connection...")

	if !a.isRunning {
		return fmt.Errorf("integration is not running - start the integration to test connection")
	}

	status := a.GetStatus()
	if status.Connected {
		a.logInfo("Connection test successful - WebSocket is connected")
		return nil
	}

	return fmt.Errorf("WebSocket is not connected")
}

// GetPlatform returns the current platform
func (a *App) GetPlatform() string {
	return runtime.GOOS
}

// GetVersion returns the current application version
func (a *App) GetVersion() string {
	return updater.Version
}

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

// ===== EVENT HANDLING =====

// setupIntegrationEventHandlers sets up event handlers from integration to forward to frontend
func (a *App) setupIntegrationEventHandlers(in *integration.Integration) {
	if in == nil {
		return
	}

	// Forward integration events to Wails events
	in.OnEvent("connected", func(data interface{}) {
		a.logInfo("WebSocket connected")
		a.emitEvent("integration:connected", data)
	})

	in.OnEvent("disconnected", func(data interface{}) {
		a.logInfo("WebSocket disconnected")
		a.emitEvent("integration:disconnected", data)
	})

	in.OnEvent("mapDetected", func(data interface{}) {
		if mapName, ok := data.(string); ok {
			a.logInfo(fmt.Sprintf("Map view updated: %s", mapName))
			// Keep the map viewer window in sync
			if a.overlayServer != nil {
				a.overlayServer.SetCurrentMap(mapName)
			}
		}
		a.emitEvent("integration:mapDetected", data)
	})

	for _, eventName := range []string{"raidEnded", "raidExited"} {
		name := eventName
		in.OnEvent(name, func(data interface{}) {
			if a.overlayServer != nil {
				a.overlayServer.SetCurrentMap("")
			}
			a.emitEvent("integration:"+name, data)
		})
	}

	in.OnEvent("screenshotProcessed", func(data interface{}) {
		if mapData, ok := data.(map[string]interface{}); ok {
			if success, ok := mapData["success"].(bool); ok && success {
				if posData, ok := mapData["positionData"].(*position.PositionData); ok {
					a.logDebug(fmt.Sprintf("Screenshot processed: %.2f, %.2f, %.2f on %s",
						posData.X, posData.Y, posData.Z, posData.Map))
				}
			}
		}
		a.emitEvent("integration:screenshotProcessed", data)
	})
	in.OnEvent("questStatusChanged", func(data interface{}) {
		a.logInfo("Quest status changed")
		a.emitEvent("integration:questStatusChanged", data)
	})

	in.OnEvent("error", func(data interface{}) {
		if errMsg, ok := data.(string); ok {
			a.logError(errMsg)
		} else {
			a.logError(fmt.Sprintf("Integration error: %v", data))
		}
		a.emitEvent("integration:error", data)
	})

}

// emitEvent emits an event to the frontend
func (a *App) emitEvent(eventName string, data interface{}) {
	if a.ctx == nil {
		return
	}
	wailsRuntime.EventsEmit(a.ctx, eventName, data)
}

// ===== LOGGING HELPERS =====

func (a *App) logInfo(message string) {
	a.logger.Add("info", message)
	log.Println("[INFO]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "info",
		Message:   message,
	})
}

func (a *App) logWarning(message string) {
	a.logger.Add("warning", message)
	log.Println("[WARNING]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "warning",
		Message:   message,
	})
}

func (a *App) logError(message string) {
	a.logger.Add("error", message)
	log.Println("[ERROR]", message)
	a.emitEvent("log:added", LogEntry{
		Timestamp: time.Now().Format(time.RFC3339),
		Level:     "error",
		Message:   message,
	})
}

func (a *App) logDebug(message string) {
	// Only log debug messages if debug logging is enabled
	if a.config != nil && a.config.DebugLogging {
		a.logger.Add("debug", message)
		log.Println("[DEBUG]", message)
		a.emitEvent("log:added", LogEntry{
			Timestamp: time.Now().Format(time.RFC3339),
			Level:     "debug",
			Message:   message,
		})
	}
}

// ===== LOGGER INTERFACE IMPLEMENTATION =====
// These methods implement the logger.Logger interface so App can be passed to backend services

func (a *App) Debug(message string) {
	a.logDebug(message)
}

func (a *App) Info(message string) {
	a.logInfo(message)
}

func (a *App) Warning(message string) {
	a.logWarning(message)
}

func (a *App) Error(message string) {
	a.logError(message)
}
