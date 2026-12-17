// Check of the Sol entity in the two pictures (stage 4, part 6; src/models/entity.js, src/models/sol):
//   PLAYWRIGHT_CORE=<playwright-core> node tools/sol/check.mjs [--baseline <dir with hashes.json>] [--save <dir>]     (exit code 1 when something fails)
//   --save writes the 1998 pictures of this code (PNG files and hashes.json) to a folder, for a later --baseline
//  1. 1998: every pose x every week, from the front and the back, and the mask's close-ups, give the same pixels on a page that never
//     loads the models and on one that loaded them, dressed the entity, went to the new picture and came back (and, with --baseline,
//     the same pixels as the pictures saved from the code before this part: PNG files' sha-256 in hashes.json);
//  2. the new picture: the entity wears the model in every pose and week, nothing of the procedural figure is drawn, the model's head
//     and hands follow the joints; the mascot head is 1.2 to 1.3 times his own each way, his real head stays inside it (the foam's
//     inside at least 5 mm off every point of it), the eye holes are in front of his eyes; each week paints another head, the mesh
//     of the mouth tears more and stays a mouth wide (8 cm at most) with 6 to 14 teeth behind it, the teeth behind the mesh and in
//     front of the dark; the cloth wears more each week and the eyes' mesh tears in weeks 3 and 4; the foam rays are on it (9, then
//     one torn off in week 3 and another in week 4) and the whole stays 36 cm across at most; nothing casts a shadow, the arms
//     stay out of the trunk (tools/clientes/clearance.js);
//  3. with a file of the models blocked the entity stays procedural, and nothing breaks;
//  4. built before the files came, it stays procedural while it is drawn and puts the model on in a frame in which it is hidden;
//  5. in the game: the entity of the night (systems/entity.js) wears it, walks, looks, tilts and fades in it; console clean.
import { launch } from '../../../tools/browser.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { base, close } = await serve();
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); };
const benign = (x) => /Failed to load resource|ERR_FAILED|\.glb|clientes: os modelos/.test(x);
async function open(url, { block = null, vp = [640, 360] } = {}) {
  const page = await browser.newPage({ viewport: { width: vp[0], height: vp[1] } }); page.setDefaultTimeout(300000);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  if (block) await page.route(`**/assets/clientes/${block}`, (r) => r.abort());
  await page.goto(`${base}/o-dia-que-sobra/${url}`);
  return { page, errs, bad: () => errs.filter((x) => !benign(x)) };
}
const preview = async (q, o) => { const P = await open(`tools/entity-preview.html?${q}`, o); await Promise.race([P.page.waitForFunction(() => window.__ent?.ready), new Promise((_, no) => P.page.on('pageerror', (e) => no(e)))]); return P; };
const sha = (d) => crypto.createHash('sha256').update(Buffer.from(d.split(',')[1], 'base64')).digest('hex');
const framesOf = (page) => page.evaluate(() => [
  ...window.__ent.frames(),
  ...window.__ent.frames({ poses: ['olhando'], views: ['frente', 'tres'], mask: true }).map((f) => ({ ...f, view: 'mask-' + f.view })),
]);

