// Command sync-benchmarks updates internal/benchmarks/benchmarks_data.json from
// the master benchmark list on evxl.app.
//
// evxl.app has no API for its own list; it ships it inside its SvelteKit bundle.
// This command walks the bundle's script imports from the home page until it
// finds the file embedding the list, adds the benchmarks users published (which
// do have an API), then merges the result into the local catalog.
// Downloaded scripts are only searched as text, never executed.
//
// Usage (from the repository root):
//
//	go run ./cmd/sync-benchmarks -prune -dry-run       # show what a full sync would change
//	go run ./cmd/sync-benchmarks -prune                # full sync: evxl.app's list as-is (the norm)
//	go run ./cmd/sync-benchmarks -only "Lemon Static S2" # add or update one benchmark
//	go run ./cmd/sync-benchmarks                       # full sync, keeping local-only entries
//
// The app runs the same fetch at runtime from Settings (see the benchmarks
// service), so users get new benchmarks without a release.
package main

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"g00dApp/internal/atomicfile"
	"g00dApp/internal/benchmarks/evxlsync"
	"g00dApp/internal/constants"
)

const overallTimeout = 3 * time.Minute

// names collects a repeatable string flag.
type names []string

func (n *names) String() string     { return strings.Join(*n, ", ") }
func (n *names) Set(v string) error { *n = append(*n, v); return nil }

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, "sync-benchmarks:", err)
		os.Exit(1)
	}
}

func run(args []string, stdout, stderr io.Writer) error {
	flags := flag.NewFlagSet("sync-benchmarks", flag.ContinueOnError)
	flags.SetOutput(stderr)
	var only names
	dryRun := flags.Bool("dry-run", false, "print the summary without writing the file")
	prune := flags.Bool("prune", false, "full sync only: drop local entries that evxl.app doesn't have")
	out := flags.String("out", "internal/benchmarks/benchmarks_data.json", "catalog file to read and update")
	site := flags.String("site", constants.EvxlSiteURL, "evxl.app base URL")
	api := flags.String("api", constants.EvxlAPIURL, "evxl.app API base URL")
	flags.Var(&only, "only", "sync just this benchmark (by benchmarkName); repeatable")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 0 {
		return errors.New("unexpected positional arguments")
	}
	if len(only) > 0 && *prune {
		return errors.New("-prune applies to a full sync and can't be combined with -only")
	}
	current, err := os.ReadFile(*out)
	if err != nil {
		return err
	}
	ours, err := evxlsync.ParseEntries(current)
	if err != nil {
		return fmt.Errorf("%s: %w", *out, err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), overallTimeout)
	defer cancel()
	catalog, err := evxlsync.FetchCatalog(ctx, evxlsync.NewClient(), *site, *api)
	if err != nil {
		return err
	}
	for _, w := range catalog.Warnings {
		fmt.Fprintln(stderr, "warning:", w)
	}
	fmt.Fprintf(stderr, "Found %d benchmarks: %d in %s (searched %d scripts), %d published by users.\n",
		len(catalog.Entries), len(catalog.Entries)-catalog.Published, catalog.Source, catalog.ScriptsScanned, catalog.Published)
	theirs := catalog.Entries

	next, err := nextCatalog(ours, theirs, only, *prune)
	if err != nil {
		return err
	}
	summary, err := evxlsync.Diff(ours, next)
	if err != nil {
		return err
	}
	fmt.Fprint(stdout, evxlsync.FormatSummary(summary))
	if kept := evxlsync.LocalOnly(next, theirs); len(only) == 0 && len(kept) > 0 {
		fmt.Fprintf(stdout, "Kept local-only, not on evxl.app (%d; -prune drops them):\n  = %s\n",
			len(kept), strings.Join(kept, "\n  = "))
	}
	if *dryRun || summary.IsEmpty() {
		return nil
	}

	formatted, err := evxlsync.Format(next)
	if err != nil {
		return err
	}
	if bytes.HasSuffix(current, []byte("\n")) {
		formatted = append(formatted, '\n')
	}
	if err := atomicfile.Write(*out, formatted, 0o644); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "Wrote %s (%d benchmarks).\n", *out, len(next))
	return nil
}

// nextCatalog picks the merge for the requested mode.
func nextCatalog(ours, theirs []evxlsync.Entry, only []string, prune bool) ([]evxlsync.Entry, error) {
	switch {
	case len(only) > 0:
		return evxlsync.SyncOnly(ours, theirs, only)
	case prune:
		return theirs, nil
	default:
		return evxlsync.Sync(ours, theirs), nil
	}
}
