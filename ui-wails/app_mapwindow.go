package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/wailsapp/wails/v2"

	"github.com/DaniHRE/tarkov-squad-companion/internal/mapwindow"
)

//go:embed mapwindow_assets
var mapWindowAssets embed.FS

// mapWindowClass is the Win32 window class the map window registers under.
// It must be unique so FindWindow can locate the HWND Wails does not expose.
const mapWindowClass = "TarkovSquadCompanion.MapWindow"

const expandedMapWidthDIP = 1000
const expandedMapHeightDIP = 700

var validMapPreferenceKey = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)

// MapWindowApp is a minimal Wails app that displays the player's tarkov.dev map.
// It has no integration services — it is a pure viewer window.
type MapWindowApp struct {
	ctx                context.Context
	remoteID           string
	mapName            string
	showMapPreferences bool

	// Window placement. store is guarded by mu because the poller goroutine
	// and the pin toggle (UI thread) both save. pinMu serialises the whole
	// toggle (OS call included) so two rapid clicks cannot both sample the
	// same prior value.
	mu             sync.Mutex
	pinMu          sync.Mutex
	resizeMu       sync.Mutex
	store          *mapwindow.Store
	state          mapwindow.State
	poller         *mapwindow.Poller
	hwnd           mapwindow.HWND
	appearanceSeq  int
	preferencesSeq int
	textFocused    bool
	hotkeyStop     func()
	expanded       bool
	compactRect    *mapwindow.Rect
	presentationMu sync.Mutex
}

// SetMapTextFocus tracks text entry inside tarkov.dev's cross-origin iframe so
// the global M shortcut does not change the map presentation while searching.
func (m *MapWindowApp) SetMapTextFocus(focused bool) {
	m.mu.Lock()
	m.textFocused = focused
	m.mu.Unlock()
}

func shouldHandleMapPresentationKey(foregroundPID, ownPID uint32, foregroundImage string, textFocused bool) bool {
	if foregroundPID == ownPID {
		return !textFocused
	}
	return foregroundPID != 0 && strings.EqualFold(filepath.Base(foregroundImage), "escapefromtarkov.exe")
}

func (m *MapWindowApp) ToggleExpandedView() error {
	m.presentationMu.Lock()
	defer m.presentationMu.Unlock()

	minimised, err := mapwindow.IsMinimised(m.hwnd)
	if err != nil {
		return err
	}
	if minimised {
		return nil
	}

	m.mu.Lock()
	expanded := m.expanded
	compact := m.compactRect
	m.mu.Unlock()

	if expanded {
		if compact == nil {
			return fmt.Errorf("map window lost its compact placement")
		}
		if err := mapwindow.PlaceExactly(m.hwnd, *compact); err != nil {
			return err
		}
		wailsRuntime.WindowExecJS(m.ctx, `document.body.classList.remove('map-expanded')`)
		m.mu.Lock()
		m.expanded = false
		m.compactRect = nil
		m.mu.Unlock()
	} else {
		current, err := mapwindow.WindowRect(m.hwnd)
		if err != nil {
			return err
		}
		dpi, err := mapwindow.WindowDPI(m.hwnd)
		if err != nil || dpi == 0 {
			dpi = 96
		}
		size := mapwindow.Rect{W: expandedMapWidthDIP * int(dpi) / 96, H: expandedMapHeightDIP * int(dpi) / 96}
		monitors, primary, monitorErr := mapwindow.Monitors()
		if monitorErr != nil {
			return fmt.Errorf("cannot centre expanded map: %w", monitorErr)
		}
		target := mapwindow.CenteredRect(size, current, monitors, primary)
		m.mu.Lock()
		m.expanded = true
		m.compactRect = &current
		m.mu.Unlock()
		if err := mapwindow.PlaceExactly(m.hwnd, target); err != nil {
			m.mu.Lock()
			m.expanded = false
			m.compactRect = nil
			m.mu.Unlock()
			return err
		}
		wailsRuntime.WindowExecJS(m.ctx, `document.body.classList.add('map-expanded')`)
	}
	if expanded {
		return nil
	}
	return bringMapWindowToFront(uint32(os.Getpid()))
}

