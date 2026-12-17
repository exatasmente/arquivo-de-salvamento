// Check of the models of the new picture (stage 4: the store, part 1; the apron and the pumps, part 2; src/models/swap.js):
//  1. the round trip 1998 -> new -> 1998 gives the very same picture, pixel for pixel (the 1998 mode keeps its procedural props),
//     in the store and on the apron;
//  2. with the models in, every replaced entity has its model and nothing of the old props it replaced is still drawn (the merged
//     buckets, the parts under a rider, the nozzles' own shape), and the 1998 mode gives all of it back;
//  3. the clipping of the new picture: surfaces of the models that share a plane with another surface (z-fighting), as
//     tools/clipping-check.mjs measures the legacy scene (that one builds the editor mode, where the models never come in);
//  5. the customers (tools/clientes/check.mjs): they load, wear the model in the new picture, give 1998 back pixel for pixel, stay
//     procedural with a file blocked, and keep the contract (poses, walk, head, mouth, shadow, seed, memory);
//  4. when a model file does not come (one of the store's, one of the apron's), the posto stays whole with its procedural props,
//     and nothing breaks;
//  6. the house (tools/casa/check.mjs): the round trip, what the new picture draws and what the game moves on it, the clipping,
//     a file that does not come.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/models/check.mjs [--tol 0.0005]      (exit code 1 when something fails)
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const TOL = Number(arg('tol', 0.0005));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
const srv = await new Promise((res) => { const s = http.createServer((req, rs) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rs.writeHead(404); rs.end(); return; } rs.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rs); }); s.listen(0, '127.0.0.1', () => res(s)); });
const base = `http://127.0.0.1:${srv.address().port}/o-dia-que-sobra/index.html`;
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--no-sandbox'] });
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); };
const open = async (q, { block = false } = {}) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.setDefaultTimeout(240000);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  if (block) await page.route(`**/assets/${block}.glb`, (r) => r.abort());
  await page.goto(`${base}?${q}`); await page.waitForFunction(() => window.__odq?.game);
  await page.evaluate(() => { document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove(); });
  return { page, errs };
};
const waitModels = (page) => page.evaluate(async () => { const { loadModels } = await import('./src/models/swap.js'); return Boolean(await loadModels()); });
const place = (page, [x, z, yaw, pitch]) => page.evaluate(([x, z, yaw, pitch]) => { const G = window.__odq.game; G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180; window.__odq.advance(2); }, [x, z, yaw, pitch]);
const shot = async (page) => (await page.$('#c')).screenshot();
const VIEWS = [[10.0, 4.2, 144, -8], [12.6, 9.7, 200, -12], [3.6, 10.4, 33, -10],                 // the store
  [6.0, -4.0, 0, -9], [19.0, -6.2, 8, -13], [12.0, -1.5, 0, 26], [9.0, -6.8, 180, 3], [-21.5, -15.5, 57, 24], [19.0, 13.35, 0, -6],   // the apron, the sign, the board
  [21.45, 17.5, 28, -8], [22.95, 14.3, -157, -14]];   // the old storeroom: the standee (1998) or the costume, from the door and from the front
const Q = 'debug=day:2&manual&skiptutorial&wx=limpo&silent';

