package evxlsync

import (
	"encoding/json"
	"reflect"
	"testing"
)

func raw(name, body string) Entry {
	return Entry{Name: name, Raw: json.RawMessage(body)}
}

func TestDiff(t *testing.T) {
	base := `{"benchmarkName":"A","color":"#fff","difficulties":[` +
		`{"difficultyName":"Easy","kovaaksBenchmarkId":1},{"difficultyName":"Normal","kovaaksBenchmarkId":2}]}`
	tests := []struct {
		name string
		prev []Entry
		next []Entry
		want Summary
	}{
		{
			"identical apart from whitespace",
			[]Entry{raw("A", base)},
			[]Entry{raw("A", "{\n  "+base[1:])},
			Summary{},
		},
		{
			"added and removed",
			[]Entry{raw("A", base), raw("X", `{"benchmarkName":"X"}`)},
			[]Entry{raw("N", `{"benchmarkName":"N"}`), raw("A", base)},
			Summary{Added: []string{"N"}, Removed: []string{"X"}},
		},
		{
			"reordered",
			[]Entry{raw("A", `{"benchmarkName":"A"}`), raw("B", `{"benchmarkName":"B"}`)},
			[]Entry{raw("B", `{"benchmarkName":"B"}`), raw("A", `{"benchmarkName":"A"}`)},
			Summary{Reordered: true},
		},
		{
			"top-level fields changed, added and removed",
			[]Entry{raw("A", `{"benchmarkName":"A","color":"#fff","old":1}`)},
			[]Entry{raw("A", `{"benchmarkName":"A","color":"#000","new":2}`)},
			Summary{Changed: []Change{{Name: "A", Fields: []string{"color", "new", "old"}}}},
		},
		{
			"difficulty renamed, added and changed",
			[]Entry{raw("A", base)},
			[]Entry{raw("A", `{"benchmarkName":"A","color":"#fff","difficulties":[`+
				`{"difficultyName":"Easy","kovaaksBenchmarkId":9},{"difficultyName":"Medium","kovaaksBenchmarkId":2},`+
				`{"difficultyName":"Hard","kovaaksBenchmarkId":3}]}`)},
			Summary{Changed: []Change{{Name: "A", Difficulties: DifficultyChanges{
				Added:   []string{"Medium", "Hard"},
				Removed: []string{"Normal"},
				Changed: []FieldChanges{{Name: "Easy", Fields: []string{"kovaaksBenchmarkId"}}},
			}}}},
		},
		{
			"difficulties reordered",
			[]Entry{raw("A", base)},
			[]Entry{raw("A", `{"benchmarkName":"A","color":"#fff","difficulties":[`+
				`{"difficultyName":"Normal","kovaaksBenchmarkId":2},{"difficultyName":"Easy","kovaaksBenchmarkId":1}]}`)},
			Summary{Changed: []Change{{Name: "A", Difficulties: DifficultyChanges{Reordered: true}}}},
		},
		{
			"only key order changed",
			[]Entry{raw("A", `{"benchmarkName":"A","color":"#fff"}`)},
			[]Entry{raw("A", `{"color":"#fff","benchmarkName":"A"}`)},
			Summary{Changed: []Change{{Name: "A", Fields: []string{keyOrderField}}}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Diff(tt.prev, tt.next)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got  %#v\nwant %#v", got, tt.want)
			}
		})
	}
}

func TestFormatSummary(t *testing.T) {
	tests := []struct {
		name string
		s    Summary
		want string
	}{
		{"empty", Summary{}, "No changes.\n"},
		{
			"everything",
			Summary{
				Added:   []string{"N"},
				Removed: []string{"X", "Y"},
				Changed: []Change{
					{Name: "A", Fields: []string{"color", "spreadsheetURL"}},
					{Name: "B", Difficulties: DifficultyChanges{
						Added:     []string{"Medium"},
						Removed:   []string{"Normal"},
						Changed:   []FieldChanges{{Name: "Hard", Fields: []string{"rankColors", "categories"}}},
						Reordered: true,
					}},
				},
				Reordered: true,
			},
			"Added (1):\n  + N\nRemoved (2):\n  - X\n  - Y\nChanged (2):\n  ~ A: color, spreadsheetURL\n" +
				"  ~ B: difficulties [+Medium; -Normal; ~Hard (rankColors, categories); reordered]\n" +
				"Order of existing entries changed.\n",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := FormatSummary(tt.s); got != tt.want {
				t.Errorf("got\n%s\nwant\n%s", got, tt.want)
			}
		})
	}
}
