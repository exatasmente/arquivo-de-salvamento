// Each kind of place, built in the world's look on the ground its land has: a ruin on its terrace with arches, columns
// and a room; a cave's mouth in a heap of rock; a wreck broken on the beach or lying in the shallows; a stone tower and a
// wooden lookout one climbs by their stairs; standing stones; a shrine; a spring with running water; an old camp; a
// castaway's shelter and signal fire; a pirate camp; a beast's lair; a cairn where treasure lies; a bottle in the sand.
// Variety comes from the place's id (no two the same). Every builder is a generator (it yields between pieces, so a place
// is built over frames) and returns what the place does each frame and how it looks when done.
import { puzzleOf } from '../world/puzzles.js';
import { createAvatar } from './avatar.js';
import { parts, glowSprite, createFlag } from './places.js';
import { buildRoom } from './sites-rooms.js';
import { dungeonOf, FLAVOR_SKIN, buildDungeon } from './sites-dungeon.js';
import { drawGlyph } from './sites-art.js';
import {
  placeKit, finishStatic, PAL, shade, stoneWall, wallFor, column, arch, rock, terrace, pole, sheetQuad, crate, barrel, bone,
  chest, flames, approach, ease, clamp,
} from './sites-build.js';

const TAU = Math.PI * 2;

/** What a sign stands on and says (sites.js puts the writing on it once the place is seen). */
function signPost(K, x, z, { stone = false, ry = 0 } = {}) {
  const y = K.gy(x, z), { S } = K;
  if (stone) {
    S.box(1.5, 0.95, 0.4, x, y - 0.2, z, PAL.stone2, ry); S.box(1.6, 0.18, 0.5, x, y + 0.72, z, PAL.stone3, ry);
    K.post(x, z, 0.6);
    return { pos: [x, y + 0.36, z], ry: ry + Math.PI, w: 1.25, h: 0.62, stone: true };
  }
  for (const s of [-0.6, 0.6]) S.box(0.14, 1.55, 0.14, x + Math.cos(ry) * s, y - 0.3, z - Math.sin(ry) * s, PAL.woodD, ry + s * 0.05);
  S.box(1.42, 0.5, 0.08, x, y + 0.82, z + Math.sin(ry) * 0 + 0.05, PAL.wood, ry + 0.04);
  K.post(x, z, 0.45);
  return { pos: [x, y + 1.07, z - 0.0], ry: ry + Math.PI, w: 1.25, h: 0.42, stone: false, tilt: 0.04 };
}

/** The place, built: a generator giving the record sites.js keeps. */
export function* buildPlace(kit, site, { quality = 'alta' } = {}) {
  const K = placeKit(kit, site, { quality });
  const plan = site.puzzle ? puzzleOf(site) : null;
  const dungeon = plan ? dungeonOf(site) : null;
  const fn = KINDS[site.kind] ?? KINDS.camp;
  const rec = (yield* fn(K, site, plan, dungeon)) ?? {};
  yield 'site:kind';
  finishStatic(K);
  return {
    site, plan, dungeon: dungeon != null, group: K.group, floors: K.floors, walls: K.walls, slows: K.slows, circles: K.circles, things: K.things, targets: K.targets,
    lights: K.lights, glows: K.glows, sign: rec.sign ?? null, room: rec.room ?? null, top: rec.top ?? null, fy: rec.fy ?? site.y,
    smoke: rec.smoke ?? null, clearR: rec.clearR ?? site.r, farKind: rec.far ?? null, farH: rec.farH ?? 0,
    apply: rec.apply ?? (() => {}),
    dispose() {
      for (const g of K.geos) g.dispose();
      for (const m of K.mats) m.dispose();
      for (const t of K.textures) t.dispose();
      for (const g of K.glows) g.material.dispose();
      for (const d of K.disposers) d();
      K.group.removeFromParent();
    },
  };
}

/** The room or the chest of a place that has a puzzle (or only its chest), at floor fy. */
function* roomOrChest(K, plan, skin, fy, opts = {}) {
  if (plan) return yield* buildRoom(K, plan, skin, fy, opts);
  // no puzzle: the chest stands in the middle, against the back
  const box = chest(K, 0, fy, 0.55 * K.site.r - 1.4, Math.PI);
  K.group.add(box.object); K.target('chest', box.object); K.post(0, 0.55 * K.site.r - 1.4, 0.55);
  K.thing({ kind: 'chest', act: 'open', at: [0, fy + 0.7, 0.55 * K.site.r - 1.4], radius: 0.8, reach: 3, name: 'baú', target: { site: K.site.id, what: 'chest' } });
  return { plan: null, chest: box, apply(env, dt) { box.set(env.taken ? 1 : 0, { full: false }); box.update(dt); } };
}

/**
 * A dungeon-shaped place: the same site, drawn as a chain of chambers (the front chambers by `buildDungeon`, the
 * rules' puzzle room at the end by `buildRoom`), all terraced to one floor and reached by the terrace's stair at the
 * mouth. The exterior is a light dressing of the kind: rocks for a cavern, columns for a crypt, timber for a hold.
 */
function* dungeonPlace(K, site, plan, dungeon) {
  const { rnd, S } = K;
  const skin = FLAVOR_SKIN[dungeon.flavor];
  const hw = dungeon.hw, half = dungeon.half, frontTz = -dungeon.entrance.z, backTz = half;
  const [, hi] = K.groundRange(-hw - 0.6, frontTz - 0.6, hw + 0.6, backTz + 0.6);
  const fy = hi + 0.2;
  const dress = {
    cavern: { pave: PAL.earthD, side: PAL.rock2, tiles: false, far: 'mound', farH: 5 },
    crypt: { pave: PAL.pave, side: PAL.stone2, tiles: true, far: 'ruin', farH: 4 },
    hold: { pave: PAL.woodL, side: PAL.woodD, tiles: false, far: 'hull', farH: 3 },
    mine: { pave: PAL.earthD, side: PAL.rock, tiles: false, far: 'mound', farH: 5 },
  }[dungeon.flavor];
  terrace(K, -hw - 0.6, frontTz - 0.6, hw + 0.6, backTz + 0.6, fy, { pave: dress.pave, side: dress.side, paveTiles: dress.tiles, sx0: -1.5, sx1: 1.5 });
  yield 'dungeon:terrace';
  const front = yield* buildDungeon(K, dungeon, fy);
  const room = yield* buildRoom(K, plan, skin, fy);
  yield 'dungeon:depth';
  // the kind's light exterior over the chain
  if (dungeon.flavor === 'cavern' || dungeon.flavor === 'mine') {
    for (let k = 0; k < (K.phone ? 8 : 14); k++) {
      const side2 = k % 2 ? -1 : 1, z = frontTz + 0.7 + rnd() * (backTz - frontTz - 1.2);
      const x = side2 * (hw + 0.4);
      rock(K, x, Math.max(K.gy(x, z), fy - 0.3) + 1.2 + rnd() * 0.8, z, 1.4 + rnd() * 0.8, { col: k % 3 ? PAL.rock : PAL.rock2, squash: 1.0 });
      K.post(x, z, 1.2);
    }
    S.box(2.0, 0.5, 0.25, front.sign.x, fy + 1.9, front.sign.z, PAL.cave);
  } else if (dungeon.flavor === 'crypt') {
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) column(K, s * (hw - 0.9), frontTz + 2 + k * 3, fy, 3.4, 0.3, { broken: rnd() < 0.3 });
  } else if (dungeon.flavor === 'hold') {
    for (const s of [-1, 1]) S.box(0.16, fy + 0.2, backTz - frontTz, s * (hw + 0.2), -0.1, (frontTz + backTz) / 2, PAL.woodD);
  }
  const sign = signPost(K, front.sign.x, front.sign.z, { stone: dungeon.flavor === 'crypt', ry: 0.3 });
  return {
    fy, room, sign, clearR: Math.max(site.r, front.clearR), far: dress.far, farH: dress.farH,
    apply(env, dt) { front.apply(env, dt); room.apply(env, dt); },
  };
}

// ---- the kinds ------------------------------------------------------------------------------------------------------

