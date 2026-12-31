# Aim Rating scenario families

Aim Rating measures personal progress. The first completed day with ten qualified families sets the starting rating at 1,000. Each subsequent day adds a weighted average of changes in log performance. A gain of 40 points corresponds to about 2.81% improvement on this scale.

## Provisional history

Before calibration, three families can unlock an early estimate. Each needs a variant played on two completed days, including practice days. Skip five practice runs per variant, or three once its family has five plays on prior days. After eight effective runs, use the same daily cap, trimming and aging as the calibrated calculation. Grow the window to 40 effective runs. Confidence is capped at the fraction of that window filled, starting at 20%. Determine the provisional scoring mode at the first valid estimate using up to 40 attempts.

The early series starts at 1,000. When ten families meet the stricter criteria below, shift every provisional value by the same amount so the last provisional close equals 1,000 on calibration day. This preserves early gains and losses. The calibrated calculation runs independently.

Select **All time** and **Include provisional history** to see the dashed line leading up to the calibration marker. Combined comparisons count the provisional change into calibration day once, then use calibrated changes. Calibrated comparisons exclude provisional history by default.

## Family matching

Group names by exact equality after normalization and removal of recognized difficulty, size and speed modifiers. BeanTS, BeanTS 200% and BeanTS Larger share one family. Controlsphere and Controlsphere Click remain separate. An unmatched scenario is a family of one.

Settings → Advanced → Aim Rating scans local history on demand. An extra term is suggested when removing that word would join two existing groups. Review the examples and the family preview before applying. Approved terms apply across the device, including future scenarios. Changes replay the full history. The scan never edits the stats files.

Choose **Settings → Advanced → Aim Rating → Show scenario families** to review the current groups.

- **Move selected scenarios.** Check one or more scenarios, then choose **Move to family**. Search by family or member name and select a destination, or choose **+ New family**. Check the resulting size and confirm the move.
- **Merge two families.** Choose **Merge family** on the group you want to move. Select the family you want to keep and choose **Merge families**. This moves every current member of the source, including members hidden by your search. New scenarios still follow the dictionary.
- **Separate variants.** Choose **Make independent** to keep each selected scenario separate, even if the dictionary matches it. **Independent** collects singletons for display only. Each counts separately toward calibration and rating.

Use **Undo** to reverse the last edit or **Cancel** to discard all pending changes. Choose **Save families** to apply your edits. Manual assignments take priority over the dictionary on this device. To remove them, select the scenarios, choose **Restore automatic** and save again.

## Baselines and performance

- Start with 40 practice runs. Once the family has 40 plays on completed days, each variant needs at least 24 practice runs. Earlier practice runs never become baseline samples retroactively.
- Determine scoring from the first 40 attempts on each variant independently. Timed gauntlets use inverse completion time. Other scenarios use scores.
- Establish a separate baseline for each variant with 40 effective runs. All eligible runs share up to eight runs of weight per variant per day. Each new baseline earns zero points.
- Trim the highest and lowest 5% by effective weight from the latest 40 effective runs. Average the rest with a 30-day half-life.

## Influence

At the start of each day a family's weight equals its highest variant confidence. Split this weight proportionally among all established variants, including inactive ones. Each variant compares its estimate with its own previous estimate. Unplayed variants contribute zero change.

After 28 idle days, confidence halves every 30 days. Each return run restores five percentage points up to full confidence for subsequent days. Time away alone cannot move the rating. The timing of gains matters because family weights and the number of qualified families change over time.

## Family contributions

The table ranks updated families by the absolute number of rating points they contributed during the selected period. A family’s points are the sum of its variants’ actual contributions. Its performance compounds daily changes using each variant’s share of the family before weighting that family against the others. **Families improved** counts families with positive performance.

Expand a family to see individual score or time estimates and points. The variant count includes known members with no rating update during the period. Independent scenarios link directly to their history.