// ---- 1: the 1998 mode
{
  const A = await preview('look=1998', { block: 'corpo-m.glb' });
  const B = await preview('look=1998');
  const dressed = await B.page.evaluate(async () => {
    const m = await import('/o-dia-que-sobra/src/models/clientes/index.js'); await m.loadClientes();
    const E = window.__ent, r = E.r;
    // out of sight for one frame (the rule: the model goes on only then), then the new picture and back
    for (const e of E.ents) { e.root.visible = false; e.root.updateMatrixWorld(true); e.root.visible = true; }
    r.setMode('novo'); r.draw(); r.setMode('1998'); r.draw();
    return E.ents.map((e) => Boolean(e.modelo));
  });
  const fa = await framesOf(A.page), fb = await framesOf(B.page);
  let same = 0; const diff = [];
  fa.forEach((f, i) => { if (f.png === fb[i].png) same++; else diff.push(`${f.pose}-s${f.stage}-${f.view}`); });
  ok(dressed.every(Boolean), `the page that loaded the models dressed the four entities (${dressed})`);
  ok(same === fa.length, `1998 -> new -> 1998 gives the 1998 entity of a page that never loaded the models, pixel for pixel (${same}/${fa.length}${diff.length ? '; differ: ' + diff.slice(0, 4).join(', ') : ''})`);
  const sv = arg('--save');
  if (sv) {
    fs.mkdirSync(sv, { recursive: true }); const H = {};
    for (const f of fa) { const k = `${f.pose}-s${f.stage}-${f.view}`; H[k] = sha(f.png); fs.writeFileSync(path.join(sv, k + '.png'), Buffer.from(f.png.split(',')[1], 'base64')); }
    fs.writeFileSync(path.join(sv, 'hashes.json'), JSON.stringify(H, null, 1));
    console.log(`  the 1998 pictures saved in ${sv} (${fa.length})`);
  }
  const bl = arg('--baseline');
  if (bl) {
    const H = JSON.parse(fs.readFileSync(path.join(bl, 'hashes.json'), 'utf8'));
    let eq = 0; const off = [];
    for (const f of fa) { const k = `${f.pose}-s${f.stage}-${f.view}`; if (H[k] === sha(f.png)) eq++; else off.push(k); }
    ok(eq === fa.length && Object.keys(H).length === fa.length, `the 1998 entity is the one before this part, byte for byte (${eq}/${Object.keys(H).length}${off.length ? '; differ: ' + off.slice(0, 4).join(', ') : ''})`);
  }
  ok(!A.bad().length && !B.bad().length, `no error on the console (${[...A.bad(), ...B.bad()].slice(0, 3).join(' | ')})`);
  await A.page.close(); await B.page.close();
}

