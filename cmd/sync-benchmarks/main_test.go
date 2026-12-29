package main

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"g00dApp/internal/benchmarks/evxlsync"
)

func cliCatalog(names ...string) []byte {
	entries := make([]string, len(names))
	for i, name := range names {
		entries[i] = fmt.Sprintf(`{"benchmarkName":%q,"rankCalculation":"generic","difficulties":[{"kovaaksBenchmarkId":1}]}`, name)
	}
	return []byte("[" + strings.Join(entries, ",") + "]")
}
func entryNames(entries []evxlsync.Entry) []string {
	names := make([]string, len(entries))
	for i, entry := range entries {
		names[i] = entry.Name
	}
	return names
}
func TestNextCatalogModes(t *testing.T) {
	ours, _ := evxlsync.ParseEntries(cliCatalog("local", "shared"))
	theirs, _ := evxlsync.ParseEntries(cliCatalog("shared", "new"))
	for _, test := range []struct {
		name  string
		only  []string
		prune bool
		want  []string
	}{
		{"full", nil, false, []string{"local", "shared", "new"}},
		{"prune", nil, true, []string{"shared", "new"}},
		{"selective", []string{"new"}, false, []string{"local", "shared", "new"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			next, err := nextCatalog(ours, theirs, test.only, test.prune)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(entryNames(next), test.want) {
				t.Fatalf("names=%v want %v", entryNames(next), test.want)
			}
		})
	}
	if _, err := nextCatalog(ours, theirs, []string{"absent"}, false); err == nil {
		t.Fatal("accepted absent selection")
	}
}
func TestCLIFlagsAndDryRunPreservesBytes(t *testing.T) {
	catalog := cliCatalog("shared", "new")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			fmt.Fprint(w, `<script src="/catalog.js"></script>`)
		case "/benchmark-publications":
			fmt.Fprint(w, `{"items":[],"next":null}`)
		case "/benchmark-publications/unlisted":
			fmt.Fprint(w, `{}`)
		default:
			fmt.Fprintf(w, "const o=JSON.parse(`%s`);", catalog)
		}
	}))
	defer server.Close()
	for _, newline := range []bool{false, true} {
		path := filepath.Join(t.TempDir(), "catalog.json")
		original := cliCatalog("local", "shared")
		if newline {
			original = append(original, '\n')
		}
		if err := os.WriteFile(path, original, 0o644); err != nil {
			t.Fatal(err)
		}
		var stdout, stderr bytes.Buffer
		args := []string{"-out", path, "-site", server.URL, "-api", server.URL, "-prune", "-dry-run"}
		if err := run(args, &stdout, &stderr); err != nil {
			t.Fatal(err)
		}
		unchanged, _ := os.ReadFile(path)
		if !bytes.Equal(unchanged, original) {
			t.Fatal("dry-run changed file")
		}
		if !strings.Contains(stdout.String(), "new") || !strings.Contains(stderr.String(), "Found 2") {
			t.Fatalf("summary=%q stderr=%q", stdout.String(), stderr.String())
		}
		if err := run(args[:len(args)-1], &stdout, &stderr); err != nil {
			t.Fatal(err)
		}
		written, _ := os.ReadFile(path)
		if bytes.HasSuffix(written, []byte("\n")) != newline {
			t.Fatal("newline policy changed")
		}
		entries, err := evxlsync.ParseEntries(written)
		if err != nil || !reflect.DeepEqual(entryNames(entries), []string{"shared", "new"}) {
			t.Fatalf("written=%s,%v", written, err)
		}
	}
	for _, args := range [][]string{{"-only", "x", "-prune"}, {"-unknown"}, {"unexpected"}, {"-out", "/missing/file"}} {
		if err := run(args, ioDiscard{}, ioDiscard{}); err == nil {
			t.Fatalf("accepted flags %v", args)
		}
	}
}

type ioDiscard struct{}

func (ioDiscard) Write(p []byte) (int, error) { return len(p), nil }

func TestCLIHelpSucceedsWithoutReadingOrFetching(t *testing.T) {
	var stdout, stderr bytes.Buffer
	if err := run([]string{"-help", "-out", "/missing/catalog"}, &stdout, &stderr); err != nil {
		t.Fatalf("help should succeed: %v", err)
	}
	if !strings.Contains(stderr.String(), "Usage of sync-benchmarks:") || stdout.Len() != 0 {
		t.Fatalf("help stdout=%q stderr=%q", stdout.String(), stderr.String())
	}
}
