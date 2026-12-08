// The port builder's check: the ports at their five sizes, on a small harbour island and on a continent, in the game
// itself (`__game.enter({ local: true })`, served by the game's own server over an empty data folder), at a computer's
// size and a phone's. Pictures from the deck coming in, from the quay, from the square, inside the tavern and at night,
// and the cost of a porto grande coming into view (the frame's time while the eye closes in from 600 m).
//
//   node tools/world-ports.mjs [--out DIR] [--only shots|perf] [--size pc|celular] [--levels 1,2,3,4,5]
//
// Environment: PLAYWRIGHT_CORE (path to playwright-core).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch } from '../../tools/browser.mjs';
import { createServer } from '../server/server.mjs';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = arg('--out', path.join(os.tmpdir(), 'mar-aberto-ports'));
const ONLY = arg('--only', null), SIZE = arg('--size', null);
const LEVELS = arg('--levels', '1,2,3,4,5').split(',').map(Number);
const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const { chromium } = createRequire(import.meta.url)(PW);
fs.mkdirSync(OUT, { recursive: true });

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mar-aberto-ports-data-'));
const srv = createServer({ dataDir, log: () => {} });
const server = srv.server ?? srv;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const browser = await launch(chromium, { args: ['--mute-audio'] });

// in the page: the view held where a picture wants it, the ports to show, and the places to look from
const SETUP = async () => {
  const W = __game.world, G = __game.G;
  const I = await import('./src/world/island.js'), TR = await import('./src/world/trade.js');
  window.__I = I; window.__TR = TR;
  let hold = null;
  const sv = W.setView.bind(W), se = W.setEye.bind(W);
  W.setView = (v) => sv(hold ?? v);
  W.setEye = (p) => se(hold ? hold.pos : p);
  window.__hold = (v) => { hold = v; if (v) { __game.me.pos = [v.pos[0], (I.groundY(v.pos[0], v.pos[2]) ?? 0), v.pos[2]]; } };
  const st = G.net.state, ids = TR.portIds(st).filter((id) => I.islands()[id].harbour !== false);
  const isl = (id) => I.islands()[id];
  // a small island with a harbour, and the largest land near home
  const small = ids.filter((id) => isl(id).r < 110).sort((a, b) => Math.hypot(isl(a).x, isl(a).z) - Math.hypot(isl(b).x, isl(b).z))[0];
  const big = ids.slice().sort((a, b) => isl(b).r - isl(a).r)[0];
  // a port that has a yard of its own when it is a porto grande, nearest home
  const probe = structuredClone(st);
  const yardy = ids.slice().sort((a, b) => Math.hypot(isl(a).x, isl(a).z) - Math.hypot(isl(b).x, isl(b).z)).find((id) => { probe.ports = { [id]: { wealth: 0, level: 5, stock: {}, at: null } }; return TR.portYard(probe, id); });
  return { small, big, yardy, rs: [isl(small).r, isl(big).r, isl(yardy)?.r] };
};

