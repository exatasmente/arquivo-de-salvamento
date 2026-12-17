// Contact sheet of an area, before and after its models (stage 4: the store, part 1; the apron and the pumps, part 2): the game's
// own picture at fixed views, in the 1998 mode and in the tiers of the new one, and on a phone. It waits for the models to be in
// (the new picture only) before it shoots, and says so.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/models/shots.mjs --area loja|patio --out <folder> [--prefix loja-depois]
//        [--looks 1998,alto,medio,leve,celular] [--views loja,balcao,...] [--size 1280x720] [--sheet]
//   (--sheet also writes <prefix>-folha.png, all of them in a grid)
// With --models 0 every area keeps the procedural props in the new picture (what the game showed before the models).
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1]?.startsWith('--') || i + 1 >= process.argv.length ? true : process.argv[i + 1]); };
const OUT = String(arg('out', '.')).replace(/\/?$/, '/');
const AREA = String(arg('area', 'loja'));
const prefix = arg('prefix', AREA);
const looks = String(arg('looks', AREA === 'patio' ? '1998,alto,leve,celular' : '1998,alto,medio,leve,celular')).split(',');
const [W, H] = String(arg('size', '1280x720')).split('x').map(Number);
const MODELS = arg('models', '1') !== '0';
// name: [x, z, yaw deg (forward = sin, -cos), pitch deg, what to do before the shot]
const AREAS = {
  loja: {
    loja: [3.4, 4.1, 100, -4], balcao: [10.0, 4.2, 144, -8], gondola: [3.6, 10.4, 33, -10], geladeira: [5.5, 5.2, 270, -6],
    monitor: [14.72, 9.45, 0, -3], atras: [12.6, 9.7, 200, -12], cafe: [13.6, 5.6, 75, -16], porta: [10.6, 7.6, -35, -2],
    fora: [7.0, -3.0, 160, -4],                       // (from the apron: the windows' frames and the door seen from outside)
  },
  patio: {
    patio: [12.0, -19.0, 180, 3], bombas: [6.0, -4.0, 0, -9], bomba4: [19.0, -6.2, 8, -13], cobertura: [12.0, -1.5, 0, 26],
    lateral: [-6.5, -5.2, 100, 4], fachada: [9.0, -6.8, 180, 3], placa: [-21.5, -15.5, 57, 24], calibrador: [24.75, -2.1, 90, -14, 'lanterna'],
    quadro: [19.0, 13.35, 0, -6, 'quadro'],          // (the breaker board in the service area, its door open, by the flashlight)
    deposito: [21.45, 17.5, 28, -8, 'lanterna'], fantasia: [22.95, 14.3, -157, -14, 'lanterna'],   // (the old storeroom: the standee or the costume)
  },
};
const VIEWS = AREAS[AREA];
const only = arg("views", null) ? String(arg("views")).split(",") : Object.keys(VIEWS).filter((k) => k !== "fora");
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
const srv = await new Promise((res) => { const s = http.createServer((req, rs) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rs.writeHead(404); rs.end(); return; } rs.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rs); }); s.listen(0, '127.0.0.1', () => res(s)); });
const port = srv.address().port;
const browser = await launch(chromium, { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const shots = [];
let errors = 0;
for (const look of looks) {
  const phone = look === 'celular';
  const vp = phone ? { width: 844, height: 390 } : { width: W, height: H };
  const page = await browser.newPage({ viewport: vp, hasTouch: phone, isMobile: phone });
  page.setDefaultTimeout(240000);
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
  if (!MODELS) await page.route('**/assets/*/*.glb', (r) => r.abort());
  const q = `debug=day:2&manual&skiptutorial&wx=limpo&silent${look === '1998' ? '&look=1998' : `&look=novo&tier=${phone ? 'leve' : look}`}`;
  await page.goto(`http://127.0.0.1:${port}/o-dia-que-sobra/index.html?${q}`);
  await page.waitForFunction(() => window.__odq && window.__odq.game, null, { timeout: 120000 });
  const store = await page.evaluate(async (want) => {
    const st = window.__odq.game.world.posto.store;
    for (let i = 0; i < 200 && want && !st.active; i++) await new Promise((r) => setTimeout(r, 100));
    return { active: st.active, mode: st.mode };
  }, look !== '1998' && MODELS);
  console.log(`${look}: store models ${store.active ? 'ON' : 'off'} (mode ${store.mode})`);
  await page.evaluate(() => { document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove(); document.querySelector('#mobile, .mobile-layer')?.remove(); });
  for (const name of only) {
    const [x, z, yaw, pitch, act] = VIEWS[name];
    await page.evaluate(([x, z, yaw, pitch, act]) => {
      const G = window.__odq.game; G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180;
      for (const k of ['hide', 'hideYaw', 'frozen']) delete G.player.st[k];
      const fl = G.inventory.flash; fl.on = act === 'lanterna' || act === 'quadro'; fl.charge = fl.max;   // (the dark corners, by the flashlight the attendant carries)
      window.__odq.advance(fl.on ? 60 : 4);   // (the flashlight turns to the view over a few frames)
      if (act === 'quadro') { G.world.posto.props['quadro-forca'].door.rotation.y = -1.9; G.draw(); }   // (the door as the game opens it: state.quadroAberto 1)
    }, [x, z, yaw, pitch, act ?? null]);
    if (name === 'monitor') await page.evaluate(() => { const O = window.__odq; for (let i = 0; i < 600 && !O.game.cameras.ambient; i++) O.game.step(1 / 60); O.advance(2); });
    const file = `${OUT}${prefix}-${look}-${name}.png`;
    await (await page.$('#c')).screenshot({ path: file });
    shots.push({ look, name, file });
  }
  if (errs.length) { errors += errs.length; console.log('ERRORS', look, errs.slice(0, 5)); }
  await page.close();
}
if (arg('sheet', false) === true) {
  const cols = only.length, cellW = 320, cellH = 180;
  const html = `<html><body style="margin:0;background:#111;font:12px monospace;color:#ddd"><table style="border-collapse:collapse">` +
    `<tr><td></td>${only.map((n) => `<td style="text-align:center;padding:2px">${n}</td>`).join('')}</tr>` +
    looks.map((l) => `<tr><td style="padding:4px;writing-mode:vertical-rl">${l}</td>${only.map((n) => { const s = shots.find((x) => x.look === l && x.name === n); return `<td style="padding:1px"><img style="width:${cellW}px;height:${cellH}px;object-fit:cover;display:block" src="data:image/png;base64,${fs.readFileSync(s.file).toString('base64')}"></td>`; }).join('')}</tr>`).join('') +
    `</table></body></html>`;
  const page = await browser.newPage({ viewport: { width: 40 + cols * (cellW + 2), height: 30 + looks.length * (cellH + 2) } });
  await page.setContent(html);
  await page.screenshot({ path: `${OUT}${prefix}-folha.png`, fullPage: true });
  await page.close();
  console.log('sheet', `${OUT}${prefix}-folha.png`);
}
await browser.close(); srv.close();
process.exit(errors ? 1 : 0);
