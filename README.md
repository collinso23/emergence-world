# emergence-world

A world of drifting points whose relation matrix is the source of structure,
navigated by one gravitating operator-particle.

**The operator is the (N+1)th row of the adjacency matrix.** World points
relate to each other by a relation law (distance threshold, k-nearest, fixed,
complete); the operator relates to world points by influence — a row-edge
exists where a body's pull is strong enough and dominant enough. Capture is
the row connecting into a component; escape is breaking those edges with your
own force.

Merged from two parent projects (see `PLAN.md` for the full design record):

- **geofield** (`../geofield/`, MIT) — the 4-phase single-particle engine
  (FORCE / INTEGRATE / RULE / OBSERVE), dominance metrics, metacognition
  self-read, harness pattern. Ported here to n dimensions.
- **semantic-graph-visualizers** (`../semantic-graph-visualizers/`) — the
  Matrix Emergence Simulator + Matrix Morph Lab: shape presets, relation
  laws, graph stats, event detectors, attribution, JSONL export schema.
  (The `packet` preset was not ported — it is bound to that repo's source
  conversation data.)

## Run

Open `index.html` in a browser. No build step, no server, no dependencies.

```bash
node harness/run.js     # deterministic module tests + golden regression
```

## Controls

Pause/play/step; drag mode: **rotate view** (matrix-preserving) / **move
point** / **fling operator**; sliders for preset, n, dim, edge rule, tau, k,
noise, sensitivity, row thresholds; locks per control; R2/R3 toggles (off by
default). Manual world mutations while interacting are recorded as
`observer intervention` in the world-log — typed at the record layer,
invisible to in-world views.

## The three streams

- **world-log** — global, honest, transition-driven event record. Schema:
  `emergence-world-log/v1` (`docs/event-schema.md`), extending
  `matrix-emergence-event-log/v1`. Exportable as JSONL.
- **particle-log** — the operator's horizon-limited self-read over time
  (`docs/particle-log-schema.md`). The horizon is the row's support: the
  particle sees exactly what pulls it. Records transitions, not ticks.
- **lore-master-log** — scaffold only (`docs/lore-master-scaffold.md`,
  `logs/lore-master-log.jsonl`). No narration is generated in v1.

**Component witnesses** are query-time views over world-log exports, not a
runtime system: `node tools/witness_reader.js <export.jsonl>` derives
per-component visibility and restricted-evidence attributions
(`docs/witness-derivation.md`).

## Fencing — testable vs illustrative

| Testable (F) | Illustrative (U) |
|---|---|
| Capture/escape as row-edge events | Spaceship / celestial fiction |
| Matrix-preserving vs rewriting observer moves | "As above, so below" recursion cosmology |
| Attribution divergence under evidence masks | Emergent religions / mysticism readings |
| R2/R3 effects vs the frozen golden base | Who-slot theology |
| Particle-log vs world-log divergence structure | Lore Master as narrator-character |

What emerges mechanically is attribution divergence under partial evidence.
The religious reading of that divergence is authored interpretation — kept in
the illustrative column, never claimed as output.

## License

Not yet declared (operator decision pending). geofield is MIT;
semantic-graph-visualizers carries no license file. Until declared, treat as
all-rights-reserved.
