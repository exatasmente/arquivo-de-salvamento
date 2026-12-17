// The proof that the liminal reels leave the views of the first video as they were: the same frames of the views of the opening, the routine, the nights,
// the pump 4, the phone, the cut, the card and the endings, drawn by the film mode with the reels built (the default) and without them (`?nolim`), must be
// the same picture, byte for byte. The reels add pieces to the stage's posto (hidden, in a group of their own) and read data files: none may show in another view.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/liminar-film-same.mjs            (LOOK=1998 or novo; 1998 by default, it is faster without a GPU)
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from './liminar-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const look = process.env.LOOK || '1998';
// [view, seconds into it, actions]
const FRAMES = [
  ['abertura.c13-quatro-semanas', 2, []], ['chegada.placa', 2, []], ['gerente.colete', 2, []], ['rotina.bico', 2, []], ['noites.carro-vazio', 2, []], ['bomba4.mostrador', 2, []],
  ['telefone.atende', 2, []], ['corte.figura', 2, []], ['cartao.salvando', 2, []], ['serie.v1-placa', 2, []], ['final1.calendario', 2, []], ['final4.escritorio', 2, []],
  ['final5.carro', 2, []], ['video3.ent-paga', 5, []], ['video3.monitor-perto', 5, []], ['final4b.monitor', 5, []], ['liminar.casa-cozinha', 4, []],
];
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { launch } = await import(pathToFileURL(path.resolve(here, '..', '..', 'tools', 'browser.mjs')).href);
const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
try {
  const run = async (extra) => {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
    await page.goto(`${base}/o-dia-que-sobra/index.html?film&look=${look}${extra}`);
    await page.waitForFunction(() => typeof window.setup === 'function', null, { timeout: 60000 });
    await page.evaluate((l) => window.setup({ width: 640, height: 360, seed: 1, look: l }), look);
    const out = {};
    for (const [view, at, actions] of FRAMES) out[view] = await page.evaluate(([v, a, ac]) => { const d = window.__film.listViews()[v]; window.shot({ from: v, duration: d.duration, actions: ac }); return window.frame(Math.min(a, d.duration)); }, [view, at, actions]);
    await page.close();
    return out;
  };
  const withReels = await run(''), without = await run('&nolim');
  for (const [view] of FRAMES) {
    const same = withReels[view] === without[view];
    console.log(same ? 'ok  ' : 'FAIL', look, view, same ? 'identical with and without the reels' : 'DIFFERS');
    if (!same) failed++;
  }
} finally { await browser.close(); srv.close(); }
console.log(failed ? `${failed} FAIL` : 'all ok');
process.exit(failed ? 1 : 0);
