package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"slices"
	"sync"
	"time"

	"g00dApp/internal/atomicfile"
	"g00dApp/internal/models"
)

// Service owns settings snapshots and commits changes only after persistence succeeds.
type Service struct {
	mu      sync.RWMutex
	current models.Settings

	// unreadable is set while the file on disk holds data Load could not use. The
	// next commit must set that file aside instead of replacing it.
	unreadable bool
	// setAside is setAsideUnreadable; a field so tests can make it fail.
	setAside func(path string) error
}

func NewService() *Service {
	return &Service{current: Sanitize(Default()), setAside: setAsideUnreadable}
}

// Load preserves defaults for fields omitted by older files. It leaves a file it
// cannot read or parse in place; the first commit after that renames it.
func (s *Service) Load() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	path, err := Path()
	if err != nil {
		return err
	}
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		s.unreadable = false
		return s.commitLocked(Sanitize(Default()))
	}
	if err != nil {
		s.unreadable = true
		return err
	}
	loaded := Default()
	if err := json.Unmarshal(data, &loaded); err != nil {
		s.unreadable = true
		return fmt.Errorf("parse %s: %w", path, err)
	}
	s.unreadable = false
	s.current = cloneSettings(Sanitize(loaded))
	return nil
}

func (s *Service) Get() models.Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return cloneSettings(s.current)
}

func (s *Service) Update(next models.Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.commitLocked(Sanitize(cloneSettings(next)))
}

// UpdateConfig applies only configuration, keeping notes and favorites from the
// current transaction rather than from a possibly stale frontend snapshot.
func (s *Service) UpdateConfig(configuration models.Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.commitLocked(Sanitize(WithConfig(s.current, configuration)))
}

// ResetSelected computes selected resets against the latest state while locked.
func (s *Service) ResetSelected(defaults models.Settings, selection ResetSelection) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.commitLocked(Sanitize(Reset(s.current, defaults, selection)))
}

func (s *Service) commitLocked(next models.Settings) error {
	data, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return err
	}
	path, err := Path()
	if err != nil {
		return err
	}
	if s.unreadable {
		if err := s.setAside(path); err != nil {
			return fmt.Errorf("back up unreadable settings: %w", err)
		}
		s.unreadable = false
	}
	if err := atomicfile.Write(path, append(data, '\n'), 0o600); err != nil {
		return err
	}
	s.current = next
	return nil
}

// setAsideUnreadable renames path to an unused timestamped sibling. A file that
// no longer exists needs no backup.
func setAsideUnreadable(path string) error {
	backup, err := unusedBackupPath(path, time.Now())
	if err != nil {
		return err
	}
	if err := os.Rename(path, backup); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// unusedBackupPath names a backup of path that does not exist yet, numbering the
// ones taken within the same second. os.Rename would replace an existing file.
func unusedBackupPath(path string, at time.Time) (string, error) {
	base := path + ".unreadable-" + at.Format("20060102-150405")
	candidate := base
	for n := 2; ; n++ {
		_, err := os.Lstat(candidate)
		if errors.Is(err, fs.ErrNotExist) {
			return candidate, nil
		}
		if err != nil {
			return "", err
		}
		candidate = fmt.Sprintf("%s-%d", base, n)
	}
}

func (s *Service) GetFavoriteBenchmarks() []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return slices.Clone(s.current.FavoriteBenchmarks)
}

func (s *Service) SetFavoriteBenchmarks(ids []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := cloneSettings(s.current)
	next.FavoriteBenchmarks = append([]string(nil), ids...)
	return s.commitLocked(next)
}

// SetStatsDir changes only the watcher path, retaining unrelated concurrent edits.
func (s *Service) SetStatsDir(path string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := cloneSettings(s.current)
	next.StatsDir = path
	return s.commitLocked(Sanitize(next))
}

// SetAutostartEnabled changes only the independently controlled autostart flag.
func (s *Service) SetAutostartEnabled(enabled bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := cloneSettings(s.current)
	next.AutostartEnabled = enabled
	return s.commitLocked(next)
}

func (s *Service) SaveScenarioNote(scenario string, note models.ScenarioNote) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := cloneSettings(s.current)
	if next.ScenarioNotes == nil {
		next.ScenarioNotes = make(map[string]models.ScenarioNote)
	}
	next.ScenarioNotes[scenario] = note
	return s.commitLocked(next)
}
