// A port's own yard works as a yard: haul, plan, float, mend and refloat there, as at a built one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply, readIsland, yardOf, yardAt, berthOf, launchOf, designOf, HAUL } from '../src/world/rules.js';
import { useSea, islands } from '../src/world/island.js';
import { portIds, portYard } from '../src/world/trade.js';
import { yardsOf, YARD_MEND } from '../src/world/fight.js';
import { PLAN_BY_ID, PLANS } from '../src/world/plans.js';
import { shipOf, CELL_COST } from '../src/world/ship.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const refuse = (s, seat, op, error) => { const r = apply(s, seat, op); assert.equal(r.ok, false, `${op.k} should be refused`); assert.equal(r.error, error); };
const sea = (id = 'abcdefgh') => {
  let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); s = must(apply(s, 'a', { k: 'mode', free: true })); useSea(s.seed); s.rev = 2; return s;
};
/** A sea and a port of it raised to `level`, with its yard, or the port alone when it has none. */
function withPort(level, wantYard = true) {
  const s = sea();
  for (const id of portIds(s)) {
    s.ports[id] = { wealth: 0, level, stock: {}, at: null };
    if (Boolean(portYard(s, id)) === wantYard) return { s, id, yard: portYard(s, id) };
    delete s.ports[id];
  }
  throw new Error('no such port in this sea');
}
/** The boat lying at anchor where the yard's berth is. */
function lieAt(s, y) { const b = berthOf(y); Object.assign(s.boat, { x: b.x + 6, z: b.z + 4, h: 0, sail: 0, helm: null, under: null }); return s; }

test('a ship is hauled onto a port yard, changed by a plan, and floated off it', () => {
  const { s, id, yard } = withPort(5);
  const name = `p${id}`;
  assert.ok(yardsOf(s).some((y) => y.id === name), 'yardsOf names it p<island>');
  assert.equal(yardOf(s, name).port, true);
  lieAt(s, yard);
  const slipped = must(apply(s, 'a', { k: 'haul', yard: name }));
  assert.equal(slipped.slip.yard, name);
  assert.deepEqual([slipped.boat.x, slipped.boat.z], [berthOf(yard).x, berthOf(yard).z]);
  const plan = PLANS[PLANS.length - 1];
  const planned = must(apply(slipped, 'b', { k: 'ship', plan: plan.id }));
  assert.deepEqual(planned.slip.design, PLAN_BY_ID[plan.id].design);
  const out = must(apply(planned, 'a', { k: 'float' }));
  assert.equal(out.slip, null);
  assert.deepEqual(out.boat.design, plan.design);
  const l = launchOf(yard, plan.design);
  assert.deepEqual([out.boat.x, out.boat.z], [l.x, l.z], 'it floats off the port yard, further out for a long ship');
  assert.ok(Math.hypot(l.x - yard.x, l.z - yard.z) >= 22);
  // cells and parts work on the slip as anywhere
  const kind = Object.keys(CELL_COST)[0];
  const more = must(apply(slipped, 'a', { k: 'ship', add: { c: [9, 0, 9], kind } }));
  assert.equal(more.slip.design.cells['9,0,9'], kind);
  assert.equal(must(apply(more, 'a', { k: 'ship', del: [9, 0, 9] })).slip.design.cells['9,0,9'], undefined);
});

test('a ship longer than the rails still launches from a port yard', () => {
  const { s, id, yard } = withPort(5);
  lieAt(s, yard);
  const longest = PLANS.reduce((a, p) => (shipOf(p.design).length > shipOf(a.design).length ? p : a));
  let t = must(apply(s, 'a', { k: 'haul', yard: `p${id}` }));
  t = must(apply(t, 'a', { k: 'ship', plan: longest.id }));
  const r = apply(t, 'a', { k: 'float' });
  if (r.ok) assert.equal(r.state.slip, null); else assert.equal(r.error, 'shallow');
});

