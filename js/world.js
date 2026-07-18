// world.js — the world model + R1 seeded drift. DOM-free port of the Matrix
// Emergence Simulator's world machinery (basePoints/noise/drift decomposition,
// point-drift random walk, parameter drift, structural changes on a timer).
// The world OWNS its options object; the page syncs controls from it. Structural
// randomness draws only from the world's seeded rng → deterministic per seed.
//
// World points never feel the operator or each other's gravity. Their motion is
// R1 drift; R3 (alignment along edges) attaches as an optional world-rule.

(function (EW) {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  var OPT_BOUNDS = {
    tau: [0.05, 6],
    noise: [0, 1.5],
    k: [1, 12],
    n: [3, 64],
    dim: [2, 6],
  };

  function createWorld(opts, seed) {
    var world = {
      seed: seed >>> 0,
      rng: EW.relations.lcg(seed),
      simTime: 0,
      structuralTimer: 8,
      opts: {
        preset: opts.preset || 'hypercube',
        n: opts.n || 32,
        dim: opts.dim || 5,
        edgeRule: opts.edgeRule || 'threshold',
        tau: opts.tau !== undefined ? opts.tau : 1.8,
        k: opts.k || 2,
        noise: opts.noise || 0,
      },
      locks: {},                       // { tau: true, ... } — frozen against drift
      paramVelocity: { tau: 0.22, noise: 0.04 },
      basePoints: [],
      noiseVectors: [],
      drift: [],
      velocities: [],
      points: [],
    };
    world.paramVelocity.tau = randBetween(world, 0.12, 0.34);
    world.paramVelocity.noise = randBetween(world, 0.02, 0.09);
    resetGeometry(world);
    return world;
  }

  function randBetween(world, lo, hi) {
    return lo + (hi - lo) * world.rng();
  }

  function randomLike(world, points, scale) {
    return points.map(function (p) {
      return p.map(function () { return (world.rng() * 2 - 1) * scale; });
    });
  }

  function zeroLike(points) {
    return points.map(function (p) {
      return p.map(function () { return 0; });
    });
  }

  function resetGeometry(world) {
    var o = world.opts;
    world.basePoints = EW.relations.generatePoints({
      preset: o.preset, n: o.n, dim: o.dim,
    });
    world.noiseVectors = randomLike(world, world.basePoints, 1);
    world.drift = zeroLike(world.basePoints);
    world.velocities = randomLike(world, world.basePoints, 0.035);
    recomposePoints(world);
  }

  function recomposePoints(world) {
    var noise = world.opts.noise;
    world.points = world.basePoints.map(function (p, i) {
      return p.map(function (v, j) {
        return v + (world.noiseVectors[i][j] || 0) * noise + (world.drift[i][j] || 0);
      });
    });
  }

  function adjacency(world) {
    return EW.relations.adjacencyFor(world.opts, world.points);
  }

  // ---- R1 drift -------------------------------------------------------------------

  function driftParam(world, key, accel, maxVel, dt) {
    if (world.locks[key]) return;
    var bounds = OPT_BOUNDS[key];
    if (world.rng() < 0.7 * dt) {
      world.paramVelocity[key] += (world.rng() * 2 - 1) * accel;
      world.paramVelocity[key] = clamp(world.paramVelocity[key], -maxVel, maxVel);
    }
    var next = world.opts[key] + world.paramVelocity[key] * dt;
    if (next < bounds[0] || next > bounds[1]) {
      world.paramVelocity[key] *= -1;
      next = clamp(next, bounds[0], bounds[1]);
    }
    world.opts[key] = next;
  }

  function pickFrom(world, values, current) {
    var next = current;
    if (values.length > 1) {
      while (next === current) next = values[Math.floor(world.rng() * values.length)];
    } else {
      next = values[0];
    }
    return next;
  }

  // Occasionally change structure (preset / dim / n / k / edge rule), honoring locks.
  // Returns true when the change requires regenerating geometry.
  function maybeStructuralChange(world, dt, mode) {
    world.structuralTimer -= dt;
    if (world.structuralTimer > 0) return false;
    world.structuralTimer = randBetween(world,
      mode === 'variable' ? 6 : 10,
      mode === 'variable' ? 13 : 20);
    var choices = [];
    if (!world.locks.edgeRule) choices.push('edgeRule', 'edgeRule', 'edgeRule');
    if (!world.locks.preset) choices.push('preset');
    if (!world.locks.dim) choices.push('dim');
    if (!world.locks.n) choices.push('n');
    if (!world.locks.k) choices.push('k');
    if (!choices.length) return false;
    var choice = choices[Math.floor(world.rng() * choices.length)];
    if (choice === 'edgeRule') {
      world.opts.edgeRule = pickFrom(world,
        ['threshold', 'threshold', 'knn', 'fixed', 'complete'], world.opts.edgeRule);
      return false;
    }
    if (choice === 'preset') {
      world.opts.preset = pickFrom(world,
        ['hypercube', 'hypercube', 'sphere', 'random', 'polygon', 'simplex'], world.opts.preset);
      return true;
    }
    if (choice === 'dim') {
      world.opts.dim = Math.floor(randBetween(world, 2, 7));
      return true;
    }
    if (choice === 'n') {
      var counts = [8, 12, 16, 24, 32, 64];
      world.opts.n = counts[Math.floor(world.rng() * counts.length)];
      return true;
    }
    if (choice === 'k') {
      world.opts.k = Math.floor(randBetween(world, 1, 10));
    }
    return false;
  }

  function animateVariables(world, dt) {
    driftParam(world, 'tau', 0.12, 0.7, dt);
    driftParam(world, 'noise', 0.035, 0.22, dt);
    if (!world.locks.k && world.rng() < 0.12 * dt) {
      world.opts.k = clamp(world.opts.k + (world.rng() < 0.5 ? -1 : 1),
        OPT_BOUNDS.k[0], OPT_BOUNDS.k[1]);
    }
    if (maybeStructuralChange(world, dt, 'variable')) resetGeometry(world);
    else recomposePoints(world);
  }

  function animatePoints(world, dt) {
    for (var i = 0; i < world.drift.length; i++) {
      for (var j = 0; j < world.drift[i].length; j++) {
        world.velocities[i][j] += (world.rng() * 2 - 1) * 0.025 * dt;
        world.velocities[i][j] = clamp(world.velocities[i][j], -0.16, 0.16);
        world.drift[i][j] += world.velocities[i][j] * dt;
        if (Math.abs(world.drift[i][j]) > 1.25) {
          world.drift[i][j] = clamp(world.drift[i][j], -1.25, 1.25);
          world.velocities[i][j] *= -0.8;
        }
      }
    }
    recomposePoints(world);
  }

  // Advance the world by dt seconds. mode: 'variable' | 'point' | 'mixed'.
  // ctx.worldRules: optional array of (world, dt, ctx) run after drift — this is
  // where R3 (alignment) attaches; ctx.adjacency is the caller's last-computed
  // adjacency (one frame stale is fine for alignment).
  function advance(world, dt, mode, ctx) {
    world.simTime += dt;
    if (mode === 'variable') animateVariables(world, dt);
    else if (mode === 'point') animatePoints(world, dt);
    else {
      animateVariables(world, dt * 0.75);
      animatePoints(world, dt);
    }
    if (ctx && ctx.worldRules) {
      for (var i = 0; i < ctx.worldRules.length; i++) ctx.worldRules[i](world, dt, ctx);
      recomposePoints(world);
    }
  }

  // God-hand mutation: move one point by a world-space delta. Edits basePoints so
  // the displacement survives recomposition. Returns the new position.
  function movePoint(world, index, delta) {
    var p = world.basePoints[index];
    if (!p) return null;
    for (var k = 0; k < p.length && k < delta.length; k++) p[k] += delta[k];
    recomposePoints(world);
    return world.points[index].slice();
  }

  EW.world = {
    createWorld: createWorld,
    resetGeometry: resetGeometry,
    recomposePoints: recomposePoints,
    adjacency: adjacency,
    advance: advance,
    movePoint: movePoint,
  };
})(typeof window !== 'undefined'
  ? (window.EW = window.EW || {})
  : (global.EW = global.EW || {}));
