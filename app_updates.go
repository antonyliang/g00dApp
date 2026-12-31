package main

import (
	"context"
	"errors"
	"time"

	"g00dApp/internal/updater"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// CheckForUpdate only reads release metadata. Installing always requires
// a separate action for the exact version shown in Settings.
func (a *App) CheckForUpdate() (updater.Release, error) {
	ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
	defer cancel()
	return updater.Check(ctx)
}

func (a *App) InstallUpdate(version string) error {
	if !a.installing.CompareAndSwap(false, true) {
		return errors.New("an update is already in progress")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 5*time.Minute)
	defer cancel()
	if err := updater.Install(ctx, version); err != nil {
		a.installing.Store(false)
		return err
	}
	a.isQuitting.Store(true)
	runtime.Quit(a.ctx)
	return nil
}
