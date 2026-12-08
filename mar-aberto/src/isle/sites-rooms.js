// The rooms for two (puzzles.js): the room itself in the place's own stone (a ruin's cut blocks, a cave's rock, a
// shrine's lacquer, standing stones, a tower's hall), and every part as a thing of its own whose state reads at a glance:
// plates that sink and glow while held, doors that slide into the floor, levers up and down with their signs, mirrors
// that turn on their stands and the beam of light drawn cell by cell as `beamOf` says, the balance's pans that sink and
// rise, the stones with their weight in pips, the signs on the stelae and the dials, the order written in the alcove
// (only for the one who stands in it), and the chest that opens when the room is solved. Parts ease, never snap.
import { activeAt, doorOpen, loadOf, beamOf, solved as solvedNow, inscriptionAt, partOf, GLYPHS } from '../world/puzzles.js';
import { parts, glowSprite } from './places.js';
import { glyphAtlas, drawGlyph } from './sites-art.js';
import { PAL, stoneWall, wallFor, column, rock, terrace, chest, flames, approach, ease, clamp, shade } from './sites-build.js';

const TAU = Math.PI * 2;

// ---- the signs as plaques (one atlas, one plane per sign, shared by every room) -------------------------------------
const PLAQUES = new WeakMap();
function plaques(kit) {
  let P = PLAQUES.get(kit);
  if (P) return P;
  const T = kit.T;
  if (typeof document === 'undefined') { PLAQUES.set(kit, (P = { ok: false })); return P; }
  const tex = new T.CanvasTexture(glyphAtlas({ cell: 128 })); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const lit = new T.CanvasTexture(glyphAtlas({ cell: 128, colour: '#ffd870', lip: 'rgba(255, 250, 220, 0.9)' })); lit.colorSpace = T.SRGBColorSpace;
  const mat = kit.make({ color: '#ffffff', transparent: true }); mat.map = tex; mat.alphaTest = 0.3; mat.depthWrite = true; mat.needsUpdate = true;
  const matLit = new T.MeshBasicMaterial({ map: lit, transparent: true, alphaTest: 0.3, color: new T.Color('#fff0c0') });
  const geos = GLYPHS.map((_, k) => {
    const g = new T.PlaneGeometry(1, 1), uv = g.attributes.uv, u0 = (k % 4) / 4, v0 = 1 - (Math.floor(k / 4) + 1) / 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / 4, v0 + uv.getY(i) / 2);
    g.rotateY(Math.PI);   // faces −z: the way one comes in
    return g;
  });
  P = { ok: true, mat, matLit, geos };
  PLAQUES.set(kit, P);
  return P;
}
/** A sign carved on a face: a plane of `size` facing −z at (x, y, z) in `parent`'s frame. */
function plaque(K, parent, glyph, x, y, z, size, ry = 0) {
  const P = plaques(K.kit);
  if (!P.ok) return null;
  const m = new K.T.Mesh(P.geos[glyph % 8], P.mat);
  m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(size); m.name = 'glyph';
  parent.add(m);
  return m;
}

// ---- the skins: what the room is built of ---------------------------------------------------------------------------
const SKINS = {
  ruin: { h: 3.4, t: 0.7, broken: 0.45, cols: [PAL.stone, PAL.stone2, PAL.stone3], moss: 0.35, pave: PAL.pave, columns: true },
  shrine: { h: 3.0, t: 0.55, broken: 0.15, cols: [PAL.stone, PAL.stone2], moss: 0.2, pave: PAL.pave, lacquer: true },
  tower: { h: 3.4, t: 0.8, broken: 0, cols: [PAL.stone2, PAL.stone3, PAL.stone], moss: 0.1, pave: PAL.pave },
  stones: { h: 3.2, t: 0.9, broken: 0, cols: [PAL.rock, PAL.rock2], moss: 0.4, pave: PAL.earth, megalith: true },
  cave: { h: 3.6, t: 1.4, broken: 0, cols: [PAL.rock, PAL.rock2, PAL.rockD], moss: 0.2, pave: PAL.earthD, rocky: true },
  hold: { h: 3.0, t: 0.5, broken: 0.05, cols: [PAL.hull, PAL.woodD], moss: 0, pave: PAL.woodL, timber: true },
  mine: { h: 3.2, t: 0.9, broken: 0.05, cols: [PAL.rock, PAL.rockD], moss: 0.1, pave: PAL.earthD, rocky: true, timber: true },
};

/** Where a rules point (the place's frame: x right, z ahead) is in three's local frame. */
const L = (p) => [p.x, -p.z];

/**
 * The room of a place's puzzle, built into `K` (the place's kit): its shell in `skin`, its parts, its chest. `fy` the
 * floor's height (a terrace already laid under it, or the ground), `walls`: false when the place draws its own walls
 * round the room (a tower's). Returns { apply(env, dt), plan, chest } (env: { t, puz, solvedAt, eye, lamps }).
 */
