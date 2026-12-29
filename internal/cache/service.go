package cache

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"

	"g00dApp/internal/atomicfile"
	"g00dApp/internal/settings"
)

// Service manages application cache.
type Service struct {
	mu      sync.Mutex
	diskMu  sync.RWMutex
	onClear []func()
}

// NewService creates a new cache service.
func NewService() *Service {
	return &Service{}
}

// RegisterOnClear registers a callback to be run when the cache is cleared.
func (s *Service) RegisterOnClear(fn func()) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onClear = append(s.onClear, fn)
}

// ClearAll orders disk removal against saves. Saves that begin after the clear
// may repopulate the cache. Callbacks run after disk locks are released and may
// safely save, load, or register another callback.
func (s *Service) ClearAll() error {
	s.diskMu.Lock()
	err := clearDirectory()
	s.diskMu.Unlock()
	if err != nil {
		return err
	}
	s.mu.Lock()
	callbacks := append([]func(){}, s.onClear...)
	s.mu.Unlock()
	for _, fn := range callbacks {
		fn()
	}
	return nil
}

func clearDirectory() error {
	dir, err := settings.GetConfigDir()
	if err != nil {
		return err
	}
	cacheDir := filepath.Join(dir, "cache")
	if err := os.RemoveAll(cacheDir); err != nil {
		return err
	}
	return os.MkdirAll(cacheDir, 0o755)
}

// Save writes the given data to a JSON file in the cache directory.
func (s *Service) Save(filename string, data any) error {
	encoded, err := json.Marshal(data)
	if err != nil {
		return err
	}
	dir, err := settings.GetConfigDir()
	if err != nil {
		return err
	}
	s.diskMu.Lock()
	defer s.diskMu.Unlock()
	return atomicfile.Write(filepath.Join(dir, "cache", filename), append(encoded, '\n'), 0o600)
}

// Load reads data from a JSON file in the cache directory.
func (s *Service) Load(filename string, dest any) error {
	s.diskMu.RLock()
	defer s.diskMu.RUnlock()
	dir, err := settings.GetConfigDir()
	if err != nil {
		return err
	}
	path := filepath.Join(dir, "cache", filename)

	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	return json.NewDecoder(f).Decode(dest)
}

// Delete removes a single cache file. A missing file is not an error, so callers
// can use it to invalidate a cache unconditionally.
func (s *Service) Delete(filename string) error {
	s.diskMu.Lock()
	defer s.diskMu.Unlock()
	dir, err := settings.GetConfigDir()
	if err != nil {
		return err
	}
	path := filepath.Join(dir, "cache", filename)
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

// Exists checks if a cache file exists.
func (s *Service) Exists(filename string) bool {
	s.diskMu.RLock()
	defer s.diskMu.RUnlock()
	dir, err := settings.GetConfigDir()
	if err != nil {
		return false
	}
	path := filepath.Join(dir, "cache", filename)
	_, err = os.Stat(path)
	return err == nil
}
