package main

import (
	"path/filepath"
	"testing"

	"github.com/DaniHRE/tarkov-squad-companion/internal/mapwindow"
)

func TestMapPresentationShortcutRequiresOpenMapForegroundOrTarkov(t *testing.T) {
	cases := []struct {
		name                  string
		foregroundPID, ownPID uint32
		image                 string
		textFocused           bool
		want                  bool
	}{
		{name: "map window", foregroundPID: 42, ownPID: 42, want: true},
		{name: "map search", foregroundPID: 42, ownPID: 42, textFocused: true, want: false},
		{name: "Tarkov while search was last focused", foregroundPID: 18, ownPID: 42, image: `C:\Games\EscapeFromTarkov.exe`, textFocused: true, want: true},
		{name: "other foreground app", foregroundPID: 18, ownPID: 42, image: `C:\Windows\notepad.exe`, want: false},
		{name: "no foreground app", ownPID: 42, want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := shouldHandleMapPresentationKey(tc.foregroundPID, tc.ownPID, tc.image, tc.textFocused); got != tc.want {
				t.Fatalf("shouldHandleMapPresentationKey() = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestExpandedPlacementIsNotPersisted(t *testing.T) {
	store := mapwindow.NewStore(filepath.Join(t.TempDir(), "mapwindow.json"))
	compact := mapwindow.Rect{X: 100, Y: 120, W: 500, H: 420}
	state := mapwindow.Defaults()
	state.Placement = &compact
	if err := store.Save(state); err != nil {
		t.Fatal(err)
	}
	app := &MapWindowApp{store: store, state: state, expanded: true}
	if err := app.savePlacement(mapwindow.Rect{X: 500, Y: 200, W: 1000, H: 700}); err != nil {
		t.Fatal(err)
	}
	saved, ok := store.Load()
	if !ok || saved.Placement == nil || *saved.Placement != compact {
		t.Fatalf("expanded placement overwrote compact placement: %+v, loaded=%t", saved.Placement, ok)
	}
}

func TestMapWindow_AppearanceSnapshotResumesAfterReload(t *testing.T) {
	app := &MapWindowApp{
		store: mapwindow.NewStore(filepath.Join(t.TempDir(), "mapwindow.json")),
		state: mapwindow.Defaults(),
	}
	if _, err := app.SetAppearance(Appearance{Shape: "circle", Opacity: 60}, 42); err != nil {
		t.Fatal(err)
	}
	restored := app.GetAppearance()
	got, err := app.SetAppearance(Appearance{Shape: "square", Opacity: 80}, restored.Sequence+1)
	if err != nil {
		t.Fatal(err)
	}
	if got.Shape != "square" || got.Opacity != 80 || got.Sequence != 43 {
		t.Fatalf("appearance after reloading controls = %+v", got)
	}
	saved, ok := app.store.Load()
	if !ok || saved.Shape != mapwindow.ShapeSquare || saved.Opacity != 80 {
		t.Fatalf("persisted appearance after reload = %+v, loaded=%t", saved, ok)
	}
}

func TestMapWindow_MapFilterChangesBecomeLastUsedDefaults(t *testing.T) {
	app := &MapWindowApp{
		store: mapwindow.NewStore(filepath.Join(t.TempDir(), "mapwindow.json")),
		state: mapwindow.Defaults(),
	}
	want := mapwindow.MapFilterState{
		HiddenLayers:      []string{"spawn_boss_reshala"},
		HasFilterFlags:    true,
		AlwaysShowSnipers: true,
	}
	if err := app.SetMapFilters("customs", want, 1); err != nil {
		t.Fatal(err)
	}

	prefs := app.GetMapPreferences()
	if !prefs.HasGlobalFilters || prefs.GlobalFilters == nil || len(prefs.GlobalFilters.HiddenLayers) != 1 ||
		prefs.GlobalFilters.HiddenLayers[0] != want.HiddenLayers[0] || !prefs.GlobalFilters.HasFilterFlags ||
		!prefs.GlobalFilters.AlwaysShowSnipers {
		t.Fatalf("global last-used filters = %+v, want %+v", prefs.GlobalFilters, want)
	}
	if len(prefs.FiltersByMap) != 0 {
		t.Fatalf("map-specific filter overrides were retained: %+v", prefs.FiltersByMap)
	}

	if err := app.ResetMapPreferences("customs", 2); err != nil {
		t.Fatal(err)
	}
	prefs = app.GetMapPreferences()
	if _, ok := prefs.FiltersByMap["customs"]; ok {
		t.Fatal("reset map should remove its override and inherit global filters")
	}
	if prefs.GlobalFilters == nil || len(prefs.GlobalFilters.HiddenLayers) != 1 ||
		prefs.GlobalFilters.HiddenLayers[0] != want.HiddenLayers[0] || !prefs.GlobalFilters.HasFilterFlags ||
		!prefs.GlobalFilters.AlwaysShowSnipers {
		t.Fatalf("reset map changed global filters: %+v", prefs.GlobalFilters)
	}
}

func TestMapWindow_GlobalFiltersHideLegacyPerMapOverrides(t *testing.T) {
	state := mapwindow.Defaults()
	state.Preferences.HasGlobalFilters = true
	state.Preferences.GlobalFilters = &mapwindow.MapFilterState{HiddenLayers: []string{"global-layer"}}
	state.Preferences.FiltersByMap["customs"] = mapwindow.MapFilterState{HiddenLayers: []string{"old-customs-layer"}}
	app := &MapWindowApp{state: state}

	prefs := app.GetMapPreferences()
	if len(prefs.FiltersByMap) != 0 {
		t.Fatalf("legacy per-map filters shadow global preferences: %+v", prefs.FiltersByMap)
	}
	if prefs.GlobalFilters == nil || len(prefs.GlobalFilters.HiddenLayers) != 1 || prefs.GlobalFilters.HiddenLayers[0] != "global-layer" {
		t.Fatalf("global filters = %+v", prefs.GlobalFilters)
	}
}