export function* buildRoom(K, plan, skinName, fy, { walls = true, tall = 0 } = {}) {
  const { T, site } = K, R = site.r, hw = 0.55 * R, z0 = 0.55 * R, front = -z0, back = z0, skin = SKINS[skinName] ?? SKINS.ruin;
  const H = skin.h + tall;
  // the room's doors in its front wall, by the kind of puzzle (the beam's room and the two signs' rooms divide)
  const cell = plan.grid?.cell ?? 0;
  const divX = plan.kind === 'mirrors' ? 0.5 * cell : 0;
  const doors = plan.kind === 'symbols' ? [[-hw * 0.5 - 0.9, -hw * 0.5 + 0.9], [hw * 0.5 - 0.9, hw * 0.5 + 0.9]]
    : plan.kind === 'mirrors' ? [[-hw * 0.55 - 0.9, -hw * 0.55 + 0.9]] : [[-1.0, 1.0]];
  const gapsFront = doors.map(([a, b]) => [a + hw, b + hw]);
  // ---- the shell
  if (walls) {
    const sides = [[-hw, front, hw, front, gapsFront], [hw, front, hw, back, []], [hw, back, -hw, back, []], [-hw, back, -hw, front, []]];
    for (const [x0, a0, x1, a1, gaps] of sides) {
      if (skin.megalith) megaliths(K, x0, a0, x1, a1, fy, H, gaps);
      else if (skin.rocky) rockWall(K, x0, a0, x1, a1, fy, H, gaps);
      else stoneWall(K, x0, a0, x1, a1, fy - 0.15, H + 0.15, skin.t, { cols: skin.cols, broken: skin.broken, moss: skin.moss, gaps });
      wallFor(K, x0, a0, x1, a1, fy, H, skin.t, gaps);
      yield 'room:wall';
    }
    if (skin.columns) for (const s of [-1, 1]) for (const zz of [front + 2.2, back - 2.2]) if (!(plan.kind === 'symbols' && Math.abs(zz - front) < 3)) column(K, s * (hw - 1.1), zz, fy, H + 0.4, 0.32, { broken: K.rnd() < 0.4 });
    if (skin.lacquer) for (const s of [-1, 1]) { K.S.box(0.34, H + 0.3, 0.34, s * (hw - 0.4), fy, front + 0.4, PAL.lacquer); K.S.box(0.34, H + 0.3, 0.34, s * (hw - 0.4), fy, back - 0.4, PAL.lacquer); }
    // a broken roof: beams across, a few slabs still on them (the light comes in), or the cave's rock overhead
    if (skin.rocky) caveRoof(K, hw, front, back, fy, H);
    else if (!skin.megalith) {
      for (let zz = front + 1.4; zz < back - 0.6; zz += 2.6) if (K.rnd() < 0.7) K.S.box(2 * hw + 0.3, 0.32, 0.4, 0, fy + H - 0.1, zz, skin.lacquer ? PAL.lacquer : PAL.woodD);
      for (let k = 0; k < 3; k++) if (K.rnd() < 0.6) { const zz = front + 1.5 + K.rnd() * (back - front - 3); K.S.box(2.4 + K.rnd() * 2, 0.28, 1.6, (K.rnd() - 0.5) * hw, fy + H + 0.2, zz, skin.cols[1], (K.rnd() - 0.5) * 0.2); }
    }
    yield 'room:shell';
  }
  // two torches inside the door, lit at dusk
  const torches = [];
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.35), z = front + 1.0;
    K.S.box(0.12, 0.5, 0.3, x, fy + 1.7, z, PAL.iron);
    torches.push(flames(K, x - s * 0.1, fy + 2.25, z, 0.32));
  }
  // ---- the parts
  const P = parts(K.kit), sharedGeo = new Map();
  const shared = (key, make) => { let g = sharedGeo.get(key); if (!g) { const B = parts(K.kit); make(B); g = B.geometry(); K.geos.push(g); sharedGeo.set(key, g); } return g; };
  void P;
  const objs = new Map();     // part id → { object, update(env, dt) }
  const add = (id, o) => { objs.set(id, o); K.target(`part:${id}`, o.object); K.group.add(o.object); return o; };
  const thing = (id, type, act, at, o = {}) => K.thing({ kind: 'part', part: id, type, act, at, radius: o.radius ?? 0.7, reach: o.reach ?? 3, name: o.name, target: { site: site.id, part: id }, ...o.extra });

  switch (plan.kind) {
    case 'plates': yield* platesParts(K, plan, fy, hw, front, back, add, thing, shared); break;
    case 'levers': yield* leversParts(K, plan, fy, hw, front, back, add, thing, shared); break;
    case 'mirrors': yield* mirrorsParts(K, plan, fy, hw, front, back, divX, add, thing, shared); break;
    case 'weights': yield* weightsParts(K, plan, fy, hw, front, back, add, thing, shared); break;
    case 'symbols': yield* symbolsParts(K, plan, fy, hw, front, back, add, thing, shared); break;
    default: break;
  }
  // the chest at the room's end
  const [cx, cz] = L(plan.chest);
  const box = chest(K, cx, fy, cz, Math.PI);
  K.group.add(box.object); K.target('chest', box.object);
  K.thing({ kind: 'chest', act: 'open', at: [cx, fy + 0.7, cz], radius: 0.8, reach: 3, name: 'baú', target: { site: site.id, what: 'chest' } });
  K.post(cx, cz, 0.55);
  yield 'room:parts';

  let wasSolved = false;
  return {
    plan, chest: box, torches,
    apply(env, dt) {
      const sol = env.solvedAt !== undefined || solvedNow(plan, env.puz, env.t);
      for (const o of objs.values()) o.update(env, dt, sol);
      box.set(env.taken ? 1 : sol ? 0.12 : 0, { full: !env.taken && sol });
      wasSolved = sol;
      box.update(dt);
      for (const f of torches) { f.set(env.lamps > 0.05 || sol ? 1 : 0.6); f.update(env.ts ?? env.t, env.lamps); }
    },
  };
}

// ---- the shells of the other skins ----------------------------------------------------------------------------------

