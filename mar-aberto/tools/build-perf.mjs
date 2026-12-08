// How heavy the buildings are in a browser: a full island (up to 700 cells) built from nothing, one block added
// to one building, the draws and triangles, and the time of a frame. Serves the repository on PORT and stops.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const PORT = Number(process.env.PORT ?? 8943);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright-core');
const { launch } = await import(path.join(root, 'tools/browser.mjs'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));
const browser = await launch(chromium);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${PORT}/mar-aberto/tools/build-lab.html${process.argv[2] ? `?q=${process.argv[2]}` : ''}`);
  await page.waitForFunction(() => window.lab?.ready);
  for (const [era, look] of [['past', 'golden'], ['future', 'cel']]) {
    const r = await page.evaluate(async ([era, look]) => {
      const lab = window.lab;
      lab.setLook(look); lab.setEra(era); lab.load('clear');
      const t0 = performance.now(); lab.load('full'); const full = performance.now() - t0; lab.view(0.5, 0.3, 20, [6, 2, 6]); lab.flush();
      const stats = lab.stats();
      // One block on top of one building, then taken away again: what a click costs.
      const cells = lab.cells(), k = Object.keys(cells)[5].split(',').map(Number);
      let top = k[1]; while (cells[`${k[0]},${top + 1},${k[2]}`]) top++;
      const add = { ...cells, [`${k[0]},${top + 1},${k[2]}`]: 1 };
      // Each click adds a block on top of a different building (a real re-solve and re-draw, never a cache
      // hit): the click itself, then the frames that do the work at 6 ms a frame.
      const keys = Object.keys(cells), clicks = [], frames = [];
      for (let i = 0; i < 8; i++) {
        const k2 = keys[(i * 97) % keys.length].split(',').map(Number);
        let t2 = k2[1]; while (cells[`${k2[0]},${t2 + 1},${k2[2]}`]) t2++;
        clicks.push(+lab.click({ ...cells, [`${k2[0]},${t2 + 1},${k2[2]}`]: 1 }).toFixed(2));
        frames.push(await lab.framesLive(6));
        lab.click(cells); await lab.framesLive(6);
      }
      const click = { worker: lab.worker(), worstFrameMs: Math.max(...frames.map((f) => f.worstMs)), framesToFinish: frames.map((f) => f.frames), msToFinish: frames.map((f) => f.totalMs) };
      lab.view(3.9, 0.5, 120, [0, 0, 0]);
      const draws = [];
      for (let i = 0; i < 30; i++) { const a = performance.now(); lab.draw(); draws.push(performance.now() - a); }
      draws.sort((p, q) => p - q);
      return { era, cells: stats.cells, buildings: stats.buildings, triangles: stats.triangles, draws: stats.draws, calls: lab.stats().calls, fullMs: Math.round(full), clickMs: clicks, ...click, frameMedianMs: +draws[15].toFixed(1) };
    }, [era, look]);
    console.log(JSON.stringify(r));
  }
} finally { await browser.close(); server.close(); }
