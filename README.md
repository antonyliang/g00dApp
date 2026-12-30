# g00dApp

A Windows desktop training companion for KovaaK’s. Track qualifying plays at different sensitivities, follow benchmark progress and review sessions from your local stats files.

## Getting started

1. Extract the portable ZIP and run `g00dApp.exe` on Windows x64 with WebView2 installed.
2. In Settings, check your Steam ID and select your KovaaK’s stats directory. Existing CSVs supply the history. No other application's settings are imported.
3. Open Train to set targets. A qualifying play counts toward one goal. Specific sensitivities take priority, then additional runs count toward Any.

Configuration lives under `%USERPROFILE%\.g00dApp`. See [.env.example](.env.example) for optional overrides. Trainer and interface state use local WebView2 storage.

## Workspace

- **Train** keeps your menu beside the selected scenario. Select a scenario to edit targets, sensitivity and play counts directly. **Remove scenario** takes it out of the active menu and leaves your score history intact.
- **Benchmarks** keeps the rank matrix and pinned tabs. Click a scenario name to open **Review → Scenarios**, or click **Play** beside it to launch challenge mode in KovaaK’s. Right-click a scenario for training, notes and history.
- Use the gear beside a benchmark name in **Train** to hide earlier ranks automatically or choose individual columns. Preferences are shared with **Benchmarks** for that difficulty. The menu groups all matching scenarios by benchmark and difficulty, with favorites first. Auto-hide considers every menu scenario in that difficulty, including ones you have yet to play.
- **Review** groups Sessions, Scenarios and Statistics. Open a session to see what you played, or choose a scenario to compare performance across sensitivities. Collapse the search list to give the chart more space.
- The training bar on Train shows the first unfinished goal for the selected scenario. Progress continues to count while you browse other tabs.

The first time you open a history, the app may read older CSVs missing from the recent-play cache. It saves those results under `%USERPROFILE%\.g00dApp\cache` and checks modification times on later launches. **Clear Cache** removes these summaries.

## Development

Use Go 1.24.5 or later, Node 22 or later and Wails v2.11.0. Run these commands from the repository root.

```sh
npm ci --prefix frontend
npm run build --prefix frontend
npm test --prefix frontend
go test ./...
python3 -m unittest discover -s scripts/tests
node scripts/product.mjs --check
bash scripts/build_portable_zip.sh
```

Packaging requires Bash, zip and sha256sum. Output goes to `build/bin`. Edit `product.json` and run `node scripts/product.mjs` to refresh build metadata. For a version change, run `bash scripts/bump_version.sh 1.0.1`.

See [contributing](CONTRIBUTING.md), [attribution](ATTRIBUTION.md) and the [GNU GPL v3.0](LICENSE).

## Training

- **Add scenarios** lets you select multiple scenarios, apply a percentage of PB and save a set of sensitivity requirements. Use cm/360 as your in-game sensitivity scale for specific goals. Other recorded scales count only toward Any.
- **My menus** saves the active list. **Select** resumes a menu, including paused edits and progress. **Update** replaces the saved plan with your current scenarios and goals. **Start fresh** refreshes percentage goals against current PBs, while manually typed scores stay fixed. Today includes earlier runs on the same local calendar day. Use Clear progress in training settings to count from now.
- **Auto** uses timed history to distinguish fixed 60-second scenarios from gauntlets. Unknown uses raw scoring. Use the selector beside a scenario to override it for future targets. The picker uses recent runs and the active menu uses full history.
- **Play** opens the selected scenario in challenge mode through Steam. Change sensitivity inside the game.
- **My menus → Scenarios and menu actions → Export** writes an ordered collection with one play per scenario under the game's Saved/SaveGames/Playlists directory. Export requires the original stats directory next to Saved. Exporting again replaces the matching `g00dApp - <menu>.json`, including in-game edits. If the game still shows an older playlist, click a scenario in the expanded menu to launch it through Steam without switching your active menu.
