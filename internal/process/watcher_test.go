package process

import (
	"context"
	"reflect"
	"testing"
	"time"
)

func TestWatchProcessTransitions(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ticks := make(chan time.Time)
	checked := make(chan struct{})
	done := make(chan struct{})
	states := []bool{false, true, true, false, false, true}
	var events []string
	w := NewWatcher("game", func() { events = append(events, "start") }, func() { events = append(events, "stop") })
	i := 0
	go func() {
		defer close(done)
		w.watch(ctx, func(name string) bool {
			if name != "game" {
				t.Error(name)
			}
			state := states[i]
			i++
			defer func() { checked <- struct{}{} }()
			return state
		}, ticks)
	}()
	for range states {
		ticks <- time.Time{}
		<-checked
	}
	close(ticks)
	<-done
	if !reflect.DeepEqual(events, []string{"start", "stop", "start"}) {
		t.Fatal(events)
	}
}

func TestCancellationDuringCheckSuppressesCallback(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	ticks := make(chan time.Time, 1)
	ticks <- time.Time{}
	entered := make(chan struct{})
	release := make(chan struct{})
	done := make(chan struct{})
	called := false
	w := NewWatcher("game", func() { called = true }, nil)
	go func() {
		defer close(done)
		w.watch(ctx, func(string) bool { close(entered); <-release; return true }, ticks)
	}()
	<-entered
	cancel()
	close(release)
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("watch did not stop")
	}
	if called {
		t.Fatal("callback after cancellation")
	}
}
