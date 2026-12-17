// Check of the vehicles' models of the new picture (stage 4, part 3; src/models/veiculos/):
//  1. they load (with the store's and the apron's: all or nothing);
//  2. the round trip 1998 -> new -> 1998 gives the very same picture, pixel for pixel, with every style staged (a cap open, a door
//     open), and the new picture shows every vehicle's model and nothing of the procedural meshes it replaces;
//  3. no surface of a vehicle's model shares a plane with another surface of the vehicle (z-fighting);
//  4. the contract of buildCar on a car built after the models came: the wheels turn with the distance and the front ones steer,
//     the body rides its spring, setLights lights the lamps in front of the model's lenses, openCap swings the flap out on the side
//     of capSide, setDoor swings the door out, the driver sits on `seat` inside the cabin and is never seen behind dark glass, the
//     size is the one of before and the model stays inside the footprint the procedural car had (traffic.js plans with it);
//  5. a car built before the models arrived takes them on where it stands (same groups, no jump);
//  6. building and dropping 50 vehicles leaves no geometry and no texture behind (renderer.info.memory), in both pictures;
//  7. one vehicle file does not come: every vehicle and the whole posto stay procedural, nothing breaks.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/veiculos/check.mjs [--tol 0.0005]      (exit code 1 when something fails)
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
const browser = await launch(chromium, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--mute-audio', '--no-sandbox'] });
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); };
const Q = 'debug=day:2&manual&skiptutorial&wx=limpo&silent';
const open = async (q, { block = null } = {}) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.setDefaultTimeout(240000);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  if (block) await page.route(`**/assets/${block}.glb`, (r) => r.abort());
  await page.goto(`${base}?${q}`); await page.waitForFunction(() => window.__odq?.game);
  await page.evaluate(() => { document.getElementById('splash')?.remove(); document.getElementById('hud')?.remove(); });
  return { page, errs };
};
const waitModels = (page) => page.evaluate(async () => { const { loadModels } = await import('./src/models/swap.js'); return Boolean(await loadModels()); });
const shot = async (page) => (await page.$('#c')).screenshot();

// the staged vehicles, under the canopy and in the lane by the pumps (yaw a quarter turn: their faces stay on the world's axes)
const STAGE = `async () => {
  const O = window.__odq, r = O.render;
  const { buildCar } = await import('./src/models/car.js'); const { buildMoto } = await import('./src/models/moto.js');
  const H = Math.PI / 2, list = [];
  const add = (v, x, z, yaw) => { v.root.position.set(x, 0, z); v.root.rotation.y = yaw; r.scene.add(v.root); v.update(0); list.push(v); return v; };
  add(buildCar(r, { seed: 3, style: 'sedan', color: '#58708c', fuel: 'comum', capSide: 'right' }), 10.4, -4.8, H).openCap(1);
  add(buildCar(r, { seed: 5, style: 'hatch', color: '#8a4a40', fuel: 'etanol', capSide: 'left' }), 12.6, -2.4, H).setDoor(0.8);
  add(buildCar(r, { seed: 7, style: 'perua', color: '#c4b894', capSide: 'left' }), 5.8, -2.4, -H).setLights(true);
  add(buildCar(r, { seed: 2, style: 'caminhao' }), 15.0, -9.0, H);
  add(buildCar(r, { seed: 11, style: 'sedan', vidro: 'escuro' }), 6.0, -9.0, -H).setDriver(true);
  const m = add(buildMoto(r, { seed: 17, color: '#5a5a48' }), 11.5, -7.6, H); m.setLights(true);
  window.__staged = list; O.advance(1);
  return list.length;
}`;
const VIEWS = [[9.8, 0.6, 165, -12], [16.5, -3.0, 240, -12], [3.0, -6.5, 70, -12], [11.5, -13.0, 0, -10], [-13.6, 15.2, 66, -6]];
const place = (page, [x, z, yaw, pitch]) => page.evaluate(([x, z, yaw, pitch]) => {
  const G = window.__odq.game; G.player.place({ x, z }, -yaw * Math.PI / 180); G.player.st.pitch = pitch * Math.PI / 180;
  for (const k of ['hide', 'hideYaw', 'frozen']) delete G.player.st[k];
  window.__odq.advance(2);
}, [x, z, yaw, pitch]);
const views = async (page, keep) => { const out = []; for (const v of VIEWS) { await place(page, v); if (keep) out.push(await shot(page)); } return out; };
// what each live vehicle shows (its rig: models/veiculos/wear.js)
const PROBE = `() => {
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const out = { vehicles: 0, on: 0, models: 0, modelsShown: 0, legacy: 0, legacyShown: 0, openDoors: 0 };
  window.__odq.render.scene.traverse((o) => {
    const rig = o.vehicleRig; if (!rig) return;
    out.vehicles++; if (rig.on) out.on++;
    for (const m of rig.legacy) { out.legacy++; if (m.visible) out.legacyShown++; }
    for (const m of rig.made ?? []) { out.models++; if (m.visible) out.modelsShown++; }
  });
  return out;
}`;

