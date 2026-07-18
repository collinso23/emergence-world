// rules/alignment.js — R3 (OFF by default; model-changing toggle).
//
// Each world point mixes a small fraction of its velocity with its graph
// neighbors' mean: connected components become currents — coherent moving
// structures that travel, merge, and shear — rather than noise or orbits.
// Known-math filing: Vicsek / Cucker–Smale velocity alignment on a dynamic
// proximity graph. Attaches as a world-rule (ctx.worldRules in world.advance);
// ctx.adjacency is the caller's last-computed adjacency (one frame stale is fine).

(function (EW) {
  'use strict';

  var VMAX = 0.16;   // matches world.js drift velocity bound

  function makeAlignment(opts) {
    opts = opts || {};
    var alpha = opts.alpha !== undefined ? opts.alpha : 0.6;   // per-second mixing rate

    return function alignmentRule(world, dt, ctx) {
      var a = ctx && ctx.adjacency;
      if (!a || a.length !== world.velocities.length) return;
      var vs = world.velocities;
      var n = vs.length;
      var mix = Math.min(1, alpha * dt);
      // compute neighbor means against the pre-update velocities
      var snapshot = vs.map(function (v) { return v.slice(); });
      for (var i = 0; i < n; i++) {
        var count = 0;
        var mean = null;
        for (var j = 0; j < n; j++) {
          if (!a[i][j]) continue;
          if (!mean) mean = snapshot[j].map(function (x) { return x; });
          else for (var k = 0; k < mean.length; k++) mean[k] += snapshot[j][k] || 0;
          count++;
        }
        if (!count) continue;
        for (var m = 0; m < vs[i].length; m++) {
          var target = (mean[m] || 0) / count;
          var next = vs[i][m] + mix * (target - vs[i][m]);
          vs[i][m] = Math.max(-VMAX, Math.min(VMAX, next));
        }
      }
    };
  }

  EW.rules = EW.rules || {};
  EW.rules.makeAlignment = makeAlignment;
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
