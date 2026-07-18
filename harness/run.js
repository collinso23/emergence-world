// harness/run.js — headless, deterministic test + golden harness (node, no browser).
// Pattern inherited from geofield/harness/run.js: modules attach to global.EW and
// are exercised through the real engine/world step; the golden test self-records
// a baseline on first run, then regresses against it — pinning that the base sim
// stays byte-identical as toggles (R2/R3) are added OFF.
//
//   node harness/run.js        → run all tests, print PASS/FAIL, exit non-zero on fail

'use strict';
var fs = require('fs');
var path = require('path');

require('../js/engine.js');
require('../js/relations.js');
require('../js/world.js');
require('../js/operator.js');
require('../js/observe/worldlog.js');
require('../js/observe/particlelog.js');
require('../js/rules/mass-from-matrix.js');
require('../js/rules/alignment.js');
var witness = require('../tools/witness_reader.js');
var EW = global.EW;

var DT = 1 / 60;
var pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  — ' + detail : '')); }
}
function approx(a, b, tol) { return Math.abs(a - b) <= tol; }
function round6(v) { return +v.toFixed(6); }

// =========================================================================================
console.log('\n[P1] relations: known-graph stats');
(function () {
  var pts = EW.relations.generatePoints({ preset: 'polygon', n: 6, dim: 2 });
  var a = EW.relations.adjacencyFor({ edgeRule: 'fixed', preset: 'polygon' }, pts);
  var s = EW.relations.graphStats(a);
  ok('hexagon: E=6 b0=1 b1=1', s.edges === 6 && s.b0 === 1 && s.b1 === 1,
    JSON.stringify(s));
  var simp = EW.relations.generatePoints({ preset: 'simplex', n: 5, dim: 5 });
  var sa = EW.relations.adjacencyFor({ edgeRule: 'fixed', preset: 'simplex' }, simp);
  var ss = EW.relations.graphStats(sa);
  ok('5-simplex fixed: complete K5', ss.edges === 10 && ss.b0 === 1, JSON.stringify(ss));
})();

// =========================================================================================
console.log('\n[P1] hypercube-shell oracle: Q5 edges appear at exactly 2*sqrt(h)');
(function () {
  // pairs of Q5 at Hamming distance d: 16*C(5,d) → cumulative 80,240,400,480,496
  var cum = [80, 240, 400, 480, 496];
  var pts = EW.relations.generatePoints({ preset: 'hypercube', n: 32, dim: 5 });
  var allPass = true, detail = '';
  for (var h = 1; h <= 5; h++) {
    var above = EW.relations.graphStats(EW.relations.adjacencyFor(
      { edgeRule: 'threshold', tau: 2 * Math.sqrt(h) + 0.01 }, pts)).edges;
    var below = EW.relations.graphStats(EW.relations.adjacencyFor(
      { edgeRule: 'threshold', tau: 2 * Math.sqrt(h) - 0.01 }, pts)).edges;
    var wantAbove = cum[h - 1];
    var wantBelow = h === 1 ? 0 : cum[h - 2];
    if (above !== wantAbove || below !== wantBelow) {
      allPass = false;
      detail += 'h=' + h + ' got ' + below + '/' + above + ' want ' + wantBelow + '/' + wantAbove + '; ';
    }
  }
  ok('shell edge counts exact at every 2*sqrt(h)', allPass, detail);
})();

// =========================================================================================
console.log('\n[P1] world: seeded drift is deterministic');
(function () {
  function run() {
    var w = EW.world.createWorld({ preset: 'random', n: 10, dim: 3, edgeRule: 'threshold', tau: 1.2 }, 42);
    for (var i = 0; i < 200; i++) EW.world.advance(w, DT, 'mixed');
    return JSON.stringify({ p: w.points.map(function (p) { return p.map(round6); }), o: w.opts });
  }
  ok('two runs identical', run() === run());
})();