/** Standing stones along a side, lintels over pairs, a low wall of slabs between them (the beam passes over it). */
function megaliths(K, x0, z0, x1, z1, fy, H, gaps) {
  const { S, rnd } = K, Lg = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / Lg, uz = (z1 - z0) / Lg, ry = Math.atan2(-uz, ux);
  const n = Math.max(2, Math.round(Lg / 2.4));
  const inGap = (a) => gaps.some(([g0, g1]) => a > g0 - 0.6 && a < g1 + 0.6);
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Lg; if (inGap(a)) continue;
    const x = x0 + ux * a, z = z0 + uz * a, h = H * (0.8 + rnd() * 0.35);
    S.box(1.0 + rnd() * 0.3, h, 0.8, x, fy - 0.3, z, rnd() < 0.5 ? PAL.rock : PAL.rock2, ry + (rnd() - 0.5) * 0.15);
    if (rnd() < 0.4) S.box(0.9, 0.12, 0.7, x, fy - 0.3 + h, z, PAL.moss, ry);
  }
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Lg; if (inGap(a)) continue;
    const x = x0 + ux * a, z = z0 + uz * a;
    S.box(Lg / n - 0.9, 0.95, 0.5, x, fy - 0.2, z, PAL.rock2, ry);
    if (rnd() < 0.55) S.box(Lg / n + 1, 0.55, 0.85, x, fy - 0.3 + H * 0.95, z, PAL.rockD, ry + (rnd() - 0.5) * 0.08);
  }
}

/** A wall of heaped rock (a cave's side): big rough rocks along the line, a mouth left open at the gaps. */
function rockWall(K, x0, z0, x1, z1, fy, H, gaps) {
  const Lg = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / Lg, uz = (z1 - z0) / Lg, nx = -uz, nz = ux;
  const inGap = (a) => gaps.some(([g0, g1]) => a > g0 - 0.3 && a < g1 + 0.3);
  for (let a = 0; a <= Lg + 0.01; a += K.phone ? 2.2 : 1.6) {
    if (inGap(a)) continue;
    const x = x0 + ux * a + nx * 0.5, z = z0 + uz * a + nz * 0.5;
    rock(K, x, fy + 0.6, z, 1.5 + K.rnd() * 0.5, { col: PAL.rock2, squash: 1.1 });
    rock(K, x + nx * 0.4, fy + H * 0.7, z + nz * 0.4, 1.3 + K.rnd() * 0.5, { col: PAL.rock, squash: 0.9 });
  }
  // the mouth: two jambs and a lintel of rock over each gap
  for (const [g0, g1] of gaps) {
    for (const a of [g0 - 0.6, g1 + 0.6]) rock(K, x0 + ux * a, fy + 1.4, z0 + uz * a, 1.1, { col: PAL.rockD, squash: 1.6 });
    rock(K, x0 + ux * (g0 + g1) / 2, fy + H - 0.2, z0 + uz * (g0 + g1) / 2, 1.6, { col: PAL.rock2, squash: 0.6 });
  }
}

/** The cave's ceiling: slabs of rock over the room, a gap or two where the light falls in. */
function caveRoof(K, hw, front, back, fy, H) {
  for (let zz = front + 1.2; zz < back; zz += 2.4) for (let xx = -hw + 1.2; xx < hw; xx += 2.6) {
    if (K.rnd() < 0.12) continue;
    rock(K, xx, fy + H + 0.6, zz, 1.9, { col: K.rnd() < 0.5 ? PAL.rock : PAL.rock2, squash: 0.45 });
  }
}

// ---- the parts of each kind -----------------------------------------------------------------------------------------

