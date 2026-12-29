// Package effects groups the Wails runtime calls that services make, so they can
// be constructed without a running Wails frontend.
package effects

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Effects are the event and log sinks available to a service.
type Effects struct {
	Emit   func(name string, data ...any)
	Warnf  func(format string, args ...any)
	Errorf func(format string, args ...any)
}

// Wails sends events and logs to the frontend that owns ctx.
func Wails(ctx context.Context) Effects {
	return Effects{
		Emit:   func(name string, data ...any) { runtime.EventsEmit(ctx, name, data...) },
		Warnf:  func(format string, args ...any) { runtime.LogWarningf(ctx, format, args...) },
		Errorf: func(format string, args ...any) { runtime.LogErrorf(ctx, format, args...) },
	}
}

// Discard drops every event and log line.
func Discard() Effects {
	drop := func(string, ...any) {}
	return Effects{Emit: drop, Warnf: drop, Errorf: drop}
}
