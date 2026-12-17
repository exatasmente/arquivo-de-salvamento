// Shared pieces of the liminal expansion's browser checks (liminar-*.mjs): the page served over http, the game opened on a night, a few helpers.
// Each check exports `run({ browser, base }) -> string[]` (the failures) and, run alone (`node tools/liminar-arbitro.mjs`), serves and launches by itself.
// PLAYWRIGHT_CORE points at a playwright-core; LOOK=1998 plays the old picture (faster without a GPU).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

export function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

/** A check's own reporter: prints ok/FAIL lines and collects the failures. */
export function reporter(name) {
  const failures = [];
  const ok = (cond, msg) => { console.log((cond ? 'ok    ' : 'FAIL  ') + `[${name}] ${msg}`); if (!cond) failures.push(`${name}: ${msg}`); return Boolean(cond); };
  return { ok, failures };
}

/** Opens the game on night `day` (a fresh page, `?debug=day:N`), waits for play, returns { page, errs, ctx }. */
export async function openGame(browser, base, { kind = process.env.KIND || 'desktop', day = 20, seed = 1, extra = '' } = {}) {
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/Service Worker registration blocked/.test(m.text())) errs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(`${base}/o-dia-que-sobra/index.html?debug=day:${day}&manual&silent&skiptutorial&nointro&seed=${seed}&wx=limpo${mobile ? '&touch' : ''}${process.env.LOOK ? '&look=' + process.env.LOOK : ''}${extra}`);
  await page.waitForFunction(() => window.__odq?.game?.state === 'play', null, { timeout: 90000 });
  return { page, errs, ctx };
}
/** Steps the game `n` frames of 1/60 s inside the page. */
export const step = (page, n) => page.evaluate((k) => { const G = window.__odq.game; for (let i = 0; i < k; i++) G.step(1 / 60); }, n);
/** Steps until the game clock reaches `min` (minutes, 00:00 is 0); at most `cap` frames. */
export const stepTo = (page, min, cap = 60 * 600) => page.evaluate(([m, c]) => { const G = window.__odq.game; let i = 0; while (G.time.minutes < m && i++ < c) G.step(1 / 60); return G.time.minutes; }, [min, cap]);

/** Runs a check alone: serves, launches, prints the failures and exits non-zero on any. */
export async function standalone(run) {
  const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
  const { chromium } = createRequire(import.meta.url)(PW);
  const { launch } = await import(pathToFileURL(path.resolve(here, '..', '..', 'tools', 'browser.mjs')).href);
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failures = [];
  try { failures = await run({ browser, base }); } finally { await browser.close(); srv.close(); }
  console.log(failures.length ? `\n${failures.length} FAIL` : '\nall ok');
  process.exit(failures.length ? 1 : 0);
}
export const isMain = (url) => process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === url;
