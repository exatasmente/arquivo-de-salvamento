// Screenshots of the buildings lab (tools/build-lab.html): every test shape of both times from two sides, under
// the golden light and the flat cel look. Serves the channel repository on PORT itself and stops when done.
//   node tools/build-shots.mjs <out dir> [only ...names]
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
  await page.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 });
  await page.evaluate(() => window.lab.ui(false));
  const shot = async (name, fn) => {
    if (only.length && !only.some((o) => name.includes(o))) return;
    await page.evaluate(fn);
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log('shot', name, JSON.stringify(await page.evaluate(() => window.lab.stats())));
  };
  const SHAPES = ['starters', 'L', 'tower', 'turret', 'row', 'court', 'slope', 'jut', 'passage', 'bridge', 'water'];
  for (const [era, look] of [['past', 'golden'], ['future', 'cel'], ['past', 'cel'], ['future', 'golden']]) {
    const mixed = (era === 'past') !== (look === 'golden');
    await page.evaluate(([e, l]) => { window.lab.setLook(l); window.lab.setEra(e); window.lab.sun(e === 'past' ? 16 : 40, 215); }, [era, look]);
    for (const s of mixed ? ['starters', 'L', 'water'] : SHAPES) {
      await shot(`${era}-${look}-${s}-a`, `window.lab.load('${s}'); window.lab.view(3.5, 0.38)`);
      if (!mixed) await shot(`${era}-${look}-${s}-b`, `window.lab.view(5.0, 0.3)`);
    }
    if (!mixed) {
      await shot(`${era}-${look}-all`, `window.lab.load('all'); window.lab.view(3.9, 0.62)`);
      await shot(`${era}-${look}-close-row`, `window.lab.load('row'); window.lab.frame(); window.lab.view(3.6, 0.12, 9)`);
      await shot(`${era}-${look}-close-roof`, `window.lab.load('court'); window.lab.frame(); window.lab.view(4.4, 0.75, 11)`);
      await shot(`${era}-${look}-close-L`, `window.lab.load('L'); window.lab.frame(); window.lab.view(5.2, 0.15, 10)`);
      await shot(`${era}-${look}-full-island`, `window.lab.load('full'); window.lab.view(3.9, 0.55, 95, [0, 0, 0])`);
      await shot(`${era}-${look}-full-street`, `window.lab.view(3.7, 0.08, 34, [-8, 4, -4])`);
      await shot(`${era}-${look}-eye`, `window.lab.load('all'); const t = window.lab.target(); window.lab.view(3.9, 0.05, 30)`);
      await shot(`${era}-${look}-ghost`, `window.lab.load('L'); window.lab.frame(); const c = Object.keys(window.lab.cells()).map(k => k.split(',').map(Number)); const top = c.reduce((a, b) => (b[1] > a[1] ? b : a)); window.lab.ghostAt([[top[0], top[1] + 1, top[2]]]); window.lab.view(3.5, 0.38)`);
      await page.evaluate(() => window.lab.hideGhost());
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
