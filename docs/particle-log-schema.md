# emergence-world-particle-log/v1

The **particle-log**: the operator's horizon-limited self-read over time.
Second of the three streams. Shares the world-log's time base so stream
divergence is computable (the world-log is ground truth; where this stream's
account differs, the difference is structured horizon effect or
misclassification — measurable, later work).

## The horizon

`support` = the row's edges: the bodies whose pull passes both row
thresholds. **The particle sees exactly what pulls it.** No position of any
body outside support, no control history, no global labels, no observer.

## Export layout

JSONL; one metadata record, then `self_read` records in chronological order.

## Record fields

- `time` — simulator time (shared base with the world-log).
- `trigger` — why this record exists (transitions, not ticks):
  - `regime_change` — the self-read's regime label changed,
  - `visible_world_event` — a world event whose `changedCells` touch the
    support (capture/escape are always visible: they are about the row),
  - `felt_intervention` — the god-hand displaced the operator directly
    (API-level; the v1 UI's operator drag is a player-hand impulse, which is
    physics, not intervention).
- `regime` — self-read label: `adrift`, `cruising` (free); `held`,
  `orbiting`, `plunging` (captured + concentrated); `contested` (captured +
  balanced); `mixed-pull`. Thresholds in `js/observe/particlelog.js` (`PN`).
- `confidence` — distance from the nearest classifier boundary, scaled to
  [0,1] (geofield metacognition port): near a boundary, the label is a
  coin-flip, and the log says so.
- `entropyNorm`, `effectiveN` — shape of the pull distribution (dominance).
- `support`, `captured`, `speed`, `nearestBody`, `nearestDist`.

## What this stream cannot contain

The word "intervention" never appears in a record unless the operator itself
was displaced (`felt_intervention`). A god-hand event elsewhere arrives — if
at all — as an unexplained `visible_world_event`. That asymmetry against the
world-log is the design, not a defect: the two streams have complementary
blindnesses (sensitivity vs horizon), and their divergence is the material
the lore-master scaffold is shaped to consume.
