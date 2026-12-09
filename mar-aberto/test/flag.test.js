// A flag on a pole: a cloth whose free end streams downwind and ripples, CPU animated. The piers, the lookout and
// the camps fly one, and the boats and ships fly pennants — all of them updated with the wind the place feels.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { createFlag } from '../src/isle/places.js';

const kit = {
  T: THREE,
  paint() {},
  make: () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
};
const flag = (opts) => createFlag(kit, { w: 1.2, h: 0.7, nu: 10, nv: 3, ...opts });
const pos = (f) => [...f.mesh.geometry.attributes.position.array];
/** The free end's middle (i = nu, j = nv / 2), and the mean height of the free column. */
const freeY = (f) => {
  const a = f.mesh.geometry.attributes.position.array, nv = 3, nu = 10;
  let s = 0;
  for (let j = 0; j <= nv; j++) s += a[(nu * (nv + 1) + j) * 3 + 1];
  return s / (nv + 1);
};

test('a flag points downwind, turning to follow the wind', () => {
  const f = flag();
  for (let i = 0; i < 300; i++) f.update(i / 60, [0, 5]);
  // the wind blows +y in the flag's plane: the cloth turns to atan2(−5, 0) = −π/2
  assert.ok(Math.abs(f.group.rotation.y + Math.PI / 2) < 0.05, `turned to ${f.group.rotation.y.toFixed(2)} rad`);
  for (let i = 0; i < 300; i++) f.update(5 + i / 60, [5, 0]);
  assert.ok(Math.abs(f.group.rotation.y) < 0.05, `and back to ${f.group.rotation.y.toFixed(2)} rad`);
});

test('in a calm the free end droops; in a breeze it flies', () => {
  const calm = flag();
  for (let i = 0; i < 120; i++) calm.update(i / 60, [0.2, 0]);
  const breeze = flag();
  for (let i = 0; i < 120; i++) breeze.update(i / 60, [8, 0]);
  assert.ok(freeY(breeze) > freeY(calm) + 0.05,
    `the free end flies at ${freeY(breeze).toFixed(2)} m, droops at ${freeY(calm).toFixed(2)} m`);
});

test('the cloth ripples: it is not the same shape from one moment to the next', () => {
  const f = flag();
  f.update(0, [6, 0]);
  const a = pos(f);
  f.update(0.5, [6, 0]);
  const b = pos(f);
  let moved = 0;
  for (let i = 0; i < a.length; i++) moved = Math.max(moved, Math.abs(a[i] - b[i]));
  assert.ok(moved > 0.001, 'the wave runs along the cloth');
  assert.deepEqual(pos(flag()), pos(flag()), 'but the same wind and time give the same cloth');
});

test('a pennant tapers to a point at its free end', () => {
  const f = flag({ pennant: true, w: 1.2, h: 0.28, nu: 10, nv: 1 });
  f.update(0, [5, 0]);
  const a = f.mesh.geometry.attributes.position.array;
  const yAt = (i, j) => a[(i * 2 + j) * 3 + 1];
  assert.ok(Math.abs(yAt(10, 0) - yAt(10, 1)) < 1e-6, 'the tip has no height left');
  assert.ok(Math.abs(Math.abs(yAt(0, 0) - yAt(0, 1)) - 0.28) < 1e-6, 'while the hoist keeps its full height');
});