// ---- 1, 2: the round trip, two pages playing the very same steps
const trip = async (go) => {
  const { page, errs } = await open(Q + '&look=1998');
  const loaded = await waitModels(page);
  await page.evaluate(`(${STAGE})()`);
  const st0 = await page.evaluate(`(${PROBE})()`);
  let on = null;
  if (go) { await page.evaluate(() => window.__odq.game.setLookMode('novo', false)); on = await page.evaluate(`(${PROBE})()`); }
  await views(page, false);
  if (go) await page.evaluate(() => window.__odq.game.setLookMode('1998', false));
  const back = await page.evaluate(`(${PROBE})()`);
  const shots = await views(page, true);
  await page.close();
  return { loaded, st0, on, back, shots, errs };
};
{
  const a = await trip(false), b = await trip(true);
  ok(a.loaded && b.loaded, 'the models load (the store, the apron and the vehicles)');
  ok(b.st0.vehicles >= 8 && b.st0.on === 0 && b.st0.models === 0 && b.st0.legacyShown === b.st0.legacy, `in the 1998 mode no vehicle builds its model (${JSON.stringify(b.st0)})`);
  const on = b.on;
  ok(on.on === on.vehicles && on.legacyShown === 0 && on.models > 0 && on.modelsShown === on.models, `in the new picture every vehicle wears its model and nothing of the procedural meshes it replaces shows (${JSON.stringify(on)})`);
  ok(b.back.on === 0 && b.back.legacyShown === b.back.legacy && b.back.modelsShown === 0, `back in 1998 every vehicle is the game's own again (${JSON.stringify(b.back)})`);
  let same = 0; for (let i = 0; i < VIEWS.length; i++) if (Buffer.compare(a.shots[i], b.shots[i]) === 0) same++;
  ok(same === VIEWS.length, `1998 -> new -> 1998 gives the picture of 1998, pixel for pixel (${same}/${VIEWS.length} views with every style, a cap and a door open, the abandoned cars)`);
  ok(!a.errs.length && !b.errs.length, `no error on the console (${[...a.errs, ...b.errs].slice(0, 3).join(' | ')})`);
}

