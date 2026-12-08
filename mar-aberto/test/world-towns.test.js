// The towns' people and the trading ships are pure functions of the town, the seed and the clock: both players see
// the same person in the same place. These tests hold that, and that nobody walks into the water or through a lot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useSea, terrainY, columnOf } from '../src/world/island.js';
import { portsOf, townOf, portView, tradersOf, traderAt, routeKey, LEVELS } from '../src/world/trade.js';
import { planTown, folkAt, SLOT, boardSlots, marketSlots, landingSign, BOARD_SLOTS, MARKET_SLOTS } from '../src/isle/townplan.js';
import { layoutLines, specLines, pixelsOf } from '../src/isle/writing.js';
import { traderPose } from '../src/isle/traders.js';

const SEED = 7;
function townAt(level) {
  useSea(SEED);
  const ids = Object.keys(portsOf(SEED)).map(Number);
  const id = ids[0];
  const state = { seed: SEED, ports: { [id]: { level, wealth: LEVELS[level].wealth, stock: {}, at: null } }, routes: {}, built: {}, stations: [] };
  const town = townOf(state, id), view = portView(state, id, 0);
  return { id, state, town: { ...town, name: view.name, people: view.people, sells: view.sells, buys: view.buys } };
}

test('a town has as many people as its level says, and each is where the clock says, the same every time', () => {
  for (const level of [1, 3, 5]) {
    const { town } = townAt(level);
    const a = planTown(town, { seed: SEED }), b = planTown(structuredClone(town), { seed: SEED });
    assert.equal(a.roles.length, town.people);
    for (const t of [0, 123.4, 4000, 1e6 + 17.2, 1796427856.3]) {
      for (let i = 0; i < a.roles.length; i++) assert.deepEqual(folkAt(a, i, t), folkAt(b, i, t));
    }
  }
});

test('nobody walks into the water or through a house, through two days', () => {
  const { town } = townAt(5);
  const plan = planTown(town, { seed: SEED });
  const lots = new Set();
  // (the tavern is walked into: its regulars drink in its room)
  for (const l of town.lots) if (l.use !== 'tavern') for (const c of l.cells) lots.add(`${c[0]},${c[2]}`);
  const d = plan.dock;
  const onPier = (x, z) => { const dx = x - d.x, dz = z - d.z, al = dx * d.c + dz * d.s, ac = -dx * d.s + dz * d.c; return al >= d.d0 && al <= d.d1 && Math.abs(ac) <= d.half; };
  let wet = 0, inLot = 0, n = 0;
  for (let t = 0; t < 2 * 1440; t += 3.7) for (let i = 0; i < plan.roles.length; i++) {
    const f = folkAt(plan, i, t);
    if (f.inside) continue;
    n++;
    if (!onPier(f.x, f.z) && terrainY(f.x, f.z) < 0) wet++;
    const [gx, gz] = columnOf(f.x, f.z);
    if (lots.has(`${gx},${gz}`)) inLot++;
  }
  assert.equal(wet, 0);
  // a child's game may brush a wall's corner; nobody crosses a house
  assert.ok(inLot / n < 0.002, `${inLot} of ${n} in a lot`);
});

test('at night they are indoors, by day out at work', () => {
  const { town } = townAt(3);
  const plan = planTown(town, { seed: SEED });
  // the sea's clock at phase p of a day (looks.js: T0 0.1, 1440 s a day)
  const at = (p) => ((p - 0.1 + 1) % 1) * 1440 + 1440 * 10 + 30;
  const out = (p) => plan.roles.filter((_, i) => !folkAt(plan, i, at(p)).inside).length;
  assert.ok(out(0.97) <= 2, 'night');
  assert.ok(out(0.3) >= plan.roles.length - 3, 'day');
});

