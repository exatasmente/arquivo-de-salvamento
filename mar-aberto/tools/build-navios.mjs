// Screenshots of the ships of Mar Aberto from the lab's ship mode: each design of the brief from the quarter, the
// beam, the bow and above, and walking inside a cabin and a hold. Serves the channel repository on PORT itself.
//   node tools/build-navios.mjs <out dir> [only ...names]      (a name is "<design>-<view>")
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const PORT = Number(process.env.PORT ?? 8944);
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
const DESIGNS = (process.env.DESIGNS ?? 'starter,cutter,ketch,schooner,trader,slim,largest').split(',');
const VIEWS = (process.env.VIEWS ?? 'quarter,beam,bow,stern,above,cabin,hold').split(',');
const LOOK = process.env.LOOK ?? 'golden';
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/mar-aberto/tools/build-lab.html?ship`);
  await page.waitForFunction(() => window.shipLab?.ready, null, { timeout: 60000 }).catch((e) => { console.log(errors.join('\n')); throw e; });
  await page.evaluate(() => { document.getElementById('ui').style.display = 'none'; });
  if (LOOK !== 'golden') await page.evaluate((l) => window.shipLab.look(l), LOOK);
  // another sea's seed: other bows, sterns, rigs' cut and paint for the same volumes
  const SEED = process.env.SEED ?? null;
  if (SEED) await page.evaluate((n) => { const el = document.getElementById('seed'); el.value = n; el.dispatchEvent(new Event('change')); }, SEED);
  for (const d of DESIGNS) {
    await page.evaluate((d) => window.shipLab.load(d), d);
    for (const v of VIEWS) {
      const name = `${d}-${v}${SEED ? '-s' + SEED : ''}`;
      if (only.length && !only.some((o) => name.includes(o))) continue;
      const ok = await page.evaluate(({ v }) => {
        const L = window.shipLab;
        if (['quarter', 'beam', 'bow', 'stern', 'above'].includes(v)) { L.view(v); return true; }
        const where = L.inside(v);
        if (!where) return false;
        L.walk(where.at, where.yaw, where.pitch ?? -0.15);
        return true;
      }, { v });
      if (!ok) { console.log('no', name); continue; }
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
      console.log(name);
    }
  }
  const stats = await page.evaluate(() => window.shipLab.stats());
  console.log(JSON.stringify(stats));
} finally {
  if (errors.length) console.log('errors:\n' + errors.slice(0, 10).join('\n'));
  await browser.close();
  server.close();
}
