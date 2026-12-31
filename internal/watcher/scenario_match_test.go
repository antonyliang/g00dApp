package watcher

import (
	"math"
	"os"
	"path/filepath"
	"testing"

	"g00dApp/internal/parser"
)

func TestCm360(t *testing.T) {
	for _, tc := range []struct {
		scale      string
		sens, want float64
	}{
		{"cm/360", 40.5, 40.5},
		{"cm/360", 0, 0},
		{"cm/360", -40, 0},
		{"cm/360", math.NaN(), 0},
		{"cm/360", math.Inf(1), 0},
		{"in/360", 10, 0},
		{"CSGO", 2, 0},
		{"CM/360", 40, 0},
		{"", 40, 0},
	} {
		if got := cm360(tc.scale, tc.sens); got != tc.want {
			t.Errorf("cm360(%q, %v) = %v, want %v", tc.scale, tc.sens, got, tc.want)
		}
	}
}

func TestFilesForScenario(t *testing.T) {
	files := []scenarioFile{
		{path: "plain", info: parser.FilenameInfo{ScenarioName: "ADAD Trance"}},
		{path: "decorated", info: parser.FilenameInfo{ScenarioName: "✦ ADAD Trance"}},
		{path: "hell", info: parser.FilenameInfo{ScenarioName: "✦ Dynamic  Micro Hell"}},
		{path: "symbols", info: parser.FilenameInfo{ScenarioName: "✦✦"}},
	}
	for _, tc := range []struct {
		name string
		want []string
	}{
		{"ADAD Trance", []string{"plain"}},
		{"✦ ADAD Trance", []string{"decorated"}},
		{"adad trance", []string{"plain", "decorated"}},
		{"Dynamic Micro Hell", []string{"hell"}},
		{"Dynamic Micro", nil},
		{"✦✦", []string{"symbols"}},
		{"★", nil},
		{"", nil},
	} {
		got := filesForScenario(files, tc.name)
		if len(got) != len(tc.want) {
			t.Errorf("filesForScenario(%q) = %v, want %v", tc.name, got, tc.want)
			continue
		}
		for i := range got {
			if got[i].path != tc.want[i] {
				t.Errorf("filesForScenario(%q)[%d] = %s, want %s", tc.name, i, got[i].path, tc.want[i])
			}
		}
	}
}

func TestBenchmarkNameFindsDecoratedLocalFiles(t *testing.T) {
	w := newTestWatcher(t, statsTestdataDir(t))
	const benchmarkName, localName = "ADAD Trance", "✦ ADAD Trance"
	want := w.GetScenarioHistory(localName)
	got := w.GetScenarioHistory(benchmarkName)
	if len(want) == 0 || len(got) != len(want) || got[0].FilePath != want[0].FilePath {
		t.Fatalf("history by benchmark name = %d runs, by local name = %d", len(got), len(want))
	}
	if scores := w.GetLastScores(benchmarkName, 1); len(scores) != 1 || scores[0].Score != utilScore(want[0].Stats["Score"]) {
		t.Fatalf("last score by benchmark name = %+v", scores)
	}
}

func TestListScenarioFiles(t *testing.T) {
	dir := t.TempDir()
	writeRuns(t, dir, 2)
	if err := os.WriteFile(filepath.Join(dir, "notes.txt"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, "Folder - Challenge - 2025.09.09-16.57.00 Stats.csv"), 0o700); err != nil {
		t.Fatal(err)
	}
	all, err := listScenarioFiles(dir, nil)
	if err != nil || len(all) != 2 {
		t.Fatalf("files = %v, %v, want the two runs", all, err)
	}
	rest, err := listScenarioFiles(dir, func(path string) bool { return path == all[0].path })
	if err != nil || len(rest) != 1 || rest[0] != all[1] {
		t.Fatalf("files = %v, %v, want only the one not skipped", rest, err)
	}
	if _, err := listScenarioFiles(filepath.Join(dir, "missing"), nil); err == nil {
		t.Fatal("missing folder accepted")
	}
}