// ---- 2: the new picture
{
  const C = await preview('tier=alto');
  const res = await C.page.evaluate(() => {
    const E = window.__ent, r = E.r, T = r.THREE, out = { cases: [], stages: [] };
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const under = (o, k) => { for (let p = o; p; p = p.parent) if (p === k) return true; return false; };
    const wp = (o) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(new T.Vector3()); };
    for (const [s, e] of E.ents.entries()) {
      const m = e.modelo;
      for (const pose of E.POSES) {
        e.root.position.set(0, 0, 0); e.root.rotation.y = 0; r.scene.add(e.root);
        e.setPose(pose, E.POSE_T[pose], pose === 'observar' ? { base: 'costas' } : {});
        r.scene.updateMatrixWorld();
        let left = 0, model = 0;
        e.root.traverse((o) => { if (!o.isMesh || !shown(o)) return; if (m && under(o, m.model)) model++; else left++; });
        const head = m?.model.getObjectByName('Head'), hand = m?.model.getObjectByName('hand_r');
        out.cases.push({ s: s + 1, pose, on: Boolean(m?.on), visible: e.root.visible, left, model, head: head ? +wp(head).distanceTo(wp(e.joints.head)).toFixed(3) : 9, hand: hand ? +wp(hand).distanceTo(wp(e.joints.wristR)).toFixed(3) : 9 });
        r.scene.remove(e.root);
      }
      const M = e.mask.model;
      const cv = M?.mask.canvas, d = cv ? cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data : [];
      let h = 2166136261, cut = 0; for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i] ^ (d[i + 3] << 8), 16777619); }
      // the texels of the mesh torn out (the mouth's tear and the eyes'): alpha 0 on the net's sheet
      const nv = M?.mask.net.canvas, nd = nv ? nv.getContext('2d').getImageData(0, 0, nv.width, nv.height).data : [];
      for (let i = 3; i < nd.length; i += 4) if (nd[i] === 0) cut++;
      const teeth = M?.mouth.teeth ?? 0, width = M?.mouth.width ?? 0;
      const shadowless = []; e.root.traverse((o) => { if (o.isMesh && shown(o) && !o.userData.noShadow) shadowless.push(o.name || o.type); });
      let tris = 0; m?.model.traverse((o) => { if (o.isMesh && shown(o)) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
      const tb = M?.teethBehind ?? { mesh: -1, dark: -1, miss: 1 };
      out.stages.push({ s: s + 1, tex: cv ? cv.width : 0, hash: h >>> 0, cut, teeth, width: +width.toFixed(3), clearance: +(M?.clearance ?? 0).toFixed(4), under: M?.under ?? -1, eyeOff: +(M?.eyeOff ?? 1).toFixed(4),
        size: M ? [M.size.w, M.size.h, M.size.d].map((x) => +x.toFixed(3)) : [0, 0, 0], mesh: +tb.mesh.toFixed(4), dark: +tb.dark.toFixed(4), miss: tb.miss, wear: M?.wear ?? null, overall: M?.overall ?? null, cap: M ? M.cap : 'none', casts: shadowless.slice(0, 3), tris });
    }
    return out;
  });
  // the arms against the trunk (tools/clientes/clearance.js, as for the customers): every pose, several moments, the four weeks
  const cl = await C.page.evaluate(async () => {
    const K = await import('/o-dia-que-sobra/tools/clientes/clearance.js');
    const E = window.__ent, r = E.r, T = r.THREE; let trunk = 0, at = '', fold = 0;
    for (const [s, e] of E.ents.entries()) {
      r.scene.add(e.root);
      for (const pose of E.POSES) for (const t of [0, 0.1, 0.2, 0.3, 0.6, 1.3, 4, 10]) {
        e.setPose(pose, t, pose === 'observar' ? { base: 'costas' } : {}); e.root.updateMatrixWorld(true);
        const m = K.measure(e, T); if (m.trunk > trunk) { trunk = m.trunk; at = `${pose}@${t} s${s + 1}`; } fold = Math.max(fold, m.fold?.worst ?? 0);
      }
      r.scene.remove(e.root);
    }
    // what dressing costs (the head read by rays, the shells, the first week painted): one more, timed
    const { buildEntity } = await import('/o-dia-que-sobra/src/models/entity.js');
    const t0 = performance.now(); const x = buildEntity(r, { seed: 77, stage: 2 }); const ms = performance.now() - t0;
    // the next week's mask is painted ahead in the background: the week's change, once it had the time, only swaps the sheet
    await new Promise((res) => setTimeout(res, 2500));
    const ahead = x.mask.model.mask.canvas;
    const t1 = performance.now(); x.setStage(3); const repaint = performance.now() - t1;
    const sheet = x.mask.model.mask.canvas;
    // the sheet painted ahead is the one now worn (same canvas object, never repainted), and a repaint at once gives the same pixels
    const P = await import('/o-dia-que-sobra/src/models/sol/paint.js');
    const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = a.height = b.width = b.height = sheet.width;
    P.paintMaskHi(a, b, 3, 77, x.mask.model.layout);
    const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, ds = sheet.getContext('2d').getImageData(0, 0, a.width, a.height).data;
    const same = da.length === ds.length && da.every((v, i) => v === ds[i]);
    return { trunk: +trunk.toFixed(4), at, fold: +fold.toFixed(3), ms: Math.round(ms), repaint: Math.round(repaint), dressed: Boolean(x.modelo), swapped: ahead !== sheet, same };
  });
  ok(cl.trunk <= 0.008, `the arms stay out of the trunk in every pose and week (worst ${cl.trunk} m${cl.at ? ' at ' + cl.at : ''}; limit 0.008; the armpit's fold, not held: ${cl.fold} m)`);
  console.log(`  dressing one entity at once: ${cl.ms} ms (the model, the head read, a head painted then and there; dressed ${cl.dressed})`);
  ok(cl.swapped && cl.same && cl.repaint < 120, `the next week's head was painted ahead: the change of week swaps the sheet (${cl.swapped}), the same pixels as painted at once (${cl.same}), ${cl.repaint} ms (the teeth rebuilt and the sheet sent to the card)`);
  const bad = res.cases.filter((c) => c.pose !== 'sumir' && (!c.on || c.left > 0 || c.model === 0 || c.head > 0.06 || c.hand > 0.16));
  ok(!bad.length && res.cases.length === 28, `the new picture: the model in every pose and week, nothing of the procedural figure drawn, the head and hand with the joints (worst head ${Math.max(...res.cases.map((c) => c.head))} m, hand ${Math.max(...res.cases.map((c) => c.hand))} m${bad.length ? '; ' + JSON.stringify(bad.slice(0, 2)) : ''})`);
  const S = res.stages;
  console.log('  weeks', JSON.stringify(S));
  ok(S.every((x) => x.tex >= 256) && new Set(S.map((x) => x.hash)).size === 4, `each week paints its own head (${S.map((x) => x.tex + 'px').join(', ')})`);
  // the head: a little bigger than his own, round (D2, changed by the person: a mascot head of worn foam with foam rays, no cap)
  ok(S.every((x) => x.size.every((k) => k >= 1.18 && k <= 1.3)) && S.every((x) => x.cap === null), `the mascot head is 1.2 to 1.3 times his head (width, height, depth: ${S[0].size.join(', ')}), no cap`);
  ok(S.every((x) => x.clearance >= 0.005), `his real head stays inside the foam: its inside at least 5 mm off every point of his head (${S.map((x) => (x.clearance * 1000).toFixed(1) + ' mm').join(', ')}; points in the open bottom, the underside of the jaw over the neck: ${S[0].under})`);
  ok(S.every((x) => x.eyeOff <= 0.003), `the eye holes are in front of his eyes (${(S[0].eyeOff * 1000).toFixed(1)} mm off at most)`);
  ok(S[0].cut < S[1].cut && S[1].cut < S[2].cut && S[2].cut < S[3].cut, `the mesh tears more each week (texels torn: ${S.map((x) => x.cut).join(' < ')})`);
  // the tear is a mouth wide, never more (D2: a person behind the paper, not a monster's grin), and what shows through it a mouth's teeth
  ok(S.every((x) => x.width <= 0.08) && S[0].width < S[1].width && S[1].width < S[2].width && S[2].width < S[3].width, `the tear grows with the weeks and stays a mouth wide, 8 cm at most (${S.map((x) => (x.width * 100).toFixed(1) + ' cm').join(', ')})`);
  ok(S[0].teeth >= 1 && S.every((x) => x.teeth <= 14) && S.slice(1).every((x) => x.teeth >= 6), `the teeth behind it: a few in week 1, then 6 to 14 (${S.map((x) => x.teeth).join(', ')})`);
  ok(S.every((x) => x.miss === 0 && x.mesh >= 0.0004 && x.dark >= 0.001), `the teeth are behind the mesh and in front of the dark (least gap to the mesh ${S.map((x) => (x.mesh * 1000).toFixed(1)).join(', ')} mm; to the dark ${S.map((x) => (x.dark * 1000).toFixed(1)).join(', ')} mm; corners with no mesh in front: ${S.map((x) => x.miss).join(', ')})`);
  // the rays (the person's call): short foam ones round the head, one torn off in week 3 and another in week 4; the whole head with them
  // stays a head's size, not a wheel (36 cm across at most in the model's metres)
  const O = S.map((x) => x.overall);
  ok(O.every(Boolean) && O.map((o) => o.rays).join(',') === '9,9,8,7' && O.every((o) => o.w <= 0.36 && o.h <= 0.36), `the foam rays round the head (${O.map((o) => o?.rays).join(', ')} by the week); the head with its rays ${O.map((o) => (o.w * 100).toFixed(1) + ' x ' + (o.h * 100).toFixed(1)).join(', ')} cm from the front`);
  const W = S.map((x) => x.wear);
  ok(W.every((w, i) => !i || (w.tears > W[i - 1].tears && w.tapes >= W[i - 1].tapes)) && W.map((w) => w.eyes.join('/')).join(' ') === 'false/false false/false false/true true/true',
    `the cloth wears more each week (tears to the foam ${W.map((w) => w.tears).join(', ')}; tapes ${W.map((w) => w.tapes).join(', ')}) and the eyes' mesh tears in week 3 (his left) and 4 (both)`);
  ok(S.every((x) => !x.casts.length), `nothing of him casts a shadow (${S.map((x) => x.casts.join('/')).join(' ')})`);
  console.log(`  triangles drawn by the model: ${S.map((x) => x.tris).join(', ')}`);
  ok(!C.bad().length, `no error on the console (${C.bad().slice(0, 3).join(' | ')})`);
  await C.page.close();
}

