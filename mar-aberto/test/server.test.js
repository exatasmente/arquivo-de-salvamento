// The island's server with real connections: two browsers' worth of net.js (the game's own client) against
// server.mjs on a free port, with the islands in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server/server.mjs';
import { openIsland } from '../src/net.js';
import { baseLevel, useSea } from '../src/world/island.js';
import { nodesOf } from '../src/world/nodes.js';
import { boardOf, portOf, portView, cargoIn } from '../src/world/trade.js';

const KEY_A = 'a'.repeat(24), KEY_B = 'b'.repeat(24), KEY_C = 'c'.repeat(24);
const until = async (fn, what, ms = 3000) => {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 10)); }
};

async function start(t, dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'negativo-test-'))) {
  const server = createServer({ dataDir, log: () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const opened = [];
  t.after(async () => { for (const n of opened) n.close(); server.dropConnections(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); });
  const open = (id, key, extra = {}) => {
    const seen = { states: [], presence: [], emotes: [], peers: [], status: [], boats: [], dinghies: [] };
    const net = openIsland({
      id, key, server: `ws://127.0.0.1:${port}/ws`,
      onState: (s, w) => seen.states.push([s, w]), onPresence: (s, d) => seen.presence.push([s, d]),
      onEmote: (s, k) => seen.emotes.push([s, k]), onBoat: (s, d) => seen.boats.push([s, d]), onDinghy: (s, d) => seen.dinghies.push([s, d]), onPeer: (on) => seen.peers.push(on), onStatus: (s) => seen.status.push(s), ...extra,
    });
    opened.push(net);
    return { net, seen };
  };
  return { port, dataDir, open, server };
}

const FREE = [-4, -16];
const room = (dl = 0) => [FREE[0], baseLevel(...FREE) + dl, FREE[1]];

test('two people on one sea: seats, what one builds the other sees, steps and waves pass, one clock', async (t) => {
  const { open } = await start(t);
  const a = open('island0001', KEY_A);
  await until(() => a.net.seat, 'a welcomed');
  assert.equal(a.net.seat, 'a');
  assert.equal(a.net.peer, false);
  const b = open('island0001', KEY_B);
  await until(() => b.net.seat, 'b welcomed');
  assert.equal(b.net.seat, 'b');
  await until(() => a.net.peer && b.net.peer, 'each sees the other');
  assert.ok(Math.abs(a.net.clock() - b.net.clock()) < 0.5 && Math.abs(a.net.clock() - Date.now() / 1000) < 2, 'the same clock for both');

  assert.equal(a.net.send({ k: 'mode', free: true }).ok, true);
  assert.equal(a.net.send({ k: 'build', c: room(0), style: 'v' }).ok, true);
  assert.equal(a.net.state.built[room(0).join(',')], 'v', 'applied here at once');
  await until(() => b.net.state.built[room(0).join(',')] === 'v', 'the room reaches b');
  assert.equal(b.net.send({ k: 'build', c: room(1), style: 's' }).ok, true);
  await until(() => a.net.state.built[room(1).join(',')] === 's', 'a solar room on top reaches a');
  await until(() => a.net.state.rev === b.net.state.rev, 'the same step');
  assert.deepEqual(a.net.state, b.net.state);

  a.net.presence([1, 2, 3, 0.5, 0.1, 1]);
  await until(() => b.seen.presence.length, 'a step reaches b');
  assert.deepEqual(b.seen.presence[0], ['a', [1, 2, 3, 0.5, 0.1, 1]]);
  assert.equal(a.seen.presence.length, 0, 'nobody hears their own steps');
  b.net.emote('wave');
  await until(() => a.seen.emotes.length, 'a wave reaches a');
  assert.deepEqual(a.seen.emotes[0], ['b', 'wave']);

  b.net.close();
  await until(() => a.net.peer === false, 'a sees b leave');
});

test('one sails and the other sees the boat move; the boat sails on with nobody at the wheel; leaving drops its anchor', async (t) => {
  const { open } = await start(t);
  const a = open('island0005', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0005', KEY_B);
  await until(() => b.net.seat, 'b');
  b.net.boat([10, 300, 1, 2, 1, 0, 0]);
  assert.equal(a.net.send({ k: 'helm', on: true }).ok, true);
  await until(() => b.net.state.boat.helm === 'a', 'b sees a at the wheel');
  assert.equal(b.net.send({ k: 'helm', on: true }).error, 'helm-taken');
  await new Promise((r) => setTimeout(r, 120));
  a.net.boat([40, 300, 1.25, 3.5, 1, 0.1, -0.4]);
  await until(() => b.seen.boats.length, 'the boat reaches b');
  assert.deepEqual(b.seen.boats[0], ['a', [40, 300, 1.25, 3.5, 1, 0.1, -0.4]]);
  assert.equal(b.seen.boats.length, 1, 'only the watch moves the boat');
  // a lets go of the wheel and walks forward: the boat is still a's to sail, and keeps moving for b.
  assert.equal(a.net.send({ k: 'helm', on: false }).ok, true);
  await until(() => b.net.state.boat.helm === null && b.net.state.boat.under === 'a', 'the wheel is free, the watch is a\'s');
  await new Promise((r) => setTimeout(r, 120));
  a.net.boat([55, 300, 1.25, 3.5, 1, 0.1, -0.4]);
  await until(() => b.seen.boats.length === 2, 'it sails on');
  // A third device of b arrives mid-sail and is told where the boat is.
  const late = open('island0005', KEY_B);
  await until(() => late.seen.boats.length, 'the late one is told');
  assert.deepEqual(late.seen.boats[0], [null, [55, 300, 1.25, 3.5, 1, 0.1, -0.4]]);
  a.net.close();
  await until(() => b.net.state.boat.under === null, 'with its watch gone the boat drops anchor');
  assert.deepEqual([b.net.state.boat.x, b.net.state.boat.z, b.net.state.boat.h, b.net.state.boat.sail], [55, 300, 1.25, 0], 'where it was last seen');
  assert.equal(b.net.send({ k: 'helm', on: true }).ok, true);
});

test('one rows the dinghy and the other sees it; leaving with the oars in hand leaves it where it was', async (t) => {
  const { open } = await start(t);
  const a = open('island0007', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0007', KEY_B);
  await until(() => b.net.seat, 'b');
  const boat = a.net.state.boat, beside = { x: boat.x - 3, z: boat.z, h: 0 };
  assert.equal(a.net.send({ k: 'launch', at: beside }).ok, true);
  assert.equal(a.net.send({ k: 'oars', on: true }).ok, true);
  await until(() => b.net.state.dinghy.oars === 'a', 'b sees a at the oars');
  b.net.dinghy([0, 0, 0]);
  await new Promise((r) => setTimeout(r, 120));
  a.net.dinghy([beside.x - 20, beside.z, 1.5, 1.2]);
  await until(() => b.seen.dinghies.length, 'the dinghy reaches b');
  assert.deepEqual(b.seen.dinghies, [['a', [beside.x - 20, beside.z, 1.5, 1.2]]], 'only the one who rows moves it');
  assert.equal(b.seen.boats.length, 0, 'and it is not taken for the boat');
  a.net.close();
  await until(() => b.net.state.dinghy.oars === null, 'the oars are shipped');
  assert.deepEqual([b.net.state.dinghy.on, b.net.state.dinghy.x, b.net.state.dinghy.h], ['water', +(beside.x - 20).toFixed(2), 1.5]);
});

test('what depends on the time is decided on the server\'s clock, and both end with the same sea', async (t) => {
  const { open } = await start(t);
  const a = open('island0006', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0006', KEY_B);
  await until(() => b.net.seat, 'b');
  useSea(a.net.state.seed);
  const tree = nodesOf(0).find((n) => n.kind === 'tree');
  // The one who gathers says a time far in the past; the server puts its own in.
  assert.equal(a.net.send({ k: 'gather', node: tree.id, t: 5 }).ok, true);
  await until(() => b.net.state.gone[tree.id], 'b sees the tree cut');
  await until(() => a.net.state.rev === b.net.state.rev && a.seen.states.some(([, w]) => w.why === 'mine'), 'confirmed');
  assert.ok(Math.abs(b.net.state.gone[tree.id] - Date.now() / 1000) < 5, 'cut now, by the server\'s clock');
  assert.deepEqual(a.net.state, b.net.state);
  assert.equal(b.net.send({ k: 'gather', node: tree.id, t: b.net.clock() }).error, 'gone');
  assert.equal(b.net.state.inv.a.wood, 17);
});

test('a post founds a port at home; freight and trade go by the clock of the server, and both end with the same sea', async (t) => {
  const { open } = await start(t);
  const a = open('island0009', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0009', KEY_B);
  await until(() => b.net.seat, 'b');
  useSea(a.net.state.seed);
  const same = () => until(() => a.net.state.rev === b.net.state.rev && JSON.stringify(a.net.state) === JSON.stringify(b.net.state), 'the same sea');
  assert.equal(a.net.send({ k: 'mode', free: true }).ok, true);
  assert.equal(a.net.send({ k: 'station', kind: 'post', at: [6, 14], yaw: 0 }).ok, true);
  await until(() => b.net.state.ports[0]?.post, 'b sees the port founded');
  const port = portOf(b.net.state, 0);
  // The boat lies at the home pier: the board's first freight goes into the hold, on the server's clock.
  const offer = boardOf(b.net.state, 0, b.net.clock())[0];
  assert.equal(b.net.send({ k: 'take', port: 0, offer: offer.id, t: b.net.clock() }).ok, true);
  await until(() => a.net.state.cargo.length === 1, 'a sees the freight aboard');
  await same();
  assert.equal(cargoIn(a.net.state), offer.n);
  assert.equal(a.net.send({ k: 'take', port: 0, offer: offer.id, t: a.net.clock() }).error, 'offer');
  assert.equal(a.net.send({ k: 'deliver', id: offer.id, t: a.net.clock() }).error, 'far');
  // Selling at the port what it wants, out of one's own bag.
  const want = port.wants[0], coins = a.net.state.coins;
  assert.equal(a.net.send({ k: 'sell', port: 0, item: want, n: 1, bag: 'me', t: a.net.clock() }).error, 'need');
  assert.equal(a.net.send({ k: 'buy', port: 0, item: port.makes[0], n: 1, bag: 'me', t: a.net.clock() }).error, 'stock', 'a new port\'s shelves start bare');
  await same();
  assert.equal(a.net.state.coins, coins);
  assert.ok(Math.abs(a.net.clock() - Date.now() / 1000) < 5);
  assert.equal(portView(a.net.state, 0, a.net.clock()).title, 'pouso');
});

test('a third person finds the sea full; the same key from another device takes the same seat', async (t) => {
  const { open } = await start(t);
  const a = open('island0002', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0002', KEY_B);
  await until(() => b.net.seat, 'b');
  const c = open('island0002', KEY_C);
  await until(() => c.net.status === 'full', 'c refused');
  assert.equal(c.net.seat, null);
  const phone = open('island0002', KEY_A);
  await until(() => phone.net.seat, 'the phone');
  assert.equal(phone.net.seat, 'a');
});

test('the sea is there when only one comes back: it is kept on disk, without the keys in the clear', async (t) => {
  const first = await start(t);
  const a = first.open('island0003', KEY_A);
  await until(() => a.net.seat, 'a');
  a.net.send({ k: 'mode', free: true });
  a.net.send({ k: 'build', c: room(0), style: 'v' });
  a.net.send({ k: 'rest', pos: [10, 2.4, 20], yaw: 1, aboard: false });
  await until(() => a.seen.states.some(([s, w]) => w.why === 'mine' && s.rest.a && s.built[room(0).join(',')]), 'confirmed');
  a.net.close();
  await until(() => fs.existsSync(path.join(first.dataDir, 'island0003.json')), 'the file');
  await new Promise((r) => setTimeout(r, 80));
  const text = fs.readFileSync(path.join(first.dataDir, 'island0003.json'), 'utf8');
  assert.equal(text.includes(KEY_A), false);

  const second = await start(t, first.dataDir);
  const b = second.open('island0003', KEY_B);
  await until(() => b.net.seat, 'b, alone, another day');
  assert.equal(b.net.seat, 'b');
  assert.equal(b.net.state.built[room(0).join(',')], 'v');
  assert.deepEqual(b.net.state.rest.a.pos, [10, 2.4, 20]);
  assert.equal(b.net.send({ k: 'build', c: room(1), style: 's' }).ok, true);
});

test('a connection that drops comes back, and what was done meanwhile is done once', async (t) => {
  const { open, server } = await start(t);
  const a = open('island0004', KEY_A);
  await until(() => a.net.seat, 'a');
  const b = open('island0004', KEY_B);
  await until(() => b.net.seat, 'b');
  const before = Object.keys(a.net.state.built).length;
  server.dropConnections();
  await until(() => a.net.status === 'offline', 'a offline');
  assert.equal(a.net.send({ k: 'build', c: room(0), style: 'v' }).ok, true);
  assert.equal(a.net.send({ k: 'build', c: room(1), style: 'v' }).ok, true);
  assert.equal(Object.keys(a.net.state.built).length, before + 2);
  await until(() => a.net.status === 'online' && b.net.status === 'online', 'both back', 6000);
  await until(() => Object.keys(b.net.state.built).length === before + 2, 'b sees both rooms', 6000);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(Object.keys(a.net.state.built).length, before + 2);
  assert.deepEqual(a.net.state.built, b.net.state.built);
});

test('the server serves the game and nothing else of its folder', async (t) => {
  const { port } = await start(t);
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`);
  assert.equal((await get('/')).status, 200);
  assert.match((await get('/src/world/rules.js')).headers.get('content-type'), /javascript/);
  for (const p of ['/server/server.mjs', '/test/rules.test.js', '/package.json/../server/rooms.mjs', '/.gitignore', '/src/.hidden', '/nope.js']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('the globe of a sea is made once by the server, kept beside it, sent at welcome (gzipped when large) and installed by the client', async (t) => {
  const { open, dataDir } = await start(t);
  const got = [];
  const a = open('island0007', KEY_A, { onGlobe: (g) => got.push(g) });
  await until(() => a.net.seat && got.length, 'a welcomed with a globe');
  const file = path.join(dataDir, 'island0007.globe.json');
  assert.ok(fs.existsSync(file), 'kept as <id>.globe.json beside the sea');
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(fs.statSync(file).size > 100000, 'big enough to be sent compressed');
  assert.equal(got[0].tag, kept.tag, 'the page has what the server kept');
  assert.equal(got[0].islands.length, kept.islands.length);
  const state = a.net.state;
  assert.equal(useSea(state.seed).length, 26 + kept.islands.length, 'and the rules of the page have it installed');
  const before = fs.statSync(file).mtimeMs;
  // Opened again by someone else, and after the server's memory of the sea is gone: the same globe, not made again.
  const b = open('island0007', KEY_B, { onGlobe: (g) => got.push(g) });
  await until(() => b.net.seat && got.length === 2, 'b welcomed');
  assert.equal(got[1].tag, kept.tag);
  assert.equal(fs.statSync(file).mtimeMs, before);
});

test('a sea that existed before the globe gets its globe, and its version-8 state brought forward, when it is opened', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'negativo-test-'));
  const { createIsland } = await import('../src/world/rules.js');
  const s = createIsland('island0008'); delete s.areas; s.v = 8;
  fs.writeFileSync(path.join(dataDir, 'island0008.json'), JSON.stringify({ state: s, keys: { a: null, b: null }, last: { a: 0, b: 0 } }));
  const { open } = await start(t, dataDir);
  const got = [];
  const a = open('island0008', KEY_A, { onGlobe: (g) => got.push(g) });
  await until(() => a.net.seat && got.length, 'a welcomed');
  assert.equal(a.net.state.v, 10);
  assert.deepEqual(a.net.state.areas, { 0: 1 });
  assert.ok(fs.existsSync(path.join(dataDir, 'island0008.globe.json')));
});
