// A sail's cloth: a grid of points over a triangle, stitched to its neighbours, pinned where the sail is held and
// pushed panel by panel by the wind the boat feels. Verlet, a few constraint passes, stepped in fixed slices of
// 1/60 s — so the cloth is the same at any frame rate.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { createCloth } from '../src/isle/cloth.js';

const NU = 4, NV = 3;
/** A 2 m by 3 m sheet hanging down, pinned along its luff edge (i = 0). */
const sail = () => {
  const rest = (u, v) => [u * 2, -v * 3, 0];
  const pinned = (i) => i === 0;
  const pinAt = (i, j, out) => { const [x, y, z] = rest(i / NU, j / NV); out[0] = x; out[1] = y; out[2] = z; };
  const c = createCloth(THREE, { nu: NU, nv: NV, rest, pinned, colour: () => ['#ffffff', '#eeeeee'] });
  return { c, pinAt, rest };
};
const pos = (c) => [...c.geometry.attributes.position.array];
const at = (c, i, j) => { const a = c.geometry.attributes.position.array, o = (i * (NV + 1) + j) * 3; return [a[o], a[o + 1], a[o + 2]]; };
const finite = (a) => a.every((v) => Number.isFinite(v));
/** Steps the cloth for `secs` with a steady wind, the clock running with it. */
const blow = (c, pinAt, { secs = 1, wind = [0, 0, 6], lift = 0.8, luff = 0.5, dt = 1 / 60, floor = null } = {}) => {
  let t = 0;
  for (let i = 0; i < Math.round(secs / dt); i++) { t += dt; c.step(dt, { wind, lift, luff, t, floor }, pinAt); }
};

test('a new sail stands at its rest shape, with normals and a bound', () => {
  const { c, pinAt, rest } = sail();
  assert.equal(c.points, (NU + 1) * (NV + 1), 'one point per grid crossing');
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) assert.deepEqual(at(c, i, j), rest(i / NU, j / NV));
  assert.ok(finite([...c.geometry.attributes.normal.array]), 'normals finite');
  c.step(1 / 60, { wind: [0, 0, 0], lift: 0, luff: 0, t: 0 }, pinAt);
  assert.ok(c.geometry.boundingSphere.radius > 1, 'a bound that covers the sheet');
});

test('the same wind gives the same cloth, twice over', () => {
  const run = () => { const { c, pinAt } = sail(); blow(c, pinAt, { secs: 1 }); return pos(c); };
  assert.deepEqual(run(), run());
});

test('a sail is nearly the same at any frame rate: fixed slices of 1/60 s, the normals refreshed per step', () => {
  const a = sail(); blow(a.c, a.pinAt, { secs: 1, dt: 1 / 60 });
  const b = sail(); blow(b.c, b.pinAt, { secs: 1, dt: 1 / 30 });
  const pa = pos(a.c), pb = pos(b.c);
  let worst = 0;
  for (let i = 0; i < pa.length; i++) worst = Math.max(worst, Math.abs(pa[i] - pb[i]));
  assert.ok(worst < 0.05, `60 Hz against 30 Hz: worst point ${worst.toFixed(4)} m apart`);
});

test('the pins never move, whatever the wind does', () => {
  const { c, pinAt, rest } = sail();
  blow(c, pinAt, { secs: 2, wind: [8, 2, 8], lift: 1, luff: 1 });
  for (let j = 0; j <= NV; j++) {
    const p = at(c, 0, j), r = rest(0, j / NV);
    assert.ok(Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]) < 1e-9, `the luff stays pinned at j=${j}`);
  }
});

test('in still air the sail sags a little under its own weight and stays whole', () => {
  const { c, pinAt } = sail();
  const before = pos(c);
  blow(c, pinAt, { secs: 1, wind: [0, 0, 0], lift: 0, luff: 0 });
  const after = pos(c);
  assert.ok(finite(after), 'every point finite');
  let moved = 0, sag = 0;
  for (let i = 1; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const o = (i * (NV + 1) + j) * 3;
    moved = Math.max(moved, Math.hypot(after[o] - before[o], after[o + 1] - before[o + 1], after[o + 2] - before[o + 2]));
    sag = Math.max(sag, before[o + 1] - after[o + 1]);
  }
  assert.ok(moved > 0.001, 'it sags, it does not hang frozen');
  assert.ok(moved < 0.5, `and the stitches hold it (${moved.toFixed(3)} m at most)`);
  assert.ok(sag > 0, 'down, not up');
});

test('the wind fills the sail downwind, whichever side it comes from', () => {
  const fill = (wind) => {
    const { c, pinAt } = sail();
    blow(c, pinAt, { secs: 1, wind, lift: 1, luff: 0 });
    let s = 0, n = 0;
    for (let i = 1; i <= NU; i++) for (let j = 0; j <= NV; j++) { s += at(c, i, j)[2]; n++; }
    return s / n;
  };
  assert.ok(fill([0, 0, 8]) > 0.1, 'a wind from behind bellies it out');
  assert.ok(fill([0, 0, -8]) < -0.1, 'and a wind from ahead bellies it the other way');
  const { c, pinAt } = sail();
  blow(c, pinAt, { secs: 1, wind: [0, 0, 8], lift: 1, luff: 0 });
  let s = 0, n = 0;
  for (let i = 1; i <= NU; i++) for (let j = 0; j <= NV; j++) { s += at(c, i, j)[2]; n++; }
  assert.ok(s / n > 0.1, 'the belly holds after a second');
});

test('a luffing sail ripples back from the luff', () => {
  const { c, pinAt } = sail();
  blow(c, pinAt, { secs: 1, wind: [0, 0, 3], lift: 0.2, luff: 1 });
  let lo = 9, hi = -9;
  for (let i = 1; i <= NU; i++) for (let j = 0; j <= NV; j++) { const z = at(c, i, j)[2]; lo = Math.min(lo, z); hi = Math.max(hi, z); }
  assert.ok(hi - lo > 0.02, `the cloth is not flat: it ripples (${(hi - lo).toFixed(3)} m across)`);
});

test('the floor holds: no point sinks below it', () => {
  const { c, pinAt } = sail();
  blow(c, pinAt, { secs: 1, wind: [0, 0, 6], lift: 0.8, luff: 0.5, floor: -2.5 });
  let low = 9;
  for (let i = 1; i <= NU; i++) for (let j = 0; j <= NV; j++) low = Math.min(low, at(c, i, j)[1]);
  assert.ok(low >= -2.5 - 1e-6, `lowest free point ${low.toFixed(3)} m, floor −2.5 m`);
});

test('reset puts every point back at its rest shape', () => {
  const { c, pinAt } = sail();
  const before = pos(c);
  blow(c, pinAt, { secs: 1, wind: [8, 0, 8], lift: 1, luff: 1 });
  assert.notDeepEqual(pos(c), before, 'the wind moved it');
  c.reset(pinAt);
  assert.deepEqual(pos(c), before, 'and reset puts it back');
});