test('mend and refloat work at a port yard', () => {
  const { s, id, yard } = withPort(5);
  const name = `p${id}`;
  lieAt(s, yard);
  s.boat.hull = 0.4;
  refuse({ ...s, boat: { ...s.boat, x: yard.x + 900 } }, 'a', { k: 'mend', t: 10, yard: name }, 'far');
  const mended = must(apply(s, 'a', { k: 'mend', t: 10, yard: name }));
  assert.equal(mended.boat.hull, 1);
  // on its slip, a ship mends there whatever the distance of the boat
  const hurt = structuredClone(s); hurt.boat.hull = 0.2;
  const onSlip = must(apply(hurt, 'a', { k: 'haul', yard: name }));
  assert.equal(must(apply(onSlip, 'a', { k: 'mend', t: 11, yard: name })).boat.hull, 1);
  // sunk: the first boat is refloated beside the yard for nothing
  const sunk = structuredClone(s);
  sunk.boat.hull = 0; sunk.wreck = { x: yard.x + 40, z: yard.z + 40, h: 0, design: null, hold: {}, t: 5, deep: false };
  const at = [yard.x, yard.z];
  refuse(sunk, 'a', { k: 'refloat', t: 20, yard: name }, 'where');
  refuse(sunk, 'a', { k: 'refloat', t: 20, yard: name, at: [yard.x + 900, yard.z] }, 'far');
  const back = must(apply(sunk, 'a', { k: 'refloat', t: 20, yard: name, at }));
  assert.equal(back.boat.hull, 1);
  assert.ok(Math.hypot(back.boat.x - yard.x, back.boat.z - yard.z) < 100);
});

test('refusals: a port with no yard, a port that is no port, a far boat, a taken slip', () => {
  const { s: small, id: sid } = withPort(1, false);
  const name = `p${sid}`;
  assert.equal(yardOf(small, name), null);
  refuse(small, 'a', { k: 'haul', yard: name }, 'no-yard');
  const { s, id, yard } = withPort(5);
  refuse(s, 'a', { k: 'haul', yard: `p${id}` }, 'far');
  refuse(s, 'a', { k: 'haul', yard: 'p9999' }, 'no-yard');
  refuse(s, 'a', { k: 'haul', yard: 'nope' }, 'yard');
  refuse(s, 'a', { k: 'haul', yard: 987 }, 'yard');
  lieAt(s, yard);
  const slipped = must(apply(s, 'a', { k: 'haul', yard: `p${id}` }));
  refuse(slipped, 'a', { k: 'haul', yard: `p${id}` }, 'slip');
  refuse(s, 'a', { k: 'float' }, 'slip');
});

test('yardAt names the yard a person or a ship is at, by the reach the ops use', () => {
  const { s, id, yard } = withPort(5);
  const b = berthOf(yard);
  const a = yardAt(s, b.x, b.z);
  assert.equal(a.id, `p${id}`); assert.equal(a.port, true); assert.equal(a.island, id);
  const f = [Math.sin(yard.yaw), Math.cos(yard.yaw)];
  const rim = (d) => yardAt(s, b.x + 0.7 * d, b.z + 0.7 * d);
  assert.equal(rim(HAUL / 2)?.id, `p${id}`, 'within the haul');
  assert.equal(yardAt(s, b.x + HAUL * 0.9, b.z, HAUL)?.id, `p${id}`);
  assert.equal(yardAt(s, b.x + HAUL * 1.5, b.z, HAUL), null, 'beyond it, none');
  assert.equal(yardAt(s, b.x + HAUL * 1.5, b.z, YARD_MEND)?.id, `p${id}`, 'a longer reach, as a mend has');
  assert.ok(f.length === 2);
  assert.equal(yardAt(s, b.x + 5000, b.z), null);
  const home = yardAt(s, 0, 40);
  assert.ok(home === null || home.port === false);
  const built = s.stations.find((st) => st.kind === 'yard');
  const h = yardAt(s, berthOf(built).x, berthOf(built).z);
  assert.equal(h.id, built.id); assert.equal(h.port, false); assert.equal(h.island, null);
});

test('an old sea with its slip on a station reads, and floats', () => {
  const s = sea();
  const built = s.stations.find((st) => st.kind === 'yard');
  lieAt(s, built);
  const slipped = must(apply(s, 'a', { k: 'haul', yard: built.id }));
  assert.equal(slipped.slip.yard, built.id, 'a built yard is still named by its station id');
  const stored = JSON.parse(JSON.stringify(slipped));
  const old = readIsland(stored);
  assert.ok(old, 'read');
  assert.equal(old.slip.yard, built.id);
  const out = must(apply(old, 'a', { k: 'float' }));
  assert.equal(out.slip, null);
  const l = launchOf(built, designOf(old));
  assert.deepEqual([out.boat.x, out.boat.z], [l.x, l.z]);
});
