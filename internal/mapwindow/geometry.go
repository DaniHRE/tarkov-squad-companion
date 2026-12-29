package mapwindow

// CenteredRect scales a requested rectangle into the work area of the monitor
// containing current and centres it there. If monitor enumeration is
// unavailable, it preserves current's centre as a safe fallback.
func CenteredRect(size, current Rect, monitors []Rect, primary int) Rect {
	if len(monitors) == 0 {
		if current.IsZero() {
			return size
		}
		return Rect{X: current.X + (current.W-size.W)/2, Y: current.Y + (current.H-size.H)/2, W: size.W, H: size.H}
	}
	if primary < 0 || primary >= len(monitors) {
		primary = 0
	}
	monitor := monitors[primary]
	if !current.IsZero() {
		monitor = monitors[pickMonitor(current, monitors)]
	}
	size.W = min(max(size.W, 1), monitor.W)
	size.H = min(max(size.H, 1), monitor.H)
	return Rect{
		X: monitor.X + (monitor.W-size.W)/2,
		Y: monitor.Y + (monitor.H-size.H)/2,
		W: size.W,
		H: size.H,
	}
}
