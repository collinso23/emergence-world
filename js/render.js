// render.js — SVG projection view, matrix heat (with the operator as the visible
// (N+1)th row/column), and timeline. Port of semantic-graph-visualizers'
// assets/render.js projection (rotation planes among the first 4 coordinates,
// perspective on z/w, auto-normalize into the viewBox). View-only: nothing here
// touches world coordinates — rotate/zoom are matrix-preserving by construction.

(function (EW) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function svgEl(name, attrs) {
    var el = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  function rotatePair(p, a, b, theta) {
    if (a >= p.length || b >= p.length) return;
    var ca = Math.cos(theta), sa = Math.sin(theta);
    var x = p[a], y = p[b];
    p[a] = ca * x - sa * y;
    p[b] = sa * x + ca * y;
  }

  function project(points, opts) {
    opts = opts || {};
    var rot = opts.rot || {};
    var perspective = opts.perspective === undefined ? 3.5 : opts.perspective;
    var zoom = opts.zoom === undefined ? 1 : opts.zoom;
    var projected = points.map(function (point) {
      var p = point.slice();
      while (p.length < 4) p.push(0);
      rotatePair(p, 0, 1, rot.xy || 0);
      rotatePair(p, 0, 2, rot.xz || 0);
      rotatePair(p, 1, 2, rot.yz || 0);
      rotatePair(p, 0, 3, rot.xw || 0);
      rotatePair(p, 1, 3, rot.yw || 0);
      rotatePair(p, 2, 3, rot.zw || 0);
      var wScale = perspective / (perspective - 0.35 * p[3]);
      var zScale = perspective / (perspective - 0.25 * p[2]);
      return [p[0] * wScale * zScale, p[1] * wScale * zScale];
    });
    if (!projected.length) return [];
    var xs = projected.map(function (p) { return p[0]; });
    var ys = projected.map(function (p) { return p[1]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var span = Math.max(maxX - minX, maxY - minY, 0.0001) / zoom;
    return projected.map(function (p) {
      return [
        340 + ((p[0] - (minX + maxX) / 2) / span) * 480,
        240 + ((p[1] - (minY + maxY) / 2) / span) * 320,
      ];
    });
  }

  // Draw world + operator. Returns { screen, operatorScreen } for hit-testing.
  // scene: { points, adjacency, labels, operatorPos, row, selectedPoint }
  function drawScene(svg, scene, viewOpts) {
    clear(svg);
    var all = scene.points.concat([scene.operatorPos]);
    var screenAll = project(all, viewOpts);
    var screen = screenAll.slice(0, scene.points.length);
    var opScreen = screenAll[screenAll.length - 1];

    var edges = EW.relations.edgesFromAdjacency(scene.adjacency);
    var density = edges.length / Math.max(1, scene.points.length * (scene.points.length - 1) / 2);
    edges.forEach(function (e) {
      var p = screen[e[0]], q = screen[e[1]];
      svg.appendChild(svgEl('line', {
        x1: p[0], y1: p[1], x2: q[0], y2: q[1],
        class: density > 0.75 ? 'edge dense-edge' : 'edge',
      }));
    });

    // operator row-edges: the (N+1)th row, drawn dashed
    if (scene.row) {
      scene.row.edges.forEach(function (i) {
        var p = screen[i];
        svg.appendChild(svgEl('line', {
          x1: opScreen[0], y1: opScreen[1], x2: p[0], y2: p[1], class: 'op-edge',
        }));
      });
    }

    screen.forEach(function (p, i) {
      var g = svgEl('g', {});
      var cls = 'node' + (i === scene.selectedPoint ? ' selected-node' : '');
      g.appendChild(svgEl('circle', {
        cx: p[0], cy: p[1],
        r: scene.points.length > 40 ? 5 : (i === scene.selectedPoint ? 10 : 7),
        class: cls,
      }));
      if (scene.points.length <= 32 || i === scene.selectedPoint) {
        var t = svgEl('text', { x: p[0] + 10, y: p[1] - 10, class: 'node-label' });
        t.textContent = scene.labels[i] || String(i + 1);
        g.appendChild(t);
      }
      svg.appendChild(g);
    });

    // the operator: distinct mark + velocity tick
    var og = svgEl('g', {});
    og.appendChild(svgEl('circle', {
      cx: opScreen[0], cy: opScreen[1], r: 6,
      class: scene.row && scene.row.captured ? 'operator captured' : 'operator',
    }));
    og.appendChild(svgEl('circle', { cx: opScreen[0], cy: opScreen[1], r: 11, class: 'operator-ring' }));
    svg.appendChild(og);

    return { screen: screen, operatorScreen: opScreen };
  }

  // Matrix heat with the operator appended as the (N+1)th row and column.
  function drawMatrix(el, adjacency, changedKeys, row) {
    var n = adjacency.length;
    var html = '<table class="matrix heat"><tbody>';
    for (var i = 0; i < n; i++) {
      html += '<tr>';
      for (var j = 0; j < n; j++) {
        var cls = [];
        if (adjacency[i][j]) cls.push('on');
        if (changedKeys[i + ',' + j]) cls.push('changed');
        if (i === j) cls.push('diag');
        html += '<td class="' + cls.join(' ') + '" title="' + (i + 1) + ',' + (j + 1) + '"></td>';
      }
      html += '<td class="' + (row && row.edges.indexOf(i) >= 0 ? 'op on' : 'op') + '" title="' + (i + 1) + ',op"></td>';
      html += '</tr>';
    }
    html += '<tr>';
    for (var k = 0; k < n; k++) {
      html += '<td class="' + (row && row.edges.indexOf(k) >= 0 ? 'op on' : 'op') + '" title="op,' + (k + 1) + '"></td>';
    }
    html += '<td class="op diag" title="op,op"></td></tr>';
    html += '</tbody></table>';
    el.innerHTML = html;
  }

  function drawTimeline(el, values) {
    el.innerHTML = values.map(function (v) {
      var h = Math.max(4, Math.round(100 * v));
      return '<i style="height:' + h + '%;opacity:' + (0.35 + 0.65 * v).toFixed(2) + '"></i>';
    }).join('');
  }

  EW.render = {
    clear: clear,
    svgEl: svgEl,
    project: project,
    drawScene: drawScene,
    drawMatrix: drawMatrix,
    drawTimeline: drawTimeline,
  };
})(window.EW = window.EW || {});
