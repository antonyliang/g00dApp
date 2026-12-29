package evxlsync

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// Summary describes how one catalog differs from another.
type Summary struct {
	Added     []string // only in the new list, in its order
	Removed   []string // only in the old list, in its order
	Changed   []Change // in both but written differently, in new-list order
	Reordered bool     // entries present in both appear in a different order
}

// Change describes how one benchmark differs between the two lists.
type Change struct {
	Name         string
	Fields       []string // top-level fields that differ, other than difficulties
	Difficulties DifficultyChanges
}

// DifficultyChanges describes how a benchmark's difficulties differ, matched
// by difficultyName.
type DifficultyChanges struct {
	Added     []string
	Removed   []string
	Changed   []FieldChanges
	Reordered bool
}

// FieldChanges names the fields of one difficulty that differ.
type FieldChanges struct {
	Name   string
	Fields []string
}

// keyOrderField is reported in place of a field name when an object's values
// are unchanged but its keys appear in a different order.
const keyOrderField = "(key order)"

// IsEmpty reports whether the two lists would be written identically.
func (s Summary) IsEmpty() bool {
	return len(s.Added) == 0 && len(s.Removed) == 0 && len(s.Changed) == 0 && !s.Reordered
}

// Diff summarises what changes going from the prev catalog to next.
func Diff(prev, next []Entry) (Summary, error) {
	delta := compareLists(prev, next)
	var changes []Change
	for _, p := range delta.common {
		change, changed, err := compareEntry(p.prev, p.next)
		if err != nil {
			return Summary{}, fmt.Errorf("compare %q: %w", p.next.Name, err)
		}
		if changed {
			changes = append(changes, change)
		}
	}
	return Summary{
		Added:     delta.added,
		Removed:   delta.removed,
		Changed:   changes,
		Reordered: delta.reordered,
	}, nil
}

type entryPair struct{ prev, next Entry }

type listDelta struct {
	added, removed []string
	common         []entryPair // in next's order
	reordered      bool
}

// compareLists matches two named lists by name.
func compareLists(prev, next []Entry) listDelta {
	prevByName := make(map[string]Entry, len(prev))
	for _, e := range prev {
		prevByName[e.Name] = e
	}
	var delta listDelta
	for _, e := range next {
		if p, ok := prevByName[e.Name]; ok {
			delta.common = append(delta.common, entryPair{prev: p, next: e})
		} else {
			delta.added = append(delta.added, e.Name)
		}
	}
	delta.removed = LocalOnly(prev, next)
	nextNames := nameSet(next)
	var prevOrder []string
	for _, e := range prev {
		if _, ok := nextNames[e.Name]; ok {
			prevOrder = append(prevOrder, e.Name)
		}
	}
	nextOrder := make([]string, len(delta.common))
	for i, p := range delta.common {
		nextOrder[i] = p.next.Name
	}
	delta.reordered = !slices.Equal(prevOrder, nextOrder)
	return delta
}

func compareEntry(prev, next Entry) (Change, bool, error) {
	same, err := sameJSON(prev.Raw, next.Raw)
	if err != nil || same {
		return Change{}, false, err
	}
	fields, err := changedFields(prev.Raw, next.Raw, "difficulties")
	if err != nil {
		return Change{}, false, err
	}
	diffs, err := compareDifficulties(prev.Raw, next.Raw)
	if err != nil {
		return Change{}, false, err
	}
	return Change{Name: next.Name, Fields: fields, Difficulties: diffs}, true, nil
}

func compareDifficulties(prevRaw, nextRaw json.RawMessage) (DifficultyChanges, error) {
	prev, err := difficultiesOf(prevRaw)
	if err != nil {
		return DifficultyChanges{}, err
	}
	next, err := difficultiesOf(nextRaw)
	if err != nil {
		return DifficultyChanges{}, err
	}
	delta := compareLists(prev, next)
	var changed []FieldChanges
	for _, p := range delta.common {
		fields, err := changedFields(p.prev.Raw, p.next.Raw, "")
		if err != nil {
			return DifficultyChanges{}, err
		}
		if len(fields) > 0 {
			changed = append(changed, FieldChanges{Name: p.next.Name, Fields: fields})
		}
	}
	return DifficultyChanges{
		Added:     delta.added,
		Removed:   delta.removed,
		Changed:   changed,
		Reordered: delta.reordered,
	}, nil
}

func difficultiesOf(benchmark json.RawMessage) ([]Entry, error) {
	fields, err := objectFields(benchmark)
	if err != nil {
		return nil, err
	}
	i := slices.IndexFunc(fields, func(f field) bool { return f.key == "difficulties" })
	if i < 0 {
		return nil, nil
	}
	return parseNamed(fields[i].value, "difficultyName")
}

