package evxlsync

import (
	"context"
	"errors"
	"fmt"
	"g00dApp/internal/constants"
	"io"
	"net/http"
	"net/url"
	"slices"
	"sync"
	"time"
)

// The network shell: everything else in this package is pure.

const (
	// UserAgent identifies catalog syncs to evxl.app.
	UserAgent = constants.AppName + "-benchmark-sync/" + constants.AppVersion + " (+" + constants.RepositoryURL + ")"
	// RequestTimeout bounds each download; callers bound the whole walk with ctx.
	RequestTimeout = 30 * time.Second

	maxScriptBytes = 32 << 20
	maxScripts     = 1000
	fetchWorkers   = 8

	maxPublishedPages = 200
)

// Catalog is the benchmark list as shown on evxl.app.
type Catalog struct {
	Entries []Entry
	// Published counts the entries that users published, which evxl.app serves
	// apart from the list in its scripts.
	Published int
	// Source is the site path of the script that embeds the list.
	Source string
	// ScriptsScanned counts the scripts downloaded to find it.
	ScriptsScanned int
	// Warnings lists scripts that failed to download along the way, which is
	// not fatal unless the list is never found, and publications left out.
	Warnings []string
}

// NewClient returns an HTTP client suited to FetchCatalog.
func NewClient() *http.Client {
	return &http.Client{Timeout: RequestTimeout}
}

// FetchCatalog downloads evxl.app's benchmark list: the one in the site's
// scripts plus what its users published through the API at api. It fails if
// either is unavailable, since a partial list would drop benchmarks.
func FetchCatalog(ctx context.Context, client *http.Client, site, api string) (Catalog, error) {
	listed, err := fetchListed(ctx, client, site)
	if err != nil {
		return Catalog{}, err
	}
	published, err := fetchPublished(ctx, client, api)
	if err != nil {
		return Catalog{}, fmt.Errorf("published benchmarks: %w", err)
	}
	entries, warnings := ApplyPublished(listed.Entries, published)
	return Catalog{
		Entries:        entries,
		Published:      len(LocalOnly(entries, listed.Entries)),
		Source:         listed.Source,
		ScriptsScanned: listed.ScriptsScanned,
		Warnings:       slices.Concat(listed.Warnings, warnings),
	}, nil
}

// fetchPublished downloads every page of evxl.app's published benchmarks.
func fetchPublished(ctx context.Context, client *http.Client, api string) (Published, error) {
	base, err := url.Parse(api)
	if err != nil {
		return Published{}, fmt.Errorf("parse API URL: %w", err)
	}
	endpoint := base.JoinPath("benchmark-publications")
	body, err := fetch(ctx, client, endpoint.JoinPath("unlisted"))
	if err != nil {
		return Published{}, err
	}
	unlisted, err := ParseUnlisted(body)
	if err != nil {
		return Published{}, err
	}
	var all []Publication
	cursor := ""
	for range maxPublishedPages {
		page := *endpoint
		page.RawQuery = url.Values{"after": {cursor}}.Encode()
		body, err := fetch(ctx, client, &page)
		if err != nil {
			return Published{}, err
		}
		items, next, err := ParsePublications(body)
		if err != nil {
			return Published{}, err
		}
		all = append(all, items...)
		if next == "" {
			return Published{Publications: all, Unlisted: unlisted}, nil
		}
		cursor = next
	}
	return Published{}, fmt.Errorf("gave up after %d pages", maxPublishedPages)
}

// fetchListed downloads evxl.app's home page and walks its scripts breadth
// first until one embeds the benchmark list. Scripts are only searched as
// text, never executed.
func fetchListed(ctx context.Context, client *http.Client, site string) (Catalog, error) {
	base, err := url.Parse(site)
	if err != nil {
		return Catalog{}, fmt.Errorf("parse site URL: %w", err)
	}
	html, err := fetch(ctx, client, base.ResolveReference(&url.URL{Path: "/"}))
	if err != nil {
		return Catalog{}, err
	}
	frontier := HTMLScriptPaths(html, "/")
	visited := make(map[string]struct{})
	var warnings []string
	var unreadable []error // scripts that look like they hold the list
	for len(frontier) > 0 {
		if len(visited)+len(frontier) > maxScripts {
			return Catalog{}, fmt.Errorf("gave up after %d scripts without finding the benchmark list", len(visited))
		}
		for _, p := range frontier {
			visited[p] = struct{}{}
		}
		var discovered []string
		for _, s := range fetchAll(ctx, client, base, frontier) {
			if s.err != nil {
				warnings = append(warnings, s.err.Error())
				continue
			}
			entries, err := ExtractCatalog(s.body)
			if err == nil {
				return Catalog{Entries: entries, Source: s.path, ScriptsScanned: len(visited), Warnings: warnings}, nil
			}
			if !errors.Is(err, ErrNoCatalog) {
				unreadable = append(unreadable, fmt.Errorf("%s: %w", s.path, err))
			}
			discovered = append(discovered, RelativeImports(s.body, s.path)...)
		}
		frontier = Unvisited(discovered, visited)
	}
	if err := ctx.Err(); err != nil {
		return Catalog{}, fmt.Errorf("benchmark list not found: %w", err)
	}
	if len(unreadable) > 0 {
		return Catalog{}, fmt.Errorf("evxl.app's benchmark list is in a format this version can't read: %w", errors.Join(unreadable...))
	}
	return Catalog{}, fmt.Errorf("benchmark list not found in %d evxl.app scripts (%d failed to download)", len(visited), len(warnings))
}

type script struct {
	path string
	body []byte
	err  error
}

// fetchAll downloads the given site paths with bounded concurrency, returning
// results in the same order.
func fetchAll(ctx context.Context, client *http.Client, base *url.URL, paths []string) []script {
	results := make([]script, len(paths))
	sem := make(chan struct{}, fetchWorkers)
	var wg sync.WaitGroup
	for i, p := range paths {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			body, err := fetch(ctx, client, base.ResolveReference(&url.URL{Path: p}))
			results[i] = script{path: p, body: body, err: err}
		}()
	}
	wg.Wait()
	return results
}

func fetch(ctx context.Context, client *http.Client, u *url.URL) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", UserAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: %s", u, resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxScriptBytes+1))
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", u, err)
	}
	if len(body) > maxScriptBytes {
		return nil, fmt.Errorf("GET %s: response larger than %d bytes", u, maxScriptBytes)
	}
	return body, nil
}
