package cache

import (
	"testing"
)

type payload struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

// TestSaveLoadExistsDelete exercises the cache file lifecycle against an isolated
// HOME so it never touches the developer's real ~/.g00dApp directory.
func TestSaveLoadExistsDelete(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()

	const name = "test.json"
	if s.Exists(name) {
		t.Fatal("file should not exist before save")
	}

	want := payload{Name: "hello", Count: 7}
	if err := s.Save(name, want); err != nil {
		t.Fatalf("Save: %v", err)
	}
	if !s.Exists(name) {
		t.Fatal("file should exist after save")
	}

	var got payload
	if err := s.Load(name, &got); err != nil {
		t.Fatalf("Load: %v", err)
	}
	if got != want {
		t.Fatalf("Load = %+v, want %+v", got, want)
	}

	if err := s.Delete(name); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if s.Exists(name) {
		t.Fatal("file should not exist after delete")
	}

	// Deleting a missing file is a no-op, not an error.
	if err := s.Delete(name); err != nil {
		t.Fatalf("Delete of missing file should be nil, got %v", err)
	}
}

func TestClearCallbacksCanUseCacheAndRegisterCallbacks(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	called := 0
	s.RegisterOnClear(func() {
		called++
		if err := s.Save("after.json", payload{Name: "after"}); err != nil {
			t.Error(err)
		}
		s.RegisterOnClear(func() { called++ })
	})
	if err := s.ClearAll(); err != nil {
		t.Fatal(err)
	}
	if called != 1 || !s.Exists("after.json") {
		t.Fatal("callback did not run after clear")
	}
	if err := s.ClearAll(); err != nil {
		t.Fatal(err)
	}
	if called != 3 {
		t.Fatalf("callbacks=%d", called)
	}
}

func TestFailedMarshalPreservesExistingCache(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	if err := s.Save("data.json", payload{Name: "before"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Save("data.json", make(chan int)); err == nil {
		t.Fatal("unsupported value accepted")
	}
	var got payload
	if err := s.Load("data.json", &got); err != nil || got.Name != "before" {
		t.Fatalf("got %+v error=%v", got, err)
	}
}
