package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCheckStartupDirectory(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "not-a-folder")
	if err := os.WriteFile(file, []byte("log"), 0600); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name  string
		path  string
		state string
	}{
		{name: "not configured", state: "not_configured"},
		{name: "blank path", path: "  ", state: "not_configured"},
		{name: "readable directory", path: dir, state: "ready"},
		{name: "missing directory", path: filepath.Join(dir, "missing"), state: "missing"},
		{name: "file instead of directory", path: file, state: "not_directory"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			result := checkStartupDirectory(test.path)
			if result.State != test.state {
				t.Fatalf("state = %q, want %q", result.State, test.state)
			}
			if test.state == "ready" && result.Path != test.path {
				t.Fatalf("path = %q, want %q", result.Path, test.path)
			}
		})
	}
}
