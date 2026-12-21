package main

import (
	"fmt"
	"math"
	"regexp"
	"strings"

	"github.com/DaniHRE/tarkov-squad-companion/internal/overlay"
)

var partyOverlayUserIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
var partyOverlayMapIDPattern = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)

// PartyOverlayMember contains the small, current position snapshot needed by the local map.
type PartyOverlayMember struct {
	UserID      string  `json:"userId"`
	DisplayName string  `json:"displayName"`
	Map         string  `json:"map"`
	X           float64 `json:"x"`
	Y           float64 `json:"y"`
	Z           float64 `json:"z"`
	Rotation    float64 `json:"rotation"`
}

// SyncPartyOverlay replaces local map markers with the authenticated Supabase roster snapshot.
func (a *App) SyncPartyOverlay(members []PartyOverlayMember) error {
	if len(members) > 4 {
		return fmt.Errorf("party overlay cannot contain more than 4 remote members")
	}

	positions := make([]overlay.PartyPosition, 0, len(members))
	seen := make(map[string]struct{}, len(members))
	for _, member := range members {
		userID := strings.ToLower(strings.TrimSpace(member.UserID))
		name := strings.TrimSpace(member.DisplayName)
		mapID := strings.TrimSpace(member.Map)
		if !partyOverlayUserIDPattern.MatchString(userID) || name == "" || len([]rune(name)) > 24 || mapID == "" || len(mapID) > 64 {
			return fmt.Errorf("party overlay member payload is invalid")
		}
		if _, exists := seen[userID]; exists {
			return fmt.Errorf("party overlay member IDs must be unique")
		}
		seen[userID] = struct{}{}
		for _, value := range []float64{member.X, member.Y, member.Z, member.Rotation} {
			if math.IsNaN(value) || math.IsInf(value, 0) || math.Abs(value) > 1_000_000 {
				return fmt.Errorf("party overlay position is invalid")
			}
		}
		if member.Rotation < 0 || member.Rotation >= 360 || !partyOverlayMapIDPattern.MatchString(mapID) {
			return fmt.Errorf("party overlay map or rotation is invalid")
		}
		positions = append(positions, overlay.PartyPosition{
			RemoteID:    userID,
			DisplayName: name,
			Map:         mapID,
			Position:    map[string]interface{}{"x": member.X, "y": member.Y, "z": member.Z},
			Rotation:    member.Rotation,
		})
	}

	a.stateMutex.RLock()
	server := a.overlayServer
	a.stateMutex.RUnlock()
	if server == nil {
		return fmt.Errorf("local map overlay is unavailable")
	}
	server.ReplacePartyPositions(positions)
	return nil
}