const KINDS = {
  *ruin(K, site, plan, dungeon) {
    if (dungeon) return yield* dungeonPlace(K, site, plan, dungeon);
    const R = site.r, hw = 0.55 * R, z0 = 0.55 * R, { rnd, S } = K;
    const [, hi] = K.groundRange(-hw - 0.6, -z0 - 0.6, hw + 0.6, z0 + 0.6);
    const fy = hi + 0.25;
    const t = terrace(K, -hw - 0.6, -z0 - 0.6, hw + 0.6, z0 + 0.6, fy, { sx0: -1.6, sx1: 1.6 });
    yield 'ruin:terrace';
    const room = yield* roomOrChest(K, plan, 'ruin', fy);
    if (!plan) for (const [x0, a0, x1, a1, g] of [[-hw, -z0, hw, -z0, [[hw - 1.2, hw + 1.2]]], [hw, -z0, hw, z0, []], [hw, z0, -hw, z0, []], [-hw, z0, -hw, -z0, []]]) { stoneWall(K, x0, a0, x1, a1, fy - 0.15, 3.0, 0.7, { broken: 0.6, gaps: g }); wallFor(K, x0, a0, x1, a1, fy, 1.4, 0.7, g); }
    // a gateway on the way in: an arch, or its two piers alone
    const gz = -z0 - 0.6 - Math.max(1.2, Math.ceil(t.rise / 0.22) * 0.36) - 2.2, gyy = K.gy(0, gz);
    if (rnd() < 0.7) arch(K, -1.6, gz, 1.6, gz, gyy - 0.2, gyy + 3.0, 0.8);
    else for (const s of [-1, 1]) { S.box(0.8, 2.2 + rnd() * 1.6, 0.8, s * 2.0, gyy - 0.2, gz, PAL.stone2); K.post(s * 2.0, gz, 0.45); }
    yield 'ruin:gate';
    // what lies round it: a colonnade's last columns, fallen drums, a great head in the grass
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      if (rnd() < 0.35) continue;
      const x = s * (hw + 2.4), z = -z0 + 1.5 + k * (2 * z0 - 3) / 2, y = K.gy(x, z);
      if (Math.hypot(x, z) > R + 1.5) continue;
      column(K, x, z, y - 0.2, 3.8 + rnd() * 1.4, 0.34, { broken: rnd() < 0.55 });
    }
    for (let k = 0; k < 5; k++) {
      const a = rnd() * TAU, d = hw + 2 + rnd() * (R - hw - 1), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (z < -z0 - 1 && Math.abs(x) < 2.6) continue;
      S.add(new K.T.CylinderGeometry(0.32, 0.33, 0.8, K.phone ? 6 : 10), S.m4(x, K.gy(x, z) + 0.28, z, rnd() * TAU, 0, Math.PI / 2), PAL.stone);
    }
    if (rnd() < 0.4) {
      const x = (rnd() < 0.5 ? -1 : 1) * (hw + 3), z = (rnd() - 0.5) * z0, y = K.gy(x, z);
      if (Math.hypot(x, z) < R + 1) {
        S.add(new K.T.IcosahedronGeometry(1.0, 1), S.m4(x, y + 0.65, z, rnd() * TAU, 0.3, 0.2, 0.85, 1.05, 0.9), PAL.stone2);
        S.box(0.5, 0.12, 0.2, x - 0.2, y + 0.9, z - 0.8, PAL.stoneD, 0.2); S.box(0.5, 0.12, 0.2, x + 0.35, y + 0.9, z - 0.75, PAL.stoneD, 0.2);
        K.post(x, z, 1.0);
      }
    }
    // vines down the walls
    for (let k = 0; k < (K.phone ? 3 : 7); k++) { const s = rnd() < 0.5 ? -1 : 1, z = (rnd() - 0.5) * 2 * z0; S.box(0.08, 1.4 + rnd() * 1.5, 0.5 + rnd() * 0.8, s * (hw + 0.38), fy + 0.4, z, PAL.vine); }
    const sign = signPost(K, hw * 0.7 + 1.6, gz - 0.6, { stone: true });
    return { fy, room, sign, far: 'ruin', farH: 4, clearR: R + 2.5, apply: (env, dt) => room.apply(env, dt) };
  },

  *cave(K, site, plan, dungeon) {
    if (dungeon) return yield* dungeonPlace(K, site, plan, dungeon);
    const R = site.r, hw = 0.55 * R, z0 = 0.55 * R, { rnd } = K;
    const [, hi] = K.groundRange(-hw, -z0, hw, z0);
    const fy = hi + 0.12;
    terrace(K, -hw - 0.4, -z0 - 0.4, hw + 0.4, z0 + 0.4, fy, { pave: PAL.earthD, side: PAL.rock2, paveTiles: false, sx0: -1.4, sx1: 1.4 });
    yield 'cave:floor';
    const room = yield* roomOrChest(K, plan, 'cave', fy);
    if (!plan) {
      for (const [x0, a0, x1, a1, g] of [[-hw, -z0, hw, -z0, [[hw - 1.1, hw + 1.1]]], [hw, -z0, hw, z0, []], [hw, z0, -hw, z0, []], [-hw, z0, -hw, -z0, []]]) {
        for (let a = 0; a <= Math.hypot(x1 - x0, a1 - a0); a += 1.8) {
          const L = Math.hypot(x1 - x0, a1 - a0), u = a / L; if (g.some(([g0, g1]) => a > g0 - 0.3 && a < g1 + 0.3)) continue;
          rock(K, x0 + (x1 - x0) * u, fy + 0.8, a0 + (a1 - a0) * u, 1.6, { col: PAL.rock2, squash: 1.2 });
        }
        wallFor(K, x0, a0, x1, a1, fy, 3, 1.4, g);
      }
      for (let k = 0; k < 6; k++) rock(K, (rnd() - 0.5) * hw * 1.6, fy + 3.6, (rnd() - 0.5) * z0 * 1.6, 2.2, { squash: 0.45 });
    }
    // the hill the cave is in: big rocks heaped round and over the room, the mouth left open in front
    for (let k = 0; k < (K.phone ? 10 : 18); k++) {
      const a = (k / 18) * TAU + rnd() * 0.3, d = Math.max(hw, z0) + 1.2 + rnd() * 1.6, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (z < -z0 + 0.5 && Math.abs(x) < 2.4) continue;
      rock(K, x, Math.max(K.gy(x, z), fy - 0.5) + 1.2 + rnd() * 1.2, z, 2.0 + rnd() * 1.2, { col: k % 3 ? PAL.rock : PAL.rock2, squash: 1.0 });
      K.post(x, z, 1.6);
    }
    // moss hanging over the mouth, a dark throat behind it
    for (let k = 0; k < 6; k++) K.S.box(0.12, 0.8 + rnd() * 0.9, 0.12, -1.3 + k * 0.5, fy + 2.0, -z0 - 0.4, PAL.vine);
    const sign = signPost(K, hw + 1.8, -z0 - 2.6, { stone: true, ry: -0.3 });
    return { fy, room, sign, far: 'mound', farH: 5, clearR: R + 3, apply: (env, dt) => room.apply(env, dt) };
  },

  *shrine(K, site, plan) {
    const R = site.r, hw = 0.55 * R, z0 = 0.55 * R, { S, T, rnd } = K;
    const back = plan ? z0 + 3.2 : 0;
    const [, hi] = K.groundRange(-hw - 0.6, -z0 - 0.6, hw + 0.6, z0 + (plan ? 5.4 : 0.6));
    const fy = hi + 0.3;
    terrace(K, -hw - 0.6, -z0 - 0.6, hw + 0.6, z0 + (plan ? 5.4 : 0.6), fy, { sx0: -1.5, sx1: 1.5 });
    yield 'shrine:terrace';
    const room = plan ? yield* buildRoom(K, plan, 'shrine', fy) : null;
    // the sanctum: an altar under a roof with curved eaves on lacquered posts, offering lamps, the carved tablet one reads
    const ax = 0, az = back, P = 2.2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { S.box(0.3, 2.8, 0.3, ax + sx * P, fy, az + sz * 1.6, PAL.lacquer); K.post(ax + sx * P, az + sz * 1.6, 0.25); }
    S.box(2 * P + 1.2, 0.3, 4.2, ax, fy + 2.8, az, PAL.woodD);
    const roofY = fy + 3.1;
    sheetQuad(K, [ax - P - 1.2, roofY, az - 2.4], [ax + P + 1.2, roofY, az - 2.4], [ax + P + 0.4, roofY + 1.5, az], [ax - P - 0.4, roofY + 1.5, az], PAL.tile, { sag: -0.25, n: 5 });
    sheetQuad(K, [ax + P + 1.2, roofY, az + 2.4], [ax - P - 1.2, roofY, az + 2.4], [ax - P - 0.4, roofY + 1.5, az], [ax + P + 0.4, roofY + 1.5, az], PAL.tile, { sag: -0.25, n: 5 });
    S.box(2 * P + 1.0, 0.22, 0.3, ax, roofY + 1.45, az, PAL.lacquer);
    S.box(2.2, 1.0, 1.0, ax, fy, az + 0.8, PAL.stone); S.box(2.4, 0.14, 1.15, ax, fy + 1.0, az + 0.8, PAL.stone3);
    const tablet = new T.Group(); tablet.position.set(ax, fy + 1.14, az + 1.05);
    const TB = parts(K.kit); TB.box(1.0, 1.3, 0.2, 0, 0, 0, PAL.stone2); TB.box(1.1, 0.12, 0.25, 0, 1.3, 0, PAL.stone3);
    for (let k = 0; k < 5; k++) TB.box(0.7, 0.05, 0.03, 0, 0.3 + k * 0.18, -0.11, PAL.stoneD);
    tablet.add(K.mesh(TB, 'tablet')); K.group.add(tablet); K.target('altar', tablet);
    K.thing({ kind: 'place', act: 'read', at: [ax, fy + 1.8, az + 1.0], radius: 0.8, reach: 3.2, name: 'tábua do santuário', target: { site: site.id, what: 'altar' } });
    const lamps = [];
    for (const s of [-1, 1]) { S.cyl(0.18, 0.12, 0.3, 8, ax + s * 0.75, fy + 1.14, az + 0.45, PAL.bronze); lamps.push(flames(K, ax + s * 0.75, fy + 1.44, az + 0.45, 0.22)); }
    // incense smoke once the tablet is read
    const smokeAt = [ax, fy + 1.4, az + 0.45];
    // a gate of two posts and a lintel on the way in
    const gz = -z0 - 4.2, gy = K.gy(0, gz);
    for (const s of [-1, 1]) { S.box(0.36, 3.4, 0.36, s * 1.9, gy - 0.3, gz, PAL.lacquer); K.post(s * 1.9, gz, 0.3); }
    S.box(5.0, 0.32, 0.5, 0, gy + 3.1, gz, PAL.lacquer); S.box(4.4, 0.22, 0.34, 0, gy + 2.55, gz, PAL.lacquer);
    if (!plan) {
      const box = chest(K, 1.8, fy, az + 0.8, Math.PI); K.group.add(box.object); K.target('chest', box.object);
      K.thing({ kind: 'chest', act: 'open', at: [1.8, fy + 0.7, az + 0.8], radius: 0.8, reach: 3, name: 'baú', target: { site: site.id, what: 'chest' } });
      lamps.box = box;
    }
    const sign = signPost(K, 2.9, gz - 0.4, { stone: true });
    return {
      fy, room, sign, far: 'shrine', farH: 5, clearR: R + (plan ? 5 : 2), smoke: { at: smokeAt, kind: 'incense', when: 'read' },
      apply(env, dt) {
        room?.apply(env, dt);
        const lit = env.st.done !== undefined ? 1 : env.lamps > 0.3 ? 0.5 : 0;
        for (const l of lamps) { l.set(lit); l.update(env.ts, env.lamps); }
        if (lamps.box) { lamps.box.set(env.taken ? 1 : 0); lamps.box.update(dt); }
      },
    };
  },

  *stones(K, site, plan) {
    const R = site.r, hw = 0.55 * R, z0 = 0.55 * R, { S, T, rnd } = K;
    let fy = site.y, room = null;
    if (plan) {
      const [, hi] = K.groundRange(-hw, -z0, hw, z0);
      fy = hi + 0.1;
      terrace(K, -hw - 0.3, -z0 - 0.3, hw + 0.3, z0 + 0.3, fy, { pave: PAL.earth, side: PAL.rock2, paveTiles: false, sx0: -1.4, sx1: 1.4 });
      room = yield* buildRoom(K, plan, 'stones', fy);
    }
    // the ring: tall rough stones, some leaning, one fallen
    const n = plan ? 7 : 9 + Math.floor(rnd() * 4), rr = plan ? R + 0.5 : R * 0.8;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + Math.PI / 2 + 0.2, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (plan && z < 0 && Math.abs(x) < 3) continue;
      if (!plan && z < -rr * 0.7 && Math.abs(x) < 2.2) continue;
      const y = K.gy(x, z), h = 2.6 + rnd() * 2.2, fallen = rnd() < 0.12;
      if (fallen) { S.box(1.1, 0.9, h, x, y - 0.25, z, PAL.rock2, a); K.post(x, z, 0.9); continue; }
      S.add(new T.BoxGeometry(1.1 + rnd() * 0.4, h, 0.8, 1, 2, 1), S.m4(x, y + h / 2 - 0.35, z, -a + Math.PI / 2, (rnd() - 0.5) * 0.14, (rnd() - 0.5) * 0.14), rnd() < 0.5 ? PAL.rock : PAL.rock2);
      if (rnd() < 0.4) S.box(0.9, 0.14, 0.7, x, y + h - 0.4, z, PAL.moss, -a);
      K.post(x, z, 0.65);
    }
    // the stone one reads: taller, its face carved with the eight signs in a spiral
    const rx = plan ? -hw - 2.2 : 0, rz = plan ? -z0 - 1.2 : 0, ry0 = K.gy(rx, rz);
    const RS = parts(K.kit); RS.add(new T.BoxGeometry(1.4, 4.2, 0.9, 1, 3, 1), RS.m4(0, 1.9, 0, 0, 0, 0), PAL.rock2); RS.box(1.0, 0.1, 0.7, 0, 3.95, 0, PAL.moss);
    const readStone = new T.Group(); readStone.position.set(rx, ry0, rz); readStone.rotation.y = plan ? 0.25 : 0;
    readStone.add(K.mesh(RS, 'reading-stone')); K.group.add(readStone); K.target('altar', readStone); K.post(rx, rz, 0.85);
    const carve = new T.Mesh(new T.PlaneGeometry(1.1, 2.6).rotateY(Math.PI), null);
    let carveMat = null;
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 300; const c = cv.getContext('2d');
      for (let k = 0; k < 8; k++) { c.strokeStyle = '#2e2a48'; drawGlyph(c, k, 64 + Math.sin(k * 1.3) * 22, 22 + k * 36, 16, { width: 0.16 }); }
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; K.textures.push(tex);
      carveMat = new T.MeshBasicMaterial({ map: tex, transparent: true, color: new T.Color('#a8a0c8'), depthWrite: false }); K.mats.push(carveMat);
      carve.material = carveMat; carve.position.set(0, 1.9, -0.46); readStone.add(carve); K.geos.push(carve.geometry);
    }
    K.thing({ kind: 'place', act: 'read', at: [rx, ry0 + 1.6, rz - 0.6], radius: 0.9, reach: 3.2, name: 'pedra gravada', target: { site: site.id, what: 'altar' } });
    if (!plan) {
      S.box(2.2, 0.5, 1.2, 0, K.gy(0, 2.2) - 0.1, 2.2, PAL.rock); K.post(0, 2.2, 1.0);
    }
    const sign = signPost(K, rr * 0.5, -rr - 2.4, { stone: true });
    let glow = 0;
    return {
      fy, room, sign, far: 'stones', farH: 4, clearR: R + 2,
      apply(env, dt) {
        room?.apply(env, dt);
        glow = approach(glow, env.st.done !== undefined ? 1 : 0, dt, 1.5);
        if (carveMat) carveMat.color.setRGB(0.66 + 0.34 * glow, 0.63 + 0.3 * glow, 0.78 - 0.3 * glow);
      },
    };
  },

  *tower(K, site, plan) {
    const R = site.r, hw = 0.55 * R, { S, T, rnd } = K, t = 0.8, s = 2 * hw + 2 * t, half = s / 2;
    const [, hi] = K.groundRange(-half, -half, half, half);
    const fy = hi + 0.2;
    const H = 12 + Math.round(rnd() * 4);
    // the foot: a plinth, the walls up, a string course, corbels, the crenels round the top
    const lo = K.groundRange(-half, -half, half, half)[0] - 0.6;
    S.box(s + 0.6, fy - lo, s + 0.6, 0, lo, 0, PAL.stoneD);
    K.floor(0, 0, 0, 1, half, half, fy);
    const gapsFront = plan?.kind === 'symbols' ? [[half - hw * 0.5 - 0.9, half - hw * 0.5 + 0.9], [half + hw * 0.5 - 0.9, half + hw * 0.5 + 0.9]] : [[half - 1.0, half + 1.0]];
    for (const [x0, a0, x1, a1, g] of [[-half, -half, half, -half, gapsFront], [half, -half, half, half, []], [half, half, -half, half, []], [-half, half, -half, -half, []]]) {
      stoneWall(K, x0, a0, x1, a1, fy - 0.3, H + 0.3, t, { cols: [PAL.stone2, PAL.stone3, PAL.stone], broken: 0, moss: 0.05, gaps: g });
      wallFor(K, x0, a0, x1, a1, fy, 3.5, t, g);
      yield 'tower:wall';
    }
    for (const [x0, a0, x1, a1] of [[-half, -half, half, -half], [half, -half, half, half], [half, half, -half, half], [-half, half, -half, -half]]) {
      const L = Math.hypot(x1 - x0, a1 - a0), ux = (x1 - x0) / L, uz = (a1 - a0) / L, ry = Math.atan2(-uz, ux);
      S.box(L + 0.5, 0.35, t + 0.35, (x0 + x1) / 2, fy + H * 0.55, (a0 + a1) / 2, PAL.stone3, ry);
      for (let a = 0.6; a < L; a += 1.4) S.box(0.4, 0.5, 0.5, x0 + ux * a - uz * 0.55, fy + H - 0.55, a0 + uz * a + ux * 0.55, PAL.stone3, ry);
      // windows: dark slits up the walls
      for (let k = 1; k < 4; k++) S.box(0.3, 0.9, 0.06, x0 + ux * L / 2 - uz * (-0.42), fy + k * H / 4.2, a0 + uz * L / 2 + ux * (-0.42), PAL.cave, ry);
    }
    // the platform on top, a gallery a metre out over the corbels
    const top = fy + H, G = half + t / 2;
    S.box(2 * G, 0.4, 2 * G, 0, top - 0.4, 0, PAL.stone3);
    K.floor(0, 0, 0, 1, G, G, top);
    yield 'tower:top';
    // the stair: a solid stone flight up round the outside, landings at the corners, arriving at the gallery's edge
    const w = 1.3, off = half + t / 2 + w / 2 + 0.1, slope = 0.62, corners = [[off, -off], [off, off], [-off, off], [-off, -off]];
    const start = [off, -off - 1.6], need = H / slope;
    let p = start, y = K.gy(start[0], start[1]), run = 0, ci = 0, arrive = null;
    const flights = [];
    while (run < need - 1e-3 && ci < 5) {
      const q = corners[ci % 4], d = Math.hypot(q[0] - p[0], q[1] - p[1]), use = Math.min(d - (ci < 4 ? 0.65 : 0), need - run);
      const ux = (q[0] - p[0]) / d, uz = (q[1] - p[1]) / d, e = [p[0] + ux * use, p[1] + uz * use], y1 = Math.min(top, y + use * slope);
      flights.push({ a: p, b: e, y0: y, y1, ux, uz });
      run += use; y = y1;
      if (run >= need - 1e-3 || y >= top - 1e-3) { arrive = { at: e, ux, uz }; break; }
      // a landing at the corner, and on to the next side
      flights.push({ landing: true, at: q, y });
      p = [q[0] + (corners[(ci + 1) % 4][0] - q[0]) / Math.hypot(corners[(ci + 1) % 4][0] - q[0], corners[(ci + 1) % 4][1] - q[1]) * 0.65, q[1] + (corners[(ci + 1) % 4][1] - q[1]) / Math.hypot(corners[(ci + 1) % 4][0] - q[0], corners[(ci + 1) % 4][1] - q[1]) * 0.65];
      ci++;
    }
    for (const f of flights) {
      if (f.landing) {
        const gy0 = K.gy(f.at[0], f.at[1]);
        S.box(w + 0.1, f.y - gy0 + 0.5, w + 0.1, f.at[0], gy0 - 0.5, f.at[1], PAL.stone2);
        K.floor(f.at[0], f.at[1], 0, 1, w / 2 + 0.05, w / 2 + 0.05, f.y);
        continue;
      }
      const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), ry = Math.atan2(-f.uz, f.ux), nS = Math.max(1, Math.round(L / 0.36));
      for (let k = 0; k < nS; k++) {
        const u = (k + 0.5) / nS, x = f.a[0] + (f.b[0] - f.a[0]) * u, z = f.a[1] + (f.b[1] - f.a[1]) * u, yy = f.y0 + (f.y1 - f.y0) * (k + 1) / nS, gy0 = K.gy(x, z);
        S.box(L / nS + 0.02, yy - gy0 + 0.5, w, x, gy0 - 0.5, z, k % 2 ? PAL.stone2 : PAL.stone, ry);
      }
      // the outer parapet of the flight, and the walker's ramp and edge
      const nx = -f.uz, nz = f.ux, side = (f.a[0] * nx + f.a[1] * nz) > 0 ? 1 : -1, ex = nx * side * (w / 2 + 0.1), ez = nz * side * (w / 2 + 0.1);
      for (let k = 0; k < nS; k += 2) { const u = (k + 0.5) / nS, x = f.a[0] + (f.b[0] - f.a[0]) * u + ex, z = f.a[1] + (f.b[1] - f.a[1]) * u + ez, yy = f.y0 + (f.y1 - f.y0) * u; S.box(0.3, 0.75, 0.3, x, yy, z, PAL.stone3, ry); }
      K.floor((f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2, f.ux, f.uz, w / 2, L / 2, f.y0, f.y1);
      K.wall(f.a[0] + ex, f.a[1] + ez, f.b[0] + ex, f.b[1] + ez, 0.12, f.y0 - 1.5, f.y1 + 1.0);
      yield 'tower:flight';
    }
    // the crenels round the gallery, open where the stair arrives
    const gapAt = arrive ? arrive.at : null;
    for (const [x0, a0, x1, a1] of [[-G, -G, G, -G], [G, -G, G, G], [G, G, -G, G], [-G, G, -G, -G]]) {
      const L = Math.hypot(x1 - x0, a1 - a0), ux = (x1 - x0) / L, uz = (a1 - a0) / L, ry = Math.atan2(-uz, ux);
      let gaps = [];
      if (gapAt) { const ga = (gapAt[0] - x0) * ux + (gapAt[1] - a0) * uz, gd = Math.abs(-(gapAt[0] - x0) * uz + (gapAt[1] - a0) * ux); if (gd < 1.4 && ga > -0.5 && ga < L + 0.5) gaps = [[ga - 0.9, ga + 0.9]]; }
      for (let a = 0.35; a < L; a += 0.7) {
        if (gaps.some(([g0, g1]) => a > g0 - 0.3 && a < g1 + 0.3)) continue;
        const merlon = Math.round(a / 0.7) % 2 === 0;
        S.box(0.7, merlon ? 1.15 : 0.7, 0.45, x0 + ux * a, top, a0 + uz * a, merlon ? PAL.stone2 : PAL.stone3, ry);
      }
      wallFor(K, x0, a0, x1, a1, top, 1.0, 0.45, gaps);
    }
    // where the stair meets the gallery, a step across
    if (arrive) {
      // the inward way from the stair's end, onto the gallery
      const [ex, ez] = arrive.at, nx = Math.abs(ex) > Math.abs(ez) ? -Math.sign(ex) : 0, nz = nx ? 0 : -Math.sign(ez);
      K.floor(ex + nx * 0.7, ez + nz * 0.7, nx, nz, 0.75, 0.95, top);
      S.box(1.5, 0.4, 1.5, ex + nx * 0.7, top - 0.4, ez + nz * 0.7, PAL.stone3);
    }
    yield 'tower:crenels';
    // the beacon: an iron basket on a post, lit once someone has climbed
    S.cyl(0.12, 0.14, 1.2, 6, 0, top, 0, PAL.iron);
    const fire = flames(K, 0, top + 1.55, 0, 0.8);
    K.thing({ kind: 'place', act: 'climb', at: [0, top + 1.4, 0], radius: 1.4, reach: 3.5, name: 'fogaréu da torre', target: { site: site.id, what: 'top' } });
    const beaconObj = new T.Group(); const BB = parts(K.kit); BB.cyl(0.55, 0.35, 0.45, 8, 0, top + 1.2, 0, PAL.iron); beaconObj.add(K.mesh(BB, 'beacon')); K.group.add(beaconObj); K.target('top', beaconObj);
    K.post(0, 0, 0.5);
    // the room is the tower's hall
    const room = plan ? yield* buildRoom(K, plan, 'tower', fy, { walls: false }) : null;
    if (!plan) { S.box(1.6, 0.8, 0.8, -hw + 1.2, fy, 0, PAL.woodD); S.box(1.4, 0.06, 0.7, -hw + 1.2, fy + 0.8, 0, PAL.wood); }
    const sign = signPost(K, half + 2.6, -half - 2.8, { stone: true, ry: -0.3 });
    const topAt = [0, top, 0];
    return {
      fy, room, sign, top: topAt, topY: top, far: 'tower', farH: H + 2, clearR: Math.max(R, half + 2.6),
      apply(env, dt) { room?.apply(env, dt); fire.set(env.st.done !== undefined ? 1 : 0); fire.update(env.ts, env.lamps); },
    };
  },

  *lookout(K, site) {
    const { S, T, rnd } = K, a = 1.5, H = 6 + Math.round(rnd() * 3);
    const [lo, hi] = K.groundRange(-a, -a, a, a);
    const top = hi + H;
    // four posts, braced, a deck with its rail, a little roof
    for (const [x, z] of [[-a, -a], [a, -a], [a, a], [-a, a]]) { pole(K, x, K.gy(x, z) - 0.4, z, top - K.gy(x, z) + 1.6, 0.16, PAL.woodD); K.post(x, z, 0.22); }
    for (let k = 0; k < 2; k++) {
      const y0 = lo + 0.6 + k * (H / 2), y1 = y0 + H / 2 - 0.2;
      for (const [x0, z0, x1, z1] of [[-a, -a, a, -a], [a, -a, a, a], [a, a, -a, a], [-a, a, -a, -a]]) {
        const L = Math.hypot(x1 - x0, z1 - z0), mid = [(x0 + x1) / 2, (z0 + z1) / 2], ry = Math.atan2(-(z1 - z0), x1 - x0), ang = Math.atan2(y1 - y0, L);
        S.add(new T.BoxGeometry(Math.hypot(L, y1 - y0), 0.1, 0.1), S.m4(mid[0], (y0 + y1) / 2, mid[1], ry).multiply(new T.Matrix4().makeRotationZ(k % 2 ? ang : -ang)), PAL.wood);
      }
    }
    const D = a + 0.4;
    S.box(2 * D, 0.2, 2 * D, 0, top - 0.2, 0, PAL.woodL);
    for (let k = -D; k <= D + 0.01; k += 0.45) S.box(0.42, 0.03, 2 * D, k, top, 0, k % 0.9 ? PAL.wood : PAL.woodL);
    K.floor(0, 0, 0, 1, D, D, top);
    const roof = rnd() < 0.6;
    if (roof) {
      for (const [x, z] of [[-D + 0.1, -D + 0.1], [D - 0.1, D - 0.1]]) pole(K, x, top, z, 2.3, 0.07, PAL.wood);
      sheetQuad(K, [-D - 0.3, top + 2.1, -D - 0.3], [D + 0.3, top + 2.1, -D - 0.3], [D + 0.3, top + 2.6, D + 0.3], [-D - 0.3, top + 2.6, D + 0.3], PAL.frondD, { sag: 0.08 });
    }
    yield 'lookout:deck';
    // the stair: a switchback up the east side, two lanes, flights turning on landings across both, the last landing
    // bridging onto the deck
    const w = 1.0, gap = 0.12, laneX = (k) => D + 0.15 + w / 2 + (k % 2) * (w + gap), outer = D + 0.15 + 2 * w + gap;
    const flightRise = 1.8, flightRun = 2.9;
    let y = K.gy(laneX(0), -flightRun / 2), dir = 1, z = -flightRun / 2, k = 0;
    const flights = [];
    while (y < top - 1e-3 && k < 12) {
      const y1 = Math.min(top, y + flightRise), run = flightRun * (y1 - y) / flightRise, za = z, zb = z + dir * run;
      flights.push({ x: laneX(k), za, zb, y0: y, y1 });
      y = y1; z = zb;
      flights.push({ landing: true, z: z + dir * 0.55, y, top: y >= top - 1e-3 });
      dir = -dir; k++;
    }
    for (const f of flights) {
      if (f.landing) {
        const x0 = f.top ? D - 0.1 : D + 0.15, cx = (x0 + outer) / 2, hwx = (outer - x0) / 2;
        S.box(outer - x0, 0.12, 1.1, cx, f.y - 0.12, f.z, PAL.woodL);
        pole(K, outer - 0.08, K.gy(outer - 0.08, f.z) - 0.3, f.z, f.y - K.gy(outer - 0.08, f.z) + 0.3, 0.07, PAL.woodD);
        K.floor(cx, f.z, 1, 0, hwx, 0.56, f.y);
        K.wall(outer + 0.05, f.z - 0.55, outer + 0.05, f.z + 0.55, 0.06, f.y - 0.2, f.y + 1.0);
        continue;
      }
      const L = Math.abs(f.zb - f.za), n = Math.max(1, Math.round(L / 0.3)), d = Math.sign(f.zb - f.za), sx = f.x;
      for (let i = 0; i < n; i++) S.box(w, 0.06, L / n * 0.8, sx, f.y0 + (f.y1 - f.y0) * (i + 1) / n - 0.06, f.za + d * (i + 0.5) * L / n, PAL.woodL);
      const mz = (f.za + f.zb) / 2, my = (f.y0 + f.y1) / 2, ang = Math.atan2(f.y1 - f.y0, L), len = Math.hypot(L, f.y1 - f.y0);
      for (const o of [-w / 2, w / 2]) {
        S.add(new T.BoxGeometry(0.08, 0.22, len), S.m4(sx + o, my - 0.1, mz).multiply(new T.Matrix4().makeRotationX(d > 0 ? -ang : ang)), PAL.wood);
        if (o > 0 || sx > laneX(0) + 0.01) S.add(new T.BoxGeometry(0.05, 0.05, len), S.m4(sx + o, my + 0.85, mz).multiply(new T.Matrix4().makeRotationX(d > 0 ? -ang : ang)), PAL.woodD);
      }
      pole(K, sx, K.gy(sx, f.za + d * L * 0.5) - 0.3, f.za + d * L * 0.5, my - K.gy(sx, f.za + d * L * 0.5) + 0.2, 0.06, PAL.woodD);
      K.floor(sx, mz, 0, d, w / 2, L / 2, f.y0, f.y1);
      K.wall(sx + w / 2 + 0.05, f.za, sx + w / 2 + 0.05, f.zb, 0.06, f.y0 - 0.2, f.y1 + 1.0);
      K.wall(sx - w / 2 - 0.05, f.za, sx - w / 2 - 0.05, f.zb, 0.06, f.y0 - 0.2, f.y1 + 1.0);
      yield 'lookout:flight';
    }
    // the rail round the deck, open where the stair arrives
    const arriveZ = flights[flights.length - 1].z;
    for (const [x0, z0, x1, z1] of [[-D, -D, D, -D], [D, -D, D, D], [D, D, -D, D], [-D, D, -D, -D]]) {
      const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ry = Math.atan2(-uz, ux);
      const gaps = x0 === D && x1 === D ? [[(arriveZ - z0) * uz - 0.6, (arriveZ - z0) * uz + 0.6]] : [];
      for (let i = 0; i <= Math.round(L / 0.6); i++) { const s2 = i * L / Math.round(L / 0.6); if (gaps.some(([g0, g1]) => s2 > g0 && s2 < g1)) continue; S.box(0.06, 0.95, 0.06, x0 + ux * s2, top, z0 + uz * s2, PAL.woodD, ry); }
      let a0 = 0;
      for (const [g0, g1] of [...gaps, [L, L]]) { const e0 = Math.min(g0, L); if (e0 > a0 + 0.05) S.box(e0 - a0, 0.07, 0.08, x0 + ux * (a0 + e0) / 2, top + 0.92, z0 + uz * (a0 + e0) / 2, PAL.wood, ry); a0 = Math.max(a0, g1); }
      wallFor(K, x0, z0, x1, z1, top, 1.0, 0.1, gaps);
    }
    // a spyglass on its stand, a flag that goes up once someone has looked
    const spy = new T.Group(); const SB = parts(K.kit);
    SB.cyl(0.04, 0.05, 1.1, 6, 0, top, 0, PAL.woodD); SB.add(new T.CylinderGeometry(0.045, 0.06, 0.7, 8), SB.m4(0, top + 1.18, -0.1, 0, Math.PI / 2 - 0.15, 0), PAL.bronze);
    spy.add(K.mesh(SB, 'spyglass')); spy.position.set(-0.6, 0, -0.9); K.group.add(spy); K.target('top', spy);
    K.thing({ kind: 'place', act: 'climb', at: [-0.6, top + 1.2, -0.9], radius: 0.8, reach: 3, name: 'luneta do mirante', target: { site: site.id, what: 'top' } });
    pole(K, D - 0.25, top, -D + 0.25, 3.2, 0.05, PAL.woodD);
    const flag = createFlag(K.kit, { w: 0.9, h: 0.55, color: PAL.red, nu: 8, nv: 3 });
    flag.group.position.set(D - 0.25, top + 3.1, -D + 0.25); K.group.add(flag.group);
    K.disposers.push(() => flag.dispose?.());
    let flagK = 0;
    const sign = signPost(K, -2.6, -3.4, { ry: 0.3 });
    return {
      fy: K.gy(0, 0), sign, top: [0, top, 0], topY: top, far: 'lookout', farH: H + 3, clearR: Math.max(site.r, 4.5),
      apply(env, dt) {
        flagK = approach(flagK, env.st.done !== undefined ? 1 : 0, dt, 0.8);
        flag.group.position.y = top + 0.8 + 2.3 * ease(flagK);
        flag.group.visible = flagK > 0.02;
        flag.update?.(env.ts, env.wind ?? [3, 0]);
      },
    };
  },

  *wreck(K, site, plan, dungeon) {
    if (dungeon) return yield* dungeonPlace(K, site, plan, dungeon);
    const { S, T, rnd } = K, shallow = !!site.shallow, len = 9 + rnd() * 5, beam = len * 0.3;
    const gy0 = K.gy(0, 0), roll = shallow ? (rnd() - 0.5) * 0.35 : (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.25), pitch = shallow ? (rnd() - 0.5) * 0.12 : 0.12 + rnd() * 0.1;
    const hull = new T.Group(); hull.position.set(0, gy0 + (shallow ? 0.6 : 0.2), 0); hull.rotation.set(pitch, rnd() * 0.6 - 0.3 + Math.PI / 2, roll);
    K.group.add(hull);
    const B = parts(K.kit);
    // the hull: ribs, a keel, the planks left on them (gaps where they broke), the stern's transom, a broken bow
    const n = Math.round(len / 0.9), section = (u) => { const w = Math.sin(Math.PI * clamp(u, 0.04, 0.96)) ** 0.6; return [beam / 2 * w, 2.2 * (0.7 + 0.3 * w)]; };
    B.box(len, 0.3, 0.35, 0, -0.1, 0, PAL.hull);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = -len / 2 + u * len, [hw, h] = section(u);
      for (const s of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; pts.push([Math.sin(a) * hw * s, h * (1 - Math.cos(a))]); }
        for (let k = 0; k < 4; k++) {
          const [z0, y0] = pts[k], [z1, y1] = pts[k + 1], L = Math.hypot(z1 - z0, y1 - y0);
          B.add(new T.BoxGeometry(0.14, L, 0.14), B.m4(x, (y0 + y1) / 2, (z0 + z1) / 2, 0, Math.atan2(z1 - z0, y1 - y0) * -1, 0), PAL.woodD);
        }
      }
    }
    for (let row = 0; row < 7; row++) {
      const a = (row / 6) * Math.PI / 2;
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          if (rnd() < (shallow ? 0.25 : 0.32) && row > 1) continue;
          const u0 = i / n, u1 = (i + 1) / n, [w0, h0] = section(u0), [w1, h1] = section(u1);
          const z0 = Math.sin(a) * w0 * s, y0 = h0 * (1 - Math.cos(a)), z1 = Math.sin(a) * w1 * s, y1 = h1 * (1 - Math.cos(a));
          const x0 = -len / 2 + u0 * len, x1 = -len / 2 + u1 * len, L = Math.hypot(x1 - x0, z1 - z0, y1 - y0);
          const g = new T.BoxGeometry(L + 0.04, 0.32, 0.06);
          const m = new T.Matrix4().lookAt(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y1, z1), new T.Vector3(0, 1, 0)).multiply(new T.Matrix4().makeRotationY(Math.PI / 2));
          m.setPosition((x0 + x1) / 2, (y0 + y1) / 2 + 0.02, (z0 + z1) / 2);
          m.multiply(new T.Matrix4().makeRotationX(-a * s));
          B.add(g, m, row % 2 ? PAL.hull : shade(PAL.hull, 0.08));
        }
      }
    }
    // a deck's beams across, the mast's stump and the broken mast
    for (let i = 1; i < n; i += 2) { const u = i / n, [hw, h] = section(u); B.box(0.18, 0.18, hw * 2, -len / 2 + u * len, h - 0.2, 0, PAL.woodD); }
    B.cyl(0.18, 0.22, shallow ? 4.5 + rnd() * 2 : 2.2, 7, -len * 0.08, 0.2, 0, PAL.wood);
    if (shallow) B.box(2.6, 0.12, 0.12, -len * 0.08, 4.4, 0, PAL.wood);
    hull.add(K.mesh(B, 'wreck-hull'));
    yield 'wreck:hull';
    if (!shallow) {
      // the mast fallen on the sand, its sail torn, barrels and crates thrown up, a coil of rope
      const mx = (rnd() - 0.5) * 4, mz = beam / 2 + 2.2;
      S.add(new T.CylinderGeometry(0.16, 0.2, 7, 7), S.m4(mx, K.gy(mx, mz) + 0.2, mz, rnd(), 0, Math.PI / 2), PAL.wood);
      sheetQuad(K, [mx - 2.5, K.gy(mx - 2.5, mz + 0.4) + 0.05, mz + 0.4], [mx + 1.5, K.gy(mx + 1.5, mz + 0.4) + 0.05, mz + 0.4], [mx + 2.2, K.gy(mx + 2.2, mz + 2.4) + 0.05, mz + 2.4], [mx - 1.8, K.gy(mx - 1.8, mz + 2.6) + 0.05, mz + 2.6], PAL.sail, { sag: -0.15, n: 4 });
      for (let k = 0; k < 4; k++) { const a = rnd() * TAU, d = 3 + rnd() * 4, x = Math.cos(a) * d, z = Math.sin(a) * d; if (rnd() < 0.5) barrel(K, x, K.gy(x, z), z, 0.3, 0.8, rnd() < 0.6); else crate(K, x, K.gy(x, z) - 0.1, z, 0.6 + rnd() * 0.3, rnd()); }
      K.post(len * 0.42, 0, 1.2); K.post(-len * 0.42, 0, 1.2);
    } else {
      // weed on the hull and the bottom round it, a float on the surface above
      for (let k = 0; k < 9; k++) { const x = (rnd() - 0.5) * len, z = (rnd() - 0.5) * beam * 1.6; S.box(0.08, 0.9 + rnd() * 1.4, 0.3, x, K.gy(x, z), z, PAL.weed, rnd() * TAU); }
    }
    // the hold's chest (dived for in the shallows)
    const cz = shallow ? 0 : 0.2, box = chest(K, len * 0.15, gy0 + (shallow ? 0.75 : 0.25), cz, rnd() * 0.6 - 0.3 + Math.PI, { wood: PAL.woodD });
    K.group.add(box.object); K.target('chest', box.object);
    K.thing({ kind: 'chest', act: 'open', at: [len * 0.15, gy0 + 0.9, cz], radius: 1.0, reach: shallow ? 6 : 3.5, name: shallow ? 'baú no porão' : 'baú do naufrágio', target: { site: site.id, what: 'chest' }, swim: shallow });
    K.target('hull', hull);
    const sign = shallow ? null : signPost(K, beam + 2.4, -len * 0.45, { ry: 0.5 });
    return { fy: gy0, sign, far: shallow ? 'mast' : 'hull', farH: shallow ? 5 : 3, clearR: shallow ? 0 : site.r, apply(env, dt) { box.set(env.taken ? 1 : 0); box.update(dt); } };
  },

  *spring(K, site) {
    const { S, T, rnd } = K;
    // the pool in a ring of mossy rocks, a spout on its uphill side, the water running away downhill
    let up = [0, 1], best = -Infinity;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, y = K.gy(Math.cos(a) * 3, Math.sin(a) * 3); if (y > best) { best = y; up = [Math.cos(a), Math.sin(a)]; } }
    const gy0 = K.gy(0, 0), level = Math.min(gy0, ...[0, 1, 2, 3, 4, 5].map((k) => K.gy(Math.cos(k) * 1.3, Math.sin(k) * 1.3))) - 0.08;
    S.cyl(1.55, 1.4, 0.3, 14, 0, level - 0.32, 0, PAL.earthD);
    for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU + rnd() * 0.2, x = Math.cos(a) * 1.75, z = Math.sin(a) * 1.75; rock(K, x, K.gy(x, z) + 0.1, z, 0.45 + rnd() * 0.25, { col: k % 3 ? PAL.rock : PAL.rock2 }); if (rnd() < 0.5) S.box(0.5, 0.06, 0.4, x, K.gy(x, z) + 0.42, z, PAL.moss, a); }
    const sx = up[0] * 2.3, sz = up[1] * 2.3, sy = K.gy(sx, sz);
    S.box(1.1, 1.3, 0.7, sx, sy - 0.2, sz, PAL.stone2, Math.atan2(-up[1], up[0]) + Math.PI / 2); S.box(0.16, 0.12, 0.6, sx - up[0] * 0.55, sy + 0.8, sz - up[1] * 0.55, PAL.bronze, Math.atan2(-up[1], up[0]) + Math.PI / 2);
    K.post(sx, sz, 0.6);
    for (let k = 0; k < (K.phone ? 4 : 9); k++) { const a = rnd() * TAU, d = 2.4 + rnd() * 1.2, x = Math.cos(a) * d, z = Math.sin(a) * d, y = K.gy(x, z); for (let f = 0; f < 4; f++) { const fa = f * 1.57 + rnd(); sheetQuad(K, [x, y, z], [x + 0.1, y, z + 0.1], [x + Math.cos(fa) * 0.7, y + 0.55, z + Math.sin(fa) * 0.7], [x + Math.cos(fa) * 0.6 - 0.1, y + 0.6, z + Math.sin(fa) * 0.6], PAL.frond, { sag: -0.06, n: 1 }); } }
    yield 'spring:rocks';
    // the water: the pool's face, the stream falling from the spout, the brook running off downhill
    const waterMat = new T.MeshBasicMaterial({ color: new T.Color('#6ae8f0'), transparent: true, opacity: 0.8, depthWrite: false }); K.mats.push(waterMat);
    const pool = new T.Mesh(new T.CircleGeometry(1.45, 20).rotateX(-Math.PI / 2), waterMat); pool.position.y = level; K.group.add(pool); K.geos.push(pool.geometry);
    const foamMat = new T.MeshBasicMaterial({ color: new T.Color('#ffffff'), transparent: true, opacity: 0.5, depthWrite: false }); K.mats.push(foamMat);
    const ring = new T.Mesh(new T.RingGeometry(0.15, 0.32, 16).rotateX(-Math.PI / 2), foamMat); ring.position.set(sx - up[0] * 1.35, level + 0.01, sz - up[1] * 1.35); K.group.add(ring); K.geos.push(ring.geometry);
    const fallTop = sy + 0.78, fallX = sx - up[0] * 0.95, fallZ = sz - up[1] * 0.95;
    const fall = new T.Mesh(new T.CylinderGeometry(0.07, 0.1, 1, 6, 1, true), waterMat); fall.position.set(fallX - up[0] * 0.2, (fallTop + level) / 2, fallZ - up[1] * 0.2); fall.scale.y = fallTop - level; K.group.add(fall); K.geos.push(fall.geometry);
    // the brook: a ribbon down the slope from the pool's low side
    const brook = [];
    let bx = -up[0] * 1.5, bz = -up[1] * 1.5;
    for (let k = 0; k < 9; k++) {
      let bestD = null, bestY = Infinity;
      for (let a = 0; a < 10; a++) { const ang = Math.atan2(-up[1], -up[0]) + (a - 4.5) * 0.18, nx = bx + Math.cos(ang) * 0.7, nz = bz + Math.sin(ang) * 0.7, y = K.gy(nx, nz); if (y < bestY) { bestY = y; bestD = [nx, nz]; } }
      brook.push([bx, K.gy(bx, bz) + 0.03, bz]); [bx, bz] = bestD;
    }
    const bpos = [];
    for (let k = 0; k + 1 < brook.length; k++) {
      const [x0, y0, z0] = brook[k], [x1, y1, z1] = brook[k + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l * 0.22, nz = (x1 - x0) / l * 0.22;
      bpos.push(x0 - nx, y0, z0 - nz, x1 - nx, y1, z1 - nz, x1 + nx, y1, z1 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x0 + nx, y0, z0 + nz);
    }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(bpos, 3));
    const brookMesh = new T.Mesh(bg, waterMat); K.group.add(brookMesh); K.geos.push(bg);
    K.thing({ kind: 'place', act: 'drink', at: [fallX, fallTop - 0.2, fallZ], radius: 0.8, reach: 3, name: 'bica da nascente', target: { site: site.id, what: 'spring' } });
    const spout = new T.Group(); const SP = parts(K.kit); SP.box(1.1, 1.3, 0.7, 0, -0.2, 0, PAL.stone2); spout.add(K.mesh(SP, 'spout')); spout.position.set(sx, sy, sz); spout.rotation.y = Math.atan2(-up[1], up[0]) + Math.PI / 2; K.group.add(spout); K.target('spring', spout);
    const sign = signPost(K, 3.2, -3.6, { ry: 0.4 });
    return {
      fy: gy0, sign, far: null, clearR: site.r + 0.5,
      apply(env) {
        const ts = env.ts ?? env.t;
        ring.scale.setScalar(1 + 0.25 * Math.sin(ts * 6)); foamMat.opacity = 0.35 + 0.2 * Math.sin(ts * 6 + 1);
        waterMat.color.setRGB(0.42 + 0.04 * Math.sin(ts * 2), 0.88, 0.93);
        fall.rotation.y = ts * 4;
      },
    };
  },

  *camp(K, site) {
    const { S, T, rnd } = K;
    const fx = 0, fz = 0.6, fyy = K.gy(fx, fz);
    // the fire ring, cold: stones, ash, charred logs
    for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; rock(K, fx + Math.cos(a) * 0.75, fyy + 0.06, fz + Math.sin(a) * 0.75, 0.2, { col: k % 2 ? PAL.rock : PAL.rockD }); }
    S.cyl(0.62, 0.66, 0.05, 10, fx, fyy - 0.01, fz, PAL.ash);
    for (let k = 0; k < 3; k++) S.add(new T.CylinderGeometry(0.06, 0.07, 0.8, 5), S.m4(fx, fyy + 0.08, fz, k * 1.1, 0, Math.PI / 2), PAL.black);
    // a lean-to of poles and a torn tarp, a bedroll, a pot on its tripod, a crate turned for a seat
    const lx = -2.2, lz = 1.6, ly = K.gy(lx, lz);
    pole(K, lx - 1.1, ly - 0.2, lz + 0.8, 2.0, 0.06, PAL.wood, -0.25); pole(K, lx + 1.1, ly - 0.2, lz + 0.8, 2.0, 0.06, PAL.wood, -0.25);
    S.add(new T.CylinderGeometry(0.05, 0.05, 2.4, 5), S.m4(lx, ly + 1.75, lz + 0.35, 0, 0, Math.PI / 2), PAL.wood);
    sheetQuad(K, [lx - 1.2, ly + 1.75, lz + 0.35], [lx + 1.2, ly + 1.75, lz + 0.35], [lx + 1.3, ly + 0.05, lz - 1.1], [lx - 1.3, ly + 0.05, lz - 1.1], rnd() < 0.5 ? PAL.cloth : PAL.clothD, { sag: 0.15 });
    S.box(0.7, 0.2, 1.8, lx, ly, lz - 0.2, PAL.red);
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3; pole(K, fx + 1.5 + Math.cos(a) * 0.35, K.gy(fx + 1.5, fz) - 0.05, fz + Math.sin(a) * 0.35, 1.2, 0.03, PAL.woodD, Math.sin(a) * 0.25, -Math.cos(a) * 0.25); }
    S.cyl(0.22, 0.18, 0.3, 8, fx + 1.5, K.gy(fx + 1.5, fz) + 0.45, fz, PAL.iron);
    crate(K, 1.4, K.gy(1.4, -0.9), -0.9, 0.55, 0.4);
    K.post(lx, lz, 1.0); K.post(fx, fz, 0.85);
    const box = chest(K, 2.4, K.gy(2.4, 1.8), 1.8, Math.PI + 0.5, { w: 0.7, h: 0.42, d: 0.45 });
    K.group.add(box.object); K.target('chest', box.object);
    K.thing({ kind: 'chest', act: 'open', at: [2.4, K.gy(2.4, 1.8) + 0.6, 1.8], radius: 0.7, reach: 3, name: 'caixa do acampamento', target: { site: site.id, what: 'chest' } });
    const sign = signPost(K, -1.8, -3.6, { ry: 0.3 });
    return { fy: fyy, sign, smoke: { at: [fx, fyy + 0.2, fz], kind: 'wisp', when: 'untaken' }, clearR: site.r, apply(env, dt) { box.set(env.taken ? 1 : 0); box.update(dt); } };
  },

  *castaway(K, site) {
    const { S, T, rnd } = K;
    // the shelter: an A of poles, fronds laid over it; a stone ring and the signal fire; stones on the sand saying it
    const hx = -1.6, hz = 1.0, hy = K.gy(hx, hz);
    for (const s of [-1, 1]) { pole(K, hx + s * 1.0, hy - 0.2, hz - 1.1, 2.1, 0.06, PAL.wood, 0, -s * 0.45); pole(K, hx + s * 1.0, hy - 0.2, hz + 1.1, 2.1, 0.06, PAL.wood, 0, -s * 0.45); }
    S.add(new T.CylinderGeometry(0.05, 0.05, 2.5, 5), S.m4(hx, hy + 1.65, hz, Math.PI / 2, 0, Math.PI / 2), PAL.wood);
    for (const s of [-1, 1]) sheetQuad(K, [hx, hy + 1.7, hz - 1.3], [hx, hy + 1.7, hz + 1.3], [hx + s * 1.25, hy + 0.05, hz + 1.3], [hx + s * 1.25, hy + 0.05, hz - 1.3], s > 0 ? PAL.frond : PAL.frondD, { sag: 0.1 });
    K.post(hx, hz, 1.2);
    const fx = 1.4, fz = 0.6, fyy = K.gy(fx, fz);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; rock(K, fx + Math.cos(a) * 0.7, fyy + 0.06, fz + Math.sin(a) * 0.7, 0.2); }
    for (let k = 0; k < 6; k++) { const a = k * TAU / 6; S.add(new T.CylinderGeometry(0.05, 0.07, 1.3, 5), S.m4(fx + Math.cos(a) * 0.2, fyy + 0.5, fz + Math.sin(a) * 0.2, -a, 0, 0.4), PAL.woodD); }
    const fire = flames(K, fx, fyy + 0.1, fz, 0.9);
    K.post(fx, fz, 0.8);
    // S O S in stones on the sand, toward the sea (the place faces the landing)
    const S_ = [1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1];
    [S_, [1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1], S_].forEach((g, li) => g.forEach((on, i) => { if (!on) return; const x = -1.6 + li * 1.4 + (i % 3) * 0.38, z = -2.4 - Math.floor(i / 3) * 0.38; rock(K, x, K.gy(x, z) + 0.04, z, 0.14, { col: PAL.bone, squash: 0.6 }); }));
    // a tally post
    S.box(0.16, 1.4, 0.16, -3.2, K.gy(-3.2, -0.4) - 0.2, -0.4, PAL.woodG); for (let k = 0; k < 6; k++) S.box(0.18, 0.025, 0.03, -3.2, K.gy(-3.2, -0.4) + 0.4 + k * 0.12, -0.49, PAL.black);
    yield 'castaway:camp';
    // the castaway: one of the remade people, standing by the fire, waving when one comes near
    let av = null;
    try { av = createAvatar(K.kit, { avatar: Math.floor(rnd() * 2), tone: Math.floor(rnd() * 6) }); } catch { av = null; }
    const px = 0.2, pz = -0.2, py = K.gy(px, pz);
    if (av) { K.group.add(av.root); av.set({ pos: [px, py, pz], yaw: Math.PI }); av.snap(0); K.disposers.push(() => av.dispose()); K.target('castaway', av.root); }
    K.thing({ kind: 'place', act: 'embark', at: [px, py + 1.4, pz], radius: 0.7, reach: 4, name: 'náufrago', target: { site: site.id, what: 'castaway' } });
    let waved = 0;
    const sign = null;
    return {
      fy: py, sign, smoke: { at: [fx, fyy + 0.4, fz], kind: 'signal', when: 'untaken' }, far: null, clearR: site.r + 1,
      apply(env, dt) {
        const gone = env.st.taken !== undefined || env.st.landed !== undefined;
        fire.set(gone ? 0 : 1); fire.update(env.ts, env.lamps);
        if (av) {
          av.root.visible = !gone;
          if (!gone) {
            // the castaway turns to whoever comes, and waves when they are near (the body lives in the place's frame)
            const e = env.eye, wx = K.W(px, pz), d = e ? Math.hypot(e[0] - wx[0], e[2] - wx[1]) : 999;
            const yaw = e && d < 60 ? Math.atan2(-(e[0] - wx[0]), -(e[2] - wx[1])) - site.yaw : Math.PI;
            av.set({ pos: [px, py, pz], yaw, moving: false });
            waved -= dt;
            if (d < 40 && waved <= 0) { av.wave(); waved = 5; }
            av.update(env.ts);
          }
        }
      },
    };
  },

  *pirate(K, site) {
    const { S, T, rnd } = K, R = site.r, pr = R * 0.82;
    // the palisade: sharpened stakes in a ring, the gate toward the way in
    const stakes = Math.round((TAU * pr) / (K.phone ? 0.55 : 0.36));
    for (let k = 0; k < stakes; k++) {
      const a = (k / stakes) * TAU, x = Math.cos(a) * pr, z = Math.sin(a) * pr;
      if (z < 0 && Math.abs(x) < 1.8) continue;
      const y = K.gy(x, z), h = 2.4 + rnd() * 0.6;
      S.add(new T.CylinderGeometry(0.02, 0.16, 0.5, 5), S.m4(x, y + h + 0.05, z, 0), PAL.woodL);
      S.add(new T.CylinderGeometry(0.16, 0.18, h + 0.3, 5), S.m4(x, y + h / 2 - 0.15, z, rnd()), k % 2 ? PAL.woodD : PAL.wood);
    }
    for (let k = 0; k < 48; k++) { const a0 = (k / 48) * TAU, a1 = ((k + 1) / 48) * TAU, x0 = Math.cos(a0) * pr, z0 = Math.sin(a0) * pr, x1 = Math.cos(a1) * pr, z1 = Math.sin(a1) * pr; if ((z0 < 0 && Math.abs(x0) < 1.8) || (z1 < 0 && Math.abs(x1) < 1.8)) continue; K.wall(x0, z0, x1, z1, 0.2, K.gy(x0, z0) - 1, K.gy(x0, z0) + 3); S.box(Math.hypot(x1 - x0, z1 - z0), 0.1, 0.1, (x0 + x1) / 2, K.gy((x0 + x1) / 2, (z0 + z1) / 2) + 1.6, (z0 + z1) / 2, PAL.woodD, Math.atan2(-(z1 - z0), x1 - x0)); }
    for (const s of [-1, 1]) { pole(K, s * 1.9, K.gy(s * 1.9, -pr) - 0.3, -pr, 4.2, 0.2, PAL.woodD); K.post(s * 1.9, -pr, 0.25); }
    S.box(4.2, 0.3, 0.3, 0, K.gy(0, -pr) + 3.6, -pr, PAL.woodD);
    yield 'pirate:palisade';
    // tents, striped; a fire; barrels and crates; a rack of oars and cutlasses
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + (k - 1) * 0.9, d = pr * 0.62, x = Math.cos(a) * d, z = Math.sin(a) * d, y = K.gy(x, z), ry = -a + Math.PI / 2, c = Math.cos(ry), s = Math.sin(ry), hl = 1.4, hw2 = 1.3;
      const P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
      sheetQuad(K, P(0, 2.1, -hl), P(0, 2.1, hl), P(-hw2, 0, hl), P(-hw2, 0, -hl), k % 2 ? PAL.red : PAL.cloth, { sag: 0.12 });
      sheetQuad(K, P(0, 2.1, hl), P(0, 2.1, -hl), P(hw2, 0, -hl), P(hw2, 0, hl), k % 2 ? PAL.cloth : PAL.red, { sag: 0.12 });
      K.post(x, z, 1.3);
    }
    const fx = 0, fz = 0.4, fyy = K.gy(fx, fz);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; rock(K, fx + Math.cos(a) * 1.0, fyy + 0.08, fz + Math.sin(a) * 1.0, 0.26); }
    const fire = flames(K, fx, fyy + 0.05, fz, 1.2);
    K.post(fx, fz, 1.1);
    for (let k = 0; k < 6; k++) { const a = rnd() * TAU, d = 2.5 + rnd() * (pr - 4), x = Math.cos(a) * d, z = Math.sin(a) * d; if (z < -pr + 2 && Math.abs(x) < 2.5) continue; if (rnd() < 0.6) barrel(K, x, K.gy(x, z), z); else crate(K, x, K.gy(x, z) - 0.05, z, 0.7, rnd()); K.post(x, z, 0.45); }
    // the flag on its pole: lowered when the camp is cleared
    const fpx = -pr * 0.45, fpz = -pr * 0.2, fpy = K.gy(fpx, fpz);
    pole(K, fpx, fpy - 0.3, fpz, 7.2, 0.09, PAL.woodD); K.post(fpx, fpz, 0.2);
    const flag = createFlag(K.kit, { w: 1.6, h: 1.0, color: PAL.black, nu: 10, nv: 3 });
    flag.group.position.set(fpx, fpy + 6.7, fpz); K.group.add(flag.group); K.disposers.push(() => flag.dispose?.());
    const box = chest(K, 0, K.gy(0, pr * 0.45), pr * 0.45, Math.PI, { wood: PAL.woodD, band: PAL.gold });
    K.group.add(box.object); K.target('chest', box.object); K.post(0, pr * 0.45, 0.6);
    K.thing({ kind: 'chest', act: 'open', at: [0, K.gy(0, pr * 0.45) + 0.7, pr * 0.45], radius: 0.8, reach: 3, name: 'baú dos piratas', target: { site: site.id, what: 'chest' } });
    const sign = signPost(K, 3.4, -pr - 2.2, { ry: 0.2 });
    let flagK = 1;
    return {
      fy: fyy, sign, smoke: { at: [fx, fyy + 0.8, fz], kind: 'fire', when: 'uncleared' }, far: null, clearR: R + 1,
      apply(env, dt) {
        const quiet = env.st.cleared !== undefined || env.st.taken !== undefined;
        flagK = approach(flagK, quiet ? 0 : 1, dt, 0.7);
        flag.group.position.y = fpy + 1.0 + 5.7 * ease(flagK); flag.group.visible = flagK > 0.03;
        flag.update?.(env.ts, env.wind ?? [3, 0]);
        fire.set(quiet ? 0 : 1); fire.update(env.ts, env.lamps);
        box.set(env.taken ? 1 : 0); box.update(dt);
      },
    };
  },

  *lair(K, site) {
    const { S, T, rnd } = K, R = site.r;
    // the den: a heap of rock with a low dark mouth, trampled earth before it, bones everywhere, claw marks
    const dz = 1.5, dy = K.gy(0, dz);
    S.cyl(R * 0.55, R * 0.6, 0.06, 14, 0, K.gy(0, -1) - 0.03, -1, PAL.earthD);
    for (let k = 0; k < (K.phone ? 7 : 12); k++) {
      const a = Math.PI * 0.15 + (k / 11) * Math.PI * 1.7, d = 2.6 + rnd() * 0.8, x = Math.cos(a) * d, z = dz + Math.sin(a) * d * 0.8;
      rock(K, x, Math.max(K.gy(x, z), dy - 0.4) + 1.2, z, 1.6 + rnd() * 0.7, { col: k % 2 ? PAL.rock2 : PAL.rockD, squash: 1.1 });
      K.post(x, z, 1.4);
    }
    rock(K, 0, dy + 3.0, dz + 0.6, 2.8, { col: PAL.rock2, squash: 0.55 });
    S.box(2.4, 1.6, 0.2, 0, dy - 0.1, dz + 1.6, PAL.cave);
    for (let k = 0; k < (K.phone ? 10 : 22); k++) { const a = rnd() * TAU, d = 1.5 + rnd() * (R - 3), x = Math.cos(a) * d, z = Math.sin(a) * d - 1; bone(K, x, K.gy(x, z), z, 0.3 + rnd() * 0.5, rnd() * TAU); }
    // a great skull by the mouth
    const sx = 1.8, sz = -0.6, sy = K.gy(sx, sz);
    S.add(new T.IcosahedronGeometry(0.55, 1), S.m4(sx, sy + 0.4, sz, 0.6, 0, 0, 1.2, 0.85, 1), PAL.bone);
    S.add(new T.BoxGeometry(0.9, 0.3, 0.45), S.m4(sx - 0.55, sy + 0.18, sz - 0.25, 0.6), PAL.boneD);
    for (const s of [-1, 1]) S.add(new T.SphereGeometry(0.13, 6, 4), S.m4(sx - 0.3 + s * 0.1, sy + 0.55, sz - 0.5 + s * 0.22, 0), PAL.black);
    for (const s of [-1, 1]) S.add(new T.ConeGeometry(0.1, 0.7, 5), S.m4(sx + 0.2 + s * 0.12, sy + 0.8, sz + s * 0.3, 0, -0.5 * s, 0.6), PAL.boneD);
    K.post(sx, sz, 0.7);
    for (let k = 0; k < 3; k++) S.box(0.06, 0.9, 0.05, -2.1 + k * 0.18, dy + 0.6, dz - 1.6, PAL.black, 0.2);
    yield 'lair:den';
    const box = chest(K, -1.2, K.gy(-1.2, dz - 0.4) - 0.18, dz - 0.4, Math.PI + 0.7, { wood: PAL.woodG });
    K.group.add(box.object); K.target('chest', box.object); K.post(-1.2, dz - 0.4, 0.55);
    K.thing({ kind: 'chest', act: 'open', at: [-1.2, K.gy(-1.2, dz - 0.4) + 0.55, dz - 0.4], radius: 0.8, reach: 3, name: 'baú velho', target: { site: site.id, what: 'chest' } });
    const sign = null;
    return { fy: dy, sign, far: 'mound', farH: 3.5, clearR: R, apply(env, dt) { box.set(env.taken ? 1 : 0); box.update(dt); } };
  },

  *buried(K, site) {
    const { S, T, rnd } = K, y = K.gy(0, 0), pick = Math.floor(rnd() * 3);
    // a low mound and what marks it: a cairn, a post with a cross cut in it, or a dead stump
    S.add(new T.SphereGeometry(1.2, 10, 5, 0, TAU, 0, Math.PI / 2), S.m4(0, y - 0.05, 0, 0, 0, 0, 1, 0.22, 1), PAL.earth);
    if (pick === 0) { for (let k = 0; k < 6; k++) rock(K, 1.4 + Math.cos(k) * 0.25 * (k > 3 ? 0 : 1), K.gy(1.4, 0.4) + 0.15 + (k > 3 ? 0.25 * (k - 3) : 0), 0.4 + Math.sin(k) * 0.25 * (k > 3 ? 0 : 1), 0.22 - (k > 3 ? 0.04 : 0), { col: PAL.stone2 }); K.post(1.4, 0.4, 0.4); }
    else if (pick === 1) { S.box(0.14, 1.3, 0.12, 1.3, K.gy(1.3, 0.3) - 0.2, 0.3, PAL.woodG); S.box(0.5, 0.05, 0.03, 1.3, K.gy(1.3, 0.3) + 0.8, 0.23, PAL.red, 0.7); S.box(0.5, 0.05, 0.03, 1.3, K.gy(1.3, 0.3) + 0.8, 0.23, PAL.red, -0.7); K.post(1.3, 0.3, 0.2); }
    else { S.add(new T.CylinderGeometry(0.22, 0.32, 1.1, 6), S.m4(1.5, K.gy(1.5, -0.2) + 0.4, -0.2), PAL.woodG); for (let k = 0; k < 2; k++) S.add(new T.CylinderGeometry(0.04, 0.07, 0.8, 4), S.m4(1.5, K.gy(1.5, -0.2) + 1.1, -0.2, k * 2, 0, 0.7), PAL.woodG); K.post(1.5, -0.2, 0.35); }
    // when dug: the hole, its heap, the chest up out of it, open
    const dug = new T.Group(); dug.visible = false; K.group.add(dug);
    const HB = parts(K.kit);
    HB.add(new T.CylinderGeometry(0.95, 0.7, 0.05, 12), HB.m4(0, y + 0.005, 0), PAL.cave);
    HB.add(new T.SphereGeometry(0.9, 9, 5, 0, TAU, 0, Math.PI / 2), HB.m4(-1.5, y - 0.05, 0.6, 0, 0, 0, 1.1, 0.55, 0.9), PAL.earth);
    dug.add(K.mesh(HB, 'dug-hole'));
    const box = chest(K, 0.6, y, -0.9, Math.PI + 0.4, { wood: PAL.woodG, w: 0.75, h: 0.46, d: 0.5 });
    box.object.visible = false; K.group.add(box.object); K.target('chest', box.object);
    let rise = 0;
    return {
      fy: y, sign: null, far: null, clearR: 2.5,
      apply(env, dt) {
        const taken = env.st.taken !== undefined;
        dug.visible = taken; box.object.visible = taken;
        if (taken) {
          rise = approach(rise, 1, dt, 1.2);
          box.object.position.y = y - 0.55 * (1 - ease(rise));
          box.set(rise > 0.7 ? 1 : 0); box.update(dt);
        } else rise = env.fresh ? 0 : rise;
      },
    };
  },

  *bottle(K, site) {
    const { T } = K, y = K.gy(0, 0);
    const object = new T.Group(); object.position.set(0, y + 0.06, 0); object.rotation.set(0, 0.6, 1.25);
    const B = parts(K.kit);
    B.cyl(0.07, 0.08, 0.26, 9, 0, 0, 0, [['#8ad0a8', '#a8f0c8'][0], '#a8f0c8']); B.cyl(0.03, 0.07, 0.08, 9, 0, 0.26, 0, [['#8ad0a8', '#a8f0c8'][0], '#a8f0c8']); B.cyl(0.026, 0.026, 0.05, 6, 0, 0.34, 0, PAL.woodL);
    B.cyl(0.04, 0.04, 0.18, 6, 0, 0.04, 0, PAL.cloth);
    object.add(K.mesh(B, 'bottle')); K.group.add(object); K.target('chest', object);
    const glint = glowSprite(T, '#ffffff', 0.5, 0.6); glint.position.set(0, y + 0.2, 0); K.group.add(glint); K.glows.push(glint);
    K.thing({ kind: 'chest', act: 'open', at: [0, y + 0.25, 0], radius: 0.5, reach: 2.6, name: 'garrafa lacrada', target: { site: site.id, what: 'chest' } });
    return {
      fy: y, sign: null, far: null, clearR: 0,
      apply(env) { const gone = env.taken; object.visible = !gone; glint.visible = !gone; glint.material.opacity = 0.35 + 0.35 * Math.max(0, Math.sin((env.ts ?? 0) * 2.3)); },
    };
  },
};
