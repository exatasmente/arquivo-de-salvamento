// Check of the customers of the new picture (stage 4, part 4; src/models/clientes). Run by tools/models/check.mjs (its part 5), or alone:
//   PLAYWRIGHT_CORE=<playwright-core> node tools/clientes/check.mjs            (exit code 1 when something fails)
//  1. they load (all the files), and in the new picture every customer made after that wears the model and nothing of the
//     procedural figure is drawn (the shadow patch aside);
//  2. 1998 -> new -> 1998 gives the picture of today's procedural customers, pixel for pixel (one page never loads the models);
//  3. with a file blocked, every customer stays procedural, and nothing breaks;
//  4. the contract: every pose; the walk without sliding (the planted foot stays put); `olhar` turns the head; `falando` moves the
//     mouth; the hand that pays where the procedural one is; the ones who do not exist cast no shadow; the same seed gives the same
//     face and clothes; thirty made and let go leave nothing behind (renderer.info.memory);
//  5. the arms clear of the hem flaps and the trunk, in every pose and in the walk, for every type of the cast (clearance.js).
import { launch } from '../../../tools/browser.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const Q = 'debug=day:2&manual&skiptutorial&wx=limpo&silent';
// where the customers stand and walk: the counter from the attendant's side, the shop floor, the door
const VIEWS = [[14.2, 9.7, 0, -12], [12.6, 9.7, 200, -12], [10.0, 4.2, 144, -8]];
const SEEDS = [23, 31337, 2025];

