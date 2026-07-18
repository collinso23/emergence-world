// observe/particlelog.js — the operator's horizon-limited self-read over time.
//
// The horizon IS the row's support: the particle sees exactly what pulls it
// (row edges), nothing else. The self-read (regime + confidence) adapts
// geofield's metacognition/spectrumN: regime from the SHAPE of the pull
// distribution + capture state + kinematics; confidence = distance from the
// nearest classifier boundary (near a boundary, the label is a coin-flip —
// which is itself information).
//
// Records transitions, not ticks. Triggers:
//   regime_change        — the self-read's label changed,
//   visible_world_event  — a world event whose changed cells touch the row's
//                          support (capture/escape are always visible: they are
//                          about the row itself),
//   felt_intervention    — the god-hand displaced the operator directly.
//
// The particle-log has no category for the observer: an intervention it did not
// feel directly arrives, if at all, as an unexplained visible_world_event.

(function (EW) {
  'use strict';

  var PN = { CONC_LO: 0.33, CONC_HI: 0.66, SPEED_HI: 0.6, ORBIT_RATIO: 0.7, NEAR: 1.2 };
  var SCHEMA = 'emergence-world-particle-log/v1';

  function round4(v) { return Math.round(v * 10000) / 10000; }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  function selfRead(row) {
    var e = row.dominance.entropyNorm;
    var conc = e <= PN.CONC_LO ? 'concentrated' : (e >= PN.CONC_HI ? 'balanced' : 'mixed');
    var vTang = row.nearestDist > 1e-9 && isFinite(row.nearestDist)
      ? row.angularMomentum / row.nearestDist : 0;
    var tangRatio = row.speed > 1e-9 ? vTang / row.speed : 0;
    var orbiting = row.captured && row.nearestDist < PN.NEAR && tangRatio > PN.ORBIT_RATIO;

    var regime;
    if (!row.captured) {
      regime = row.speed >= PN.SPEED_HI ? 'cruising' : 'adrift';
    } else if (conc === 'concentrated') {
      regime = orbiting ? 'orbiting' : (row.speed >= PN.SPEED_HI ? 'plunging' : 'held');
    } else if (conc === 'balanced') {
      regime = 'contested';
    } else {
      regime = 'mixed-pull';
    }

    // confidence: min normalized distance from any boundary the label depends on
    var dConc = Math.min(Math.abs(e - PN.CONC_LO), Math.abs(e - PN.CONC_HI));
    var dSpeed = Math.abs(row.speed - PN.SPEED_HI);
    var dOrbit = row.captured ? Math.abs(tangRatio - PN.ORBIT_RATIO) : 1;
    var confidence = clamp01(Math.min(dConc, dSpeed, dOrbit) * 3);

    return {
      regime: regime,
      confidence: confidence,
      entropyNorm: e,
      effectiveN: row.dominance.effectiveWells,
      captured: row.captured,
      orbiting: orbiting,
      tangRatio: tangRatio,
    };
  }

  function makeParticleLog(cap) {
    return { cap: cap || 120, records: [], prevRegime: null, nextId: 1 };
  }

  function touchesSupport(event, support) {
    if (event.label === 'capture' || event.label === 'escape') return true;
    var cells = event.changedCells || [];
    for (var c = 0; c < cells.length; c++) {
      if (support.indexOf(cells[c][0]) >= 0 || support.indexOf(cells[c][1]) >= 0) return true;
    }
    return false;
  }

  // One frame. Returns the record written, or null (most frames: null).
  function update(plog, t, row, worldEvents, interventionFelt) {
    var read = selfRead(row);
    var trigger = null;
    if (read.regime !== plog.prevRegime) {
      trigger = 'regime_change';
    } else if (interventionFelt) {
      trigger = 'felt_intervention';
    } else if (worldEvents && worldEvents.length) {
      for (var i = 0; i < worldEvents.length; i++) {
        if (touchesSupport(worldEvents[i], row.edges)) { trigger = 'visible_world_event'; break; }
      }
    }
    plog.prevRegime = read.regime;
    if (!trigger) return null;

    var record = {
      id: plog.nextId++,
      type: 'self_read',
      time: round4(t),
      trigger: trigger,
      regime: read.regime,
      confidence: round4(read.confidence),
      entropyNorm: round4(read.entropyNorm),
      effectiveN: round4(read.effectiveN),
      support: row.edges.slice(),        // the horizon: what pulls me, by index
      captured: row.captured,
      speed: round4(row.speed),
      nearestBody: row.nearestBody,
      nearestDist: round4(row.nearestDist),
    };
    plog.records.push(record);
    if (plog.records.length > plog.cap) plog.records.shift();
    return record;
  }

  function buildJsonl(plog) {
    var meta = {
      type: 'metadata',
      schema: SCHEMA,
      schema_ref: 'docs/particle-log-schema.md',
      generated_by: 'emergence-world',
      generated_at: new Date().toISOString(),
      record_count: plog.records.length,
      horizon_note: 'support = the row\'s edges; the particle sees exactly what pulls it.',
    };
    var lines = [JSON.stringify(meta)];
    plog.records.forEach(function (r) { lines.push(JSON.stringify(r)); });
    return lines.join('\n') + '\n';
  }

  EW.particlelog = {
    SCHEMA: SCHEMA,
    PN: PN,
    selfRead: selfRead,
    makeParticleLog: makeParticleLog,
    update: update,
    buildJsonl: buildJsonl,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
