// The events of the sea as rules: the schedule is pure of the seed and the clock, one at a time, and the op resolves
// each event with a small reward or cost. The module is wired into the rules (rules.js MORE), so a new sea is born
// with the journal and the op runs through apply(); run with `node --test test/world-events.test.js`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, readIsland, apply, VERSION } from '../src/world/rules.js';
import { useSea, depthAt, islandsNear, wrapDx } from '../src/world/island.js';
import * as events from '../src/world/events.js';
import { CARRY, countIn } from '../src/world/craft.js';

const SEA = 'abcdefgh';
// One sea is named once: its seed, and the module's reads answer for it.
const seed = createIsland(SEA).seed;
useSea(seed);

/** A new sea with the events module on it (as rules.js will give it when the producer adds the two lines). */
const state = () => {
  const s = createIsland(SEA);
  events.upgrade(s);
  return s;
};

/** The first slot from `start` that has an event, optionally of one kind. */
const findSlot = (kind, start = 0, max = 6000) => {
  for (let n = start; n < max; n++) {
    const sl = events.slotOf(seed, n);
    if (sl && (!kind || sl.kind === kind)) return { n, sl };
  }
  return null;
};

test('no version bump: a new sea is born with events, and a stored sea gains them on read', () => {
  assert.equal(VERSION, 10);
  assert.ok(events.init().events.log, 'init gives a journal');
  const s = createIsland(SEA);
  assert.deepEqual(s.events, { log: [] }, 'a new sea is born with the journal');
  const before = structuredClone(s);
  events.upgrade(s);
  assert.deepEqual(s, before, 'a sea that already has it is untouched');
});

test('a stored sea that lacks the module still reads, and gains it (readIsland already keeps every older sea readable)', () => {
  const s = createIsland(SEA);
  delete s.events;
  const r = readIsland(structuredClone(s));
  assert.ok(r, 'readIsland reads it');
  assert.equal(r.v, VERSION);
  assert.ok(Array.isArray(r.events.log), 'readIsland added the journal');
});

test('wired into the rules: apply() resolves an event, once, through the game\'s own op', () => {
  const s = createIsland(SEA);
  const { n, sl } = findSlot('bottle');
  const t = n * events.EVENT_EVERY + 10;
  const ev = events.eventAt(s, [sl.x, sl.z], t);
  const op = { k: 'event', id: ev.id, act: ev.act, t, at: [sl.x + 5, sl.z], live: [sl.x, sl.z, 0] };
  const coins0 = s.coins;
  const r = apply(s, 'a', op);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(r.state.coins > coins0, 'coins paid through the rules');
  assert.equal(r.state.events.log.length, 1, 'journal written through the rules');
  assert.equal(r.state.events.log[0].id, ev.id);
  assert.equal(r.state.events.log[0].seat, 'a');
  assert.equal(events.eventAt(r.state, [sl.x, sl.z], t), null, 'over: it does not come back');
  assert.equal(apply(r.state, 'a', op).error, 'gone', 'a second page\'s report of the same event is gone');
});

test('the schedule: a slot is deterministic, most have an event, and the place is deep water clear of every shore', () => {
  const a = events.slotOf(seed, 7), b = events.slotOf(seed, 7);
  assert.deepEqual(a, b, 'the same slot, the same event on every device');
  let seen = 0;
  for (let n = 0; n < 400; n++) {
    const sl = events.slotOf(seed, n);
    if (!sl) continue;
    seen++;
    assert.ok(Object.keys(events.EVENT_KINDS).includes(sl.kind), 'a known kind');
    assert.ok(depthAt(sl.x, sl.z) >= 3, 'deep water');
    assert.equal(islandsNear(sl.x, sl.z, 260).length, 0, 'clear of every shore (and so of every pier)');
    assert.ok(Math.abs(wrapDx(sl.x)) <= 3000 && Math.abs(sl.z) <= 5000, 'within the waters the two sail');
  }
  assert.ok(seen > 250, `most slots carry an event (${seen}/400)`);
});

test('eventAt: null outside the window, in an empty slot, or far from the boat; the event when within reach', () => {
  const s = state();
  const { n, sl } = findSlot();
  const at = (t, boat) => events.eventAt(s, boat, t);
  const t0 = n * events.EVENT_EVERY;
  const boat = [sl.x + 10, sl.z + 10];
  assert.equal(at(t0 - 1, boat), null, 'before the slot');
  assert.equal(at(t0 + events.EVENT_LIFE, boat), null, 'after the life');
  assert.equal(at(t0 + 10, [sl.x + 6000, sl.z]), null, 'the boat far from the place');
  const ev = at(t0 + 10, boat);
  assert.ok(ev, 'the event when the boat is within EVENT_MEET');
  assert.equal(ev.id, events.slotId(n));
  assert.equal(ev.kind, sl.kind);
  assert.ok(events.EVENT_KINDS[ev.kind], 'reads its kind\'s words and numbers');
  // an empty slot (about one in five) answers nothing at any boat
  for (let m = 0; m < 40; m++) { if (!events.slotOf(seed, m)) { assert.equal(events.eventAt(s, boat, m * events.EVENT_EVERY + 5), null, 'an empty slot'); break; } }
});

