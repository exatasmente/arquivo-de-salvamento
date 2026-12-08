// Furniture below deck stops the feet: walking anywhere in small steps, from the foot and the top of every stair and
// ladder, every door and the middle of every room, a walker's middle never comes nearer than its radius (less a
// little) to a bunk, a settee, a table, the engine or the cargo; and nav.clear says no inside any of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveShip, drawShip, shipNav } from '../src/build/ship/index.js';
import { STARTER } from '../src/world/ship.js';

function build(stations, cabins = [], parts = []) {
  const cells = {};
  stations.forEach(([w, h], i) => { const j0 = -Math.floor(w / 2); for (let j = j0; j < j0 + w; j++) for (let l = 0; l < h; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [i, l, w, j0 = -Math.floor(w / 2)] of cabins) for (let j = j0; j < j0 + w; j++) cells[`${i},${l},${j}`] = 'c';
  return { cells, parts: parts.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}
const DESIGNS = {
  starter: () => structuredClone(STARTER),
  schooner: () => build([[2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [[3, 2, 1, 0], [4, 2, 1, 0]], [['helm', 1, 1], ['mast', 8, 1], ['mast', 5, 1], ['engine', 3, 0], ['davit', 0, 1]]),
  trader: () => build([[3, 3], [4, 3], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [[1, 3, 2]], [['helm', 1, 3, 0], ['mast', 6, 1], ['engine', 3, 0], ['davit', 3, 1, 1]]),
};

test('furniture below deck stops the feet', () => {
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [name, make] of Object.entries(DESIGNS)) for (const seed of [0, 3, 7]) {
    const d = make(), sol = solveShip(d, { seed }), r = drawShip(d, sol, { low: true, part: 'exterior' });
    const nav = shipNav(d, sol, { lines: r.lines, anchors: r.anchors }), R = nav.radius;
    const rooms = new Map(nav.plan.rooms.map((q) => [q.id, q]));
    assert.ok(nav.furniture.length > 0 || name === 'starter', `${name}: some furniture`);
    for (const f of nav.furniture) assert.equal(nav.clear((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, rooms.get(f.room).y), false, `${name} ${seed}: clear inside a ${f.kind}`);
    const starts = [];
    for (const p of nav.plan.ramps) starts.push([p.x, p.yBot, p.zBot], [p.x, p.yTop, p.zTop]);
    for (const q of nav.plan.doors) starts.push([q.x ?? 0, q.y, q.z]);
    for (const q of nav.plan.rooms) if (!q.void) starts.push([0, q.y, (q.z0 + q.z1) / 2]);
    for (const st of starts) {
      const b = nav.land(st[0], st[2], st[1]);
      if (!b) continue;
      let feet = [b.x, b.y, b.z], a = rnd() * 6.3;
      for (let k = 0; k < 300; k++) {
        if (rnd() < 0.05) a = rnd() * 6.3;
        feet = nav.step(feet, [feet[0] + Math.cos(a) * 0.05, feet[1], feet[2] + Math.sin(a) * 0.05]);
        for (const f of nav.furniture) {
          const m = R - 0.04;
          if (Math.abs(feet[1] - rooms.get(f.room).y) < 0.3) assert.ok(!(feet[0] > f.x0 - m && feet[0] < f.x1 + m && feet[2] > f.z0 - m && feet[2] < f.z1 + m), `${name} ${seed}: feet in a ${f.kind} at ${feet.map((v) => v.toFixed(2))}`);
        }
      }
    }
  }
});
