# Witness derivation — component witnesses as query-time views

Witnesses are **not a runtime system**. Nothing about them runs in the
simulation loop, and nothing about them is stored. They are a derivation over
world-log exports, implemented by `tools/witness_reader.js`:

```bash
node tools/witness_reader.js <export.jsonl> [--json]
```

## Derivation rules

1. **Witness identity.** A witness is a connected component at event time.
   Membership is recomputed from the event snapshot's `activeEdges` — which is
   why the snapshot exists. Components of size 1 keep no records.
2. **Visibility.** A witness sees an event iff the event's `changedCells`
   touch at least one member. Everything else — including every event about
   the operator's row (capture/escape) — is beyond its horizon.
3. **Label mask.** A witness never sees the global detector label. Its view
   record carries `relation_shift` plus its local changed cells: it knows its
   own relations changed, not what the change "was" globally.
4. **Evidence mask for attribution.** The witness attribution runs on visible
   evidence only:
   - member coordinates moved since the witness's previous sighting →
     `point motion`;
   - otherwise → `unknown/mixed`.
   Control-change history (`previousOptions`) is invisible, so `tau drift`,
   `k change`, `edge-rule change` etc. can never be concluded from inside.
   The `observer intervention` cause is **masked by construction** — the
   who-slot is unfillable from inside. Factions fill it anyway; that filling
   is authored interpretation (see README fencing table), not output.

## Known limitations (v1, recorded honestly)

- Witness identity across events is by member-set at each event; components
  that merge/split are not tracked as continuants. Identity-over-time is a
  real problem and v1 does not pretend to solve it.
- "Previous sighting" comparison uses the immediately previous exported
  event's snapshot and requires an unchanged index space (same n); across
  structural resets the witness answers `unknown/mixed`.
- There is no information propagation delay: visibility is horizon-limited
  but instantaneous. Disagreement between witnesses is therefore about
  *what* was visible, not *when* it arrived.

## Why the record layer stays honest

Hiding happens here, at the view layer — never in the world-log. If the
record itself were masked (narrated-as-physics), the system could no longer
distinguish miracle from mechanics, and nothing downstream could be gated
against truth. The divergence between world attribution and witness
attributions is deterministically derivable, reproducible from any export,
and is the testable-column content this design exists to produce.