test('eventsNear: the far signal within the sight; none beyond it', () => {
  const s = state();
  const { n, sl } = findSlot();
  const t = n * events.EVENT_EVERY + 10;
  const boat = [sl.x + 800, sl.z];       // 800 m off: past EVENT_MEET, within EVENT_SIGHT
  const near = events.eventsNear(s, boat, t);
  assert.equal(near.length, 1, 'one event in sight (one at a time)');
  assert.equal(near[0].id, events.slotId(n));
  assert.equal(events.eventsNear(s, [sl.x + 9000, sl.z], t).length, 0, 'none beyond the sight');
});

test('the op resolves an event once: reward to the purse, journal written, then gone', () => {
  const s = state();
  const { n, sl } = findSlot('bottle');
  const t0 = n * events.EVENT_EVERY;
  const t = t0 + 10;
  const ev = events.eventAt(s, [sl.x, sl.z], t);
  const op = { k: 'event', id: ev.id, act: ev.act, t, at: [sl.x + 5, sl.z], live: [sl.x, sl.z, 0] };
  const coins0 = s.coins;
  const err = events.OPS.event(s, 'a', op);
  assert.equal(err, undefined);
  assert.ok(s.coins > coins0, 'coins paid');
  assert.equal(s.events.log.length, 1, 'journal written');
  assert.equal(s.events.log[0].id, ev.id);
  assert.equal(s.events.log[0].seat, 'a');
  assert.equal(events.eventAt(s, [sl.x, sl.z], t), null, 'over: it does not come back');
  assert.equal(events.OPS.event(structuredClone(s), 'a', op), 'gone', 'a second page\'s report of the same event is gone');
});

test('the op is deterministic: the same op on the same sea grants the same coins on every device', () => {
  const s = state();
  const { n, sl } = findSlot('bottle');
  const t = n * events.EVENT_EVERY + 10;
  const ev = events.eventAt(s, [sl.x, sl.z], t);
  const op = { k: 'event', id: ev.id, act: ev.act, t, at: [sl.x, sl.z], live: [sl.x, sl.z, 0] };
  const a = structuredClone(s), b = structuredClone(s);
  events.OPS.event(a, 'a', op);
  events.OPS.event(b, 'b', op);
  assert.equal(a.coins, b.coins, 'both pages agree on the amount');
});

test('the op refuses without changing anything: bad id, wrong act, far, no place, missing materials, full bag', () => {
  const s = state();
  const bottle = findSlot('bottle');
  const t = bottle.n * events.EVENT_EVERY + 10;
  const ev = events.eventAt(s, [bottle.sl.x, bottle.sl.z], t);
  const base = structuredClone(s);
  assert.equal(events.OPS.event(structuredClone(s), 'a', { k: 'event', id: 'x9', act: ev.act, t, at: [bottle.sl.x, bottle.sl.z] }), 'event');
  assert.equal(events.OPS.event(structuredClone(s), 'a', { k: 'event', id: ev.id, act: 'watch', t, at: [bottle.sl.x, bottle.sl.z] }), 'act');
  assert.equal(events.OPS.event(structuredClone(s), 'a', { k: 'event', id: ev.id, act: ev.act, t, at: [bottle.sl.x + 9000, bottle.sl.z] }), 'far');
  assert.equal(events.OPS.event(structuredClone(s), 'a', { k: 'event', id: ev.id, act: ev.act, t }), 'at');
  assert.deepEqual(s, base, 'a refusal changes nothing');

  // distress wants rope and plank, from the hold or the bag.
  const dis = findSlot('distress');
  const dt = dis.n * events.EVENT_EVERY + 10;
  const d = events.eventAt(s, [dis.sl.x, dis.sl.z], dt);
  assert.equal(events.OPS.event(structuredClone(s), 'a', { k: 'event', id: d.id, act: d.act, t: dt, live: [dis.sl.x, dis.sl.z, 0] }), 'need');
  s.hold.rope = 1; s.hold.plank = 1;
  const rope0 = s.hold.rope, plank0 = s.hold.plank, coins0 = s.coins;
  assert.equal(events.OPS.event(s, 'a', { k: 'event', id: d.id, act: d.act, t: dt, live: [dis.sl.x, dis.sl.z, 0] }), undefined);
  assert.equal(s.hold.rope ?? 0, rope0 - 1, 'the rope is spent');
  assert.equal(s.hold.plank ?? 0, plank0 - 1, 'the plank is spent');
  assert.ok(s.coins > coins0, 'and paid');

  // a wreck's things go to the bag; a full bag refuses and spends nothing.
  const wreck = findSlot('wreck');
  const wt = wreck.n * events.EVENT_EVERY + 10;
  const w = events.eventAt(s, [wreck.sl.x, wreck.sl.z], wt);
  const full = structuredClone(s);
  full.inv.a = { stone: CARRY };
  const coinsF = full.coins;
  assert.equal(events.OPS.event(full, 'a', { k: 'event', id: w.id, act: w.act, t: wt, live: [wreck.sl.x, wreck.sl.z, 0] }), 'full');
  assert.equal(full.coins, coinsF, 'nothing granted');
  assert.equal(countIn(full.inv.a), CARRY, 'nothing beyond the carry');
});
