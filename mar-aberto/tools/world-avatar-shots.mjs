// The people's pictures and numbers: opens tools/world-avatar-lab.html in a headless Chrome, takes a picture of each
// action from the game's cameras (first person at the other, the ship's camera from outside, behind the glider, far),
// strips of frames for the motions (a row of moments a short time apart), at a computer's size and a phone's, and
// measures the two players with 48 townsfolk: draw calls, triangles, the update's and the frame's milliseconds.
//
//   node tools/world-avatar-shots.mjs [--out DIR] [--only perf|shots|strips] [--size pc,celular] [--acts a,b]
//
// Environment: PLAYWRIGHT_CORE (path to playwright-core).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/browser.mjs';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = arg('--out', '/tmp/mar-aberto-avatar');
const ONLY = arg('--only', null);
const SIZES = (arg('--size', 'pc,celular')).split(',');
const ACTS = arg('--acts', null)?.split(',');
fs.mkdirSync(OUT, { recursive: true });
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/mar-aberto/tools/world-avatar-lab.html?hold=1`;
const browser = await launch(chromium, { args: ['--mute-audio'] });
const errors = [];
const tag = 'novo';

for (const size of SIZES) {
  const phone = size === 'celular';
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${size}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
  await p.goto(base + (phone ? '&q=celular' : ''));
  await p.waitForFunction(() => window.__lab?.ready, null, { timeout: 60000 });

  if (!ONLY || ONLY === 'perf') {
    const perf = await p.evaluate(() => {
      // each case measured three times, the quickest kept (a shared machine's noise only ever adds)
      const L = window.__lab, out = {};
      const best = (n) => { let b = null; for (let i = 0; i < 3; i++) { const m = L.measure(n); if (!b || m.frame < b.frame) b = m; } return b; };
      L.setCam('ship'); L.people = []; L.setAction('walk');
      L.measure(60); out.players = best(240);
      L.makeFolk(48); L.setCam('far'); L.measure(60); out.playersAndFolk = best(240);
      L.setCam('ship'); L.orbit.dist = 20; L.measure(30); out.near = best(120);
      return out;
    });
    console.log(`${tag} ${size}`, JSON.stringify(perf));
    fs.writeFileSync(path.join(OUT, `perf-${tag}-${size}.json`), JSON.stringify(perf, null, 1));
  }
  if (!ONLY || ONLY === 'shots') {
    const shots = [
      ['idle', 'orbit', { yaw: 0.5, pitch: 0.12, dist: 4.2 }], ['idle', 'eye'], ['head', 'orbit', { yaw: 3.30, pitch: 0.0, dist: 0.62 }], ['walk', 'ship'], ['run', 'orbit', { yaw: 1.4, pitch: 0.1, dist: 7 }],
      ['wheel', 'orbit', { yaw: 2.6, pitch: 0.3, dist: 4 }], ['row', 'orbit', { yaw: 1.2, pitch: 0.3, dist: 4 }], ['swim', 'orbit', { yaw: 0.9, pitch: 0.35, dist: 5 }],
      ['chop', 'orbit', { yaw: 1.3, pitch: 0.15, dist: 4 }], ['sit', 'orbit', { yaw: 0.8, pitch: 0.15, dist: 4 }], ['cutlass', 'orbit', { yaw: 1.0, pitch: 0.12, dist: 4.5 }],
      ['down', 'orbit', { yaw: 0.8, pitch: 0.5, dist: 4.5 }], ['glide', 'glider'], ['crowd', 'far'], ['crowd', 'ship'],
      ['headq', 'orbit', { yaw: 3.85, pitch: 0.06, dist: 1.35 }], ['back', 'orbit', { yaw: 0.05, pitch: 0.06, dist: 1.5 }],
    ];
    for (const [act, cam, orb] of shots) {
      if (ACTS && !ACTS.includes(act)) continue;
      await p.evaluate(([act, cam, orb]) => {
        const L = window.__lab;
        if (act === 'crowd') { L.makeFolk(48); L.setAction('walk'); } else { L.people = []; L.setAction(act); }
        L.setCam(cam); if (orb) Object.assign(L.orbit, orb);
        const hd = act === 'head' || act === 'headq' || act === 'back';
        L.orbit.target.set(hd ? -0.8 : 0, act === 'swim' ? -0.4 : act === 'down' ? 0.3 : hd ? 1.42 : 0.85, act === 'swim' ? -1 : 0);
        for (let i = 0; i < 150; i++) L.frame(1 / 60);
      }, [act, cam, orb ?? null]);
      await p.screenshot({ path: path.join(OUT, `${tag}-${size}-${act}-${cam}.png`) });
    }
  }
  if (!ONLY || ONLY === 'strips') {
    // strips: n moments of one motion side by side, drawn into one picture
    const strips = [['walk', 6, 0.11, { yaw: 1.57, pitch: 0.03, dist: 2.9 }], ['run', 6, 0.075, { yaw: 1.57, pitch: 0.03, dist: 3.1 }], ['jump', 6, 0.12, { yaw: 1.4, pitch: 0.05, dist: 5 }],
      ['flight', 12, 1.6, null], ['cutlass', 6, 0.12, { yaw: 1.2, pitch: 0.1, dist: 4 }], ['harpoon', 6, 0.12, { yaw: 1.4, pitch: 0.1, dist: 4.5 }],
      ['down', 8, 0.8, { yaw: 1.0, pitch: 0.45, dist: 4.5 }], ['hurt', 6, 0.1, { yaw: 0.7, pitch: 0.1, dist: 4 }], ['turn', 6, 0.12, { yaw: 0.4, pitch: 0.2, dist: 4.5 }], ['swim', 6, 0.25, { yaw: 1.3, pitch: 0.3, dist: 4 }]];
    for (const [act, n, step, orb] of strips) {
      if (ACTS && !ACTS.includes(act)) continue;
      if (phone && act !== 'walk' && act !== 'flight') continue;
      const url = await p.evaluate(([act, n, step, orb]) => {
        const L = window.__lab, c = L.renderer.domElement;
        L.people = []; L.setAction(act);
        const w = Math.round(c.width / 2), h = Math.round(c.height / 2), cols = Math.min(n, 6), rows = Math.ceil(n / cols);
        const out = document.createElement('canvas'); out.width = w * cols; out.height = h * rows;
        const g = out.getContext('2d');
        for (let i = 0; i < 30; i++) L.frame(1 / 60);
        for (let k = 0; k < n; k++) {
          const frames = Math.max(1, Math.round(step * 60));
          for (let i = 0; i < frames; i++) {
            if (orb) { L.setCam('orbit'); Object.assign(L.orbit, orb); const pk = L.avatars[0].points?.pack; L.orbit.target.set(-0.8, act === 'swim' ? -0.5 : act === 'down' ? 0.3 : 0.85, 0); if (act === 'jump' || act === 'run' || act === 'walk') L.orbit.target.set(L.avatars[0].root.position.x, 0.9, L.avatars[0].root.position.z); void pk; }
            else { L.setCam('glider'); }
            L.frame(1 / 60);
          }
          g.drawImage(c, (k % cols) * w, Math.floor(k / cols) * h, w, h);
          g.fillStyle = '#000a'; g.fillRect((k % cols) * w, Math.floor(k / cols) * h, 120, 22); g.fillStyle = '#fff'; g.font = '14px sans-serif';
          g.fillText(`${act} ${(30 / 60 + (k + 1) * step).toFixed(2)} s`, (k % cols) * w + 6, Math.floor(k / cols) * h + 16);
        }
        return out.toDataURL('image/png');
      }, [act, n, step, orb]);
      fs.writeFileSync(path.join(OUT, `strip-${size}-${act}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  await ctx.close();
}
await browser.close();
srv.close();
if (errors.length) { console.log('console errors:'); for (const e of errors.slice(0, 20)) console.log('  ' + e); process.exitCode = 1; }
else console.log(`no console errors; pictures in ${OUT}`);
