// Captures of the Sol entity in the game (stage 4, part 6), at night: standing out on the forecourt seen by the player from a few
// metres, the paper face at the distance of the attack, and the same figure in a security camera's picture.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/sol/shots.mjs <out dir> [prefix] [query]     (query e.g. 'look=1998', 'tier=leve')
//   BLOCK=1 keeps the customers' models out (the entity procedural, as before this part)
//   writes <prefix>-posto-noite.png, <prefix>-perto.png, <prefix>-camera-<cam>.png
import { launch } from '../../../tools/browser.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const OUT = path.resolve(process.argv[2] || '.');
const PRE = process.argv[3] || 'sol';
const Q = process.argv[4] || 'look=novo&tier=alto';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { base, close } = await serve();
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
if (process.env.BLOCK) await page.route('**/assets/clientes/*', (r) => r.abort());
await page.goto(`${base}/o-dia-que-sobra/index.html?debug=day:16&manual&skiptutorial&wx=limpo&silent&${Q}`);
await page.waitForFunction(() => window.__odq?.game);
await page.evaluate(() => { document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove(); });
const info = await page.evaluate(async () => {
  const [{ loadModels }, { loadClientes }] = await Promise.all([import('./src/models/swap.js'), import('./src/models/clientes/index.js')]);
  if (window.__odq.render.mode === 'novo') { await loadModels(); await loadClientes(); }
  const O = window.__odq, G = O.game; O.advance(3);
  G.customers?.enable?.(false);
  return { mode: O.render.mode, time: G.time?.text?.(), dressed: Boolean(G.entity.ent.modelo) };
});
const scene = (o) => page.evaluate((o) => {
  const O = window.__odq, G = O.game, e = G.entity.ent, P = G.player;
  e.root.visible = false; G.draw();                         // (one frame out of sight: the model goes on)
  e.setStage(o.stage); e.root.position.set(o.ex, 0, o.ez); e.root.rotation.y = Math.atan2(o.px - o.ex, o.pz - o.ez); e.root.visible = true;
  e.update(1000, { pose: o.pose ?? 'olhando', desde: 990 });
  P.place({ x: o.px, z: o.pz }, Math.atan2(o.px - o.ex, o.pz - o.ez)); P.st.pitch = o.pitch ?? 0; if (o.eye) P.st.eye = o.eye;
  G.draw();
  return { on: Boolean(e.modelo?.on), visible: e.root.visible };
}, o);
const png = async (name) => fs.writeFileSync(path.join(OUT, `${PRE}-${name}.png`), await (await page.$('#c')).screenshot());
// out on the forecourt, by the pumps, seen from the canopy's edge
const r1 = await scene({ ex: 6.0, ez: 0.2, px: 6.5, pz: 6.6, stage: 3, pitch: 0.02 });
await png('posto-noite');
// the paper face at the distance of the attack (0.8 m)
const r2 = await scene({ ex: 6.0, ez: -4.0, px: 6.0, pz: -3.15, stage: 4, pitch: 0.12 });
await png('perto');
// in a security camera: placed in front of the camera's anchor, the monitor's picture of that camera
const cams = [];
for (const cam of ['cam2', 'cam6']) {
  const d = await page.evaluate((cam) => {
    const O = window.__odq, G = O.game, e = G.entity.ent, a = G.world.anchor(cam);
    e.setStage(3); const fx = a.dir.x, fz = a.dir.z, n = Math.hypot(fx, fz) || 1;
    e.root.position.set(a.pos.x + (fx / n) * 5.5, 0, a.pos.z + (fz / n) * 5.5); e.root.rotation.y = Math.atan2(-fx, -fz); e.root.visible = true;
    e.update(2000, { pose: 'olhando', desde: 1990 });
    G.cameras.setSync(true);
    const scr = G.cameras.film(O.game.time?.minutes ?? 0, { kind: 'cam', cam });
    return { url: scr.toDataURL('image/png'), at: [+e.root.position.x.toFixed(1), +e.root.position.z.toFixed(1)] };
  }, cam);
  fs.writeFileSync(path.join(OUT, `${PRE}-camera-${cam}.png`), Buffer.from(d.url.split(',')[1], 'base64'));
  cams.push({ cam, at: d.at });
}
console.log(JSON.stringify({ info, r1, r2, cams, errs: errs.slice(0, 5) }));
await browser.close(); close();