// =========================================================================================
console.log('\n[P1] engine: nD orbit is stable (semi-implicit Euler, no damping)');
(function () {
  var s = EW.engine.createState(2);
  s.params.damping = 1;
  s.wells.push({ pos: [0, 0], w: 0.6 });
  s.operator.pos = [1, 0];
  var F = 0.6 / (1 + s.params.softening);
  s.operator.vel = [0, Math.sqrt(F * 1)];          // circular speed at r=1
  var minR = Infinity, maxR = 0;
  for (var i = 0; i < 600; i++) {
    EW.engine.step(s, DT);
    var r = Math.hypot(s.operator.pos[0], s.operator.pos[1]);
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  ok('radius stays in [0.8, 1.2]', minR > 0.8 && maxR < 1.2,
    'minR=' + minR.toFixed(3) + ' maxR=' + maxR.toFixed(3));
})();

// =========================================================================================
console.log('\n[P2] dominance (geofield metrics port): known configs');
(function () {
  var s1 = EW.engine.createState(2);
  s1.wells = [{ pos: [1, 0], w: 9 }, { pos: [-1, 0], w: 0.05 }];
  var m1 = EW.operator.concentration(EW.operator.pullMagnitudes(s1, [0, 0]));
  ok('1 dominant: effectiveWells≈1', approx(m1.effectiveWells, 1, 0.3), 'got ' + m1.effectiveWells.toFixed(3));
  ok('1 dominant: entropyNorm<0.2', m1.entropyNorm < 0.2, 'got ' + m1.entropyNorm.toFixed(3));

  var s2 = EW.engine.createState(2);
  s2.wells = [{ pos: [1, 0], w: 0.6 }, { pos: [-1, 0], w: 0.6 },
              { pos: [0, 1], w: 0.6 }, { pos: [0, -1], w: 0.6 }];
  var m2 = EW.operator.concentration(EW.operator.pullMagnitudes(s2, [0, 0]));
  ok('4 equal: effectiveWells≈4', approx(m2.effectiveWells, 4, 0.1), 'got ' + m2.effectiveWells.toFixed(3));
  ok('4 equal: entropyNorm≈1', m2.entropyNorm > 0.98, 'got ' + m2.entropyNorm.toFixed(3));
})();

// =========================================================================================
console.log('\n[P2/P4] capture → escape: staged flyby with impulse, particle-log leanness');
(function () {
  var bodies = [[1.0, 0], [1.35, 0.22], [1.1, -0.28]];
  var opts = { preset: 'random', n: 3, dim: 2, edgeRule: 'threshold', tau: 0.6, k: 2, noise: 0 };
  var adjacency = EW.relations.adjacencyFor(opts, bodies);
  var s = EW.engine.createState(2);
  s.params.damping = 1;
  s.operator.pos = [-2.0, 0];
  s.operator.vel = [0.85, 0];
  var log = EW.worldlog.makeLog();
  var plog = EW.particlelog.makeParticleLog();
  var captureAt = -1, escapeAt = -1, impulsed = false;
  for (var i = 0; i < 600; i++) {
    EW.operator.syncWells(s, bodies);
    EW.engine.step(s, DT);
    var row = EW.operator.computeRow(s);
    var out = EW.worldlog.processFrame(log, {
      time: i * DT, opts: opts, mode: 'manual', sensitivity: 999,
      points: bodies, adjacency: adjacency, operatorRow: row, operatorState: s.operator,
    });
    EW.particlelog.update(plog, i * DT, row, out.events, false);
    out.events.forEach(function (e) {
      if (e.label === 'capture' && captureAt < 0) captureAt = i;
      if (e.label === 'escape' && escapeAt < 0) escapeAt = i;
    });
    if (captureAt >= 0 && !impulsed && i > captureAt + 20) {
      EW.operator.impulse(s, [6, 6]);              // player-hand escape burn
      impulsed = true;
    }
  }
  ok('capture event fired', captureAt >= 0, 'never captured');
  ok('escape event fired after impulse', escapeAt > captureAt, 'captureAt=' + captureAt + ' escapeAt=' + escapeAt);
  var capEv = EW.worldlog.eventsForExport(log).filter(function (e) { return e.label === 'capture'; })[0];
  ok('capture is major + holds a component', capEv && capEv.reason.major && capEv.heldComponents.length >= 1,
    capEv ? JSON.stringify(capEv.heldComponents) : 'no event');
  ok('particle-log records transitions not ticks', plog.records.length > 0 && plog.records.length < 60,
    'records=' + plog.records.length + ' frames=600');
  var regimes = plog.records.map(function (r) { return r.regime; });
  ok('self-read saw capture (some captured regime)', plog.records.some(function (r) { return r.captured; }),
    regimes.join(','));
})();

// =========================================================================================
console.log('\n[P3] observer intervention: typed at the record layer');
var interventionExportText = null;
(function () {
  var w = EW.world.createWorld({ preset: 'polygon', n: 6, dim: 2, edgeRule: 'threshold', tau: 1.05 }, 7);
  var s = EW.engine.createState(2);
  s.operator.pos = [0, 0];                          // center: row = all 6 bodies
  var log = EW.worldlog.makeLog();
  var plog = EW.particlelog.makeParticleLog();

  function frame(intervention) {
    EW.operator.syncWells(s, w.points);
    EW.engine.step(s, DT);
    var row = EW.operator.computeRow(s);
    var adjacency = EW.world.adjacency(w);
    var out = EW.worldlog.processFrame(log, {
      time: w.simTime, opts: w.opts, mode: 'manual', sensitivity: 2,
      points: w.points, adjacency: adjacency, operatorRow: row, operatorState: s.operator,
      intervention: intervention || null,
    });
    EW.particlelog.update(plog, w.simTime, row, out.events, false);
    w.simTime += DT;
    return out;
  }

  frame(null);                                      // baseline
  frame(null);
  EW.world.movePoint(w, 0, [2.5, 2.5]);             // god-hand while "paused"
  var out = frame({ kind: 'move_point', index: 0 });
  ok('events fired on the intervention frame', out.events.length > 0, 'no events');
  var primaries = out.events.map(function (e) { return e.attribution.primary; });
  ok('primary cause = observer intervention', primaries.length > 0 && primaries.every(function (p) {
    return p === 'observer intervention';
  }), primaries.join(','));
  ok('particle-log saw it only as a visible world event', plog.records.some(function (r) {
    return r.trigger === 'visible_world_event' || r.trigger === 'regime_change';
  }) && !JSON.stringify(plog.records).match(/intervention/), 'particle stream leaked the intervention type');

  interventionExportText = EW.worldlog.buildJsonl(EW.worldlog.eventsForExport(log), 'event_log');
})();

// =========================================================================================
console.log('\n[P3] preserving vs rewriting: shell events under tau sweep, silence under rigid view');
(function () {
  var opts = { preset: 'hypercube', n: 32, dim: 5, edgeRule: 'threshold', tau: 1.9, k: 2, noise: 0 };
  var pts = EW.relations.generatePoints(opts);
  var log = EW.worldlog.makeLog();
  var taus = [1.9, 2.05, 2.9, 3.5, 4.05, 4.5];
  var labels = [];
  taus.forEach(function (tau, idx) {
    opts = { preset: 'hypercube', n: 32, dim: 5, edgeRule: 'threshold', tau: tau, k: 2, noise: 0 };
    var out = EW.worldlog.processFrame(log, {
      time: idx, opts: opts, mode: 'manual', sensitivity: 9999,
      points: pts, adjacency: EW.relations.adjacencyFor(opts, pts),
      operatorRow: null, operatorState: null,
    });
    out.events.forEach(function (e) { labels.push(e.label); });
  });
  ok('shell sequence 1..5 fired', [1, 2, 3, 4, 5].every(function (h) {
    return labels.indexOf('hypercube_shell_' + h) >= 0;
  }), labels.join(','));
  ok('antipode_cross at shell dim-1', labels.indexOf('antipode_cross') >= 0, labels.join(','));
  var shellEv = EW.worldlog.eventsForExport(log).filter(function (e) { return e.label === 'hypercube_shell_3'; })[0];
  ok('shellDistance = 2*sqrt(3)', shellEv && approx(shellEv.shellDistance, 2 * Math.sqrt(3), 1e-9),
    shellEv ? String(shellEv.shellDistance) : 'missing');
  ok('tau drift attributed', shellEv && shellEv.attribution.causes.indexOf('tau drift') >= 0,
    shellEv ? shellEv.attribution.causes.join(',') : 'missing');

  // rigid view motion (rotation) never enters the model: same points, same tau → no events
  var quiet = EW.worldlog.processFrame(log, {
    time: 99, opts: opts, mode: 'manual', sensitivity: 9999,
    points: pts, adjacency: EW.relations.adjacencyFor(opts, pts),
    operatorRow: null, operatorState: null,
  });
  ok('matrix-preserving move → zero events', quiet.events.length === 0, String(quiet.events.length));
})();

// =========================================================================================
console.log('\n[P4] export schema + witness reader divergence');
(function () {
  var lines = interventionExportText.trim().split('\n');
  var meta = JSON.parse(lines[0]);
  ok('metadata schema = emergence-world-log/v1', meta.schema === 'emergence-world-log/v1', meta.schema);
  ok('base schema recorded', meta.base_schema === 'matrix-emergence-event-log/v1', meta.base_schema);
  var ev = JSON.parse(lines[1]);
  ok('event carries changedCells + operatorRow + snapshot', !!ev.changedCells && !!ev.operatorRow && !!ev.snapshot,
    Object.keys(ev).join(','));

  var tmp = path.join(__dirname, 'out', 'intervention-export.tmp.jsonl');
  fs.writeFileSync(tmp, interventionExportText);
  var parsed = witness.readExport(fs.readFileSync(tmp, 'utf8'));
  var views = witness.witnessViews(parsed.events);
  var rows = witness.divergenceSummary(parsed.events, views);
  var interventionRows = rows.filter(function (r) { return r.worldPrimary === 'observer intervention'; });
  ok('world-log says observer intervention', interventionRows.length > 0, JSON.stringify(rows));
  var witnessed = interventionRows.filter(function (r) { return r.witnesses > 0; });
  ok('witnesses saw the event', witnessed.length > 0, 'no witness views');
  ok('witness attribution diverges (never observer intervention)', witnessed.every(function (r) {
    return r.witnessPrimaries.every(function (p) { return p !== 'observer intervention'; }) && r.diverged;
  }), JSON.stringify(witnessed));
  fs.unlinkSync(tmp);
})();

// =========================================================================================
console.log('\n[P5] golden: base scenario deterministic + matches recorded baseline');
function goldenScenario(worldRules, adjacencyForRules) {
  var w = EW.world.createWorld({ preset: 'random', n: 12, dim: 3, edgeRule: 'threshold', tau: 1.2 }, 20260718);
  var s = EW.engine.createState(3);
  s.operator.pos = [1.6, 0, 0];
  s.operator.vel = [0, 0.35, 0];
  var log = EW.worldlog.makeLog();
  var plog = EW.particlelog.makeParticleLog();
  var samples = [];
  var lastAdjacency = EW.world.adjacency(w);
  for (var i = 0; i < 600; i++) {
    var ctx = worldRules ? { worldRules: worldRules, adjacency: lastAdjacency } : null;
    EW.world.advance(w, DT, 'point', ctx);
    EW.operator.syncWells(s, w.points);
    EW.engine.step(s, DT);
    var row = EW.operator.computeRow(s);
    lastAdjacency = EW.world.adjacency(w);
    var out = EW.worldlog.processFrame(log, {
      time: w.simTime, opts: w.opts, mode: 'point', sensitivity: 18,
      points: w.points, adjacency: lastAdjacency, operatorRow: row, operatorState: s.operator,
    });
    EW.particlelog.update(plog, w.simTime, row, out.events, false);
    if (i % 50 === 0) {
      samples.push(s.operator.pos.map(round6).concat(w.points[0].map(round6)));
    }
  }
  return { samples: samples, plog: plog, log: log };
}
(function () {
  var a = goldenScenario(null).samples;
  var b = goldenScenario(null).samples;
  ok('deterministic (two runs identical)', JSON.stringify(a) === JSON.stringify(b));

  var goldenPath = path.join(__dirname, 'out', 'golden.json');
  if (!fs.existsSync(goldenPath)) {
    fs.writeFileSync(goldenPath, JSON.stringify(a));
    console.log('  RECORDED baseline → harness/out/golden.json (commit it as the regression anchor)');
    pass++;
  } else {
    var expected = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
    ok('matches recorded baseline', JSON.stringify(a) === JSON.stringify(expected));
  }

  var g = goldenScenario(null);
  ok('base run particle-log stays lean', g.plog.records.length < 60,
    'records=' + g.plog.records.length);
})();

// =========================================================================================
console.log('\n[P5] toggles: inert when off, model-changing when on');
(function () {
  // constructed but NOT attached → base identical to golden
  EW.rules.makeMassFromMatrix({});
  EW.rules.makeAlignment({});
  var plain = goldenScenario(null).samples;
  var goldenPath = path.join(__dirname, 'out', 'golden.json');
  var expected = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
  ok('R2/R3 constructed-but-off → golden unchanged', JSON.stringify(plain) === JSON.stringify(expected));

  // R3 attached → world motion differs from golden
  var aligned = goldenScenario([EW.rules.makeAlignment({ alpha: 0.9 })]).samples;
  ok('R3 on → trajectory diverges from golden', JSON.stringify(aligned) !== JSON.stringify(expected));

  // R3 reduces velocity variance inside a connected world
  function variance(vs) {
    var dims = vs[0].length, total = 0;
    for (var k = 0; k < dims; k++) {
      var mean = 0, i;
      for (i = 0; i < vs.length; i++) mean += vs[i][k];
      mean /= vs.length;
      for (i = 0; i < vs.length; i++) total += Math.pow(vs[i][k] - mean, 2);
    }
    return total / vs.length;
  }
  function velVariance(withAlignment) {
    var w = EW.world.createWorld({ preset: 'random', n: 8, dim: 2, edgeRule: 'threshold', tau: 3 }, 7);
    var adj = EW.world.adjacency(w);                 // tau=3 → complete → one component
    var rules = withAlignment ? [EW.rules.makeAlignment({ alpha: 0.9 })] : null;
    for (var i = 0; i < 150; i++) {
      EW.world.advance(w, DT, 'point', rules ? { worldRules: rules, adjacency: adj } : null);
    }
    return variance(w.velocities);
  }
  var vOff = velVariance(false);
  var vOn = velVariance(true);
  ok('R3 on → component velocity variance falls', vOn < vOff,
    'off=' + vOff.toFixed(6) + ' on=' + vOn.toFixed(6));

  // R2: weights track degree; shares follow at equal distance
  var star = EW.relations.adjacencyFromEdges(5, [[0, 1], [0, 2], [0, 3]]);
  var r2 = EW.rules.makeMassFromMatrix({ w0: 0.6, gain: 0.5, cap: 4 });
  var ws = r2.weightsFor(star);
  ok('R2 degree mode: hub outweighs leaf outweighs isolate', ws[0] > ws[1] && ws[1] > ws[4],
    JSON.stringify(ws));
  var s = EW.engine.createState(2);
  var bodies = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7]];
  EW.operator.syncWells(s, [bodies[0], bodies[1]], [ws[0], ws[4]]);   // hub vs isolate, equidistant
  var mags = EW.operator.pullMagnitudes(s, [0, 0]);
  ok('R2 shares: hub pulls harder at equal distance', mags[0] > mags[1],
    mags.map(function (m) { return m.toFixed(3); }).join(','));
})();

// =========================================================================================
console.log('\n================================================');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
console.log('================================================\n');
process.exit(fail ? 1 : 0);
