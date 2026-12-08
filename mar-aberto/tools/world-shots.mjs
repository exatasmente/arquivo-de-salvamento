// The world builder's check: opens tools/world-lab.html at 1280x800 (alta) and 390x844 (celular), reports console
// errors, takes the pictures of the archipelago (the home island and its pier with the boat, the boat from the pier
// and from above, at the helm under sail with an island ahead, each kind of island from the sea and standing on it, the
// horizon, the golden hour and the night at sea, people on the deck) and measures the frame time in three places:
// standing on the home island, at sea between islands under sail, and arriving at a forest (mata) island, which is
// built while the boat comes in.
//
//   node tools/world-shots.mjs [--out DIR] [--only shots|perf] [--url http://127.0.0.1:8941/mar-aberto/] [--size pc|celular] [--seed 7]
//
// Environment: PLAYWRIGHT_CORE (path to playwright-core), CHROME (default /usr/bin/google-chrome).
// The page must be served (python3 -m http.server 8941 --directory <the channel repository>).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch } from '../../tools/browser.mjs';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = arg('--url', 'http://127.0.0.1:8941/mar-aberto/');
const OUT = arg('--out', null);
const ONLY = arg('--only', null);
const SIZE = arg('--size', null);
const SEED = Number(arg('--seed', 7));
const T0 = arg('--t0', null);
const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const { chromium } = createRequire(import.meta.url)(PW);
if (OUT) fs.mkdirSync(OUT, { recursive: true });

const browser = await launch(chromium, { args: ['--mute-audio'] });
const fails = [];

