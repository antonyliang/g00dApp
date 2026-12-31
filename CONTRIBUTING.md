# Contributing to g00dApp

Thank you for your interest in contributing! We welcome bug reports, feature requests, and code contributions.

## Reporting Issues

If you find a bug or have a feature request, please open an issue on GitHub.

Before opening a new issue, please search existing issues to see if it has already been reported.

When reporting a bug, please include:
- Steps to reproduce
- Expected vs. actual result
- A sample `Stats.csv` file if relevant

## Development Setup

We recommend using the VS Code Dev Container to get started quickly without installing dependencies locally.

1.  **Dev Container:** Use the **Dev Containers: Clone Repository in Container Volume...** command in VS Code.
2.  **Local Setup:** If you prefer local setup, you will need Go 1.24.5+, Node.js 22+, and the Wails v2.11.0 CLI.

### Running the App

- Run the "Wails: Dev" task in VS Code.
- Or run `wails dev` in the terminal.

### Building

- **Windows:** Run the "Wails: Build for Windows" task.
- **Host:** Run `wails build`.

### Syncing the Benchmark Catalog

The benchmarks bundled with the app live in `internal/benchmarks/benchmarks_data.json` and mirror the master list on [evxl.app](https://evxl.app). evxl.app is the source of truth: a sync takes its list as-is, so benchmarks it no longer lists are removed. The list has two parts: the one in the site's scripts, and the benchmarks users publish there, which come from `api.evxl.app`. A sync needs both.

The app syncs evxl.app's benchmark list in the background at startup. **Settings → Advanced → Benchmarks → Sync now** runs the same sync manually. The app saves a successful sync in `~/.g00dApp/benchmarks_evxl.json`. Clearing the cache leaves it alone. **Revert to built-in** restores the bundled catalog until the next successful sync. If the download fails or the list looks broken (empty, missing KovaaK's benchmark IDs, or under half the size of the built-in catalog), the current catalog stays in effect.

To refresh the built-in catalog itself, run the same sync from the repository root:

```sh
# Preview what a full sync would add, change, or remove
go run ./cmd/sync-benchmarks -prune -dry-run

# Full sync: evxl.app's list, in its order
go run ./cmd/sync-benchmarks -prune

# Add or update specific benchmarks only (repeat -only for several)
go run ./cmd/sync-benchmarks -only "Lemon Static S2"
```

Without `-prune`, a full sync keeps local-only entries; pruning is the norm. Review the printed summary and the git diff before committing. A favorite of a removed or renamed benchmark (or one whose abbreviation changed) simply disappears from the user's favorites.

## Pull Requests

- Please keep PRs focused and well-scoped.
- Ensure the app builds and runs before submitting.
- If you are adding a new feature, please consider opening an issue first to discuss it.

## Code of Conduct

Please be kind and respectful to others. We want to keep this a welcoming space for everyone.

## Thank You

Your contributions, whether large or small, make this project better. Thank you for your time and effort.
