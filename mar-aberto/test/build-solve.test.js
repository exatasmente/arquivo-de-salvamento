// The buildings' WFC: the same cells and seed give the same building everywhere; a block far away changes nothing;
// every random building solves with no contradiction left, has a door, and keeps every rule of its time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/build/index.js';
import { STYLES, DIRS } from '../src/build/rules.js';

const FLAT = () => ({ min: 0, max: 0, wet: false });   // level dry ground: every column's first storey is 1
const key = (c) => c.join(',');

/** A tiny seeded generator for the tests (not the solver's). */
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A random building of n cells grown face to face the way the rules allow (on the ground, on a cell, or jutting). */
function randomBuilding(n, r, at = [0, 0]) {
  const cells = new Map([[key([at[0], 1, at[1]]), [at[0], 1, at[1]]]]);
  let guard = 0;
  while (cells.size < n && guard++ < 5000) {
    const list = [...cells.values()];
    const c = list[Math.floor(r() * list.length)];
    const moves = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, 1, 0]];
    const [dx, dl, dz] = moves[Math.floor(r() * moves.length)];
    const nc = [c[0] + dx, c[1] + dl, c[2] + dz];
    if (nc[1] > 4 || cells.has(key(nc))) continue;
    // A cell above the ground needs the cell under it, or (now and then) juts out from its neighbour.
    if (nc[1] > 1 && !cells.has(key([nc[0], nc[1] - 1, nc[2]])) && r() < 0.6) continue;
    cells.set(key(nc), nc);
  }
  return [...cells.values()];
}

test('the same cells and seed give the same building, in any order', () => {
  const r = rng(3);
  for (const style of ['past', 'future']) for (let i = 0; i < 20; i++) {
    const cells = randomBuilding(5 + i, r);
    const a = solve(cells, { style, seed: 42, ground: FLAT });
    const shuffled = [...cells].sort(() => r() - 0.5);
    const b = solve(shuffled, { style, seed: 42, ground: FLAT });
    const c = solve(new Set(shuffled.map(key)), { style, seed: 42, ground: FLAT });
    assert.deepEqual(a, b);
    assert.deepEqual(a, c);
  }
});

test('a different seed dresses the same volume differently', () => {
  const cells = randomBuilding(24, rng(9));
  const a = JSON.stringify(solve(cells, { style: 'past', seed: 1, ground: FLAT }).buildings[0].faces);
  const b = JSON.stringify(solve(cells, { style: 'past', seed: 2, ground: FLAT }).buildings[0].faces);
  assert.notEqual(a, b);
});

test('a block added far away leaves a building as it was', () => {
  const r = rng(5);
  for (const style of ['past', 'future']) for (let i = 0; i < 10; i++) {
    const cells = randomBuilding(8 + i, r);
    const before = solve(cells, { style, seed: 7, ground: FLAT }).buildings[0];
    const after = solve([...cells, [40, 1, 40]], { style, seed: 7, ground: FLAT });
    assert.deepEqual(after.buildings.find((b) => b.key === before.key), before);
  }
});

test('a block added at one end of a long house leaves the other end alone', () => {
  for (const style of ['past', 'future']) {
    const row = [];
    for (let x = 0; x < 12; x++) for (let l = 1; l <= 2; l++) row.push([x, l, 0]);
    const a = solve(row, { style, seed: 11, ground: FLAT }).buildings[0].faces;
    const b = solve([...row, [12, 1, 0]], { style, seed: 11, ground: FLAT }).buildings[0].faces;
    const far = Object.keys(a).filter((k) => +k.split(',')[0] <= 5);
    const same = far.filter((k) => a[k] === b[k]).length;
    assert.ok(same / far.length >= 0.8, `${style}: ${same} of ${far.length} faces kept`);
  }
});

