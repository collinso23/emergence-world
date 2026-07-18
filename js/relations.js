// relations.js — relation laws, shape presets, graph stats.
// Port of semantic-graph-visualizers' assets/graphMath.js (the subset this project
// uses) + assets/shapeGenerator.js (minus the `packet` preset, which is bound to
// that repo's source-conversation data). DOM-free; attaches to EW for node + browser.

(function (EW) {
  'use strict';

  function lcg(seed) {
    var state = seed >>> 0;
    return function () {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function zeros(rows, cols) {
    var out = [];
    for (var i = 0; i < rows; i++) {
      var row = [];
      for (var j = 0; j < cols; j++) row.push(0);
      out.push(row);
    }
    return out;
  }

  function distance(a, b) {
    var sum = 0;
    var n = Math.max(a.length, b.length);
    for (var i = 0; i < n; i++) {
      var d = (a[i] || 0) - (b[i] || 0);
      sum += d * d;
    }
    return Math.sqrt(sum);
  }

  // ---- adjacency builders ---------------------------------------------------------

  function adjacencyFromEdges(n, edges) {
    var a = zeros(n, n);
    for (var i = 0; i < edges.length; i++) {
      var e = edges[i];
      if (e[0] >= 0 && e[1] >= 0 && e[0] < n && e[1] < n && e[0] !== e[1]) {
        a[e[0]][e[1]] = 1;
        a[e[1]][e[0]] = 1;
      }
    }
    return a;
  }

  function adjacencyFromThreshold(points, tau) {
    var n = points.length;
    var a = zeros(n, n);
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        if (distance(points[i], points[j]) <= tau) a[i][j] = a[j][i] = 1;
      }
    }
    return a;
  }

  function adjacencyComplete(n) {
    var a = zeros(n, n);
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) a[i][j] = a[j][i] = 1;
    }
    return a;
  }

  function adjacencyKnn(points, k) {
    var n = points.length;
    var a = zeros(n, n);
    for (var i = 0; i < n; i++) {
      var ds = [];
      for (var j = 0; j < n; j++) {
        if (i !== j) ds.push([distance(points[i], points[j]), j]);
      }
      ds.sort(function (x, y) { return x[0] - y[0]; });
      for (var m = 0; m < Math.min(k, ds.length); m++) {
        a[i][ds[m][1]] = 1;
        a[ds[m][1]][i] = 1;
      }
    }
    return a;
  }

  function edgesFromAdjacency(a) {
    var edges = [];
    for (var i = 0; i < a.length; i++) {
      for (var j = i + 1; j < a.length; j++) {
        if (a[i][j]) edges.push([i, j]);
      }
    }
    return edges;
  }

  function components(a) {
    var n = a.length;
    var seen = [];
    for (var s = 0; s < n; s++) seen.push(false);
    var comps = [];
    for (var i = 0; i < n; i++) {
      if (seen[i]) continue;
      var stack = [i];
      var comp = [];
      seen[i] = true;
      while (stack.length) {
        var v = stack.pop();
        comp.push(v);
        for (var j = 0; j < n; j++) {
          if (a[v][j] && !seen[j]) {
            seen[j] = true;
            stack.push(j);
          }
        }
      }
      comps.push(comp);
    }
    return comps;
  }

  function graphStats(a) {
    var n = a.length;
    var e = edgesFromAdjacency(a).length;
    var b0 = components(a).length;
    var b1 = e - n + b0;               // graph cycle rank — NOT persistent H1
    return { vertices: n, edges: e, b0: b0, b1: b1, chi: n - e };
  }

  function degrees(a) {
    var out = [];
    for (var i = 0; i < a.length; i++) {
      var d = 0;
      for (var j = 0; j < a.length; j++) if (a[i][j]) d++;
      out.push(d);
    }
    return out;
  }

  // ---- shape presets --------------------------------------------------------------

  function pad(point, dim) {
    var out = point.slice(0, dim);
    while (out.length < dim) out.push(0);
    return out;
  }

  function polygon(n, dim) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (2 * Math.PI * i) / n - Math.PI / 2;
      pts.push(pad([Math.cos(a), Math.sin(a)], dim));
    }
    return pts;
  }

  function simplex(n, dim) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var p = [];
      for (var j = 0; j < n; j++) p.push(i === j ? 1 : 0);
      var mean = 1 / n;
      for (var m = 0; m < p.length; m++) p[m] -= mean;
      pts.push(pad(p, dim));
    }
    return pts;
  }

  function hypercube(n, dim) {
    var total = Math.pow(2, dim);
    var count = Math.min(n, total);
    var pts = [];
    for (var i = 0; i < count; i++) {
      var p = [];
      for (var bit = 0; bit < dim; bit++) p.push((i & (1 << bit)) ? 1 : -1);
      pts.push(p);
    }
    return pts;
  }

  function sphere(n, dim) {
    var pts = [];
    var rnd = lcg(123);
    for (var i = 0; i < n; i++) {
      var p = [];
      var len = 0;
      for (var j = 0; j < dim; j++) {
        var v = rnd() * 2 - 1;
        p.push(v);
        len += v * v;
      }
      len = Math.sqrt(len) || 1;
      for (var m = 0; m < p.length; m++) p[m] /= len;
      pts.push(p);
    }
    return pts;
  }

  function randomCloud(n, dim) {
    var rnd = lcg(777);
    var pts = [];
    for (var i = 0; i < n; i++) {
      var p = [];
      for (var j = 0; j < dim; j++) p.push(rnd() * 2 - 1);
      pts.push(p);
    }
    return pts;
  }

  function generatePoints(opts) {
    var preset = opts.preset || 'polygon';
    var n = Math.max(1, parseInt(opts.n, 10) || 5);
    var dim = Math.max(1, Math.min(6, parseInt(opts.dim, 10) || 2));
    if (preset === 'simplex') return simplex(n, dim);
    if (preset === 'hypercube') return hypercube(n, dim);
    if (preset === 'sphere') return sphere(n, dim);
    if (preset === 'random') return randomCloud(n, dim);
    return polygon(n, dim);
  }

  function fixedEdgesForPreset(preset, points, dim) {
    var n = points.length;
    var edges = [];
    if (preset === 'polygon' || preset === 'circle') {
      for (var j = 0; j < n; j++) edges.push([j, (j + 1) % n]);
    } else if (preset === 'simplex') {
      for (var a = 0; a < n; a++) {
        for (var b = a + 1; b < n; b++) edges.push([a, b]);
      }
    } else if (preset === 'hypercube') {
      for (var v = 0; v < n; v++) {
        for (var bit = 0; bit < dim; bit++) {
          var u = v ^ (1 << bit);
          if (u > v && u < n) edges.push([v, u]);
        }
      }
    }
    return edges;
  }

  function adjacencyFor(opts, points) {
    var mode = opts.edgeRule || 'fixed';
    if (mode === 'fixed') {
      return adjacencyFromEdges(points.length, fixedEdgesForPreset(opts.preset, points, opts.dim || 2));
    }
    if (mode === 'threshold') return adjacencyFromThreshold(points, parseFloat(opts.tau || 1));
    if (mode === 'complete') return adjacencyComplete(points.length);
    if (mode === 'knn') return adjacencyKnn(points, parseInt(opts.k || 2, 10));
    return adjacencyFromEdges(points.length, []);
  }

  function labelsFor(preset, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(String(i + 1));
    return out;
  }

  EW.relations = {
    lcg: lcg,
    distance: distance,
    adjacencyFromEdges: adjacencyFromEdges,
    adjacencyFromThreshold: adjacencyFromThreshold,
    adjacencyComplete: adjacencyComplete,
    adjacencyKnn: adjacencyKnn,
    edgesFromAdjacency: edgesFromAdjacency,
    components: components,
    graphStats: graphStats,
    degrees: degrees,
    generatePoints: generatePoints,
    fixedEdgesForPreset: fixedEdgesForPreset,
    adjacencyFor: adjacencyFor,
    labelsFor: labelsFor,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