// 1 and 2: the round trip, and what the new picture draws. Two pages play the very same steps (the game is a function of its
// steps): one stays in 1998, the other goes to the new picture with the models in, walks the views, and comes back.
// what the riders hide, the nozzles' shape and the hoses' tube (models/swap.js), read the same way in both modes
const PROBE = `(P) => {
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  let oldValve = 0, nozzles = 0, dressed = 0, door = 0, fineHoses = 0, hoses = 0;
  for (const n of Object.keys(P.pumps)) {
    const pm = P.pumps[n];
    for (const m of pm.valve.root.children) if (!m.userData.storeModel && shown(m)) oldValve++;
    for (const nz of Object.values(pm.nozzles)) { nozzles++; if (nz.geometry.attributes.position.count > 250) dressed++; }   /* (the game's nozzle has under a hundred vertices, the model's several hundred) */
    for (const h of Object.values(pm.hoses)) { hoses++; if (h.hose.mesh.geometry.attributes.color) fineHoses++; }
  }
  for (const m of P.breakers.door.children) if (!m.userData.storeModel && shown(m)) door++;
  return { oldValve, nozzles, dressed, oldDoor: door, hoses, fineHoses };
}`;
const views = async (page, keep) => { const out = []; for (const v of VIEWS) { await place(page, v); if (keep) out.push(await shot(page)); } return out; };
const trip = async (go) => {
  const { page, errs } = await open(Q + '&look=1998');
  const loaded = await waitModels(page);
  const st0 = await page.evaluate(() => { const s = window.__odq.game.world.posto.store; return { active: s.active, mode: s.mode }; });
  let on = null;
  if (go) {
    await page.evaluate(() => window.__odq.game.setLookMode('novo', false));
    on = await page.evaluate(`(() => { const probe = ${PROBE}; return (${(() => {
      const P = window.__odq.game.world.posto, s = P.store, out = { active: s.active, full: 0, fullShown: 0, rest: 0, restShown: 0, models: 0, modelsShown: 0, ...probe(P) };
      P.group.traverse((o) => {
        if (o.userData.swap === 'full') { out.full++; if (o.visible) out.fullShown++; }
        if (o.userData.swap === 'rest') { out.rest++; if (o.visible) out.restShown++; }
        if (o.userData.storeModel) { out.models++; let p = o, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (vis) out.modelsShown++; }
      });
      return out;
    }).toString()})(); })()`);
  }
  await views(page, false);
  if (go) await page.evaluate(() => window.__odq.game.setLookMode('1998', false));
  const back = await page.evaluate(`(${PROBE})(window.__odq.game.world.posto)`);
  const shots = await views(page, true);
  await page.close();
  return { loaded, st0, on, back, shots, errs };
};
{
  const a = await trip(false), b = await trip(true);
  ok(a.loaded && b.loaded, 'the models load (all of them)');
  ok(!b.st0.active && b.st0.mode === '1998', `in the 1998 mode the models stay off (${JSON.stringify(b.st0)})`);
  const on = b.on;
  ok(on.active && on.fullShown === 0 && on.restShown === on.rest && on.models > 40 && on.modelsShown === on.models, `in the new picture the models draw the store and the apron (${JSON.stringify(on)})`);
  ok(on.oldValve === 0 && on.oldDoor === 0 && on.nozzles === 32 && on.dressed === on.nozzles && on.fineHoses === on.hoses, 'the riders hide the old parts, the 32 nozzles wear the model, the hoses are the fine tube');
  ok(b.back.oldValve > 0 && b.back.oldDoor > 0 && b.back.dressed === 0 && b.back.fineHoses === 0, `back in 1998 the old valves, the old door, the nozzles and the hoses are the game's own (${JSON.stringify(b.back)})`);
  let same = 0; for (let i = 0; i < VIEWS.length; i++) if (Buffer.compare(a.shots[i], b.shots[i]) === 0) same++;
  ok(same === VIEWS.length, `1998 -> new -> 1998 gives the picture of 1998 all along, pixel for pixel (${same}/${VIEWS.length} views: store, apron, sign, board, storeroom)`);
  ok(!a.errs.length && !b.errs.length, `no error on the console (${[...a.errs, ...b.errs].slice(0, 3).join(' | ')})`);
}