// changedFields lists the keys whose values differ between two JSON objects
// (including keys present on only one side), next's keys first, then
// prev-only keys. skip, if non-empty, is left out. If no value differs but the
// keys are ordered differently, it returns keyOrderField.
func changedFields(prevRaw, nextRaw json.RawMessage, skip string) ([]string, error) {
	prev, err := objectFields(prevRaw)
	if err != nil {
		return nil, err
	}
	next, err := objectFields(nextRaw)
	if err != nil {
		return nil, err
	}
	prevByKey := make(map[string]json.RawMessage, len(prev))
	for _, f := range prev {
		prevByKey[f.key] = f.value
	}
	nextKeys := make(map[string]struct{}, len(next))
	var changed []string
	for _, f := range next {
		nextKeys[f.key] = struct{}{}
		if f.key == skip {
			continue
		}
		pv, ok := prevByKey[f.key]
		same := false
		if ok {
			if same, err = sameJSON(pv, f.value); err != nil {
				return nil, err
			}
		}
		if !same {
			changed = append(changed, f.key)
		}
	}
	for _, f := range prev {
		if _, ok := nextKeys[f.key]; !ok && f.key != skip {
			changed = append(changed, f.key)
		}
	}
	if len(changed) == 0 && !slices.Equal(keysOf(prev), keysOf(next)) && sameKeySet(prev, next) {
		return []string{keyOrderField}, nil
	}
	return changed, nil
}

func sameKeySet(a, b []field) bool {
	ka, kb := slices.Sorted(slices.Values(keysOf(a))), slices.Sorted(slices.Values(keysOf(b)))
	return slices.Equal(ka, kb)
}

func keysOf(fields []field) []string {
	keys := make([]string, len(fields))
	for i, f := range fields {
		keys[i] = f.key
	}
	return keys
}

// sameJSON reports whether two JSON values would be written identically.
func sameJSON(a, b json.RawMessage) (bool, error) {
	ca, err := canonical(a)
	if err != nil {
		return false, err
	}
	cb, err := canonical(b)
	if err != nil {
		return false, err
	}
	return ca == cb, nil
}

type field struct {
	key   string
	value json.RawMessage
}

// objectFields returns a JSON object's members in their written order.
func objectFields(raw json.RawMessage) ([]field, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if tok, err := dec.Token(); err != nil || tok != json.Delim('{') {
		return nil, fmt.Errorf("expected a JSON object")
	}
	var fields []field
	for dec.More() {
		tok, err := dec.Token()
		if err != nil {
			return nil, err
		}
		var value json.RawMessage
		if err := dec.Decode(&value); err != nil {
			return nil, err
		}
		fields = append(fields, field{key: tok.(string), value: value})
	}
	return fields, nil
}

// FormatSummary renders a summary as human-readable text, one entry per line.
func FormatSummary(s Summary) string {
	if s.IsEmpty() {
		return "No changes.\n"
	}
	var b strings.Builder
	writeNameSection(&b, "Added", "+", s.Added)
	writeNameSection(&b, "Removed", "-", s.Removed)
	if len(s.Changed) > 0 {
		fmt.Fprintf(&b, "Changed (%d):\n", len(s.Changed))
		for _, c := range s.Changed {
			fmt.Fprintf(&b, "  ~ %s: %s\n", c.Name, describeChange(c))
		}
	}
	if s.Reordered {
		b.WriteString("Order of existing entries changed.\n")
	}
	return b.String()
}

func writeNameSection(b *strings.Builder, title, mark string, names []string) {
	if len(names) == 0 {
		return
	}
	fmt.Fprintf(b, "%s (%d):\n", title, len(names))
	for _, n := range names {
		fmt.Fprintf(b, "  %s %s\n", mark, n)
	}
}

func describeChange(c Change) string {
	d := c.Difficulties
	var diffParts []string
	for _, n := range d.Added {
		diffParts = append(diffParts, "+"+n)
	}
	for _, n := range d.Removed {
		diffParts = append(diffParts, "-"+n)
	}
	for _, fc := range d.Changed {
		diffParts = append(diffParts, fmt.Sprintf("~%s (%s)", fc.Name, strings.Join(fc.Fields, ", ")))
	}
	if d.Reordered {
		diffParts = append(diffParts, "reordered")
	}
	var parts []string
	if len(c.Fields) > 0 {
		parts = append(parts, strings.Join(c.Fields, ", "))
	}
	if len(diffParts) > 0 {
		parts = append(parts, "difficulties ["+strings.Join(diffParts, "; ")+"]")
	}
	return strings.Join(parts, "; ")
}
