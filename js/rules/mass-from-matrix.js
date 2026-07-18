// rules/mass-from-matrix.js — R2 (OFF by default; model-changing toggle).
//
// A body's well-weight derives from its graph position instead of being fixed:
// influence follows topology. What pulls the operator is literally the relation
// structure — "pulled into the gravity matrix" stops being a metaphor.
//
//   mode 'degree'    : w_i = w0 · min(cap, 1 + deg_i · gain)
//   mode 'component' : w_i = w0 · min(cap, 1 + (|component_i| − 1) · gain)
//
// Known caveat: weights jump when edges flip. `smooth` (0..1, per-frame EMA
// fraction) softens the discontinuity; 0 = raw. The factory keeps EMA state.

(function (EW) {
  'use strict';

  function makeMassFromMatrix(opts) {
    opts = opts || {};
    var w0 = opts.w0 !== undefined ? opts.w0 : 0.6;
    var mode = opts.mode || 'degree';
    var cap = opts.cap !== undefined ? opts.cap : 4;
    var gain = opts.gain !== undefined ? opts.gain : 0.5;
    var smooth = opts.smooth !== undefined ? opts.smooth : 0;
    var ema = null;

    // adjacency → per-body weight array (pure apart from EMA memory)
    function weightsFor(adjacency) {
      var n = adjacency.length;
      var target = [];
      var i;
      if (mode === 'component') {
        var comps = EW.relations.components(adjacency);
        var sizeOf = [];
        for (var c = 0; c < comps.length; c++) {
          for (var m = 0; m < comps[c].length; m++) sizeOf[comps[c][m]] = comps[c].length;
        }
        for (i = 0; i < n; i++) {
          target.push(w0 * Math.min(cap, 1 + ((sizeOf[i] || 1) - 1) * gain));
        }
      } else {
        var degs = EW.relations.degrees(adjacency);
        for (i = 0; i < n; i++) {
          target.push(w0 * Math.min(cap, 1 + degs[i] * gain));
        }
      }
      if (smooth > 0 && ema && ema.length === n) {
        for (i = 0; i < n; i++) ema[i] += smooth * (target[i] - ema[i]);
        return ema.slice();
      }
      ema = target.slice();
      return target;
    }

    return { weightsFor: weightsFor, config: { w0: w0, mode: mode, cap: cap, gain: gain, smooth: smooth } };
  }

  EW.rules = EW.rules || {};
  EW.rules.makeMassFromMatrix = makeMassFromMatrix;
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