function* platesParts(K, plan, fy, hw, front, back, add, thing, shared) {
  const { T, S } = K;
  const plateGeo = shared('plate', (B) => { B.box(1.7, 0.16, 1.7, 0, -0.08, 0, PAL.stone2); B.box(1.3, 0.02, 1.3, 0, 0.075, 0, PAL.stoneD); B.box(1.1, 0.03, 1.1, 0, 0.08, 0, PAL.stone); for (const r of [0, Math.PI / 2]) B.box(1.4, 0.035, 0.08, 0, 0.08, 0, PAL.copper, r); });
  const doorGeo = shared('door', (B) => { B.box(1.9, 2.5, 0.4, 0, 0, 0, PAL.stone3); B.box(1.5, 2.1, 0.06, 0, 0.2, -0.2, PAL.stone2); B.box(0.5, 0.5, 0.08, 0, 1.4, -0.23, PAL.copper); });
  const crateGeo = shared('crate', (B) => { B.box(0.95, 0.95, 0.95, 0, 0, 0, PAL.woodL); for (const y of [0.12, 0.8]) B.box(0.99, 0.09, 0.99, 0, y, 0, PAL.woodD); B.box(0.97, 0.97, 0.08, 0, 0, 0, PAL.woodD, Math.PI / 4); });
  const glowMat = new T.MeshBasicMaterial({ color: new T.Color('#7fffe0'), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
  K.mats.push(glowMat);
  const n = plan.parts.filter((p) => p.type === 'plate').length;
  // the cross walls with their doors, one per chamber
  for (let k = 0; k < n; k++) {
    const d = partOf(plan, `d${k}`), [, dz] = L(d);
    stoneWall(K, -hw, dz, hw, dz, fy - 0.15, 3.0, 0.6, { cols: [PAL.stone2, PAL.stone3], broken: 0.1, gaps: [[hw - 1.0, hw + 1.0]], moss: 0.2 });
    K.wall(-hw, dz, -1.0, dz, 0.3, fy - 0.5, fy + 3); K.wall(1.0, dz, hw, dz, 0.3, fy - 0.5, fy + 3);
    yield 'plates:wall';
  }
  for (const p of plan.parts) {
    const [x, z] = L(p);
    if (p.type === 'plate') {
      const object = new T.Group(); object.position.set(x, fy, z);
      const m = K.meshOf(plateGeo, `plate-${p.id}`); object.add(m);
      const ring = new T.Mesh(new T.RingGeometry(0.62, 0.78, 24).rotateX(-Math.PI / 2), glowMat.clone()); ring.position.y = 0.1; object.add(ring);
      K.geos.push(ring.geometry); K.mats.push(ring.material);
      let k = 0;
      add(p.id, { object, update(env, dt) { k = approach(k, activeAt(plan, env.puz, p.id, env.t) ? 1 : 0, dt, 6); m.position.y = -0.07 * ease(k); ring.material.opacity = 0.75 * ease(k); } });
      thing(p.id, 'plate', 'stand', [x, fy + 0.2, z], { radius: 1.0, reach: 3.5, name: 'placa de pedra' });
    } else if (p.type === 'door') {
      const object = new T.Group(); object.position.set(x, fy, z);
      const m = K.meshOf(doorGeo, `door-${p.id}`); object.add(m);
      const st = { k: 0 };
      K.wall(x - 1.0, z, x + 1.0, z, 0.25, fy - 0.5, fy + 3, () => st.k < 0.55);
      add(p.id, { object, update(env, dt) { st.k = approach(st.k, doorOpen(plan, env.puz, p.id, env.t) ? 1 : 0, dt, 2.4); m.position.y = -2.45 * ease(st.k); m.visible = st.k < 0.995; } });
      thing(p.id, 'door', null, [x, fy + 1.6, z], { radius: 1.0, reach: 5, name: 'porta de pedra' });
    } else if (p.type === 'crate') {
      const object = new T.Group(); object.position.set(x, fy, z);
      object.add(K.meshOf(crateGeo, `crate-${p.id}`));
      const home = [x, z], cur = [x, z], plate = plan.parts.find((q) => q.type === 'plate' && q.ch === p.ch);
      add(p.id, {
        object, update(env, dt) {
          const on = env.puz.parts[p.id]?.on, to = on ? L(partOf(plan, on)) : home;
          cur[0] = approach(cur[0], to[0], dt, 2.5); cur[1] = approach(cur[1], to[1], dt, 2.5);
          object.position.set(cur[0], fy, cur[1]);
          const it = K.things.find((t) => t.part === p.id); if (it) { it.at = [cur[0], fy + 0.95, cur[1]]; it.extra = { to: on ? null : plate?.id ?? null }; it.to = on ? null : plate?.id ?? null; }
        },
      });
      thing(p.id, 'crate', 'push', [x, fy + 0.95, z], { radius: 0.75, reach: 3, name: 'caixa pesada', extra: { to: plate?.id ?? null } });
    }
  }
  void S;
  yield 'plates:parts';
}

function* leversParts(K, plan, fy, hw, front, back, add, thing, shared) {
  const { T } = K;
  const baseGeo = shared('leverBase', (B) => { B.box(0.7, 0.95, 0.5, 0, 0, 0, PAL.stone2); B.box(0.78, 0.12, 0.58, 0, 0.95, 0, PAL.stone3); B.box(0.12, 0.05, 0.4, 0, 1.06, 0, PAL.stoneD); });
  const armGeo = shared('leverArm', (B) => { B.cyl(0.05, 0.06, 1.0, 7, 0, 0, 0, PAL.bronze); B.add(new T.SphereGeometry(0.11, 8, 6), B.m4(0, 1.02, 0), PAL.bronze); B.add(new T.CylinderGeometry(0.09, 0.09, 0.2, 8), B.m4(0, 0, 0, 0, 0, Math.PI / 2), PAL.iron); });
  // the alcove where the order is written: a nook in the back corner, one person wide
  const ins = partOf(plan, 'ins'), [ix, iz] = L(ins), aw = Math.min(3.2, hw * 0.75), ad = Math.min(3.0, (back - front) * 0.35);
  const ax = hw - aw, az = back - ad;
  stoneWall(K, ax, back, ax, az, fy - 0.15, 3.0, 0.5, { cols: [PAL.stone2, PAL.stone3], broken: 0.05, moss: 0.1 });
  stoneWall(K, ax, az, hw, az, fy - 0.15, 3.0, 0.5, { cols: [PAL.stone2, PAL.stone3], broken: 0.05, gaps: [[aw * 0.5 - 0.5, aw * 0.5 + 0.5]], moss: 0.1 });
  K.wall(ax, back, ax, az, 0.25, fy - 0.5, fy + 3); K.wall(ax, az, ax + aw * 0.5 - 0.5, az, 0.25, fy - 0.5, fy + 3); K.wall(ax + aw * 0.5 + 0.5, az, hw, az, 0.25, fy - 0.5, fy + 3);
  // the tablet on the alcove's back wall: worn and blank, or the order written for the one standing there
  const tab = new T.Group(); tab.position.set(ix, fy + 1.55, back - 0.4);
  const TB = parts(K.kit); TB.box(1.6, 1.1, 0.16, 0, -0.55, 0, PAL.stone); TB.box(1.75, 0.12, 0.22, 0, 0.55, 0, PAL.stone3);
  tab.add(K.mesh(TB, 'tablet'));
  let face = null, faceTex = null;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 340;
    const c = cv.getContext('2d'); c.clearRect(0, 0, 512, 340);
    const seq = plan.seq.map((id) => partOf(plan, id).glyph), n = seq.length, cols = Math.min(n, 3), rows = Math.ceil(n / cols), cw = 512 / cols, rh = 320 / rows;
    seq.forEach((g, i) => {
      const x = (i % cols + 0.5) * cw, y = 10 + (Math.floor(i / cols) + 0.5) * rh, s = Math.min(cw, rh) * 0.32;
      c.strokeStyle = 'rgba(255, 245, 220, 0.6)'; drawGlyph(c, g, x + 2, y + 3, s, { width: 0.15 });
      c.strokeStyle = '#3a2c44'; drawGlyph(c, g, x, y, s, { width: 0.14 });
      c.fillStyle = '#3a2c44'; c.font = '700 40px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), x - s * 1.45, y - s * 0.8);
    });
    faceTex = new T.CanvasTexture(cv); faceTex.colorSpace = T.SRGBColorSpace; K.textures.push(faceTex);
    const fm = K.kit.make({ color: '#ffffff', transparent: true }); fm.map = faceTex; fm.alphaTest = 0.3; fm.needsUpdate = true; K.mats.push(fm);
    face = new T.Mesh(new T.PlaneGeometry(1.45, 0.96).rotateY(Math.PI), fm); face.position.set(0, -0.55, -0.09); face.visible = false; tab.add(face); K.geos.push(face.geometry);
  }
  add('ins', { object: tab, update(env) { if (face) face.visible = !!(env.eye && inscriptionAt(plan, K.site, [env.eye[0], env.eye[2]])); } });
  thing('ins', 'inscription', null, [ix, fy + 1.5, back - 0.5], { radius: 0.9, reach: 3.5, name: 'inscrição' });
  yield 'levers:alcove';
  // the levers in their row, each with its sign on the base
  const flash = { k: 0, fails: null };
  for (const p of plan.parts) {
    if (p.type !== 'lever') continue;
    const [x, z] = L(p), object = new T.Group(); object.position.set(x, fy, z);
    object.add(K.meshOf(baseGeo, `lever-${p.id}`));
    const pivot = new T.Group(); pivot.position.set(0, 1.0, 0); object.add(pivot);
    const arm = K.meshOf(armGeo, `arm-${p.id}`); pivot.add(arm);
    plaque(K, object, p.glyph, 0, 0.55, -0.26, 0.48);
    const red = glowSprite(T, '#ff5a40', 1.0, 0); red.position.set(0, 1.3, 0); object.add(red); K.glows.push(red);
    K.post(x, z, 0.4);
    let a = 0;
    add(p.id, {
      object, update(env, dt) {
        const down = !!env.puz.down?.[p.id];
        a = approach(a, down ? 1 : 0, dt, 5);
        pivot.rotation.x = -0.75 + 1.5 * ease(a);
        red.material.opacity = flash.k * 0.7;
      },
    });
    thing(p.id, 'lever', 'pull', [x, fy + 1.4, z], { radius: 0.6, reach: 2.6, name: `alavanca · ${GLYPHS[p.glyph]}` });
  }
  // a wrong pull: the levers' signs flash red a moment
  add('flash', { object: new T.Group(), update(env, dt) { const f = env.puz.fails ?? 0; if (flash.fails !== null && f > flash.fails) flash.k = 1; flash.fails = f; flash.k = Math.max(0, flash.k - dt * 1.2); } });
  yield 'levers:parts';
}

function* mirrorsParts(K, plan, fy, hw, front, back, divX, add, thing, shared) {
  const { T } = K, { cols, rows, cell } = plan.grid, BEAM = fy + 1.15;
  const cellAt = (c, r) => { const x = (c - (cols - 1) / 2) * cell, v = (r + 0.5) * cell + 0.5; return [x, v - 0.55 * K.site.r]; };
  // the wall between the two halves: a slit at the beam's height runs along it, a passage at its far end
  const endZ = cellAt(0, rows - 1)[1] + cell * 0.5 + 0.2;
  stoneWall(K, divX, front, divX, endZ, fy - 0.15, 0.95, 0.45, { cols: [PAL.stone2, PAL.stone3], broken: 0, moss: 0, course: 0.48 });
  stoneWall(K, divX, front, divX, endZ, fy + 1.45, 1.6, 0.45, { cols: [PAL.stone2, PAL.stone3], broken: 0.25, moss: 0.2, course: 0.5 });
  for (let r = 0; r <= rows; r++) { const z = cellAt(0, r)[1] - cell * 0.5; K.S.box(0.5, 0.6, 0.5, divX, fy + 0.9, z, PAL.stone3); }
  K.wall(divX, front, divX, endZ, 0.25, fy - 0.5, fy + 3);
  // the floor drawn as a grid of the cells, so the beam's way reads
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const [x, z] = cellAt(c, r); K.S.box(cell - 0.12, 0.03, cell - 0.12, x, fy - 0.01, z, (c + r) % 2 ? PAL.stone : PAL.stone2); }
  yield 'mirrors:wall';
  const standGeo = shared('mirrorStand', (B) => { B.box(0.6, 0.18, 0.6, 0, 0, 0, PAL.stone3); B.cyl(0.07, 0.09, 0.85, 7, 0, 0.18, 0, PAL.bronze); });
  const headGeo = shared('mirrorHead', (B) => {
    B.add(new T.TorusGeometry(0.42, 0.06, 6, 20), B.m4(0, 0, 0), PAL.bronze);
    B.add(new T.CylinderGeometry(0.4, 0.4, 0.04, 20).rotateX(Math.PI / 2), B.m4(0, 0, 0), [['#cfe6ff', '#e8f6ff'][0], '#e8f6ff']);
    B.box(0.1, 0.25, 0.1, 0, -0.62, 0, PAL.bronze);
  });
  // the source (a crystal in a sunlit niche) and the target (a dark stone that wakes)
  const src = partOf(plan, 'src'), tgt = partOf(plan, 'tgt');
  {
    const [x, z] = L(src), B = parts(K.kit);
    B.box(0.7, 0.95, 0.7, 0, 0, 0, PAL.stone3); B.add(new T.OctahedronGeometry(0.22, 0), B.m4(0, 1.15, 0, 0, 0, 0, 1, 1.5, 1), [['#fff3b0', '#ffffff'][0], '#fffbd8']);
    const object = new T.Group(); object.position.set(x, fy, z); object.add(K.mesh(B, 'source'));
    const g = glowSprite(T, '#fff2a0', 1.6, 0.8); g.position.set(0, 1.15, 0); object.add(g); K.glows.push(g);
    K.post(x, z, 0.45);
    add('src', { object, update(env) { g.material.opacity = 0.65 + 0.2 * Math.sin((env.ts ?? env.t) * 3); } });
    thing('src', 'source', null, [x, fy + 1.15, z], { radius: 0.6, reach: 4, name: 'cristal de luz' });
  }
  let tgtGlow = null, tgtK = 0;
  {
    const [x, z] = L(tgt), B = parts(K.kit);
    B.box(0.8, 0.8, 0.8, 0, 0, 0, PAL.stone3); B.add(new T.IcosahedronGeometry(0.36, 1), B.m4(0, 1.15, 0), PAL.black);
    const object = new T.Group(); object.position.set(x, fy, z); object.add(K.mesh(B, 'target'));
    tgtGlow = glowSprite(T, '#ffd060', 3.2, 0); tgtGlow.position.set(0, 1.15, 0); object.add(tgtGlow); K.glows.push(tgtGlow);
    const core = new T.Mesh(new T.IcosahedronGeometry(0.37, 1), new T.MeshBasicMaterial({ color: new T.Color('#ffd870'), transparent: true, opacity: 0 })); core.position.y = 1.15; object.add(core); K.geos.push(core.geometry); K.mats.push(core.material);
    K.post(x, z, 0.5);
    add('tgt', { object, update(env, dt, sol) { const hit = sol || beamOf(plan, env.puz).hit; tgtK = approach(tgtK, hit ? 1 : 0, dt, 3); tgtGlow.material.opacity = 0.85 * tgtK; core.material.opacity = 0.9 * tgtK; } });
    thing('tgt', 'target', null, [x, fy + 1.15, z], { radius: 0.6, reach: 4, name: 'pedra escura' });
  }
  // the mirrors on their stands: '/' (0) and '\' (1), turning between
  for (const p of plan.parts) {
    if (p.type !== 'mirror') continue;
    const [x, z] = L(p), object = new T.Group(); object.position.set(x, fy, z);
    object.add(K.meshOf(standGeo, `stand-${p.id}`));
    const head = new T.Group(); head.position.set(0, 1.15, 0); object.add(head);
    head.add(K.meshOf(headGeo, `mirror-${p.id}`));
    K.post(x, z, 0.35);
    let a = null;
    add(p.id, {
      object, update(env, dt) {
        const want = (env.puz.parts[p.id] ?? 0) === 0 ? Math.PI / 4 : -Math.PI / 4;
        a = a === null ? want : approach(a, want, dt, 4);
        head.rotation.y = a;
      },
    });
    thing(p.id, 'mirror', 'turn', [x, fy + 1.2, z], { radius: 0.65, reach: 2.6, name: 'espelho' });
  }
  yield 'mirrors:parts';
  // the beam: a bright core and a soft sheath along the cells it crosses, redrawn when its way changes
  const core = new T.MeshBasicMaterial({ color: new T.Color('#fff6c8'), transparent: true, opacity: 0.95, depthWrite: false });
  const sheath = new T.MeshBasicMaterial({ color: new T.Color('#ffd25a'), transparent: true, opacity: 0.28, depthWrite: false, blending: T.AdditiveBlending });
  K.mats.push(core, sheath);
  const beamGroup = new T.Group(); beamGroup.name = 'beam'; K.group.add(beamGroup);
  let sig = '', segs = [];
  const unitCyl = new T.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2); K.geos.push(unitCyl);
  const draw = (path, hit) => {
    for (const m of segs) beamGroup.remove(m);
    segs = [];
    const pts = path.map(([c, r]) => cellAt(c, r));
    // past the last cell when it leaves the grid: the light runs on to the wall and stops there
    if (!hit && path.length >= 2) { const a = pts[pts.length - 2], b = pts[pts.length - 1]; pts.push([b[0] + (b[0] - a[0]) * 0.5, b[1] + (b[1] - a[1]) * 0.5]); }
    else if (!hit && path.length === 1) { pts.push([pts[0][0] + cell * 0.5, pts[0][1]]); }
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 1e-3) continue;
      for (const [mat, r] of [[core, 0.045], [sheath, 0.16]]) {
        const m = new T.Mesh(unitCyl, mat);
        m.position.set((x0 + x1) / 2, BEAM, (z0 + z1) / 2); m.scale.set(r, r, len + r);
        m.rotation.set(0, Math.atan2(x1 - x0, z1 - z0), 0);
        beamGroup.add(m); segs.push(m);
      }
    }
  };
  add('beam', {
    object: beamGroup, update(env) {
      const b = beamOf(plan, env.puz), s = `${b.path.join(';')}|${b.hit}`;
      if (s !== sig) { sig = s; draw(b.path, b.hit); }
      const k = 0.85 + 0.15 * Math.sin((env.ts ?? env.t) * 5);
      core.opacity = 0.95 * k; sheath.opacity = 0.22 + 0.1 * k;
    },
  });
}

