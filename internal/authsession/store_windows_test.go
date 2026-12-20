//go:build windows

package authsession

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestSaveLoadAndClear(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "supabase-session.dat")
	session := []byte(`{"access_token":"test-token","refresh_token":"test-refresh"}`)
	if err := Save(path, session); err != nil {
		t.Fatalf("Save() error = %v", err)
	}
	stored, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("ReadFile() error = %v", err)
	}
	if bytes.Contains(stored, []byte("test-token")) || bytes.Contains(stored, []byte("test-refresh")) {
		t.Fatal("session was written to disk in plaintext")
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if !bytes.Equal(loaded, session) {
		t.Fatalf("Load() = %q, want %q", loaded, session)
	}
	updated := []byte(`{"access_token":"next-token","refresh_token":"next-refresh"}`)
	if err := Save(path, updated); err != nil {
		t.Fatalf("Save() over existing session error = %v", err)
	}
	loaded, err = Load(path)
	if err != nil {
		t.Fatalf("Load() after update error = %v", err)
	}
	if !bytes.Equal(loaded, updated) {
		t.Fatalf("Load() after update = %q, want %q", loaded, updated)
	}
	if err := Clear(path); err != nil {
		t.Fatalf("Clear() error = %v", err)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("session file still exists or stat failed: %v", err)
	}
}

func TestSaveRejectsInvalidSize(t *testing.T) {
	if err := Save(filepath.Join(t.TempDir(), "session.dat"), nil); err == nil {
		t.Fatal("Save() accepted an empty session")
	}
}
