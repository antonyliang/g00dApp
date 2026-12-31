package updater

import (
	"context"
	"debug/buildinfo"
	"debug/pe"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

// Install keeps the user's filename (including for renamed portable copies)
// and directory, so shortcuts and the login entry continue to work.
func Install(ctx context.Context, version string) error {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		return errors.New("in-app updates require the Windows x64 portable build")
	}
	current, err := os.Executable()
	if err != nil {
		return err
	}
	next, err := Download(ctx, version, filepath.Dir(current))
	if err != nil {
		return fmt.Errorf("could not prepare the update: %w", err)
	}
	defer os.Remove(next)
	if err := checkExecutable(next); err != nil {
		return fmt.Errorf("invalid Windows update: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return swapAndLaunch(current, next, func(path string) error {
		cmd := exec.Command(path, "--after-update")
		cmd.Dir = filepath.Dir(path)
		return cmd.Start()
	})
}

func checkExecutable(path string) error {
	info, err := buildinfo.ReadFile(path)
	if err != nil {
		return err
	}
	if info.Path != "g00dApp" {
		return errors.New("unexpected application")
	}
	image, err := pe.Open(path)
	if err != nil {
		return err
	}
	defer image.Close()
	if image.Machine != pe.IMAGE_FILE_MACHINE_AMD64 {
		return errors.New("expected a Windows x64 application")
	}
	return nil
}

// Windows permits renaming a running executable, but not overwriting its
// mapped image. Keep one previous version for recovery after a successful swap.
func swapAndLaunch(current, next string, launch func(string) error) error {
	backup := current + ".previous"
	if entry, err := os.Lstat(backup); err == nil {
		if !entry.Mode().IsRegular() || checkExecutable(backup) != nil {
			return fmt.Errorf("move the existing file at %s before updating", backup)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := os.Rename(current, backup); err != nil {
		return fmt.Errorf("cannot back up the running app: %w", err)
	}
	err := os.Rename(next, current)
	if err == nil {
		err = launch(current)
	}
	if err == nil {
		return nil
	}
	if rollback := os.Rename(backup, current); rollback != nil {
		return fmt.Errorf("update failed (%v). Restore the previous executable from %s: %w", err, backup, rollback)
	}
	return fmt.Errorf("update failed, previous version restored: %w", err)
}
