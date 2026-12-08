// The foes as the world draws them, from what the game says each frame (`world.foes(list)`; the calls are in the
// contract, "CREATURES' calls"): each foe eased between two reports, its act timed (a strike's tell, blow and
// recovery; a death's fall and fade), drawn by its kind (foes-sea.js, foes-land.js, foes-crew.js, foes-ships.js),
// with what a fight throws about (foes-fx.js) and the shots and blows the game shows (`shot`). It answers where each
// foe's body and weak point are (`points`), which foe a look meets (`at`), and what to outline.
//
//   const foes = createFoes(kit, scene, sea, { quality, ground, hand, boat, night, depth });
//   foes.set(list); foes.update(t, dt, eye, light); foes.shot(spec); foes.points(id); foes.at(o, d, reach)
import { TELLS, SHOT_SPEED } from './foes-tells.js';
import { createFx } from './foes-fx.js';
import { createShades, createHerd, clamp, ang, hrand } from './foes-rig.js';
import { SEA_MAKERS, strikePhase } from './foes-sea.js';
import { makeBeast, makeGuardian, makeBats, quadHerd, guardianParts, batParts } from './foes-land.js';
import { createCrew } from './foes-crew.js';
import { createFoeShips } from './foes-ships.js';
import { createGuns } from './hurt-guns.js';
import { createHurt } from './hurt.js';
import { painted } from './foes-rig.js';

const TYPE = { raia: 'sea', aguaviva: 'sea', tubarao: 'sea', serpente: 'sea', lula: 'sea', leviata: 'sea', javali: 'beast', onca: 'beast', urso: 'beast', morcegos: 'guard', guardiao: 'guard', pirata: 'pirate', capitao: 'pirate', veleiro: 'ship', bergantim: 'ship' };

