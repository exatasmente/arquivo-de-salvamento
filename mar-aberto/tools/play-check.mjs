// A smoke of Mar Aberto in a controlled browser: it enters by `__game.enter({ local: true })` (past the first page),
// opens the caderno's pack, chart and pause, makes one thing, takes the wheel, and reports every console error. The game is read through
// `window.__game`; nothing here depends on the old HTML. The long play (sailing, the yard, the towns) is tried by hand.
//
//   node tools/play-check.mjs          (env: OUT=<dir> for the screenshots, PLAYWRIGHT_CORE=<path>)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const OUT = (process.env.OUT || '/tmp/mar-aberto-play').replace(/\/?$/, '/');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${srv.address().port}/mar-aberto/?choose`;
const fails = [], errors = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); return c; };
const browser = await launch(chromium, { args: ['--mute-audio'] });

for (const [tag, vp, touch] of [['desktop', { width: 1000, height: 640 }, false], ['celular', { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(URL_);
  await p.waitForFunction(() => window.__game?.enter, null, { timeout: 30000 });
  await p.screenshot({ path: `${OUT}${tag}-primeira-pagina.png` });
  ok(await p.evaluate(() => __game.enter({ local: true })), `${tag}: __game.enter({ local: true }) starts a game`);
  await p.waitForFunction(() => window.__game?.G.state && window.__game.world, null, { timeout: 60000 });
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => document.querySelectorAll('canvas').length === 1 && document.querySelectorAll('#first').length === 0), `${tag}: one canvas in the page`);
  // the HUD: what the look rests on is drawn small at the foot, never as a word in the world
  ok(await p.evaluate(() => !__game.G.wordBy), `${tag}: no word bubble in the world`);
  // the caderno: Tab the pack, M the chart, Esc the pause; each frees the pointer and takes presses
  await p.evaluate(() => __game.emit('bag')); await p.waitForTimeout(400);
  ok(await p.evaluate(() => __game.book.isOpen && __game.book.tab === 'pack' && __game.controls.mode === 'panel'), `${tag}: the pack opens`);
  await p.screenshot({ path: `${OUT}${tag}-mochila.png` });
  await p.evaluate(() => __game.emit('chart')); await p.waitForTimeout(500);
  ok(await p.evaluate(() => __game.book.tab === 'chart'), `${tag}: M turns to the chart`);
  await p.screenshot({ path: `${OUT}${tag}-carta.png` });
  await p.evaluate(() => __game.book.close()); await p.waitForTimeout(200);
  await p.evaluate(() => __game.openBook('pause')); await p.waitForTimeout(400);
  ok(await p.evaluate(() => __game.book.tab === 'pause'), `${tag}: the pause opens`);
  await p.screenshot({ path: `${OUT}${tag}-pausa.png` });
  // making one thing: Fazer, the first hand recipe, "Fazer 1"
  await p.evaluate(() => { const G = __game.G, inv = G.net.state.inv[G.seat]; Object.assign(inv, { wood: 10, stone: 10, fiber: 10 }); __game.openBook('make'); __game.book.state.makeSel = 'rope'; __game.overlay.invalidate(); });
  await p.waitForTimeout(400);
  const made = await p.evaluate(() => { const before = __game.G.net.state.inv[__game.G.seat].rope ?? 0; __game.overlay.focusOn('make:0'); __game.overlay.ok(false); return [before, __game.G.net.state.inv[__game.G.seat].rope ?? 0]; });
  ok(made[1] === made[0] + 1, `${tag}: "Fazer 1" makes one rope (${made.join(' -> ')})`);
  await p.evaluate(() => __game.book.close());
  // the pack: from deep water the balloon lifts, the wing unfolds, the motor pushes it, and it comes down on ground and on water
  const spots = await p.evaluate(async () => {
    const I = await import('./src/world/island.js'), at = (r, a) => [Math.cos(a) * r, 63 + Math.sin(a) * r];
    let water = null, land = null;
    for (let r = 30; r < 500 && !water; r += 15) for (let i = 0; i < 24 && !water; i++) { const [x, z] = at(r, (i / 24) * 6.283); if (I.groundY(x, z) === null && I.depthAt(x, z) > 3) water = [x, z]; }
    // a heading from the spawn that stays over dry ground for 70 m
    for (let i = 0; i < 24 && !land; i++) { const a = (i / 24) * 6.283; let all = true; for (let r = 4; r <= 70; r += 6) { const x = 6.9 + Math.cos(a) * r, z = 63.5 + Math.sin(a) * r; if (I.groundY(x, z) === null) { all = false; break; } } if (all) land = a; }
    return { water, land };
  });
  ok(Boolean(spots.water), `${tag}: deep water found near home`);
  if (spots.water) {
    const W = vp.width, H = vp.height, R = 46, ax = W - 20 - R, ay = H - 26 - R;
    await p.evaluate(([x, z]) => { __game.me.pos = [x, __game.world.floatY(x, z, __game.G.net.clock()), z]; __game.G.swim = true; }, spots.water);
    await p.waitForTimeout(700);
    ok(await p.evaluate(() => __game.G.swim && !__game.G.fly), `${tag}: swimming in deep water`);
    await p.screenshot({ path: `${OUT}${tag}-voo-0-agua.png` });
    if (touch) await p.touchscreen.tap(ax - 118, ay - 96); else await p.keyboard.press('KeyL');
    ok(await p.waitForFunction(() => __game.G.fly?.mode === 'inflate' || __game.G.fly?.mode === 'rise', null, { timeout: 4000 }).then(() => true, () => false), `${tag}: the pack opens in the water and the balloon inflates`);
    await p.waitForTimeout(1200); await p.screenshot({ path: `${OUT}${tag}-voo-1-balao.png` });
    ok(await p.waitForFunction(() => (__game.flightNow()?.agl ?? 0) > 22, null, { timeout: 20000 }).then(() => true, () => false), `${tag}: the balloon rises`);
    await p.screenshot({ path: `${OUT}${tag}-voo-2-sobe.png` });
    if (touch) await p.touchscreen.tap(ax, ay); else await p.keyboard.press('KeyL');
    ok(await p.waitForFunction(() => __game.G.fly?.mode === 'wing', null, { timeout: 6000 }).then(() => true, () => false), `${tag}: let go, the wing unfolds`);
    await p.evaluate(() => __game.emit('thrStep', true, 1)); await p.waitForTimeout(3500);
    const fast = await p.evaluate(() => __game.flightNow()?.speed ?? 0);
    ok(fast > 14, `${tag}: with the motor it flies faster than the glide (${fast.toFixed(1)} m/s)`);
    await p.screenshot({ path: `${OUT}${tag}-voo-3-asa.png` });
    // down on the ground (the wing is put over dry ground, low), then on the water
    if (spots.land !== null) {
      await p.evaluate((a) => { const f = __game.G.fly; f.pos = [6.9, 3.2, 63.5]; f.psi = Math.atan2(-Math.cos(a), -Math.sin(a)); f.throttle = 0; f.charge = 0; f.V = 12.4; f.gam = -0.12; f.alpha = 0.17; __game.G.flyThr = 0; }, spots.land);
      ok(await p.waitForFunction(() => !__game.G.fly, null, { timeout: 25000 }).then(() => true, () => false), `${tag}: the wing comes down`);
      ok(await p.evaluate(async () => { const I = await import('./src/world/island.js'); return !__game.G.swim && I.groundY(__game.me.pos[0], __game.me.pos[2]) !== null; }), `${tag}: it lands on ground and the person stands`);
      await p.waitForTimeout(1200); await p.screenshot({ path: `${OUT}${tag}-voo-4-terra.png` });
    }
    await p.evaluate(([x, z]) => { __game.G.pack = { charge: 1, gas: true, rest: 0 }; __game.me.pos = [x, __game.world.floatY(x, z, __game.G.net.clock()), z]; __game.G.swim = true; }, spots.water);
    await p.waitForTimeout(500); await p.evaluate(() => __game.emit('wings')); await p.waitForTimeout(800);
    await p.evaluate(async ([x, z]) => { const F = await import('./src/flight.js'), g = __game.G; g.fly = Object.assign(F.start([x, 1.6, z], { heading: 1 }), { mode: 'wing', V: 12.4, gam: -0.12, psi: Math.atan2(-(x - 6.9), -(z - 63.5)), alpha: 0.17, charge: 1 }); }, spots.water);
    ok(await p.waitForFunction(() => !__game.G.fly, null, { timeout: 25000 }).then(() => true, () => false), `${tag}: the wing comes down on the water`);
    ok(await p.waitForFunction(() => __game.G.swim, null, { timeout: 4000 }).then(() => true, () => false), `${tag}: it lands on water: a splash, then swimming`);
    ok(await p.evaluate(() => { const g = __game.G; g.pack = { charge: 0, gas: false, rest: 0 }; __game.emit('wings'); return !g.fly; }), `${tag}: a spent pack does not open`);
    await p.screenshot({ path: `${OUT}${tag}-voo-5-agua.png` });
  }
  // the globe: a far land found, the chart's two views, the name of a sea entered, a far port travelled to
  await p.evaluate(async () => {
    const I = await import('./src/world/island.js'), G = __game.G, send = (op) => G.net.send(op), ct = I.continents()[0];
    for (let i = 0; i < 26; i++) send({ k: 'find', island: i });
    for (const id of ct.islands) { send({ k: 'find', island: id }); const a = I.islands()[id].area; if (a != null) send({ k: 'enter', area: a }); }
  });
  await p.waitForTimeout(400);
  await p.evaluate(() => { __game.openBook('chart'); __game.book.chart.view.mode = 'here'; __game.overlay.invalidate(); }); await p.waitForTimeout(700);
  ok(await p.evaluate(() => __game.book.tab === 'chart' && __game.book.chart.view.mode === 'here'), `${tag}: the chart opens on Aqui`);
  await p.screenshot({ path: `${OUT}${tag}-carta-aqui.png` });
  await p.evaluate(() => { __game.book.chart.view.mode = 'world'; __game.overlay.invalidate(); }); await p.waitForTimeout(900);
  await p.screenshot({ path: `${OUT}${tag}-carta-mundo.png` });
  ok(await p.evaluate(() => __game.book.isOpen && __game.book.chart.view.mode === 'world'), `${tag}: the chart turns to Mundo`);
  const far = await p.evaluate(async () => { const T = await import('./src/world/trade.js'), st = __game.G.state; return T.portIds(st).filter((i) => st.found[i] && i >= 26)[0] ?? null; });
  ok(far !== null, `${tag}: a far port is found (${far})`);
  await p.evaluate((id) => { const v = __game.book.chart.view; v.mode = 'here'; v.sel = id; __game.overlay.invalidate(); }, far); await p.waitForTimeout(600);
  await p.screenshot({ path: `${OUT}${tag}-carta-porto.png` });
  await p.evaluate(() => __game.book.close()); await p.waitForTimeout(200);
  ok((await p.evaluate((id) => __game.travelWhy(id), far)) === 'Suba a bordo do navio para viajar.', `${tag}: travel is not offered ashore, and says why`);
  await p.evaluate(() => __game.takeHelm()); await p.waitForTimeout(500);
  ok((await p.evaluate((id) => __game.travelWhy(id), far)) === null, `${tag}: travel is offered aboard`);
  ok(await p.evaluate((id) => __game.startTravel(id), far), `${tag}: Viajar starts the passage`);
  await p.waitForTimeout(1300); await p.screenshot({ path: `${OUT}${tag}-passagem.png` });
  await p.waitForFunction(() => !__game.G.passage, null, { timeout: 40000 }).catch(() => {});
  const arrived = await p.evaluate(async (id) => { const T = await import('./src/world/trade.js'), I = await import('./src/world/island.js'), isl = I.islands()[id], h = T.pierHead(isl), b = __game.G.state.boat; return { d: Math.hypot(I.wrapDx(b.x - h.x), b.z - h.z), aboard: __game.G.aboard, free: !b.helm && !b.under }; }, far);
  ok(arrived.d < 600 && arrived.aboard && arrived.free, `${tag}: the ship lies at the far port with the person aboard (${Math.round(arrived.d)} m, the wheel free)`);
  await p.waitForTimeout(2500); await p.screenshot({ path: `${OUT}${tag}-chegada.png` });
  // a sea not entered before: its name is lettered large as one enters (any name waiting its turn goes first)
  const sea = await p.evaluate(async () => { const I = await import('./src/world/island.js'), st = __game.G.state, a = I.areas().find((x) => x.kind === 'oceano' && !st.areas[x.id]); __game.G.net.send({ k: 'anchor', at: { x: a.x, z: a.z, h: 0 } }); return a.name; });
  const seen = await p.waitForFunction((n) => __game.G.title?.name === n && __game.G.title.big, sea, { timeout: 20000 }).then(() => true, () => false);
  ok(seen, `${tag}: a new sea is named large as one enters (${sea})`);
  await p.screenshot({ path: `${OUT}${tag}-nome-do-mar.png` });
  // the helm: the panel at the foot, the heading held
  ok(await p.evaluate(() => __game.takeHelm()), `${tag}: the wheel is taken`);
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}${tag}-timao.png` });
  await ctx.close();
}
await browser.close(); srv.close();
if (errors.length) { console.log('\nconsole errors:'); for (const e of [...new Set(errors)]) console.log('  ' + e); }
ok(errors.length === 0, 'no console error');
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
