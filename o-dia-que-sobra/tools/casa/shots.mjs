// Contact sheet of the house, before and after its models (stage 4, part 5: tools/casa/, src/models/casa/): the casa preview
// (tools/casa-preview.html, the scene's own lights, rendered at a fixed time) at fixed views, in the 1998 mode and in the tiers of the
// new picture, and on a phone. In the new picture it waits for the models to be in before it shoots, and says so.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/casa/shots.mjs --out <folder> [--prefix casa-depois] [--looks 1998,alto,leve,celular]
//        [--views quarto,cama,...] [--size 1280x720] [--models 0] [--sheet]
//   (--sheet also writes <prefix>-folha.png, all of them in a grid; --models 0 keeps the procedural house: what the game showed before)
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { VIEWS } from './views.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1]?.startsWith('--') || i + 1 >= process.argv.length ? true : process.argv[i + 1]); };
const OUT = String(arg('out', '.')).replace(/\/?$/, '/');
const prefix = arg('prefix', 'casa');
const looks = String(arg('looks', '1998,alto,leve,celular')).split(',');
const [W, H] = String(arg('size', '1280x720')).split('x').map(Number);
const MODELS = arg('models', '1') !== '0';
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
  const errs = []; page.on('console', (m) => { if (m.type() === 'error' && (MODELS || !/Failed to load resource|ERR_FAILED/.test(m.text()))) errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
  if (!MODELS) await page.route('**/assets/*/*.glb', (r) => r.abort());
  const lq = look === '1998' ? 'look=1998' : `look=novo&tier=${phone ? 'leve' : look}`;
  let first = true;
  for (const name of only) {
    await page.goto(`http://127.0.0.1:${port}/o-dia-que-sobra/tools/casa-preview.html?manual&${lq}&${VIEWS[name]}`);
    await page.waitForFunction(() => window.__c, null, { timeout: 120000 });
    const st = await page.evaluate(async (want) => {
      const c = window.__c; document.getElementById('hud')?.remove();
      if (want) { const { loadModels } = await import('../src/models/swap.js'); await loadModels(); }
      const t = Number(new URLSearchParams(location.search).get('t') ?? 1.3);
      c.render(t);
      return { active: Boolean(c.casa.models?.active), mode: c.r.mode };
    }, look !== '1998' && MODELS);
    if (first) { console.log(`${look}: casa models ${st.active ? 'ON' : 'off'} (mode ${st.mode})`); first = false; }
    const file = `${OUT}${prefix}-${look}-${name}.png`;
    await (await page.$('#c')).screenshot({ path: file });
    shots.push({ look, name, file });
  }
  if (errs.length) { errors += errs.length; console.log('ERRORS', look, errs.slice(0, 5)); }
  await page.close();
}
if (arg('sheet', false) === true) {
  const cellW = 300, cellH = 169, cols = Math.min(only.length, 6);
  const rows = [];
  for (let i = 0; i < only.length; i += cols) rows.push(only.slice(i, i + cols));
  const html = `<html><body style="margin:0;background:#111;font:12px monospace;color:#ddd"><table style="border-collapse:collapse">` +
    rows.map((names) => `<tr><td></td>${names.map((n) => `<td style="text-align:center;padding:2px">${n}</td>`).join('')}</tr>` +
      looks.map((l) => `<tr><td style="padding:4px;writing-mode:vertical-rl">${l}</td>${names.map((n) => { const s = shots.find((x) => x.look === l && x.name === n); return `<td style="padding:1px"><img style="width:${cellW}px;height:${cellH}px;object-fit:cover;display:block" src="data:image/png;base64,${fs.readFileSync(s.file).toString('base64')}"></td>`; }).join('')}</tr>`).join('')).join('') +
    `</table></body></html>`;
  const page = await browser.newPage({ viewport: { width: 40 + cols * (cellW + 2), height: 400 } });
  await page.setContent(html);
  await page.screenshot({ path: `${OUT}${prefix}-folha.png`, fullPage: true });
  await page.close();
  console.log('sheet', `${OUT}${prefix}-folha.png`);
}
await browser.close(); srv.close();
process.exit(errors ? 1 : 0);
