//go:build windows

package updater

import (
	"os"

	"golang.org/x/sys/windows"
)

// WaitForParent runs before Wails acquires its single-instance lock. The new
// process can already be running while the old UI is shutting down.
func WaitForParent() {
	parent, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(os.Getppid()))
	if err != nil {
		return // Parent already exited.
	}
	defer windows.CloseHandle(parent)
	windows.WaitForSingleObject(parent, 30000)
}
