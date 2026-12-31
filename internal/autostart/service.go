package autostart

import (
	"errors"
	"io/fs"
)

// Service handles the registration of the application to start automatically on login.
type Service struct{}

func NewService() *Service {
	return &Service{}
}

// ignoreMissing makes removing a registration that does not exist a success.
func ignoreMissing(err error) error {
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}

// launchCommand is the command line to register: the quoted executable, so a
// path with spaces stays one argument, followed by args as given.
func launchCommand(exePath, args string) string {
	quoted := `"` + exePath + `"`
	if args == "" {
		return quoted
	}
	return quoted + " " + args
}
