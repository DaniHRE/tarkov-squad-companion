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
