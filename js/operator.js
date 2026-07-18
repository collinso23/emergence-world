// operator.js — the operator as the (N+1)th row of the adjacency matrix.
//
// Wells := world points (R4: only the operator gravitates). The row is computed
// from geofield's dominance move (metrics.js port): per-well pull magnitudes →
// concentration (maxShare / normalized entropy / IPR "effective wells"). A
// row-edge to body i exists when body i's pull is BOTH strong enough in absolute
// terms (minPull — far structure doesn't relate to you) AND a large enough share
// of the total (minShare — background rumble doesn't relate to you either).
//
// Capture (R5) = the row connecting into a component; escape = the row emptying.
// Escape cost is emergent — the summed pull of what holds you; no extra rule.

(function (EW) {
  'use strict';

  var ROW = { minPull: 0.2, minShare: 0.12 };

  // Rebuild engine wells from world points. weights: optional per-point array
  // (R2 supplies one; default = params.defaultW for every body).
  function syncWells(state, points, weights) {
    state.wells = points.map(function (p, i) {
      return { pos: p, w: weights ? weights[i] : state.params.defaultW };
    });
  }

  // |pull_i| at pos: softened inverse-square magnitude of well i alone (nD port
  // of geofield metrics.pullMagnitudes).
  function pullMagnitudes(state, pos) {
    var soft = state.params.softening;
    var out = [];
    for (var i = 0; i < state.wells.length; i++) {
      var w = state.wells[i];
      var r2 = soft;
      for (var k = 0; k < state.dim; k++) {
        var d = (w.pos[k] || 0) - (pos[k] || 0);
        r2 += d * d;
      }
      out.push(Math.abs(w.w) / r2);
    }
    return out;
  }

  // Concentration of a non-negative vector (geofield metrics.concentration, verbatim
  // semantics): maxShare ∈ [1/n,1]; entropyNorm ∈ [0,1] (1 = balanced);
  // ipr = effective number of active wells.
  function concentration(mags) {
    var n = mags.length;
    if (n === 0) return { n: 0, maxShare: 0, entropyNorm: 0, ipr: 0, effectiveWells: 0 };
    var sum = 0, i;
    for (i = 0; i < n; i++) sum += mags[i];
    if (sum <= 0) return { n: n, maxShare: 0, entropyNorm: 0, ipr: 0, effectiveWells: 0 };
    var maxShare = 0, H = 0, sumSq = 0;
    for (i = 0; i < n; i++) {
      var p = mags[i] / sum;
      if (p > maxShare) maxShare = p;
      if (p > 0) H += -p * Math.log(p);
      sumSq += p * p;
    }
    var entropyNorm = n > 1 ? H / Math.log(n) : 0;
    var ipr = sumSq > 0 ? 1 / sumSq : 0;
    return { n: n, maxShare: maxShare, entropyNorm: entropyNorm, ipr: ipr, effectiveWells: ipr };
  }

  // The operator's row: edges, shares, dominance, and kinematics read.
  function computeRow(state, thresholds) {
    var th = thresholds || ROW;
    var o = state.operator;
    var mags = pullMagnitudes(state, o.pos);
    var sum = 0, i, k;
    for (i = 0; i < mags.length; i++) sum += mags[i];
    var edges = [];
    var shares = [];
    for (i = 0; i < mags.length; i++) {
      var share = sum > 0 ? mags[i] / sum : 0;
      shares.push(share);
      if (mags[i] >= th.minPull && share >= th.minShare) edges.push(i);
    }
    var dom = concentration(mags);

    // kinematics: speed; nearest body; nD angular momentum magnitude about it
    // (|r ∧ v| = sqrt(|r|²|v|² − (r·v)²) — orbit vs straight-in, any dimension)
    var speed2 = 0;
    for (k = 0; k < state.dim; k++) speed2 += o.vel[k] * o.vel[k];
    var nearest = -1, nd2 = Infinity;
    for (i = 0; i < state.wells.length; i++) {
      var d2 = 0;
      for (k = 0; k < state.dim; k++) {
        var d = o.pos[k] - (state.wells[i].pos[k] || 0);
        d2 += d * d;
      }
      if (d2 < nd2) { nd2 = d2; nearest = i; }
    }
    var angMomentum = 0, nearestDist = Infinity;
    if (nearest >= 0) {
      var r2 = 0, rv = 0;
      for (k = 0; k < state.dim; k++) {
        var rk = o.pos[k] - (state.wells[nearest].pos[k] || 0);
        r2 += rk * rk;
        rv += rk * o.vel[k];
      }
      var wedge2 = r2 * speed2 - rv * rv;
      angMomentum = Math.sqrt(Math.max(0, wedge2));
      nearestDist = Math.sqrt(r2);
    }

    return {
      edges: edges,                    // body indices the operator relates to
      shares: shares,                  // full share vector (row weights)
      pulls: mags,
      dominance: dom,
      captured: edges.length > 0,
      speed: Math.sqrt(speed2),
      nearestBody: nearest,
      nearestDist: nearestDist,
      angularMomentum: angMomentum,
      holdingPull: edges.reduce(function (s, i) { return s + mags[i]; }, 0),
    };
  }

  // Which world components the row touches (component list from relations.components).
  function heldComponents(row, comps) {
    var held = [];
    for (var c = 0; c < comps.length; c++) {
      for (var m = 0; m < comps[c].length; m++) {
        if (row.edges.indexOf(comps[c][m]) >= 0) { held.push(c); break; }
      }
    }
    return held;
  }

  // Apply an input-force impulse to the operator (player-hand; subject to physics,
  // not an intervention). delta: velocity change vector.
  function impulse(state, delta) {
    for (var k = 0; k < state.dim && k < delta.length; k++) {
      state.operator.vel[k] += delta[k];
    }
  }

  EW.operator = {
    ROW: ROW,
    syncWells: syncWells,
    pullMagnitudes: pullMagnitudes,
    concentration: concentration,
    computeRow: computeRow,
    heldComponents: heldComponents,
    impulse: impulse,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