// ---- 3: a file blocked
{
  const D = await preview('tier=leve', { block: 'corpo-m.glb' });
  const st = await D.page.evaluate(() => { const E = window.__ent; E.sheet('andar', 0.1); return E.ents.map((e) => ({ modelo: Boolean(e.modelo), procedural: e.mask.mesh.visible })); });
  ok(st.every((x) => !x.modelo && x.procedural), `corpo-m.glb does not load: the entity stays procedural (${JSON.stringify(st[0])})`);
  ok(!D.bad().length, `and nothing breaks (${D.bad().slice(0, 3).join(' | ')})`);
  await D.page.close();
}

// ---- 4: built before the files came
{
  const P = await preview('procedural');
  const st = await P.page.evaluate(async () => {
    const E = window.__ent, r = E.r, e = E.ents[2];
    const m = await import('/o-dia-que-sobra/src/models/clientes/index.js'); await m.loadClientes();
    r.scene.add(e.root); e.root.visible = true; r.draw();
    const whileSeen = Boolean(e.modelo);
    e.root.visible = false; r.draw();
    const hidden = Boolean(e.modelo);
    e.root.visible = true; r.draw();
    return { whileSeen, hidden, on: Boolean(e.modelo?.on), stage: e.mask.model?.mask ? e.stage : null };
  });
  ok(!st.whileSeen && st.hidden && st.on && st.stage === 3, `built before the files: procedural while drawn, the model on in a hidden frame, the week kept (${JSON.stringify(st)})`);
  ok(!P.bad().length, `no error on the console (${P.bad().slice(0, 3).join(' | ')})`);
  await P.page.close();
}

