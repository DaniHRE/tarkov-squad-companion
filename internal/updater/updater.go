package updater

import (
	"archive/zip"
	"context"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"github.com/DaniHRE/tarkov-companion/internal/logger"
	"github.com/inconshreveable/go-update"
	"golang.org/x/mod/semver"
)

const maxUpdaterPayloadSize int64 = 512 << 20

// Updater manages application updates
type Updater struct {
	logger         logger.Logger
	status         UpdateStatus
	statusMutex    sync.RWMutex
	channel        UpdateChannel
	releaseClient  *ReleaseClient
	eventHandlers  map[string][]func(interface{})
	handlerMutex   sync.RWMutex
	operationMutex sync.Mutex
}

// NewUpdater creates a new updater instance
func NewUpdater(log logger.Logger, channel UpdateChannel) *Updater {
	return &Updater{
		logger:        log,
		channel:       channel,
		releaseClient: NewReleaseClient(GitHubOwner, GitHubRepo),
		eventHandlers: make(map[string][]func(interface{})),
		status: UpdateStatus{
			CurrentVersion: Version,
		},
	}
}

// CheckForUpdates checks if a new version is available on the current channel
func (u *Updater) CheckForUpdates() (*UpdateInfo, error) {
	if !u.operationMutex.TryLock() {
		err := fmt.Errorf("an update operation is already in progress")
		u.logger.Debug("Skipping update check while another updater operation is active")
		return nil, err
	}
	defer u.operationMutex.Unlock()
	channel := u.GetChannel()
	u.setStatus(func(s *UpdateStatus) {
		s.Checking = true
		s.Error = ""
	})
	defer u.setStatus(func(s *UpdateStatus) {
		s.Checking = false
		s.LastChecked = time.Now().Format(time.RFC3339)
	})

	u.logger.Info(fmt.Sprintf("Checking for updates (channel: %s)...", channel))

	latest, err := u.releaseClient.Latest(context.Background(), channel)
	if err != nil {
		if err == ErrNoReleaseFound {
			u.logger.Info("No releases found for channel")
			return nil, err
		}
		u.logger.Error(fmt.Sprintf("Failed to check for updates: %v", err))
		u.setError(fmt.Sprintf("Update check failed: %v", err))
		return nil, err
	}

	// Check if update is available
	currentVersion := "v" + Version
	isNewer, err := IsNewerVersion(Version, latest.TagName)
	if err != nil {
		u.logger.Error(fmt.Sprintf("Failed to compare versions: %v", err))
		return nil, err
	}

	latestVersion := strings.TrimPrefix(latest.TagName, "v")

	if !isNewer {
		u.logger.Info(fmt.Sprintf("Already on latest %s version: %s", channel, currentVersion))
		u.setStatus(func(s *UpdateStatus) {
			s.UpdateAvailable = false
			s.LatestVersion = latestVersion
		})
		return nil, nil
	}

	u.logger.Info(fmt.Sprintf("Update available: %s -> %s", currentVersion, latest.TagName))

	asset, err := pickUpdaterAsset(latest)
	if err != nil {
		u.logger.Error(err.Error())
		return nil, err
	}

	info := &UpdateInfo{
		Version:      latestVersion,
		ReleaseURL:   latest.HTMLURL,
		ReleaseDate:  latest.PublishedAt,
		ReleaseName:  latest.Name,
		ReleaseBody:  latest.Body,
		AssetURL:     asset.BrowserDownloadURL,
		AssetName:    asset.Name,
		AssetSize:    asset.Size,
		IsPrerelease: latest.Prerelease,
	}

	u.setStatus(func(s *UpdateStatus) {
		s.UpdateAvailable = true
		s.LatestVersion = latestVersion
	})

	u.emit("update:available", info)

	return info, nil
}

