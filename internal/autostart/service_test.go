package autostart

import "testing"

func TestLaunchCommandQuotesTheExecutable(t *testing.T) {
	const exe = `C:\Program Files\g00dApp\g00dApp.exe`
	for args, want := range map[string]string{
		"":          `"` + exe + `"`,
		"--monitor": `"` + exe + `" --monitor`,
	} {
		if got := launchCommand(exe, args); got != want {
			t.Errorf("launchCommand(%q) = %s, want %s", args, got, want)
		}
	}
}
