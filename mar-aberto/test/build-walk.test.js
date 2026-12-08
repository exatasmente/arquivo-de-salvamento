// Walking into the buildings: from the ground before the door, a walker moved by nav.step in small steps reaches
// every storey's floor (and every flat roof one may stand on) of every building, never stands in a wall, never
// crosses a wall where there is no opening, and never rises or falls more than a step at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, makeWorld, toKeySet } from '../src/build/solve.js';
import { navOf, createNav, RADIUS } from '../src/build/walk.js';
import { faceFrame } from '../src/build/plan.js';
import { checkBuilding, rideLift } from '../src/build/walkcheck.js';
import { DIRS } from '../src/build/rules.js';
import { STARTERS, baseLevel, groundY, columnGround, floorY, CELL } from '../src/world/island.js';

const ground22 = () => 2.2;
const flat = () => ({ min: 2.0, max: 2.2, wet: false });

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function randomBuilding(n, r, at = [0, 0]) {
  const k = (c) => c.join(',');
  const cells = new Map([[k([at[0], 1, at[1]]), [at[0], 1, at[1]]]]);
  let guard = 0;
  while (cells.size < n && guard++ < 5000) {
    const list = [...cells.values()];
    const c = list[Math.floor(r() * list.length)];
    const moves = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, 1, 0]];
    const [dx, dl, dz] = moves[Math.floor(r() * moves.length)];
    const nc = [c[0] + dx, c[1] + dl, c[2] + dz];
    if (nc[1] > 4 || cells.has(k(nc))) continue;
    if (nc[1] > 1 && !cells.has(k([nc[0], nc[1] - 1, nc[2]])) && r() < 0.6) continue;
    cells.set(k(nc), nc);
  }
  return [...cells.values()];
}

test('every starter of the home island can be walked into, to every storey and terrace', () => {
  const cells = {};
  for (const [gx, gz, w, d, h, lift = 0, style = 'v'] of STARTERS) for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) { const b = baseLevel(x, z) + lift; for (let l = b; l < b + h; l++) cells[`${x},${l},${z}`] = style; }
  const world = makeWorld(toKeySet(cells));
  const res = solve(cells, { seed: 7 });
  const ground = (x, z) => groundY(x, z);
  for (const b of res.buildings) {
    const problems = checkBuilding(b, b.style, world, ground);
    assert.deepEqual(problems, [], `${b.style} ${b.key}: ${problems.slice(0, 4).join('; ')}`);
  }
});

test('200 random buildings (hanging rooms, passages, bridges, stilts) can be walked into everywhere', () => {
  let n = 0;
  const flagged = [], roofless = [];
  for (let i = 0; i < 200; i++) {
    const style = i % 2 ? 'future' : 'past';
    const wet = i % 5 === 4;
    const cells = randomBuilding(1 + (i % 30), rng(1000 + i), wet ? [-3, 0] : [0, 0]);
    const gfn = wet ? (gx) => (gx < 0 ? { min: -1, max: 0, wet: true } : { min: 2.0, max: 2.2, wet: false }) : flat;
    const ground = wet ? (x) => (x < 0 ? null : 2.2) : ground22;
    const set = toKeySet(cells), world = makeWorld(set, gfn);
    const res = solve(cells, { style, seed: i, ground: gfn });
    for (const b of res.buildings) {
      n++;
      // A room the solver could not give a stair to is flagged by it (stats.unreached); every other room must be
      // reached, and nothing else may go wrong on the way.
      const all = checkBuilding(b, style, world, ground);
      const roofs = all.filter((p) => /^roof /.test(p));
      const problems = all.filter((p) => !/^roof /.test(p) && !(b.stats.unreached && /^room /.test(p)));
      assert.deepEqual(problems, [], `#${i} ${style}${wet ? ' wet' : ''} ${JSON.stringify(cells)}: ${problems.slice(0, 4).join('; ')}`);
      if (b.stats.unreached) flagged.push(i);
      if (roofs.length) roofless.push(i);
    }
  }
  assert.ok(n >= 200);
  assert.ok(flagged.length <= 2, `rooms with no stair in ${flagged.length} buildings: ${flagged}`);
  // A flat roof a walker does not find the way onto: allowed in at most three buildings of the 200 (known weak spot).
  assert.ok(roofless.length <= 3, `roofs not reached in ${roofless.length} buildings: ${roofless}`);
});

