// engine.js — n-dimensional port of geofield's goal-agnostic field simulation core.
//
// FOUR phases, kept separable so components attach without a rewrite:
//   1. FORCE    — computeForceAt(): softened inverse-square wells + optional drift +
//                 optional anchor spring + an extra-force registry (empty by default).
//   2. INTEGRATE — semi-implicit Euler (second-order / momentum), operator ONLY.
//                 World points never integrate forces here (no n-body by design).
//   3. RULE      — opts.rules run AFTER integration and MAY mutate state.
//   4. OBSERVE   — opts.observers run last and MUST NOT mutate state.
//
// Differences from geofield/js/engine.js: positions and velocities are length-`dim`
// arrays instead of {x,y}; damping is per-second retention raised to dt; anchor and
// drift are off by default (null / 0) — in this world the operator is grounded by
// nothing but its own force.

(function (EW) {
  'use strict';

  function zeros(dim) {
    var v = [];
    for (var i = 0; i < dim; i++) v.push(0);
    return v;
  }

  function createState(dim) {
    return {
      dim: dim,
      operator: { pos: zeros(dim), vel: zeros(dim) },
      wells: [],                      // { pos: [..], w }  — w < 0 is a repulsor
      anchor: null,                   // [..] or null → anchor term off
      extraForces: [],                // (state, pos) => [..] force vector
      params: {
        lambda: 0,                    // ambient drift strength (off by default)
        driftDir: null,               // unit-ish direction vector for drift
        gamma: 0,                     // anchor spring strength (off by default)
        damping: 0.92,                // per-SECOND velocity retention
        softening: 0.05,              // r² softening — kills the 1/0 singularity
        defaultW: 0.6,                // weight for a well without its own
      },
    };
  }

  // Force at an arbitrary point. Used for the operator AND any field probe, so it
  // takes a position rather than reading the operator.
  function computeForceAt(state, pos) {
    var p = state.params;
    var dim = state.dim;
    var f = zeros(dim);
    var i, k;

    // Σ(W_i · Pull_i) — softened inverse-square gravity. Negative W repels.
    var wells = state.wells;
    for (i = 0; i < wells.length; i++) {
      var w = wells[i];
      var r2 = p.softening;
      var diff = [];
      for (k = 0; k < dim; k++) {
        var d = (w.pos[k] || 0) - (pos[k] || 0);
        diff.push(d);
        r2 += d * d;
      }
      var r = Math.sqrt(r2);
      var mag = w.w / r2;             // signed magnitude
      for (k = 0; k < dim; k++) f[k] += mag * diff[k] / r;
    }

    // λ·Drift — uniform ambient gradient (off unless driftDir set).
    if (p.lambda && p.driftDir) {
      for (k = 0; k < dim; k++) f[k] += p.lambda * (p.driftDir[k] || 0);
    }

    // γ·Anchor — linear spring back toward the anchor (off unless anchor set).
    if (state.anchor && p.gamma) {
      for (k = 0; k < dim; k++) f[k] += p.gamma * ((state.anchor[k] || 0) - (pos[k] || 0));
    }

    // registered extra force terms — empty by default
    var ef = state.extraForces;
    if (ef && ef.length) {
      for (i = 0; i < ef.length; i++) {
        var g = ef[i](state, pos);
        if (g) for (k = 0; k < dim; k++) f[k] += g[k] || 0;
      }
    }

    return f;
  }

  // Advance one tick of `dt` seconds. opts: { rules, observers } (or a bare array
  // = observers, matching geofield's legacy call form).
  function step(state, dt, opts) {
    var rules = null, observers = null;
    if (Array.isArray(opts)) {
      observers = opts;
    } else if (opts) {
      rules = opts.rules || null;
      observers = opts.observers || null;
    }

    var o = state.operator;
    var p = state.params;
    var dim = state.dim;
    var k;

    var f = computeForceAt(state, o.pos);
    var keep = Math.pow(p.damping, dt);
    for (k = 0; k < dim; k++) {
      o.vel[k] = (o.vel[k] + f[k] * dt) * keep;
      o.pos[k] += o.vel[k] * dt;
    }

    // RULE phase — may mutate state.
    if (rules) {
      for (var i = 0; i < rules.length; i++) rules[i](state, f, dt);
    }

    // OBSERVE phase — read-only.
    if (observers) {
      for (var j = 0; j < observers.length; j++) observers[j](state, f, dt);
    }
  }

  EW.engine = {
    createState: createState,
    computeForceAt: computeForceAt,
    step: step,
    zeros: zeros,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
