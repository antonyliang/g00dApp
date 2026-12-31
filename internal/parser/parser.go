package parser

import (
	"encoding/csv"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	// Example: "Air Tracking 180 - Challenge - 2025.09.09-16.57.00 Stats.csv"
	//
	// The scenario name is captured greedily so names that themselves contain
	// " - " (e.g. "Popcorn Sparky - Easy", "1w6ts - reload") are kept whole
	// rather than truncated at their first " - ". Only the trailing
	// " - <mode> - <datetime> Stats.csv" is stripped: the mode segment (`.+?`)
	// is matched lazily so the greedy name yields everything before it. This
	// keeps the filename-derived name in step with the CSV "Scenario" field, so
	// on-disk play-count and history lookups (which key by this name) match the
	// name the UI shows.
	filenameRe = regexp.MustCompile(`^(?P<name>.+)\s-\s.+?\s-\s(?P<dt>\d{4}\.\d{2}\.\d{2}-\d{2}\.\d{2}\.\d{2})\sStats\.csv$`)
	dtLayout   = "2006.01.02-15.04.05"
)

// FilenameInfo represents parsed info from a stats filename.
type FilenameInfo struct {
	ScenarioName string
	DatePlayed   time.Time
}

// ParseFilename extracts scenario name and timestamp from a Kovaak's stats filename.
func ParseFilename(filename string) (FilenameInfo, error) {
	base := filepath.Base(filename)
	m := filenameRe.FindStringSubmatch(base)
	if m == nil {
		return FilenameInfo{}, fmt.Errorf("filename did not match expected format: %s", base)
	}
	name := m[1]
	dtStr := m[2]
	t, err := time.ParseInLocation(dtLayout, dtStr, time.Local)
	if err != nil {
		return FilenameInfo{}, err
	}
	return FilenameInfo{ScenarioName: name, DatePlayed: t}, nil
}

// ParseStatsFile parses a Kovaak's CSV stats file into events and stats map.
// The file format contains a CSV section (events/kill rows) followed by a key-value section separated by ":,".
func ParseStatsFile(path string) (events [][]string, stats map[string]any, err error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, err
	}
	text, err := decodeText(data)
	if err != nil {
		return nil, nil, err
	}
	stats = make(map[string]any)
	inStats := false
	for line := range strings.Lines(text) {
		line = strings.TrimRight(line, "\r\n")
		if line == "" {
			continue
		}
		// Every line from the first ":," on is a key and a value.
		key, value, isPair := strings.Cut(line, ":,")
		inStats = inStats || isPair
		if isPair {
			stats[strings.TrimSpace(key)] = coerce(strings.TrimSpace(value))
		}
		if inStats {
			continue
		}
		rec, err := parseCSVLine(line)
		if err != nil {
			return nil, nil, err
		}
		// Files hold other tables too (e.g. a weapon summary); keep only kills.
		if isKillEventRow(rec) {
			events = append(events, rec)
		}
	}
	return events, stats, nil
}

// coerce returns val as an int or float64 when it is one. "NaN" and "Infinity" stay
// text: JSON has no such numbers, so one would make every save that holds it fail.
func coerce(val string) any {
	if i, err := strconv.Atoi(val); err == nil {
		return i
	}
	if f, err := strconv.ParseFloat(val, 64); err == nil && !math.IsNaN(f) && !math.IsInf(f, 0) {
		return f
	}
	return val
}

func parseCSVLine(line string) ([]string, error) {
	r := csv.NewReader(strings.NewReader(line))
	r.TrimLeadingSpace = true
	r.FieldsPerRecord = -1
	rec, err := r.Read()
	if err != nil {
		return nil, err
	}
	return rec, nil
}

func isInt(s string) bool {
	_, err := strconv.Atoi(strings.TrimSpace(s))
	return err == nil
}

// isKillEventRow returns true if the CSV record appears to be a per-kill event row.
// Expectation: first field is an integer index, second field is a time-of-day like 17:56:30.198
func isKillEventRow(rec []string) bool {
	if len(rec) < 2 {
		return false
	}
	if !isInt(rec[0]) {
		return false
	}
	// Optional sanity check: time-of-day in HH:MM:SS(.fraction)?
	s := strings.TrimSpace(rec[1])
	// Fast path without regex: check separators and digits
	// HH:MM:SS prefix
	if len(s) < 8 {
		return false
	}
	if !(s[2] == ':' && s[5] == ':') {
		return false
	}
	for _, ch := range []byte{s[0], s[1], s[3], s[4], s[6], s[7]} {
		if ch < '0' || ch > '9' {
			return false
		}
	}
	// Optional fractional seconds allowed but not required
	return true
}
