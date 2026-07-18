# emergence-world — v1 build plan

Drafted 2026-07-18 (S53). Consolidates the full session conversation.
Moves to `GAME_DEV/emergence-world/PLAN.md` when the repo is scaffolded.

## Context

Merge of **geofield** (single-particle force-field engine + research layer,
`GAME_DEV/geofield/`) with the **emergence morph** — Matrix Emergence
Simulator + Matrix Morph Lab as one unit, from
`GAME_DEV/semantic-graph-visualizers/` (S50). Source map:
`sources.md` (this dir). The design was settled across arcs 7–10; each
decision below names its origin.

## Decisions and origins

| Decision | Origin |
|---|---|
| Asymmetric composition: world = sim's drifting points; operator = geofield's dot; wells := world points | operator vision (arc 7), geo mapping |
| The operator is the (N+1)th row of the adjacency matrix | geo mapping, operator accepted |
| Merge scope: both apps as one unit (pause-and-drag confirmed) | operator (arc 6) |
| Artifact home: new sibling repo `GAME_DEV/emergence-world/` | operator (arc 9) |
| World motion: minimal core R1+R4+R5; solar-system mimicry rejected | operator (arc 9) |
| **R2/R3 approved as off-by-default toggles, attached post-baseline-freeze** | operator (this arc) |
| Three streams: world-log / particle-log / lore-master-log (triarchal; operator-verified against geometrica — geo has not read that repo) | operator (arcs 8–9) |
| God-hand: typed-external at record layer, hidden at view layer | geo recommendation, operator accepted (arc 9) |
| Component witnesses in v1; **data-lean constraint** | operator (arc 10) |
| Lore-master: **scaffold, not implant** | operator (arc 10) |
| Fencing: testable vs illustrative columns (inherit geofield F/U discipline) | geo flag, operator's mysticism framing (arc 9) |

## Architecture

Inherits geofield's four-phase engine, generalized to n dimensions:

1. **FORCE** — operator only (R4). Wells are the world's points; softened
   inverse-square in world-space nD. `computeForceAt` ports to vector form
   (the 2D x/y hardcoding is the one substantive engine change).
2. **INTEGRATE** — semi-implicit Euler, operator only. World points do not
   integrate forces (no n-body anywhere in v1).
3. **RULE** — read-write hooks: world drift (R1), structural changes,
   R2/R3 toggles (off by default), interventions.
4. **OBSERVE** — read-only: relation/adjacency computation, event
   detectors, world-log, particle-log, metacognition, render.

Physics lives in world-space nD (dim 2–6). The view is projection-only:
rotate/zoom never touch coordinates. Manual point-move edits world
coordinates and is therefore a rewriting move (see Observer surface).

### World rules

- **R1 — seeded drift** (port from sim): bounded per-point velocity random
  walk; structural changes on a timer; deterministic per seed.
- **R4 — one gravitating particle**: only the operator feels force.
- **R5 — capture/escape semantics**: operator row-edges form where a body's
  pull-share crosses threshold (geofield dominance metrics: entropy / IPR /
  max-share). Capture = the row connecting into a component; escape = input
  force breaking those edges. Escape cost is *emergent* — the summed pull of
  the holding component; no artificial cost rule.
- **R2 — mass from the matrix** (toggle, off): well weight `w_i = w0 ·
  f(deg_i)` (or component size), f linear with cap. Known caveat: weights
  jump when edges flip; optional smoothing (EMA on weight) as a toggle
  param. Identity: influence follows topology.
- **R3 — alignment along edges** (toggle, off): `v_i ← (1−α)·v_i +
  α·mean(v_j : j∼i)`, α small. Components become currents. Known-math
  filing: Vicsek / Cucker–Smale flocking on a dynamic proximity graph.

### Operator surfaces (kept distinct by design)

- **Player-hand (in-world)**: geofield's drag/fling input on the particle;
  subject to physics. Optional later: continuous thrust.
- **God-hand (observer)**: pause/play/step; drag-mode = move-one-point /
  rotate-view; zoom. The operator-set splits lawfully:
  **matrix-preserving** (rotate, reflect, translate — view or rigid
  world-space motions) vs **matrix-rewriting** (move-point, zoom/scale
  where τ is absolute, τ/k/rule changes). Every god-hand world mutation
  emits an event whose attribution includes the new cause label
  **`observer intervention`** — typed at the record layer, invisible at the
  view layer.

## The three streams (+ derived witness views)

Lean invariant, all streams: **record transitions, not ticks**.

1. **world-log** — the honest global record. Port of the sim's detectors
   (edge_jump, matrix_shock, merge/fragmentation, cycle birth/loss,
   saturation, shells, antipode) + new detectors: `capture` / `escape`
   (operator-row events) + `observer intervention` cause. Memory cap (60)
   stays; history via JSONL export. Schema: **`emergence-world-log/v1`**,
   extending `matrix-emergence-event-log/v1` (adds `operatorRow` — edge
   list + pull shares — the intervention cause label, and capture/escape
   labels; keeps the b1-is-cycle-rank caveat).
2. **particle-log** — horizon-limited self-read over time. Horizon := the
   row's support (the bodies whose pull-share exceeds threshold — the
   particle sees exactly what pulls it; the self-read's "effective wells"
   *is* the horizon). Record shape: `{t, regime, confidence, entropy,
   effectiveWells, trigger}` where trigger ∈ regime_change |
   visible_world_event | felt_intervention. Written on transitions only.
   Shares the world-log time base and event ids so stream divergence is
   computable later (this is what buys geofield's deferred Q3/F3 an
   instrument; not v1 work — the format just keeps it possible).