// ToggleAlwaysOnTop toggles the window's always-on-top state, persists it, and
// returns the new state.
func (m *MapWindowApp) ToggleAlwaysOnTop() bool {
	m.pinMu.Lock()
	defer m.pinMu.Unlock()

	m.mu.Lock()
	next := !m.state.Pinned
	m.mu.Unlock()

	wailsRuntime.WindowSetAlwaysOnTop(m.ctx, next)

	m.mu.Lock()
	m.state.Pinned = next
	m.saveLocked()
	m.mu.Unlock()
	return next
}

// GetPinned reports the restored pin state so the control pill can reflect it
// on load.
func (m *MapWindowApp) GetPinned() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.Pinned
}

// GetResizeBounds snapshots physical bounds once at the start of an edge drag.
func (m *MapWindowApp) GetResizeBounds() (mapwindow.Rect, error) {
	m.resizeMu.Lock()
	defer m.resizeMu.Unlock()
	return mapwindow.WindowRect(m.hwnd)
}

// ResizeCircle accepts an absolute scale from the drag's original bounds.
// The browser cannot select a native window or bypass the DPI-aware minimum.
func (m *MapWindowApp) ResizeCircle(start mapwindow.Rect, scale float64) error {
	m.resizeMu.Lock()
	defer m.resizeMu.Unlock()
	return mapwindow.ResizeCircle(m.hwnd, start, scale)
}

// Appearance is the control pill's view of shape and map opacity. Wails
// marshals it as {"shape": "circle", "opacity": 60}.
type Appearance struct {
	Shape    string `json:"shape"`
	Opacity  int    `json:"opacity"`
	Sequence int    `json:"sequence"`
}

func (m *MapWindowApp) appearanceLocked() Appearance {
	return Appearance{Shape: string(m.state.EffectiveShape()), Opacity: m.state.EffectiveOpacity(), Sequence: m.appearanceSeq}
}

// GetAppearance returns the effective (defaulted, clamped) values for the
// pill to apply on load.
func (m *MapWindowApp) GetAppearance() Appearance {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.appearanceLocked()
}

// SetAppearance stores both values, normalises them, saves, and returns what
// was actually stored so the pill can correct itself. clientSeq is the pill's
// persist counter: a slower older call must not overwrite a newer save.
// Save failures return an error so the pill can snap back.
func (m *MapWindowApp) SetAppearance(a Appearance, clientSeq int) (Appearance, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.appearanceSeq {
		return m.appearanceLocked(), nil
	}
	next := m.state
	next.Shape = mapwindow.Shape(a.Shape)
	next.Opacity = a.Opacity
	next.Normalize()
	if err := m.store.Save(next); err != nil {
		return Appearance{}, err
	}
	m.appearanceSeq = clientSeq
	m.state = next
	return m.appearanceLocked(), nil
}

// GetMapPreferences returns the app-owned search, filters and viewports.
func (m *MapWindowApp) GetMapPreferences() mapwindow.MapPreferences {
	m.mu.Lock()
	defer m.mu.Unlock()
	prefs := cloneMapPreferences(m.state.Preferences)
	if prefs.HasGlobalFilters {
		prefs.FiltersByMap = map[string]mapwindow.MapFilterState{}
	}
	return prefs
}

func cloneMapPreferences(p mapwindow.MapPreferences) mapwindow.MapPreferences {
	filters := make(map[string]mapwindow.MapFilterState, len(p.FiltersByMap))
	for key, value := range p.FiltersByMap {
		filters[key] = value
	}
	viewports := make(map[string]mapwindow.MapViewport, len(p.Viewports))
	for key, value := range p.Viewports {
		viewports[key] = value
	}
	p.FiltersByMap = filters
	p.Viewports = viewports
	if p.GlobalFilters != nil {
		global := *p.GlobalFilters
		p.GlobalFilters = &global
	}
	return p
}

