//go:build windows && !dev

package main

import "testing"

func TestMapMKeyTransitionIgnoresRepeatUntilRelease(t *testing.T) {
	down, fire := mapMKeyTransition(false, false)
	if !down || !fire {
		t.Fatalf("first keydown = (%v, %v), want (true, true)", down, fire)
	}
	down, fire = mapMKeyTransition(down, false)
	if !down || fire {
		t.Fatalf("repeat keydown = (%v, %v), want (true, false)", down, fire)
	}
	down, fire = mapMKeyTransition(down, true)
	if down || fire {
		t.Fatalf("keyup = (%v, %v), want (false, false)", down, fire)
	}
	down, fire = mapMKeyTransition(down, false)
	if !down || !fire {
		t.Fatalf("keydown after release = (%v, %v), want (true, true)", down, fire)
	}
}

func TestGlobalMapShortcutOnlyRunsForTarkov(t *testing.T) {
	if !shouldHandleGlobalMapM(20, `C:\Games\EscapeFromTarkov.exe`) {
		t.Fatal("Tarkov foreground should toggle")
	}
	if shouldHandleGlobalMapM(20, `C:\Apps\notepad.exe`) {
		t.Fatal("other foreground app should be ignored")
	}
	if shouldHandleGlobalMapM(0, "") {
		t.Fatal("missing foreground window should be ignored")
	}
}