// ---- 5: in the game
{
  const G = await open('index.html?debug=day:9&manual&skiptutorial&wx=limpo&silent&look=novo&tier=medio');
  await G.page.waitForFunction(() => window.__odq?.game);
  await G.page.evaluate(() => { document.getElementById('splash')?.remove(); });
  const st = await G.page.evaluate(async () => {
    const m = await import('./src/models/clientes/index.js'); await m.loadClientes();
    const O = window.__odq, Gm = O.game, E = Gm.entity, out = {};
    O.advance(1);                                      // a frame with him hidden: the model goes on
    out.dressedHidden = Boolean(E.ent.modelo);
    E.force('observacao', 3); O.advance(0.5);
    out.obs = { state: E.state, on: Boolean(E.ent.modelo?.on), visible: E.ent.root.visible, stage: E.ent.stage, mask: Boolean(E.ent.mask.model) };
    // walking: the frames advance with the distance
    const e = E.ent, p = e.root.position, x0 = p.x, f = [];
    for (let i = 0; i < 40; i++) { p.x = x0 + i * 0.05; e.update(100 + i / 30, { pose: 'andar' }); f.push(e.joints.hipL.rotation.x.toFixed(2)); }
    out.walkFrames = [...new Set(f)].length;
    e.update(200, { pose: 'inclinar', desde: 190 }); out.tilt = +e.joints.head.rotation.z.toFixed(2);
    E.reset(); O.advance(0.2);
    out.after = { visible: E.ent.root.visible, state: E.state };
    return out;
  });
  console.log('  game', JSON.stringify(st));
  ok(st.dressedHidden && st.obs.on && st.obs.visible && st.obs.mask && st.obs.stage === 3, `in the game the Sol of the night wears the model, week 3 (${JSON.stringify(st.obs)})`);
  ok(st.walkFrames >= 3 && st.tilt > 0.9, `the walk steps with the distance and the tilt is done (${st.walkFrames} frames, tilt ${st.tilt})`);
  ok(!G.bad().length, `no error on the console (${G.bad().slice(0, 3).join(' | ')})`);
  await G.page.close();
}

await browser.close(); close();
console.log(fails.length ? `${fails.length} FAILED` : 'all ok');
process.exit(fails.length ? 1 : 0);
