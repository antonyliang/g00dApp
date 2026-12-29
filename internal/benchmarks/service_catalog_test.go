package benchmarks

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// fakeEvxl serves a minimal evxl.app: a home page whose entry script imports
// the chunk embedding the catalog, and an API with one published benchmark.
func fakeEvxl(t *testing.T, catalog []byte) *httptest.Server {
	t.Helper()
	files := map[string]string{
		"/":                                `<html><script type="module" src="/_app/entry.js"></script></html>`,
		"/_app/entry.js":                   `import "./chunks/catalog.js";`,
		"/_app/chunks/catalog.js":          "const o=JSON.parse(`" + string(catalog) + "`);export{o};",
		"/benchmark-publications":          `{"items":[{"platform":"kovaaks","visibility":"public","source":null,"benchmark":` + benchJSON("Published", 99, "#fff") + `}],"next":null}`,
		"/benchmark-publications/unlisted": `{}`,
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, ok := files[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv
}

// catalogService builds a Service with only its catalog wired up: a three-
// benchmark built-in catalog, a synced file in a temp dir, and evxl.app at siteURL.
func catalogService(t *testing.T, siteURL string) *Service {
	t.Helper()
	return &Service{
		embedded:    catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("B", 2, "#fff"), benchJSON("C", 3, "#fff")),
		catalogPath: filepath.Join(t.TempDir(), "benchmarks_evxl.json"),
		siteURL:     siteURL,
		apiURL:      siteURL,
		httpClient:  http.DefaultClient,
	}
}

func mustNames(t *testing.T, s *Service) []string {
	t.Helper()
	list, err := s.GetBenchmarks()
	if err != nil {
		t.Fatal(err)
	}
	return names(list)
}

func TestServiceUsesBuiltInCatalogWithoutASyncedFile(t *testing.T) {
	s := catalogService(t, "")
	if got := mustNames(t, s); !slices.Equal(got, []string{"A", "B", "C"}) {
		t.Fatalf("names = %v", got)
	}
	if st, _ := s.CatalogStatus(); st.Source != "built-in" || st.SyncedAt != "" || st.Count != 3 {
		t.Fatalf("status = %+v", st)
	}
}

func TestServiceSyncReplacesAndPersistsTheCatalog(t *testing.T) {
	// evxl.app changed A, dropped C and added D.
	srv := fakeEvxl(t, catalogJSON(benchJSON("A", 1, "#f00"), benchJSON("B", 2, "#fff"), benchJSON("D", 4, "#fff")))
	s := catalogService(t, srv.URL)

	res, err := s.SyncCatalog(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(res.Added, []string{"D", "Published"}) || !slices.Equal(res.Changed, []string{"A"}) ||
		!slices.Equal(res.Removed, []string{"C"}) || res.Count != 4 || res.SyncedAt == "" {
		t.Fatalf("result = %+v", res)
	}
	// Pruned: C is gone, not kept as a local-only entry.
	if got := mustNames(t, s); !slices.Equal(got, []string{"A", "B", "D", "Published"}) {
		t.Fatalf("names after sync = %v", got)
	}

	// A fresh service (an app restart) picks the synced file up.
	restarted := catalogService(t, "")
	restarted.catalogPath = s.catalogPath
	if got := mustNames(t, restarted); !slices.Equal(got, []string{"A", "B", "D", "Published"}) {
		t.Fatalf("names after restart = %v", got)
	}
	if st, _ := restarted.CatalogStatus(); st.Source != "evxl" || st.SyncedAt != res.SyncedAt {
		t.Fatalf("status after restart = %+v", st)
	}
}

func TestServiceResetRevertsToBuiltIn(t *testing.T) {
	srv := fakeEvxl(t, catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("D", 4, "#fff")))
	s := catalogService(t, srv.URL)
	if _, err := s.SyncCatalog(context.Background()); err != nil {
		t.Fatal(err)
	}

	if err := s.ResetCatalog(); err != nil {
		t.Fatal(err)
	}
	if got := mustNames(t, s); !slices.Equal(got, []string{"A", "B", "C"}) {
		t.Fatalf("names after reset = %v", got)
	}
	if _, err := os.Stat(s.catalogPath); !os.IsNotExist(err) {
		t.Fatalf("synced file still present: %v", err)
	}
	// Resetting with nothing synced is fine too.
	if err := s.ResetCatalog(); err != nil {
		t.Fatal(err)
	}
}

func TestServiceFallsBackToBuiltInOnACorruptFile(t *testing.T) {
	s := catalogService(t, "")
	if err := os.WriteFile(s.catalogPath, []byte("{not json"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := mustNames(t, s); !slices.Equal(got, []string{"A", "B", "C"}) {
		t.Fatalf("names = %v", got)
	}
}

func TestServiceRejectsAShrunkenCatalogAndKeepsTheCurrentOne(t *testing.T) {
	srv := fakeEvxl(t, catalogJSON(benchJSON("A", 1, "#fff")))
	s := catalogService(t, srv.URL)
	// With the published one that makes two, below half of the five built in.
	s.embedded = catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("B", 2, "#fff"), benchJSON("C", 3, "#fff"), benchJSON("D", 4, "#fff"), benchJSON("E", 5, "#fff"))

	if _, err := s.SyncCatalog(context.Background()); err == nil {
		t.Fatal("want an error")
	}
	if got := mustNames(t, s); !slices.Equal(got, []string{"A", "B", "C", "D", "E"}) {
		t.Fatalf("names = %v", got)
	}
	if _, err := os.Stat(s.catalogPath); !os.IsNotExist(err) {
		t.Fatalf("a rejected catalog was written: %v", err)
	}
}

func TestServiceSyncReportsAnUnreachableSite(t *testing.T) {
	srv := fakeEvxl(t, nil)
	srv.Close()
	s := catalogService(t, srv.URL)
	if _, err := s.SyncCatalog(context.Background()); err == nil {
		t.Fatal("want an error")
	}
	if st, _ := s.CatalogStatus(); st.Source != "built-in" {
		t.Fatalf("status = %+v", st)
	}
}
