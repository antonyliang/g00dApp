# Aim Rating scenario families

Aim Rating measures personal progress. The first completed day with ten qualified families sets the starting rating at 1,000. Each subsequent day adds a weighted average of changes in log performance. A gain of 40 points corresponds to about 2.81% improvement on this scale.

## Family matching

Group names by exact equality after normalization and removal of recognized difficulty, size and speed modifiers. BeanTS, BeanTS 200% and BeanTS Larger share one family. Controlsphere and Controlsphere Click remain separate. An unmatched scenario is a family of one.

Settings → Aim Rating scans local history on demand. An extra term is suggested when removing that word would join two existing groups. Review the examples and the family preview before applying. Approved terms apply across the device, including future scenarios. Changes replay the full history. The scan never edits the stats files.

## Baselines and performance

- Start with 40 practice runs. Once the family has 40 plays on completed days, each variant needs at least 24 practice runs. Earlier practice runs never become baseline samples retroactively.
- Determine scoring from the first 40 attempts on each variant independently. Timed gauntlets use inverse completion time. Other scenarios use scores.
- Establish a separate baseline for each variant with 40 effective runs. All eligible runs share up to eight runs of weight per variant per day. Each new baseline earns zero points.
- Trim the highest and lowest 5% by effective weight from the latest 40 effective runs. Average the rest with a 30-day half-life.

## Influence

At the start of each day a family's weight equals its highest variant confidence. Split this weight proportionally among all established variants, including inactive ones. Each variant compares its estimate with its own previous estimate. Unplayed variants contribute zero change.

After 28 idle days, confidence halves every 30 days. Each return run restores five percentage points up to full confidence for subsequent days. Time away alone cannot move the rating. The timing of gains matters because family weights and the number of qualified families change over time.