// in-page helpers: camera places worked out from the sea's own numbers (so they hold for any seed)
const HELPERS = () => {
  const W = window.__world, L = window.__lab;
  // the nearest island of a kind to the home island, a good size if there is one
  const isl = (kind, skip = 0) => W.islands.filter((s) => s.id && s.kind === kind).sort((a, b) => (Math.hypot(a.x, a.z) + (a.r < 34 ? 2000 : 0)) - (Math.hypot(b.x, b.z) + (b.r < 34 ? 2000 : 0)))[skip];
  window.__h = {
    isl,
    // out at sea off the island's pier, looking at its middle
    fromSea(s, d = 90, phase = 0.3, h = 3) {
      const p = s.dock, ex = s.x + p.c * (p.d1 - 4 + d) - p.s * d * 0.35, ez = s.z + p.s * (p.d1 - 4 + d) + p.c * d * 0.35;
      W.ensure(s.x, s.z, -s.reach + 1);
      return { eye: [ex, h, ez], yaw: Math.atan2(-(s.x - ex), -(s.z - ez)), pitch: 0, phase, n: 30, fov: 60 };
    },
    // on the island, a few metres inland of its pier's landing, looking inland
    onIsland(s, phase = 0.3, back = 3) {
      const p = s.dock, a = p.d0 - back, x = s.x + p.c * a, z = s.z + p.s * a;
      W.ensure(x, z);
      return { eye: [x, W.heightAt(x, z) + 1.6, z], yaw: Math.atan2(p.c, p.s), pitch: 0.04, phase, n: 30, fov: 72 };
    },
    // the boat on a broad reach, its bow on island s, d metres out; settles for `settle` seconds
    reach(s, d = 140, at = 60, settle = 12) {
      const w = W.windAt(s.x, s.z, at), sp = Math.hypot(...w), fx = -w[0] / sp, fz = -w[1] / sp, a = 1.85;
      const bx = fx * Math.cos(a) - fz * Math.sin(a), bz = fx * Math.sin(a) + fz * Math.cos(a);
      Object.assign(L.B, { x: s.x - bx * (s.reach + d), z: s.z - bz * (s.reach + d), h: Math.atan2(-bx, -bz), u: 4, w: 0, r: 0, v: 4, rudder: 0, sail: 1, heel: -0.1, boom: 0.8 });
      Object.assign(L.hands, { sail: 1, wheel: 0, oars: 0 });
      L.t = at - settle;
      return { sim: true, n: Math.round(settle * 30), at };
    },
    // the two on the deck of the boat lying to, sail up
    people(phase = 0.3) {
      Object.assign(L.B, { x: 150, z: 150, h: 0.9, v: 0, sail: 1, heel: -0.08, boom: 0.6 });
      L.boat.set({ ...L.B }, 30);
      L.self._av.root.visible = true;
      L.self.set({ pos: L.boat.toWorld(L.boat.helmAt), yaw: L.B.h + 0.3 }); L.friend.set({ pos: L.boat.toWorld([-0.7, -2.9]), yaw: L.B.h + 2.6 });
      L.self._av.snap(30); L.friend._av.snap(30);
      return { follow: 'chase', yaw: 2.4, pitch: -0.22, phase, n: 2, at: 30, fov: 45 };
    },
    // phase 2: a node of `kind` on an island of `islKind` (nearest home first), looked at from `d` metres, whole or gathered
    node(kind, islKind, gone = false, d = null, phase = 0.32) {
      const list = W.islands.filter((s) => s.kind === islKind).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
      for (const s of list) {
        const ns = window.__nodes.nodesOf(s.id).filter((n) => n.kind === kind);
        if (!ns.length) continue;
        // the one most in the open: fewest other nodes round it
        const all = window.__nodes.nodesOf(s.id);
        const open = (n) => all.filter((o) => o !== n && Math.hypot(o.x - n.x, o.z - n.z) < 4).length;
        const n = ns.slice(0, 40).sort((a, b) => open(a) - open(b))[0];
        W.ensure(n.x, n.z);
        for (const k of Object.keys(L.gone)) delete L.gone[k];
        if (gone) L.gone[n.id] = L.absClock();
        W.setGone(L.gone);
        const tall = kind === 'tree' || kind === 'palm', flat = kind === 'clay' || kind === 'sand' || kind === 'shell';
        const dd = d ?? (tall ? 7 : flat ? 2.8 : 3.6), ny = W.heightAt(n.x, n.z);
        let best = null, bs = Infinity;
        for (let k = 0; k < 24; k++) {
          const b = (k / 24) * Math.PI * 2, x = n.x + Math.cos(b) * dd, z = n.z + Math.sin(b) * dd, g = W.heightAt(x, z);
          if (W.move([x, g, z], 0, 0)[0] !== x && Math.hypot(W.move([x, g, z], 0, 0)[0] - x, W.move([x, g, z], 0, 0)[2] - z) > 0.05) continue;
          const crowd = all.filter((o) => o !== n && Math.hypot(o.x - x, o.z - z) < 2.2).length + all.filter((o) => o !== n && Math.hypot(o.x - (x + n.x) / 2, o.z - (z + n.z) / 2) < 1.6).length * 2;
          const score = Math.abs(g - ny) * 3 + crowd * 2 + (g < 0.3 ? 50 : 0);
          if (score < bs) { bs = score; best = [x, z, g]; }
        }
        const [x, z, g] = best, eye = [x, g + 1.6, z];
        const yaw = Math.atan2(-(n.x - x), -(n.z - z)), pitch = Math.atan2((ny + (tall ? 1.6 : 0.15)) - eye[1], dd);
        return { eye, yaw, pitch, phase, n: 20, fov: tall ? 70 : 55, at: 40, id: n.id };
      }
      return null;
    },
    // a station put down on the home island, looked at from `d` metres
    station(kind, phase = 0.32, d = 5.2, at = [7.5, 13.5]) {
      L.stationList.splice(1);
      L.friend.set({ pos: [0, -500, 0] }); L.friend._av.snap(0);
      const id = kind === 'fire' ? 1 : L.putStation(kind, at);
      const st = L.stationList.find((s) => s.id === id);
      st.yaw = 0.4; W.stations(L.stationList);
      const ex = st.x + Math.sin(0.4) * d * 0.9 + 1.2, ez = st.z + Math.cos(0.4) * d, g = W.heightAt(ex, ez);
      return { eye: [ex, g + 1.75, ez], yaw: Math.atan2(-(st.x - ex), -(st.z - ez)), pitch: -0.18, phase, n: 24, fov: 55, at: 50 };
    },
    // an avatar with a tool working at the right node, seen from the side
    work(tool, kind, islKind = 'prado') {
      const o = window.__h.node(kind, islKind, false, 3.0);
      const W2 = W, n = window.__nodes.nodeById(o.id);
      const off = kind === 'boulder' || kind === 'ore' ? 1.15 * n.s + 0.55 : kind === 'tree' ? 0.95 : 0.85;
      const fx = n.x + Math.sin(o.yaw) * off, fz = n.z + Math.cos(o.yaw) * off;
      const feet = [fx, W2.heightAt(fx, fz), fz];
      L.self.set({ pos: feet, yaw: o.yaw, tool, working: true }); L.self._av.snap(0);
      // the camera to the side, on ground about as high as the feet, clear of the node
      let cam = null, bs = Infinity;
      for (let k = 0; k < 16; k++) {
        const side = o.yaw + 1.1 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, cx = fx + Math.sin(side) * 4.6, cz = fz + Math.cos(side) * 4.6, g = W.heightAt(cx, cz);
        const near = window.__nodes.nodesNear(cx, cz, 3).filter((m) => m !== n && (m.kind === 'tree' || m.kind === 'boulder' || m.kind === 'ore' || m.kind === 'palm')).length;
        const score = Math.abs(g - feet[1]) * 4 + (g < 0.3 ? 50 : 0) + (Math.hypot(cx - n.x, cz - n.z) < 2 ? 20 : 0) + near * 6;
        if (score < bs) { bs = score; cam = [cx, g, cz]; }
      }
      const [cx, cg, cz] = cam;
      L.friend.set({ pos: [0, -500, 0] }); L.friend._av.snap(0);
      return { eye: [cx, Math.max(cg, feet[1]) + 1.9, cz], yaw: Math.atan2(-(fx - cx), -(fz - cz)), pitch: -0.2, phase: 0.32, n: tool === 'axe' || tool === 'pick' ? 21 : 34, fov: 50, at: 40, node: n.id };
    },
  };
};

