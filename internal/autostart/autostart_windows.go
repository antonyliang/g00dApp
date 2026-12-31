//go:build windows

package autostart

import (
	"g00dApp/internal/constants"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows/registry"
)

const (
	registryKey = `Software\Microsoft\Windows\CurrentVersion\Run`
	appName     = constants.AppName
)

func (s *Service) Enable(args string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	// Ensure we use the absolute path
	exePath, err := filepath.Abs(exe)
	if err != nil {
		return err
	}

	k, err := registry.OpenKey(registry.CURRENT_USER, registryKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()

	return k.SetStringValue(appName, launchCommand(exePath, args))
}

func (s *Service) Disable() error {
	k, err := registry.OpenKey(registry.CURRENT_USER, registryKey, registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return ignoreMissing(err)
	}
	defer k.Close()

	return ignoreMissing(k.DeleteValue(appName))
}