test('a ship at the pier brings people down to the quay', () => {
  const { town } = townAt(3);
  const plan = planTown(town, { seed: SEED });
  const k = Math.floor((((0.3 - 0.1 + 1) % 1) * 1440 + 1440 * 20) / SLOT), t = k * SLOT + SLOT - 0.5;
  const count = (ships) => { const p = planTown(town, { seed: SEED }); return p.roles.filter((_, i) => /watch|wave|haul|carry/.test(folkAt(p, i, t, { ships }).act)).length; };
  assert.ok(count(() => true) > count(() => false));
});

test('a trading ship lies alongside the pier while at port, and its pose is a pure function of the clock', () => {
  const { state, id } = townAt(2);
  const other = Object.keys(portsOf(SEED)).map(Number).find((o) => o !== id);
  state.routes = { [routeKey(id, other)]: 3 };
  const [tr] = tradersOf(state);
  let seenAt = 0;
  for (let t = 0; t < 20000; t += 9.1) {
    const p = traderPose(tr, t), q = traderPose(structuredClone(tr), t), r = traderAt(tr, t);
    assert.deepEqual(p, q);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.h));
    if (r.at != null) { seenAt++; assert.equal(p.at, r.at); assert.equal(p.sail, 0); }
    else assert.ok(Math.hypot(p.x - r.x, p.z - r.z) < 60, 'it keeps to its lane');
  }
  assert.ok(seenAt > 0);
});

test('the board has seven places for a paper, on its face and apart; the market five and five and the scales; the sign on land', () => {
  for (const level of [1, 3, 5]) {
    const { town } = townAt(level);
    const plan = planTown(town, { seed: SEED });
    const B = boardSlots(plan);
    assert.equal(B.length, BOARD_SLOTS);
    for (const a of B) for (const b of B) if (a !== b) assert.ok(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]) > 0.36, 'papers apart');
    for (const a of B) assert.ok(Math.hypot(a.pos[0] - plan.board.x, a.pos[2] - plan.board.z) < 0.8, 'on the board');
    const M = marketSlots(plan);
    assert.equal(M.sells.length, MARKET_SLOTS); assert.equal(M.buys.length, MARKET_SLOTS);
    for (const p of [...M.sells, ...M.buys]) assert.ok(Math.hypot(p.pos[0] - plan.market.x, p.pos[2] - plan.market.z) < 1.3);
    assert.ok(Math.hypot(M.scales.pos[0] - plan.market.x, M.scales.pos[2] - plan.market.z) < 1.8);
    // the tags face the buyer: the way a tag faces points from the market towards where the buyer stands
    const f = [Math.sin(M.sells[0].tag.yaw), Math.cos(M.sells[0].tag.yaw)], to = [plan.market.front[0] - plan.market.x, plan.market.front[1] - plan.market.z];
    assert.ok(f[0] * to[0] + f[1] * to[1] > 0, 'tags face the buyer');
    const S = landingSign(plan);
    assert.ok(terrainY(S.pos[0], S.pos[2]) > -0.2, 'the sign stands on land');
  }
});

test('writing lays its lines inside the surface, wrapping and shrinking what is too long', () => {
  const measure = (t, px) => t.length * px * 0.55;
  const rows = layoutLines(['madeira de lei', { text: 'para Porto Trovão do Norte', size: 0.13 }, '× 12'], 300, 400, 20, measure);
  assert.ok(rows.length >= 3);
  for (const r of rows) { assert.ok(measure(r.text, r.px) <= 260 + 1e-6, r.text); assert.ok(r.y > 20 && r.y < 380); }
  const lines = specLines('card', { title: 'tábua', parts: [{ item: 'wood', n: 2 }, { item: 'stone', n: 1, missing: 1 }], faded: true }, { wood: { name: 'madeira' }, stone: { name: 'pedra' } });
  assert.equal(lines[0].text, 'tábua');
  assert.equal(lines[1].text, '2 × madeira');
  assert.match(lines[2].text, /pedra.*faltam 1/);
  const [w, h] = pixelsOf(0.34, 0.42);
  assert.ok(w >= 300 && h <= 1024);
});