// SetMapFilters persists global provider layer IDs. Sequence prevents a
// delayed bridge response from replacing a newer filter edit.
func (m *MapWindowApp) SetMapFilters(mapName string, filters mapwindow.MapFilterState, clientSeq int) error {
	if !validMapPreferenceKey.MatchString(mapName) {
		return fmt.Errorf("invalid map key %q", mapName)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	next.Preferences = cloneMapPreferences(m.state.Preferences)
	global := filters
	next.Preferences.GlobalFilters = &global
	next.Preferences.HasGlobalFilters = true
	// Filters describe the user's map view and stay global across map changes.
	// Clear legacy per-map overrides so an old value cannot shadow this save.
	next.Preferences.FiltersByMap = map[string]mapwindow.MapFilterState{}
	next.Preferences.Normalize()
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

// SetGlobalMapFilters saves the current layer choices as defaults for maps
// without a per-map override.
func (m *MapWindowApp) SetGlobalMapFilters(filters mapwindow.MapFilterState, mapName string, clientSeq int) error {
	if mapName != "" && !validMapPreferenceKey.MatchString(mapName) {
		return fmt.Errorf("invalid map key %q", mapName)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	next.Preferences = cloneMapPreferences(m.state.Preferences)
	global := filters
	next.Preferences.GlobalFilters = &global
	next.Preferences.HasGlobalFilters = true
	if mapName != "" {
		delete(next.Preferences.FiltersByMap, mapName)
	}
	next.Preferences.Normalize()
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

// SetMapSearch persists the last search string across map-window sessions.
func (m *MapWindowApp) SetMapSearch(query string, clientSeq int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	next.Preferences = cloneMapPreferences(m.state.Preferences)
	next.Preferences.LastSearch = query
	next.Preferences.Normalize()
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

// SetMapViewport persists Leaflet's last settled view for one map.
func (m *MapWindowApp) SetMapViewport(mapName string, viewport mapwindow.MapViewport, clientSeq int) error {
	if !validMapPreferenceKey.MatchString(mapName) {
		return fmt.Errorf("invalid map key %q", mapName)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	next.Preferences = cloneMapPreferences(m.state.Preferences)
	next.Preferences.Viewports[mapName] = viewport
	next.Preferences.Normalize()
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

// ResetMapPreferences clears filters and viewport for one map.
func (m *MapWindowApp) ResetMapPreferences(mapName string, clientSeq int) error {
	if !validMapPreferenceKey.MatchString(mapName) {
		return fmt.Errorf("invalid map key %q", mapName)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	next.Preferences = cloneMapPreferences(m.state.Preferences)
	if next.Preferences.HasGlobalFilters {
		delete(next.Preferences.FiltersByMap, mapName)
	} else {
		// Until global defaults exist, an explicit empty map entry means reset
		// to provider defaults instead of importing the profile again.
		next.Preferences.FiltersByMap[mapName] = mapwindow.MapFilterState{}
	}
	delete(next.Preferences.Viewports, mapName)
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

// ResetAllMapPreferences clears every saved map filter, viewport and search.
func (m *MapWindowApp) ResetAllMapPreferences(clientSeq int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if clientSeq < m.preferencesSeq {
		return nil
	}
	next := m.state
	globalFilters := mapwindow.MapFilterState{HasFilterFlags: true, AlwaysShowSnipers: true}
	next.Preferences = mapwindow.MapPreferences{
		FiltersByMap:     map[string]mapwindow.MapFilterState{},
		Viewports:        map[string]mapwindow.MapViewport{},
		GlobalFilters:    &globalFilters,
		HasGlobalFilters: true,
	}
	if err := m.store.Save(next); err != nil {
		return err
	}
	m.preferencesSeq = clientSeq
	m.state = next
	return nil
}

func (m *MapWindowApp) saveLocked() {
	if err := m.store.Save(m.state); err != nil {
		fmt.Println("map window: could not save state:", err)
	}
}

func (m *MapWindowApp) savePlacement(r mapwindow.Rect) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.expanded {
		return nil
	}
	m.state.Placement = &r
	return m.store.Save(m.state)
}

func (m *MapWindowApp) startup(ctx context.Context) {
	m.ctx = ctx
	hwnd, target, placed := m.restorePlacement()
	m.resizeMu.Lock()
	m.hwnd = hwnd
	m.resizeMu.Unlock()
	// Always show, whatever happened above: a mis-placed window beats an
	// invisible one.
	wailsRuntime.WindowShow(ctx)
	if hwnd == 0 {
		return
	}
	if placed {
		// Defensive: if showing delivers a WM_DPICHANGED, Wails applies
		// Windows' suggested rect. Re-assert once on the final monitor.
		if err := mapwindow.PlaceExactly(hwnd, target); err != nil {
			fmt.Println("map window: re-place after show failed:", err)
		}
	}
	m.startPoller(hwnd)
}

// restorePlacement moves the (still hidden) window to its remembered rect.
// Every native failure is logged and degraded, never fatal:
//   - no HWND            → nothing placed, nothing polled (hwnd == 0)
//   - monitors unreadable → saved rect used unclamped
//   - SetWindowPos fails  → window stays where Wails put it
//
// placed reports whether target is actually on screen.
func (m *MapWindowApp) restorePlacement() (hwnd mapwindow.HWND, target mapwindow.Rect, placed bool) {
	hwnd, err := mapwindow.FindWindow(mapWindowClass)
	if err != nil {
		fmt.Println("map window: placement skipped:", err)
		return 0, mapwindow.Rect{}, false
	}

	m.mu.Lock()
	saved := m.state.Placement
	m.mu.Unlock()

	monitors, primary, err := mapwindow.Monitors()
	if err != nil {
		fmt.Println("map window: monitors unavailable, restoring unclamped:", err)
		if saved == nil {
			return hwnd, mapwindow.Rect{}, false
		}
		target = *saved
	} else {
		target = mapwindow.Clamp(saved, monitors, primary)
	}

	if err := mapwindow.PlaceExactly(hwnd, target); err != nil {
		fmt.Println("map window: placement skipped:", err)
		return hwnd, target, false
	}
	return hwnd, target, true
}

func (m *MapWindowApp) startPoller(hwnd mapwindow.HWND) {
	m.poller = mapwindow.NewPoller(
		func() (mapwindow.Rect, bool, error) {
			r, err := mapwindow.WindowRect(hwnd)
			if err != nil {
				return mapwindow.Rect{}, false, err
			}
			minimised, err := mapwindow.IsMinimised(hwnd)
			if err != nil {
				return mapwindow.Rect{}, false, err
			}
			return r, minimised, nil
		},
		m.savePlacement,
		mapwindow.PollerOptions{},
	)
	m.poller.Start()
}

// beforeClose flushes a pending placement write, then snapshots the live
// rect so a move that has not yet been sampled (up to one poll interval) is
// not lost. Only the pill's close button and the OS reach this path; the
// main app's shutdown Kills the child outright, which is why the poller
// saves continuously rather than only here.
func (m *MapWindowApp) beforeClose(ctx context.Context) bool {
	m.flushPlacement()
	return false
}

func (m *MapWindowApp) shutdown(ctx context.Context) {
	if m.hotkeyStop != nil {
		m.hotkeyStop()
	}
	m.flushPlacement()
}

func (m *MapWindowApp) flushPlacement() {
	if m.poller != nil {
		m.poller.Stop()
	}
	if m.hwnd == 0 {
		return
	}
	m.mu.Lock()
	expanded := m.expanded
	m.mu.Unlock()
	if expanded {
		return
	}
	minimised, err := mapwindow.IsMinimised(m.hwnd)
	if err != nil || minimised {
		return
	}
	r, err := mapwindow.WindowRect(m.hwnd)
	if err != nil || r.IsZero() || r.IsIconic() {
		return
	}
	if err := m.savePlacement(r); err != nil {
		fmt.Println("map window: could not save state:", err)
	}
}

// mapWindowStatePath is %APPDATA%\TarkovSquadCompanion\mapwindow.json. Kept apart from
// config.json: two processes writing one file is a corruption risk, and the
// map window child has no config plumbing.
func mapWindowStatePath() string {
	appData, err := os.UserConfigDir()
	if err != nil {
		return "mapwindow.json"
	}
	return filepath.Join(appData, "TarkovSquadCompanion", "mapwindow.json")
}

func (m *MapWindowApp) domReady(ctx context.Context) {
	mapPath := m.mapName
	if mapPath == "" {
		mapPath = "customs"
	}

	// Load tarkov.dev through our local reverse proxy.
	// The proxy adapts response headers and injects a small map integration script,
	// so the iframe can display tarkov.dev without Tampermonkey.
	// If we have a Remote ID, pass ?connection= so tarkov.dev auto-connects.
	// The injected script captures the active session ID and reports it back.
	proxyURL := fmt.Sprintf("http://localhost:44444/map/%s", mapPath)
	if m.remoteID != "" {
		proxyURL += fmt.Sprintf("?connection=%s", m.remoteID)
	}

	js := fmt.Sprintf(`document.getElementById('map-settings-btn').hidden=%t;document.getElementById('map-frame').src=%q;`, !m.showMapPreferences, proxyURL)
	wailsRuntime.WindowExecJS(ctx, js)
	stop, err := startMapHotkey(func(foregroundPID uint32, foregroundImage string) {
		m.mu.Lock()
		textFocused := m.textFocused
		m.mu.Unlock()
		if shouldHandleMapPresentationKey(foregroundPID, uint32(os.Getpid()), foregroundImage, textFocused) {
			if err := m.ToggleExpandedView(); err != nil {
				fmt.Println("map window: could not toggle expanded view:", err)
			}
		}
	})
	if err != nil {
		fmt.Println("map window: global M shortcut unavailable:", err)
	} else {
		m.hotkeyStop = stop
	}
}

// RunMapWindow launches the standalone map viewer window.
func RunMapWindow(remoteID, mapName string, showMapPreferences bool) {
	app := &MapWindowApp{
		remoteID:           remoteID,
		mapName:            mapName,
		showMapPreferences: showMapPreferences,
		store:              mapwindow.NewStore(mapWindowStatePath()),
	}

	var ok bool
	if app.state, ok = app.store.Load(); !ok {
		fmt.Println("map window: no saved placement, using defaults")
	}

	// Strip the subdirectory prefix so index.html is at the FS root
	sub, err := fs.Sub(mapWindowAssets, "mapwindow_assets")
	if err != nil {
		fmt.Println("map window: failed to load assets:", err)
		return
	}

	// Persistent WebView2 data directory so tarkov.dev cookies, localStorage,
	// and map settings survive between sessions.
	var webviewUserDataPath string
	if appData, err := os.UserConfigDir(); err == nil {
		webviewUserDataPath = filepath.Join(appData, "TarkovSquadCompanion", "MapWindow")
	}

	size := mapwindow.LaunchSize(app.state)
	wails.Run(&options.App{ //nolint:errcheck
		Title:     "Tarkov Map – Tarkov Squad Companion",
		Width:     size.W,
		Height:    size.H,
		MinWidth:  200,
		MinHeight: 200,
		AssetServer: &assetserver.Options{
			Assets: sub,
		},
		BackgroundColour: &options.RGBA{R: 0, G: 0, B: 0, A: 0},
		Frameless:        true, // control pill (pin / shape / opacity / minimise / close)
		StartHidden:      true, // shown by startup once placed, so there is no jump
		AlwaysOnTop:      app.state.Pinned,
		OnStartup:        app.startup,
		OnDomReady:       app.domReady,
		OnBeforeClose:    app.beforeClose,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
		Windows: &windows.Options{
			Theme:                             windows.Dark,
			WebviewIsTransparent:              true,
			WindowIsTranslucent:               true,
			WebviewUserDataPath:               webviewUserDataPath,
			DisableFramelessWindowDecorations: true, // DWM's 1px frame draws a rectangle around a circle map
			WindowClassName:                   mapWindowClass,
		},
	})
}
