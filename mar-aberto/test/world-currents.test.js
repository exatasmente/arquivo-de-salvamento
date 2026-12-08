// The ocean currents: a field of the whole world, made from the sea's seed, the place and the time —
// west at the equator, east in the middle latitudes, turning back on itself in great gyres — that carries
// a boat over the ground on top of its way through the water, sail or no sail, wind or none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, useSea, currentAt } from '../src/world/island.js';
import { farCurrent } from '../src/world/climate.js';
import { step, moored, BOAT, DINGHY, afloat } from '../src/world/sail.js';

const meanU = (z, t = 1000) => {
  let s = 0, n = 0;
  for (let x = -20000; x <= 20000; x += 1000) { s += currentAt(x, z, t)[0]; n++; }
  return s / n;
};
const drift = (make, current, secs = 60) => {
  useSea(5);
  let b = moored(900, 900, 0);
  assert.ok(afloat(b.x, b.z, make), 'open water to drift in');
  return step(b, { sail: 0, wheel: 0, oars: 0 }, [0, 0], secs, make, current);
};

test('the current is deterministic from the seed, the place and the time, and another seed another', () => {
  useSea(5);
  const a = currentAt(1234, -567, 999), b = currentAt(1234, -567, 999);
  assert.deepEqual(a, b, 'the same sea, place and time: the same water');
  assert.ok(a.every(Number.isFinite));
  useSea(6);
  const c = currentAt(1234, -567, 999);
  assert.notDeepEqual(a, c, 'another seed: another current');
  assert.notDeepEqual(a, currentAt(1234, -567, 999 + 3600), 'an hour later the water has moved on');
  assert.ok(Math.hypot(a[0] - currentAt(1234, -567, 999 + 3600)[0], a[1] - currentAt(1234, -567, 999 + 3600)[1]) < 0.5,
    'but slowly: it does not jump in an hour');
  // The field itself, seed phases aside, is deterministic too.
  assert.deepEqual(farCurrent(0.5, 1.5, 1234, 567, 999), farCurrent(0.5, 1.5, 1234, 567, 999));
});

test('the current goes round the world without a seam, and is a slow water, never a torrent', () => {
  useSea(5);
  for (const t of [100, 5000, 90000]) {
    const a = currentAt(20479.9, 2000, t), b = currentAt(-20479.9, 2000, t);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01, `no jump over the seam at t=${t}`);
    assert.deepEqual(currentAt(1000, 2000, t), currentAt(1000 + WORLD.w, 2000, t), 'one place, east or west of the seam');
  }
  let fastest = 0, total = 0, n = 0;
  for (let x = -20000; x < 20000; x += 1000) for (let z = -9000; z < 9000; z += 1000) {
    const sp = Math.hypot(...currentAt(x, z, 1000));
    assert.ok(sp >= 0 && sp <= 0.9, `a current of ${sp.toFixed(2)} m/s at ${x}, ${z}`);
    fastest = Math.max(fastest, sp); total += sp; n++;
  }
  assert.ok(fastest > 0.3, `somewhere the water runs (${fastest.toFixed(2)} m/s)`);
  assert.ok(total / n > 0.15, `and on the whole sea it moves (mean ${(total / n).toFixed(2)} m/s)`);
});

test('the bands run as the wind drives them: west at the equator, east in the middle latitudes', () => {
  useSea(5);
  const eq = meanU(300), north = meanU(3400), south = meanU(-3400);
  assert.ok(eq < -0.2, `at the equator the water runs west (mean ${eq.toFixed(2)} m/s)`);
  assert.ok(north > 0.2, `a third of the way north it runs east (mean ${north.toFixed(2)} m/s)`);
  assert.ok(south > 0.2, `and a third of the way south it runs east too (mean ${south.toFixed(2)} m/s)`);
  // The same bands in another sea.
  useSea(99);
  assert.ok(meanU(300) < -0.2 && meanU(3400) > 0.2, 'in sea 99 as well');
});

