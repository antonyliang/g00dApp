package autostart

import (
	"errors"
	"fmt"
	"io/fs"
	"testing"
)

func TestIgnoreMissing(t *testing.T) {
	denied := errors.New("denied")
	for _, tc := range []struct{ err, want error }{
		{nil, nil},
		{fs.ErrNotExist, nil},
		{fmt.Errorf("delete value: %w", fs.ErrNotExist), nil},
		{denied, denied},
	} {
		if got := ignoreMissing(tc.err); got != tc.want {
			t.Errorf("ignoreMissing(%v) = %v, want %v", tc.err, got, tc.want)
		}
	}
}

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
