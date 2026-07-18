# emergence-world-log/v1

Schema: `emergence-world-log/v1`, extending `matrix-emergence-event-log/v1`
(semantic-graph-visualizers, `docs/matrix_emergence_event_schema.md` in that
repo). This is the **world-log**: the honest, global, transition-driven record.
Everything downstream — witness views, the lore-master scaffold — derives from
it; nothing is recorded anywhere else that is not derivable from here.

## Export layout

JSONL. First line is one metadata record:

```json
{"type":"metadata","schema":"emergence-world-log/v1","base_schema":"matrix-emergence-event-log/v1", "...": "..."}
```

Metadata includes `run_summary`, the `b1_caveat` (b1 is graph cycle rank, not
persistent homology H1), and a `view_caveat` stating that the
observer-intervention cause exists only at this record layer. Subsequent lines
are event records in chronological order.

## Inherited from the base schema

Core fields (`event`, `time`, `preset`, `n`, `dim`, `mode`, `edgeRule`, `tau`,
`k`, `noise`, `sensitivity`), graph metrics (`edges`, `possibleEdges`,
`density`, `b0`, `b1`, deltas), `reason` (registration reason: summary,
trigger, threshold, previous/current values, delta, major), `attribution`
(primary / causes / confidence), hypercube shell fields, and the event labels
`edge_jump`, `matrix_shock`, `component_merge`, `fragmentation`,
`cycle_birth`, `cycle_loss`, `empty_field`, `near_complete`,
`complete_collapse`, `hypercube_shell_N`, `antipode_cross`.

## New in this schema

### Event labels

- `capture` — the operator's row went from zero edges to nonzero: some body's
  pull became both strong enough (`minPull`) and dominant enough (`minShare`).
  Sensitivity-independent; always major.
- `escape` — the row emptied after being nonzero. Sensitivity-independent;
  always major. Escape cost is emergent (the held component's summed pull);
  there is no cost field because there is no cost rule.

### Event fields

- `operatorRow` — the (N+1)th row at event time:
  `{ edges, shares, captured, holdingPull, effectiveN, entropyNorm }`.
  `edges` are body indices; `shares` is the full pull-share vector;
  `effectiveN` is the IPR ("how many bodies effectively pull me").
- `heldComponents` — indices (into the component list at event time) of
  components the row touches.
- `previousRowEdges` — row edge count in the prior frame.
- `changedCells` — the relation pairs `[i,j]` that flipped since the prior
  frame. **This is the evidence witnesses are allowed to see** — the reader
  derives visibility from it (`docs/witness-derivation.md`).
- `intervention` — `null`, or `{ kind, ... }` when a god-hand mutation
  happened in the detected frame (e.g. `{ "kind": "move_point", "index": 3 }`).
- `snapshot` — `{ points, activeEdges, operator: { pos, vel } }`, numbers
  rounded to 4 decimals (lean; sufficient to redraw and to recompute
  component membership post-hoc).

### Attribution

One new cause label, with top priority:

- `observer intervention` — the event frame carried a god-hand mutation. This
  label exists **only at this record layer**. Witness views are derived with
  it masked; the particle-log has no category for it. Hiding happens at the
  view layer, never here — an export always tells the truth.

## Leanness invariants

Transitions, not ticks (detectors fire on deltas; quiet frames record
nothing). References, not copies (witness views point into this log; they
duplicate nothing). In-memory cap 60 events; history via export.
