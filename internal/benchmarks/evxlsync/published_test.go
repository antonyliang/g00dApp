package evxlsync

import (
	"slices"
	"strings"
	"testing"
)

func bench(name, difficulties, rest string) string {
	return `{"benchmarkName":"` + name + `","difficulties":[` + difficulties + `]` + rest + `}`
}

func publication(source, benchmark string) Publication {
	return Publication{Platform: "kovaaks", Visibility: "public", Review: "approved", Source: source, Benchmark: []byte(benchmark)}
}

const easy = `{"difficultyName":"Easy","kovaaksBenchmarkId":1}`

func listedA(t *testing.T) []Entry {
	t.Helper()
	entries, err := ParseEntries([]byte("[" + bench("A", easy, "") + "]"))
	if err != nil {
		t.Fatal(err)
	}
	return entries
}

func TestApplyPublishedAddsNewBenchmarks(t *testing.T) {
	with := func(change func(*Publication)) Publication {
		p := publication("", bench("New", easy, ""))
		change(&p)
		return p
	}
	tests := []struct {
		name string
		pub  Publication
		want []string
	}{
		{"approved", with(func(*Publication) {}), []string{"A", "New"}},
		{"awaiting review", with(func(p *Publication) { p.Review = "pending" }), []string{"A", "New"}},
		{"no platform means KovaaK's", with(func(p *Publication) { p.Platform = "" }), []string{"A", "New"}},
		{"changes requested", with(func(p *Publication) { p.Review = "changes" }), []string{"A"}},
		{"not public", with(func(p *Publication) { p.Visibility = "unlisted" }), []string{"A"}},
		{"another platform", with(func(p *Publication) { p.Platform = "aimlabs" }), []string{"A"}},
		{"edit of a benchmark that is gone", with(func(p *Publication) { p.Source = "New" }), []string{"A"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, warnings := ApplyPublished(listedA(t), Published{Publications: []Publication{tt.pub}})
			if !slices.Equal(entryNames(got), tt.want) || len(warnings) != 0 {
				t.Errorf("entries = %v, warnings = %v, want %v", entryNames(got), warnings, tt.want)
			}
		})
	}
}

func TestApplyPublishedKeepsAListedBenchmarkOverANewOneOfItsName(t *testing.T) {
	listed := listedA(t)
	got, _ := ApplyPublished(listed, Published{Publications: []Publication{publication("", bench("A", easy, `,"color":"#new"`))}})
	if len(got) != 1 || string(got[0].Raw) != string(listed[0].Raw) {
		t.Errorf("got %s", got[0].Raw)
	}
}

func TestApplyPublishedDropsUnlisted(t *testing.T) {
	if got, _ := ApplyPublished(listedA(t), Published{Unlisted: []string{"A"}}); len(got) != 0 {
		t.Errorf("entries = %v", entryNames(got))
	}
}

func TestApplyPublishedSkipsUnusableBenchmarks(t *testing.T) {
	for name, raw := range map[string]string{
		"no name":         bench("", easy, ""),
		"no difficulties": bench("X", "", ""),
		"no KovaaK's id":  bench("X", `{"difficultyName":"Easy"}`, ""),
		"wrong type":      bench("X", easy, `,"color":7`),
		"nothing":         ``,
	} {
		got, warnings := ApplyPublished(listedA(t), Published{Publications: []Publication{publication("", raw), publication("", bench("Good", easy, ""))}})
		if !slices.Equal(entryNames(got), []string{"A", "Good"}) || len(warnings) != 1 {
			t.Errorf("%s: entries = %v, warnings = %v", name, entryNames(got), warnings)
		}
	}
}

func TestApplyPublishedEdits(t *testing.T) {
	const listed = `{"benchmarkName":"A","rankCalculation":"basic","abbreviation":"AA","color":"#old","dateAdded":"2026-01-01","difficulties":[{"difficultyName":"Easy","kovaaksBenchmarkId":1,"sharecode":"old","note":"kept"}]}`
	const newEasy = `{"difficultyName":"Easy","kovaaksBenchmarkId":1,"sharecode":"new"}`
	tests := []struct{ name, edit, want string }{
		{
			"lays the edit over the listed benchmark",
			bench("A", newEasy, `,"color":"#new","dateAdded":"2026-02-02","rankCalculation":"","aimGroup":"","abbreviation":"","lastUpdated":"2026-02-02"`),
			`{"benchmarkName":"A","rankCalculation":"basic","abbreviation":"AA","color":"#new","dateAdded":"2026-01-01","difficulties":[{"difficultyName":"Easy","kovaaksBenchmarkId":1,"sharecode":"new","note":"kept"}],"lastUpdated":"2026-02-02"}`,
		},
		{
			"takes the abbreviation along with an aim group",
			bench("A", easy, `,"rankCalculation":"tpt","aimGroup":"G","abbreviation":"NEW"`),
			`{"benchmarkName":"A","rankCalculation":"tpt","abbreviation":"NEW","color":"#old","dateAdded":"2026-01-01","difficulties":[{"difficultyName":"Easy","kovaaksBenchmarkId":1,"sharecode":"old","note":"kept"}],"aimGroup":"G"}`,
		},
		{"ignores an edit for another KovaaK's id", bench("A", `{"difficultyName":"Easy","kovaaksBenchmarkId":2}`, `,"color":"#new"`), listed},
		{"ignores an edit with more difficulties", bench("A", easy+`,{"difficultyName":"Hard","kovaaksBenchmarkId":2}`, `,"color":"#new"`), listed},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			entries := []Entry{{Name: "A", Raw: []byte(listed)}}
			got, warnings := ApplyPublished(entries, Published{Publications: []Publication{publication("A", tt.edit)}})
			if len(got) != 1 || string(got[0].Raw) != tt.want || len(warnings) != 0 {
				t.Errorf("got %s\nwant %s\nwarnings %v", got[0].Raw, tt.want, warnings)
			}
			if string(entries[0].Raw) != listed {
				t.Error("the listed entry was modified")
			}
		})
	}
	pending := publication("A", bench("A", easy, `,"color":"#new"`))
	pending.Review = "pending"
	if got, _ := ApplyPublished([]Entry{{Name: "A", Raw: []byte(listed)}}, Published{Publications: []Publication{pending}}); string(got[0].Raw) != listed {
		t.Errorf("an unapproved edit was applied: %s", got[0].Raw)
	}
}

func TestParsePublicationsRefusesAnUnknownResponse(t *testing.T) {
	for _, body := range []string{`{}`, `{"error":"x"}`, `[]`, `<html>`} {
		if _, _, err := ParsePublications([]byte(body)); err == nil {
			t.Errorf("%s: want an error", body)
		}
	}
	items, next, err := ParsePublications([]byte(`{"items":[{"source":null,"benchmark":{}}],"next":"abc"}`))
	if err != nil || len(items) != 1 || items[0].Source != "" || next != "abc" {
		t.Errorf("items = %+v, next = %q, err = %v", items, next, err)
	}
	if _, err := ParseUnlisted([]byte(strings.Repeat("[", 3))); err == nil {
		t.Error("want an error for malformed unlisted names")
	}
}