test('the bands close into gyres: the water turns back on itself, north on one side and south on the other', () => {
  useSea(5);
  // In the subtropics the north-south flow changes sign as one sails east: the side of a gyre one is on.
  const vs = [];
  for (let x = -20000; x <= 20000; x += 500) vs.push(currentAt(x, 1700, 1000)[1]);
  assert.ok(Math.max(...vs) > 0.1 && Math.min(...vs) < -0.1,
    `the meridional flow turns both ways (${Math.min(...vs).toFixed(2)} to ${Math.max(...vs).toFixed(2)} m/s)`);
  // The field turns: its curl is nowhere near zero on the whole.
  const h = 50, curlAt = (x, z) => {
    const dvdx = (currentAt(x + h, z, 1000)[1] - currentAt(x - h, z, 1000)[1]) / (2 * h);
    const dudy = (currentAt(x, z + h, 1000)[0] - currentAt(x, z - h, 1000)[0]) / (2 * h);
    return dvdx - dudy;
  };
  let turning = 0, n = 0;
  for (let x = -15000; x < 15000; x += 3000) for (let z = -6000; z < 6000; z += 3000) { turning += Math.abs(curlAt(x, z)); n++; }
  assert.ok(turning / n > 1e-4, `the water goes round (mean |curl| ${(turning / n).toExponential(1)} /s)`);
});

test('a boat with no wind and no sail still drifts with the water, at the water’s own speed', () => {
  const b = drift(BOAT, [-0.5, 0.2]);
  assert.ok(Math.abs((b.x - 900) - (-0.5 * 60)) < 1, `west with the current (${(b.x - 900).toFixed(1)} m in a minute)`);
  assert.ok(Math.abs((b.z - 900) - (0.2 * 60)) < 1, `and south with it (${(b.z - 900).toFixed(1)} m)`);
  // It is carried, not sailed: its way through the water is nil, its speed over the ground is the current's.
  assert.ok(Math.abs(b.u) < 0.05 && Math.abs(b.w) < 0.05, `no way through the water (u ${b.u.toFixed(3)}, w ${b.w.toFixed(3)})`);
  assert.ok(Math.abs(b.v - Math.hypot(0.5, 0.2)) < 0.05, `speed over the ground is the current's (${b.v.toFixed(2)} m/s)`);
  // With no current at all, the same boat lies where it was.
  const s = drift(BOAT, [0, 0]);
  assert.ok(Math.hypot(s.x - 900, s.z - 900) < 0.01, 'no current, no wind: it stays');
});

test('the dinghy drifts with the water too, and a current does not change a boat’s way through the water', () => {
  const d = drift(DINGHY, [-0.5, 0.2]);
  assert.ok(Math.abs((d.x - 900) - (-0.5 * 60)) < 1 && Math.abs((d.z - 900) - (0.2 * 60)) < 1,
    `the dinghy is carried as far (${(d.x - 900).toFixed(1)}, ${(d.z - 900).toFixed(1)} m)`);
  // Under sail, the current is on top of the sailing, not in it: the boat's way through the water is the
  // sail's doing, and its ground track is that way plus the current.
  useSea(5);
  const sail = (current) => {
    let b = moored(900, 900, -Math.PI / 2);
    for (let i = 0; i < 600; i++) b = step(b, { sail: 1, sheet: null, wheel: 0 }, [0, 7], 0.1, BOAT, current);
    return b;
  };
  const still = sail([0, 0]), carried = sail([-0.5, 0]);
  assert.ok(Math.abs(carried.u - still.u) < 0.35, `its way through the water is the sail's (${still.u.toFixed(2)} against ${carried.u.toFixed(2)} m/s)`);
  assert.ok(carried.x < still.x - 20, `but over the ground the west current has held it back (${still.x.toFixed(0)} against ${carried.x.toFixed(0)} m)`);
  assert.ok(Math.abs(carried.v - (still.v - 0.5)) < 0.35, 'its speed over the ground is its way less the current');
});

test('the current at the boat is the sea’s own, in the open sea and in the home waters', () => {
  useSea(5);
  for (const [x, z] of [[0, 0], [900, 900], [-1400, 1400], [9000, 3000], [-19000, -7000]]) {
    const c = currentAt(x, z, 4321);
    assert.ok(c.every(Number.isFinite) && Math.hypot(...c) <= 0.9, `a current at ${x}, ${z}`);
  }
  assert.deepEqual(currentAt(0, 300, 1000), farCurrent((5 % 6283) / 1000, ((5 >>> 7) % 6283) / 1000, 0, 300, 1000),
    'currentAt is the far field, read through the sea’s seed');
});
