// Writes the replica of the Sol's costume in the old storeroom (tools/sol/fantasia.js builds it in a page) into
// assets/patio/fantasia.glb: one node per piece, in the world's frame, the textures inside (the head's sheet as PNG for its holes,
// the net's and the cloth's as JPEG). The same bytes every time.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/sol/fantasia.mjs [--out <file>] [--preview <prefix>]
//   --preview writes <prefix>-<view>.png: the costume alone in a lit room, from the front, the side, the back and close
import { launch } from '../../../tools/browser.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const OUT = path.resolve(arg('out', path.join(here, '..', '..', 'assets', 'patio', 'fantasia.glb')));
const PREVIEW = arg('preview', null);
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { base, close } = await serve();
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 600, height: 600 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
page.on('response', (rs) => { if (rs.status() >= 400 && !/favicon/.test(rs.url())) errs.push(`${rs.status()} ${rs.url().replace(base, '')}`); });
await page.goto(`${base}/o-dia-que-sobra/tools/sol/fantasia.html`);
await page.waitForFunction(() => window.__fant?.ready || document.title === 'erro', null, { timeout: 300000 }).catch(() => {});
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
const res = await page.evaluate(() => window.__fant.nodes());

// ---- the glTF binary: one buffer, a view per array (4-byte aligned), an accessor per attribute, a material per node
const chunks = [], views = [], accessors = [];
let offset = 0;
const view = (buf, target) => {
  const pad = (4 - (buf.length % 4)) % 4;
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
  chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
  return views.length - 1;
};
const b = (s) => Buffer.from(s, 'base64');
const images = res.images.map((im) => ({ bufferView: view(b(im.data.split(',')[1])), mimeType: im.mime }));
const WRAP = { repeat: 10497, clamp: 33071 };
const samplers = res.images.map((im) => ({ magFilter: 9729, minFilter: 9987, wrapS: WRAP[im.wrap[0]], wrapT: WRAP[im.wrap[1]] }));
const textures = res.images.map((_, i) => ({ sampler: i, source: i }));
const texIndex = Object.fromEntries(res.images.map((im, i) => [im.name, i]));
const materials = [], meshes = [], nodes = [];
for (const n of res.nodes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const P = new Float32Array(b(n.position).buffer, 0, n.count * 3).slice();
  for (let i = 0; i < n.count; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i * 3 + k]); max[k] = Math.max(max[k], P[i * 3 + k]); }
  const acc = (buf, type, componentType, count, extra = {}, target = 34962) => { accessors.push({ bufferView: view(buf, target), componentType, count, type, ...extra }); return accessors.length - 1; };
  const attributes = {
    POSITION: acc(b(n.position), 'VEC3', 5126, n.count, { min, max }),
    NORMAL: acc(b(n.normal), 'VEC3', 5126, n.count),
    TEXCOORD_0: acc(b(n.uv), 'VEC2', 5126, n.count),
  };
  if (n.color) attributes.COLOR_0 = acc(b(n.color), 'VEC4', 5121, n.count, { normalized: true });
  const indices = acc(b(n.index), 'SCALAR', n.index32 ? 5125 : 5123, n.tris * 3, {}, 34963);
  materials.push({ name: n.name, pbrMetallicRoughness: { ...(n.map ? { baseColorTexture: { index: texIndex[n.map] } } : {}), metallicFactor: 0, roughnessFactor: 1 } });
  meshes.push({ name: n.name, primitives: [{ attributes, indices, material: materials.length - 1 }] });
  nodes.push({ name: n.name, mesh: meshes.length - 1 });
}
const bin = Buffer.concat(chunks);
const json = { asset: { version: '2.0', generator: 'o-dia-que-sobra tools/sol/fantasia.mjs' }, scene: 0, scenes: [{ name: 'fantasia', nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, textures, samplers, images, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const ch = (len, type) => { const x = Buffer.alloc(8); x.writeUInt32LE(len, 0); x.writeUInt32LE(type, 4); return x; };
fs.writeFileSync(OUT, Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
console.log(JSON.stringify({ out: path.relative(process.cwd(), OUT), bytes: fs.statSync(OUT).size, tris: res.tris, nodes: res.nodes.map((n) => `${n.name} ${n.tris}`), info: res.info }));

if (PREVIEW) {
  const V = { frente: { yaw: 0 }, tres: { yaw: 0.7 }, lado: { yaw: 1.5708 }, costas: { yaw: Math.PI }, alto: { yaw: 0.6, pitch: 0.5, dist: 3 },
    perto: { yaw: 0.25, pitch: 0.05, dist: 1.1, at: [0.02, 1.62, 0], fov: 40 }, costasPerto: { yaw: Math.PI, pitch: 0.1, dist: 1.3, at: [0, 1.25, 0], fov: 45 }, pes: { yaw: 0.4, pitch: 0.35, dist: 1.3, at: [0, 0.3, 0.05], fov: 45 } };
  for (const [k, v] of Object.entries(V)) {
    const url = await page.evaluate((v) => window.__fant.preview(v), v);
    fs.writeFileSync(`${PREVIEW}-${k}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
}
if (errs.length) console.error(errs.slice(0, 5).join('\n'));
await browser.close(); close();
