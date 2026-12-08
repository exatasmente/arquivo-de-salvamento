// Two people on one sea, for real: the server on a free port with its seas in a temporary folder, a computer and
// a phone as two separate browsers, one creating the sea and the other entering by the invitation. Checks the
// seats, that each sees the other, that rooms of both architectures built by one stand for the other, that one
// boards the boat, takes the helm and moves it while the other watches it go, and that the sea is there, with
// the boat where it was left, when one comes back alone. Also the yard (haul, change, launch) and the engine.
//
//   node tools/online-check.mjs        (env: OUT=<dir> for screenshots)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../../tools/browser.mjs';
import { createServer } from '../server/server.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const OUT = (process.env.OUT || path.join(os.tmpdir(), 'mar-aberto-online')).replace(/\/?$/, '/');
fs.mkdirSync(OUT, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mar-aberto-online-seas-'));
const server = createServer({ dataDir, log: () => {} });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const fails = [], errors = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); return c; };
const watch = (p, tag) => {
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
};
const browser = await launch(chromium, { args: ['--mute-audio'] });
const enter = async (p, how) => { await p.waitForFunction(() => window.__game?.enter, null, { timeout: 20000 }); await p.evaluate((o) => __game.enter(o), how); await p.waitForFunction(() => window.__game?.G.state && window.__game.G.seat && window.__game.world, null, { timeout: 120000 }); };   // until the world draws far islands by block, entering takes ~40 s with the globe's 260 lands
const state = (p) => p.evaluate(() => __game.G.state);
const until = (p, fn, arg, what, timeout = 8000) => p.waitForFunction(fn, arg, { timeout }).then(() => ok(true, what), () => ok(false, what));
const boatOf = (p) => p.evaluate(() => ({ x: __game.G.boat.x, z: __game.G.boat.z, h: __game.G.boat.h }));