export function createFoes(kit, scene, sea, { quality = 'alta', seed = 0, ground = () => 0, hand = () => null, boat = () => null, night = () => 0, depth = null } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const group = new T.Group(); group.name = 'foes';
  scene.add(group);
  const clockT = { t: 0 };
  const surface = (x, z) => sea.height(x, z, clockT.t);
  const fx = createFx(kit, { quality, surface, ground: (x, z) => ground(x, z) });
  group.add(fx.group);
  const shades = createShades(kit, phone ? 90 : 160);
  group.add(shades.mesh);
  const guns = createGuns(kit, fx);
  const hurt = createHurt(kit, scene, { fx, sea, quality, shades, depth });
  const ships = createFoeShips(kit, sea, scene, { quality, seed, fx, guns, hurt });
  const crew = createCrew(kit, { quality, max: phone ? 10 : 16 });
  group.add(crew.group);
  // the herds of the land's foes, made the first time one is drawn
  const herds = new Map();
  function herd(kind) {
    let h = herds.get(kind);
    if (h) return h;
    if (kind === 'guardiao') h = createHerd(kit, guardianParts(kit), 2, { name: 'guardians' });
    else if (kind === 'morcegos') h = createHerd(kit, batParts(kit), 48, { name: 'bats', ink: false });
    else h = quadHerd(kit, kind, 3, { low: phone });
    group.add(h.group); herds.set(kind, h);
    return h;
  }
  // the guardian's eyes: small hot lights in the stone
  const eyeMesh = new T.InstancedMesh(new T.SphereGeometry(0.07, 6, 4), new T.MeshBasicMaterial({ color: '#7ae8ff', fog: true }), 4);
  eyeMesh.frustumCulled = false; eyeMesh.count = 0; eyeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); group.add(eyeMesh);
  let eyesN = 0;
  const em = new T.Matrix4(), ev = new T.Vector3(), eq = new T.Quaternion(), es = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  function eyes(at, yaw, glow, sc) {
    if (glow < 0.05) return;
    for (const sx of [-1, 1]) {
      if (eyesN >= 4) return;
      ev.set(at[0] + Math.cos(yaw) * sx * 0.13 * sc, at[1], at[2] - Math.sin(yaw) * sx * 0.13 * sc);
      es.setScalar(clamp(glow, 0, 1.6) * sc); eq.setFromAxisAngle(up, yaw);
      eyeMesh.setMatrixAt(eyesN++, em.compose(ev, eq, es));
      if (glow > 0.6 && Math.random() < 0.15) fx.puff('glow', ev.x, ev.y, ev.z, { size: 0.35 * glow, col: [0.5, 0.9, 1] });
    }
  }
  const C = { fx, shades, surface, ground: (x, z) => ground(x, z), herd, eyes, night };

  // ---- the foes kept ------------------------------------------------------------------------------------------------
  const live = new Map();
  let lastList = [];
  /** The game's list this frame (or at ten a second): [{ id, kind, x, z, h, act, y?, target?, u?, hp?, miss? }]. */
  function set(list) { lastList = Array.isArray(list) ? list : []; seen(lastList, clockT.t); }
  function seen(list, t) {
    const ids = new Set();
    for (const f of list) {
      if (!f || typeof f.id !== 'string' || !TELLS[f.kind]) continue;
      ids.add(f.id);
      let S = live.get(f.id);
      if (!S) {
        const K = TELLS[f.kind], type = TYPE[f.kind];
        S = { id: f.id, kind: f.kind, K, type, x: f.x, z: f.z, h: f.h ?? 0, tx: f.x, tz: f.z, th: f.h ?? 0, u: 0, act: null, actAt: t, strikeT: null, dieT: null, dieU: 0, fade: 0, hp: 1, seed: hrand(f.id), gone: false, made: null };
        if (type === 'sea') S.made = SEA_MAKERS[f.kind](kit, C, K);
        else if (type === 'beast') S.made = makeBeast(kit, C, K, f.kind);
        else if (f.kind === 'guardiao') S.made = makeGuardian(kit, C, K);
        else if (f.kind === 'morcegos') S.made = makeBats(kit, C, K);
        if (S.made?.group) group.add(S.made.group);
        live.set(f.id, S);
      }
      if (Math.hypot(f.x - S.tx, f.z - S.tz) > 30) { S.x = f.x; S.z = f.z; S.h = f.h ?? S.h; }
      S.tx = f.x; S.tz = f.z; S.th = Number.isFinite(f.h) ? f.h : S.th; S.y = Number.isFinite(f.y) ? f.y : null;
      S.uGiven = Number.isFinite(f.u) ? f.u : null; S.hp = Number.isFinite(f.hp) ? clamp(f.hp, 0, 1) : S.hp;
      S.target = Array.isArray(f.target) ? f.target : null; S.targetR = f.targetR; S.miss = !!f.miss; S.gone = false;
      const act = f.act ?? 'roam';
      if (act !== S.act) {
        if (act === 'strike' && S.strikeT == null) S.strikeT = 0;
        if (act === 'hurt') { S.hurtN = (S.hurtN ?? 0) + 1; S.hurtAt = t; }
        if ((act === 'dying' || act === 'dead') && S.dieT == null) S.dieT = t;
        if (act !== 'dying' && act !== 'dead') { S.dieT = null; S.dieU = 0; }
        S.prevAct = S.act; S.act = act; S.actAt = t;
      }
    }
    for (const S of live.values()) if (!ids.has(S.id)) S.gone = true;
  }
  /** Starts a strike of foe `id` now (as `act: 'strike'`). */
  function strike(id) { const S = live.get(id); if (S && S.strikeT == null) S.strikeT = 0; }

  // ---- each frame ---------------------------------------------------------------------------------------------------
  const sw = { sea: 0, land: 0, ships: 0 };
  function update(t, dt, eye, light = {}) {
    clockT.t = t;
    dt = clamp(dt, 0, 0.1);
    shades.begin();
    for (const h of herds.values()) h.begin();
    eyesN = 0;
    const crewList = [], shipList = [];
    for (const S of [...live.values()]) {
      // fading in, and out once left out of the list (or dead)
      const dead = S.act === 'dead' && (S.dieT == null || t - S.dieT > S.K.die);
      S.fade = clamp(S.fade + (S.gone || dead ? -dt / 0.6 : dt / 0.5), 0, 1);
      if ((S.gone || dead) && S.fade <= 0) { if (S.made?.group) group.remove(S.made.group); S.made?.dispose?.(); live.delete(S.id); continue; }
      // eased toward the reported place (the game's reports come ten times a second)
      const k = 1 - Math.exp(-dt * 7), px = S.x, pz = S.z;
      S.x += (S.tx - S.x) * k; S.z += (S.tz - S.z) * k; S.h += ang(S.th - S.h) * (1 - Math.exp(-dt * 5));
      const v = dt > 0 ? Math.hypot(S.x - px, S.z - pz) / dt : 0;
      S.u = S.uGiven ?? (S.u + (v - S.u) * Math.min(1, dt * 4));
      S.turn = dt > 0 ? ang(S.th - S.h) : 0;
      S.at = t - S.actAt;
      if (S.strikeT != null) { S.strikeT += dt; const K = S.K; if (S.strikeT > K.tell + K.blow + K.recover) { S.strikeT = null; S.burst = false; } }
      const sp = strikePhase(S, S.K); S.strikePh = sp.ph;
      S.dieU = S.dieT != null ? clamp((t - S.dieT) / S.K.die, 0, 1) : 0;
      if (S.act === 'hurt' && t - (S.hurtAt ?? -9) > 0.45) S.act = S.prevAct && S.prevAct !== 'hurt' ? S.prevAct : 'chase';
      if (S.type === 'pirate') {
        const m = /#(\d+)$/.exec(S.id), k2 = m ? +m[1] : 0, role = k2 === 0 ? 'watch' : k2 % 3 === 2 ? 'walk' : 'sit';
        const act = S.act === 'idle' ? (role === 'walk' ? 'idle' : role) : S.act === 'dying' || S.act === 'dead' ? 'dying' : S.act === 'notice' ? 'notice' : 'idle';
        crewList.push({ key: S.id, x: S.x, y: S.y ?? ground(S.x, S.z) ?? 0, z: S.z, yaw: S.h, speed: S.u, act, captain: S.kind === 'capitao', target: S.target, strikeT: S.strikeT, tell: S.K.tell, hurtN: S.hurtN ?? 0, fade: S.fade });
        continue;
      }
      if (S.type === 'ship') { shipList.push(S); continue; }
      S.made?.update(S, t, dt);
    }
    // the ships, their crews and their broadsides
    const sc = ships.update(shipList, t, eye, light.lamps ?? 0, light.L, light.wx, (S, g, k) => {
      const tg = S.target, d = Math.hypot(tg[0] - g.muzzle[0], tg[2] - g.muzzle[2]);
      // a miss falls short or wide by a few metres; a hit lands at the target
      const off = S.miss ? 6 + (k % 3) * 3 : (k - 1) * 0.8;
      const to = [tg[0] + Math.sin(S.h) * off, tg[1], tg[2] + Math.cos(S.h) * off];
      cannonBall(g.muzzle, to, d / SHOT_SPEED.cannon + 0.2 + k * 0.08, !S.miss, true);
    });
    crew.draw(crewList.concat(sc), t, eye);
    for (const h of herds.values()) h.end();
    eyeMesh.count = eyesN; eyeMesh.instanceMatrix.needsUpdate = true; eyeMesh.visible = eyesN > 0;
    shades.end(surface);
    updateShots(t, dt);
    guns.update(t, dt);
    fx.update(t, dt, light);
  }

  // ---- shots and blows ------------------------------------------------------------------------------------------------
  const flying = [];
  const harpG = painted(kit, [[new T.CylinderGeometry(0.022, 0.022, 1.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.3), '#b08458', '#c89a68'], [new T.ConeGeometry(0.06, 0.24, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.4), '#a8b0c4', '#c4ccdc']]);
  const harpMesh = new T.InstancedMesh(harpG, kit.dual({ flat: true }), 8); harpMesh.frustumCulled = false; harpMesh.count = 0; harpMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); harpMesh.castShadow = true;
  kit.outline(harpMesh); group.add(harpMesh);
  const isWater = (x, z) => (ground(x, z) ?? -99) < sea.level - 0.2;
  function landed(to, hit, wood) {
    const y = surface(to[0], to[2]);
    if (hit) {
      if (wood) fx.splinters(to[0], to[1], to[2], 1.2);
      else { fx.puff('flash', to[0], to[1], to[2], { size: 1.2 }); fx.smoke(to[0], to[1], to[2], 0.6); if (isWater(to[0], to[2]) && to[1] < y + 1.5) fx.splash(to[0], y, to[2], 1.2); }
    } else if (isWater(to[0], to[2])) fx.splash(to[0], y, to[2], 1.6);
    else { fx.smoke(to[0], to[1], to[2], 0.8, 'dust'); for (let i = 0; i < 4; i++) fx.chunk('pebble', to[0], to[1] + 0.2, to[2], { life: 2 }); }
  }
  function cannonBall(a, b, eta, hit, wood) { fx.ball(a, b, eta, Math.max(0.5, Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.035), () => landed(b, hit, wood)); return eta; }
  /** A shot or a blow the game shows: { kind, from?, to, hit, gun?, foe?, seat?, wood? } → { eta }. */
  function shot(spec = {}) {
    const kind = spec.kind, to = spec.to;
    if (!Array.isArray(to)) return { eta: 0 };
    let from = Array.isArray(spec.from) ? spec.from : null, gunRef = null;
    const b = boat();
    if (!from && Number.isInteger(spec.gun) && spec.foe == null && b && (kind === 'cannon' || kind === 'harpoonGun')) { const g = guns.fire(b, kind, spec.gun, clockT.t); if (g) { from = g.muzzle; gunRef = { ws: b, kind, i: spec.gun }; } }
    if (!from && spec.foe != null) { const P = ships.poses.get(spec.foe), g = P?.guns?.[spec.gun ?? 0]; if (g) { guns.fire(P.ws, 'cannon', spec.gun ?? 0, clockT.t); from = g.muzzle; } }
    if (!from && spec.seat != null) from = hand(spec.seat);
    if (!from) from = [to[0], to[1] + 1, to[2]];
    const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (kind === 'cannon') return { eta: cannonBall(from, to, d / SHOT_SPEED.cannon + 0.2, !!spec.hit, spec.wood ?? false) };
    if (kind === 'harpoonGun' || kind === 'harpoon') {
      const eta = d / SHOT_SPEED[kind] + 0.1;
      flying.push({ kind, from, to, eta, t: 0, hit: !!spec.hit, gunRef, seat: spec.seat, key: `h${Math.random().toString(36).slice(2, 7)}`, phase: 'out' });
      if (flying.length > 8) flying.shift();
      return { eta };
    }
    // a blow: a short white arc at the point, and a puff where it lands
    const dir = [to[0] - from[0], to[2] - from[2]], l = Math.hypot(...dir) || 1;
    for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 1.6, c = Math.cos(a), s = Math.sin(a); fx.puff('spark', to[0] - (dir[0] * c - dir[1] * s) / l * 0.5, to[1] + 0.3 - i * 0.12, to[2] - (dir[1] * c + dir[0] * s) / l * 0.5, { vx: dir[0] / l, vz: dir[1] / l, size: 0.22, col: [1, 1, 1] }); }
    if (spec.hit) { fx.puff('flash', to[0], to[1], to[2], { size: 0.7, col: [1, 1, 0.9] }); fx.smoke(to[0], to[1], to[2], 0.4, 'dust'); }
    return { eta: 0 };
  }
  const hm = new T.Matrix4(), hq = new T.Quaternion(), hv = new T.Vector3(), hd = new T.Vector3(), hz = new T.Vector3(0, 0, -1), one = new T.Vector3(1, 1, 1);
  function updateShots(t, dt) {
    let n = 0;
    for (let i = flying.length - 1; i >= 0; i--) {
      const F = flying[i];
      F.t += dt;
      // where the line starts now: the gun's muzzle or the thrower's hand, as they move
      const origin = F.gunRef ? guns.info(F.gunRef.ws, F.gunRef.kind, F.gunRef.i)?.muzzle ?? F.from : F.seat != null ? hand(F.seat) ?? F.from : F.from;
      let p, dir;
      if (F.phase === 'out') {
        const u = clamp(F.t / F.eta, 0, 1);
        p = [F.from[0] + (F.to[0] - F.from[0]) * u, F.from[1] + (F.to[1] - F.from[1]) * u + 4 * u * (1 - u) * Math.hypot(F.to[0] - F.from[0], F.to[2] - F.from[2]) * 0.02, F.from[2] + (F.to[2] - F.from[2]) * u];
        dir = [F.to[0] - F.from[0], F.to[1] - F.from[1], F.to[2] - F.from[2]];
        if (u >= 1) { F.phase = 'stuck'; F.t = 0; landed(F.to, F.hit, false); if (!F.hit) F.to = [F.to[0], surface(F.to[0], F.to[2]) - 0.3, F.to[2]]; }
      } else if (F.phase === 'stuck') {
        p = F.to; dir = [F.to[0] - origin[0], F.to[1] - origin[1], F.to[2] - origin[2]];
        if (F.t > (F.hit ? 1.2 : 0.6)) { F.phase = 'back'; F.t = 0; F.backFrom = [...F.to]; }
      } else {
        const u = clamp(F.t / 1.8, 0, 1), e = u * u;
        p = [F.backFrom[0] + (origin[0] - F.backFrom[0]) * e, F.backFrom[1] + (origin[1] - F.backFrom[1]) * e, F.backFrom[2] + (origin[2] - F.backFrom[2]) * e];
        dir = [F.backFrom[0] - origin[0], F.backFrom[1] - origin[1], F.backFrom[2] - origin[2]];
        if (u > 0 && u < 0.5 && isWater(p[0], p[2]) && p[1] < surface(p[0], p[2]) + 0.2 && Math.random() < dt * 10) fx.puff('spray', p[0], p[1], p[2], { vy: 1.5, size: 0.25 });
        if (u >= 1) { if (F.gunRef) guns.reload(F.gunRef.ws, F.gunRef.kind, F.gunRef.i); flying.splice(i, 1); continue; }
      }
      fx.rope(F.key, origin, p, { sag: F.phase === 'out' ? 0.15 : 0.6, r: F.kind === 'harpoon' ? 0.012 : 0.018 });
      hd.set(dir[0], dir[1], dir[2]).normalize(); hq.setFromUnitVectors(hz, hd); hv.set(p[0], p[1], p[2]);
      if (n < 8) harpMesh.setMatrixAt(n++, hm.compose(hv, hq, one));
    }
    harpMesh.count = n; harpMesh.instanceMatrix.needsUpdate = true; harpMesh.visible = n > 0;
    for (const c of harpMesh.children) if (c.userData.ink) { c.count = n; }
  }

  // ---- what the world gives back ---------------------------------------------------------------------------------------
  /** Where foe `id` is drawn: { body, weak, top, r, seen, act } or null. */
  function points(id) {
    const S = live.get(id); if (!S) return null;
    if (S.type === 'pirate') { const P = crew.pointsOf(id); return P ? { body: P.body, weak: P.head, top: [P.head[0], P.head[1] + 0.7, P.head[2]], r: 0.5, seen: true, act: S.act } : null; }
    if (S.type === 'ship') { const P = ships.poses.get(id); if (!P) return null; const y = surface(P.x, P.z); return { body: [P.x, y + 1.5, P.z], weak: [P.x, y + 0.4, P.z], top: [P.x, y + 9, P.z], r: S.kind === 'bergantim' ? 10 : 6, seen: true, act: S.act }; }
    const I = S.made?.info; if (!I) return null;
    return { body: [...I.body], weak: [...I.weak], top: [...I.top], r: I.r, seen: !!I.seen, act: S.act };
  }
  /** The foe a look from `o` along `d` meets within `reach` metres (by its drawn body; under water only down to 3 m). */
  function at(o, d, reach = 60) {
    const l = Math.hypot(d[0], d[1], d[2]) || 1, u = [d[0] / l, d[1] / l, d[2] / l];
    let best = null, bt = reach;
    const test = (id, x, y, z, r) => {
      if (y < surface(x, z) - 3) return;
      const ox = x - o[0], oy = y - o[1], oz = z - o[2], tc = ox * u[0] + oy * u[1] + oz * u[2];
      if (tc < 0 || tc > bt) return;
      const d2 = ox * ox + oy * oy + oz * oz - tc * tc;
      if (d2 <= r * r) { bt = tc; best = id; }
    };
    for (const S of live.values()) {
      if (S.act === 'dying' || S.act === 'dead' || S.fade < 0.5) continue;
      if (S.type === 'pirate') { const P = crew.pointsOf(S.id); if (P) { test(S.id, P.body[0], P.body[1], P.body[2], 0.55); test(S.id, P.head[0], P.head[1], P.head[2], 0.35); } continue; }
      if (S.type === 'ship') { const P = ships.poses.get(S.id); if (P) { const f = [-Math.sin(P.h), -Math.cos(P.h)], r = S.kind === 'bergantim' ? 3.5 : 2.5, y = surface(P.x, P.z) + 1.5; for (let k = -2; k <= 2; k++) test(S.id, P.x + f[0] * k * r, y, P.z + f[1] * k * r, r); } continue; }
      for (const s of S.made?.info?.spheres ?? []) test(S.id, s[0], s[1], s[2], s[3]);
    }
    return best;
  }
  // a stand-in for the outline of what is drawn instanced or skinned: a capsule round it, drawing nothing itself
  const proxyMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const proxy = new T.Mesh(new T.CapsuleGeometry(0.4, 1.0, 4, 8), proxyMat); proxy.name = 'foe-proxy'; proxy.renderOrder = -1;
  group.add(proxy); proxy.visible = false;
  /** What marks.js outlines for foe `id`: its meshes, or the instances of its herd, or a capsule round a pirate. */
  function target(id) {
    const S = live.get(id); if (!S) return null;
    if (S.type === 'ship') { const o = ships.objectOf(id); return o ? { key: `foe:${id}`, parts: [{ object: o }] } : null; }
    if (S.made?.group) return { key: `foe:${id}`, parts: [{ object: S.made.group }] };
    const P = points(id); if (!P) return null;
    proxy.visible = true; proxy.position.set(P.body[0], P.body[1], P.body[2]);
    const r = S.type === 'pirate' ? 1 : Math.max(0.6, P.r);
    proxy.scale.set(r, S.type === 'pirate' ? 1 : r * 0.8, r);
    proxy.updateMatrixWorld();
    return { key: `foe:${id}`, parts: [{ object: proxy }] };
  }

  return {
    group, fx, guns, hurt, ships, crew, set, update, strike, shot, points, at, target, herds,
    /** The two's ship's guns: aim and read. */
    aim(kind, i, tgt) { const b = boat(); if (b) guns.aim(b, kind, i, tgt); },
    gun(kind, i) { const b = boat(); return b ? guns.info(b, kind, i) : null; },
    /** The foes drawn now: Map id → state (for a tool). */
    get live() { return live; },
    get stats() { return { foes: live.size, ...fx.counts }; },
  };
}
