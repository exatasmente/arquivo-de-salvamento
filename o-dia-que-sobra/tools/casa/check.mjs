// Check of the house's models (stage 4, part 5: src/models/casa, scenes/casa.js), in the casa preview (tools/casa-preview.html, the
// scene the day off and the opening build):
//  1. the round trip 1998 -> new -> 1998 gives the very same picture, pixel for pixel, at every view of tools/casa/shots.mjs;
//  2. with the models in, every part they replace is hidden (the merged buckets of the layer `casa`, the doors' leaves, the
//     handset) and the models are drawn; what stays the game's still works on top of them: the Sun sticker, the answering machine's
//     light, the handset trembling (on its model), the doors opening (their model's leaf on the pivot), the clock's hands (on the
//     model's face), the bottle on the counter; the parked car wears its own model; and 1998 gives all of it back;
//  3. the clipping of the new picture: surfaces of the models that share a plane with another surface (z-fighting), between two
//     models, a model and the game's parts, or two nodes of one file (the large surfaces and the furniture are baked apart);
//  4. a file of the house does not come: the procedural house stays whole, and nothing breaks.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/casa/check.mjs [--tol 0.0005]      (exit code 1 when something fails)
// tools/models/check.mjs runs it too (checkCasa), after the posto's and the customers'.
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { VIEWS } from './views.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };

