//go:build !windows

package main

import "errors"

func openSteam(string) error {
	return errors.New("launching Kovaak's requires Windows and Steam")
}
