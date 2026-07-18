// observe/worldlog.js — the honest global record. DOM-free port of the Matrix
// Emergence Simulator's event layer (detectors, attribution, reason, run summary,
// JSONL export), extended for emergence-world:
//
//   - operator-row detectors: `capture` / `escape` (row-edge transitions),
//   - the `observer intervention` cause — typed at the record layer whenever a
//     god-hand mutation happened in the detected frame; in-world views never see
//     this label (docs/witness-derivation.md),
//   - `changedCells` on every event — the flipped relation pairs, which is the
//     evidence witnesses are allowed to see,
//   - snapshot numbers rounded to 4 decimals (data-lean; enough to redraw).
//
// The log tracks its own previous frame; callers feed processFrame() one frame
// at a time. All streams record transitions, not ticks.

(function (EW) {
  'use strict';

  var SCHEMA = 'emergence-world-log/v1';
  var SCHEMA_REF = 'docs/event-schema.md';
  var BASE_SCHEMA = 'matrix-emergence-event-log/v1';

  function round4(v) { return Math.round(v * 10000) / 10000; }
  function roundVec(v) { return v.map(round4); }
  function roundPoints(pts) { return pts.map(roundVec); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function possibleEdges(n) { return n * (n - 1) / 2; }

  function makeLog(cap) {
    return {
      cap: cap || 60,
      events: [],
      timeline: [],
      nextId: 1,
      prevAdjacency: null,
      prevStats: null,
      prevOptions: null,
      prevShell: null,
      prevRow: null,
      prevDensity: null,
    };
  }

  function cloneMatrix(a) { return a.map(function (r) { return r.slice(); }); }

  function changedCellPairs(prev, next) {
    var out = [];
    if (!prev || prev.length !== next.length) return out;
    for (var i = 0; i < next.length; i++) {
      for (var j = i + 1; j < next.length; j++) {
        if (prev[i][j] !== next[i][j]) out.push([i, j]);
      }
    }
    return out;
  }

  function hypercubeShell(opts, nPoints) {
    var full = Math.pow(2, opts.dim);
    if (opts.preset !== 'hypercube' || opts.edgeRule !== 'threshold' ||
        nPoints !== full || opts.noise > 0.001) {
      return null;
    }
    var shell = 0;
    for (var h = 1; h <= opts.dim; h++) {
      if (opts.tau + 0.000001 >= 2 * Math.sqrt(h)) shell = h;
    }
    return shell;
  }

  // ---- attribution ---------------------------------------------------------------

  function attributionForEvent(event) {
    var prev = event.previousOptions;
    var causes = [];
    function add(c) { if (causes.indexOf(c) < 0) causes.push(c); }
    if (event.intervention) add('observer intervention');
    if (event.label === 'near_complete' || event.label === 'complete_collapse') add('saturation');
    if (prev) {
      if (prev.preset !== event.preset || +prev.n !== +event.controls.requestedN ||
          +prev.dim !== +event.dim) add('preset/dimension/count reset');
      if (prev.edgeRule !== event.edgeRule) add('edge-rule change');
      if (+prev.k !== +event.k) add('k change');
      if (Math.abs(+prev.tau - +event.tau) > 0.000001) add('tau drift');
      if (Math.abs(+prev.noise - +event.noise) > 0.000001) add('noise drift');
      if (event.changedEdges > 0) add('point motion');
    }
    if (!causes.length) add('unknown/mixed');
    var priority = ['observer intervention', 'saturation', 'preset/dimension/count reset',
      'edge-rule change', 'k change', 'tau drift', 'noise drift', 'point motion',
      'unknown/mixed'];
    var primary = causes[0];
    for (var i = 0; i < priority.length; i++) {
      if (causes.indexOf(priority[i]) >= 0) { primary = priority[i]; break; }
    }
    return {
      primary: primary,
      causes: causes,
      confidence: causes[0] === 'unknown/mixed' ? 'unknown'
        : (causes.length > 1 ? 'mixed' : 'single'),
    };
  }

  // ---- reason --------------------------------------------------------------------

  function reasonValue(v) {
    if (v === null || v === undefined || !isFinite(+v)) return null;
    return Math.round(+v * 1000000) / 1000000;
  }
  function signed(v) {
    var r = reasonValue(v);
    if (r === null) return 'n/a';
    return r > 0 ? '+' + r : String(r);
  }
  function makeReason(event, summary, trigger, threshold, previousValue, currentValue, delta) {
    return {
      summary: summary,
      trigger: trigger,
      threshold: reasonValue(threshold),
      previousValue: reasonValue(previousValue),
      currentValue: reasonValue(currentValue),
      delta: reasonValue(delta),
      major: isMajorEvent(event),
    };
  }

  function reasonForEvent(event) {
    var prev = event.previous || {};
    var s = event.sensitivity;
    switch (event.label) {
      case 'edge_jump':
        return makeReason(event, 'Edge count changed by ' + signed(event.edgeDelta) +
          ', crossing sensitivity ' + s + '.', 'abs(edgeDelta) >= sensitivity',
          s, prev.edges, event.edges, event.edgeDelta);
      case 'matrix_shock':
        return makeReason(event, 'Changed edges reached ' + event.changedEdges +
          ', crossing sensitivity ' + s + '.', 'changedEdges >= sensitivity',
          s, null, event.changedEdges, event.changedEdges);
      case 'component_merge':
        return makeReason(event, 'Component count changed by ' + signed(event.b0Delta) +
          ', crossing sensitivity ' + s + '.', 'abs(b0Delta) >= sensitivity and b0 decreased',
          s, prev.b0, event.b0, event.b0Delta);
      case 'fragmentation':
        return makeReason(event, 'Component count changed by ' + signed(event.b0Delta) +
          ', crossing sensitivity ' + s + '.', 'abs(b0Delta) >= sensitivity and b0 increased',
          s, prev.b0, event.b0, event.b0Delta);
      case 'cycle_birth':
        return makeReason(event, 'Graph cycle rank changed by ' + signed(event.b1Delta) +
          ', crossing sensitivity ' + s + '.', 'abs(b1Delta) >= sensitivity and b1 increased',
          s, prev.b1, event.b1, event.b1Delta);
      case 'cycle_loss':
        return makeReason(event, 'Graph cycle rank changed by ' + signed(event.b1Delta) +
          ', crossing sensitivity ' + s + '.', 'abs(b1Delta) >= sensitivity and b1 decreased',
          s, prev.b1, event.b1, event.b1Delta);
      case 'empty_field':
        return makeReason(event, 'Edge count dropped from ' + prev.edges + ' to 0.',
          'edges reached zero after prior edges existed', 0, prev.edges, event.edges,
          event.edgeDelta);
      case 'near_complete':
        return makeReason(event, 'Density crossed near-complete threshold 0.92.',
          'density crossed 0.92', 0.92, prev.density, event.density,
          prev.density != null ? event.density - prev.density : null);
      case 'complete_collapse':
        return makeReason(event, 'Density reached complete saturation.',
          'density reached 1.0', 1, prev.density, event.density,
          prev.density != null ? event.density - prev.density : null);
      case 'capture':
        return makeReason(event, 'The operator row acquired ' + event.operatorRow.edges.length +
          ' edge(s); the operator is held by ' + event.heldComponents.length + ' component(s).',
          'row edges went from zero to nonzero', null,
          0, event.operatorRow.edges.length, event.operatorRow.edges.length);
      case 'escape':
        return makeReason(event, 'The operator row emptied; no body passes both row thresholds.',
          'row edges went from nonzero to zero', null,
          event.previousRowEdges, 0, -event.previousRowEdges);
      default:
        if (event.label.indexOf('hypercube_shell_') === 0) {
          return makeReason(event, 'Hypercube shell changed from ' + event.previousShell +
            ' to ' + event.shell + ' at distance ' + reasonValue(event.shellDistance) + '.',
            'hypercube shell changed', event.shellDistance, event.previousShell, event.shell,
            event.shell !== null && event.previousShell !== null
              ? event.shell - event.previousShell : null);
        }
        if (event.label === 'antipode_cross') {
          return makeReason(event, 'Hypercube reached the antipode-cross shell ' +
            event.shell + '.', 'shell reached dim - 1', event.shellDistance,
            event.previousShell, event.shell, null);
        }
        return makeReason(event, 'Event matched detector rule ' + event.label + '.',
          event.label, null, null, null, null);
    }
  }

  function isMajorEvent(event) {
    return event.label === 'edge_jump' || event.label === 'matrix_shock' ||
      event.label === 'near_complete' || event.label === 'complete_collapse' ||
      event.label === 'antipode_cross' || event.label === 'capture' ||
      event.label === 'escape' || event.label.indexOf('hypercube_shell_') === 0;
  }

  // ---- description (Summary / Mechanism / Reading — inspector copy) --------------

  function describeEvent(event) {
    var d = { summary: 'A relation-phase event was detected.',
      mechanism: 'The detector compared this frame to the previous frame.',
      reading: 'Use the deltas to judge local incident vs phase change.' };
    var byLabel = {
      edge_jump: ['Many edges changed at once.',
        'The absolute edge-count delta crossed the sensitivity threshold.',
        'Often a threshold boundary, rule change, or structural reset.'],
      matrix_shock: ['The adjacency matrix changed sharply.',
        'Changed edge cells exceeded the sensitivity threshold.',
        'The relation field rewrote faster than normal drift.'],
      component_merge: ['Previously separate components became connected.',
        'b0 decreased from the prior frame.',
        'Local relations joined formerly separate regions.'],
      fragmentation: ['A connected region split apart.',
        'b0 increased from the prior frame.',
        'Relations were removed or reorganized enough to separate components.'],
      cycle_birth: ['New graph cycles appeared.', 'b1 increased from the prior frame.',
        'Alternate paths appeared; graph-cycle birth, not persistent topology.'],
      cycle_loss: ['Graph cycles disappeared.', 'b1 decreased from the prior frame.',
        'The graph lost alternate paths.'],
      empty_field: ['The relation field became empty.',
        'Edge count reached zero after previously having edges.',
        'No pairwise relations survive under the current rule.'],
      near_complete: ['The graph is close to saturation.',
        'Density crossed 0.92 without becoming complete.',
        'Local distinction is being erased; some exclusions remain.'],
      complete_collapse: ['Complete relation saturation.',
        'Every off-diagonal pair is connected.',
        'All local distinction has collapsed into all-to-all relation.'],
      capture: ['The operator was captured.',
        'The operator\'s row acquired its first edge(s): some body\'s pull is now both strong and dominant.',
        'The operator is inside the gravity matrix; escape now costs the held component\'s summed pull.'],
      escape: ['The operator escaped.',
        'The operator\'s row emptied: no body passes both row thresholds.',
        'The operator is free of the gravity matrix; only ambient structure remains.'],
      antipode_cross: ['The antipode-cross stage appeared.',
        'The hypercube reached the penultimate shell.',
        'Nearly saturated; polarity remains visible as the anti-diagonal.'],
    };
    var t = byLabel[event.label];
    if (event.label.indexOf('hypercube_shell_') === 0) {
      t = ['Tau crossed a hypercube Hamming-distance shell.',
        'Shell ' + event.shell + ' appears when distance = 2 * sqrt(' + event.shell + ').',
        'A discrete phase boundary: many equal-distance relations activate together.'];
    }
    if (t) { d.summary = t[0]; d.mechanism = t[1]; d.reading = t[2]; }
    if (event.edgeRule === 'knn') d.reading += ' In k-nearest mode, relation changes are attention/salience churn.';
    else if (event.edgeRule === 'fixed') d.reading += ' In fixed incidence, relation changes usually mean structure changed.';
    else if (event.edgeRule === 'complete') d.reading += ' In complete mode, silence usually means saturation, not stability.';
    return d;
  }

  // ---- event record ---------------------------------------------------------------

  function controlsSnapshot(frame, stats) {
    return {
      preset: frame.opts.preset,
      requestedN: frame.opts.n,
      actualN: stats.vertices,
      dim: frame.opts.dim,
      edgeRule: frame.opts.edgeRule,
      tau: round4(frame.opts.tau),
      k: frame.opts.k,
      noise: round4(frame.opts.noise),
      mode: frame.mode,
      sensitivity: frame.sensitivity,
    };
  }

  function eventRecord(log, label, frame, stats, changedCells, meta) {
    meta = meta || {};
    var prev = log.prevStats;
    var maxEdges = possibleEdges(stats.vertices);
    var density = maxEdges ? stats.edges / maxEdges : 0;
    var row = frame.operatorRow;
    var comps = EW.relations.components(frame.adjacency);
    var event = {
      id: log.nextId++,
      type: 'event',
      time: round4(frame.time),
      label: label,
      event: label,
      preset: frame.opts.preset,
      n: stats.vertices,
      dim: frame.opts.dim,
      mode: frame.mode,
      edgeRule: frame.opts.edgeRule,
      tau: round4(frame.opts.tau),
      k: frame.opts.k,
      noise: round4(frame.opts.noise),
      sensitivity: frame.sensitivity,
      edges: stats.edges,
      possibleEdges: maxEdges,
      b0: stats.b0,
      b1: stats.b1,
      density: round4(density),
      changedEdges: changedCells.length,
      changedCells: changedCells,
      previous: prev ? {
        edges: prev.edges, b0: prev.b0, b1: prev.b1, density: log.prevDensity,
      } : null,
      edgeDelta: prev ? stats.edges - prev.edges : 0,
      b0Delta: prev ? stats.b0 - prev.b0 : 0,
      b1Delta: prev ? stats.b1 - prev.b1 : 0,
      controls: controlsSnapshot(frame, stats),
      previousOptions: log.prevOptions,
      previousShell: meta.previousShell === undefined ? null : meta.previousShell,
      shell: meta.shell === undefined ? null : meta.shell,
      shellDistance: meta.shellDistance === undefined ? null : meta.shellDistance,
      previousRowEdges: log.prevRow ? log.prevRow.edges.length : 0,
      operatorRow: row ? {
        edges: row.edges.slice(),
        shares: row.shares.map(round4),
        captured: row.captured,
        holdingPull: round4(row.holdingPull),
        effectiveN: round4(row.dominance.effectiveWells),
        entropyNorm: round4(row.dominance.entropyNorm),
      } : null,
      heldComponents: row ? EW.operator.heldComponents(row, comps) : [],
      intervention: frame.intervention || null,
      snapshot: {
        points: roundPoints(frame.points),
        activeEdges: EW.relations.edgesFromAdjacency(frame.adjacency),
        operator: frame.operatorState ? {
          pos: roundVec(frame.operatorState.pos),
          vel: roundVec(frame.operatorState.vel),
        } : null,
      },
    };
    event.attribution = attributionForEvent(event);
    event.reason = reasonForEvent(event);
    event.description = describeEvent(event);
    return event;
  }

  // ---- detection ------------------------------------------------------------------

  // frame: { time, opts, mode, sensitivity, points, adjacency, operatorRow,
  //          operatorState, intervention }
  // Returns { events, stats, changedCells }. Mutates log (events, timeline, prev*).
  function processFrame(log, frame) {
    var stats = EW.relations.graphStats(frame.adjacency);
    var changedCells = changedCellPairs(log.prevAdjacency, frame.adjacency);
    var maxEdges = possibleEdges(stats.vertices);
    var density = maxEdges ? stats.edges / maxEdges : 0;
    var s = frame.sensitivity;
    var prev = log.prevStats;
    var prevDensity = log.prevDensity;
    var found = [];

    if (prev) {
      var edgeDiff = stats.edges - prev.edges;
      var b0Diff = stats.b0 - prev.b0;
      var b1Diff = stats.b1 - prev.b1;
      if (Math.abs(edgeDiff) >= s) found.push({ label: 'edge_jump' });
      if (changedCells.length >= s) found.push({ label: 'matrix_shock' });
      if (b0Diff <= -s) found.push({ label: 'component_merge' });
      if (b0Diff >= s) found.push({ label: 'fragmentation' });
      if (b1Diff >= s) found.push({ label: 'cycle_birth' });
      if (b1Diff <= -s) found.push({ label: 'cycle_loss' });
      if (stats.edges === 0 && prev.edges !== 0) found.push({ label: 'empty_field' });
      if (density >= 0.92 && prevDensity < 0.92 && density < 1) found.push({ label: 'near_complete' });
      if (density === 1 && prevDensity < 1) found.push({ label: 'complete_collapse' });
    }

    var shell = hypercubeShell(frame.opts, frame.points.length);
    if (shell !== null && log.prevShell !== null && shell !== log.prevShell) {
      found.push({ label: 'hypercube_shell_' + shell, shell: shell,
        previousShell: log.prevShell, shellDistance: 2 * Math.sqrt(shell) });
      if (shell === frame.opts.dim - 1) {
        found.push({ label: 'antipode_cross', shell: shell,
          previousShell: log.prevShell, shellDistance: 2 * Math.sqrt(shell) });
      }
    }

    // operator-row transitions (sensitivity-independent; always major)
    var row = frame.operatorRow;
    if (row && log.prevRow) {
      if (row.captured && !log.prevRow.captured) found.push({ label: 'capture' });
      if (!row.captured && log.prevRow.captured) found.push({ label: 'escape' });
    }

    var events = found.map(function (item) {
      return eventRecord(log, item.label, frame, stats, changedCells, item);
    });

    // push, cap, timeline
    if (events.length) log.events = events.concat(log.events).slice(0, log.cap);
    var intensity = clamp((changedCells.length / Math.max(1, s)) + events.length * 0.25, 0, 1);
    log.timeline.push(intensity);
    if (log.timeline.length > 100) log.timeline.shift();

    // previous-frame tracking
    log.prevAdjacency = cloneMatrix(frame.adjacency);
    log.prevStats = stats;
    log.prevDensity = density;
    log.prevShell = shell;
    log.prevRow = row ? { captured: row.captured, edges: row.edges.slice() } : null;
    log.prevOptions = {
      preset: frame.opts.preset, n: frame.opts.n, dim: frame.opts.dim,
      edgeRule: frame.opts.edgeRule, tau: frame.opts.tau, k: frame.opts.k,
      noise: frame.opts.noise,
    };

    return { events: events, stats: stats, changedCells: changedCells };
  }

  // ---- run summary + export -------------------------------------------------------

  function summarizeRun(events) {
    var counts = {};
    var summary = {
      totalEvents: events.length, counts: counts, maxDensity: 0, maxChangedEdges: 0,
      maxB0: 0, maxB1: 0, saturationReached: false, cleanShellEvents: 0,
      captures: 0, escapes: 0, interventions: 0, character: 'quiet',
    };
    events.forEach(function (e) {
      counts[e.label] = (counts[e.label] || 0) + 1;
      summary.maxDensity = Math.max(summary.maxDensity, e.density || 0);
      summary.maxChangedEdges = Math.max(summary.maxChangedEdges, e.changedEdges || 0);
      summary.maxB0 = Math.max(summary.maxB0, e.b0 || 0);
      summary.maxB1 = Math.max(summary.maxB1, e.b1 || 0);
      if (e.label === 'complete_collapse' || e.density === 1) summary.saturationReached = true;
      if (e.label.indexOf('hypercube_shell_') === 0) summary.cleanShellEvents++;
      if (e.label === 'capture') summary.captures++;
      if (e.label === 'escape') summary.escapes++;
      if (e.intervention) summary.interventions++;
    });
    var phaseJumps = (counts.edge_jump || 0) + (counts.matrix_shock || 0);
    var cycleChurn = (counts.cycle_birth || 0) + (counts.cycle_loss || 0);
    if (!events.length) summary.character = 'quiet';
    else if (summary.saturationReached) summary.character = 'saturation reached';
    else if (summary.cleanShellEvents >= 2) summary.character = 'clean shell sequence';
    else if (phaseJumps >= Math.max(2, events.length / 3)) summary.character = 'eventful phase jumps';
    else if (cycleChurn >= Math.max(2, events.length / 3)) summary.character = 'relation churn';
    else summary.character = 'local incidents';
    return summary;
  }

  function exportMetadata(events, scope) {
    return {
      type: 'metadata',
      schema: SCHEMA,
      schema_ref: SCHEMA_REF,
      base_schema: BASE_SCHEMA,
      generated_by: 'emergence-world',
      generated_at: new Date().toISOString(),
      export_scope: scope,
      record_order: 'chronological',
      event_count: events.length,
      run_summary: summarizeRun(events),
      b1_caveat: 'b1 is graph cycle rank, not persistent homology H1.',
      view_caveat: 'The observer-intervention cause exists only at this record layer; in-world witness views are derived with it masked (docs/witness-derivation.md).',
    };
  }

  function buildJsonl(events, scope) {
    var lines = [JSON.stringify(exportMetadata(events, scope))];
    events.forEach(function (e) { lines.push(JSON.stringify(e)); });
    return lines.join('\n') + '\n';
  }

  // chronological order for export (log stores newest-first)
  function eventsForExport(log) { return log.events.slice().reverse(); }

  EW.worldlog = {
    SCHEMA: SCHEMA,
    makeLog: makeLog,
    processFrame: processFrame,
    hypercubeShell: hypercubeShell,
    attributionForEvent: attributionForEvent,
    isMajorEvent: isMajorEvent,
    summarizeRun: summarizeRun,
    buildJsonl: buildJsonl,
    eventsForExport: eventsForExport,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
