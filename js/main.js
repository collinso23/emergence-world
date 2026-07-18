// main.js — page wiring. The world model is the source of truth; controls are a
// view of world.opts (R1 drift moves them, locks freeze them). All model logic
// lives in the DOM-free modules; this file only assembles and renders.

(function () {
  'use strict';
  var EW = window.EW;

  function $(id) { return document.getElementById(id); }
  function fmt(v, d) { return Number(v).toFixed(d); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- state ---------------------------------------------------------------------
  var world, s, log, plog;
  var running = true;
  var lastFrame = 0;
  var rot = { xy: 0.12, xz: 0.42, yz: 0.08, xw: 0.5, yw: 0.22, zw: 0.08 };
  var pendingIntervention = null;
  var selectedPoint = -1;
  var selectedEventId = null;
  var lastAdjacency = null;
  var lastChangedKeys = {};
  var lastRow = null;
  var lastScreen = { screen: [], operatorScreen: null };
  var r2 = null;      // active instance when toggle on
  var r3 = null;
  var svg = $('shapeSvg');

  function rowThresholds() {
    return { minPull: +$('minPull').value, minShare: +$('minShare').value };
  }

  function operatorStart(dim) {
    var pos = EW.engine.zeros(dim), vel = EW.engine.zeros(dim);
    pos[0] = 2.0;
    vel[1] = 0.4;
    return { pos: pos, vel: vel };
  }

  function rebuild() {
    var seed = parseInt($('seed').value, 10);
    if (!isFinite(seed)) { seed = 20260718; $('seed').value = seed; }
    world = EW.world.createWorld({
      preset: $('preset').value, n: +$('n').value, dim: +$('dim').value,
      edgeRule: $('edgeRule').value, tau: +$('tau').value, k: +$('k').value,
      noise: +$('noise').value,
    }, seed);
    syncLocks();
    s = EW.engine.createState(world.opts.dim);
    var st = operatorStart(world.opts.dim);
    s.operator.pos = st.pos;
    s.operator.vel = st.vel;
    log = EW.worldlog.makeLog();
    plog = EW.particlelog.makeParticleLog();
    pendingIntervention = null;
    selectedEventId = null;
    lastAdjacency = EW.world.adjacency(world);
    tick(0, true);
  }

  function syncEngineDim() {
    var dim = Math.round(world.opts.dim);
    if (s.dim === dim) return;
    var old = s.operator;
    s = EW.engine.createState(dim);
    for (var k = 0; k < dim; k++) {
      s.operator.pos[k] = old.pos[k] || 0;
      s.operator.vel[k] = old.vel[k] || 0;
    }
  }

  function syncLocks() {
    ['preset', 'n', 'dim', 'edgeRule', 'tau', 'k', 'noise'].forEach(function (key) {
      world.locks[key] = $('lock' + key.charAt(0).toUpperCase() + key.slice(1)).checked;
    });
  }

  // ---- frame ---------------------------------------------------------------------
  function tick(dt, record) {
    syncEngineDim();
    var ctx = { adjacency: lastAdjacency, worldRules: r3 ? [r3] : [] };
    if (dt > 0) EW.world.advance(world, dt, $('simMode').value, ctx);
    var adjacency = EW.world.adjacency(world);
    var weights = r2 ? r2.weightsFor(adjacency) : null;
    EW.operator.syncWells(s, world.points, weights);
    if (dt > 0) EW.engine.step(s, dt);
    var row = EW.operator.computeRow(s, rowThresholds());
    var out = null;
    if (record) {
      out = EW.worldlog.processFrame(log, {
        time: world.simTime, opts: world.opts, mode: $('simMode').value,
        sensitivity: +$('sensitivity').value, points: world.points,
        adjacency: adjacency, operatorRow: row, operatorState: s.operator,
        intervention: pendingIntervention,
      });
      pendingIntervention = null;
      EW.particlelog.update(plog, world.simTime, row, out.events, false);
      if (out.events.length && $('pauseMajor').checked &&
          out.events.some(EW.worldlog.isMajorEvent)) {
        running = false;
      }
      lastChangedKeys = {};
      out.changedCells.forEach(function (c) {
        lastChangedKeys[c[0] + ',' + c[1]] = true;
        lastChangedKeys[c[1] + ',' + c[0]] = true;
      });
    }
    lastAdjacency = adjacency;
    lastRow = row;
    render(out ? out.stats : EW.relations.graphStats(adjacency), out);
  }

  function frame(ts) {
    if (!lastFrame) lastFrame = ts;
    var dt = Math.min(0.08, (ts - lastFrame) / 1000);
    lastFrame = ts;
    if (running) tick(dt * +$('speed').value, true);
    requestAnimationFrame(frame);
  }

  // ---- render --------------------------------------------------------------------
  function render(stats, out) {
    reflectControls();
    lastScreen = EW.render.drawScene(svg, {
      points: world.points,
      adjacency: lastAdjacency,
      labels: EW.relations.labelsFor(world.opts.preset, world.points.length),
      operatorPos: s.operator.pos,
      row: lastRow,
      selectedPoint: selectedPoint,
    }, { rot: rot, zoom: +$('zoom').value });
    EW.render.drawMatrix($('matrix'), lastAdjacency, lastChangedKeys, lastRow);
    EW.render.drawTimeline($('timeline'), log.timeline);

    var read = EW.particlelog.selfRead(lastRow);
    $('readout').innerHTML =
      metric('time', fmt(world.simTime, 1)) +
      metric('points', stats.vertices) +
      metric('edges', stats.edges) +
      metric('b0', stats.b0) +
      metric('b1', stats.b1) +
      metric('row', lastRow.edges.length) +
      metric('self-read', read.regime + ' <small>' + fmt(read.confidence, 2) + '</small>');
    $('matrixSummary').textContent =
      'V=' + stats.vertices + '(+op), E=' + stats.edges +
      ', density=' + fmt(stats.edges / Math.max(1, stats.vertices * (stats.vertices - 1) / 2), 3) +
      ', op-row=' + lastRow.edges.length +
      (lastRow.captured ? ' — captured (holding pull ' + fmt(lastRow.holdingPull, 2) + ')' : ' — free');
    renderEventLog();
    renderRunSummary();
    renderInspector();
    renderParticleLog();
  }

  function metric(label, value) {
    return '<div class="metric"><span>' + label + '</span><strong>' + value + '</strong></div>';
  }

  function reflectControls() {
    // world.opts is the truth; drift moves the controls
    $('preset').value = world.opts.preset;
    $('n').value = world.opts.n;
    $('dim').value = Math.round(world.opts.dim);
    $('edgeRule').value = world.opts.edgeRule;
    $('tau').value = world.opts.tau;
    $('k').value = world.opts.k;
    $('noise').value = world.opts.noise;
    $('nOut').textContent = String(Math.round(world.opts.n));
    $('dimOut').textContent = String(Math.round(world.opts.dim));
    $('tauOut').textContent = fmt(world.opts.tau, 2);
    $('kOut').textContent = String(Math.round(world.opts.k));
    $('noiseOut').textContent = fmt(world.opts.noise, 2);
    $('speedOut').textContent = fmt($('speed').value, 1);
    $('sensitivityOut').textContent = String($('sensitivity').value);
    $('zoomOut').textContent = fmt($('zoom').value, 1);
    $('minPullOut').textContent = fmt($('minPull').value, 2);
    $('minShareOut').textContent = fmt($('minShare').value, 2);
    $('playPause').textContent = running ? 'Pause' : 'Play';
  }

  function renderEventLog() {
    if (!log.events.length) {
      $('eventLog').innerHTML = '<p class="muted">No events yet.</p>';
      return;
    }
    var html = '<table><thead><tr><th>t</th><th>event</th><th>cause</th><th>E</th><th>b0</th><th>b1</th><th>Δ</th></tr></thead><tbody>';
    log.events.forEach(function (e) {
      html += '<tr class="event-row' + (e.id === selectedEventId ? ' active' : '') +
        '" data-eid="' + e.id + '"><td>' + fmt(e.time, 1) + '</td><td>' + esc(e.label) +
        '</td><td>' + esc(e.attribution.primary) + '</td><td>' + e.edges +
        '</td><td>' + e.b0 + '</td><td>' + e.b1 + '</td><td>' + e.changedEdges + '</td></tr>';
    });
    html += '</tbody></table>';
    $('eventLog').innerHTML = html;
    Array.prototype.forEach.call($('eventLog').querySelectorAll('[data-eid]'), function (rowEl) {
      rowEl.addEventListener('click', function () {
        selectedEventId = +rowEl.getAttribute('data-eid');
        renderEventLog();
        renderInspector();
      });
    });
  }

  function renderRunSummary() {
    var sum = EW.worldlog.summarizeRun(EW.worldlog.eventsForExport(log));
    if (!sum.totalEvents) {
      $('runSummary').innerHTML = '<p class="muted">No events recorded yet.</p>';
      return;
    }
    $('runSummary').innerHTML =
      '<div class="summary-grid">' +
      sumMetric('events', sum.totalEvents, sum.character) +
      sumMetric('max density', fmt(sum.maxDensity, 3), sum.saturationReached ? 'saturated' : 'open') +
      sumMetric('captures', sum.captures, 'escapes: ' + sum.escapes) +
      sumMetric('interventions', sum.interventions, 'god-hand') +
      sumMetric('shell events', sum.cleanShellEvents, 'clean hypercube') +
      '</div>';
  }

  function sumMetric(label, value, sub) {
    return '<div class="summary-metric"><span>' + esc(label) + '</span><strong>' +
      esc(String(value)) + '</strong><small>' + esc(sub) + '</small></div>';
  }

  function renderInspector() {
    var e = null;
    for (var i = 0; i < log.events.length; i++) {
      if (log.events[i].id === selectedEventId) { e = log.events[i]; break; }
    }
    if (!e) { $('inspector').innerHTML = '<p class="muted">Click an event row to inspect.</p>'; return; }
    var html = '<div class="inspector-head"><strong>' + esc(e.label) + '</strong><span>t=' +
      fmt(e.time, 1) + '</span></div>' +
      '<p class="muted">' + esc(e.preset) + ' / ' + esc(e.edgeRule) + ' / d' + e.dim +
      ' / tau ' + fmt(e.tau, 2) + ' / noise ' + fmt(e.noise, 2) + '</p>' +
      '<p class="muted"><strong>Registered because.</strong> ' + esc(e.reason.summary) + '</p>' +
      '<p class="muted"><strong>Attribution.</strong> ' + esc(e.attribution.primary) +
      (e.attribution.causes.length > 1 ? ' (also ' + esc(e.attribution.causes.slice(1).join(', ')) + ')' : '') + '</p>' +
      '<div class="inspector-grid">' +
      insMetric('edges', e.edges, e.edgeDelta) + insMetric('b0', e.b0, e.b0Delta) +
      insMetric('b1', e.b1, e.b1Delta) + insMetric('changed', e.changedEdges, e.changedEdges) +
      insMetric('op-row', e.operatorRow ? e.operatorRow.edges.length : 0,
        e.operatorRow ? e.operatorRow.edges.length - e.previousRowEdges : 0) +
      '</div>';
    if ($('explainEvents').checked && e.description) {
      html += '<div class="inspector-copy"><p><strong>Summary.</strong> ' + esc(e.description.summary) +
        '</p><p><strong>Mechanism.</strong> ' + esc(e.description.mechanism) +
        '</p><p><strong>Reading.</strong> ' + esc(e.description.reading) + '</p></div>';
    }
    $('inspector').innerHTML = html;
  }

  function insMetric(label, value, delta) {
    var sd = delta > 0 ? '+' + delta : String(delta);
    return '<div class="inspector-metric"><span>' + label + '</span><strong>' + value +
      '</strong><small>' + sd + '</small></div>';
  }

  function renderParticleLog() {
    if (!plog.records.length) {
      $('particleLog').innerHTML = '<p class="muted">No self-reads yet.</p>';
      return;
    }
    var recent = plog.records.slice(-10).reverse();
    var html = '<table><thead><tr><th>t</th><th>trigger</th><th>regime</th><th>conf</th><th>sees</th></tr></thead><tbody>';
    recent.forEach(function (r) {
      html += '<tr><td>' + fmt(r.time, 1) + '</td><td>' + esc(r.trigger) + '</td><td>' +
        esc(r.regime) + '</td><td>' + fmt(r.confidence, 2) + '</td><td>' +
        r.support.length + ' bodies</td></tr>';
    });
    html += '</tbody></table>';
    $('particleLog').innerHTML = html;
  }

  // ---- exports -------------------------------------------------------------------
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    $('exportStatus').textContent = 'Downloaded ' + filename;
  }
  function stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }

  // ---- wiring --------------------------------------------------------------------
  ['preset', 'n', 'dim', 'edgeRule', 'tau', 'k', 'noise'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      var structural = id === 'preset' || id === 'n' || id === 'dim';
      world.opts[id] = (id === 'preset' || id === 'edgeRule') ? $(id).value : +$(id).value;
      if (structural) {
        EW.world.resetGeometry(world);
        lastAdjacency = EW.world.adjacency(world);
      } else {
        EW.world.recomposePoints(world);
      }
      if (!running) tick(0, false);
    });
  });
  ['lockPreset', 'lockN', 'lockDim', 'lockEdgeRule', 'lockTau', 'lockK', 'lockNoise'].forEach(function (id) {
    $(id).addEventListener('input', syncLocks);
  });
  ['speed', 'sensitivity', 'zoom', 'minPull', 'minShare', 'simMode', 'pauseMajor', 'explainEvents']
    .forEach(function (id) {
      $(id).addEventListener('input', function () { if (!running) tick(0, false); });
    });

  $('toggleR2').addEventListener('input', function () {
    r2 = $('toggleR2').checked ? EW.rules.makeMassFromMatrix({ w0: s.params.defaultW }) : null;
  });
  $('toggleR3').addEventListener('input', function () {
    r3 = $('toggleR3').checked ? EW.rules.makeAlignment({}) : null;
  });

  $('playPause').addEventListener('click', function () {
    running = !running;
    reflectControls();
  });
  $('step').addEventListener('click', function () { tick(0.35 * +$('speed').value, true); });
  $('resetSeed').addEventListener('click', rebuild);
  $('clearEvents').addEventListener('click', function () {
    log.events = [];
    selectedEventId = null;
    renderEventLog(); renderRunSummary(); renderInspector();
  });
  $('downloadJsonl').addEventListener('click', function () {
    var events = EW.worldlog.eventsForExport(log);
    download('emergence-world-log-' + stamp() + '.jsonl',
      EW.worldlog.buildJsonl(events, 'event_log'), 'application/x-ndjson');
  });
  $('copyJsonl').addEventListener('click', function () {
    var text = EW.worldlog.buildJsonl(EW.worldlog.eventsForExport(log), 'event_log');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        $('exportStatus').textContent = 'Copied world-log JSONL.';
      });
    } else {
      $('exportStatus').textContent = 'Clipboard unavailable — use Download.';
    }
  });
  $('downloadParticleJsonl').addEventListener('click', function () {
    download('emergence-world-particle-log-' + stamp() + '.jsonl',
      EW.particlelog.buildJsonl(plog), 'application/x-ndjson');
  });

  EW.input.attach(svg, {
    getMode: function () { return $('dragMode').value; },
    getScreen: function () { return lastScreen.screen; },
    getOperatorScreen: function () { return lastScreen.operatorScreen; },
    rot: rot,
    setSelectedPoint: function (i) { selectedPoint = i; },
    onMovePoint: function (i, delta) {
      EW.world.movePoint(world, i, delta);
      pendingIntervention = { kind: 'move_point', index: i };   // typed on next processed frame
      if (!running) tick(0, false);                              // paused: re-render only
    },
    onFling: function (vec) {
      EW.operator.impulse(s, vec);                               // player-hand, not an intervention
      if (!running) tick(0, false);
    },
    onViewChanged: function () { if (!running) tick(0, false); },
  });

  rebuild();
  requestAnimationFrame(frame);
})();