// DownloadAndInstall downloads, verifies and installs the given version.
// The version must match a published release tag ("v" prefix optional) —
// this is what makes downgrades and explicit beta picks possible.
func (u *Updater) DownloadAndInstall(version string) error {
	if !u.operationMutex.TryLock() {
		err := fmt.Errorf("an update operation is already in progress")
		u.logger.Warning(err.Error())
		return err
	}
	defer u.operationMutex.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	u.setStatus(func(s *UpdateStatus) {
		s.Downloading = true
		s.Error = ""
		s.DownloadProgress = 0
	})

	u.logger.Info(fmt.Sprintf("Downloading update: %s", version))
	u.emit("update:downloading", map[string]interface{}{"version": version})

	fail := func(msg string, err error) error {
		u.logger.Error(fmt.Sprintf("%s: %v", msg, err))
		u.setError(fmt.Sprintf("%s: %v", msg, err))
		u.setStatus(func(s *UpdateStatus) {
			s.Downloading = false
			s.Installing = false
			s.DownloadProgress = 0
		})
		return err
	}

	// Resolve the exact tag — never silently fall back to "latest"
	rel, err := u.releaseClient.Get(ctx, version)
	if err != nil {
		return fail("Version resolution failed", err)
	}

	asset, err := pickUpdaterAsset(rel)
	if err != nil {
		return fail("Asset resolution failed", err)
	}
	if asset.Size > maxUpdaterPayloadSize {
		return fail("Asset resolution failed", fmt.Errorf("update archive exceeds %d byte limit", maxUpdaterPayloadSize))
	}

	// Download the zip with progress reporting
	u.logger.Info(fmt.Sprintf("Downloading from: %s", asset.BrowserDownloadURL))
	tmpZip, err := os.CreateTemp("", "update-*.zip")
	if err != nil {
		return fail("Failed to create temp file", err)
	}
	tmpZipPath := tmpZip.Name()
	u.logger.Info(fmt.Sprintf("Staging update archive in temp directory: %s", tmpZipPath))
	defer func() {
		if err := os.Remove(tmpZipPath); err != nil && !os.IsNotExist(err) {
			u.logger.Warning(fmt.Sprintf("Could not remove staged update archive %s: %v", tmpZipPath, err))
		}
	}()

	if err := u.downloadFile(ctx, asset.BrowserDownloadURL, tmpZip); err != nil {
		tmpZip.Close()
		return fail("Download failed", err)
	}
	if err := tmpZip.Close(); err != nil {
		return fail("Could not close downloaded archive", err)
	}

	// Verify integrity before anything touches the executable.
	// Fail-closed: a missing checksum file aborts the install.
	u.logger.Info("Verifying download checksum...")
	if err := verifyChecksum(ctx, tmpZip.Name(), asset.BrowserDownloadURL+checksumSuffix); err != nil {
		return fail("Checksum verification failed", err)
	}
	u.logger.Info("Checksum OK")

	u.setStatus(func(s *UpdateStatus) {
		s.Downloading = false
		s.Installing = true
	})
	u.logger.Info("Installing update...")
	u.emit("update:installing", map[string]interface{}{"version": version})

	// Extract the first executable from the zip
	u.logger.Info("Extracting executable from archive...")
	binary, err := extractFirstExeFromZip(tmpZip.Name())
	if err != nil {
		return fail("Extraction failed", err)
	}
	defer func() {
		_ = binary.Close()
		if tempFile, ok := binary.(*os.File); ok {
			_ = os.Remove(tempFile.Name())
		}
	}()

	// Apply the update - this works regardless of executable name
	// go-update handles Windows file locking properly
	if staged, ok := binary.(*os.File); ok {
		u.logger.Info(fmt.Sprintf("Extracted update executable staged in temp directory: %s", staged.Name()))
	}
	u.logger.Info("Applying update to executable...")
	if err := update.Apply(binary, update.Options{}); err != nil {
		// Attempt rollback if update fails
		if rerr := update.RollbackError(err); rerr != nil {
			u.logger.Error(fmt.Sprintf("Rollback failed: %v", rerr))
		}
		return fail("Update failed", err)
	}

	// Update successful - works with any executable name
	u.logger.Info("Update installed successfully. Application will restart.")
	u.setStatus(func(s *UpdateStatus) {
		s.Installing = false
		s.UpdateAvailable = false
		s.DownloadProgress = 100
	})

	u.emit("update:ready", map[string]interface{}{
		"version":        version,
		"needsRestart":   true,
		"restartMessage": "The application will now restart to complete the update.",
	})

	return nil
}

// progressWriter counts streamed bytes and reports percent-complete.
type progressWriter struct {
	total   int64
	written int64
	onTick  func(percent int)
}

func (p *progressWriter) Write(b []byte) (int, error) {
	n := len(b)
	p.written += int64(n)
	if p.total > 0 && p.onTick != nil {
		p.onTick(int(100 * p.written / p.total))
	}
	return n, nil
}

// downloadFile streams url into f, updating status.DownloadProgress.
func (u *Updater) downloadFile(ctx context.Context, url string, f *os.File) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("download: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download failed with status: %d", resp.StatusCode)
	}
	if resp.ContentLength > maxUpdaterPayloadSize {
		return fmt.Errorf("download exceeds %d byte limit", maxUpdaterPayloadSize)
	}

	pw := &progressWriter{
		total: resp.ContentLength,
		onTick: func(pct int) {
			u.setStatus(func(s *UpdateStatus) { s.DownloadProgress = pct })
		},
	}
	written, err := io.Copy(f, io.TeeReader(io.LimitReader(resp.Body, maxUpdaterPayloadSize+1), pw))
	if err != nil {
		return fmt.Errorf("save download: %w", err)
	}
	if written > maxUpdaterPayloadSize {
		return fmt.Errorf("download exceeds %d byte limit", maxUpdaterPayloadSize)
	}
	return nil
}

