// The dungeons: a wave-3 deepening of the wave-2 places. A dungeon is a place (a cave, a ruin, a ship's hold, a mine)
// with a puzzle whose drawing is no longer one room but a chain of chambers the walker makes its way through — the
// entrance hall (and the guard's den), then a wet squeeze or a stair, and finally the rules' own puzzle room, whose
// chest is the prize. The rules do not change: the site still has one puzzle, one chest that opens when the puzzle is
// solved and the foes beaten, one hostile flag (the something that guards it). Everything here is the art layered over
// those rules, in the same kit as `sites-kinds.js`.
//
// The layout is a pure function of the site (no three.js), so it is tested in node; the drawing reuses the pieces of
// `sites-build.js` and is built over frames like every other place. A place is a dungeon only when it is rolled so by
// its own id and its kind; the rest keep the wave-2 single room.
import { PAL, stoneWall, wallFor, rock, flames, arch } from './sites-build.js';
import { glowSprite } from './places.js';

const hashOf = (s) => { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const round1 = (v) => Math.round(v * 10) / 10;

/** The kind → the dungeon's own material: what its chambers read as. */
export const DUNGEON_FLAVOR = { cave: 'cavern', ruin: 'crypt', wreck: 'hold', mine: 'mine' };
export const DUNGEON_KINDS = new Set(Object.keys(DUNGEON_FLAVOR));
/** The flavor → the `sites-rooms.js` SKINS key the depth room is built in. */
export const FLAVOR_SKIN = { cavern: 'cave', crypt: 'ruin', hold: 'hold', mine: 'mine' };
/** The flavor's signature chamber: the thing one makes one's way through before the puzzle room. */
const SIGNATURE = { cavern: 'flood', crypt: 'stair', hold: 'flood', mine: 'stair' };

/**
 * Whether a place is a dungeon. Unrolled places (no puzzle) and a wreck one dives to are never; a mine always; a
 * puzzle-holding cave, ruin or hold about half the time (more on wilder lands), deterministic by its id.
 */
export function dungeonRoll(site) {
  if (!site?.puzzle || !DUNGEON_KINDS.has(site.kind)) return false;
  if (site.kind === 'wreck' && site.shallow) return false;
  if (site.kind === 'mine') return true;
  return rngOf(hashOf(site.id))() < 0.45 + site.tier * 0.15;
}

/**
 * The dungeon's plan, in the place's own frame (x right of where it faces, z ahead). Rooms are listed from the depth
 * room (the innermost, index 0, the rules' own box) out to the entrance; `doors` are the interior cross walls between
 * the front chambers, each with a gap in x; `entrance` is the mouth one walks in by. Room z runs `z0` (toward the back,
 * lower) to `z1` (toward the entrance, higher). Pure and deterministic.
 */
export function dungeonOf(site) {
  if (!dungeonRoll(site)) return null;
  const r = site.r, half = 0.55 * r, hw = 0.55 * r;
  const n = site.kind === 'wreck' ? 2 : site.tier >= 2 ? 3 : 2;
  const D = Math.max(4.5, round1(0.6 * r));
  const flavor = DUNGEON_FLAVOR[site.kind];
  const rooms = [{ i: 0, kind: 'depth', x0: -hw, x1: hw, z0: -half, z1: half }];
  const frontN = n - 1;
  // The signature chamber sits right before the puzzle room; the guard (the den of the foe) holds the door.
  const kinds = frontN === 1 ? [site.hostile ? 'guard' : SIGNATURE[flavor]] : [SIGNATURE[flavor], 'guard'];
  for (let k = 1; k <= frontN; k++) rooms.push({ i: k, kind: kinds[k - 1], x0: -hw, x1: hw, z0: half + (k - 1) * D, z1: half + k * D });
  const doors = [];
  for (let k = 1; k <= frontN - 1; k++) doors.push({ z: half + k * D, gap: [-1.0, 1.0], via: 'open' });
  const entrance = { z: half + frontN * D, gap: [-1.6, 1.6] };
  const area = round1(rooms.reduce((a, m) => a + (m.x1 - m.x0) * (m.z1 - m.z0), 0));
  const pieces = n * 26 + doors.length * 8;
  return { id: site.id, flavor, kind: site.kind, r, half, hw, n, D, rooms, doors, entrance, signature: SIGNATURE[flavor], area, pieces };
}

// ---- the drawing ----------------------------------------------------------------------------------------------------

const L = (x, z) => [x, -z]; // rules frame → the place's three-local frame (as sites-rooms.js does)

/** A wall of heaped rock along a line (a cavern's side), a mouth left open at the gaps. */
function rockWall(K, x0, z0, x1, z1, fy, H, gaps) {
  const Lg = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / Lg, uz = (z1 - z0) / Lg, nx = -uz, nz = ux;
  const inGap = (a) => gaps.some(([g0, g1]) => a > g0 - 0.3 && a < g1 + 0.3);
  for (let a = 0; a <= Lg + 0.01; a += K.phone ? 2.2 : 1.6) {
    if (inGap(a)) continue;
    const x = x0 + ux * a + nx * 0.4, z = z0 + uz * a + nz * 0.4;
    rock(K, x, fy + 0.6, z, 1.3 + K.rnd() * 0.5, { col: PAL.rock2, squash: 1.1 });
    rock(K, x + nx * 0.3, fy + H * 0.7, z + nz * 0.3, 1.0 + K.rnd() * 0.5, { col: PAL.rock, squash: 0.9 });
  }
  for (const [g0, g1] of gaps) {
    for (const a of [g0 - 0.5, g1 + 0.5]) rock(K, x0 + ux * a, fy + 1.2, z0 + uz * a, 1.0, { col: PAL.rockD, squash: 1.5 });
  }
}

/** A timber wall (a hold's planks or a mine's props) along a line: posts and a beam, the gap left as the door. */
function timberWall(K, x0, z0, x1, z1, fy, H, gaps) {
  const { S } = K, Lg = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / Lg, uz = (z1 - z0) / Lg, ry = Math.atan2(-uz, ux);
  const inGap = (a) => gaps.some(([g0, g1]) => a > g0 - 0.2 && a < g1 + 0.2);
  for (let a = 0.3; a <= Lg - 0.3; a += 0.9) {
    if (inGap(a)) continue;
    S.box(0.18, H, 0.18, x0 + ux * a, fy, z0 + uz * a, PAL.woodD, ry);
  }
  let a = 0;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > a + 0.05) S.box(g0 - a, 0.22, 0.2, x0 + ux * ((a + g0) / 2), fy + H - 0.1, z0 + uz * ((a + g0) / 2), PAL.wood, ry);
    a = Math.max(a, g1);
  }
  if (a < Lg - 0.05) S.box(Lg - a, 0.22, 0.2, x0 + ux * ((a + Lg) / 2), fy + H - 0.1, z0 + uz * ((a + Lg) / 2), PAL.wood, ry);
}

