# g00dApp

A Windows desktop training companion for KovaaK’s. Track qualifying plays at different sensitivities, follow benchmark progress and review sessions from your local stats files.

## Getting started

1. Extract the portable ZIP and run `g00dApp.exe` on Windows x64 with WebView2 installed.
2. In **Settings → General**, select your KovaaK’s stats directory, enter your 17-digit SteamID64 under **Steam ID override**, and click **Save**. The other tabs unlock once the ID is saved.
3. Open Train to set targets. A qualifying play counts toward one goal. Specific sensitivities take priority, then additional runs count toward Any.

Configuration lives under `%USERPROFILE%\.g00dApp`. See [.env.example](.env.example) for an optional default stats directory. Trainer and interface state use local WebView2 storage.

## Updating the Windows app

Open **Settings → App updates → Check for updates**. Save any settings edits, then choose **Update and restart**. The app downloads the latest stable Windows x64 executable from this repository, checks its size and SHA-256 digest against GitHub release metadata, and restarts from the same path. The app folder must be writable. The previous executable stays beside it with a `.previous` suffix for recovery.

If your build lacks this button, download and extract a newer portable ZIP from [GitHub releases](https://github.com/antonyliang/g00dApp/releases/latest) once.

## Workspace

- **Train** keeps your menu beside the selected scenario. Select a scenario to edit targets, sensitivity and play counts directly. The trash icon removes it from the active menu and leaves your score history intact. The chart shows your last 20 runs with a dotted line for each distinct goal score.
- **Benchmarks** syncs the catalog from evxl.app in the background at startup. If sync fails, the last saved or built-in catalog stays available. Use **Settings → Benchmarks → Sync now** to retry. Click a scenario name to open **Review → Scenarios**. There, click **Play** beside its name to launch challenge mode in KovaaK’s. Right-click a scenario for training, notes and history.
- Use the gear beside a benchmark name in **Train** to hide earlier ranks automatically or choose individual columns. Preferences are shared with **Benchmarks** for that difficulty. The menu groups all matching scenarios by benchmark and difficulty, with favorites first. Auto-hide considers every menu scenario in that difficulty, including ones you have yet to play.
- **Review** groups Sessions, Scenarios, Aim Rating and Statistics. Open a session to see what you played, or choose a scenario to compare performance across sensitivities. Collapse the search list to give the chart more space.
- **Review → Aim Rating** tracks your personal progress. Your rating starts at 1,000 when ten scenario families qualify. Each variant maintains its own performance baseline. Related variants share the influence of one family. A gain of 40 points represents about 2.81% improvement on this scale.
- **Settings → Aim Rating → Build dictionary** scans local scenario names for additional modifiers. Review the suggested matches and choose **Apply dictionary** to save your selections on this device. **Refresh dictionary** lets you add or remove terms later. Changing the dictionary recalculates your rating history without editing any scores.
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

- **Add scenarios** lets you select multiple scenarios, apply a percentage of PB and save a set of sensitivity requirements. Search skips selected scenarios. Clear the search to review or uncheck them. Use cm/360 as your in-game sensitivity scale for specific goals. Other recorded scales count only toward Any.
- **My menus** saves the active list. **Select** resumes a menu, including paused edits and progress. **Update** replaces the saved plan with your current scenarios and goals. **Start fresh** refreshes percentage goals against current PBs, while manually typed scores stay fixed. Only runs from the current session count toward goals. The session ends after the inactivity gap in Settings (20 minutes by default). Use Clear progress in training settings to count from now.
- **Auto** checks the latest run for each scenario. Raw matches 59–61 seconds of unpaused play. Gauntlet matches when the score plus unpaused seconds is within 1 of 1,000. If both match, Auto uses the most recent earlier run that matches just one rule. If there’s no such run, or the latest run matches neither rule, Auto shows Unknown and uses raw scoring. Existing goal scores stay fixed until you edit or recalibrate them.
- **Play** opens the selected scenario in challenge mode through Steam. Change sensitivity inside the game.
- **My menus → Scenarios and menu actions → Export** writes an ordered collection with one play per scenario under the game's Saved/SaveGames/Playlists directory. Export requires the original stats directory next to Saved. Exporting again replaces the matching `g00dApp - <menu>.json`, including in-game edits. If the game still shows an older playlist, click a scenario in the expanded menu to launch it through Steam without switching your active menu.
