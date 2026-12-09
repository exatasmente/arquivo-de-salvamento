// What grows on an island leans with the wind: the kit's sway shader bends every crown and frond downwind by
// its height, and the wind itself (`uWind`) is the real wind the world feels, updated every frame. The low cover —
// the grass, the flowers, the reeds and the dune grass — is short, so it is given some height to lean with; the
// rocks and the stepping stones stay put.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { useSea } from '../src/world/island.js';
import { createKit } from '../src/isle/kit.js';
import { floraOf } from '../src/isle/flora.js';

const kit = createKit(THREE);
const L = {
  kind: 'prado', bend: 0.3,
  nodes: [
    { id: 'n1', kind: 'tree', x: 5, z: 8, s: 1, v: 2 },
    { id: 'n2', kind: 'tree', x: -6, z: 12, s: 1.2, v: 7 },
    { id: 'n3', kind: 'palm', x: 10, z: -4, s: 1, v: 1 },
    { id: 'n4', kind: 'bush', x: -3, z: -8, s: 1, v: 3 },
  ],
  rocks: [{ x: 15, z: 15, y: 0, s: 1, h: 0.72, rx: 0.2, ry: 0.5, rz: 0.1 }],
  stones: [{ x: 2, y: 0, z: 3, s: 1, r: 0.4 }],
  tufts: [{ x: 1, y: 0, z: 1, s: 1, r: 0.3 }, { x: -2, y: 0, z: 5, s: 1.2, r: 1.1 }],
  flowers: [{ x: 3, y: 0, z: -2, s: 1, leaf: 'A' }],
  reeds: [[4, 0, 6, 1, 0.5]],
  dunes: [[-5, 0, -6, 1, 0.9]],
};
/** Runs a flora generator to the end and gives what it returns. */
const build = (layout) => { const gen = floraOf(kit, layout); let r; do { r = gen.next(); } while (!r.done); return r.value; };
const swayOf = (mesh) => mesh?.material?.defines?.KIT_SWAY;

test('the same island grows the same flora, twice over', () => {
  useSea(7);
  const a = build(L), b = build(L);
  assert.deepEqual(Object.keys(a.meshes).sort(), Object.keys(b.meshes).sort());
  for (const k of Object.keys(a.meshes)) {
    assert.deepEqual([...a.meshes[k].instanceMatrix.array], [...b.meshes[k].instanceMatrix.array], `${k} stands in the same place`);
  }
  assert.deepEqual(a.counts, { nodes: 4, rocks: 1, stones: 1, tufts: 2, flowers: 1 });
  a.dispose(); b.dispose();
});

test('the crowns and fronds lean with the wind, and so does the low cover', () => {
  useSea(7);
  const F = build(L);
  assert.ok(swayOf(F.meshes.round) !== undefined, 'a tree crown carries the sway');
  assert.ok(swayOf(F.meshes.palmFronds) !== undefined, 'a palm frond carries the sway');
  assert.ok(swayOf(F.meshes.bush) !== undefined, 'a bush carries the sway');
  for (const k of ['tuft', 'flower', 'reed', 'dune']) {
    assert.ok(swayOf(F.meshes[k]) !== undefined, `${k} leans with the wind too`);
  }
  F.dispose();
});

test('what should not lean does not: the rocks and the stepping stones', () => {
  useSea(7);
  const F = build(L);
  assert.equal(swayOf(F.meshes.shoreRock), undefined, 'a shore rock stands still');
  assert.equal(swayOf(F.meshes.stone), undefined, 'a stepping stone stands still');
  F.dispose();
});
