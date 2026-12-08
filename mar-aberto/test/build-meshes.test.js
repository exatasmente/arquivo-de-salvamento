// The meshes: a click redraws only the building it touched, in few draws; the ghost draws architecture; the
// columns a person walks through under a room are walkable.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.js';
import { createBuildings, createGhost } from '../src/build/index.js';

const FLAT = () => ({ min: 0, max: 0, wet: false });
const kit = { mat: (c) => new T.MeshLambertMaterial({ color: c }), shadow() {}, outline() {} };
const box = (x0, z0, w, d, h, lift = 0, out = {}) => { for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) for (let l = 1 + lift; l < 1 + lift + h; l++) out[`${x},${l},${z}`] = 1; return out; };

test('a click redraws only the building it touched, and a click only books the work', () => {
  for (const style of ['past', 'future']) {
    const b = createBuildings(T, kit, { style, seed: 3, ground: FLAT });
    const cells = box(0, 0, 4, 3, 2);
    box(20, 0, 3, 3, 2, 0, cells);
    box(40, 0, 2, 2, 3, 0, cells);
    b.set(cells);
    let s = b.flush();
    assert.equal(s.buildings, 3);
    assert.equal(s.built, 3);
    s = b.set({ ...cells, '20,3,0': 1 });
    assert.ok(b.busy(), 'the click left the work for later');
    s = b.flush();
    assert.equal(s.built, 4, 'one building redrawn');
    assert.ok(!b.busy());
    assert.ok(s.draws <= 3 * 30, `${s.draws} draws`);   // one draw per material per chunk (three chunks here)
    assert.ok(s.triangles > 1000);
    // Done a little per frame, the same work ends the same way.
    b.set(cells);
    for (let i = 0; i < 200 && b.busy(); i++) b.update(i / 60, { budget: 2 });
    assert.ok(!b.busy());
  }
});

test('insides are drawn near the eye and dropped far from it', () => {
  const b = createBuildings(T, kit, { style: 'past', seed: 3, ground: FLAT });
  b.set(box(0, 0, 3, 2, 2), { now: true });
  const outside = b.group.children.length;
  b.flush({ eye: [3, 4, 2] });
  assert.ok(b.group.children.some((g) => g.name.startsWith('inside')), 'an inside near the eye');
  b.update(10, { eye: [300, 4, 300] });
  b.flush();
  assert.ok(!b.group.children.some((g) => g.name.startsWith('inside')), 'dropped far away');
  assert.ok(b.group.children.length >= outside - 1);
});

test('a passage, an arcade or stilts are walkable; a wall is not', () => {
  const b = createBuildings(T, kit, { style: 'past', seed: 1, ground: FLAT });
  const cells = box(0, 0, 1, 1, 2);
  box(2, 0, 1, 1, 2, 0, cells);
  box(1, 0, 1, 1, 1, 1, cells);
  b.set(cells, { now: true });
  assert.equal(b.walkable(1, 0), true);
  assert.equal(b.walkable(0, 0), false);
  assert.equal(b.walkable(9, 9), false);
  assert.equal(b.taken(1, 0), true);
});

test('the ghost draws the architecture the cells would become, not a box', () => {
  const g = createGhost(T, kit, { style: 'past', seed: 1, ground: FLAT });
  g.show([[0, 2, 0]], true, { around: box(0, 0, 2, 1, 1) });
  const mesh = g.group.children.find((o) => o.isMesh);
  assert.ok(mesh, 'a mesh');
  const tris = mesh.geometry.attributes.position.count / 3;
  assert.ok(tris > 100, `${tris} triangles`);
  g.show([], true);
  assert.equal(g.group.visible, false);
});
