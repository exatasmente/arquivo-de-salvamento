// Contact sheets of the Sol entity (stage 4, part 6), from tools/entity-preview.html:
//   PLAYWRIGHT_CORE=<playwright-core> node tools/sol/folha.mjs <out dir> <prefix> [query]
//   writes <prefix>-folha.png (every pose x every week, front and back, and a close of the head each week) and
//   <prefix>-cabeca-s1..s4.png (the head of each week, big; with look=1998, the paper mask). query: e.g. 'look=1998', 'procedural', 'tier=leve'.
import { launch } from '../../../tools/browser.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const OUT = path.resolve(process.argv[2] || '.');
const PRE = process.argv[3] || 'sol';
const Q = process.argv[4] || '';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { base, close } = await serve();
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`${base}/o-dia-que-sobra/tools/entity-preview.html?${Q}`);
await Promise.race([page.waitForFunction(() => window.__ent?.ready), new Promise((_, no) => page.on('pageerror', (e) => no(e)))]);
const png = (d) => Buffer.from(d.split(',')[1], 'base64');
const title = `Sol - ${PRE} (${Q || 'novo alto'})`;
fs.writeFileSync(path.join(OUT, `${PRE}-folha.png`), png(await page.evaluate((title) => window.__ent.folha({ title }), title)));
for (const s of [1, 2, 3, 4]) fs.writeFileSync(path.join(OUT, `${PRE}-cabeca-s${s}.png`), png(await page.evaluate((s) => window.__ent.mask(s), s)));
if (process.env.LADO) for (const v of ['lado', 'tres']) fs.writeFileSync(path.join(OUT, `${PRE}-cabeca-s4-${v}.png`), png(await page.evaluate((v) => window.__ent.mask(4, { view: v }), v)));
console.log(JSON.stringify({ info: await page.evaluate(() => window.__ent.info()), errs: errs.slice(0, 5) }));
await browser.close(); close();