export async function checkClientes({ open, ok }) {
  const place = (page, [x, z, yaw, pitch]) => page.evaluate(([x, z, yaw, pitch]) => { const G = window.__odq.game; G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180; window.__odq.advance(2); }, [x, z, yaw, pitch]);
  const shot = async (page) => (await page.$('#c')).screenshot();
  const spawn = (page, seeds) => page.evaluate((seeds) => { const G = window.__odq.game; G.customers.enable(false); for (const s of seeds) G.customers.spawnWalker({ seed: s }); window.__odq.advance(900); return G.customers.list.length; }, seeds);
  const loadC = (page) => page.evaluate(async () => { const m = await import('./src/models/clientes/index.js'); return Boolean(await m.loadClientes()); });
  const loadP = (page) => page.evaluate(async () => { const m = await import('./src/models/swap.js'); return Boolean(await m.loadModels()); });
  const PROBE = () => {
    const G = window.__odq.game, out = { n: 0, dressed: 0, on: 0, leftover: 0, modelShown: 0 };
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const under = (o, k) => { for (let p = o; p; p = p.parent) if (p === k) return true; return false; };
    for (const c of G.customers.list) {
      const h = c.human; if (!h?.root) continue; out.n++;
      h.root.updateMatrixWorld(true);
      const m = h.modelo; if (m) out.dressed++; if (m?.on) out.on++;
      h.root.traverse((o) => { if (!o.isMesh || !shown(o) || o.name === 'shadow') return; if (m && under(o, m.model)) out.modelShown++; else out.leftover++; });
    }
    return out;
  };

  // 1 and 2: page A never gets the models (a file blocked: today's procedural customers); page B gets them, goes to the new picture and back
  const A = await open(Q + '&look=1998', { block: 'clientes/corpo-m' });
  const B = await open(Q + '&look=1998');
  const gb = await loadC(B.page), ga = await A.page.evaluate(async () => Boolean((await import('./src/models/clientes/index.js')).clientesReady()));   // (A plays in 1998 and never asks for them)
  await Promise.all([loadP(A.page), loadP(B.page)]);
  ok(!ga && gb, `the customers' models load (all of them); a page that stays in 1998 never fetches them (${ga}/${gb})`);
  const [na, nb] = await Promise.all([spawn(A.page, SEEDS), spawn(B.page, SEEDS)]);
  const offB = await B.page.evaluate(PROBE);
  ok(na === nb && nb >= SEEDS.length && offB.dressed === offB.n && offB.on === 0 && offB.modelShown === 0, `in the 1998 mode the customers are procedural (the model made, not drawn) (${JSON.stringify(offB)})`);
  await B.page.evaluate(() => { window.__odq.game.setLookMode('novo', false); window.__odq.advance(30); });
  await A.page.evaluate(() => window.__odq.advance(30));
  const onB = await B.page.evaluate(PROBE);
  ok(onB.on === onB.n && onB.n > 0 && onB.leftover === 0 && onB.modelShown > 0, `in the new picture every customer wears the model and nothing of the procedural figure is drawn (${JSON.stringify(onB)})`);
  await B.page.evaluate(() => window.__odq.game.setLookMode('1998', false));
  const sa = [], sb = [];
  for (const v of VIEWS) { await place(A.page, v); await place(B.page, v); sa.push(await shot(A.page)); sb.push(await shot(B.page)); }
  let same = 0; for (let i = 0; i < VIEWS.length; i++) if (Buffer.compare(sa[i], sb[i]) === 0) same++;
  ok(same === VIEWS.length, `1998 -> new -> 1998 gives the picture of today's procedural customers, pixel for pixel (${same}/${VIEWS.length} views)`);
  const errsOf = (e) => e.filter((x) => !/\.glb|Failed to load resource|ERR_FAILED|clientes: os modelos/.test(x));
  ok(!errsOf(A.errs).length && !B.errs.length, `no error on the console (${[...errsOf(A.errs), ...B.errs].slice(0, 3).join(' | ')})`);
  await A.page.close();

  // 3: a file blocked in the new picture: everyone procedural, the game goes on
  {
    const C = await open(Q + '&look=novo&tier=leve', { block: 'clientes/corpo-f' });
    const got = await loadC(C.page);
    await spawn(C.page, SEEDS);
    const st = await C.page.evaluate(PROBE);
    await C.page.evaluate(() => window.__odq.advance(60));
    ok(!got && st.n > 0 && st.dressed === 0 && st.leftover > 0, `corpo-f.glb does not load: every customer stays procedural (${JSON.stringify(st)})`);
    ok(!errsOf(C.errs).length, `and nothing breaks (${errsOf(C.errs).slice(0, 3).join(' | ')})`);
    await C.page.close();
  }

  // 4: the contract, on page B in the new picture
  await B.page.evaluate(() => window.__odq.game.setLookMode('novo', false));
  const res = await B.page.evaluate(async () => {
    const { buildCustomer, POSES, POSES_EXTRA } = await import('./src/models/customer.js');
    const r = window.__odq.render, T = r.THREE, out = {};
    const v = () => new T.Vector3(), q = () => new T.Quaternion();
    const world = (o) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(v()); };
    const mk = (spec, seed) => { const c = buildCustomer(r, spec, { seed }); c.root.position.set(30, 0, 30); r.scene.add(c.root); return c; };
    const sync = (c) => { r.scene.updateMatrixWorld(); };
    const kill = (c) => { r.scene.remove(c.root); c.dispose(); };
    const bone = (c, n) => c.modelo.model.getObjectByName(n);
    // every pose: it takes, and the model's hand stays with the procedural wrist (the banknote's hand, the reach, the seat)
    const c = mk({ categoria: 'comum', roupa: 'caminhoneiro' }, 61);
    out.dressed = Boolean(c.modelo);
    out.poses = {};
    for (const p of [...POSES, ...POSES_EXTRA]) {
      for (let t = 0; t <= 1.2; t += 0.1) c.update(t + 10, { pose: p, altura: 0.6 });
      sync(c);
      const hr = world(bone(c, 'hand_r')), wr = world(c.joints.wristR), hd = world(bone(c, 'Head')), jh = world(c.joints.head);
      // (a hanging upper arm is held a few degrees off the body by the model, round 2: its hand may stand out from the procedural one)
      const dn = new T.Vector3(0, -1, 0).applyQuaternion(c.joints.shoulderR.quaternion), hang = Math.max(0, Math.min(1, (-dn.y - 0.55) / 0.3));
      out.poses[p] = { pose: c.pose, hand: +hr.distanceTo(wr).toFixed(3), handY: +(hr.y - wr.y).toFixed(3), head: +hd.distanceTo(jh).toFixed(3), hang: +hang.toFixed(2) };
    }
    // the banknote rides the model's hand while paying
    for (let t = 0; t <= 1.5; t += 0.1) c.update(t + 20, { pose: 'pagando' });
    sync(c);
    let note = null; bone(c, 'hand_r').traverse((o) => { if (o.isMesh && o.geometry?.parameters?.width === 0.15) note = o; });
    out.note = { onHand: Boolean(note), visible: Boolean(note?.visible) };
    // the walk: the root moves at 1.3 m/s in small steps; while a foot is on the ground (its lowest), it must not slide
    // (the model's ball of the foot, and for reference the procedural foot's sole under the ankle)
    const foot = bone(c, 'ball_l'), sole = new T.Object3D(); sole.position.set(0, -0.08, 0.1); c.joints.ankleL.add(sole);
    let t = 30; const pm = [], pp = [];
    c.update(t, { pose: 'parado' });
    for (let i = 0; i < 240; i++) { t += 1 / 60; c.root.position.z += 1.3 / 60; c.update(t, { andando: 1 }); sync(c); if (i > 30) { pm.push(world(foot)); pp.push(world(sole)); } }
    // the median speed of the foot over the frames it is at its lowest (the swing passes low once a step; the stance stays there)
    const slipOf = (P) => { const lo = Math.min(...P.map((p) => p.y)); const v = []; for (let i = 1; i < P.length; i++) if (P[i].y < lo + 0.01 && P[i - 1].y < lo + 0.01) v.push(Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z) * 60); v.sort((a, b) => a - b); return [v.length ? v[Math.floor(v.length / 2)] : 9, v.length]; };
    const [slip, contact] = slipOf(pm), [slipP] = slipOf(pp); const moved = 0;
    c.joints.ankleL.remove(sole);
    out.walk = { speed: 1.3, slipMax: +slip.toFixed(3), contactFrames: contact, proceduralSlip: +slipP.toFixed(3) }; void moved;
    // olhar turns the head
    c.root.position.set(30, 0, 30); c.update(50, { pose: 'parado', olhar: 0 }); sync(c);
    const h0 = bone(c, 'Head').getWorldQuaternion(q());
    c.update(50, { pose: 'parado', olhar: 0.7 }); sync(c);
    const h1 = bone(c, 'Head').getWorldQuaternion(q());
    out.olhar = +h0.angleTo(h1).toFixed(3);
    // falando opens the mouth (and quiet closes it)
    const body = c.modelo.model.getObjectByProperty('isSkinnedMesh', true);
    let bm = null; c.modelo.model.traverse((o) => { if (o.morphTargetDictionary?.boca !== undefined) bm = o; });
    let open = 0; for (let k = 0; k < 20; k++) { c.update(60 + k * 0.05, { pose: 'parado', falando: true }); sync(c); open = Math.max(open, bm.morphTargetInfluences[bm.morphTargetDictionary.boca]); }
    c.update(62, { pose: 'parado', falando: false }); sync(c);
    out.falando = { open: +open.toFixed(2), quiet: bm.morphTargetInfluences[bm.morphTargetDictionary.boca] };
    void body;
    // the shadow: the "no shadow" customer, and one whose patch the nonexistent-customer system took away
    const all = (x) => { const o = []; x.modelo.model.traverse((m) => { if (m.isMesh) o.push(m); }); return o; };
    const ns = mk({ categoria: 'sobrenatural', roupa: 'camiseta', sobrenatural: 'sem-sombra' }, 9); sync(ns);
    out.semSombra = { castsShadow: ns.castsShadow, patch: Boolean(ns.shadow), noShadow: all(ns).every((m) => m.userData.noShadow) };
    out.comum = { noShadow: all(c).some((m) => m.userData.noShadow) };
    c.shadow.visible = false; sync(c);
    out.patchTaken = all(c).every((m) => m.userData.noShadow);
    c.shadow.visible = true; sync(c);
    kill(ns);
    // the same seed: the same face and clothes; another seed: another
    const paintOf = (x) => x.modelo?.paint ?? null;
    const sig = (x) => { const cv = paintOf(x); const d = cv ? cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data : []; let h = 2166136261; for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619); return { paint: h >>> 0, w: JSON.stringify(x.modelo.weights), hair: x.modelo.hair, base: x.modelo.base }; };
    const a1 = mk({ categoria: 'comum', roupa: 'civil' }, 4711), a2 = mk({ categoria: 'comum', roupa: 'civil' }, 4711), b1 = mk({ categoria: 'comum', roupa: 'civil' }, 4712);
    const s1 = sig(a1), s2 = sig(a2), s3 = sig(b1);
    out.seed = { same: JSON.stringify(s1) === JSON.stringify(s2), other: JSON.stringify(s1) !== JSON.stringify(s3), found: Boolean(paintOf(a1)) };
    kill(a1); kill(a2); kill(b1); kill(c);
    // thirty made, drawn and let go (after one round of the same: the two bases' shared geometry and textures go to the card once, and stay)
    const OUT = ['civil', 'enfermeira', 'terno-gasto', 'entregador', 'festa-ela', 'jaqueta-escura'];
    const warm = OUT.map((o, i) => mk({ categoria: 'comum', roupa: o }, 900 + i)); r.draw(); warm.forEach(kill);
    r.draw();
    const m0 = { ...r.renderer.info.memory };
    const made = [];
    for (let i = 0; i < 30; i++) made.push(mk({ categoria: 'comum', roupa: OUT[i % 6] }, 900 + i));
    made.forEach((x, i) => x.root.position.set(12 + (i % 6) * 0.8, 0, 6 + Math.floor(i / 6) * 0.8));
    r.draw();
    const m1 = { ...r.renderer.info.memory };
    for (const x of made) kill(x);
    r.draw();
    const m2 = { ...r.renderer.info.memory };
    out.memory = { before: m0, with30: m1, after: m2 };
    return out;
  });
  console.log('  contract', JSON.stringify(res));
  const P = res.poses;
  ok(res.dressed && Object.values(P).every((p) => p.hand < 0.09 + 0.07 * p.hang && p.head < 0.06), `every pose takes, the model's hand and head stay with the procedural joints (worst hand ${Math.max(...Object.values(P).map((p) => p.hand))} m; a hanging arm held off the body may stand 7 cm more out)`);
  ok(Math.abs(P.pagando.handY) < 0.03, `the hand that pays is at the procedural hand's height (${P.pagando.handY} m)`);
  ok(res.note.onHand && res.note.visible, `the banknote rides the model's right hand while paying (${JSON.stringify(res.note)})`);
  ok(res.walk.contactFrames > 20 && res.walk.slipMax < 0.3, `the walk does not slide: the planted foot moves at ${res.walk.slipMax} m/s (median on the ground) while the body walks at 1.3 (the procedural foot: ${res.walk.proceduralSlip}; ${res.walk.contactFrames} frames on the ground)`);
  ok(res.olhar > 0.4, `olhar turns the head (${res.olhar} rad for 0.7)`);
  ok(res.falando.open > 0.3 && res.falando.quiet === 0, `falando opens the mouth, quiet closes it (${JSON.stringify(res.falando)})`);
  ok(!res.semSombra.castsShadow && !res.semSombra.patch && res.semSombra.noShadow && !res.comum.noShadow && res.patchTaken, `the ones who do not exist cast no shadow (the type, and the patch taken away); the others do (${JSON.stringify(res.semSombra)})`);
  ok(res.seed.found && res.seed.same && res.seed.other, `the same seed gives the same face and clothes, another seed another (${JSON.stringify(res.seed)})`);
  const M = res.memory;
  ok(M.after.geometries - M.before.geometries <= 2 && M.after.textures <= M.before.textures && M.with30.textures - M.before.textures >= 30,   // (one geometry of the scene may come and stay; thirty customers would leave thirty)
     `thirty customers made and let go leave nothing behind (${JSON.stringify(M)})`);
  // 5: the arms clear of the clothes and the trunk (round 2): every type of the cast, the recurring ones and a few ordinary customers,
  // in every pose of the game and four moments of the walk (tools/clientes/clearance.js, as the cast builder's cast_flaps.measure)
  const cl = await B.page.evaluate(async () => { const C = await import('./tools/clientes/clearance.js'); return C.sweep(window.__odq.render, await C.castSpecs()); });
  const worst = (k) => cl.reduce((a, x) => (x.worst[k] > a.worst[k] ? x : a), cl[0]);
  const wf = worst('flap'), wt = worst('trunk');
  console.log('  clearance', cl.map((x) => `${x.id} ${x.worst.flap}/${x.worst.trunk}`).join(' · '));
  ok(cl.every((x) => x.dressed) && wf.worst.flap <= CLEAR_MAX && wt.worst.trunk <= CLEAR_MAX,
     `the arms stay out of the flaps and the trunk in every pose and in the walk (${cl.length} customers; worst into a flap ${wf.worst.flap} m, ${wf.id} ${wf.at.flap}; into the trunk ${wt.worst.trunk} m, ${wt.id} ${wt.at.trunk}; limit ${CLEAR_MAX}; the armpit's fold, not held: ${worst('fold').worst.fold} m)`);
  ok(!B.errs.length, `no error on the console (${B.errs.slice(0, 3).join(' | ')})`);
  await B.page.close();
}
const CLEAR_MAX = 0.008;

// ---- alone
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const ROOT = path.resolve(here, '..', '..', '..');
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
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
  await checkClientes({ open, ok });
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} FAILED` : 'all ok');
  process.exit(fails.length ? 1 : 0);
}