// ---- 3 to 6, in the new picture with the models in
{
  const { page, errs } = await open(Q + '&look=novo&tier=leve');
  await waitModels(page);
  await page.waitForFunction(() => window.__odq.game.world.posto.store.active, null, { timeout: 60000 });
  await page.evaluate(`(${STAGE})()`);
  // 3: coplanar surfaces inside each staged vehicle (pairs with a model's triangle on at least one side)
  const clip = await page.evaluate((TOL) => {
    const T = window.__odq.render.THREE, out = [];
    let n = 0;
    for (const v of window.__staged) {
      v.root.updateMatrixWorld(true);
      const tris = [], A3 = [new T.Vector3(), new T.Vector3(), new T.Vector3()], e1 = new T.Vector3(), e2 = new T.Vector3(), nn = new T.Vector3();
      v.root.traverse((o) => {
        if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (!p.visible) return;
        const g = o.geometry, pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count, isM = Boolean(o.userData.vehicleModel);
        for (let i = 0; i < cnt; i += 3) {
          for (let k = 0; k < 3; k++) A3[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld);
          e1.subVectors(A3[1], A3[0]); e2.subVectors(A3[2], A3[0]); nn.crossVectors(e1, e2); if (nn.length() / 2 < 1e-6) continue; nn.normalize();
          let ax = -1; for (let a = 0; a < 3; a++) if (Math.abs(nn.getComponent(a)) > 0.999) ax = a; if (ax < 0) continue;
          const u = (ax + 1) % 3, w = (ax + 2) % 3, P2 = A3.map((q) => [q.getComponent(u), q.getComponent(w)]);
          tris.push({ ax, sg: nn.getComponent(ax) > 0 ? 1 : -1, c: A3[0].getComponent(ax), lo: [Math.min(...P2.map((q) => q[0])), Math.min(...P2.map((q) => q[1]))], hi: [Math.max(...P2.map((q) => q[0])), Math.max(...P2.map((q) => q[1]))], P: P2, id: o.name || o.uuid, isM });
        }
      });
      n += tris.length;
      const sat = (A, B) => { for (const S of [A, B]) for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i + 1) % 3]; const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const x of A) { const d = (x[0] * nx + x[1] * ny) / l; p0 = Math.min(p0, d); p1 = Math.max(p1, d); } for (const x of B) { const d = (x[0] * nx + x[1] * ny) / l; q0 = Math.min(q0, d); q1 = Math.max(q1, d); } if (Math.min(p1, q1) - Math.max(p0, q0) < 0.002) return false; } return true; };
      const Bk = new Map(); tris.forEach((t, i) => { const k = t.ax * 2 + (t.sg > 0 ? 1 : 0) + ':' + Math.round(t.c / 0.002); (Bk.get(k) || Bk.set(k, []).get(k)).push(i); });
      for (const [k, list] of Bk) {
        const [h, b] = k.split(':'); const near = [list, Bk.get(h + ':' + (+b + 1)) || []];
        for (let a = 0; a < list.length; a++) { const A = tris[list[a]];
          for (let li = 0; li < 2; li++) for (let bi = li === 0 ? a + 1 : 0; bi < near[li].length; bi++) { const B = tris[near[li][bi]];
            if (!A.isM && !B.isM) continue;
            if (Math.abs(A.c - B.c) > TOL) continue;
            const ow = Math.min(A.hi[0], B.hi[0]) - Math.max(A.lo[0], B.lo[0]), oh = Math.min(A.hi[1], B.hi[1]) - Math.max(A.lo[1], B.lo[1]);
            if (ow <= 0.003 || oh <= 0.003 || !sat(A.P, B.P)) continue;
            out.push(`${v.root.name}/${v.style ?? 'moto'}: ${A.id} <> ${B.id} ax${A.ax} at ${A.c.toFixed(3)}`);
          } }
      }
    }
    return { n, list: [...new Set(out)] };
  }, TOL);
  for (const l of clip.list.slice(0, 12)) console.log('  CLIP ' + l);
  ok(clip.list.length === 0, `no surface of a vehicle's model shares a plane with another (${clip.n} triangles in the staged vehicles, ${clip.list.length} findings)`);

  // 4: the contract, on a car built now (after the models came)
  const k = await page.evaluate(async () => {
    const O = window.__odq, r = O.render, T = r.THREE;
    const { buildCar } = await import('./src/models/car.js');
    const res = {};
    const wb = (o) => { o.updateWorldMatrix(true, true); return new T.Box3().setFromObject(o); };
    const node = (car, n) => { let f = null; car.root.traverse((o) => { if (!f && o.userData.vehicleModel && o.name.endsWith('/' + n)) f = o; }); return f; };
    const nodes = (car, n) => { const f = []; car.root.traverse((o) => { if (o.userData.vehicleModel && o.name.endsWith('/' + n)) f.push(o); }); return f; };
    for (const style of ['sedan', 'hatch', 'perua', 'caminhao']) {
      for (const side of ['left', 'right']) {
        const car = buildCar(r, { seed: 21, style, capSide: side }); r.scene.add(car.root);
        const R = { on: car.root.vehicleRig.on, size: car.size };
        // wheels: drive 3 m ahead in 1.5 s, then turn; the model wheel rides each spinning group
        const wheels = nodes(car, 'roda');
        R.wheels = wheels.length; R.wheelsOnSpin = wheels.every((w) => w.parent?.parent?.parent?.name !== 'chassis' && w.parent && w.visible);
        const a0 = wheels[0].parent.rotation.x;
        for (let i = 0; i <= 30; i++) { car.root.position.set(0, 0, i * 0.1); car.update(i * 0.05); }
        R.turned = wheels[0].parent.rotation.x - a0;
        for (let i = 0; i <= 12; i++) { car.root.rotation.y = i * 0.04; car.root.position.set(Math.sin(i * 0.04) * i * 0.1, 0, 3 + i * 0.1); car.update(1.5 + i * 0.05); }
        R.steer = Math.max(...wheels.map((w) => Math.abs(w.parent.parent.rotation.y)));
        // the spring: brake hard, the chassis (with the model's body on it) dips
        car.root.rotation.y = 0; car.update(10); let z = 0;
        for (let i = 0; i < 20; i++) { z += 0.4 - i * 0.02; car.root.position.set(0, 0, z); car.update(10.05 + i * 0.05); }
        const body = node(car, 'carroceria');
        R.pitch = body.parent.rotation.x; R.bodyOnChassis = body.parent.name === 'chassis';
        // lights: the glow planes in front of the model's lenses
        car.setLights(true);
        const glow = []; car.root.traverse((o) => { if (o.isMesh && !o.userData.vehicleModel && o.material?.uniforms?.uEmissive?.value === 1 && o.geometry.type === 'PlaneGeometry' && Math.abs(o.position.z) > 1.5) glow.push(o); });
        R.lamps = glow.length; R.lampsLit = glow.filter((g) => g.material.uniforms.uColor.value.getHexString() === 'fff4c8').length;
        car.root.position.set(0, 0, 0); car.root.rotation.y = 0; car.update(30); car.update(31);
        const rest = node(car, style); const rb = wb(rest);
        R.lampsAhead = glow.filter((g) => g.material.uniforms.uColor.value.getHexString() === 'fff4c8').every((g) => wb(g).max.z > rb.max.z - 0.12 && g.visible);
        // the cap: the flap swings out on the side of capSide
        const sx = side === 'left' ? 1 : -1, W = car.size.w;
        car.openCap(1); const fb = wb(node(car, 'tampa'));
        R.capOut = sx > 0 ? fb.max.x > W / 2 + 0.12 : fb.min.x < -W / 2 - 0.12;
        R.sticker = (() => { let s = null; car.tankCap.traverse((o) => { if (o.isMesh && o.geometry.type === 'PlaneGeometry') s = o; }); const b = wb(s); return sx > 0 ? b.max.x > W / 2 + 0.1 : b.min.x < -W / 2 - 0.1; })();
        car.openCap(0); const fc = wb(node(car, 'tampa'));
        R.capShut = Math.abs((sx > 0 ? fc.max.x : -fc.min.x) - (W / 2 + 0.019)) < 0.01;
        // the door swings out (left-hand drive: +x)
        car.setDoor(1); const db = wb(node(car, 'porta')); R.doorOut = db.max.x > W / 2 + 0.5 && node(car, 'porta').visible; car.setDoor(0);
        R.doorShut = !node(car, 'porta').parent.visible;
        // the driver: on the seat, inside the cabin (under the roof, within the glass's box), hidden behind dark glass
        let drv = null; car.root.traverse((o) => { if (o.name === 'motorista') drv = o; });
        car.setDriver(true); R.driverShown = drv.visible;
        const db2 = wb(drv), cb = wb(node(car, 'carroceria'));
        R.seat = Math.abs(drv.position.x - car.seat.x) + Math.abs(drv.position.y - car.seat.y) + Math.abs(drv.position.z - car.seat.z) < 1e-6;
        R.driverInside = db2.max.y < cb.max.y - 0.05 && db2.max.x < cb.max.x && db2.min.x > cb.min.x;
        // the footprint: the model (above 0.35 m, what the paths are checked against) within the procedural car's own, give or take 1.5 cm
        const rig = car.root.vehicleRig, fp = (list) => { const b = new T.Box3(); for (const m of list) { const was = m.visible; m.visible = true; b.union(wb(m)); m.visible = was; } return b; };
        car.setDoor(0); car.openCap(0); car.root.position.set(0, 0, 0); car.root.rotation.y = 0; car.update(50); car.update(51);
        const legacyB = fp(rig.legacy.filter((m) => !m.parent?.name?.startsWith?.('x'))), modelB = fp(rig.made.filter((m) => !/porta|tampa|musgo/.test(m.name)));
        R.footprint = [modelB.min.x - legacyB.min.x, legacyB.max.x - modelB.max.x, modelB.min.z - legacyB.min.z, legacyB.max.z - modelB.max.z].map((v) => +v.toFixed(3));
        R.roof = +(modelB.max.y - car.size.h).toFixed(3);
        r.scene.remove(car.root);
        res[style + '-' + side] = R;
      }
    }
    const dark = buildCar(r, { seed: 22, style: 'sedan', vidro: 'escuro' }); r.scene.add(dark.root);
    let drv = null; dark.root.traverse((o) => { if (o.name === 'motorista') drv = o; }); dark.setDriver(true);
    res.dark = { driverHidden: !drv.visible, glass: node(dark, 'vidro').material.uniforms.uColor.value.getHexString() };
    r.scene.remove(dark.root);
    return res;
  });
  for (const [name, R] of Object.entries(k)) {
    if (name === 'dark') continue;
    ok(R.on && R.wheels === (name.startsWith('caminhao') ? 6 : 4) && R.wheelsOnSpin && Math.abs(R.turned - 3 / (name.startsWith('caminhao') ? 0.45 : 0.3)) < 0.05 && R.steer > 0.05, `${name}: the model's wheels turn with the distance (${R.turned.toFixed(2)} rad over 3 m) and the front ones steer (${R.steer.toFixed(2)})`);
    ok(R.bodyOnChassis && Math.abs(R.pitch) > 0.003, `${name}: the body rides the spring (pitch ${R.pitch.toFixed(4)} braking)`);
    ok(R.lamps === 4 && R.lampsLit === 2 && R.lampsAhead, `${name}: setLights lights the headlamps, in front of the model's lenses`);
    ok(R.capOut && R.sticker && R.capShut, `${name}: openCap swings the flap (and the fuel sticker) out on the side of capSide, and shuts it flush`);
    ok(R.doorOut && R.doorShut, `${name}: setDoor swings the driver's door out, and hides it shut`);
    ok(R.seat && R.driverShown && R.driverInside, `${name}: the driver sits on seat, inside the cabin`);
    ok(R.footprint.every((v) => v >= -0.015) && R.roof > -0.02 && R.roof < 0.035, `${name}: size ${JSON.stringify(R.size)}, the model inside the procedural car's footprint (${R.footprint.join(', ')} m), its top at size.h (${R.roof} m)`);
  }
  ok(k.dark.driverHidden && k.dark.glass !== 'ffffff', `the car with dark glass: dark glass (${k.dark.glass}) and nobody behind it`);

  // 5: a car built before the models came takes them on, on the same groups and where it stands
  const late = await page.evaluate(async () => {
    const O = window.__odq, r = O.render;
    const { buildCar } = await import('./src/models/car.js');
    r.setMode('1998'); const car = buildCar(r, { seed: 31, style: 'hatch' }); r.scene.add(car.root);
    for (let i = 0; i <= 20; i++) { car.root.position.set(0, 0, i * 0.1); car.update(i * 0.05); }
    const spin = car.root.vehicleRig.wheels[0].group.rotation.x, wasOn = car.root.vehicleRig.on;
    r.setMode('novo');
    const rig = car.root.vehicleRig, spin2 = rig.wheels[0].group.rotation.x;
    for (let i = 21; i <= 30; i++) { car.root.position.set(0, 0, i * 0.1); car.update(i * 0.05); }
    const spin3 = rig.wheels[0].group.rotation.x;
    r.scene.remove(car.root);
    return { wasOn, on: rig.on, spin, spin2, d: spin3 - spin2, legacy: rig.legacy.filter((m) => m.visible).length };
  });
  ok(!late.wasOn && late.on && late.spin === late.spin2 && Math.abs(late.d - 1 / 0.3) < 0.05 && late.legacy === 0, `a car built in 1998 takes its model when the new picture comes, without a jump (${JSON.stringify(late)})`);

  // 6: 50 vehicles built and dropped, in both pictures
  for (const mode of ['novo', '1998']) {
    const mem = await page.evaluate(async (mode) => {
      const O = window.__odq, r = O.render;
      const { buildCar } = await import('./src/models/car.js'); const { buildMoto } = await import('./src/models/moto.js');
      r.setMode(mode); O.advance(1);
      // (two rounds: the first uploads the shared model parts no car showed yet, like the abandoned's moss; the second is measured)
      let m0, m1;
      for (let round = 0; round < 2; round++) {
      m0 = { ...r.renderer.info.memory };
      const list = [];
      for (let i = 0; i < 50; i++) {
        const v = i % 7 === 6 ? buildMoto(r, { seed: 100 + i }) : buildCar(r, { seed: 100 + i, style: i % 9 === 4 ? 'caminhao' : undefined, abandoned: i % 11 === 3 });
        v.root.position.set(4 + (i % 10) * 2.2, 0, -3 - Math.floor(i / 10) * 2.5); v.setLights?.(true); v.setDriver?.(true); r.scene.add(v.root); v.update(0); list.push(v);
      }
      O.advance(1);
      m1 = { ...r.renderer.info.memory };
      for (const v of list) r.scene.remove(v.root);
      await new Promise((res) => setTimeout(res, 50));
      O.advance(1);
      }
      return { m0, m1, m2: { ...r.renderer.info.memory } };
    }, mode);
    ok(mem.m1.geometries > mem.m0.geometries && mem.m2.geometries <= mem.m0.geometries + 2 && mem.m2.textures <= mem.m0.textures, `${mode}: 50 vehicles built and dropped leave no geometry nor texture behind (a leak would be 50 or more; geometries ${mem.m0.geometries} -> ${mem.m1.geometries} -> ${mem.m2.geometries}, textures ${mem.m0.textures} -> ${mem.m1.textures} -> ${mem.m2.textures})`);
  }
  ok(!errs.length, `no error on the console (${errs.slice(0, 3).join(' | ')})`);
  await page.close();
}

// ---- 7: one vehicle file does not come: everything stays procedural
{
  const { page, errs } = await open(Q + '&look=novo&tier=leve', { block: 'veiculos/sedan' });
  const got = await waitModels(page);
  await page.evaluate(`(${STAGE})()`);
  await page.evaluate(() => window.__odq.advance(2));
  const st = await page.evaluate(`(${PROBE})()`);
  const store = await page.evaluate(() => window.__odq.game.world.posto.store.active);
  ok(!got && !store && st.on === 0 && st.models === 0 && st.legacyShown === st.legacy, `veiculos/sedan does not load: the posto and every vehicle stay procedural (${JSON.stringify(st)})`);
  ok(!errs.filter((e) => !/\.glb|Failed to load resource|ERR_FAILED/.test(e)).length, `and nothing breaks (${errs.slice(0, 3).join(' | ')})`);
  await page.close();
}
await browser.close(); srv.close();
console.log(fails.length ? `${fails.length} FAILED` : 'all ok');
process.exit(fails.length ? 1 : 0);
