package main

import (
	"testing"

	"github.com/DaniHRE/tarkov-squad-companion/internal/overlay"
)

func TestSyncPartyOverlayValidatesAndAcceptsCurrentMembers(t *testing.T) {
	app := &App{overlayServer: overlay.NewServer(44444, NewLogger(10))}
	member := PartyOverlayMember{
		UserID:      "b3f3f1ae-55a2-4e60-9b30-17507e1ea4ac",
		DisplayName: "Squadmate",
		Map:         "customs",
		X:           12,
		Y:           4,
		Z:           -8,
		Rotation:    359.5,
	}
	if err := app.SyncPartyOverlay([]PartyOverlayMember{member}); err != nil {
		t.Fatalf("SyncPartyOverlay(valid) error = %v", err)
	}

	member.UserID = "not-a-user-id"
	if err := app.SyncPartyOverlay([]PartyOverlayMember{member}); err == nil {
		t.Fatal("SyncPartyOverlay accepted an invalid user ID")
	}
}

func TestSyncPartyOverlayRejectsInvalidPositionAndCapacity(t *testing.T) {
	app := &App{overlayServer: overlay.NewServer(44444, NewLogger(10))}
	member := PartyOverlayMember{
		UserID:      "b3f3f1ae-55a2-4e60-9b30-17507e1ea4ac",
		DisplayName: "Squadmate",
		Map:         "customs",
		X:           1e9,
		Rotation:    20,
	}
	if err := app.SyncPartyOverlay([]PartyOverlayMember{member}); err == nil {
		t.Fatal("SyncPartyOverlay accepted an out-of-range position")
	}
	if err := app.SyncPartyOverlay(make([]PartyOverlayMember, 5)); err == nil {
		t.Fatal("SyncPartyOverlay accepted more than four remote members")
	}
}
