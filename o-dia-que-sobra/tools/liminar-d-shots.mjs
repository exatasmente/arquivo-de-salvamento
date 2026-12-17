// Pictures of the film mode for the part of the house, the endings and the farol (the checks cannot wait on the real clock of a cutscene): each is a frame at a given
// time of a view, in the new picture and in the 1998 one. Written to SHOTS (default: ./shots-d).
//   node tools/liminar-d-shots.mjs            (PLAYWRIGHT_CORE; LOOK=1998 or novo, both by default)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from './liminar-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.SHOTS || path.resolve(here, '..', 'shots-d');
const looks = process.env.LOOK ? [process.env.LOOK] : ['novo', '1998'];
// [file name, view, seconds from the start of the view, the view's length, variant]
const FRAMES = [
  ['final4b-cena-frentista', 'final4b.monitor', 2.9, 12, null],
  ['final4b-cena-frentista-segundo-carro', 'final4b.monitor', 9.6, 12, null],
  ['final5-normal-carro', 'final5.carro', 1.0, 15, null],
  ['final5-farol-carro', 'final5.carro', 1.0, 15, { farol: true }],
  ['casa-cozinha', 'liminar.casa-cozinha', 4.0, 8, null],
  ['casa-bilhete', 'liminar.casa-bilhete', 5.0, 7, null],
  ['casa-quarto', 'liminar.casa-quarto', 6.0, 9, null],
];

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { launch } = await import(pathToFileURL(path.resolve(here, '..', '..', 'tools', 'browser.mjs')).href);
const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(OUT, { recursive: true });
try {
  for (const look of looks) {
    const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
    await page.goto(`${base}/o-dia-que-sobra/index.html?film&look=${look}`);
    await page.waitForFunction(() => typeof window.setup === 'function', null, { timeout: 60000 });
    await page.evaluate((l) => window.setup({ width: 960, height: 540, seed: 1, look: l, liminar: 'd' }), look);
    const shots = {}, cleanShown = {};
    for (const [name, view, at, len, variant] of FRAMES) {
      // (the stage keeps the instance of the cutscene it showed last: leave() makes the next frame build it again for the new variant)
      const data = await page.evaluate(([v, a, n, vr]) => { const st = window.__film.current.stage; st.setVariant(vr); st.leave(); window.shot({ from: v, duration: n }); const d = window.frame(a); window.__clean = (() => { let k = 0; window.__film.current.render.scene.traverse((o) => { if (o.userData?.cleanCar && o.name.endsWith('/carroceria')) { let p = o, v = true; while (p) { if (!p.visible) v = false; p = p.parent; } if (v) k++; } }); return k; })(); return d; }, [view, at, len, variant]);
      cleanShown[name] = await page.evaluate(() => window.__clean);
      fs.writeFileSync(path.join(OUT, `liminar6-${name}-${look}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
      console.log('shot', name, look);
      shots[name] = data;
    }
    // the proof of the A/B: the picture with the farol and the one without differ in the car's lamps (the frame is inside LOT_NEAR of final5.js, 20 to 21.4 s)
    const n = await page.evaluate(async ([a, b]) => {
      const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const A = await px(a), B = await px(b); let d = 0;
      for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) d++;
      return d;
    }, [shots['final5-farol-carro'], shots['final5-normal-carro']]);
    const same = shots['final5-farol-carro'] === shots['final5-normal-carro'];
    console.log('farol A/B', look, 'pixels that differ:', n, same ? '(IDENTICAL)' : '');
    // the clean car (the S6 way, the new picture only): its painted body is in the scene and on show for the farol frame, and not for the other; in the 1998 picture never.
    // Its waxed paint reads brighter than the dull one: the top quarter of the lightness over the car's body (960x540 frame)
    const lum = await page.evaluate(async ([a, b]) => {
      const q = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const D = g.getImageData(300, 250, 280, 95).data; const L = []; for (let k = 0; k < D.length; k += 4) L.push(D[k] * 0.3 + D[k + 1] * 0.59 + D[k + 2] * 0.11); L.sort((x, y) => y - x); const top = L.slice(0, L.length >> 2); return top.reduce((s, v) => s + v, 0) / top.length; };
      return [await q(a), await q(b)];
    }, [shots['final5-farol-carro'], shots['final5-normal-carro']]);
    const want = look === '1998' ? 0 : 1;
    console.log('clean car meshes on show: farol', cleanShown['final5-farol-carro'], 'normal', cleanShown['final5-normal-carro'], '| body lightness farol/normal', lum[0].toFixed(1), lum[1].toFixed(1));
    if (cleanShown['final5-farol-carro'] !== want || cleanShown['final5-normal-carro'] !== 0) { console.error(`FAIL: the farol frame has to show the clean car in the new picture only (${JSON.stringify(cleanShown)})`); process.exitCode = 1; }
    if (look !== '1998' && lum[0] < lum[1] * 1.3) { console.error('FAIL: the clean car does not read lighter than the dull one'); process.exitCode = 1; }
    if (same || n < 200) { console.error('FAIL: the farol frames do not differ'); process.exitCode = 1; }
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
