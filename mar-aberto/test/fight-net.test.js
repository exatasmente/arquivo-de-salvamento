// The fighting on the wire: the pack's pose, the foes one page keeps and the server relays, what the server stamps on a
// blow, and what the clock makes it do by itself (a tow that is over, a person coming to). Against a server of its
// own on a free port with an empty temporary data dir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createServer } from '../server/server.mjs';
import { openIsland } from '../src/net.js';
import { createIsland, apply, seedOf } from '../src/world/rules.js';
import { useSea } from '../src/world/island.js';
import { makeGlobe } from '../src/world/globe.js';
import { foesNear, foeById, downOf } from '../src/world/fight.js';

const KEY_A = 'a'.repeat(24), KEY_B = 'b'.repeat(24), ID = 'fightsea1';
// The sea's globe is made once for the file and handed to each server, so the tests do not each make one (it takes seconds).
const GLOBE = JSON.stringify(makeGlobe(seedOf(ID)));
const digest = (k) => createHash('sha256').update(k).digest('hex');
const until = async (fn, what, ms = 6000) => {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 15)); }
};
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.round(Date.now() / 100) / 10;
const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };

/** A sea on the server's disk before anyone arrives, as `mutate` leaves it, with both seats already taken by the two keys. */
function stored(dataDir, mutate = () => {}) {
  let s = createIsland(ID); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' }));
  mutate(s);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, `${ID}.json`), JSON.stringify({ state: s, keys: { a: digest(KEY_A), b: digest(KEY_B) }, last: { a: 0, b: 0 } }));
  return s;
}
async function start(t, prepare) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fight-net-test-'));
  fs.writeFileSync(path.join(dataDir, `${ID}.globe.json`), GLOBE);
  if (prepare) stored(dataDir, prepare);
  const server = createServer({ dataDir, log: () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port, opened = [];
  t.after(async () => { for (const n of opened) n.close(); server.dropConnections(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); });
  const open = (key) => {
    const seen = { states: [], presence: [], foes: [], keepers: [] };
    const net = openIsland({ id: ID, key, server: `ws://127.0.0.1:${port}/ws`, onState: (s, w) => seen.states.push([s, w]), onPresence: (s, d) => seen.presence.push([s, d]), onFoe: (s, l) => seen.foes.push([s, l]), onKeeper: (id, by) => seen.keepers.push([id, by]) });
    opened.push(net);
    return { net, seen };
  };
  return { open, dataDir };
}
/** A camp pirate of this sea, there at the server's clock. */
function campPirate() {
  const s = createIsland(ID); useSea(s.seed);
  const t = now();
  for (let x = -18000; x <= 18000; x += 3000) for (let z = -9000; z <= 9000; z += 3000) { const f = foesNear(s, x, z, 3500, t).find((p) => p.type === 'pirate'); if (f) return f; }
  throw new Error('no camp');
}
const both = async (open) => { const a = open(KEY_A); await until(() => a.net.seat, 'a seated'); const b = open(KEY_B); await until(() => b.net.seat && a.net.peer && b.net.peer, 'both seated'); return { a, b }; };

test('the pose carries the pack\'s mode and two angles; an old page\'s seven numbers still pass; nonsense does not', async (t) => {
  const { open } = await start(t);
  const { a, b } = await both(open);
  a.net.presence([1, 2, 3, 0.5, 0, 0, 0]);
  await until(() => b.seen.presence.length, 'an old pose');
  assert.deepEqual(b.seen.presence.at(-1)[1], [1, 2, 3, 0.5, 0, 0, 0]);
  await nap(120);
  a.net.presence([5, 60, 6, 0.5, 0.2, 0, 0, 3, 0.4123456, -0.2]);
  await until(() => b.seen.presence.length === 2, 'a pose with a mode');
  assert.deepEqual(b.seen.presence.at(-1)[1], [5, 60, 6, 0.5, 0.2, 0, 0, 3, 0.412, -0.2]);
  await nap(120);
  a.net.presence([5, 60, 6, 0.5, 0.2, 0, 0, 9, 0, 0]);   // no such mode
  a.net.presence([5, 60, 6, 0.5, 0.2, 0, 0, 3, 99, 0]);  // an angle that is no angle
  await nap(300);
  assert.equal(b.seen.presence.length, 2);
});

test('one page keeps each foe and the server relays it; the other cannot move it; one that is nowhere near is dropped', async (t) => {
  const foe = campPirate();
  const { open } = await start(t);
  const { a, b } = await both(open);
  a.net.presence([foe.x, 2, foe.z - 10, 0, 0, 0, 0, 0, 0, 0]);
  b.net.presence([foe.x + 3000, 2, foe.z, 0, 0, 0, 0, 0, 0, 0]);
  await until(() => a.net.keeper(foe.id) === null, 'no keeper yet');
  a.net.foes([[foe.id, foe.x + 3, foe.z + 4, 1.2, 1, 3]]);
  await until(() => b.seen.foes.length, 'the other sees the foe');
  assert.deepEqual(b.seen.foes[0][1][0].slice(0, 4), [foe.id, foe.x + 3, foe.z + 4, 1.2]);
  await until(() => a.net.keeper(foe.id) === 'a' && b.net.keeper(foe.id) === 'a', 'a keeps it, and both know');
  assert.ok(b.seen.keepers.some(([id, by]) => id === foe.id && by === 'a'));
  // The far page cannot take it over; its message is dropped.
  await nap(120);
  b.net.foes([[foe.id, foe.x, foe.z, 0, 0, 0]]);
  await nap(300);
  assert.equal(a.seen.foes.length, 0);
  // Nor can a page send a foe from where it cannot be, or one that is not there.
  await nap(120);
  a.net.foes([[foe.id, foe.x + 5000, foe.z, 0, 1, 3]]);
  a.net.foes([['w:1:1', 100, 100, 0, 1, 3]]);
  await nap(300);
  assert.equal(b.seen.foes.length, 1);
  // The other, walking up to it, takes it over: the nearer of the two keeps it.
  await nap(120);
  a.net.presence([foe.x + 4000, 2, foe.z, 0, 0, 0, 0, 0, 0, 0]);
  b.net.presence([foe.x + 4, 2, foe.z, 0, 0, 0, 0, 0, 0, 0]);
  await nap(200);
  b.net.foes([[foe.id, foe.x + 2, foe.z, 0, 2, 3]]);
  await until(() => a.net.keeper(foe.id) === 'b' && b.net.keeper(foe.id) === 'b', 'b keeps it now');
  await until(() => a.seen.foes.length === 1, 'and a sees what b sends');
  // A newcomer is told where the foes are.
  const c = open(KEY_A);
  await until(() => c.net.keeper(foe.id) === 'b', 'a page that arrives knows who keeps it');
  assert.ok(c.seen.foes.length >= 1);
});

test('the server stamps where the one who strikes is; a page cannot strike from where it is not', async (t) => {
  const foe = campPirate();
  const { open } = await start(t, (s) => { s.inv.a.cutlass = 1; });
  const { a, b } = await both(open);
  const strike = () => a.net.send({ k: 'strike', weapon: 'cutlass', foe: foe.id, t: now(), at: [foe.x, foe.z] });   // what the page says
  // The pose says it is far away: the page's word is not taken.
  a.net.presence([foe.x + 4000, 2, foe.z, 0, 0, 0, 0, 0, 0, 0]);
  await nap(150);
  assert.equal(strike().ok, true, 'predicted at once');
  await until(() => a.seen.states.some(([, w]) => w.why === 'refused'), 'refused by the server');
  assert.equal(a.seen.states.find(([, w]) => w.why === 'refused')[1].error, 'far');
  assert.equal(a.net.state.foes[foe.id], undefined, 'and not done');
  await nap(150);
  a.net.presence([foe.x + 1, 2, foe.z, 0, 0, 0, 0, 0, 0, 0]);
  await nap(150);
  assert.equal(strike().ok, true);
  await until(() => b.net.state.foes[foe.id]?.hp < 1, 'the blow reaches the other, stamped with the server\'s clock');
  assert.ok(Math.abs(a.net.state.foes[foe.id].t - now()) < 5);
  assert.equal(a.net.state.rev, b.net.state.rev);
});

test('what the clock makes due the server does by itself: a person who is down comes to, a tow that is over ends', async (t) => {
  let boatAt = null;
  const { open } = await start(t, (s) => {
    const t0 = now();
    s.health.a = { hp: 0, t: t0 - 100 }; s.down.a = { t: t0 - 100, lift: null };
    s.boat.hull = 0.1; s.coins = 3;
    s.tow = { port: 0, to: { x: s.boat.x + 1, z: s.boat.z + 1, h: 0 }, path: [[s.boat.x + 40, s.boat.z], [s.boat.x, s.boat.z]], len: 40, t0: t0 - 30, t1: t0 + 2, cost: 5, by: 'b' };
    boatAt = s.boat;
  });
  const b = open(KEY_B);
  await until(() => b.net.state && b.net.seat, 'b in');
  // The one who was down came to as soon as anyone was there to see it.
  await until(() => !downOf(b.net.state, 'a'), 'a comes to');
  assert.ok(b.net.state.health.a.hp > 0.3);
  assert.ok(b.net.state.rest.a, 'and was put somewhere');
  // The tow ends by the server's clock.
  await until(() => b.net.state.tow === null, 'the tow ends', 7000);
  assert.equal(b.net.state.boat.x, boatAt.x + 1);
  assert.ok(b.net.state.boat.hull >= 0.3);
});
