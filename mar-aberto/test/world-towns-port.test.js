// The port as a port: its stone quay, its own yard, and the town a saved sea opens with.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, readIsland } from '../src/world/rules.js';
import { islands, terrainY, depthAt } from '../src/world/island.js';
import { QUAY, LEVELS, townOf, quayOf, portYard, tavernOf, portIds } from '../src/world/trade.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = (id = 'abcdefgh') => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); return s; };
const at = (s, id, level) => { s.ports[id] = { wealth: 0, level, stock: {}, at: null }; return s; };

test('a port has a stone quay from a povoado, longer as it grows, along the shore beside its pier', () => {
  const s = sea();
  let seen = 0;
  for (const id of portIds(s).slice(0, 12)) {
    let last = 0;
    for (let level = 1; level <= 5; level++) {
      at(s, id, level);
      const q = quayOf(s, id), lv = townOf(s, id).level;
      if (lv < 2) { assert.equal(q, null, `${id} level ${lv}: no quay`); continue; }
      if (!q) continue;
      seen++;
      assert.deepEqual(Object.keys(q).sort(), ['a', 'b', 'length', 'level', 'out', 'pts'].sort());
      assert.equal(q.level, lv);
      assert.ok(Math.abs(Math.hypot(...q.out) - 1) < 1e-6, 'out is a unit vector');
      assert.ok(q.length <= QUAY[lv] + 1e-6 && q.length >= last, `${id} level ${lv}: ${q.length} m, no shorter than before`);
      assert.ok(q.pts.length >= 2);
      // its face is the shore: dry a few metres in, the sea a few metres out
      for (const [x, z] of q.pts) {
        assert.ok(terrainY(x - q.out[0] * 4, z - q.out[1] * 4) > 0.3, `${id}: the quay stands on land`);
        assert.ok(terrainY(x + q.out[0] * 5, z + q.out[1] * 5) < 0.4, `${id}: and faces the water`);
      }
      assert.deepEqual(townOf(s, id).quay, q);
      last = q.length;
    }
    delete s.ports[id];
  }
  assert.ok(seen > 8, `quays seen: ${seen}`);
});

test('a cidade and a porto grande with room have a yard of their own: on the shore, its slip down into deep water', () => {
  const s = sea();
  let yards = 0;
  for (const id of portIds(s).slice(0, 16)) {
    for (const level of [3, 4, 5]) {
      at(s, id, level);
      const Y = portYard(s, id), lv = townOf(s, id).level;
      if (lv < 4) { assert.equal(Y, null, `${id} level ${lv}: no yard yet`); continue; }
      if (!Y) continue;
      yards++;
      assert.deepEqual(Object.keys(Y).sort(), ['x', 'yaw', 'z']);
      const f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], p = (a) => [Y.x + f[0] * a, Y.z + f[1] * a];
      assert.ok(terrainY(...p(-4)) > 0.2, `${id}: the slip's head is on land`);
      assert.ok(depthAt(...p(40)) > 2.5, `${id}: and its foot is in water a ship floats in (${depthAt(...p(40))})`);
      // no house on its slip or in its shed
      for (const l of townOf(s, id).lots) for (const c of l.cells) {
        const x = (c[0] + 0.5) * 2 - Y.x, z = (c[2] + 0.5) * 2 - Y.z, along = x * f[0] + z * f[1], across = x * -f[1] + z * f[0];
        assert.ok(!(along > -10 && along < 40 && across > -14 && across < 6.5), `${id}: lot ${l.id} on the yard (${along.toFixed(1)}, ${across.toFixed(1)})`);
      }
    }
    delete s.ports[id];
  }
  assert.ok(yards > 3, `yards: ${yards}`);
});

test('every town from a povoado has a tavern; a saved sea whose port has grown opens with the same houses standing', () => {
  let s = sea();
  const id = portIds(s).find((i) => islands()[i].r >= 120);
  at(s, id, 2);
  const small = townOf(s, id);
  assert.ok(tavernOf(s, id), 'a tavern at a povoado');
  at(s, id, 5);
  const big = townOf(s, id);
  assert.ok(big.lots.length > small.lots.length && big.lots.length <= LEVELS[5].houses);
  // the sea saved and read back, as the server does
  const back = readIsland(JSON.parse(JSON.stringify(s)));
  const again = townOf(back, id);
  assert.deepEqual(again.lots.map((l) => l.id), big.lots.map((l) => l.id));
  const was = new Map(small.lots.map((l) => [l.id, l]));
  for (const l of again.lots.filter((q) => was.has(q.id))) assert.deepEqual(l, was.get(l.id), `lot ${l.id} stood and is the same house`);
  assert.equal(again.lots.filter((q) => was.has(q.id)).length, small.lots.length, 'every house that stood still stands');
});