/** browser: a Playwright browser; preview: the URL of tools/casa-preview.html; ok(cond, message). */
export async function checkCasa({ browser, preview, ok, tol = 0.0005 }) {
  const open = async (q, { block = null } = {}) => {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.setDefaultTimeout(240000);
    const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    if (block) await page.route(`**/assets/${block}.glb`, (r) => r.abort());
    await page.goto(`${preview}?manual&${q}`); await page.waitForFunction(() => window.__c);
    await page.evaluate(() => document.getElementById('hud')?.remove());
    return { page, errs };
  };
  const load = (page) => page.evaluate(async () => { const { loadModels } = await import('../src/models/swap.js'); return Boolean(await loadModels()); });
  const shoot = async (page, keep) => {
    const out = [];
    for (const name of Object.keys(VIEWS)) {
      const q = new URLSearchParams(VIEWS[name]);
      await page.evaluate(([v, st]) => {
        const c = window.__c; c.setView(v);
        Object.assign(c.state, { recados: 0, adesivoGeladeira: 0, telefoneToca: false, doors: {} }, st);
        c.render(st.t ?? 1.3);
      }, [q.get('v'), { recados: Number(q.get('recados') ?? 0), adesivoGeladeira: Number(q.get('adesivo') ?? 0), telefoneToca: q.has('toca'), doors: q.get('open') ? { portaRua: 1, portaFarmacia: 1 } : {}, t: q.get('t') ? Number(q.get('t')) : undefined }]);
      if (keep) out.push(await (await page.$('#c')).screenshot());
    }
    return out;
  };
  // what is drawn: the parts in the layer (full / rest), the models, the riders and what they hide, and the game's own parts
  const PROBE = () => {
    const c = window.__c, k = c.casa, T = c.T, shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const out = { active: Boolean(k.models?.active), full: 0, fullShown: 0, rest: 0, restShown: 0, models: 0, modelsShown: 0 };
    k.group.traverse((o) => {
      if (o.userData.swap === 'full') { out.full++; if (shown(o)) out.fullShown++; }
      if (o.userData.swap === 'rest') { out.rest++; if (shown(o)) out.restShown++; }
      if (o.isMesh && o.userData.storeModel) { out.models++; if (shown(o)) out.modelsShown++; }
    });
    const dr = k.doors.portaRua.extras, df = k.doors.portaFarmacia.extras;
    const riderOn = (g) => g.children.filter((m) => m.userData.storeModel && shown(m)).length;
    const fone = k.models && [...(function* f(o) { yield o; for (const ch of o.children) yield* f(ch); })(k.group)].find((o) => o.isGroup && o.children.some((m) => m.userData.storeModel && /\/fone$/.test(m.name)));
    out.leafRua = shown(dr.leaf); out.leafFarm = shown(df.leaf); out.riderRua = riderOn(dr.pivot); out.riderFarm = riderOn(df.pivot);
    out.foneRider = fone ? riderOn(fone) : 0;
    // the hands of the clock: where they are, on the face of whichever clock is drawn
    const w = new T.Vector3(); k.props.relogio.dyn.children[0].getWorldPosition(w); out.handsZ = +w.z.toFixed(3);
    // the bottle (a clue) writes its depth in both pictures (the look's occlusion once darkened it, and the bottle was drawn without depth to dodge it)
    const fm = []; k.props.frasco.dyn.traverse((m) => { if (m.isMesh && !m.userData.interactId) fm.push(m); });
    out.frascoDepth = fm.length && fm.every((m) => m.material.depthWrite) ? 'on' : fm.every((m) => !m.material.depthWrite && m.renderOrder > 0) ? 'lifted' : 'mixed';
    return out;
  };
  const probe = (page) => page.evaluate(`(${PROBE.toString()})()`);

  // 1 and 2: two pages play the same steps; one stays in 1998, the other goes to the new picture and comes back
  {
    const a = await open('look=1998'), b = await open('look=1998');
    const la = await load(a.page), lb = await load(b.page);
    ok(la && lb, 'casa: the models load (all of them)');
    const s0 = await probe(b.page);
    ok(!s0.active && s0.fullShown === s0.full && s0.restShown === 0 && s0.modelsShown === 0, `casa: in the 1998 mode the models stay off (${JSON.stringify(s0)})`);
    const shotsA = await shoot(a.page, true);
    await b.page.evaluate(() => { window.__c.r.setMode('novo'); window.__c.render(1.3); });
    const on = await probe(b.page);
    ok(on.active && on.full > 20 && on.fullShown === 0 && on.restShown === on.rest && on.models > 20 && on.modelsShown === on.models,
      `casa: in the new picture the models draw the house, the pharmacy and the street, and nothing they replace is drawn (${JSON.stringify(on)})`);
    ok(!on.leafRua && !on.leafFarm && on.riderRua > 0 && on.riderFarm > 0 && on.foneRider === 1 && Math.abs(on.handsZ - 0.14) < 0.002 && on.frascoDepth === 'on',
      `casa: the doors' leaves and the handset are the model's, on the game's groups; the clock's hands sit on the model's face (z ${on.handsZ})`);
    // what the game moves, on top of the models
    const live = await b.page.evaluate(() => {
      const c = window.__c, k = c.casa, T = c.T, wp = (o) => { o.updateWorldMatrix(true, false); return new T.Vector3().setFromMatrixPosition(o.matrixWorld); };
      const st = c.state; Object.assign(st, { recados: 2, adesivoGeladeira: 1, telefoneToca: true, doors: { portaRua: 1, portaFarmacia: 1 } });
      let ledOn = 0, moved = 0; const g = k.group;
      const led = (() => { let f = null; g.traverse((o) => { if (o.isMesh && o.geometry?.parameters?.width === 0.018) f = o; }); return f; })();
      const fone = (() => { let f = null; g.traverse((o) => { if (o.isGroup && o.children.some((m) => m.userData.storeModel && /\/fone$/.test(m.name))) f = o; }); return f; })();
      const y0 = wp(fone).y;
      for (let i = 0; i < 40; i++) { const t = 0.05 + i * 0.1; c.render(t); if (led?.visible) ledOn++; if (Math.abs(wp(fone).y - y0) > 1e-4 || Math.abs(fone.rotation.z) > 1e-4) moved++; }
      const piv = k.doors.portaRua.extras.pivot, rider = piv.children.find((m) => m.userData.storeModel);
      const open = Math.abs(piv.rotation.y) > 1;
      const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
      let sticker = false; g.traverse((o) => { if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters.width === 0.2 && o.geometry.parameters.height === 0.2 && shown(o)) sticker = true; });
      const frasco = k.props.frasco.dyn; st.frascoVisivel = false; c.render(1); const hid = !frasco.visible; st.frascoVisivel = true; c.render(1);
      const hands = k.props.relogio.dyn.children.filter((m) => m.isMesh && !m.userData.interactId); st.hora = 3.5; c.render(1); const rot = hands.map((m) => m.rotation.z.toFixed(2));
      return { ledOn, moved, open, riderOnPivot: Boolean(rider), sticker, frasco: hid && frasco.visible, hands: rot };
    });
    ok(live.ledOn > 0 && live.ledOn < 40 && live.moved > 20 && live.open && live.riderOnPivot && live.sticker && live.frasco && live.hands.some((h) => h !== '0.00'),
      `casa: on the models the light of the answering machine blinks, the handset trembles, the doors open, the sticker shows, the bottle comes and goes, the hands turn (${JSON.stringify(live)})`);
    const car = await b.page.evaluate(async () => { const { vehiclesOn } = await import('../src/models/veiculos/wear.js'); return vehiclesOn(); });
    ok(car >= 1, `casa: the parked car wears its model in the new picture (${car} vehicle(s) dressed)`);
    await b.page.evaluate(() => { const st = window.__c.state; Object.assign(st, { recados: 0, adesivoGeladeira: 0, telefoneToca: false, doors: {}, hora: 20.4 }); window.__c.r.setMode('1998'); window.__c.render(1.3); });
    const back = await probe(b.page);
    ok(!back.active && back.fullShown === back.full && back.restShown === 0 && back.modelsShown === 0 && back.leafRua && back.leafFarm && Math.abs(back.handsZ - 0.09) < 0.002 && back.frascoDepth === 'on',
      `casa: back in 1998 the procedural house is whole again (${JSON.stringify(back)})`);
    const shotsB = await shoot(b.page, true);
    let same = 0; for (let i = 0; i < shotsA.length; i++) if (Buffer.compare(shotsA[i], shotsB[i]) === 0) same++;
    ok(same === shotsA.length, `casa: 1998 -> new -> 1998 gives the picture of 1998, pixel for pixel (${same}/${shotsA.length} views)`);
    ok(!a.errs.length && !b.errs.length, `casa: no error on the console (${[...a.errs, ...b.errs].slice(0, 3).join(' | ')})`);
    await a.page.close(); await b.page.close();
  }

  // 3: the clipping of the new picture (pairs with a model on one side; two nodes of one model count as two)
  {
    const { page, errs } = await open('look=novo&tier=leve');
    await load(page); await page.evaluate(() => window.__c.render(1.3));
    const res = await page.evaluate((TOL) => {
      const k = window.__c.casa, T = window.__c.T; k.group.updateMatrixWorld(true);
      const tris = [], v = [new T.Vector3(), new T.Vector3(), new T.Vector3()], e1 = new T.Vector3(), e2 = new T.Vector3(), n = new T.Vector3();
      const modern = new Set(); k.group.traverse((o) => { if (o.isMesh && o.userData.storeModel) modern.add(o); });
      const nodeOf = new Map(); for (const o of modern) nodeOf.set(o, `M:${o.userData.entityId}#${o.geometry.name || o.geometry.uuid.slice(0, 6)}`);
      k.group.traverse((o) => {
        if (!o.isMesh || !o.geometry?.attributes?.position) return;
        let p = o; while (p) { if (p.visible === false) return; p = p.parent; }
        if (o.material?.visible === false || o.material?.transparent) return;
        const g = o.geometry, pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count;
        const isM = modern.has(o), id = isM ? nodeOf.get(o) : (o.name || o.uuid.slice(0, 6));
        const decal = !isM && o.material?.polygonOffset === true;
        for (let i = 0; i < cnt; i += 3) {
          for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(pos, idx ? idx.getX(i + q) : i + q).applyMatrix4(o.matrixWorld);
          e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); n.crossVectors(e1, e2); if (n.length() / 2 < 1e-6) continue; n.normalize();
          let ax = -1; for (let a = 0; a < 3; a++) if (Math.abs(n.getComponent(a)) > 0.999) ax = a; if (ax < 0) continue;
          const u = (ax + 1) % 3, w = (ax + 2) % 3, P2 = v.map((q) => [q.getComponent(u), q.getComponent(w)]);
          if (ax === 1 && n.y < 0 && v[0].y < 0.02) continue;
          tris.push({ decal, ax, sg: n.getComponent(ax) > 0 ? 1 : -1, c: v[0].getComponent(ax), lo: [Math.min(...P2.map((q) => q[0])), Math.min(...P2.map((q) => q[1]))], hi: [Math.max(...P2.map((q) => q[0])), Math.max(...P2.map((q) => q[1]))], P: P2, id, isM });
        }
      });
      const sat = (A, B) => { for (const S of [A, B]) for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i + 1) % 3]; const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const x of A) { const d = (x[0] * nx + x[1] * ny) / l; p0 = Math.min(p0, d); p1 = Math.max(p1, d); } for (const x of B) { const d = (x[0] * nx + x[1] * ny) / l; q0 = Math.min(q0, d); q1 = Math.max(q1, d); } if (Math.min(p1, q1) - Math.max(p0, q0) < 0.002) return false; } return true; };
      const Bk = new Map(); tris.forEach((t, i) => { const key = t.ax * 2 + (t.sg > 0 ? 1 : 0) + ':' + Math.round(t.c / 0.002); (Bk.get(key) || Bk.set(key, []).get(key)).push(i); });
      const out = new Map();
      for (const [key, list] of Bk) {
        const [h, b] = key.split(':'); const near = [list, Bk.get(h + ':' + (+b + 1)) || []];
        for (let a = 0; a < list.length; a++) { const A = tris[list[a]];
          for (let li = 0; li < 2; li++) for (let bi = li === 0 ? a + 1 : 0; bi < near[li].length; bi++) { const B = tris[near[li][bi]];
            if (!A.isM && !B.isM) continue; if (A.id === B.id) continue; if (A.decal || B.decal) continue;
            if (Math.abs(A.c - B.c) > TOL) continue;
            const ow = Math.min(A.hi[0], B.hi[0]) - Math.max(A.lo[0], B.lo[0]), oh = Math.min(A.hi[1], B.hi[1]) - Math.max(A.lo[1], B.lo[1]);
            if (ow <= 0.003 || oh <= 0.003 || !sat(A.P, B.P)) continue;
            const kk = [A.id, B.id].sort().join(' <> ') + ' ax' + A.ax + (A.sg > 0 ? '+' : '-'); const e = out.get(kk) || { n: 0, area: 0, at: [A.lo[0].toFixed(2), A.lo[1].toFixed(2), A.c.toFixed(3)] }; e.n++; e.area += ow * oh; out.set(kk, e);
          } }
      }
      return { n: tris.length, list: [...out.entries()] };
    }, tol);
    for (const [key, e] of res.list) console.log(`  CLIP n=${e.n} area=${e.area.toFixed(4)} m2  ${key}  at ${e.at.join(',')}`);
    ok(res.list.length === 0, `casa: the new picture, no surface of a model shares a plane with another (${res.n} axis-aligned triangles, ${res.list.length} findings)`);
    ok(!errs.length, `casa: no error on the console (${errs.slice(0, 3).join(' | ')})`);
    await page.close();
  }

  // 4: one of the house's files does not come: the procedural house stays whole
  for (const file of ['casa/interior', 'casa/porta-madeira']) {
    const { page, errs } = await open('look=novo&tier=leve', { block: file });
    const got = await load(page); await page.evaluate(() => window.__c.render(1.3));
    const st = await probe(page);
    ok(!got && !st.active && st.full > 0 && st.fullShown === st.full && st.modelsShown === 0 && st.leafRua, `casa: ${file} does not load, the procedural house stays whole (${JSON.stringify(st)})`);
    ok(!errs.filter((e) => !/\.glb|Failed to load resource|ERR_FAILED/.test(e)).length, `casa: and nothing breaks (${errs.slice(0, 3).join(' | ')})`);
    await page.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
  const srv = await new Promise((res) => { const s = http.createServer((req, rs) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rs.writeHead(404); rs.end(); return; } rs.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rs); }); s.listen(0, '127.0.0.1', () => res(s)); });
  const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--no-sandbox'] });
  const fails = [];
  const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); };
  await checkCasa({ browser, preview: `http://127.0.0.1:${srv.address().port}/o-dia-que-sobra/tools/casa-preview.html`, ok, tol: Number(arg('tol', 0.0005)) });
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} FAILED` : 'all ok');
  process.exit(fails.length ? 1 : 0);
}
