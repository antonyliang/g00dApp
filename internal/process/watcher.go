package process

import (
	"context"
	"time"
)

// Watcher monitors for a process and triggers callbacks on state changes.
type Watcher struct {
	processName string
	onStart     func()
	onStop      func()
}

// NewWatcher creates a watcher that calls onStart when the process appears
// and onStop when it disappears. Pass nil for unused callbacks.
func NewWatcher(processName string, onStart, onStop func()) *Watcher {
	return &Watcher{
		processName: processName,
		onStart:     onStart,
		onStop:      onStop,
	}
}

func (w *Watcher) Start(ctx context.Context) {
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()

	w.watch(ctx, isRunning, ticker.C)
}

// watch keeps timing/process I/O in the shell. Tests drive ticks and checks
// directly, including cancellation while a process check is in flight.
func (w *Watcher) watch(ctx context.Context, check func(string) bool, ticks <-chan time.Time) {
	running := false
	for {
		select {
		case <-ctx.Done():
			return
		case _, ok := <-ticks:
			if !ok || ctx.Err() != nil {
				return
			}
			current := check(w.processName)
			if ctx.Err() != nil {
				return
			}
			if current != running {
				callback := w.onStop
				if current {
					callback = w.onStart
				}
				if callback != nil {
					callback()
				}
			}
			running = current
		}
	}
}