try {
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const a = await desk.newPage(); watch(a, 'computer');
  await a.goto(BASE);
  await enter(a, { create: true });                // Novo mar
  ok(await a.evaluate(() => __game.G.seat) === 'a', 'the one who creates the sea sits on seat a');
  ok(await a.evaluate(() => __game.net.mode === 'online' && __game.net.status === 'online'), 'the computer is online');
  ok(await a.evaluate(() => !__game.world.standin), 'the real world is drawing');
  // The globe: made by the server, kept beside the sea, installed in the page (not made there).
  const world = await a.evaluate(async () => { const I = await import('./src/world/island.js'); return { islands: I.islands().length, areas: I.areas().length, continents: I.continents().length, home: I.areaAt(0, 0).name }; });
  ok(world.islands > 200 && world.areas > 30 && world.continents === 4, `the server's globe is installed: ${world.islands} islands, ${world.areas} areas, ${world.continents} continents, home waters ${world.home}`);
  ok(fs.readdirSync(dataDir).some((f) => f.endsWith('.globe.json')), 'the globe is kept beside the sea as <id>.globe.json');
  const invite = await a.evaluate(() => __game.net.inviteLink());
  ok(/#[a-z0-9]{8,24}$/.test(invite), `the invitation carries the sea and no key: ${invite.replace(/^.*#/, '#')}`);
  await a.keyboard.press('Escape');

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const b = await phone.newPage(); watch(b, 'phone');
  await b.goto(invite);
  await enter(b);                                  // Entrar no mar do link
  ok(await b.evaluate(() => __game.G.seat) === 'b', 'the invited one sits on seat b');
  await until(a, () => __game.net.peer, null, 'the computer sees the phone arrive');
  await until(b, () => __game.net.peer, null, 'the phone sees the computer there');
  const clocks = [await a.evaluate(() => __game.net.clock()), await b.evaluate(() => __game.net.clock())];
  ok(Math.abs(clocks[0] - clocks[1]) < 1.5, `one clock for both (${(clocks[0] - clocks[1]).toFixed(2)} s apart)`);

  // Gathering and making: what one cuts the other finds cut; each pays for the room they build.
  const tree = await a.evaluate(async () => { const N = await import('./src/world/nodes.js'); return N.nodesOf(0).find((n) => n.kind === 'tree').id; });
  ok((await a.evaluate((id) => __game.net.send({ k: 'gather', node: id, t: __game.net.clock() }), tree)).ok, 'the computer cuts a tree');
  await until(b, (id) => __game.G.state.gone[id] && __game.G.state.inv.a.wood === 17, tree, 'the phone finds it cut, and the wood in the other\'s bag');
  ok((await b.evaluate((id) => __game.net.send({ k: 'gather', node: id, t: __game.net.clock() }), tree)).error === 'gone', 'and cannot cut it again yet');
  ok(await b.evaluate((id) => __game.world.isGone?.(id) ?? true, tree), 'the phone\'s island shows the stump');
  ok((await b.evaluate(() => __game.net.send({ k: 'craft', recipe: 'rope' }))).ok, 'the phone makes a rope by hand');
  ok((await b.evaluate(() => __game.net.send({ k: 'move', from: 'me', to: 'stash', item: 'rope', n: 1 }))).ok, 'and leaves it in the stash');
  await until(a, () => __game.G.state.stash.rope === 1, null, 'the computer finds the rope in the stash');
  const cell = await a.evaluate(async () => { const I = await import('./src/world/island.js'); return [-4, I.baseLevel(-4, -16), -16]; });
  ok(await a.evaluate(() => __game.G.state.free === false), 'a new sea starts with rooms costing their materials');
  ok((await a.evaluate((c) => __game.net.send({ k: 'build', c, style: 'v' }), cell)).ok, 'the computer builds a village room');
  await until(b, (k) => __game.G.state.built[k] === 'v' && __game.G.state.inv.a.wood === 14 && __game.G.state.inv.a.stone === 8, cell.join(','), 'the phone has it, and the computer\'s bag paid for it');
  ok((await b.evaluate((c) => __game.net.send({ k: 'build', c: [c[0], c[1] + 1, c[2]], style: 's' }), cell)).error === 'need', 'the phone cannot pay for a solar room yet');
  ok((await b.evaluate(() => __game.net.send({ k: 'mode', free: true }))).ok, 'the phone sets the sea free of costs');
  ok((await b.evaluate((c) => __game.net.send({ k: 'build', c: [c[0], c[1] + 1, c[2]], style: 's' }), cell)).ok, 'and builds the solar room on top');
  await until(a, (k) => __game.G.state.built[k] === 's', [cell[0], cell[1] + 1, cell[2]].join(','), 'the computer has it');
  await until(a, () => true, null, 'settled');
  await a.waitForTimeout(300);
  ok(JSON.stringify(await state(a)) === JSON.stringify(await state(b)), 'the two seas are the same');

  // The yard at home: the computer hauls the boat out, the phone lengthens it and stands an engine in it, the
  // computer cannot launch a ship with no wheel, and launches the one they made; both draw the same ship.
  const yard = (await state(a)).stations.find((st) => st.kind === 'yard');
  ok(Boolean(yard), 'the home island has a yard from the first day');
  const lenOf = (p) => p.evaluate(() => __game.world.boat().dims.length);
  const len0 = await lenOf(a);
  ok((await a.evaluate((id) => __game.net.send({ k: 'haul', yard: id }), yard.id)).ok, 'the computer hauls the boat out');
  await until(b, () => __game.G.state.slip && __game.world.boat().onSlip, null, 'the phone sees it on the slip');
  const berth = await a.evaluate(async (y) => (await import('./src/world/rules.js')).berthOf(y), yard);
  await a.waitForTimeout(800);
  ok([await boatOf(a), await boatOf(b)].every((p) => Math.hypot(p.x - berth.x, p.z - berth.z) < 1), 'and the boat stands at the berth on both screens');
  ok((await b.evaluate(() => __game.net.send({ k: 'ship', add: { c: [-3, 0, 0], kind: 'h' } }))).ok, 'the phone adds a hull cell at the stern');
  ok((await b.evaluate(() => __game.net.send({ k: 'ship', part: { kind: 'engine', at: [0, 0, -1] } }))).ok, 'and stands an engine in the hold');
  await until(a, () => __game.G.state.slip?.design.cells['-3,0,0'] === 'h' && __game.G.state.slip.design.parts.some((p) => p.kind === 'engine'), null, 'the computer has the phone\'s changes on the slip');
  ok((await a.evaluate(() => __game.net.send({ k: 'ship', unpart: [-1, 0, 0] }))).ok, 'the computer takes the wheel off');
  ok((await a.evaluate(() => __game.net.send({ k: 'float' }))).error === 'helm', 'and a ship with no wheel does not go down the slip');
  ok((await a.evaluate(() => __game.net.send({ k: 'ship', part: { kind: 'helm', at: [-1, 0, 0] } }))).ok, 'the wheel goes back');
  await a.screenshot({ path: OUT + '0-computer-ship-on-the-slip.png' });
  await b.screenshot({ path: OUT + '0-phone-ship-on-the-slip.png' });
  ok((await a.evaluate(() => __game.net.send({ k: 'float' }))).ok, 'the computer launches the ship');
  await until(b, () => !__game.G.state.slip && !__game.world.boat().onSlip && __game.G.state.boat.design?.parts.some((p) => p.kind === 'engine'), null, 'the phone sees it afloat, with its engine');
  const out = await a.evaluate(async (y) => (await import('./src/world/rules.js')).launchOf(y), yard);
  await a.waitForTimeout(800);
  ok([await boatOf(a), await boatOf(b)].every((p) => Math.hypot(p.x - out.x, p.z - out.z) < 1), 'it lies where the slip ends, on both screens');
  await until(a, (l) => __game.world.boat().dims.length > l + 1, len0, 'the computer draws the longer ship', 30000);
  await until(b, (l) => __game.world.boat().dims.length > l + 1, len0, 'and so does the phone', 30000);
  ok(Math.abs(await lenOf(a) - await lenOf(b)) < 0.01, 'the same ship on both');
  ok(JSON.stringify(await state(a)) === JSON.stringify(await state(b)), 'and the two seas are still the same');

  // The computer goes down the pier, boards, takes the helm and rows out; the phone watches from the pier.
  const pier = await a.evaluate(async () => { const I = await import('./src/world/island.js'); const p = I.islands()[0].dock, d = p.d1 - 6; const at = (across) => [p.x + p.c * d - p.s * across, p.y, p.z + p.s * d + p.c * across]; return { near: at(1.3), back: at(-0.8), land: [p.x + p.c * (p.d0 + 3), p.y, p.z + p.s * (p.d0 + 3)] }; });
  await a.evaluate(() => { const g = __game, bt = g.world.boat(), p = bt.toWorld(bt.boardAt[0]); g.me.pos = [p[0], p[1], p[2]]; });
  await b.evaluate(([pos, look]) => { const m = __game.me; m.pos = pos; m.yaw = Math.atan2(-(look[0] - pos[0]), -(look[2] - pos[2])); m.pitch = -0.1; }, [pier.land, pier.near]);
  await a.waitForTimeout(600);
  await a.keyboard.press('KeyE');
  await until(a, () => __game.G.aboard, null, 'the computer boards the boat');
  await until(b, () => __game.peer.aboard, null, 'the phone sees the computer aboard');
  await a.evaluate(() => { const h = __game.world.boat().helmAt; __game.G.local = [h[0], h[1]]; });
  await a.waitForTimeout(400);
  await a.keyboard.press('KeyE');
  await until(a, () => __game.G.helm && __game.G.state.boat.helm === 'a', null, 'the computer takes the helm');
  await until(b, () => __game.G.state.boat.helm === 'a', null, 'the phone knows who has the helm');
  ok((await b.evaluate(() => __game.net.send({ k: 'helm', on: true }))).error === 'helm-taken', 'the phone cannot take it meanwhile');
  // The engine: the throttle is set at the wheel and left; the phone sees it set and the ship go with no sail and no oar.
  const cold = await boatOf(a);
  await a.keyboard.press('KeyR'); await a.keyboard.press('KeyR');
  await until(b, () => __game.G.boat.throttle > 0.2, null, 'the phone sees the throttle pushed ahead');
  await a.waitForTimeout(6000);
  const steamed = await boatOf(a), steamSeen = await boatOf(b);
  ok(Math.hypot(steamed.x - cold.x, steamed.z - cold.z) > 2 && (await state(a)).boat.sail === 0, `the ship goes under its engine alone (${Math.hypot(steamed.x - cold.x, steamed.z - cold.z).toFixed(1)} m in 6 s)`);
  ok(Math.hypot(steamSeen.x - steamed.x, steamSeen.z - steamed.z) < 3, 'and the phone sees it where it is');
  await b.screenshot({ path: OUT + '1a-phone-watches-it-steam.png' });
  await a.keyboard.press('KeyF'); await a.keyboard.press('KeyF');
  await until(b, () => Math.abs(__game.G.boat.throttle) < 0.05, null, 'the phone sees the engine stopped');
  const before = await boatOf(a);
  await a.keyboard.down('ArrowUp'); await a.waitForTimeout(9000); await a.keyboard.up('ArrowUp');
  const after = await boatOf(a), seen = await boatOf(b);
  const made = Math.hypot(after.x - before.x, after.z - before.z);
  ok(made > 4, `the boat rowed out ${made.toFixed(1)} m`);
  ok(Math.hypot(seen.x - after.x, seen.z - after.z) < 3, `and the phone sees it where it is (${Math.hypot(seen.x - after.x, seen.z - after.z).toFixed(1)} m off)`);
  await b.screenshot({ path: OUT + '1-phone-watches-the-boat.png' });
  await a.screenshot({ path: OUT + '1-computer-at-the-helm.png' });
  // Hands off the wheel: the boat sails on, still the computer's to sail, and the phone keeps seeing it move.
  await a.keyboard.press('KeyE');
  await until(a, () => !__game.G.helm && __game.G.state.boat.helm === null && __game.G.state.boat.under === 'a', null, 'the computer lets go of the wheel and keeps the watch');
  await until(b, () => __game.G.state.boat.helm === null && __game.G.state.boat.under === 'a', null, 'the phone sees the wheel free and the boat under way');
  const loose = await boatOf(a);
  await a.waitForTimeout(4000);
  const drifted = await boatOf(a), seenLoose = await boatOf(b);
  ok(Math.hypot(drifted.x - loose.x, drifted.z - loose.z) > 0.5, `with nobody at the wheel the boat carries on (${Math.hypot(drifted.x - loose.x, drifted.z - loose.z).toFixed(1)} m in 4 s)`);
  ok(Math.hypot(seenLoose.x - drifted.x, seenLoose.z - drifted.z) < 3, 'and the phone still sees it where it is');
  // The phone comes aboard and takes the wheel: the watch changes hands, and now the computer follows the phone's boat.
  await b.evaluate(() => { const g = __game, bt = g.world.boat(), p = bt.toWorld(bt.boardAt[0]); g.me.pos = [p[0], p[1], p[2]]; });
  await b.waitForTimeout(500);
  await b.keyboard.press('KeyE');
  await b.waitForTimeout(800);
  // Said when the boarding does not happen: where the phone stands against the boat's boarding places (this step starts the chain that ends at the dinghy).
  if (!(await b.evaluate(() => __game.G.aboard))) console.log('diag  ' + JSON.stringify(await b.evaluate(() => { const g = __game, bt = g.world.boat(); return { me: g.me.pos.map((v) => Math.round(v * 10) / 10), boat: [g.G.boat.x, g.G.boat.z].map((v) => Math.round(v * 10) / 10), points: bt.boardAt.map((p) => bt.toWorld(p).map((v) => Math.round(v * 10) / 10)), swim: g.G.swim, mode: g.G.mode }; })));
  await until(b, () => __game.G.aboard, null, 'the phone boards the boat at sea');
  await until(a, () => __game.peer.aboard, null, 'the computer sees the phone aboard');
  await b.evaluate(() => { const h = __game.world.boat().helmAt; __game.G.local = [h[0], h[1]]; });
  await b.waitForTimeout(400);
  await b.keyboard.press('KeyE');
  await until(b, () => __game.G.helm && __game.G.state.boat.helm === 'b' && __game.G.state.boat.under === 'b', null, 'the phone takes the wheel, and the watch with it');
  await until(a, () => __game.G.state.boat.under === 'b', null, 'the computer knows the watch changed hands');
  const handed = await boatOf(a);
  await b.keyboard.down('ArrowUp'); await b.waitForTimeout(5000); await b.keyboard.up('ArrowUp');
  const [atA, atB] = [await boatOf(a), await boatOf(b)];
  ok(Math.hypot(atB.x - handed.x, atB.z - handed.z) > 1.5, `the phone rows the boat on (${Math.hypot(atB.x - handed.x, atB.z - handed.z).toFixed(1)} m)`);
  ok(Math.hypot(atA.x - atB.x, atA.z - atB.z) < 3, `and the computer, a passenger now, sees it where it is (${Math.hypot(atA.x - atB.x, atA.z - atB.z).toFixed(1)} m apart)`);
  await a.screenshot({ path: OUT + '1b-computer-passenger.png' });
  // The anchor: the watch drops it and the boat stays there for both.
  await b.keyboard.press('KeyJ');
  await until(b, () => __game.G.state.boat.under === null && __game.G.state.boat.sail === 0, null, 'the phone drops the anchor');
  await until(a, () => __game.G.state.boat.under === null, null, 'the computer sees the boat at anchor');
  const left = (await state(b)).boat;
  await a.waitForTimeout(2000);
  const still = [await boatOf(a), await boatOf(b)];
  ok(still.every((p) => Math.hypot(p.x - left.x, p.z - left.z) < 2), 'and it lies still, in the same place, on both screens');

  // The dinghy: the computer lowers it beside the anchored boat, steps in and rows; the phone sees it go.
  const dinOf = (p) => p.evaluate(() => ({ x: __game.G.din.x, z: __game.G.din.z, on: __game.G.state.dinghy.on, oars: __game.G.state.dinghy.oars }));
  await a.keyboard.press('KeyK');
  await until(a, () => __game.G.state.dinghy.on === 'water', null, 'the computer lowers the dinghy');
  await until(b, () => __game.G.state.dinghy.on === 'water', null, 'the phone sees it in the water');
  const reach = await a.evaluate(() => {
    // The place on deck nearest the dinghy, wherever this ship's davit put it.
    const g = __game, bt = g.world.boat(), d = bt.dims; let best = null;
    for (let z = Math.min(d.zBow, d.zStern); z <= Math.max(d.zBow, d.zStern); z += 0.25) for (let x = -d.beam / 2; x <= d.beam / 2; x += 0.25) {
      const y = bt.stand?.(x, z, d.deck) ?? bt.deck([x, z]); if (y == null) continue;
      const w = bt.toWorld([x, y, z]), dist = Math.hypot(w[0] - g.G.din.x, w[2] - g.G.din.z);
      if (!best || dist < best.dist) best = { p: [x, z], dist };
    }
    g.G.local = best.p; return best.dist;
  });
  ok(reach < 3, `the dinghy lies within a step of the deck (${reach.toFixed(1)} m)`);
  await a.waitForTimeout(500);
  await a.keyboard.press('KeyE');
  await until(a, () => __game.G.inDin, null, 'the computer steps into the dinghy');
  await a.keyboard.press('KeyE');
  await until(b, () => __game.G.state.dinghy.oars === 'a', null, 'the phone sees the computer at the oars');
  ok((await b.evaluate(() => __game.net.send({ k: 'oars', on: true }))).error === 'oars-taken', 'the phone cannot take them meanwhile');
  const d0 = await dinOf(a);
  await a.keyboard.down('KeyW'); await a.waitForTimeout(5000); await a.keyboard.up('KeyW');
  const [dA, dB] = [await dinOf(a), await dinOf(b)];
  ok(Math.hypot(dA.x - d0.x, dA.z - d0.z) > 3, `the dinghy is rowed off (${Math.hypot(dA.x - d0.x, dA.z - d0.z).toFixed(1)} m)`);
  ok(Math.hypot(dA.x - dB.x, dA.z - dB.z) < 2.5, `and the phone sees it where it is (${Math.hypot(dA.x - dB.x, dA.z - dB.z).toFixed(1)} m off)`);
  await b.screenshot({ path: OUT + '1c-phone-sees-the-dinghy.png' });
  await a.keyboard.press('KeyE');
  await until(b, () => __game.G.state.dinghy.oars === null, null, 'the oars are shipped and the dinghy stays');
  const lying = (await state(b)).dinghy;
  ok(Math.hypot(lying.x - dA.x, lying.z - dA.z) < 3 && lying.on === 'water', 'where it was left');

  // Swimming: the computer goes over the dinghy's side on purpose; the phone sees a swimmer, and the dinghy stays.
  await a.keyboard.press('KeyC');
  await until(a, () => __game.G.swim && !__game.G.inDin && !__game.G.aboard, null, 'the computer jumps into the water');
  await until(b, () => (__game.peer.flags & 4096) > 0 && (__game.peer.flags & 16) === 0, null, 'the phone gets a swimmer, not someone aboard');
  await until(b, () => { const av = __game.peer.avatar; return (av?._av ?? av)?.pose?.swimming === true; }, null, 'and the body it draws swims');
  const feet = await a.evaluate(() => ({ y: __game.me.pos[1], top: __game.world.floatY(__game.me.pos[0], __game.me.pos[2]) }));
  ok(Math.abs(feet.y - feet.top) < 0.7, `the swimmer rides the sea (${(feet.y - feet.top).toFixed(2)} m off the floating height)`);
  const afloat = (await state(b)).dinghy;
  ok(afloat.on === 'water' && afloat.oars === null && Math.hypot(afloat.x - lying.x, afloat.z - lying.z) < 0.1, 'the dinghy stays where it lay, nobody at its oars');
  await b.screenshot({ path: OUT + '1d-phone-sees-the-swimmer.png' });
  await a.keyboard.press('KeyE');
  await until(a, () => __game.G.inDin && !__game.G.swim, null, 'the computer climbs back in over the dinghy\'s side');
  await until(b, () => (__game.peer.flags & 4096) === 0 && __game.peer.inDin, null, 'the phone sees it in the dinghy again');

  // The phone leaves and comes back another day: the rooms and the boat are as they were left.
  await b.close();
  await until(a, () => !__game.net.peer, null, 'the computer sees the phone leave');
  const b2 = await phone.newPage(); watch(b2, 'phone again');
  await b2.goto(BASE);
  await enter(b2);
  ok(await b2.evaluate(() => __game.G.seat) === 'b', 'the phone comes back to its own seat');
  const s = await state(b2);
  ok(s.built[cell.join(',')] === 'v' && Math.hypot(s.boat.x - left.x, s.boat.z - left.z) < 0.1 && s.dinghy.on === 'water' && Math.hypot(s.dinghy.x - lying.x, s.dinghy.z - lying.z) < 0.1, 'and finds the rooms, the boat and the dinghy as they were left');
  await b2.screenshot({ path: OUT + '2-phone-back.png' });

  const third = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await third.goto(invite);
  await third.waitForFunction(() => window.__game?.enter); await third.evaluate(() => __game.enter());
  await third.waitForFunction(() => window.__game?.net?.status === 'full', null, { timeout: 8000 }).then(() => ok(true, 'a third person is told the sea is full'), () => ok(false, 'a third person is told the sea is full'));
} catch (err) {
  ok(false, `the check itself broke: ${err.message.split('\n')[0]}`);
} finally {
  await browser.close();
  server.dropConnections(); server.closeAllConnections?.(); await new Promise((r) => server.close(r));
  fs.rmSync(dataDir, { recursive: true, force: true });
}
ok(errors.length === 0, `no console error (${errors.length})`);
for (const e of errors.slice(0, 12)) console.log('      ' + e);
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall passed', '· screenshots in', OUT);
process.exit(fails.length ? 1 : 0);
