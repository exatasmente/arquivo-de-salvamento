// A picture of each view of the liminal expansion's film mode (`liminar.*`, and the house's), at chosen moments, with the actions that change them.
// Each frame is drawn by the film mode as the video would draw it (`setup`, `shot`, `frame`), in the new picture and in the 1998 one. Written to SHOTS
// (default ./shots-film) as JPEG, and a check: every frame must differ from a blank one, and the pairs that are meant to differ (an action on and off, the
// moments of one view) must differ.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/liminar-film-shots.mjs            (LOOK=1998 or novo for one look; both by default)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from './liminar-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.SHOTS || path.resolve(here, '..', 'shots-film');
const looks = process.env.LOOK ? [process.env.LOOK] : ['novo', '1998'];
// [file name, view, seconds from the start of the view, the view's length, actions]
export const FRAMES = [
  ['recorte-fora-do-lugar-antes', 'liminar.recorte-fora-do-lugar', 2.5, 8, []],
  ['recorte-fora-do-lugar-depois', 'liminar.recorte-fora-do-lugar', 6.5, 8, []],
  ['recorte-fora-do-lugar-luz-apagada', 'liminar.recorte-fora-do-lugar', 2.5, 8, ['luz-apagada']],
  ['recorte-balcao', 'liminar.recorte-balcao', 4.0, 8, []],
  ['interfone', 'liminar.interfone', 2.0, 8, []],
  ['substituto-camera', 'liminar.substituto-camera', 6.0, 12, []],
  ['promocao-sinal', 'liminar.promocao-sinal', 3.0, 6, []],
  ['promocao-posto', 'liminar.promocao-posto', 4.0, 8, []],
  ['promocao-fora', 'liminar.promocao-fora', 4.0, 8, []],
  ['corredor-ponto', 'liminar.corredor-ponto', 2.0, 12, []],
  ['corredor-ponto-relogio', 'liminar.corredor-ponto', 9.0, 12, []],
  ['corredor-ponto-sirene', 'liminar.corredor-ponto', 9.0, 12, ['sirene']],
  ['loja-esticada-nivel-0', 'liminar.loja-esticada', 2.0, 12, []],
  ['loja-esticada-nivel-1', 'liminar.loja-esticada', 6.0, 12, []],
  ['loja-esticada-nivel-2', 'liminar.loja-esticada', 10.0, 12, []],
  ['casa-fresta', 'liminar.casa-fresta', 3.0, 5, []],
  ['casa-vista', 'liminar.casa-vista', 4.0, 5, []],
  ['casa-cozinha', 'liminar.casa-cozinha', 4.0, 8, []],
  ['casa-bilhete', 'liminar.casa-bilhete', 5.0, 7, []],
  ['casa-quarto', 'liminar.casa-quarto', 6.0, 9, []],
];
// pairs that must not be the same picture
const DIFFER = [['recorte-fora-do-lugar-antes', 'recorte-fora-do-lugar-depois'], ['recorte-fora-do-lugar-antes', 'recorte-fora-do-lugar-luz-apagada'], ['corredor-ponto-relogio', 'corredor-ponto-sirene'], ['loja-esticada-nivel-0', 'loja-esticada-nivel-1'], ['loja-esticada-nivel-1', 'loja-esticada-nivel-2']];

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { launch } = await import(pathToFileURL(path.resolve(here, '..', '..', 'tools', 'browser.mjs')).href);
const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(OUT, { recursive: true });
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
let failed = 0;
try {
  for (const look of looks) {
    const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text()))) errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.goto(`${base}/o-dia-que-sobra/index.html?film&look=${look}`);
    await page.waitForFunction(() => typeof window.setup === 'function', null, { timeout: 60000 });
    await page.evaluate((l) => window.setup({ width: 960, height: 540, seed: 1, look: l, liminar: 'd' }), look);
    const got = {};
    for (const [name, view, at, len, actions] of FRAMES) {
      if (only && !only.test(name)) continue;
      const data = await page.evaluate(([v, a, n, ac]) => { window.shot({ from: v, duration: n, actions: ac }); return window.frame(a); }, [view, at, len, actions]);
      fs.writeFileSync(path.join(OUT, `liminar7-film-${name}-${look}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
      got[name] = data;
      console.log('shot', name, look);
    }
    // a function of time: the same frame asked again, after others, is the same picture; and the sound of the siren goes with its action only
    for (const name of ['recorte-fora-do-lugar-depois', 'corredor-ponto-sirene', 'loja-esticada-nivel-1', 'substituto-camera']) {
      if (!got[name]) continue;
      const [, view, at, len, actions] = FRAMES.find((f) => f[0] === name);
      const again = await page.evaluate(([v, a, n, ac]) => { window.shot({ from: v, duration: n, actions: ac }); return window.frame(a); }, [view, at, len, actions]);
      const same = again === got[name]; console.log(same ? 'ok  ' : 'FAIL', look, `${name}: the same frame asked again is the same picture`); if (!same) failed++;
    }
    const snd = await page.evaluate(() => { const v = 'liminar.corredor-ponto', a = window.__film.sounds(v, v), b = window.__film.sounds(v, v, ['sirene']); return [a.events.filter((e) => e.name === 'corredor_sirene').length, b.events.filter((e) => e.name === 'corredor_sirene').length]; });
    console.log(snd[0] === 0 && snd[1] === 2 ? 'ok  ' : 'FAIL', look, `the siren is in the sounds only with the action (${snd})`); if (!(snd[0] === 0 && snd[1] === 2)) failed++;
    const n = await page.evaluate(async (pairs) => {
      const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const out = [];
      for (const [a, b] of pairs) { if (!a || !b) { out.push(null); continue; } const A = await px(a), B = await px(b); let d = 0, sum = 0; for (let i = 0; i < A.length; i += 4) { const k = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); if (k > 60) d++; } out.push(d); void sum; }
      return out;
    }, DIFFER.map(([a, b]) => [got[a], got[b]]));
    DIFFER.forEach(([a, b], i) => { if (n[i] === null) return; const bad = n[i] < 200; console.log(bad ? 'FAIL' : 'ok  ', look, `${a} x ${b}: ${n[i]} pixels differ`); if (bad) failed++; });
    // a frame that is all one colour is a broken view
    const flat = await page.evaluate(async (m) => {
      const out = {};
      for (const [k, u] of Object.entries(m)) { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let mn = 255, mx = 0; for (let j = 0; j < d.length; j += 4) { const l = d[j] + d[j + 1] + d[j + 2]; if (l < mn) mn = l; if (l > mx) mx = l; } out[k] = mx - mn; }
      return out;
    }, got);
    for (const [k, v] of Object.entries(flat)) if (v < 60) { console.log('FAIL', look, k, 'is a flat picture'); failed++; }
    if (errs.length) { console.log('FAIL', look, 'console:', errs.slice(0, 4).join(' | ')); failed++; }
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(failed ? `${failed} FAIL` : 'all ok');
process.exit(failed ? 1 : 0);