function* weightsParts(K, plan, fy, hw, front, back, add, thing, shared) {
  const { T } = K;
  const pa = partOf(plan, 'pa'), pb = partOf(plan, 'pb'), [ax, az] = L(pa), [bx, bz] = L(pb), mx = (ax + bx) / 2, mz = (az + bz) / 2, span = Math.hypot(bx - ax, bz - az) / 2;
  const TOP = fy + 3.6, ry = Math.atan2(-(bz - az), bx - ax);
  // the pillar and the great beam on its pivot
  K.S.box(0.9, 3.6, 0.9, mx, fy, mz, PAL.stone3); K.S.box(1.2, 0.3, 1.2, mx, fy, mz, PAL.stoneD);
  K.post(mx, mz, 0.6);
  const beam = new T.Group(); beam.position.set(mx, TOP, mz); beam.rotation.y = ry; K.group.add(beam);
  const BB = parts(K.kit); BB.box(span * 2 + 0.6, 0.3, 0.3, 0, -0.15, 0, PAL.bronze); BB.add(new T.CylinderGeometry(0.22, 0.22, 0.5, 10), BB.m4(0, 0, 0, 0, Math.PI / 2), PAL.iron);
  beam.add(K.mesh(BB, 'balance'));
  const panGeo = shared('pan', (B) => { B.cyl(1.3, 1.25, 0.2, K.phone ? 12 : 20, 0, -0.2, 0, PAL.bronze); B.cyl(1.12, 1.12, 0.03, K.phone ? 12 : 20, 0, -0.01, 0, PAL.stone); });
  const chainGeo = shared('chain', (B) => { for (const a of [0, 2.1, 4.2]) B.cyl(0.025, 0.025, 1, 4, Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15, PAL.iron); });
  const pans = {};
  for (const [p, x, z] of [[pa, ax, az], [pb, bx, bz]]) {
    const object = new T.Group(); object.position.set(x, fy, z);
    object.add(K.meshOf(panGeo, `pan-${p.id}`));
    const chains = K.meshOf(chainGeo, `chains-${p.id}`, { ink: false }); object.add(chains);
    pans[p.id] = { object, chains, y: 0 };
    add(p.id, { object, update() {} });
  }
  // the fixed load on the first pan: a heap of stones
  for (let k = 0; k < Math.min(9, Math.ceil(plan.load / 2)); k++) {
    const B = parts(K.kit), a = k * 2.4, r = k ? 0.6 : 0; B.add(new T.DodecahedronGeometry(0.28, 0), B.m4(Math.cos(a) * r, 0.22 + (k > 5 ? 0.35 : 0), Math.sin(a) * r, a, 0.3, 0, 1, 0.7, 1), PAL.stoneD);
    pans.pa.object.add(K.mesh(B, 'load'));
  }
  // the slab over the chest, which rises when the pans are even
  const [cx, cz] = L(plan.chest), slab = new T.Group(); slab.position.set(cx, fy, cz); K.group.add(slab);
  const SB = parts(K.kit); SB.box(1.6, 0.25, 1.2, 0, 0, 0, PAL.stone3); SB.box(0.4, 0.05, 0.4, 0, 0.25, 0, PAL.copper);
  slab.add(K.mesh(SB, 'slab'));
  // the stones on their shelf, each carved with its weight in pips
  const shelfZ = L(plan.parts.find((p) => p.type === 'stone'))[1];
  K.S.box(2 * hw - 1.2, 0.7, 0.9, 0, fy, shelfZ + 0.2, PAL.stone2);
  const stones = plan.parts.filter((p) => p.type === 'stone');
  const homes = new Map();
  for (const p of stones) {
    const [x, z] = L(p), s = 0.22 + 0.05 * p.w, B = parts(K.kit);
    B.add(new T.DodecahedronGeometry(s, 0), B.m4(0, s * 0.75, 0, 0.4, 0, 0, 1.15, 0.8, 1), PAL.stone3);
    for (let k = 0; k < p.w; k++) { const a = (k / p.w) * TAU; B.add(new T.SphereGeometry(0.045, 5, 3), B.m4(Math.cos(a) * s * 0.45, s * 1.45, Math.sin(a) * s * 0.45), PAL.gold); }
    const object = new T.Group(); object.position.set(x, fy + 0.7, z); object.add(K.mesh(B, `stone-${p.id}`));
    homes.set(p.id, [x, fy + 0.7, z]);
    const cur = [x, fy + 0.7, z];
    const onIdx = stones.indexOf(p);
    add(p.id, {
      object, update(env, dt) {
        const on = env.puz.parts[p.id]?.on === 'pb';
        const a = (onIdx / stones.length) * TAU, to = on ? [bx + Math.cos(a) * 0.7, fy + pans.pb.y + 0.02, bz + Math.sin(a) * 0.7] : homes.get(p.id);
        const far = Math.hypot(to[0] - cur[0], to[2] - cur[2]);
        for (let i = 0; i < 3; i++) cur[i] = approach(cur[i], to[i], dt, 3.2);
        object.position.set(cur[0], cur[1] + Math.min(0.6, far * 0.3), cur[2]);
        const it = K.things.find((t) => t.part === p.id); if (it) { it.at = [cur[0], cur[1] + 0.5, cur[2]]; it.to = on ? null : 'pb'; }
      },
    });
    thing(p.id, 'stone', 'put', [x, fy + 1.2, z], { radius: 0.45, reach: 2.6, name: `pedra · ${p.w}`, extra: { to: 'pb', w: p.w } });
  }
  thing('pb', 'pan', 'stand', [bx, fy + 0.25, bz], { radius: 1.1, reach: 3.2, name: 'prato da balança' });
  thing('pa', 'pan', null, [ax, fy + 0.6, az], { radius: 1.1, reach: 4, name: `prato carregado · ${plan.load}` });
  // the pb pan is a floor one stands on, as low as it has sunk
  K.floor(bx, bz, 0, 1, 1.1, 1.1, fy + 0.0, fy + 0.0, () => pans.pb.y);
  let tilt = 0, slabK = 0;
  add('balance', {
    object: new T.Group(), update(env, dt, sol) {
      const load = loadOf(plan, env.puz, env.t), d = sol ? 0 : clamp((load - plan.load) / Math.max(4, plan.load), -1, 1);
      tilt = approach(tilt, d, dt, 2);
      beam.rotation.z = tilt * 0.12;
      const dy = Math.sin(tilt * 0.12) * span;
      pans.pb.y = -dy * 0.6; pans.pa.y = dy * 0.6;
      for (const k of ['pa', 'pb']) { const P2 = pans[k]; P2.object.position.y = fy + P2.y; const top = TOP - (fy + P2.y) + (k === 'pa' ? -dy : dy) * 0.4; P2.chains.scale.set(1, top, 1); }
      slabK = approach(slabK, sol || load === plan.load ? 1 : 0, dt, 1.5);
      slab.position.y = fy + 1.1 * ease(slabK); slab.rotation.x = -0.5 * ease(slabK); slab.position.z = cz + 0.5 * ease(slabK);
    },
  });
  yield 'weights:parts';
}

