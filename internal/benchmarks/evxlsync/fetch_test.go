package evxlsync

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

type fixtureTransport func(*http.Request) (*http.Response, error)

func (f fixtureTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func fixtureClient(files map[string]string, statuses map[string]int) *http.Client {
	return &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		if err := request.Context().Err(); err != nil {
			return nil, err
		}
		body, ok := files[request.URL.Path]
		code := 200
		if !ok {
			code = 404
		}
		if status, exists := statuses[request.URL.Path]; exists {
			code = status
		}
		return &http.Response{StatusCode: code, Status: http.StatusText(code), Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
}
func TestFetchCatalogTraversalWarningsAndOrder(t *testing.T) {
	catalog := `[{"benchmarkName":"fixture","rankCalculation":"generic","difficulties":[{"kovaaksBenchmarkId":1}]}]`
	files := map[string]string{
		"/":                                `<script src="/entry.js"></script>`,
		"/entry.js":                        `import "./missing.js"; import "./level.js";`,
		"/level.js":                        `import "./entry.js";import "./catalog.js";`,
		"/catalog.js":                      "const o=JSON.parse(`" + catalog + "`);",
		"/benchmark-publications":          `{"items":[],"next":null}`,
		"/benchmark-publications/unlisted": `{}`,
	}
	got, err := FetchCatalog(context.Background(), fixtureClient(files, nil), "https://fixture.invalid", "https://api.invalid")
	if err != nil {
		t.Fatal(err)
	}
	if got.Source != "/catalog.js" || len(got.Entries) != 1 || got.Entries[0].Name != "fixture" || len(got.Warnings) != 1 || got.ScriptsScanned != 4 {
		t.Fatalf("catalog=%+v", got)
	}
	if !reflect.DeepEqual(Unvisited([]string{"/entry.js", "/catalog.js", "/catalog.js"}, map[string]struct{}{"/entry.js": {}}), []string{"/catalog.js"}) {
		t.Fatal("deduplication lost")
	}
}
func TestFetchCatalogErrorsAndCancellation(t *testing.T) {
	tests := []struct {
		name, site string
		files      map[string]string
		statuses   map[string]int
	}{
		{"bad url", "://bad", nil, nil},
		{"home failed", "https://fixture.invalid", nil, nil},
		{"no scripts", "https://fixture.invalid", map[string]string{"/": "empty"}, nil},
		{"script failures", "https://fixture.invalid", map[string]string{"/": `<script src="/entry.js"></script>`}, nil},
		{"malformed catalog", "https://fixture.invalid", map[string]string{"/": `<script src="/entry.js"></script>`, "/entry.js": "const o=JSON.parse(`[{\"benchmarkName\":`);"}, nil},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if _, err := FetchCatalog(context.Background(), fixtureClient(test.files, test.statuses), test.site, "https://api.invalid"); err == nil {
				t.Fatal("expected fetch failure")
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := FetchCatalog(ctx, fixtureClient(nil, nil), "https://fixture.invalid", "https://api.invalid")
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation=%v", err)
	}
}

func TestFetchCatalogNamesTheScriptItCannotRead(t *testing.T) {
	files := map[string]string{
		"/":         `<script src="/entry.js"></script>`,
		"/entry.js": `const f=[{benchmarkName:"A",difficulties:load()}]`,
	}
	_, err := FetchCatalog(context.Background(), fixtureClient(files, nil), "https://fixture.invalid", "https://api.invalid")
	if err == nil || !strings.Contains(err.Error(), "/entry.js") || !strings.Contains(err.Error(), "can't read") {
		t.Fatalf("err = %v, want the unreadable script named", err)
	}
}

func TestFetchCatalogAddsPublishedBenchmarks(t *testing.T) {
	site := map[string]string{
		"/":         `<script src="/entry.js"></script>`,
		"/entry.js": `const f=[{benchmarkName:"A",difficulties:[{kovaaksBenchmarkId:1}]},{benchmarkName:"B",difficulties:[{kovaaksBenchmarkId:2}]}]`,
	}
	publication := func(name string, id int) string {
		return fmt.Sprintf(`{"platform":"kovaaks","visibility":"public","benchmark":{"benchmarkName":%q,"difficulties":[{"kovaaksBenchmarkId":%d}]}}`, name, id)
	}
	pages := map[string]string{
		"":    `{"items":[` + publication("C", 3) + `,` + publication("broken", 0) + `],"next":"c&2"}`,
		"c&2": `{"items":[` + publication("D", 4) + `],"next":null}`,
	}
	client := func(publicationsStatus int) *http.Client {
		return &http.Client{Transport: fixtureTransport(func(r *http.Request) (*http.Response, error) {
			body, status := site[r.URL.Path], 200
			switch {
			case r.URL.Host != "api.invalid":
			case r.URL.Path == "/benchmark-publications":
				body, status = pages[r.URL.Query().Get("after")], publicationsStatus
			case r.URL.Path == "/benchmark-publications/unlisted":
				body = `{"kovaaks":["B"],"aimlabs":["A"]}`
			}
			return &http.Response{StatusCode: status, Status: http.StatusText(status), Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
		})}
	}

	got, err := FetchCatalog(context.Background(), client(200), "https://fixture.invalid", "https://api.invalid/")
	if err != nil {
		t.Fatal(err)
	}
	if names := entryNames(got.Entries); !reflect.DeepEqual(names, []string{"A", "C", "D"}) || got.Published != 2 {
		t.Errorf("entries = %v, published = %d", names, got.Published)
	}
	if len(got.Warnings) != 1 || !strings.Contains(got.Warnings[0], "broken") {
		t.Errorf("warnings = %v, want the broken publication named", got.Warnings)
	}

	// Going on without them would drop benchmarks an earlier sync added.
	if _, err := FetchCatalog(context.Background(), client(503), "https://fixture.invalid", "https://api.invalid"); err == nil || !strings.Contains(err.Error(), "published benchmarks") {
		t.Errorf("err = %v, want the failed API request", err)
	}
}
