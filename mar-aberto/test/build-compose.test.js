// Mounting a ship from the predefined pieces (src/world/plans.js compose, reached in the yard's book as the
// "Montar" tab): every choice composes a design that launches, deterministically, with the pieces it names; and the
// yard's `ship` op takes `{ k: 'ship', compose }`, composes it on the rules' side, and charges the difference
// against what stands on the slip — as a ready plan's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compose, piecesOf } from '../src/world/plans.js';
import { flaw, shipOf, costBetween } from '../src/world/ship.js';
import { createIsland, apply, yardOf, berthOf, designOf } from '../src/world/rules.js';
import { useSea } from '../src/world/island.js';
import { portIds, portYard } from '../src/world/trade.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const refuse = (s, seat, op, error) => { const r = apply(s, seat, op); assert.equal(r.ok, false, `${op.k} should be refused`); assert.equal(r.error, error); };
const sea = (id = 'abcdefgh') => {
  let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); s = must(apply(s, 'a', { k: 'mode', free: true })); useSea(s.seed); s.rev = 2; return s;
};
function withPort(level) {
  const s = sea();
  for (const id of portIds(s)) {
    s.ports[id] = { wealth: 0, level, stock: {}, at: null };
    if (portYard(s, id)) return { s, id, yard: portYard(s, id) };
    delete s.ports[id];
  }
  throw new Error('no such port in this sea');
}
function slipped(level = 5) {
  const { s, id, yard } = withPort(level);
  const b = berthOf(yard); Object.assign(s.boat, { x: b.x + 6, z: b.z + 4, h: 0, sail: 0, helm: null, under: null });
  return must(apply(s, 'a', { k: 'haul', yard: `p${id}` }));
}

test('compose: the defaults are the first boat in spirit — one mast, one engine, a wheel, no bridge', () => {
  const d = compose();
  assert.equal(flaw(d), null);
  const pieces = piecesOf(d);
  assert.equal(pieces.find((p) => p.kind === 'mast')?.n, 1);
  assert.equal(pieces.find((p) => p.kind === 'engine')?.n, 1);
  assert.equal(pieces.find((p) => p.kind === 'helm')?.n, 1);
  assert.equal(pieces.find((p) => p.kind === 'bridge'), undefined);
  assert.equal(shipOf(d).decks, 1);
  assert.deepEqual(d, compose({ length: 8, beam: 2, decks: 1, cabin: 0, bridge: false, masts: 1, guns: 0, engines: 1, davit: false }));
});

test('compose: every parameter is clamped to what it takes, and the same choice always composes the same ship', () => {
  assert.deepEqual(compose({ length: 99 }), compose({ length: 20 }));
  assert.deepEqual(compose({ length: 1 }), compose({ length: 4 }));
  assert.deepEqual(compose({ beam: 0 }), compose({ beam: 1 }));
  assert.deepEqual(compose({ beam: 9 }), compose({ beam: 4 }));
  assert.deepEqual(compose({ decks: 9 }), compose({ decks: 3 }));
  assert.deepEqual(compose({ masts: -1 }), compose({ masts: 0 }));
  assert.deepEqual(compose({ masts: 9 }), compose({ masts: 4 }));
  assert.deepEqual(compose({ guns: 99 }), compose({ guns: 6 }));
  assert.deepEqual(compose({ engines: 0 }), compose({ engines: 1 }));
  assert.deepEqual(compose({ engines: 9 }), compose({ engines: 4 }));
  // a cabin longer than the hull allows is cut to what fits
  assert.deepEqual(compose({ length: 6, cabin: 99 }), compose({ length: 6, cabin: 3 }));
  assert.deepEqual(compose({ length: 8, cabin: 'x' }), compose({ length: 8, cabin: 0 }));
  assert.deepEqual(compose({ length: 8, masts: 2 }), compose({ length: 8, masts: 2 }));
});

