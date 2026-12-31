package main

import (
	"errors"
	"os"

	"g00dApp/internal/constants"

	"golang.org/x/sys/windows/registry"
)

func removeLegacyLoginEntry() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	key, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Run`, registry.QUERY_VALUE|registry.SET_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer key.Close()
	command, kind, err := key.GetStringValue(constants.AppName)
	if errors.Is(err, registry.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if kind == registry.SZ && isLegacyLoginCommand(command, exe) {
		return key.DeleteValue(constants.AppName)
	}
	return nil
}