/** The views of one port, worked out in the page from its town. */
const VIEWS = (id) => {
  const I = window.__I, TR = window.__TR, st = __game.G.net.state, t = TR.townOf(st, id), isl = I.islands()[id], d = isl.dock;
  const g = (x, z) => I.terrainY(x, z), out = t.quay?.out ?? [d.c, d.s], sq = t.square;
  const look = (from, to) => { const dx = to[0] - from[0], dz = to[2] - from[2]; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(to[1] - from[1], Math.hypot(dx, dz)) }; };
  const land = TR.landingOf ? TR.landingOf(isl) : { x: d.x + d.c * d.d0, z: d.z + d.s * d.d0 };
  const V = {};
  // from a deck coming in: 70 m off the pier's head, 4 m over the water, looking at the square
  { const across = [-d.s, d.c], p = [d.x + d.c * (d.d1 + 55) + across[0] * 20, 4.2, d.z + d.s * (d.d1 + 55) + across[1] * 20]; V.deck = { pos: p, ...look(p, [sq.x, g(sq.x, sq.z) + 4, sq.z]), fov: 62 }; }
  // from the quay: at one end of it, looking along it with the town behind
  if (t.quay) { const a = t.quay.a, b = t.quay.b, p = [a[0] - out[0] * 3, Math.max(g(a[0] - out[0] * 3, a[1] - out[1] * 3), 0.8) + 1.65, a[1] - out[1] * 3]; V.quay = { pos: p, ...look(p, [b[0] - out[0] * 4, p[1] + 0.6, b[1] - out[1] * 4]), fov: 70 }; }
  else { const p = [land.x - d.c * 6, g(land.x - d.c * 6, land.z - d.s * 6) + 1.65, land.z - d.s * 6]; V.quay = { pos: p, ...look(p, [d.x + d.c * d.d1, 1.5, d.z + d.s * d.d1]), fov: 70 }; }
  // from the square: at its edge on the sea's side, looking across it
  { const k = Math.hypot(sq.x - land.x, sq.z - land.z) || 1, ux = (land.x - sq.x) / k, uz = (land.z - sq.z) / k, p = [sq.x + ux * (sq.r * 0.5 + 1), 0, sq.z + uz * (sq.r * 0.5 + 1)]; p[1] = g(p[0], p[2]) + 1.65; V.square = { pos: p, ...look(p, [sq.x - ux * 10, p[1] + 0.2, sq.z - uz * 10]), fov: 72 }; }
  // inside the tavern: a step in from its door, looking in
  const tv = t.lots.find((l) => l.use === 'tavern');
  if (tv) { const [fx, fz] = tv.front, xs = tv.cells.map((c) => (c[0] + 0.5) * 2), zs = tv.cells.map((c) => (c[2] + 0.5) * 2), mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2, half = Math.abs(fx) ? (Math.max(...xs) - Math.min(...xs)) / 2 : (Math.max(...zs) - Math.min(...zs)) / 2, floor = Math.min(...tv.cells.map((c) => c[1])) * 2.4; const p = [mx + fx * (half + 0.2), floor + 1.6, mz + fz * (half + 0.2)]; V.tavern = { pos: p, ...look(p, [mx - fx * 3, floor + 0.9, mz - fz * 3]), fov: 78 }; }
  // the yard of the port, from above its shed
  if (t.yard) { const Y = t.yard, f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], r = [-f[1], f[0]], p = [Y.x - f[0] * 14 + r[0] * 14, g(Y.x, Y.z) + 9, Y.z - f[1] * 14 + r[1] * 14]; V.yard = { pos: p, ...look(p, [Y.x + f[0] * 8, g(Y.x, Y.z), Y.z + f[1] * 8]), fov: 62 }; }
  // high over the town, to see its plan
  { const p = [sq.x + out[0] * 70, 60, sq.z + out[1] * 70]; V.above = { pos: p, ...look(p, [sq.x, g(sq.x, sq.z), sq.z]), fov: 55 }; }
  return V;
};

