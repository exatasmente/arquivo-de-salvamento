// Contact sheet of the vehicles, before and after their models (stage 4, part 3): each car style seen from the side, the front and
// three quarters, the truck, the delivery bike, the car with dark glass, the abandoned cars in the lot (as the layout has them) and a
// car at a pump at night with its cap open and its lights on; in the 1998 mode, in the tiers of the new picture and on a phone.
// The vehicles are staged under the canopy (built by the game's own buildCar/buildMoto, the game's clock stopped).
//   PLAYWRIGHT_CORE=<playwright-core> node tools/veiculos/shots.mjs --out <folder> [--prefix carros-depois] [--looks 1998,alto,leve,celular]
//        [--views sedan-lado,...] [--size 1280x720] [--sheet] [--models 0]
//   (--sheet also writes <prefix>-folha.png: one row per view, one column per look)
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
const prefix = arg('prefix', 'carros');
const looks = String(arg('looks', '1998,alto,leve,celular')).split(',');
const [W, H] = String(arg('size', '1280x720')).split('x').map(Number);
const MODELS = arg('models', '1') !== '0';
// a stage under the canopy, in the lane by the pumps (x 10.4, z -4.8); `az` is where the camera stands, in degrees round the vehicle
// (0 = in front of it, 90 = on its left, the driver's side), `d` its distance
const S = [10.4, -4.8];
const car = (opts, az, d = 6.2, extra = {}) => ({ kind: 'car', opts, az, d, ...extra });
const VIEWS = {
  'sedan-lado': car({ seed: 3, style: 'sedan', color: '#58708c', fuel: 'comum', capSide: 'right' }, 258, 5.2),
  'sedan-frente': car({ seed: 3, style: 'sedan', color: '#58708c', fuel: 'comum', capSide: 'right' }, 0, 5.4, { lights: true }),
  'sedan-34': car({ seed: 3, style: 'sedan', color: '#58708c', fuel: 'comum', capSide: 'right' }, 310, 5.8, { lights: true }),
  'hatch-lado': car({ seed: 5, style: 'hatch', color: '#8a4a40', fuel: 'etanol', capSide: 'right' }, 258, 5.0),
  'hatch-frente': car({ seed: 5, style: 'hatch', color: '#8a4a40', fuel: 'etanol', capSide: 'right' }, 0, 5.2, { lights: true }),
  'hatch-34': car({ seed: 5, style: 'hatch', color: '#8a4a40', fuel: 'etanol', capSide: 'right' }, 225, 5.4),
  'perua-lado': car({ seed: 7, style: 'perua', color: '#c4b894', fuel: 'aditivada', capSide: 'right' }, 258, 5.4),
  'perua-frente': car({ seed: 7, style: 'perua', color: '#c4b894', fuel: 'aditivada', capSide: 'right' }, 0, 5.6, { lights: true }),
  'perua-34': car({ seed: 7, style: 'perua', color: '#c4b894', fuel: 'aditivada', capSide: 'right' }, 225, 5.8, { lights: true }),
  'caminhao-34': car({ seed: 2, style: 'caminhao' }, 320, 9.0, { lights: true, driver: true }),
  'caminhao-lado': car({ seed: 2, style: 'caminhao' }, 250, 7.4),
  'moto-34': { kind: 'moto', opts: { seed: 17, color: '#5a5a48' }, az: 300, d: 3.4, lights: true, rider: false },
  'moto-lado': { kind: 'moto', opts: { seed: 17, color: '#5a5a48' }, az: 262, d: 3.4, rider: true },
  'vidro-escuro': car({ seed: 11, style: 'sedan', vidro: 'escuro' }, 320, 5.8, { lights: true, driver: true }),
  abandonados: { kind: 'lot', cam: [-13.6, 15.2], at: [-18.9, 17.6], flash: true },
  'bomba-noite': { kind: 'pump', opts: { seed: 9, style: 'sedan', fuel: 'comum', color: '#9a7a56' }, n: 2, cam: [4.0, -8.0], look: [6.8, -5.4], lights: true, cap: 1, door: 0 },
};
const only = arg('views', null) ? String(arg('views')).split(',') : Object.keys(VIEWS);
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
  const ready = await page.evaluate(async (want) => {
    const st = window.__odq.game.world.posto.store;
    for (let i = 0; i < 300 && want && !st.active; i++) await new Promise((r) => setTimeout(r, 100));
    document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove();
    return { active: st.active, mode: st.mode };
  }, look !== '1998' && MODELS);
  console.log(`${look}: models ${ready.active ? 'in' : 'off'} (${ready.mode})`);
  for (const name of only) {
    const v = VIEWS[name];
    await page.evaluate(async ({ v, S }) => {
      const O = window.__odq, G = O.game, r = O.render, T = r.THREE;
      const { buildCar } = await import('./src/models/car.js');
      const { buildMoto } = await import('./src/models/moto.js');
      for (const o of window.__staged ?? []) r.scene.remove(o);
      window.__staged = [];
      let at = v.at && v.kind !== 'lot' ? v.at : S, yaw = 0, cam;
      for (const k of ['hide', 'hideYaw', 'frozen']) delete G.player.st[k];
      const fl = G.inventory.flash; fl.on = Boolean(v.flash); fl.charge = fl.max;
      if (v.kind === 'car' || v.kind === 'pump') {
        const c = buildCar(r, v.kind === 'pump' ? { ...v.opts, capSide: G.world.carSpot(v.n).capSide } : v.opts);
        if (v.kind === 'pump') { const s = G.world.carSpot(v.n); at = [s.pos.x, s.pos.z]; yaw = s.yaw; c.root.position.set(at[0], 0, at[1]); c.root.rotation.y = yaw; }
        else { c.root.position.set(at[0], 0, at[1]); c.root.rotation.y = Math.PI / 2; yaw = Math.PI / 2; }
        c.setLights(Boolean(v.lights)); c.setDriver(Boolean(v.driver)); c.openCap(v.cap ?? 0); c.setDoor(v.door ?? 0);
        r.scene.add(c.root); window.__staged.push(c.root); c.update(0); c.update(0.05);
      } else if (v.kind === 'moto') {
        const m = buildMoto(r, v.opts); m.root.position.set(at[0], 0, at[1]); m.root.rotation.y = Math.PI / 2; yaw = Math.PI / 2;
        m.setLights(Boolean(v.lights)); m.setRider(v.rider !== false); r.scene.add(m.root); window.__staged.push(m.root); m.update(0); m.update(0.05);
      }
      if (v.cam) cam = v.cam;
      else { const a = yaw + v.az * Math.PI / 180; cam = [at[0] + Math.sin(a) * v.d, at[1] + Math.cos(a) * v.d]; }
      const look = v.kind === 'lot' ? v.at : v.look ?? at;
      const fx = look[0] - cam[0], fz = look[1] - cam[1], dist = Math.hypot(fx, fz);
      G.player.place({ x: cam[0], z: cam[1] }, -Math.atan2(fx, -fz));
      G.player.st.pitch = -Math.atan2(1.6 - (v.kind === 'moto' ? 0.6 : 0.75), dist);
      O.advance(2);
    }, { v, S });
    const file = `${OUT}${prefix}-${look}-${name}.png`;
    await (await page.$('#c')).screenshot({ path: file });
    shots.push({ look, name, file });
  }
  if (errs.length) { errors += errs.length; console.log(`  console (${look}):`, errs.slice(0, 4).join(' | ')); }
  await page.close();
}
if (arg('sheet', false)) {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  const cell = 320, ch = 180;
  const imgs = shots.map((s) => ({ ...s, src: 'data:image/png;base64,' + fs.readFileSync(s.file).toString('base64') }));
  const out = await page.evaluate(async ({ imgs, looks, only, cell, ch }) => {
    const c = document.createElement('canvas'); c.width = 110 + looks.length * cell; c.height = 24 + only.length * ch; const g = c.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#ddd'; g.font = '14px sans-serif';
    looks.forEach((l, i) => g.fillText(l, 110 + i * cell + 6, 17));
    only.forEach((v, j) => g.fillText(v, 4, 24 + j * ch + ch / 2));
    for (const s of imgs) {
      const im = new Image(); im.src = s.src; await im.decode();
      const i = looks.indexOf(s.look), j = only.indexOf(s.name), w = cell - 4, h = Math.min(ch - 4, w * im.height / im.width);
      g.drawImage(im, 110 + i * cell + 2, 24 + j * ch + 2, w, h);
    }
    return c.toDataURL('image/png');
  }, { imgs, looks, only, cell, ch });
  fs.writeFileSync(`${OUT}${prefix}-folha.png`, Buffer.from(out.split(',')[1], 'base64'));
  console.log('sheet', `${OUT}${prefix}-folha.png`);
  await page.close();
}
await browser.close(); srv.close();
console.log(`${shots.length} shots, ${errors} console errors`);