// extractFirstExeFromZip extracts the application executable from the update archive.
func extractFirstExeFromZip(zipPath string) (io.ReadCloser, error) {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open zip: %w", err)
	}
	defer r.Close()

	for _, f := range r.File {
		isExecutable := false
		if runtime.GOOS == "windows" {
			isExecutable = strings.EqualFold(filepath.Ext(f.Name), ".exe")
		} else {
			isExecutable = filepath.Ext(f.Name) == ""
		}
		if !isExecutable || f.FileInfo().IsDir() {
			continue
		}
		if f.UncompressedSize64 > uint64(maxUpdaterPayloadSize) {
			return nil, fmt.Errorf("executable in update archive exceeds %d byte limit", maxUpdaterPayloadSize)
		}

		rc, err := f.Open()
		if err != nil {
			return nil, fmt.Errorf("failed to open executable in zip: %w", err)
		}
		tmpFile, err := os.CreateTemp("", "update-exe-*")
		if err != nil {
			rc.Close()
			return nil, fmt.Errorf("failed to create temp file: %w", err)
		}
		written, copyErr := io.Copy(tmpFile, io.LimitReader(rc, maxUpdaterPayloadSize+1))
		closeErr := rc.Close()
		if copyErr == nil {
			copyErr = closeErr
		}
		if copyErr == nil && written > maxUpdaterPayloadSize {
			copyErr = fmt.Errorf("executable exceeds %d byte limit", maxUpdaterPayloadSize)
		}
		if copyErr != nil {
			tmpFile.Close()
			os.Remove(tmpFile.Name())
			return nil, fmt.Errorf("failed to stage executable: %w", copyErr)
		}
		if _, err := tmpFile.Seek(0, 0); err != nil {
			tmpFile.Close()
			os.Remove(tmpFile.Name())
			return nil, fmt.Errorf("rewind extracted executable: %w", err)
		}
		return tmpFile, nil
	}
	return nil, fmt.Errorf("no executable found in archive")
}

// RestartApplication restarts the application to apply the update
func (u *Updater) RestartApplication() error {
	u.logger.Info("Restarting application to apply update...")

	// Get the current executable path
	exe, err := os.Executable()
	if err != nil {
		u.logger.Error(fmt.Sprintf("Failed to get executable path: %v", err))
		return fmt.Errorf("failed to get executable path: %w", err)
	}

	// Resolve symlinks if any
	exe, err = filepath.EvalSymlinks(exe)
	if err != nil {
		u.logger.Error(fmt.Sprintf("Failed to resolve executable path: %v", err))
		return fmt.Errorf("failed to resolve executable path: %w", err)
	}

	// On Windows, use an encoded PowerShell command so paths with spaces,
	// Unicode characters, percent signs, or shell metacharacters survive intact.
	if runtime.GOOS == "windows" {
		return u.restartWindows(exe)
	}

	// On Unix-like systems, use exec to replace the current process
	return u.restartUnix(exe)
}