async function open(tag) {
  const pc = tag === 'pc';
  const ctx = await browser.newContext(pc ? { viewport: { width: 1280, height: 800 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  await page.goto(`${BASE}?choose`);
  await page.waitForFunction(() => window.__game?.enter, null, { timeout: 60000 });
  await page.evaluate(() => __game.enter({ local: true }));
  await page.waitForFunction(() => window.__game?.G.state && window.__game.world && window.__game.bld, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const ports = await page.evaluate(SETUP);
  return { page, ctx, errors, ports };
}

/** Sets the port's size, holds the view at its square, and waits for the town and its houses to be built near. */
async function grow(page, id, level) {
  await page.evaluate(([id, level]) => {
    const st = __game.G.net.state; st.ports ??= {}; st.ports[id] = { wealth: 0, level, stock: {}, at: null };
    const t = __TR.townOf(st, id); __hold({ pos: [t.square.x, (__I.terrainY(t.square.x, t.square.z)) + 30, t.square.z], yaw: 0, pitch: -0.5, fov: 60 });
  }, [id, level]);
  await page.waitForFunction((id) => __game.world.townDrawn?.(id) === 'near', id, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => !__game.bld.busy(), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(800);
}
async function shoot(page, name, v, phase = 0.3) {
  await page.evaluate(([v, phase]) => { __game.world.setDayPhase(phase); __hold(v); }, [v, phase]);
  await page.waitForTimeout(500);
  await page.waitForFunction(() => !__game.bld.busy(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

/** The frame's time while the eye comes in from 600 m to the porto grande's square over `secs` seconds. */
async function approach(page, id, secs = 8) {
  return page.evaluate(async ([id, secs]) => {
    const st = __game.G.net.state, t = __TR.townOf(st, id), I = __I, d = I.islands()[id].dock, sq = t.square;
    const from = [sq.x + d.c * 600, sq.z + d.s * 600];
    const dts = [], steps = [];
    let last = performance.now();
    const t0 = last;
    while (performance.now() - t0 < secs * 1000) {
      const k = Math.min(1, (performance.now() - t0) / (secs * 1000)), x = from[0] + (sq.x - from[0]) * k, z = from[1] + (sq.z - from[1]) * k;
      __hold({ pos: [x, 6, z], yaw: Math.atan2(d.c, d.s), pitch: -0.05, fov: 62 });
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now(); dts.push(now - last); last = now;
    }
    const s = dts.slice(5).sort((a, b) => a - b), S = __game.world.stats();
    return { frames: s.length, avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s.at(-1).toFixed(1), over50: s.filter((x) => x > 50).length, calls: S.calls, tris: S.triangles };
  }, [id, secs]);
}

/**
 * What a town costs to make, timed in the page on a towns layer of its own: the plan (once, far off), then each piece
 * of the near build (one a frame), and the triangles and draws of what is made, at each size.
 */
async function cost(page, id, quality) {
  return page.evaluate(async ([id, quality]) => {
    const { createTowns } = await import('./src/isle/town.js');
    const W = __game.world, T = W.T, I = __I, TR = __TR, st = structuredClone(__game.G.net.state);
    const out = [];
    for (let level = 1; level <= 5; level++) {
      st.ports ??= {}; st.ports[id] = { wealth: 0, level, stock: {}, at: null };
      const scene = new T.Scene(), walker = { solid: null, heightAt: (x, z) => I.terrainY(x, z), addCircles() {}, removeCircles() {} };
      const towns = createTowns(W.kit, scene, walker, { quality });
      const tw = TR.townOf(st, id);
      towns.set([{ ...tw, name: 'Porto', people: TR.LEVELS[tw.level].people, sells: [], buys: [] }]);
      const eye = [tw.square.x, 2, tw.square.z], steps = [];
      // the frames it takes, and the longest of them: far off (the layout), then near (the build)
      const far = [];
      let a;
      for (let k = 0; k < 400 && towns.drawn(id) == null; k++) { a = performance.now(); towns.update(0, 0, [eye[0] + 2000, 2, eye[2]]); far.push(performance.now() - a); }
      for (let k = 0; k < 120 && towns.drawn(id) !== 'near'; k++) { a = performance.now(); towns.update(0, 0, eye); steps.push(+(performance.now() - a).toFixed(1)); }
      a = performance.now(); towns.plan(id); const planMs = Math.max(...far), planFrames = far.length;
      let tris = 0, meshes = 0;
      scene.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
      out.push({ level: tw.level, lots: tw.lots.length, quay: tw.quay?.length ?? 0, yard: Boolean(tw.yard), planMs: +planMs.toFixed(1), planFrames, frames: steps.length, sum: +steps.reduce((x, y) => x + y, 0).toFixed(1), max: Math.max(...steps), p90: [...steps].sort((x, y) => x - y)[Math.floor(steps.length * 0.9)], tris: Math.round(tris), meshes, slowest: towns.slowest });
      towns.dispose();
    }
    return out;
  }, [id, quality]);
}

const report = { out: OUT, sizes: {} };
for (const tag of SIZE ? [SIZE] : ['pc', 'celular']) {
  const { page, ctx, errors, ports } = await open(tag);
  console.log(tag, 'ports', JSON.stringify(ports));
  const R = (report.sizes[tag] = { ports, perf: null, errors });
  if (!ONLY || ONLY === 'perf' || ONLY === 'cost') {
    R.cost = { small: await cost(page, ports.small, tag === 'pc' ? 'alta' : 'celular'), big: await cost(page, ports.big, tag === 'pc' ? 'alta' : 'celular'), yard: await cost(page, ports.yardy, tag === 'pc' ? 'alta' : 'celular') };
    console.log(tag, 'cost', JSON.stringify(R.cost));
  }
  if (!ONLY || ONLY === 'perf') {
    await page.evaluate((id) => { const st = __game.G.net.state; st.ports ??= {}; st.ports[id] = { wealth: 0, level: 5, stock: {}, at: null }; }, ports.big);
    await page.evaluate(() => __hold({ pos: [0, 30, 0], yaw: 0, pitch: 0, fov: 60 }));
    await page.waitForTimeout(2500);
    R.perf = await approach(page, ports.big, 10);
    console.log(tag, 'approach', JSON.stringify(R.perf));
  }
  if (!ONLY || ONLY === 'shots' || ONLY === 'home') {
    // the home island's yard, the works the two launch from: from the beach and from above
    const V = await page.evaluate(() => {
      const Y = __I.HOME_YARD, f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], r = [Math.cos(Y.yaw), -Math.sin(Y.yaw)], g = (x, z) => __I.terrainY(x, z);
      const at = (along, across, h) => { const x = Y.x + f[0] * along + r[0] * across, z = Y.z + f[1] * along + r[1] * across; return [x, Math.max(g(x, z), 0) + h, z]; };
      const look = (p, q) => { const dx = q[0] - p[0], dz = q[2] - p[2]; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(q[1] - p[1], Math.hypot(dx, dz)) }; };
      const a = at(14, 13, 1.7), b = at(-2, -7, 3), c = at(-26, 16, 22), d = at(4, -8, 1.65), e = at(-8, -16, 4);
      return { side: { pos: a, ...look(a, b), fov: 70 }, above: { pos: c, ...look(c, at(4, -6, 0)), fov: 60 }, shed: { pos: d, ...look(d, e), fov: 75 } };
    });
    for (const k of Object.keys(V)) await shoot(page, `${tag}-casa-estaleiro-${k}`, V[k]);
  }
  if (!ONLY || ONLY === 'shots') {
    for (const [where, id] of [['ilha', ports.small], ['continente', ports.big], ['estaleiro', ports.yardy]]) {
      for (const level of where === 'estaleiro' ? [5] : tag === 'pc' ? LEVELS : [3, 5]) {
        await grow(page, id, level);
        const V = await page.evaluate(VIEWS, id);
        const name = (k) => `${tag}-${where}-n${level}-${k}`;
        for (const k of ['deck', 'quay', 'square', 'tavern', 'yard', 'above']) if (V[k] && (tag === 'pc' || k !== 'above')) await shoot(page, name(k), V[k]);
        if (V.deck) await shoot(page, name('noite'), V.deck, 0.93);
        if (V.square && level >= 3) await shoot(page, name('praca-noite'), V.square, 0.93);
        const S = await page.evaluate(() => __game.world.stats());
        console.log(tag, where, level, 'tris', S.triangles, 'calls', S.calls);
      }
    }
  }
  await ctx.close();
}
await browser.close();
server.close?.();
fs.rmSync(dataDir, { recursive: true, force: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
const errs = Object.values(report.sizes).flatMap((s) => s.errors);
console.log(errs.length ? `console errors:\n${errs.join('\n')}` : 'no console errors');
process.exit(0);
