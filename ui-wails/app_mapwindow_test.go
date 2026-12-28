package main

import (
	"path/filepath"
	"testing"

	"github.com/DaniHRE/tarkov-squad-companion/internal/mapwindow"
)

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
	if got := prefs.FiltersByMap["customs"]; len(got.HiddenLayers) != 1 || got.HiddenLayers[0] != "spawn_boss_reshala" {
		t.Fatalf("customs filter override = %+v", got)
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