// restartWindows starts a hidden PowerShell process that waits for this process
// to exit, migrates the executable to its new product filename, and launches it.
func (u *Updater) restartWindows(exePath string) error {
	info, err := os.Stat(exePath)
	if err != nil {
		return fmt.Errorf("updated executable is unavailable at %q: %w", exePath, err)
	}
	if info.IsDir() {
		return fmt.Errorf("updated executable path points to a directory: %q", exePath)
	}

	command := windowsRestartPowerShell(exePath, os.Getpid())
	encoded := encodePowerShellCommand(command)
	powershell, err := exec.LookPath("powershell.exe")
	if err != nil {
		return fmt.Errorf("Windows PowerShell was not found: %w", err)
	}

	cmd := exec.Command(powershell, "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded)
	if err := cmd.Start(); err != nil {
		u.logger.Error(fmt.Sprintf("Failed to launch restart helper: %v", err))
		return fmt.Errorf("failed to launch restart helper: %w", err)
	}

	u.logger.Info("Unicode-safe restart helper launched successfully")
	return nil
}

// windowsRestartPowerShell returns a script containing only PowerShell string
// literals for paths. PowerShell single-quoted strings escape apostrophes by
// doubling them, so user profile paths never become executable script text.
func windowsRestartPowerShell(exePath string, processID int) string {
	quotedExe := "'" + strings.ReplaceAll(exePath, "'", "''") + "'"
	dir := filepath.Dir(exePath)
	quotedDir := "'" + strings.ReplaceAll(dir, "'", "''") + "'"
	newExePath := filepath.Join(dir, "TarkovCompanion.exe")
	quotedNewExe := "'" + strings.ReplaceAll(newExePath, "'", "''") + "'"
	return fmt.Sprintf("Wait-Process -Id %d -ErrorAction SilentlyContinue; if (-not [string]::Equals([IO.Path]::GetFullPath(%s), [IO.Path]::GetFullPath(%s), [StringComparison]::OrdinalIgnoreCase)) { Move-Item -LiteralPath %s -Destination %s -Force }; Start-Process -FilePath %s -WorkingDirectory %s", processID, quotedExe, quotedNewExe, quotedExe, quotedNewExe, quotedNewExe, quotedDir)
}

// encodePowerShellCommand encodes a PowerShell -EncodedCommand as UTF-16LE.
func encodePowerShellCommand(command string) string {
	units := utf16.Encode([]rune(command))
	encoded := make([]byte, len(units)*2)
	for i, unit := range units {
		binary.LittleEndian.PutUint16(encoded[i*2:], unit)
	}
	return base64.StdEncoding.EncodeToString(encoded)
}

// restartUnix restarts the application on Unix-like systems
func (u *Updater) restartUnix(exePath string) error {
	// Get current working directory
	cwd, err := os.Getwd()
	if err != nil {
		cwd = filepath.Dir(exePath)
	}

	// Get command line arguments
	args := os.Args[1:]

	// Fork a new process
	cmd := exec.Command(exePath, args...)
	cmd.Dir = cwd
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	cmd.Stdin = os.Stdin

	if err := cmd.Start(); err != nil {
		u.logger.Error(fmt.Sprintf("Failed to start new process: %v", err))
		return fmt.Errorf("failed to start new process: %w", err)
	}

	u.logger.Info("New process started successfully")
	return nil
}

// GetStatus returns the current update status
func (u *Updater) GetStatus() UpdateStatus {
	u.statusMutex.RLock()
	defer u.statusMutex.RUnlock()
	return u.status
}

// SetChannel sets the update channel (stable or beta)
func (u *Updater) SetChannel(channel UpdateChannel) {
	u.statusMutex.Lock()
	defer u.statusMutex.Unlock()
	u.channel = channel
	u.logger.Info(fmt.Sprintf("Update channel set to: %s", channel))
}

// GetChannel returns the current update channel
func (u *Updater) GetChannel() UpdateChannel {
	u.statusMutex.RLock()
	defer u.statusMutex.RUnlock()
	return u.channel
}

// ListBetaVersions returns published beta (prerelease) versions, newest first,
// for the Settings version picker. Drafts and stable releases are excluded.
func (u *Updater) ListBetaVersions(ctx context.Context) ([]VersionOption, error) {
	releases, err := u.releaseClient.List(ctx)
	if err != nil {
		return nil, err
	}

	var options []VersionOption
	for _, rel := range releases {
		if rel.Draft || !rel.Prerelease {
			continue
		}
		if _, err := normalizeSemver(rel.TagName); err != nil {
			continue // malformed tags are not offerable
		}
		options = append(options, VersionOption{
			Version:     strings.TrimPrefix(rel.TagName, "v"),
			PublishedAt: rel.PublishedAt,
		})
	}

	sort.SliceStable(options, func(i, j int) bool {
		vi, _ := normalizeSemver(options[i].Version)
		vj, _ := normalizeSemver(options[j].Version)
		return semver.Compare(vi, vj) > 0
	})
	if len(options) > 0 {
		options[0].IsLatest = true
	}
	return options, nil
}

// setStatus updates the status using a modifier function
func (u *Updater) setStatus(modifier func(*UpdateStatus)) {
	u.statusMutex.Lock()
	defer u.statusMutex.Unlock()
	modifier(&u.status)
}

// setError sets the error message in status
func (u *Updater) setError(msg string) {
	u.statusMutex.Lock()
	defer u.statusMutex.Unlock()
	u.status.Error = msg
}

// OnEvent registers an event handler
func (u *Updater) OnEvent(event string, handler func(interface{})) {
	u.handlerMutex.Lock()
	defer u.handlerMutex.Unlock()
	u.eventHandlers[event] = append(u.eventHandlers[event], handler)
}

// emit triggers event handlers
func (u *Updater) emit(event string, data interface{}) {
	u.handlerMutex.RLock()
	defer u.handlerMutex.RUnlock()

	if handlers, exists := u.eventHandlers[event]; exists {
		for _, handler := range handlers {
			go func(h func(interface{}), ev string) {
				defer func() {
					if r := recover(); r != nil {
						fmt.Printf("Panic in updater event handler [%s]: %v\n", ev, r)
					}
				}()
				h(data)
			}(handler, event)
		}
	}
}

// GetAssetName returns the expected archive base name for the current platform.
func GetAssetName() string {
	return fmt.Sprintf("TarkovCompanion_%s_%s", runtime.GOOS, runtime.GOARCH)
}
