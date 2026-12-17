// What the models of the new picture cost (stage 4: the store, part 1; the apron, part 2): the frame time of the new picture with the models and without them (the
// procedural props, as the game was before), in the same page, taking turns (so the machine's drift hits both), as
// tools/look-perf.mjs measures (headless Chrome with the software rasteriser: relative numbers, not a phone's).
//   PLAYWRIGHT_CORE=<playwright-core> node tools/models/perf.mjs [--views loja,monitor] [--configs "alto,medio,leve,leve (celular)"] [--frames 6] [--rounds 3]
// Each line: view, configuration, ms per frame (median) without -> with the models, draw calls and triangles of each (mean per frame).
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const VIEWS = { loja: [3.4, 4.1, 100, -4], monitor: [14.72, 9.45, 0, -3], balcao: [10.0, 4.2, 144, -8], patio: [12.0, -19.0, 180, 3], bombas: [6.0, -4.0, 0, -9] };
const want = String(arg('views', 'loja,monitor')).split(',');
const frames = Number(arg('frames', 6)), rounds = Number(arg('rounds', 3));
const desktop = [1280, 720], phone = [844, 390];
const ALL = [['alto', 'alto', desktop], ['medio', 'medio', desktop], ['leve', 'leve', desktop], ['leve (celular)', 'leve', phone], ['medio (celular)', 'medio', phone]];
const only = String(arg('configs', 'alto,medio,leve,leve (celular)')).split(',');
const CONFIGS = ALL.filter((c) => only.includes(c[0]));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
const srv = await new Promise((res) => { const s = http.createServer((req, rs) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rs.writeHead(404); rs.end(); return; } rs.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rs); }); s.listen(0, '127.0.0.1', () => res(s)); });
const browser = await launch(chromium, { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: desktop[0], height: desktop[1] } });
page.setDefaultTimeout(900000);
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`http://127.0.0.1:${srv.address().port}/o-dia-que-sobra/index.html?debug=day:2&manual&skiptutorial&wx=limpo&silent&look=novo&tier=alto`);
await page.waitForFunction(() => window.__odq?.game?.world?.posto?.store?.active, null, { timeout: 300000 });
await page.evaluate(() => { document.getElementById('splash')?.remove(); window.__odq.render.renderer.info.autoReset = false; });
const out = {};
for (const view of want) {
  const [x, z, yaw, pitch] = VIEWS[view];
  for (let round = 0; round < rounds; round++) for (const [label, tier, vp] of CONFIGS) for (const models of [false, true]) {
    await page.setViewportSize({ width: vp[0], height: vp[1] });
    const r = await page.evaluate(async ({ x, z, yaw, pitch, tier, frames, monitor, models }) => {
      const O = window.__odq, G = O.game, R = O.render;
      G.setLookMode('novo', false); R.setTier(tier);
      G.world.posto.store.setMode(models ? 'novo' : '1998');      // (the models alone: the picture stays the new one)
      G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180;
      if (monitor && !G.cameras.isOpen) G.cameras.open(); else if (!monitor && G.cameras.isOpen) G.cameras.close();
      O.advance(2); G.world.posto.store.setMode(models ? 'novo' : '1998');
      const gl = R.renderer.getContext(), ts = [], px = new Uint8Array(4);
      // a step of the game before each timed frame (not timed): the tiers that draw the shadows every other frame (by the game's
      // clock) are seen on both kinds of frame, whatever the clock was when the run began
      const cs = [], tr = [];
      for (let i = 0; i < frames + 2; i++) {
        G.step(1 / 60);
        R.renderer.info.reset(); const t0 = performance.now(); G.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const dt = performance.now() - t0;
        if (i >= 2) { ts.push(dt); cs.push(R.renderer.info.render.calls); tr.push(R.renderer.info.render.triangles); }
      }
      const avg = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
      return { ms: ts.sort((a, b) => a - b)[ts.length >> 1], calls: avg(cs), tris: avg(tr), active: G.world.posto.store.active, tier: R.tier };
    }, { x, z, yaw, pitch, tier, frames, monitor: view === 'monitor', models });
    if (r.active !== models) throw new Error('the store did not switch');
    if (r.tier !== tier) throw new Error(`the tier is ${r.tier}, not ${tier}`);
    ((out[view] ??= {})[label + (models ? ' +' : ' -')] ??= []).push(r);
  }
}
const med = (runs) => runs.map((r) => r.ms).sort((a, b) => a - b)[runs.length >> 1];
for (const view of want) for (const [label] of CONFIGS) {
  const a = out[view][label + ' -'], b = out[view][label + ' +'], la = a[a.length - 1], lb = b[b.length - 1];
  const ma = med(a), mb = med(b);
  console.log(`${view.padEnd(8)} ${label.padEnd(16)} ${ma.toFixed(0).padStart(5)} -> ${mb.toFixed(0).padStart(5)} ms (${((mb / ma - 1) * 100).toFixed(0).padStart(3)}%)   calls ${la.calls} -> ${lb.calls}   tris ${la.tris} -> ${lb.tris}`);
}
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await browser.close(); srv.close();