// 3: the clipping of the new picture (only pairs that have a model on one side)
{
  const { page, errs } = await open(Q + '&look=novo&tier=leve');
  await waitModels(page);
  await page.waitForFunction(() => window.__odq.game.world.posto.store.active, null, { timeout: 60000 });
  const res = await page.evaluate((TOL) => {
    const P = window.__odq.game.world.posto, T = window.__odq.render.THREE; P.group.updateMatrixWorld(true);
    const tris = [];
    const v = [new T.Vector3(), new T.Vector3(), new T.Vector3()], e1 = new T.Vector3(), e2 = new T.Vector3(), n = new T.Vector3();
    const modern = new Set(); P.group.traverse((o) => { if (o.isMesh && o.userData.storeModel) modern.add(o); });
    // only what lies near a model (the boxes of the models, 5 cm larger): the store, the apron, the sign, the board
    const boxes = [...modern].map((o) => new T.Box3().setFromObject(o).expandByScalar(0.05));
    const tb = new T.Box3();
    const near = (vv) => { tb.setFromPoints(vv); return boxes.some((b) => b.intersectsBox(tb)); };
    const idOf = (o) => { let p = o; while (p) { if (p.userData?.entityId) return p.userData.entityId; p = p.parent; } return '?'; };
    P.group.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      let p = o; while (p) { if (p.visible === false) return; p = p.parent; }
      if (o.material?.visible === false) return;
      const g = o.geometry, pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count;
      const isM = modern.has(o), id = isM ? 'M:' + idOf(o) : idOf(o) + '/' + (o.name || '');
      const decal = !isM && o.material?.polygonOffset === true;     // (a label or a decal: lifted by polygon offset, as in the legacy scene)
      for (let i = 0; i < cnt; i += 3) {
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld);
        if (!near(v)) continue;
        e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); n.crossVectors(e1, e2); if (n.length() / 2 < 1e-6) continue; n.normalize();
        let ax = -1; for (let a = 0; a < 3; a++) if (Math.abs(n.getComponent(a)) > 0.999) ax = a; if (ax < 0) continue;
        const u = (ax + 1) % 3, w = (ax + 2) % 3;
        const P2 = v.map((q) => [q.getComponent(u), q.getComponent(w)]);
        if (ax === 1 && n.y < 0 && v[0].y < 0.02) continue;          // (the undersides on the ground: nobody sees them)
        tris.push({ decal, ax, sg: n.getComponent(ax) > 0 ? 1 : -1, c: v[0].getComponent(ax), lo: [Math.min(...P2.map((q) => q[0])), Math.min(...P2.map((q) => q[1]))], hi: [Math.max(...P2.map((q) => q[0])), Math.max(...P2.map((q) => q[1]))], P: P2, id, isM });
      }
    });
    const sat = (A, B) => { for (const S of [A, B]) for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i + 1) % 3]; const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const x of A) { const d = (x[0] * nx + x[1] * ny) / l; p0 = Math.min(p0, d); p1 = Math.max(p1, d); } for (const x of B) { const d = (x[0] * nx + x[1] * ny) / l; q0 = Math.min(q0, d); q1 = Math.max(q1, d); } if (Math.min(p1, q1) - Math.max(p0, q0) < 0.002) return false; } return true; };
    const Bk = new Map(); tris.forEach((t, i) => { const k = t.ax * 2 + (t.sg > 0 ? 1 : 0) + ':' + Math.round(t.c / 0.002); (Bk.get(k) || Bk.set(k, []).get(k)).push(i); });
    const out = new Map();
    for (const [k, list] of Bk) {
      const [h, b] = k.split(':'); const near = [list, Bk.get(h + ':' + (+b + 1)) || []];
      for (let a = 0; a < list.length; a++) { const A = tris[list[a]];
        for (let li = 0; li < 2; li++) for (let bi = li === 0 ? a + 1 : 0; bi < near[li].length; bi++) { const B = tris[near[li][bi]];
          if (!A.isM && !B.isM) continue; if (A.id === B.id && A.isM) continue; if (A.decal || B.decal) continue;   // (inside one model: the bake's own review)
          const d = Math.abs(A.c - B.c); if (d > TOL) continue;
          const ow = Math.min(A.hi[0], B.hi[0]) - Math.max(A.lo[0], B.lo[0]), oh = Math.min(A.hi[1], B.hi[1]) - Math.max(A.lo[1], B.lo[1]);
          if (ow <= 0.003 || oh <= 0.003 || !sat(A.P, B.P)) continue;
          const key = [A.id, B.id].sort().join(' <> ') + ' ax' + A.ax + (A.sg > 0 ? '+' : '-'); const e = out.get(key) || { n: 0, area: 0, at: [A.lo[0].toFixed(2), A.lo[1].toFixed(2), A.c.toFixed(3)] }; e.n++; e.area += ow * oh; out.set(key, e);
        } }
    }
    return { n: tris.length, list: [...out.entries()] };
  }, TOL);
  for (const [k, e] of res.list) console.log(`  CLIP n=${e.n} area=${e.area.toFixed(4)} m2  ${k}  at ${e.at.join(',')}`);
  ok(res.list.length === 0, `the new picture: no surface of a model shares a plane with another (${res.n} triangles near the models, ${res.list.length} findings)`);
  ok(!errs.length, `no error on the console (${errs.slice(0, 3).join(' | ')})`);
  await page.close();
}

// 4: one file does not come (one of the store's, one of the apron's): the posto keeps its procedural props, whole
for (const file of ['loja/caixa-registradora', 'patio/bomba', 'veiculos/sedan']) {
  const { page, errs } = await open(Q + '&look=novo&tier=leve', { block: file });
  const got = await waitModels(page);
  const st = await page.evaluate(`(() => { const P = window.__odq.game.world.posto; let full = 0, shown = 0; P.group.traverse((o) => { if (o.userData.swap === 'full') { full++; if (o.visible) shown++; } }); return { active: P.store.active, full, shown, ...(${PROBE})(P) }; })()`);
  ok(!got && !st.active && st.full > 0 && st.shown === st.full && st.dressed === 0 && st.fineHoses === 0 && st.oldValve > 0, `${file} does not load: the procedural posto stays whole (${JSON.stringify(st)})`);
  await page.evaluate(() => window.__odq.advance(2));
  ok(!errs.filter((e) => !/\.glb|Failed to load resource|ERR_FAILED/.test(e)).length, `and nothing breaks (${errs.slice(0, 3).join(' | ')})`);
  await page.close();
}
// 5: the customers (stage 4, part 4: src/models/clientes): tools/clientes/check.mjs
await (await import('../clientes/check.mjs')).checkClientes({ open, ok });
// 6: the house, the pharmacy and the street (stage 4, part 5: src/models/casa): tools/casa/check.mjs
await (await import('../casa/check.mjs')).checkCasa({ browser, preview: base.replace(/index\.html$/, 'tools/casa-preview.html'), ok, tol: TOL });
await browser.close(); srv.close();
console.log(fails.length ? `${fails.length} FAILED` : 'all ok');
process.exit(fails.length ? 1 : 0);
