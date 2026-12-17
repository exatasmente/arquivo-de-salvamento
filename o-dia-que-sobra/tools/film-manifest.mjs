// Writes src/film-manifest.json from the film mode itself (`__film.manifest()`): the views of every cutscene, the actions and the anchors, so that the
// manifest cannot drift from the code. `--check` only compares (exit 1 when the file is not what the code says).
//   PLAYWRIGHT_CORE=<playwright-core> node tools/film-manifest.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from './liminar-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', 'src', 'film-manifest.json');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { launch } = await import(pathToFileURL(path.resolve(here, '..', '..', 'tools', 'browser.mjs')).href);
const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let code = 0;
try {
  const page = await browser.newPage();
  await page.goto(`${base}/o-dia-que-sobra/index.html?film&look=1998`);
  await page.waitForFunction(() => typeof window.setup === 'function' && window.__film, null, { timeout: 60000 });
  const m = await page.evaluate(() => window.__film.manifest());
  const text = JSON.stringify(m, null, 2) + '\n';
  if (process.argv.includes('--check')) { const same = fs.readFileSync(file, 'utf8') === text; console.log(same ? 'ok  film-manifest.json is what the code says' : 'FAIL film-manifest.json differs from the code'); code = same ? 0 : 1; }
  else { fs.writeFileSync(file, text); console.log('written', file, Object.keys(m.views).length, 'views'); }
} finally { await browser.close(); srv.close(); }
process.exit(code);
