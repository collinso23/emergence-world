// input.js — the two hands, kept distinct by design:
//
//   player-hand  — 'fling operator': drag from the operator to charge an impulse,
//                  release to burn. Subject to physics; NOT an intervention.
//   god-hand     — 'move point': drag a world point (rewrites the matrix wherever
//                  the relation law depends on distance). Every god-hand world
//                  mutation is queued as an `observer intervention` for the next
//                  processed frame — typed at the record layer, invisible in-world.
//   view-hand    — 'rotate view' + zoom: matrix-preserving by construction
//                  (touches projection only, never coordinates).
//
// The page (main.js) supplies callbacks; this module owns only pointer state.

(function (EW) {
  'use strict';

  function attach(svg, api) {
    // api: { getMode(), getScreen(), getOperatorScreen(), rot, onMovePoint(i, dxdy),
    //        onFling(vec), onViewChanged(), setSelectedPoint(i) }
    var dragging = false;
    var activePoint = -1;
    var flinging = false;
    var flingStart = null;
    var last = null;

    function local(evt) {
      var rect = svg.getBoundingClientRect();
      return {
        x: ((evt.clientX - rect.left) / rect.width) * 680,
        y: ((evt.clientY - rect.top) / rect.height) * 480,
      };
    }

    function nearest(screen, p, maxDist) {
      var best = -1, bestD = Infinity;
      for (var i = 0; i < screen.length; i++) {
        var d = Math.hypot(screen[i][0] - p.x, screen[i][1] - p.y);
        if (d < bestD) { bestD = d; best = i; }
      }
      return bestD <= maxDist ? best : -1;
    }

    svg.addEventListener('pointerdown', function (evt) {
      var mode = api.getMode();
      var p = local(evt);
      dragging = true;
      last = { x: evt.clientX, y: evt.clientY };
      if (mode === 'movePoint') {
        activePoint = nearest(api.getScreen(), p, 28);
        api.setSelectedPoint(activePoint);
      } else if (mode === 'fling') {
        var op = api.getOperatorScreen();
        if (op && Math.hypot(op[0] - p.x, op[1] - p.y) <= 34) {
          flinging = true;
          flingStart = p;
        }
      }
      svg.setPointerCapture(evt.pointerId);
    });

    svg.addEventListener('pointermove', function (evt) {
      if (!dragging || !last) return;
      var dx = evt.clientX - last.x;
      var dy = evt.clientY - last.y;
      last = { x: evt.clientX, y: evt.clientY };
      var mode = api.getMode();
      if (mode === 'movePoint' && activePoint >= 0) {
        api.onMovePoint(activePoint, [dx / 180, dy / 140]);     // god-hand
      } else if (mode === 'fling' && flinging) {
        // charging: view feedback only; impulse applied on release
      } else {
        api.rot.xy += dx * 0.01;                                 // view-hand
        api.rot.xz += dy * 0.01;
        api.rot.xw += dx * 0.004;
        api.rot.yw += dy * 0.004;
        api.onViewChanged();
      }
    });

    svg.addEventListener('pointerup', function (evt) {
      if (flinging && flingStart) {
        var p = local(evt);
        // impulse points from press toward release — a burn in that direction
        api.onFling([(p.x - flingStart.x) / 60, (p.y - flingStart.y) / 60]);  // player-hand
      }
      dragging = false;
      flinging = false;
      flingStart = null;
      activePoint = -1;
      last = null;
    });
  }

  EW.input = { attach: attach };
})(window.EW = window.EW || {});