async function open(tag, q) {
  const pc = tag === 'pc';
  const ctx = await browser.newContext(pc ? { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const t0 = Date.now();
  await page.goto(`${BASE}tools/world-lab.html?hold=1&q=${q}&seed=${SEED}${T0 ? `&t0=${T0}` : ''}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  console.log(`${tag}: ready in ${Date.now() - t0} ms`);
  await page.evaluate(async () => { window.__nodes = await import(new URL('../src/world/nodes.js', location.href).href); });
  await page.evaluate(HELPERS);
  // the lab's own panels hide for the pictures
  await page.addStyleTag({ content: '#bar, #help, #pad, #act, #hud, #rose { display: none !important; }' });
  return { page, ctx, errors };
}
const shot = (page, expr) => page.evaluate((e) => window.__lab.shot(typeof e === 'string' ? (0, eval)(e) : e), expr);
const save = async (page, name) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${name}.png`) }); };

const SHOTS = [
  ['casa-do-pier-com-o-barco', { eye: [-2, 2.8, 94], yaw: 0.25, pitch: -0.05, phase: 0.3, fov: 65 }],
  ['casa-fogueira-na-chegada', { eye: [-1.6, 4.0, 11.5], yaw: 0.05, pitch: -0.12, phase: 0.3 }],
  ['barco-visto-do-pier', { eye: [0.9, 2.75, 88.5], yaw: 0.62, pitch: -0.14, phase: 0.3, fov: 60 }],
  ['barco-do-alto', { eye: [-15, 20, 93], yaw: -0.7, pitch: -0.95, phase: 0.3, fov: 50 }],
  ['leme-a-vela-ilha-a-frente', "({ ...__h.reach(__h.isl('areia'), 150), follow: 'helm', yaw: 0, pitch: -0.05, phase: 0.3 })"],
  ['barco-a-vela-esteira-e-vento', "({ ...__h.reach(__h.isl('areia'), 150), follow: 'chase', yaw: 0.5, pitch: -0.28, fov: 55, phase: 0.3 })"],
  ['pessoas-no-convés', "__h.people()"],
  ...['prado', 'mata', 'rocha', 'areia', 'serra'].flatMap((k) => [
    [`ilha-${k}-do-mar`, `__h.fromSea(__h.isl('${k}'), ${k === 'prado' ? 110 : 80})`],
    [`ilha-${k}-em-terra`, `__h.onIsland(__h.isl('${k}'))`],
  ]),
  ['chegando-na-mata-ao-leme', "({ ...__h.reach(__h.isl('mata'), 110), follow: 'helm', yaw: 0, pitch: -0.02, phase: 0.33 })"],
  ['horizonte-ilhas-ao-longe', { eye: [300, 4, -120], yaw: 2.2, pitch: 0.02, phase: 0.3, fov: 60 }],
  ['hora-dourada-no-mar', "({ ...__h.reach(__h.isl('serra'), 200, 80), follow: 'chase', yaw: 2.6, pitch: -0.16, fov: 55, phase: 0.81 })"],
  ['crepusculo-no-mar', { eye: [60, 3, 140], yaw: 0.4, pitch: 0.0, phase: 0.866, fov: 65 }],
  ['noite-no-mar', { eye: [30, 3, 120], yaw: 0.1, pitch: 0.05, phase: 0.93, fov: 65 }],
  ['noite-ao-leme', "({ ...__h.reach(__h.isl('rocha'), 120, 90), follow: 'helm', yaw: 0, pitch: 0.0, phase: 0.94 })"],
];

