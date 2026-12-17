// Captures of the customers in the game (stage 4, part 4): two at the counter, one paying, one walking in the store, at night, in a
// picture: the new one (alto, leve, a phone) with the models, the new one with today's procedural customers, the 1998 mode.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/clientes/shots.mjs <out dir> [prefix]
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const OUT = path.resolve(process.argv[2] || '.');
const PRE = process.argv[3] || 'clientes';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
const srv = await new Promise((res) => { const s = http.createServer((req, rs) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rs.writeHead(404); rs.end(); return; } rs.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rs); }); s.listen(0, '127.0.0.1', () => res(s)); });
const base = `http://127.0.0.1:${srv.address().port}/o-dia-que-sobra/index.html`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--no-sandbox'] });
const Q = 'debug=day:2&manual&skiptutorial&wx=limpo&silent';

const CASES = [
  { name: 'depois-alto', q: '&look=novo&tier=alto', vp: [960, 540] },
  { name: 'depois-leve', q: '&look=novo&tier=leve', vp: [960, 540] },
  { name: 'depois-celular', q: '&look=novo&tier=leve', vp: [390, 780], mobile: true },
  { name: 'antes-alto', q: '&look=novo&tier=alto', vp: [960, 540], block: true },
  { name: '1998', q: '&look=1998', vp: [960, 540], block: true },
];
const only = process.env.ONLY?.split(',');
for (const C of CASES) {
  if (only && !only.includes(C.name)) continue;
  const page = await browser.newPage({ viewport: { width: C.vp[0], height: C.vp[1] }, ...(C.mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}) });
  page.setDefaultTimeout(300000);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  if (C.block) await page.route('**/assets/clientes/*', (r) => r.abort());
  await page.goto(`${base}?${Q}${C.q}`); await page.waitForFunction(() => window.__odq?.game);
  await page.evaluate(() => { document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove(); });
  const st = await page.evaluate(async () => {
    const [{ loadModels }, { loadClientes }] = await Promise.all([import('./src/models/swap.js'), import('./src/models/clientes/index.js')]);
    await loadModels(); await loadClientes();
    const G = window.__odq.game, A = window.__odq.advance;
    G.customers.enable(false);
    const a = G.customers.spawnWalker({ seed: 23, produtos: ['biscoito'], pagamento: 20 });
    A(300);
    const b = G.customers.spawnWalker({ seed: 61, produtos: ['lata'], pagamento: 20 });
    for (let i = 0; i < 160 && !['placing', 'scanning', 'ready'].includes(a.state); i++) A(30);
    a.paying = true; A(60);
    return { a: a.state, b: b.state, dressed: G.customers.list.filter((c) => c.human?.modelo?.on).length, n: G.customers.list.length, time: G.time?.minutes };
  });
  const place = (x, z, yaw, pitch) => page.evaluate(([x, z, yaw, pitch]) => { const G = window.__odq.game; G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180; window.__odq.advance(2); }, [x, z, yaw, pitch]);
  const where = await page.evaluate(() => { const G = window.__odq.game; return G.customers.list.map((c) => ({ x: +c.human.root.position.x.toFixed(2), z: +c.human.root.position.z.toFixed(2), s: c.state })); });
  // the counter from the attendant's place (the paying one across it), then the shop floor where the other one walks
  await place(14.2, 9.7, 0, -10);
  fs.writeFileSync(path.join(OUT, `${PRE}-balcao-${C.name}.png`), await (await page.$('#c')).screenshot());
  // one more comes in from the door and walks across the shop floor: caught mid-stride, from beside the counter
  const walk = await page.evaluate(() => {
    const G = window.__odq.game, A = window.__odq.advance;
    const c = G.customers.spawnWalker({ seed: 4711, produtos: ['biscoito'], pagamento: 20 });
    let last = null;
    for (let i = 0; i < 400; i++) {
      A(6);
      const p = c.human.root.position;
      const moving = last && Math.hypot(p.x - last.x, p.z - last.z) > 0.02;
      last = { x: p.x, z: p.z };
      if (moving && i > 10 && p.x > 5.5 && p.x < 12.5 && p.z > 3 && p.z < 10) return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), state: c.state, i };
    }
    return { x: +c.human.root.position.x.toFixed(2), z: +c.human.root.position.z.toFixed(2), state: c.state, miss: true };
  });
  {
    const from = { x: 14.2, z: 9.7 };
    const yaw = Math.atan2(from.x - walk.x, from.z - walk.z) * 180 / Math.PI;     // (the player looks down -z at yaw 0)
    await page.evaluate(([x, z, yaw]) => { const G = window.__odq.game; G.player.place({ x, z }, yaw * Math.PI / 180); G.player.st.pitch = -0.1; G.draw(); }, [from.x, from.z, yaw]);
    fs.writeFileSync(path.join(OUT, `${PRE}-loja-andando-${C.name}.png`), await (await page.$('#c')).screenshot());
  }
  st.walk = walk;
  console.log(C.name, JSON.stringify({ ...st, where, errs: errs.slice(0, 3) }));
  await page.close();
}
await browser.close(); srv.close();
