package position

import "testing"

func TestAnalyzeScreenshotStandardEFTFilenameCaseInsensitive(t *testing.T) {
	detector := NewDetector()
	filename := `EscapeFromTarkov_2026-12-22_12-30-00_25.85_-8.95_90.0.png`

	got, err := detector.AnalyzeScreenshot(filename)
	if err != nil {
		t.Fatalf("AnalyzeScreenshot(%q) error = %v", filename, err)
	}

	if got.X != 25.85 || got.Y != -8.95 || got.Rotation != 90 {
		t.Fatalf("position = (%v, %v, %v), want (25.85, -8.95, 90)", got.X, got.Y, got.Rotation)
	}
	if got.Source != "filename_standard" {
		t.Errorf("source = %q, want filename_standard", got.Source)
	}
}