test('a step across a wall slides along it', () => {
  for (const style of ['past', 'future']) {
    const cells = [[0, 1, 0], [1, 1, 0], [2, 1, 0]];
    const res = solve(cells, { style, seed: 1, ground: flat });
    const b = res.buildings[0];
    const world = makeWorld(toKeySet(cells), flat);
    const nav = createNav([navOf(b, style, world)]);
    const fk = Object.keys(b.faces).find((k) => b.faces[k] !== 'door' && /,(n|s)$/.test(k) && k.startsWith('1,'));
    const [x, l, z, d] = fk.split(','), F = faceFrame(+x, +l, +z, d);
    const p = F.at(0.5, 0.7), q0 = F.at(1.1, -0.3);
    const q = nav.step([p[0], 2.2, p[1]], [q0[0], 2.2, q0[1]], { ground: ground22 });
    const c = (q[0] - F.o[0]) * F.n[0] + (q[2] - F.o[2]) * F.n[2], a = (q[0] - F.o[0]) * F.u[0] + (q[2] - F.o[2]) * F.u[2];
    assert.ok(c >= RADIUS - 1e-3, `${style}: kept off the wall (${c.toFixed(3)})`);
    assert.ok(a > 0.9, `${style}: slid along it (${a.toFixed(3)})`);
  }
});

test('inside says which building and storey the feet are in', () => {
  const cells = [[0, 1, 0], [0, 2, 0], [1, 1, 0]];
  const res = solve(cells, { style: 'future', seed: 2, ground: flat });
  const world = makeWorld(toKeySet(cells), flat);
  const nav = createNav([navOf(res.buildings[0], 'future', world)]);
  assert.deepEqual(nav.inside([1, floorY(1), 1]), { building: res.buildings[0].key, level: 1 });
  assert.deepEqual(nav.inside([1, floorY(2), 1]), { building: res.buildings[0].key, level: 2 });
  assert.equal(nav.inside([9, 2.2, 9]), null);
});

test('a lift carries a walker from stop to stop on the shared clock, and nobody falls into its shaft', () => {
  const FLAT2 = () => ({ min: 2.0, max: 2.2, wet: false });
  let lifts = 0;
  for (const [style, seed] of [['future', 3], ['future', 11], ['past', 5], ['past', 9]]) {
    // A tall house: a lift is its natural way up.
    const cells = [];
    for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) for (let l = 1; l <= 4; l++) cells.push([x, l, z]);
    const res = solve(cells, { style, seed, ground: FLAT2 });
    const b = res.buildings[0], world = makeWorld(toKeySet(cells), FLAT2);
    const nav = createNav([navOf(b, style, world)]);
    assert.deepEqual(checkBuilding(b, style, world, () => 2.2), [], `${style} ${seed}: every room reached`);
    for (const { L } of nav.lifts()) {
      lifts++;
      for (let i = 0; i + 1 < L.stops.length; i++) {
        const r = rideLift(nav, L, i, () => 2.2);
        assert.ok(r.ok, `${style} ${seed} stop ${i}: ${r.problems.join('; ')}`);
      }
      // With the platform away, the opening is closed: a walker at the gate stays outside.
      const stop = L.stops[1], [dx, dz] = DIRS[stop.dir].d;
      let t = 0;
      while (L.at(t).stop?.level === stop.level) t += 0.5;
      let feet = [L.cx + dx * 1.15, stop.y, L.cz + dz * 1.15];
      for (let i = 0; i < 40; i++) feet = nav.step(feet, [feet[0] - dx * 0.05, feet[1], feet[2] - dz * 0.05], { ground: () => 2.2, t });
      assert.ok(Math.hypot(feet[0] - L.cx, feet[2] - L.cz) > 0.9, `${style} ${seed}: kept out of the empty shaft`);
    }
  }
  assert.ok(lifts >= 2, `${lifts} lifts in four tall houses`);
});
