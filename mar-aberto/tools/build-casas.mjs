// Screenshots of the houses of Mar Aberto: a street of both architectures, the wall where they meet, and each
// one's lift (from outside, riding it, arriving on its terrace), in the lab's walk mode: a ground room looking at its door, a room,
// a stair from below and from the top, a room over a passage, a hut over the water, a terrace; each time in its
// own light. Serves the channel repository on PORT itself and stops when done.
//   node tools/build-casas.mjs <out dir> [only ...names]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const PORT = Number(process.env.PORT ?? 8943);
const out = process.argv[2] ?? path.join(here, '../.shots');
const only = process.argv.slice(3);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright-core');
const { launch } = await import(path.join(root, 'tools/browser.mjs'));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));
fs.mkdirSync(out, { recursive: true });
const browser = await launch(chromium);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/mar-aberto/tools/build-lab.html`);
  await page.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 }).catch((e) => { console.log(errors.join("\n")); throw e; });
  await page.evaluate(() => window.lab.ui(false));
  const shot = async (name, shapes, kind, turn = 0) => {
    if (only.length && !only.some((o) => name.includes(o))) return;
    const sp = await page.evaluate(([shapes, kind, turn]) => {
      for (const s of shapes) { window.lab.walk(null); window.lab.load(s); const sp = window.lab.spot(kind); if (sp) { sp.yaw += turn; window.lab.walk(sp); return { s, sp }; } }
      return null;
    }, [shapes, kind, turn]);
    if (!sp) { console.log('no spot for', name); return; }
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log('shot', name, JSON.stringify(sp));
  };
  const still = async (name, fn) => {
    if (only.length && !only.some((o) => name.includes(o))) return;
    await page.evaluate(fn);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log('shot', name);
  };
  for (const [era, look] of [['past', 'golden'], ['future', 'cel']]) {
    await page.evaluate(([e, l]) => { window.lab.walk(null); window.lab.setLook(l); window.lab.setEra(e); window.lab.sun(e === 'past' ? 22 : 40, 215); window.lab.setTime(null); }, [era, look]);
    // The street of both, from outside, and the wall where two meet.
    await still(`${era}-luz-rua-das-duas`, () => { window.lab.load('street'); window.lab.frame(); window.lab.view(3.45, 0.22, 26); window.lab.flush(); });
    await still(`${era}-luz-onde-se-encontram`, () => { window.lab.load('street'); window.lab.frame(); const t = window.lab.target(); window.lab.view(3.2, 0.12, 9, [t[0] - 5, t[1], t[2]]); window.lab.flush(); });
    // The lift of this architecture: a tall house, from outside (half-way up), riding it, arriving on top.
    await still(`${era}-elevador-de-fora`, () => { window.lab.load('tall'); window.lab.frame(); window.lab.spot('liftRide'); window.lab.walk(null); window.lab.view(3.6, 0.28, 16); window.lab.flush(); });
    await shot(`${era}-elevador-subindo`, ['tall', 'all'], 'liftRide');
    await shot(`${era}-elevador-chegando-no-terraco`, ['tall', 'all'], 'liftTop');
    await page.evaluate(() => { window.lab.walk(null); window.lab.setTime(null); });
  }
} finally {
  await browser.close();
  server.close();
}
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
