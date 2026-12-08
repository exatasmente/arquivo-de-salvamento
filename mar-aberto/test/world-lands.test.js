// The world drawn by blocks: the great lands' tiled ground follows the rules' terrain (one ground where lands overlap),
// is drawn the shorter way round the seam, and is freed when the eye has gone; the ice thickens towards the edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { useSea, islands, terrainY, WORLD, ICE } from '../src/world/island.js';
import { createLands, tiled, tileOf, lodAt, lodsOf, TILE } from '../src/isle/lands.js';
import { iceCover } from '../src/isle/ice.js';

const kit = { T: THREE, dual: () => new THREE.MeshBasicMaterial() };
const scene = new THREE.Scene();

test('a tile index wraps round the world and stops at the poles', () => {
  const n = WORLD.w / TILE;
  assert.deepEqual(tileOf(-WORLD.w / 2 + 1, 0)[0], 0);
  assert.equal(tileOf(WORLD.w / 2 - 1, 0)[0], n - 1);
  assert.equal(tileOf(WORLD.w / 2 + 1, 0)[0], 0);
  assert.equal(tileOf(0, -1e6)[1], 0);
  assert.equal(tileOf(0, 1e6)[1], WORLD.h / TILE - 1);
  const L = lodsOf(false);
  assert.equal(lodAt(L, 0), 0); assert.equal(lodAt(L, L.at(-1).d + 1), -1);
  for (let i = 1; i < L.length; i++) assert.ok(L[i].d > L[i - 1].d && L[i].n <= L[i - 1].n);
});

test('the ground of a continent is the rules\' terrain, one surface where its lands overlap', () => {
  useSea(7);
  const land = islands().find((i) => i.continent === 0);
  const lands = createLands(kit, scene, { quality: 'alta' });
  const e = { x: land.x, y: 0, z: land.z };
  for (let k = 0; k < 400 && (k === 0 || lands.pending); k++) lands.update(e, 50);
  assert.ok(lands.count > 20, `tiles alive ${lands.count}`);
  // every vertex of the finest tiles stands where terrainY says (the highest land there), the skirts aside
  let checked = 0, worst = 0;
  for (const t of lands.tiles.values()) {
    if (!t.mesh || t.lod !== 0) continue;
    const p = t.mesh.geometry.attributes.position, n = 65 * 65;
    for (let v = 0; v < n; v += 97) {
      const x = t.mesh.position.x + p.getX(v), z = t.mesh.position.z + p.getZ(v), y = p.getY(v), want = Math.max(terrainY(x, z), -14);
      if (want < -9) continue;
      worst = Math.max(worst, Math.abs(y - want)); checked++;
    }
  }
  assert.ok(checked > 100, `checked ${checked}`);
  assert.ok(worst < 0.05, `worst ${worst}`);
  // sailing away frees them: nothing of the continent is left a world away
  lands.update({ x: land.x + WORLD.w / 2, y: 0, z: 0 }, 50);
  for (const t of lands.tiles.values()) if (t.mesh) assert.ok(Math.abs(t.mesh.position.x - (land.x + WORLD.w / 2)) < 6000);
  assert.ok(lands.tiles.size < 2000);
  lands.dispose();
});

test('across the seam a land is drawn the shorter way round from the eye', () => {
  useSea(7);
  const land = islands().filter(tiled).sort((a, b) => Math.abs(b.x) - Math.abs(a.x))[0];
  const lands = createLands(kit, scene, { quality: 'celular' });
  // the eye on the far side of the seam from that land, a little way off it
  const side = Math.sign(land.x), e = { x: -side * (WORLD.w / 2 - 180), y: 0, z: land.z };
  for (let k = 0; k < 200; k++) lands.update(e, 50);
  assert.ok(lands.count > 0);
  for (const t of lands.tiles.values()) if (t.mesh) assert.ok(Math.abs(t.mesh.position.x + TILE / 2 - e.x) < 4500, `${t.mesh.position.x} vs ${e.x}`);
  lands.dispose();
});

test('the ice: open water, then more and more of it towards the edge, the pack at the edge', () => {
  assert.equal(iceCover(0), 0);
  assert.equal(iceCover(9000), 0);
  let last = 0;
  for (let z = 9300; z <= ICE + 100; z += 50) { const c = iceCover(z); assert.ok(c >= last); last = c; }
  assert.ok(iceCover(ICE) > 0.9);
  assert.equal(iceCover(-ICE - 100), iceCover(ICE + 100));
});
