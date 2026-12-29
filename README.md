# g00dApp

A Windows desktop training companion for KovaaK’s. Track qualifying plays at different sensitivities, follow benchmark progress and review sessions from your local stats files.

## Getting started

1. Extract the portable ZIP and run `g00dApp.exe` on Windows x64 with WebView2 installed.
2. In Settings, check your Steam ID and select your KovaaK’s stats directory. Existing CSVs supply the history. No other application's settings are imported.
3. Open Train to set targets. A qualifying play counts toward one goal. Specific sensitivities take priority, then additional runs count toward Any.

Configuration lives under `%USERPROFILE%\.g00dApp`. See [.env.example](.env.example) for optional overrides. Trainer and interface state use local WebView2 storage.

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
- **My menus** saves the active list. Start refreshes percentage goals against current PBs, while manually typed scores stay fixed. Today includes earlier runs on the same local calendar day. Use Clear progress in training settings to count from now.
- **Auto** uses timed history to distinguish fixed 60-second scenarios from gauntlets. Unknown uses raw scoring. Use the selector beside a scenario to override it for future targets. The picker uses recent runs and the active menu uses full history.
- **Play** sends the selected scenario to Steam. Change sensitivity inside the game. **Monitor** follows the latest run in your menu and can stay on top.
- **My menus → Scenarios and menu actions → Export** writes an ordered collection with one play per scenario under the game's Saved/SaveGames/Playlists directory. Export requires the original stats directory next to Saved. If the game edits an export, choose a different menu name to preserve those edits.
