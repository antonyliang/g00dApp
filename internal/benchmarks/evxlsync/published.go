package evxlsync

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"g00dApp/internal/models"
)

// Besides the list in its scripts, evxl.app serves the benchmarks its users
// publish from the benchmark builder, and merges them into the list in the
// browser. This file does the same merge.

// Publication is a benchmark published on evxl.app by a user.
type Publication struct {
	Platform   string `json:"platform"`
	Visibility string `json:"visibility"`
	Review     string `json:"review"`
	// Source names the listed benchmark this is an edit of; "" for a new one.
	Source    string          `json:"source"`
	Benchmark json.RawMessage `json:"benchmark"`
}

// Published is what evxl.app's API adds to the list in its scripts.
type Published struct {
	Publications []Publication
	// Unlisted names listed benchmarks that evxl.app no longer shows.
	Unlisted []string
}

const kovaaksPlatform = "kovaaks"

// ParsePublications decodes one page of publications and the cursor of the
// next page, "" on the last.
func ParsePublications(data []byte) ([]Publication, string, error) {
	var page struct {
		Items *[]Publication `json:"items"`
		Next  string         `json:"next"`
	}
	if err := json.Unmarshal(data, &page); err != nil {
		return nil, "", fmt.Errorf("decode published benchmarks: %w", err)
	}
	if page.Items == nil {
		return nil, "", errors.New("decode published benchmarks: no items")
	}
	return *page.Items, page.Next, nil
}

// ParseUnlisted decodes the names of the KovaaK's benchmarks taken off the list.
func ParseUnlisted(data []byte) ([]string, error) {
	var byPlatform map[string][]string
	if err := json.Unmarshal(data, &byPlatform); err != nil {
		return nil, fmt.Errorf("decode unlisted benchmarks: %w", err)
	}
	return byPlatform[kovaaksPlatform], nil
}

// ApplyPublished returns the list as evxl.app shows it: without unlisted
// benchmarks, with approved edits applied, and with new benchmarks at the end.
// Users write publications, so one that can't be used is skipped with a
// warning instead of failing the sync.
func ApplyPublished(listed []Entry, published Published) ([]Entry, []string) {
	out := slices.DeleteFunc(slices.Clone(listed), func(e Entry) bool {
		return slices.Contains(published.Unlisted, e.Name)
	})
	var warnings []string
	for _, p := range published.Publications {
		if !isShown(p) {
			continue
		}
		next, err := applyPublication(out, p)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("skipped a published benchmark: %v", err))
			continue
		}
		out = next
	}
	return out, warnings
}

// isShown reports whether evxl.app shows the publication to everyone. New
// benchmarks are shown while they await review; edits only once approved.
func isShown(p Publication) bool {
	onKovaaks := p.Platform == kovaaksPlatform || p.Platform == ""
	held := p.Review == "changes" || p.Source != "" && p.Review == "pending"
	return onKovaaks && p.Visibility == "public" && !held
}

func applyPublication(entries []Entry, p Publication) ([]Entry, error) {
	bench, err := decodePublished(p.Benchmark)
	if err != nil {
		return nil, err
	}
	i := indexOf(entries, bench.BenchmarkName)
	if p.Source == "" {
		if i >= 0 {
			return entries, nil // the listed benchmark keeps its name
		}
		return append(slices.Clone(entries), Entry{Name: bench.BenchmarkName, Raw: p.Benchmark}), nil
	}
	if i < 0 || p.Source != bench.BenchmarkName {
		return entries, nil // an edit of a benchmark that is gone or was renamed
	}
	edited, err := applyEdit(entries[i].Raw, p.Benchmark, bench)
	if err != nil {
		return nil, fmt.Errorf("%q: %w", bench.BenchmarkName, err)
	}
	out := slices.Clone(entries)
	out[i].Raw = edited
	return out, nil
}

// decodePublished checks that a publication holds a benchmark the app can use.
func decodePublished(raw json.RawMessage) (models.Benchmark, error) {
	var b models.Benchmark
	if err := json.Unmarshal(raw, &b); err != nil {
		return models.Benchmark{}, fmt.Errorf("%q: %w", b.BenchmarkName, err)
	}
	if b.BenchmarkName == "" {
		return models.Benchmark{}, errors.New("no benchmark name")
	}
	if len(b.Difficulties) == 0 {
		return models.Benchmark{}, fmt.Errorf("%q: no difficulties", b.BenchmarkName)
	}
	for _, d := range b.Difficulties {
		if d.KovaaksBenchmarkID <= 0 {
			return models.Benchmark{}, fmt.Errorf("%q: difficulty %q has no KovaaK's benchmark id", b.BenchmarkName, d.DifficultyName)
		}
	}
	return b, nil
}

// applyEdit lays a published edit over the listed benchmark. As on evxl.app, an
// edit written for other difficulties than the listed ones is out of date and
// changes nothing.
func applyEdit(listed, edit json.RawMessage, edited models.Benchmark) (json.RawMessage, error) {
	var current models.Benchmark
	if err := json.Unmarshal(listed, &current); err != nil {
		return nil, err
	}
	if !slices.EqualFunc(current.Difficulties, edited.Difficulties, sameDifficulty) {
		return listed, nil
	}
	var fields struct {
		AimGroup        string            `json:"aimGroup"`
		RankCalculation string            `json:"rankCalculation"`
		Difficulties    []json.RawMessage `json:"difficulties"`
	}
	if err := json.Unmarshal(edit, &fields); err != nil {
		return nil, err
	}
	kept := []string{"dateAdded", "difficulties"}
	if fields.RankCalculation == "" {
		kept = append(kept, "rankCalculation")
	}
	if fields.AimGroup == "" {
		kept = append(kept, "aimGroup", "abbreviation")
	}
	merged, err := overlay(listed, edit, kept)
	if err != nil {
		return nil, err
	}
	next := 0
	return mapField(merged, "difficulties", func(list json.RawMessage) (json.RawMessage, error) {
		return mapElements(list, func(difficulty json.RawMessage) (json.RawMessage, error) {
			over := fields.Difficulties[next]
			next++
			return overlay(difficulty, over, nil)
		})
	})
}

func sameDifficulty(a, b models.BenchmarkDifficulty) bool {
	return a.KovaaksBenchmarkID == b.KovaaksBenchmarkID && a.DifficultyName == b.DifficultyName
}

// overlay returns base with over's members replacing or following its own,
// except the kept ones, which stay as base has them. Key order is base's.
func overlay(base, over json.RawMessage, kept []string) (json.RawMessage, error) {
	members, err := splitObject(base)
	if err != nil {
		return nil, err
	}
	overrides, err := splitObject(over)
	if err != nil {
		return nil, err
	}
	for _, m := range overrides {
		if slices.Contains(kept, m.key) {
			continue
		}
		i := slices.IndexFunc(members, func(b member) bool { return b.key == m.key })
		if i < 0 {
			members = append(members, m)
		} else {
			members[i].value = m.value
		}
	}
	return joinObject(members)
}
