package mapwindow

import "testing"

func TestCenteredRectUsesCurrentMonitorAndClampsToWorkArea(t *testing.T) {
	monitors := []Rect{{X: 0, Y: 0, W: 1920, H: 1040}, {X: 1920, Y: 0, W: 1280, H: 720}}
	got := CenteredRect(Rect{W: 1400, H: 900}, Rect{X: 2100, Y: 100, W: 500, H: 500}, monitors, 0)
	want := Rect{X: 1920, Y: 0, W: 1280, H: 720}
	if got != want {
		t.Fatalf("CenteredRect() = %+v, want %+v", got, want)
	}
}

func TestCenteredRectFallsBackToCurrentCenterWithoutMonitors(t *testing.T) {
	got := CenteredRect(Rect{W: 800, H: 600}, Rect{X: 100, Y: 200, W: 500, H: 400}, nil, 0)
	want := Rect{X: -50, Y: 100, W: 800, H: 600}
	if got != want {
		t.Fatalf("CenteredRect() = %+v, want %+v", got, want)
	}
}