function* symbolsParts(K, plan, fy, hw, front, back, add, thing, shared) {
  const { T } = K;
  // the wall between the two rooms, open at the far end
  stoneWall(K, 0, front, 0, back - 2.4, fy - 0.15, 3.2, 0.55, { cols: [PAL.stone2, PAL.stone3], broken: 0.1, moss: 0.2 });
  K.wall(0, front, 0, back - 2.4, 0.3, fy - 0.5, fy + 3.2);
  const steleGeo = shared('stele', (B) => { B.box(1.0, 1.7, 0.3, 0, 0, 0, PAL.stone); B.box(1.15, 0.18, 0.4, 0, 0, 0, PAL.stone3); B.box(0.86, 0.22, 0.28, 0, 1.7, 0, PAL.stone2); B.box(0.5, 0.16, 0.26, 0, 1.92, 0, PAL.stone3); });
  const pedGeo = shared('pedestal', (B) => { B.box(0.7, 0.75, 0.7, 0, 0, 0, PAL.stone3); B.cyl(0.08, 0.08, 0.3, 6, 0, 0.75, 0, PAL.iron); });
  const drumGeo = shared('drum', (B) => { B.add(new T.CylinderGeometry(0.42, 0.42, 0.62, 6), B.m4(0, 0.31, 0, Math.PI / 6), PAL.stone2); B.cyl(0.46, 0.46, 0.06, 6, 0, 0.62, 0, PAL.bronze); B.cyl(0.46, 0.46, 0.06, 6, 0, -0.03, 0, PAL.bronze); });
  const apo = 0.42 * Math.cos(Math.PI / 6) + 0.012;
  for (const p of plan.parts) {
    const [x, z] = L(p);
    if (p.type === 'display') {
      const object = new T.Group(); object.position.set(x, fy, z);
      object.add(K.meshOf(steleGeo, `stele-${p.id}`));
      plaque(K, object, p.sym, 0, 1.05, -0.165, 0.7);
      K.post(x, z, 0.5);
      add(p.id, { object, update() {} });
      thing(p.id, 'display', null, [x, fy + 1.2, z], { radius: 0.6, reach: 4, name: `sinal gravado · ${GLYPHS[p.sym]}` });
    } else if (p.type === 'dial') {
      const object = new T.Group(); object.position.set(x, fy, z);
      object.add(K.meshOf(pedGeo, `ped-${p.id}`));
      const drum = new T.Group(); drum.position.y = 0.95; object.add(drum);
      drum.add(K.meshOf(drumGeo, `drum-${p.id}`));
      for (let k = 0; k < plan.symbols; k++) {
        const f = new T.Group(); f.rotation.y = k * TAU / plan.symbols; drum.add(f);
        plaque(K, f, k, 0, 0.31, -apo, 0.42);
      }
      const pointer = parts(K.kit); pointer.add(new T.ConeGeometry(0.07, 0.16, 4), pointer.m4(0, 1.72, -0.5, 0, Math.PI, 0), PAL.gold);
      object.add(K.mesh(pointer, 'pointer'));
      const right = glowSprite(T, '#9affd0', 1.1, 0); right.position.set(0, 1.3, -0.5); object.add(right); K.glows.push(right);
      K.post(x, z, 0.45);
      let a = null, ok = 0;
      add(p.id, {
        object, update(env, dt) {
          const v = env.puz.parts[p.id] ?? 0, want = -v * TAU / plan.symbols;
          if (a === null) a = want;
          // the short way round to the new face
          let d = want - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
          a = a + d * (1 - Math.exp(-dt * 5));
          drum.rotation.y = a;
          ok = approach(ok, v === p.target ? 1 : 0, dt, 3); right.material.opacity = 0.5 * ok;
        },
      });
      thing(p.id, 'dial', 'turn', [x, fy + 1.25, z], { radius: 0.6, reach: 2.6, name: 'disco de sinais', extra: { room: p.room } });
    }
  }
  yield 'symbols:parts';
}