test('compose: every composition launches, whatever the parameters', () => {
  const choices = [];
  for (const length of [4, 8, 20]) for (const beam of [1, 2, 4]) for (const decks of [1, 2, 3]) {
    choices.push({ length, beam, decks, cabin: 0, masts: 0, guns: 0, engines: 1 });
    choices.push({ length, beam, decks, cabin: 2, bridge: true, masts: 4, guns: 6, engines: 4, davit: true });
  }
  choices.push({ length: 4, beam: 1, decks: 1, cabin: 0, masts: 0, guns: 0, engines: 1, davit: true });
  choices.push({ length: 20, beam: 4, decks: 3, cabin: 17, bridge: false, masts: 4, guns: 6, engines: 4, davit: true });
  for (const choice of choices) {
    const d = compose(choice);
    assert.equal(flaw(d), null, JSON.stringify(choice));
    assert.ok(shipOf(d).draft <= 3.4, `${JSON.stringify(choice)}: draft ${shipOf(d).draft}`);
  }
  // the pieces it names are the pieces it has: two masts, a bridge instead of a wheel, the davit
  const pieces = piecesOf(compose({ masts: 2, bridge: true, davit: true, guns: 3 }));
  assert.equal(pieces.find((p) => p.kind === 'mast')?.n, 2);
  assert.equal(pieces.find((p) => p.kind === 'bridge')?.n, 1);
  assert.equal(pieces.find((p) => p.kind === 'helm'), undefined);
  assert.equal(pieces.find((p) => p.kind === 'davit')?.n, 1);
  assert.equal(pieces.find((p) => p.kind === 'gun')?.n, 3);
});

test('the yard op: compose puts the composed ship on the slip, and it floats off', () => {
  const s = slipped();
  const choice = { length: 10, beam: 3, decks: 2, cabin: 2, bridge: true, masts: 2, guns: 2, engines: 2, davit: true };
  const mounted = must(apply(s, 'a', { k: 'ship', compose: choice }));
  assert.deepEqual(mounted.slip.design, compose(choice));
  const out = must(apply(mounted, 'a', { k: 'float' }));
  assert.equal(out.slip, null);
  assert.deepEqual(out.boat.design, compose(choice));
});

test('the yard op: mounting charges the difference from the pocket, and refuses without the material', () => {
  const s = slipped();
  s.free = false;
  const choice = { length: 12, beam: 3, decks: 2, cabin: 3, bridge: true, masts: 3, guns: 4, engines: 2, davit: true };
  const due = costBetween(designOf(s), compose(choice));
  assert.ok(Object.keys(due).length > 0, 'a bigger ship costs more than the first boat');
  s.inv.a = { ...due };
  const before = structuredClone(s.inv.a);
  const mounted = must(apply(s, 'a', { k: 'ship', compose: choice }));
  assert.deepEqual(mounted.slip.design, compose(choice));
  for (const k of Object.keys(due)) assert.equal(mounted.inv.a[k] ?? 0, (before[k] ?? 0) - due[k], k);
  // a second mounting pays only the new difference, and a poorer pocket is refused with nothing changed
  const bigger = { ...choice, length: 14, masts: 4 };
  const due2 = costBetween(compose(choice), compose(bigger));
  mounted.inv.a = { ...due2 };
  const mounted2 = must(apply(mounted, 'a', { k: 'ship', compose: bigger }));
  assert.deepEqual(mounted2.slip.design, compose(bigger));
  const poor = structuredClone(s); poor.inv.a = {};
  refuse(poor, 'a', { k: 'ship', compose: choice }, 'need');
  assert.deepEqual(poor.slip.design, designOf(s), 'refused: the slip is untouched');
});

test('the yard op: a compose that is not a choice is refused, and an out-of-range choice still launches', () => {
  const s = slipped();
  refuse(s, 'a', { k: 'ship', compose: 'saveiro' }, 'op');
  refuse(s, 'a', { k: 'ship', compose: ['length', 10] }, 'op');
  const wild = must(apply(s, 'a', { k: 'ship', compose: { length: 99, beam: 9, decks: 9, masts: 9, guns: 99, engines: 0 } }));
  assert.deepEqual(wild.slip.design, compose({ length: 20, beam: 4, decks: 3, masts: 4, guns: 6, engines: 1 }));
  assert.equal(flaw(wild.slip.design), null);
});
