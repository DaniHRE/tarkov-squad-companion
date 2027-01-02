package updater

import (
	"encoding/base64"
	"encoding/binary"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestWindowsRestartPowerShellPreservesUnicodeAndShellCharacters(t *testing.T) {
	exePath := `C:\Users\julio\OneDrive\Área de Trabalho\Player's %APPDATA%\TarkovSquadCompanion.exe`
	command := windowsRestartPowerShell(exePath, 1234)

	if !strings.Contains(command, `'C:\Users\julio\OneDrive\Área de Trabalho\Player''s %APPDATA%\TarkovSquadCompanion.exe'`) {
		t.Fatalf("restart command did not preserve the executable path safely: %s", command)
	}
	if !strings.Contains(command, "Wait-Process -Id 1234") {
		t.Fatalf("restart command does not wait for the current process: %s", command)
	}
	if !strings.Contains(command, `-Destination 'C:\Users\julio\OneDrive\Área de Trabalho\Player''s %APPDATA%\TarkovCompanion.exe' -Force`) {
		t.Fatalf("restart command does not migrate the executable to the Tarkov Companion filename: %s", command)
	}
	if !strings.Contains(command, `-WorkingDirectory 'C:\Users\julio\OneDrive\Área de Trabalho\Player''s %APPDATA%'`) {
		t.Fatalf("restart command does not set the executable directory: %s", command)
	}

	decoded, err := base64.StdEncoding.DecodeString(encodePowerShellCommand(command))
	if err != nil {
		t.Fatalf("decode encoded PowerShell command: %v", err)
	}
	units := make([]uint16, len(decoded)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(decoded[i*2:])
	}
	if got := string(utf16.Decode(units)); got != command {
		t.Fatalf("encoded command round-trip mismatch\n got: %s\nwant: %s", got, command)
	}
}
