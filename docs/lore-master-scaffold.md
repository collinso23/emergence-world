# Lore-master scaffold (v1: structure only — no narration is generated)

The lore-master-log is the third stream: the only reader of the other two.
v1 ships this scaffold — the interfaces, the tier structure, an empty log —
and deliberately does not implant narration. Nothing here runs.

## Inputs (all exist today)

1. **world-log** export (`emergence-world-log/v1`) — ground truth, including
   typed `observer intervention` causes.
2. **particle-log** export (`emergence-world-particle-log/v1`) — the
   operator's horizon-limited account, shared time base.
3. **witness views** (`tools/witness_reader.js` output) — per-component
   restricted-evidence accounts.

The bundled-analysis-prompt pattern from the parent simulator (a prompt
shipped inside the export, pointing at the schema doc) is the intended seam:
a narrator — human or LLM — consumes exports, never live state.

## Output shape (defined now, produced never — in v1)

`logs/lore-master-log.jsonl`, one metadata record + narration entries:

```json
{"type":"narration","tier":1,"time_range":[t0,t1],"sources":{"world":[eventIds],"particle":[recordIds],"witnesses":[viewRefs]},"text":"..."}
```

Every entry must cite its sources. An entry with no source ids is invalid at
every tier — narration is gated on the record, or it is not narration.

## Tiers (named now, gated later)

- **Tier 1 — chronicle.** May state only what the world-log states, in
  plain language. May name `observer intervention` as such (the chronicle is
  system-facing, not in-world).
- **Tier 2 — inhabitant account.** Speaks from inside: only particle-log and
  witness-view content. May NOT name interventions, global labels, or control
  history — everything Tier 1 knows and Tier 2's sources don't is dramatic
  irony, mechanically derivable as the diff between source sets.
- **Tier 3 — interpretation.** The authored layer: readings, fictions,
  faction voices. Must cite Tier 1/2 entries it interprets, and is fenced as
  illustrative (README fencing table) — never evidence, never a claim about
  the simulation.

## What implanting would mean (v2, operator's call)

A generator that consumes the three inputs and emits tier-tagged entries into
this log, honoring the citation gate. Open questions parked for that session:
whether Tier 2 entries are generated per-witness or merged; whether the
narrator sees exports incrementally or whole-run; what "may not name" is
enforced by (schema validation vs review).