/** Every rule of the time, checked from the answer alone. */
function checkRules(b, style, cells) {
  const S = STYLES[style], F = S.face;
  const has = (x, l, z) => cells.has(`${x},${l},${z}`);
  const face = (x, l, z, d) => b.faces[`${x},${l},${z},${d}`];
  const problems = [];
  const doors = Object.entries(b.faces).filter(([, m]) => m === 'door');
  if (!doors.length) problems.push('no door');
  for (const [fk, m] of Object.entries(b.faces)) {
    const [x, l, z, d] = fk.split(','), X = +x, L = +l, Z = +z;
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    if (!F.modules.includes(m)) problems.push(`${fk}: unknown ${m}`);
    if (m === 'door') {
      if (has(X, L - 1, Z) || L !== 1) problems.push(`${fk}: door off the ground`);
      if (has(X + dx, L, Z + dz) && !b.open.includes(`${X + dx},${L},${Z + dz}`)) problems.push(`${fk}: door into a wall`);
    }
    const below = face(X, L - 1, Z, d);
    if (below && F.above[m] && !F.above[m].includes(below)) problems.push(`${fk}: ${m} over ${below}`);
    if ((m === 'balcony') && L === 1) problems.push(`${fk}: balcony on the ground`);
    if (m === 'balcony' && style === 'past' && !below) problems.push(`${fk}: balcony over nothing`);
    if (m === 'stair') {
      if (below !== 'plain') problems.push(`${fk}: stair over ${below}`);
      const foot = face(X - ux, L - 1, Z - uz, d);
      if (foot !== 'plain') problems.push(`${fk}: stair foot ${foot}`);
    }
    const right = face(X + ux, L, Z + uz, d);
    if (right) {
      if (F.apart.some(([p, q]) => (p === m && q === right) || (p === right && q === m))) problems.push(`${fk}: ${m} beside ${right}`);
      for (const [mm, other] of [[m, right], [right, m]]) if (F.along?.[mm] && !F.along[mm].includes(other)) problems.push(`${fk}: ${mm} runs into ${other}`);
    }
  }
  for (const c of b.corners) if (!S.corner.modules.includes(c.kind)) problems.push(`corner ${c.key}: ${c.kind}`);
  const R = S.roof;
  for (const [k, m] of Object.entries(b.roofs)) {
    const [x, l, z] = k.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const n = b.roofs[`${x + dx},${l},${z + dz}`];
      if (n && R.apart.some(([p, q]) => (p === m && q === n) || (p === n && q === m))) problems.push(`${k}: ${m} beside ${n}`);
    }
  }
  for (const m of R.oncePerBuilding) if (Object.values(b.roofs).filter((v) => v === m).length > 1) problems.push(`two ${m}`);
  if (style === 'past') for (const w of b.wings) {
    let chimneys = 0;
    for (let x = w.x0; x < w.x1; x++) for (let z = w.z0; z < w.z1; z++) if (b.roofs[`${x},${w.level},${z}`] === 'chimney') chimneys++;
    if (chimneys > 1 && b.wings.filter((o) => o.level === w.level).length === 1) problems.push(`wing ${w.key}: ${chimneys} chimneys`);
  }
  // Every cell's outside is dressed: each face open to the air has a module.
  for (const k of cells) {
    const [x, l, z] = k.split(',').map(Number);
    if (b.open.includes(k)) continue;
    for (const d of Object.keys(DIRS)) {
      const [dx, dz] = DIRS[d].d;
      if (!has(x + dx, l, z + dz) && !face(x, l, z, d)) problems.push(`${k},${d}: bare`);
    }
  }
  return problems;
}

test('every building of 1 to 30 random cells solves cleanly, has a door, and keeps the rules', () => {
  const r = rng(1234);
  for (const style of ['past', 'future']) for (let n = 1; n <= 30; n++) for (let rep = 0; rep < 4; rep++) {
    const cells = randomBuilding(n, r);
    const res = solve(cells, { style, seed: n * 31 + rep, ground: FLAT });
    for (const b of res.buildings) {
      assert.equal(b.stats.fallback, false, `${style} n=${n}: the collapse gave up`);
      assert.equal(b.stats.repaired, 0, `${style} n=${n}: a rule was left broken`);
      const problems = checkRules(b, style, new Set(b.cells));
      assert.deepEqual(problems, [], `${style} n=${n}: ${problems.join('; ')}`);
    }
  }
});

test('hanging rooms get an underside, a lone column is a round tower, a room between two is an arch', () => {
  const passage = [[0, 1, 0], [0, 2, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0]];
  const b = solve(passage, { style: 'past', seed: 1, ground: FLAT }).buildings[0];
  assert.equal(b.support['1,2,0'], 'hang');
  assert.equal(b.under['1,2,0'].kind, 'arch');
  const jut = [[0, 1, 0], [0, 2, 0], [1, 2, 0]];
  const j = solve(jut, { style: 'future', seed: 1, ground: FLAT }).buildings[0];
  assert.equal(j.under['1,2,0'].kind, 'jetty');
  assert.equal(j.under['1,2,0'].toward, 'w');
  const tower = [[0, 1, 0], [0, 2, 0], [0, 3, 0]];
  const t = solve(tower, { style: 'past', seed: 1, ground: FLAT }).buildings[0];
  assert.deepEqual(t.round, ['0,1,0', '0,2,0', '0,3,0']);
  assert.equal(t.corners.length, 0);
});

test('huts over the water stand on stilts, with a door onto their deck', () => {
  const WET = () => ({ min: -1, max: 0, wet: true });
  const huts = [[0, 1, 0], [1, 1, 0], [3, 1, 0]];
  const res = solve(huts, { style: 'past', seed: 3, ground: WET });
  for (const b of res.buildings) {
    for (const k of b.cells) assert.equal(b.support[k], 'stilts');
    assert.ok(Object.values(b.faces).includes('door'));
  }
});

test('two architectures side by side: separate buildings, closed where they meet, nothing else changes', () => {
  const FLAT2 = () => ({ min: 2.0, max: 2.2, wet: false });
  const village = {};
  for (let x = 0; x < 3; x++) for (let l = 1; l <= 2; l++) village[`${x},${l},0`] = 'v';
  const alone = solve(village, { seed: 5, ground: FLAT2 });
  const mixed = { ...village };
  for (let l = 1; l <= 3; l++) mixed[`3,${l},0`] = 's';
  const both = solve(mixed, { seed: 5, ground: FLAT2 });
  assert.equal(both.buildings.length, 2);
  const v = both.buildings.find((b) => b.style === 'past'), s = both.buildings.find((b) => b.style === 'future');
  assert.ok(v && s);
  // Where they meet, each closes its own side.
  for (const l of [1, 2]) { assert.equal(v.faces[`2,${l},0,e`], 'plain'); assert.equal(s.faces[`3,${l},0,w`], 'plain'); }
  // Every other face of the village is as it was without its solar neighbour.
  const v0 = alone.buildings[0];
  for (const [fk, m] of Object.entries(v0.faces)) if (!/^2,\d,0,e$/.test(fk)) assert.equal(v.faces[fk], m, fk);
  assert.equal(v.door, v0.door);
});
