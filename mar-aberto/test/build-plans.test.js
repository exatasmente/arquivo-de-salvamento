// The yard's ready ships (src/world/plans.js): every plan launches, solves with nothing listed against it, has its
// panel, windlass and hatch, and the deck and every room can be walked to from the wheel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANS, PLAN_BY_ID } from '../src/world/plans.js';
import { flaw, shipOf, STARTER } from '../src/world/ship.js';
import { solveShip, shipIssues, drawShip, shipNav } from '../src/build/ship/index.js';

const SEEDS = [0, 7, 1234];

test('the book: the first boat first, smallest to greatest, distinct', () => {
  assert.equal(PLANS[0].id, 'saveiro');
  assert.equal(PLANS[0].design, STARTER);
  assert.ok(PLANS.length >= 8 && PLANS.length <= 10);
  const size = PLANS.map((p) => Object.keys(p.design.cells).length);
  for (let k = 1; k < size.length; k++) assert.ok(size[k] > size[k - 1], `${PLANS[k].id} after a bigger one`);
  assert.equal(new Set(PLANS.map((p) => p.id)).size, PLANS.length);
  for (const p of PLANS) {
    assert.equal(PLAN_BY_ID[p.id], p);
    assert.ok(p.name && p.about, p.id);
  }
});

for (const p of PLANS) {
  test(`plan ${p.id}: launches, solves clean, its fittings and its decks reached`, () => {
    assert.equal(flaw(p.design), null);
    assert.ok(shipOf(p.design).draft <= 3.4);
    for (const seed of SEEDS) {
      assert.deepEqual(shipIssues(p.design, { seed }), [], `seed ${seed}`);
      const sol = solveShip(p.design, { seed });
      const r = drawShip(p.design, sol, { low: true });
      const kinds = new Set(r.fittings.map((f) => f.kind));
      for (const k of ['wheel', 'panel', 'binnacle', 'windlass', 'hatch']) assert.ok(kinds.has(k), `seed ${seed}: no ${k}`);
      // the open deck: nearly all of it walked to from the wheel (the bow's tip, under the pulpit, may not be)
      const L = r.lines, nav = shipNav(p.design, sol, { lines: L, anchors: r.anchors });
      const reach = nav.reach(r.fittings.find((f) => f.kind === 'wheel').stand);
      let free = 0, got = 0;
      for (let z = L.zBow + 0.3; z < L.zStern - 0.2; z += 0.2) {
        const half = L.deckHalf(z);
        for (let x = -half + 0.3; x < half - 0.3; x += 0.2) {
          const b = nav.land(x, z, L.deckY(z) + L.camberAt(z, x) + 0.1);
          if (!b || b.area.kind !== 'deck') continue;
          const c = reach.cell(nav.areas.indexOf(b.area), b.x, b.z);
          if (c) { free++; if (c === 2) got++; }
        }
      }
      assert.ok(got / free > 0.95, `seed ${seed}: deck reached ${got}/${free}`);
      // every engine drawn in an engine room
      const engines = nav.areas.filter((a) => a.kind === 'room' && a.room.use === 'engine').flatMap((a) => a.room.furniture.filter((f) => f.kind === 'engine' || f.kind === 'engineLow'));
      assert.equal(engines.length, shipOf(p.design).engines, `seed ${seed}: engines drawn`);
    }
  });
}

/**
 * On foot as the game walks (its ship's `walk` is nav.step): every place the feet get to from where one boards, by
 * steps of 0.15 m in eight directions and nothing else. The wheel must be among them, and the way back.
 */
function walkTo(nav, from, goal) {
  const key = (q) => `${Math.round(q[0] / 0.15)},${Math.round(q[2] / 0.15)},${Math.round(q[1] / 0.25)}`;
  const seen = new Set([key(from)]), todo = [from];
  let best = from, bd = Infinity;
  for (let h = 0; h < todo.length; h++) {
    const q = todo[h], d = Math.hypot(q[0] - goal[0], q[2] - goal[2]) + 2 * Math.abs(q[1] - goal[1]);
    if (d < bd) { bd = d; best = q; }
    if (Math.hypot(q[0] - goal[0], q[2] - goal[2]) < 0.5 && Math.abs(q[1] - goal[1]) < 0.3) return { ok: true, at: q };
    for (let k = 0; k < 8; k++) {
      const r = nav.step(q, [q[0] + Math.cos((k * Math.PI) / 4) * 0.15, q[1], q[2] + Math.sin((k * Math.PI) / 4) * 0.15]);
      if (r.off) continue;
      const kk = key(r);
      if (!seen.has(kk)) { seen.add(kk); todo.push([r[0], r[1], r[2]]); }
    }
  }
  return { ok: false, at: best, where: nav.inside(best) };
}
for (const p of PLANS) {
  test(`plan ${p.id}: from where one boards to the wheel and back, stepping as the game does`, () => {
    const sol = solveShip(p.design, { seed: 7 }), r = drawShip(p.design, sol, { low: true });
    const L = r.lines, nav = shipNav(p.design, sol, { lines: L, anchors: r.anchors });
    const wheel = r.fittings.find((f) => f.kind === 'wheel').stand;
    for (const [bx, bz] of r.anchors.boarding) {
      const y = nav.stand(bx, bz, L.deckY(bz));
      assert.ok(y !== null, `${p.id}: no deck where one boards (${bx}, ${bz})`);
      const board = [bx, y, bz], up = walkTo(nav, board, wheel);
      assert.ok(up.ok, `${p.id}: the feet stop at ${up.at.map((v) => v.toFixed(2))} ${JSON.stringify(up.where)}, short of the wheel`);
      const down = walkTo(nav, up.at, board);
      assert.ok(down.ok, `${p.id}: from the wheel the feet stop at ${down.at.map((v) => v.toFixed(2))} ${JSON.stringify(down.where)}`);
    }
  });
}
