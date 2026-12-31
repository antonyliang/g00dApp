# g00dApp

g00dApp is a Windows training companion for KovaaK’s. Build a practice menu, track goals as you play and use your local run history to decide what to work on next.

**[Download the latest release](https://github.com/antonyliang/g00dApp/releases/latest)** · [Training Menu](#your-first-training-menu) · [Aim Rating](#read-your-aim-rating) · [Training Insights](#choose-what-to-practice) · [Troubleshooting](#troubleshooting)

## Get started

1. **Install.** Extract the portable ZIP to a writable folder on Windows x64 and run `g00dApp.exe`. The app uses Microsoft Edge WebView2. Open g00dApp manually when you want to train.
2. **Connect your benchmark progress.** Paste the 17-digit SteamID64 from [Steam account details](https://store.steampowered.com/account/) into **Settings → Steam ID**. You only need the number.
3. **Check your stats directory.** In your Steam library, right-click KovaaK’s and choose **Manage → Browse local files**. Open `FPSAimTrainer\stats` and copy its full path into **Stats directory**. The folder should contain your run CSV files. Choose **Save** to unlock the other tabs.
4. **Verify the connection.** Complete a challenge in KovaaK’s. Open **Review → Sessions** and look for the new run. You can start training immediately, even with no previous history.

A typical Windows stats directory is `C:\Program Files (x86)\Steam\steamapps\common\FPSAimTrainer\FPSAimTrainer\stats`. Your Steam library may be on a different drive.

## Your first training menu

Use **Train** to turn a list of scenarios into a session with a clear stopping point. The screenshots in this guide use sample training data.

![Daily fundamentals training menu with two of six scenarios complete, BeanTS selected, and two goals beside the recent score chart](docs/screenshots/training-menu.png)

1. **Build a routine.** Choose **Add scenarios** to build on the current list, or **New menu** to start a separate routine. Pick a few scenarios and set a percentage of your personal best (PB) and a required play count. Leave sensitivity at **Any** to start. Drag the grips on the left to change the order.
2. **Select a scenario on the left.** The right side shows its last 20 runs and goals. The dotted lines mark saved targets. **Target preview** shows what the current percentage of your latest PB would be. In the example the preview is 1,358.5, but the first saved target is still 1,350.
3. **Choose Play** to open the challenge through Steam. Watch **Qualifying runs** as you train. BeanTS has four plays, but only 1,365 and 1,390 cleared the first target. That leaves one more run at 1,350 or better and a separate run at 1,400 or better at 40 cm/360. Each play counts once. The chart labels the latest scores by play number across the scenario’s recorded history. Hover over a point or focus it with the keyboard to see its cm/360 when available.
4. **Move to the next scenario** when its goals turn green. Use **History** to investigate a sticking point, or **Add goal** to practice at another sensitivity. Change sensitivity inside KovaaK’s.

### Save a routine and resume it

![My menus showing Daily fundamentals as current and Select buttons for Tracking warmup and Click timing](docs/screenshots/my-menus.png)

Open **My menus**, enter a name and choose **Save current menu**. Use **Select** to switch routines and resume the working list where you left off. Use **Update** only when you want to replace a saved plan with the current list and goals.

To repeat the saved routine from scratch, expand **Scenarios and menu actions** on the current menu and choose **Start fresh**. Percentage targets refresh against your latest PBs. Manually entered scores stay fixed.

## Read your Aim Rating

Open **Review → Aim Rating** to answer “Am I improving across the scenarios I practice?” Your baseline is personal. Two players with the same rating can have very different scores. Compare a few weeks at a time and check whether improvement spans several families.

![All-time Aim Rating graph with dashed provisional history, the November 11 calibration marker at 1,000 and a solid line ending at 1,026.3](docs/screenshots/aim-rating.png)

- **Find the baseline.** The dashed line starts once three families meet the provisional requirements. When ten families fully qualify, the marker anchors that day at 1,000. Earlier estimates shift together, preserving the gains and losses between them.
- **Check the date range.** The example ends at 1,026.3, up **26.3 points since calibration**. With **All time** and **Include provisional history** selected, the comparison starts at 981. That explains the larger **+45.3 points**, equivalent to a 3.19% improvement in measured performance.
- **Look beyond the last dip.** The line fell from its December peak, yet nine of ten updated families improved across the full period. Switch to **14 days** or **28 days** to see which skills changed recently. Today’s runs enter the rating after local midnight.

### Returning after a break

Time away leaves your last measured rating and original baseline intact. **Overall confidence** reflects the families you regularly train. After 28 full idle days, confidence begins to fade. If all families started at full confidence, **Recalibrating** appears after 38 full idle days. You keep your peak rating and can compare your return with your pre-break rating.

Your new scores have more influence on your performance estimate after a break. Recalibration ends once overall confidence reaches 80% and you have trained on at least three completed rated days covering at least 60% of your weighted practice profile. Your routine can gradually change. You can finish recalibrating before you’ve regained all the points you lost.

### Decide what to practice next

![Family contributions with BeanTS expanded into three variants that contributed 24.27 points together, and Pasu down 5.04 points](docs/screenshots/family-contributions.png)

Scroll to **Family contributions** and expand a family. Each variant compares against its own history, and related variants share one family’s influence. Here, all three BeanTS variants improved and together contributed **+24.27 points**. **Performance** measures the family’s change. **Rating points** also account for its daily weight in the overall rating.

Pasu fell 2.45% in the same period. Select its name to inspect recent runs. If the decline persists across sessions, add it to your next menu and try one technique change. Use the rating to spot patterns, then choose practice based on what you want to improve.

Under **Settings → Advanced → Aim Rating**, use **Build dictionary** to review additional words to ignore when matching names. **Show scenario families** lets you move selected scenarios, separate them, or restore automatic grouping. To combine groups, choose **Merge family** on the source, pick the family to keep, then confirm and choose **Save families**. Changes recalculate history without editing your CSVs. See [how families and ratings are calculated](docs/aim-rating-families.md).

## Choose what to practice

Open **Review → Training Insights**. **Recommended** shows up to six families. Both **Recommended** and **Balanced** menus rank each suggestion by the opportunity to improve, the strength of the evidence and your practice history. Training across more days and weeks increases relevance. Relevance halves every 60 days away. No category has a quota or cap. If only recalibrations qualify, they can fill the list. **All** shows every current suggestion. Choose **Recalibrate neglected skills** in the menu builder for a longer review session. Each card shows the evidence. Badges beside the scenario show your highest earned scenario rank in each starred benchmark. Hover over a badge to see the full benchmark name and difficulty. Changing the practice variant updates its badges. Hover over its category icon or focus the category label to see the practice advice. Select the scenario name to open its history. Use the clock to snooze a suggestion for seven days or the trash icon to hide that scenario across recommendations until you play it again. Suggestions prioritize practice needs and evidence, with no reward for projected rating gains.

| Insight | What to try |
| --- | --- |
| Underperforming | Check whether a recent drop in typical scores persists after warming up. |
| Unrealized potential | Work on repeating stronger runs when your best performances improve faster than your median. |
| Widening score spread | Practice a steady pace when recent results vary more than usual. |
| Approaching a breakthrough | Build on repeated runs within 2% of your personal best. |
| Consolidate improvement | Check whether a recent gain holds across more sessions. |
| Stalled progress | Try changing one practice cue after a stretch of flat typical and strong scores. |
| Relative weakness | Work on a lower rank compared with other scenarios in the same starred benchmark category and difficulty. |
| Neglected weakness | Revisit a sustained decline after at least two weeks of practicing other scenarios. |
| Recent regression | Review technique after several training days below your usual range. |
| Recalibrate | Spread the suggested plays across sessions. Today’s plays count toward the estimate. |
| Plateau | Try a different technique cue when frequent practice has produced little change. |
| Momentum | Repeat a recent improvement to see whether it holds. |
| Consistency | Work on reproducing your stronger runs more often. |
| Establish a baseline | Finish collecting evidence for a family close to qualifying. |
| Training imbalance | Check whether a smaller share of practice was intentional. |
| Transfer validation | Test a related variant to see whether a gain carries over. |

**Recalibration example.** At 50% confidence, the suggested scenario needs 5 plays to return to full confidence. Each play restores ten percentage points, even past the eight-run daily cap on score weighting. After three plays, the estimate reaches 80% and the suggestion clears immediately. Aim Rating updates after midnight. The play count shown on the card aims for 100%. You can spread those plays over multiple days. Confidence starts fading again after 28 idle days. The family uses the highest confidence among established variants. Plays on different variants do not add together. Recalibrate only offers variants that have established their own baseline.

Short-term comparisons use the latest 6–10 plays against the preceding 12–30 plays across at least two days. The comparison accounts for normal score variation and skips breaks longer than two weeks. Stalled progress compares two blocks drawn from the latest 32–60 plays across at least three days. Relative weakness requires at least two ranked peers and a higher rank in a majority of them.

A sustained trend needs six training days (including today if eligible) with at least three usable runs each, including a day in the last week. If four weeks of history are too sparse, the comparison can reach back six weeks when three days fall within the last three weeks. Consistency can appear after four days with at least six runs each. Other insights have their own criteria. A suggestion is a reason to investigate. It cannot tell you why your performance changed.

- **Pick scenarios yourself.** Choose a variant on a card and select **Add to menu**, or check several cards across filters and add them together. Cards turn gray for scenarios already in the selected menu. Use **Hidden** to restore it while the signal is present.
- **Build a menu.** Choose the destination under **Add to**, then select **Build recommended menu**. Choose a focus and size, preview the selection, swap or remove scenarios, and confirm. The default skips scenarios trained today and limits each family to one slot. If too few suggestions qualify, the preview shows the smaller set.
- **Keep your progress.** The default destination is your active training list. Adding to another saved menu changes its paused working list. Select it in **Train → My menus** to resume. Use **Update** to make those edits part of the saved plan. Creating a new menu saves it separately and leaves the current session open.

## Explore benchmarks and review runs

**Benchmarks** opens the catalog. Pin benchmarks for quick access, then drag pins or focus one and press **Alt + Left** or **Alt + Right** to reorder. Choose **Explore** to return to the catalog. Stars control favorites independently of pins. Favorites also appear in Train.

Click a scenario to open **Review → Scenarios** and compare scores across sensitivities. Right-click a benchmark scenario for training, notes and history. **Review → Sessions** groups runs by time and **Statistics** summarizes your practice.

In Train, use the gear next to a benchmark to hide earlier ranks automatically or choose visible columns. These preferences also apply to that difficulty in Benchmarks.

## Goals, menus and exports

- **Add scenarios** lets you select multiple scenarios, apply a percentage of PB and save a set of sensitivity requirements. Search skips selected scenarios. Clear the search to review or uncheck them. Use cm/360 as your in-game sensitivity scale for specific goals. Other recorded scales count only toward Any.
- **Session progress.** Only runs from the current session count toward goals. The session ends after the inactivity gap in Settings (20 minutes by default). Use Clear progress in training settings to count from now.
- **Auto** checks the latest run for each scenario. Raw matches 59–61 seconds of unpaused play. Gauntlet matches when the score plus unpaused seconds is within 1 of 1,000. If both match, Auto uses the most recent earlier run that matches just one rule. If there’s no such run, or the latest run matches neither rule, Auto shows Unknown and uses raw scoring. Existing goal scores stay fixed until you edit or recalibrate them.
- **My menus → Scenarios and menu actions → Export** writes an ordered collection with one play per scenario under the game's Saved/SaveGames/Playlists directory. Export requires the original stats directory next to Saved. Exporting again replaces the matching `g00dApp - <menu>.json`, including in-game edits. If the game still shows an older playlist, click a scenario in the expanded menu to launch it through Steam without switching your active menu.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Only Settings is available | Enter all 17 digits of your Steam ID and choose **Save**. |
| Runs are missing | Check the stats folder for a new CSV after a challenge. Verify its full path in Settings. Under **Advanced**, set **Stats files to read at startup** to 0 to load all existing files at startup. |
| Today’s practice is missing from Aim Rating or Training Insights | Aim Rating uses completed local days. Training Insights updates with each recorded play. Check Sessions to confirm the run was recorded. |
| An expected benchmark is missing | Try **Settings → Advanced → Benchmarks → Sync now**. If sync fails, the last saved or built-in catalog stays available. |
| Old summaries look incorrect | **Settings → Local data → Clear Cache** removes cached summaries. Opening history again can take longer while the app reads older files. |

## Data and network access

Settings and cached summaries live in `%USERPROFILE%\.g00dApp`. Menus, pins, family assignments and other interface preferences use local WebView2 storage. An optional [environment setting](.env.example) changes the default stats directory.

Aim Rating and Training Insights are calculated locally. The app requests benchmark progress from KovaaK’s using your Steam ID, syncs the benchmark catalog from evxl.app at startup and contacts GitHub when you check for updates.

## Updating the Windows app

Open **Settings → App updates → Check for updates**. Save any settings edits, then choose **Update and restart**. The app downloads the latest stable Windows x64 executable from this repository, checks its size and SHA-256 digest against GitHub release metadata, and restarts from the same path. The app folder must be writable. The previous executable stays beside it with a `.previous` suffix for recovery.

If your build lacks this button, download and extract a newer portable ZIP from [GitHub releases](https://github.com/antonyliang/g00dApp/releases/latest) once.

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
