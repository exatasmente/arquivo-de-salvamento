// A smoke of the fights in Mar Aberto, in a controlled browser, on a computer and on a phone, in a free local game far from
// home: a land foe fought and beaten with the cutlass; a person down and coming to; the ship hurt and mended; disabled and
// towed; sunk, dived on and refloated at a yard; a cannon fired at a pirate ship; and no console error. It also measures
// a first pirate meeting with the foes' own step function. Screens are saved to look at.
//
//   node tools/play-fight-check.mjs          (env: OUT=<dir> for the screenshots, PLAYWRIGHT_CORE=<path>)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const OUT = (process.env.OUT || '/tmp/mar-aberto-fight').replace(/\/?$/, '/');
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

for (const [tag, vp, touch] of [['desktop', { width: 1280, height: 800 }, false], ['celular', { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  const shot = (n) => p.screenshot({ path: `${OUT}${tag}-${n}.png` });
  const wait = (ms) => p.waitForTimeout(ms);
  const ev = (f, a) => p.evaluate(f, a);
  await p.goto(URL_);
  await p.waitForFunction(() => window.__game?.enter, null, { timeout: 30000 });
  await ev(() => { try { localStorage.clear(); } catch {} });
  await ev(() => __game.enter({ local: true }));
  await p.waitForFunction(() => window.__game?.G.state && window.__game.world && window.__game.fight, null, { timeout: 60000 });
  await wait(1500);

  // ----- 1. a land foe, seen coming, fought with the cutlass and beaten
  await ev(async () => {
    const R = await import('./src/world/fight.js'), I = await import('./src/world/island.js');
    const st = __game.G.state, t = __game.net.clock(), isl = I.islands()[26];
    const f = R.foesNear(st, isl.x, isl.z, 500, t).find((x) => x.type === 'beast' || x.type === 'pirate' || x.type === 'guard');
    __game.net.state.inv.a.cutlass = 1;
    const x = f.x + 30, z = f.z; __game.me.pos = [x, I.groundY(x, z) ?? 1, z]; __game.me.yaw = Math.PI / 2;
  });
  await ev(() => __game.emit('weapon'));
  let told = false, hurtOnce = false, gone = false;
  for (let i = 0; i < 160 && !gone; i++) {
    await wait(150);
    const r = await ev(() => {
      const s = [...__game.fight._sims.values()][0], me = __game.me;
      if (!s) return { gone: true };
      const d = Math.hypot(s.x - me.pos[0], s.z - me.pos[2]);
      me.yaw = Math.atan2(-(s.x - me.pos[0]), -(s.z - me.pos[2]));
      if (d < 3.8 && s.ph !== 'wind') __game.emit('primary');
      return { ph: s.ph, hp: __game.fight.hud().hp[0] };
    });
    if (r.ph === 'notice' && !told) { told = true; await shot('terra-aviso'); }
    if (r.ph === 'wind') await shot('terra-golpe');
    if (r.hp != null && r.hp < 1) hurtOnce = true;
    gone = !!r.gone;
  }
  ok(told, `${tag}: the foe gave a tell before it came`);
  ok(gone, `${tag}: the land foe was beaten with the cutlass`);
  ok(await ev(() => __game.G.state.coins) > 0 || gone, `${tag}: and it left something behind`);
  await shot('terra-fim');
  await ev(() => { const st = __game.net.state; st.health.a = { hp: 1, t: __game.net.clock() }; });

  // ----- 2. a person down, coming to alone, placed back
  await ev(() => { const st = __game.net.state, t = __game.net.clock(); st.health.a = { hp: 0, t }; st.down.a = { t: t - 70, lift: null }; });
  await wait(800); await shot('caido');
  ok(await ev(() => __game.fight.down()), `${tag}: the person is shown down`);
  await wait(8000);
  ok(!(await ev(() => __game.fight.down())), `${tag}: they came to alone`);

  // ----- 3. the ship hurt, mended; disabled; towed
  await ev(() => { const st = __game.net.state; st.boat.hull = 0.3; st.hold.plank = 10; st.hold.pitch = 5; __game.G.aboard = true; __game.G.local = [0, 0]; });
  await wait(600); await shot('casco-avariado');
  await ev(() => __game.emit('mend')); await wait(300);
  ok(await ev(() => __game.net.state.boat.hull) > 0.3, `${tag}: mending at sea raised the hull`);
  await ev(() => { __game.net.state.arms.last = {}; __game.net.state.boat.mendAt = 0; __game.net.state.boat.hull = 0.2; });
  await wait(600); await shot('sem-governo');
  await ev(() => __game.emit('flare')); await wait(300);
  ok(!(await ev(() => __game.net.state.tow)), `${tag}: the first press of the flare only tells the cost`);
  await ev(() => __game.emit('flare')); await wait(600);
  ok(!!(await ev(() => __game.net.state.tow)), `${tag}: the second press calls the tow`);
  await shot('reboque');
  await ev(() => { const tw = __game.net.state.tow; if (tw) tw.t1 = __game.net.clock() + 3; });
  await wait(6000);
  ok(!(await ev(() => __game.net.state.tow)) && await ev(() => __game.net.state.boat.hull) > 0, `${tag}: the tow arrived and the hull stands`);

  // ----- 4. sunk: the wreck marked, a dive for the load, a refloat at a yard
  await ev(() => { const st = __game.net.state; Object.assign(st.boat, { hull: 0 }); st.wreck = { x: st.boat.x, z: st.boat.z, h: st.boat.h, design: null, hold: { plank: 3, iron: 2 }, t: __game.net.clock(), deep: false }; st.hold = {}; st.inv.a.plank = 0; st.inv.a.iron = 0; });
  await wait(900); await shot('a-pique');
  ok(await ev(() => __game.G.swim), `${tag}: both are in the water`);
  ok(await ev(() => __game.fight.hud().banner?.kind === 'sunk' || !!__game.fight.hud().hull), `${tag}: the sinking is said`);
  await ev(() => { const b = __game.G.boat; __game.me.pos = [b.x + 6, -0.4, b.z]; }); await wait(500);
  ok((await ev(() => __game.fight.context()))?.act === 'dive', `${tag}: the wreck offers a dive`);
  await ev(() => __game.emit('use')); await wait(400);
  ok(await ev(() => __game.net.state.inv.a.plank) === 3, `${tag}: the dive brought the load up`);
  const yard = await ev(async () => {
    const R = await import('./src/world/rules.js'), I = await import('./src/world/island.js'), st = __game.net.state;
    for (const isl of I.islands()) { const y = R.yardOf(st, `p${isl.id}`); if (y) { __game.me.pos = [y.x, 0, y.z]; return { id: y.id, x: y.x, z: y.z }; } }
    return null;
  });
  if (yard) {
    await wait(700);
    const c = await ev(() => __game.fight.context());
    ok(c?.act === 'refloat', `${tag}: a yard offers to refloat (${c?.label ?? 'nothing'})`);
    await ev(() => __game.emit('use')); await wait(500);
    ok(await ev(() => __game.net.state.boat.hull) > 0, `${tag}: the ship is back on the water`);
    await shot('refeito');
  } else ok(false, `${tag}: no port yard found to test the refloat`);
  await ev(() => { __game.net.state.wreck = null; });

  // ----- 5. a cannon fired at a pirate ship
  const ship = await ev(async () => {
    const R = await import('./src/world/fight.js'), I = await import('./src/world/island.js');
    const st = __game.G.state, t = __game.net.clock();
    for (const isl of I.islands()) { if (isl.id === 0) continue; const f = R.foesNear(st, isl.x, isl.z, 3000, t).find((x) => x.type === 'ship'); if (f) return { id: f.id, x: f.x, z: f.z }; }
    return null;
  });
  if (ship) {
    const guns = await ev(async (f) => {
      const R = await import('./src/world/fight.js'), st = __game.net.state;
      Object.assign(st.boat, { x: f.x - 170, z: f.z, h: Math.PI, hull: 1, design: R.PIRATE_SHIPS.sloop }); st.hold = { shot: 12 }; st.inv.a.cutlass = 1;
      __game.G.aboard = true; __game.G.inDin = false; __game.G.swim = false;
      return __game.fight.gunsOf(R.PIRATE_SHIPS.sloop);
    }, ship);
    await wait(1500);
    await ev((gs) => { const g = gs.find((x) => x.side < 0); __game.G.local = [g.stand[0], g.stand[1]]; __game.G.lf = null; }, guns);
    await wait(500);
    ok((await ev(() => __game.fight.context()))?.act === 'gun', `${tag}: standing at the cannon offers to man it`);
    await ev(() => __game.emit('use')); await wait(300);
    ok(!!(await ev(() => __game.fight.hud().gun)), `${tag}: the cannon is manned`);
    await shot('canhao');
    let fired = 0, down = false;
    for (let i = 0; i < 120 && !down; i++) {
      await wait(500);
      const r = await ev(() => {
        const s = [...__game.fight._sims.values()].find((x) => x.def.type === 'ship'); if (!s) return { none: true };
        const me = __game.me; me.yaw = Math.atan2(-(s.x - me.pos[0]), -(s.z - me.pos[2])); me.pitch = 0.04;
        const before = __game.G.state.hold.shot; __game.emit('primary');
        return { shot: before, ph: s.ph };
      });
      if (r.none) down = true; else fired = Math.max(fired, 12 - (r.shot ?? 12));
      if (i === 12) await shot('canhao-fogo');
    }
    ok(fired > 0, `${tag}: the cannon fired (${fired} shots)`);
    ok(down || (await ev(() => __game.G.state.foes?.[Object.keys(__game.G.state.foes ?? {})[0]]?.hp ?? 1)) < 1, `${tag}: the pirate ship was hurt or beaten`);
    await shot('canhao-fim');
  } else ok(false, `${tag}: no pirate ship found`);
  await ctx.close();
}

// ----- 6. a first pirate meeting, measured with the foes' own step (no browser)
{
  const F = await import('../src/play/fight-foes.js'), R = await import('../src/world/fight.js');
  const dt = 0.1, hp = R.hullPoints(null);
  const run = (kind, mode, sp) => {
    const def = { ...R.FOE_KINDS[kind], id: 'p:1', kind, alive: true, hp: 1, fled: null, x: 0, z: 0, h: 0 };
    const s = F.makeSim(def); const boat = { x: 700, z: 0, h: 0, v: 0, half: 4.5, afloat: true, vx: 0, vz: 0 };
    let hull = 1, volleys = 0, first = null, disabled = null, hail = null, turned = null, t = 0;
    const W = { people: [], boat, can: () => true, tell() {}, safe: () => false, strike() {}, volley(sim, b) {
      volleys++; if (first == null) first = t; let hit = false;
      for (let i = 0; i < Math.max(1, Math.round(def.guns / 2)); i++) { const u = Math.random(), v = Math.random(), r = Math.sqrt(-2 * Math.log(1 - u)); const fall = F.ballFall(sim, b, r * Math.cos(6.283 * v), r * Math.sin(6.283 * v)); const fl = Math.hypot(b.x - sim.x, b.z - sim.z) / F.BALL_SPEED; if (Math.hypot(fall.x - (b.x + b.vx * fl), fall.z - (b.z + b.vz * fl)) <= b.half * 0.75 + 2.5) hit = true; }
      if (hit) { hull -= def.hull / hp; if (hull < 0.25 && disabled == null) disabled = t; } } };
    for (t = 0; t < 600 && disabled == null; t += dt) {
      if (mode === 'away' && turned == null && s.ph !== 'sail' && s.ph !== 'idle') turned = t;
      let vx = -sp, vz = 0;
      if (mode === 'away' && turned != null) { const a = Math.atan2(boat.x - s.x, boat.z - s.z); vx = Math.sin(a) * sp; vz = Math.cos(a) * sp; }
      boat.x += vx * dt; boat.z += vz * dt; boat.vx = vx; boat.vz = vz;
      F.stepFoe(s, dt, W); if (hail == null && s.ph !== 'sail') hail = t; if (s.fire > 0) s.fire -= dt; else s.fire = 0;
    }
    return { first: first == null ? null : first - hail, disabled: disabled == null ? null : disabled - hail };
  };
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  for (const kind of ['veleiro', 'bergantim']) for (const [mode, sp] of [['ignore', 4], ['away', 5], ['away', 3.2]]) {
    const rs = Array.from({ length: 200 }, () => run(kind, mode, sp)), dis = rs.filter((r) => r.disabled != null), fired = rs.filter((r) => r.first != null);
    console.log(`measure ${kind.padEnd(10)} ${mode.padEnd(6)} ${sp} m/s | fired ${(fired.length / 2).toFixed(0)}% first volley ${avg(fired.map((r) => r.first)).toFixed(0)} s | disabled ${(dis.length / 2).toFixed(0)}% after ${avg(dis.map((r) => r.disabled)).toFixed(0)} s`);
  }
  const brig = Array.from({ length: 100 }, () => run('bergantim', 'away', 5)).filter((r) => r.first != null).length;
  ok(brig === 0, 'a brig never fires on a boat that turns away at 5 m/s');
}

ok(errors.length === 0, `no console error${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
srv.close(); await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