3. **lore-master-log** — **scaffold only**: schema doc (inputs: world-log +
   particle-log + witness views; output shape: gated narration entries,
   tiers named, empty), an empty log file, and the export pipeline that
   feeds it (the sim's bundled-LLM-prompt pattern is the seam). No
   narration generation in v1.

**Component witnesses = query-time views, not a runtime system.** Zero
sim-loop cost, near-zero storage. Derivation (documented in schema docs):
a witness is a component at event time (membership recomputable from the
event snapshot's `activeEdges`); its evidence mask hides beyond-horizon
deltas, control-change history, and the `observer intervention` label;
local attribution = the existing attribution heuristic run on the masked
event. Divergent 5W1H interpretations are therefore *derivable* from the
honest record — the who-slot is unfillable from inside by construction.
Ships as `tools/witness_reader` (JSONL in → per-component views +
restricted attributions out) — recommended over documentation-only because
the tool doubles as the verification instrument for the derivability
claim. *(Default, operator may downgrade to documented-derivation.)*

## Repo layout

```
emergence-world/
  README.md                 identity, fencing table, run instructions, source credits
  LICENSE                   operator's call (geofield is MIT; note: semantic-graph-
                            visualizers has no license file — same author, but v1
                            should state its own terms)
  index.html  css/style.css
  js/engine.js              nD vector port of geofield 4-phase core
  js/world.js               R1 drift, structural changes, seeded rng
  js/relations.js           edge rules, adjacency, graph stats (port: graphMath,
                            shapeGenerator adjacency)
  js/operator.js            particle, input force, row computation (dominance port)
  js/rules/mass-from-matrix.js   R2 (off)
  js/rules/alignment.js          R3 (off)
  js/observe/worldlog.js    detectors + attribution + reason (port from sim)
  js/observe/particlelog.js self-read stream
  js/observe/metacognition.js    port from geofield
  js/render.js              projection, matrix heat, timeline (port)
  js/input.js               player-hand + god-hand, intervention typing
  docs/event-schema.md      emergence-world-log/v1
  docs/particle-log-schema.md
  docs/witness-derivation.md
  docs/lore-master-scaffold.md
  tools/witness_reader.(js|py)
  harness/run.js  harness/out/golden.json
```

Import strategy: port-and-adapt (copy modules in, credit sources in
README). Both sources are no-build vanilla JS; the new repo stays
no-build/no-server, `node harness/run.js` for tests.

## Build phases (each ends with verification)

- **P0 — scaffold.** Repo, README with fencing table, license, schema
  stubs, empty lore-master-log. *Verify: files exist, README states the
  one-sentence identity ("the operator is the (N+1)th row").*
- **P1 — world core.** nD engine port; drift; relations; matrix render.
  No operator yet. *Verify: seeded world trajectory reproducible;
  known-math oracle — clean hypercube shells appear at exactly 2√h under τ
  sweep (ported check); graph stats spot-match hand computation. Record
  first golden.*
- **P2 — operator row.** Particle in the field; wells := points; dominance
  shares; row edges; capture/escape detectors. *Verify: staged scenario —
  passive operator near a component → `capture` event; applied force →
  `escape` event; row shares sum sanely.*
- **P3 — observer surface.** Pause/step; move-point; rotate/zoom;
  intervention typing. *Verify: paused move-point → event with primary
  cause `observer intervention`; rotation → zero relation events
  (preserving); τ change → rewriting events attributed to tau drift.*
- **P4 — streams + witness reader.** World-log export (new schema);
  particle-log; scaffold docs; witness_reader. *Verify: run session →
  export → reader yields divergent attributions for a staged intervention
  (world-log: observer intervention; witness view: point motion or
  unknown/mixed); particle-log records transitions only (count ≪ frames).*
- **P5 — freeze + toggles.** Freeze golden baseline in harness (base sim
  byte-identical guard, geofield pattern). Then attach R2, R3 off-by-
  default. *Verify: toggles off → golden passes unchanged; R2 on → pull
  shares track degree in a staged config; R3 on → component velocity
  variance falls (alignment) while base metrics with toggles off remain
  identical.*

## Fencing table (goes in README)

| Testable (F-column) | Illustrative (U-column) |
|---|---|
| Capture/escape as row-edge events | Spaceship / celestial fiction |
| Preserving vs rewriting observer moves | "As above, so below" recursion cosmology |
| Attribution divergence under evidence masks | Emergent religions / mysticism reading |
| R2/R3 effects vs frozen base | Who-slot theology |
| Particle-log vs world-log divergence structure (Q3-adjacent, post-v1) | Lore Master as narrator-character |

What emerges mechanically is attribution divergence; the religious reading
is authored interpretation. The fiction loses nothing; the claims stay
honest.

## Explicitly not in v1

Narration generation (scaffold only); in-world agents (v2-or-never —
components must first prove insufficient); n-body world self-gravity;
nesting *implementation* (v1 data model carries the affordance only: a body
record may reference a sub-system; nothing reads it); information
propagation delay (horizon-limited visibility only); multiple dynamical
particles.

## Open items

- Witness reader: tool (default, above) vs documented derivation only.
- License for the new repo.
- Geo-side, auditor-mode: whether Pilot 3 (Geofield D2, parked S25) is
  formally consumed by this thread — flag only.