/** The wall of a front chamber, in the flavour's material. */
function* chamberWall(K, plan, x0, z0, x1, z1, fy, gaps) {
  const H = 3.0, gapsAlong = gaps.map(([a, b]) => [a + plan.hw, b + plan.hw]);
  if (plan.flavor === 'cavern' || plan.flavor === 'mine') {
    rockWall(K, x0, z0, x1, z1, fy, H, gapsAlong);
    wallFor(K, x0, z0, x1, z1, fy, H, 0.7, gapsAlong);
  } else if (plan.flavor === 'hold') {
    timberWall(K, x0, z0, x1, z1, fy, H, gapsAlong);
    wallFor(K, x0, z0, x1, z1, fy, H, 0.4, gapsAlong);
  } else {
    stoneWall(K, x0, z0, x1, z1, fy - 0.15, H + 0.15, 0.6, { cols: [PAL.stone2, PAL.stone3], broken: 0.15, moss: 0.2, gaps: gapsAlong });
    wallFor(K, x0, z0, x1, z1, fy, H, 0.6, gapsAlong);
  }
  yield 'dungeon:wall';
}

/**
 * The front chambers of a dungeon, drawn before the depth room (the caller builds the depth room after). `fy` is the
 * floor the caller terraced for the whole chain. The caller runs the returned `apply` beside the room's own.
 */
export function* buildDungeon(K, plan, fy) {
  const { S, T } = K;
  const torches = [];
  const glints = [];
  // the interior cross walls between the front chambers (the depth room's own front wall is the puzzle's door)
  for (const d of plan.doors) {
    const [, tz] = L(0, d.z);
    yield* chamberWall(K, plan, -plan.hw, tz, plan.hw, tz, fy, [d.gap]);
  }
  // the front chambers' dressing, by their kind
  for (const rm of plan.rooms) {
    if (rm.i === 0) continue;
    const midX = (rm.x0 + rm.x1) / 2, midZ = (rm.z0 + rm.z1) / 2, [mx, mz] = L(midX, midZ);
    const depth = Math.abs(rm.z1 - rm.z0);
    if (rm.kind === 'flood') {
      // a wet floor: a dark still sheet of water over the chamber
      const water = new T.Mesh(new T.PlaneGeometry(2 * plan.hw - 0.6, depth - 0.6).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: new T.Color('#1f6674'), transparent: true, opacity: 0.72, depthWrite: false }));
      water.position.set(mx, fy + 0.06, mz); K.add(water); K.geos.push(water.geometry); K.mats.push(water.material);
      const glint = glowSprite(T, '#7adce0', 5, 0.16); glint.position.set(mx, fy + 0.09, mz); K.add(glint); K.glows.push(glint); glints.push(glint);
    } else if (rm.kind === 'guard') {
      // the den: two torches by the door
      for (const s of [-1, 1]) { S.box(0.12, 0.5, 0.3, mx + s * (plan.hw - 1.0), fy + 1.7, mz, PAL.iron); torches.push(flames(K, mx + s * (plan.hw - 1.0), fy + 2.05, mz, 0.3)); }
    } else if (rm.kind === 'stair') {
      // a portal on the way down into the depth (the dungeon itself is entered down the terrace's stair): two piers
      // and a lintel over the door, read as the mouth of a shaft or a crypt's gate
      const [, az] = L(0, rm.z1 - 0.4);
      arch(K, -1.1, az, 1.1, az, fy, fy + 2.6, 0.5, { cols: [PAL.stone2, PAL.stone3] });
    }
    K.post(mx, mz, plan.flavor === 'cavern' ? 0.7 : 0.4);
    yield 'dungeon:chamber';
  }
  const [sx, sz] = L(plan.hw + 1.6, plan.entrance.z);
  return {
    sign: { x: sx, z: sz },
    clearR: Math.min(44, plan.entrance.z + 2),
    apply(env, dt) {
      for (const f of torches) { f.set(env.lamps > 0.05 ? 1 : 0.6); f.update(env.ts ?? env.t, env.lamps); }
      for (const g of glints) g.material.opacity = 0.12 + 0.08 * Math.max(0, Math.sin((env.ts ?? 0) * 2.1));
    },
  };
}