// frames timed with the GPU finishing each one (gl.finish): the cost of a frame, not the screen's pace
const PERF = async (page, setup, frames, move) => page.evaluate(async ({ setup, frames, move }) => {
  const W = window.__world, L = window.__lab, gl = W.renderer.getContext();
  const o = (0, eval)(setup);
  L.shot({ ...o, n: Math.min(o.n ?? 30, 60) });
  const work = [], build = [];
  let t = L.t;
  const s0 = { x: L.B.x, z: L.B.z };
  for (let i = 0; i < frames; i++) {
    await new Promise((r) => requestAnimationFrame(r));
    const a = performance.now();
    t += 1 / 60;
    if (move) { const [bx, bz] = [-Math.sin(L.B.h), -Math.cos(L.B.h)]; L.B.x = s0.x + bx * move * i / frames; L.B.z = s0.z + bz * move * i / frames; }
    L.t = t;
    L.shot({ ...o, phase: undefined, sim: !move && o.sim, n: 1, at: t });
    gl.finish();
    work.push(performance.now() - a); build.push(W.stats().buildMs);
  }
  const s = [...work].sort((a, b) => a - b), st = W.stats();
  return { avg: +(work.reduce((a, b) => a + b, 0) / work.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s.at(-1).toFixed(2), buildMax: Math.max(...build), calls: st.calls, tris: st.triangles, near: st.near };
}, { setup, frames, move });

for (const tag of SIZE ? [SIZE] : ['pc', 'celular']) {
  const q = tag === 'pc' ? 'alta' : 'celular';
  const { page, ctx, errors } = await open(tag, q);
  if (!ONLY || ONLY === 'shots') {
    for (const [name, o] of SHOTS) {
      if (tag === 'celular' && /do-alto|horizonte|crepusculo/.test(name)) continue;
      await shot(page, o);
      await save(page, `${tag}-${name}`);
    }
  }
  if (ONLY === 'clima') {
    // the scenes are found on the real clock: the first fair hour, overcast hour, squall in view, fog bank after now
    const found = await page.evaluate(async () => {
      const I = await import(new URL('../src/world/island.js', location.href).href);
      const X = await import(new URL('../src/isle/weather.js', location.href).href);
      const L = window.__lab, P = [0, 90], out = {};
      for (let t = L.T0; t < L.T0 + 86400 * 20; t += 20) {
        const w = I.weatherAt(...P, t), sq = I.squallsAt(t);
        if (!out.fair && w.cover < 0.22 && w.fog === 0 && w.storm === 0) out.fair = t;
        if (!out.overcast && w.cover > 0.8 && w.rain < 0.1 && w.fog < 0.05) out.overcast = t;
        if (!out.squall) for (const q of sq) { const d = Math.hypot(q.x - P[0], q.z - P[1]); if (q.life > 0.85 && d > q.r + 500 && d < q.r + 1300 && w.storm === 0 && w.fog === 0) { out.squall = { t, x: q.x, z: q.z, r: q.r, i: sq.indexOf(q) }; break; } }
        if (t % 120 < 20) for (const isl of I.islands()) { const p = isl.dock, x = p.x + p.c * p.d1, z = p.z + p.s * p.d1, f = I.weatherAt(x, z, t).fog; if (f > (out.fogK ?? 0.45)) { out.fogK = f; out.fog = t; out.fogIsl = isl.id; } }
      }
      // a flash in the middle of that squall, within a few minutes of it
      const q = out.squall;
      for (let t = q.t; t < q.t + 900; t += 0.05) { const qq = I.squallsAt(t)[q.i], st = I.weatherAt(qq.x, qq.z, t).storm; if (X.flashAt(t, st) > 0.8) { out.flash = { t, x: qq.x, z: qq.z }; break; } }
      return out;
    });
    console.log(`${tag} clima at`, JSON.stringify(found));
    const rel = (t) => t - (await_T0);
    const await_T0 = await page.evaluate(() => window.__lab.T0);
    const sq = found.squall, pier = [0, 92];
    const toward = Math.atan2(-(sq.x - pier[0]), -(sq.z - pier[1]));
    const C = [
      ['dia-limpo-do-pier', { eye: [-2, 2.8, 94], yaw: 0.25, pitch: -0.02, phase: 0.33, fov: 65, at: rel(found.fair) }],
      ['dia-encoberto-do-pier', { eye: [-2, 2.8, 94], yaw: 0.25, pitch: -0.02, phase: 0.33, fov: 65, at: rel(found.overcast) }],
      ['aguaceiro-no-horizonte-do-pier', { eye: [0.5, 2.9, 96], yaw: toward, pitch: 0.06, phase: 0.33, fov: 60, at: rel(sq.t) }],
      ['aguaceiro-na-hora-dourada', { eye: [0.5, 2.9, 96], yaw: toward, pitch: 0.06, phase: 0.81, fov: 60, at: rel(sq.t) }],
      ['aguaceiro-de-noite', { eye: [0.5, 2.9, 96], yaw: toward, pitch: 0.06, phase: 0.93, fov: 60, at: rel(sq.t) }],
    ];
    for (const [name, o] of C) { await page.evaluate((o) => { window.__world.snapWeather(); window.__lab.shot(o); }, o); await save(page, `${tag}-${name}`); }
    // sailing into it: the boat outside its rim, bow on its middle, sailing; then inside, with a flash; the sea from the deck
    await page.evaluate(({ sq, rel }) => {
      const L = window.__lab, W = window.__world, a = Math.atan2(92 - sq.z, 0 - sq.x);
      const x = sq.x + Math.cos(a) * sq.r * 1.15, z = sq.z + Math.sin(a) * sq.r * 1.15;
      Object.assign(L.B, { x, z, h: Math.atan2(-(sq.x - x), -(sq.z - z)), v: 4, sail: 1, heel: -0.1, boom: 0.7 });
      Object.assign(L.hands, { sail: 1, wheel: 0, oars: 0 });
      W.snapWeather();
      L.shot({ follow: 'chase', yaw: 0.25, pitch: -0.12, phase: 0.33, fov: 60, at: rel - 4, n: 120, sim: true });
    }, { sq, rel: rel(sq.t) });
    await save(page, `${tag}-velejando-para-o-aguaceiro`);
    await page.evaluate(({ f, rel }) => {
      const L = window.__lab, W = window.__world;
      Object.assign(L.B, { x: f.x + 30, z: f.z + 20, v: 3, sail: 1, heel: -0.2, boom: 0.8 });
      W.snapWeather();
      L.shot({ follow: 'helm', yaw: 0, pitch: 0.05, phase: 0.33, fov: 70, at: rel, n: 60, sim: false });
    }, { f: found.flash, rel: rel(found.flash.t) });
    await save(page, `${tag}-dentro-do-aguaceiro-chuva-e-relampago`);
    await page.evaluate(({ f, rel }) => {
      const L = window.__lab;
      L.shot({ follow: [-0.8, 2.9], yaw: 1.45, pitch: -0.2, phase: 0.33, fov: 70, at: rel + 6, n: 30 });
    }, { f: found.flash, rel: rel(found.flash.t) });
    await save(page, `${tag}-mar-grosso-do-convés`);
    // a fog bank: from the sea, 70 m off the end of the foggiest pier of the coming days, its lamp fading
    if (found.fog) {
      const fogShot = (phase) => page.evaluate(({ at, id, phase }) => {
        const W = window.__world, isl = W.islands[id], p = isl.dock, lx = p.x + p.c * p.d1, lz = p.z + p.s * p.d1;
        const ex = lx + p.c * 70 + p.s * 25, ez = lz + p.s * 70 - p.c * 25;
        W.ensure(isl.x, isl.z, -isl.reach + 1); W.snapWeather();
        window.__lab.shot({ eye: [ex, 2.6, ez], yaw: Math.atan2(-(lx - ex), -(lz - ez)), pitch: 0.03, phase, fov: 55, at, n: 40 });
      }, { at: rel(found.fog), id: found.fogIsl, phase });
      await fogShot(0.86);
      await save(page, `${tag}-nevoeiro-lampiao-do-pier`);
      await fogShot(0.33);
      await save(page, `${tag}-nevoeiro-de-dia`);
    }
    // the sea moving: four frames half a second apart from the pier, on the real clock
    for (let k = 0; k < 4; k++) {
      await page.evaluate(({ at, k }) => { if (k === 0) window.__world.snapWeather(); window.__lab.shot({ eye: [1.5, 2.6, 96], yaw: -0.4, pitch: -0.22, phase: 0.33, fov: 60, at, n: k === 0 ? 30 : 15 }); }, { at: rel(found.fair) + 0.5 * k, k });
      await save(page, `${tag}-mar-do-pier-quadro-${k + 1}`);
    }
  }
  if (ONLY === 'recursos') {
    const R = [];
    for (const [kind, isl] of [['tree', 'prado'], ['tree', 'mata'], ['tree', 'serra'], ['tree', 'rocha'], ['palm', 'areia'], ['bush', 'prado'], ['berry', 'mata'], ['boulder', 'prado'], ['boulder', 'rocha'], ['clay', 'serra'], ['sand', 'areia'], ['shell', 'areia'], ['ore', 'rocha']])
      for (const g of [false, true]) R.push([`no-${kind}-${isl}-${g ? 'colhido' : 'inteiro'}`, `__h.node('${kind}', '${isl}', ${g})`]);
    for (const k of ['fire', 'bench', 'kiln', 'loom', 'forge']) R.push([`estacao-${k}-dia`, `__h.station('${k}')`]);
    for (const k of ['fire', 'kiln', 'forge']) R.push([`estacao-${k}-noite`, `__h.station('${k}', 0.93)`]);
    for (const [tool, kind, isl] of [['axe', 'tree', 'prado'], ['shovel', 'clay', 'prado'], ['pick', 'boulder', 'rocha'], [null, 'berry', 'mata']]) R.push([`avatar-${tool ?? 'maos'}-trabalhando`, `__h.work(${tool ? `'${tool}'` : 'null'}, '${kind}', '${isl}')`]);
    R.push(['casa-do-pier-com-os-nos', "(()=>{ __lab.stationList.splice(1); __world.stations(__lab.stationList); for (const k of Object.keys(__lab.gone)) delete __lab.gone[k]; __world.setGone(__lab.gone); __lab.self.set({ pos: [0, -500, 0], working: false }); return { eye: [-2, 2.8, 94], yaw: 0.25, pitch: -0.05, phase: 0.3, fov: 65 }; })()"]);
    R.push(['casa-do-alto-com-os-nos', { eye: [20, 95, 120], yaw: 0.15, pitch: -0.95, phase: 0.3, fov: 60 }]);
    R.push(['casa-fogueira-e-trilhas', { eye: [-6, 6.5, 20], yaw: -0.3, pitch: -0.25, phase: 0.3, fov: 60 }]);
    for (const [name, o] of R) {
      const ok = await page.evaluate((e) => { const o = (0, eval)(e); if (!o) return false; window.__lab.shot(o); return true; }, typeof o === 'string' ? o : `(${JSON.stringify(o)})`);
      if (ok) await save(page, `${tag}-${name}`); else console.log(`${tag} ${name}: none in this sea`);
    }
    // the rod: at the end of the home pier, cast out to sea
    await page.evaluate(() => {
      const W = window.__world, L = window.__lab, p = W.islands[0].dock, a = p.d1 - 0.8;
      const feet = [p.x + p.c * a, W.heightAt(p.x + p.c * a, p.z + p.s * a), p.z + p.s * a], yaw = Math.atan2(-p.c, -p.s);
      L.self.set({ pos: feet, yaw, tool: 'rod', working: true }); L.self._av.snap(0);
      L.shot({ eye: [feet[0] + 3.2, feet[1] + 1.6, feet[2] - 1.5], yaw: 1.9, pitch: -0.15, phase: 0.32, n: 60, fov: 55, at: 40 });
    });
    await save(page, `${tag}-avatar-vara-pescando`);
  }
  if (!ONLY || ONLY === 'perf') {
    const places = [
      ['em terra na ilha de casa', "({ eye: [-1.6, 4.0, 11.5], yaw: 0.05, pitch: -0.08, phase: 0.3, n: 30 })", 180, 0],
      ['no mar entre ilhas, a vela, ao leme', "({ ...__h.reach(__h.isl('areia'), 200), follow: 'helm', yaw: 0.3, pitch: -0.03, phase: 0.3 })", 180, 0],
      ['chegando na mata (construindo a ilha)', "({ ...__h.reach(__h.isl('mata'), 420, 60, 2), follow: 'helm', yaw: 0, pitch: -0.03, phase: 0.3 })", 300, 330],
      ['na beira da mata, ao leme', "({ ...__h.reach(__h.isl('mata'), 40), follow: 'helm', yaw: 0, pitch: -0.03, phase: 0.3 })", 180, 0],
      ['em terra na mata', "__h.onIsland(__h.isl('mata'))", 180, 0],
      ['noite ao leme', "({ ...__h.reach(__h.isl('rocha'), 120, 90), follow: 'helm', yaw: 0, pitch: 0.0, phase: 0.94 })", 120, 0],
      ['em terra numa ilha grande', "(() => { const s = __world.islands.filter((i) => i.river).sort((a, b) => b.r - a.r)[0]; __world.ensure(s.x, s.z, -s.reach + 1); const h = __world.heightAt(s.x + 20, s.z + 20); return { eye: [s.x + 20, h + 1.6, s.z + 20], yaw: 1.2, pitch: -0.05, phase: 0.3, n: 30 }; })()", 180, 0],
      ['no bote subindo o rio', "(() => { const s = __world.islands.filter((i) => i.river).sort((a, b) => b.r - a.r)[0]; __world.ensure(s.x, s.z, -s.reach + 1); const r = s.river.pts, a = r[16], b = r[14]; const h = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); __world.dinghy().set({ x: a[0], z: a[1], h, on: 'water', oars: 'a', rowing: true, u: 1.2 }, window.__lab.T0 + 60); return { eye: [a[0], 0.9, a[1]], yaw: h, pitch: -0.05, phase: 0.3, n: 30 }; })()", 180, 0],
    ];
    const SQUALL = { cover: 1, rain: 1, storm: 0.95, fog: 0, swell: 2.4 };
    for (const [wname, force] of [['calmaria', { cover: 0.15, swell: 1 }], ['ressaca', { cover: 0.3, ressaca: 1, swell: 2.6, runup: 3.8 }], ['aguaceiro', SQUALL]]) {
      await page.evaluate((f) => window.__world.forceWeather(f), force);
      for (const [name, setup, frames, move] of places) {
        if (wname !== 'calmaria' && /noite|beira|em terra na mata|aguaceiro/.test(name + wname)) continue;
        const r = await PERF(page, setup, frames, move);
        console.log(`${tag} ${q} · ${wname} · ${name}: ${r.avg} ms avg, ${r.p95} ms p95, ${r.max} ms max (build ${r.buildMax} ms max), ${r.calls} calls, ${(r.tris / 1000).toFixed(0)}k tris, near ${r.near.join(',')}`);
      }
    }
    await page.evaluate(() => window.__world.forceWeather(null));
  }
  console.log(`${tag}: ${errors.length} console errors/warnings`);
  for (const e of errors.slice(0, 20)) console.log('  ' + e);
  if (errors.length) fails.push(`${tag} console`);
  await ctx.close();
}
await browser.close();
if (fails.length) { console.log('FAIL', fails.join('; ')); process.exitCode = 1; }
