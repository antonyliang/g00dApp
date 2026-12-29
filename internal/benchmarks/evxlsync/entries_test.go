package evxlsync

import (
	"bytes"
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"
)

func TestParseEntries(t *testing.T) {
	tests := []struct {
		name      string
		input     string
		wantNames []string
		wantErr   string
	}{
		{"empty list", `[]`, []string{}, ""},
		{"keeps order", `[{"benchmarkName":"B"},{"benchmarkName":"A"}]`, []string{"B", "A"}, ""},
		{"not an array", `{"benchmarkName":"A"}`, nil, "decode list"},
		{"missing name", `[{"abbreviation":"X"}]`, nil, "has no benchmarkName"},
		{"empty name", `[{"benchmarkName":""}]`, nil, "has no benchmarkName"},
		{"duplicate name", `[{"benchmarkName":"A"},{"benchmarkName":"A"}]`, nil, `duplicate benchmarkName "A"`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseEntries([]byte(tt.input))
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("err = %v, want containing %q", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if names := entryNames(got); !slices.Equal(names, tt.wantNames) {
				t.Errorf("names = %v, want %v", names, tt.wantNames)
			}
		})
	}
}

func TestParseEntriesKeepsRawJSON(t *testing.T) {
	input := `[{"benchmarkName":"A","z":1,"a":{"y":2,"b":3}}]`
	got, err := ParseEntries([]byte(input))
	if err != nil {
		t.Fatal(err)
	}
	if want := `{"benchmarkName":"A","z":1,"a":{"y":2,"b":3}}`; string(got[0].Raw) != want {
		t.Errorf("raw = %s, want %s", got[0].Raw, want)
	}
}

func TestFormat(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{"empty list", `[]`, `[]`},
		{
			"nested layout and key order",
			`[{"benchmarkName":"A","z":[1,2.50,{"k":null}],"e":[],"o":{},"t":true}]`,
			"[\n    {\n        \"benchmarkName\": \"A\",\n        \"z\": [\n            1,\n            2.50,\n" +
				"            {\n                \"k\": null\n            }\n        ],\n        \"e\": [],\n" +
				"        \"o\": {},\n        \"t\": true\n    }\n]",
		},
		{
			"two entries",
			`[{"benchmarkName":"A"},{"benchmarkName":"B"}]`,
			"[\n    {\n        \"benchmarkName\": \"A\"\n    },\n    {\n        \"benchmarkName\": \"B\"\n    }\n]",
		},
		{
			"strings escaped like Python with ensure_ascii=False",
			`[{"benchmarkName":"道場 <a&b> \/ \"q\" \\ \t\n\u0001   😀"}]`,
			"[\n    {\n        \"benchmarkName\": \"道場 <a&b> / \\\"q\\\" \\\\ \\t\\n\\u0001   😀\"\n    }\n]",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			entries, err := ParseEntries([]byte(tt.input))
			if err != nil {
				t.Fatal(err)
			}
			got, err := Format(entries)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != tt.want {
				t.Errorf("got\n%s\nwant\n%s", got, tt.want)
			}
		})
	}
}

// The embedded catalog was written by Python's json.dump(indent=4,
// ensure_ascii=False); parsing and re-formatting it must be lossless.
func TestFormatRoundTripsEmbeddedCatalog(t *testing.T) {
	data, err := os.ReadFile("../benchmarks_data.json")
	if err != nil {
		t.Fatal(err)
	}
	entries, err := ParseEntries(data)
	if err != nil {
		t.Fatal(err)
	}
	got, err := Format(entries)
	if err != nil {
		t.Fatal(err)
	}
	if want := bytes.TrimSuffix(data, []byte("\n")); !bytes.Equal(got, want) {
		t.Error("re-formatting benchmarks_data.json changed it")
	}
}

func TestFormatOutputIsValidJSON(t *testing.T) {
	entries, err := ExtractCatalog(readFixture(t, "catalog_chunk.js"))
	if err != nil {
		t.Fatal(err)
	}
	out, err := Format(entries)
	if err != nil {
		t.Fatal(err)
	}
	var reparsed, original []any
	if err := json.Unmarshal(out, &reparsed); err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		var v any
		if err := json.Unmarshal(e.Raw, &v); err != nil {
			t.Fatal(err)
		}
		original = append(original, v)
	}
	a, _ := json.Marshal(reparsed)
	b, _ := json.Marshal(original)
	if !bytes.Equal(a, b) {
		t.Error("formatted output does not decode to the same values")
	}
}

func entryNames(entries []Entry) []string {
	names := make([]string, len(entries))
	for i, e := range entries {
		names[i] = e.Name
	}
	return names
}

func readFixture(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return data
}
