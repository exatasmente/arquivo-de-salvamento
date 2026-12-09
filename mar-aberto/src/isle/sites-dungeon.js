// The dungeons: a wave-3 deepening of the wave-2 places. A dungeon is a place (a cave, a ruin, a ship's hold, a mine)
// with a puzzle whose drawing is no longer one room but a chain of chambers the walker makes its way through — the
// entrance hall (and the guard's den), then a wet squeeze or a stair, and finally the rules' own puzzle room, whose
// chest is the prize. The rules do not change: the site still has one puzzle, one chest that opens when the puzzle is
// solved and the foes beaten, one hostile flag (the something that guards it). Everything here is the art layered over
// those rules, in the same kit as `sites-kinds.js` — except the doors between the chambers, which the guard holds:
// a door stands shut while the chamber before it (from the entrance) is unbeaten, and a guard's door opens only once
// there is no guard left standing — the site's foes all beaten, or no foe at all (`guarded`, read live by the page
// and handed in as `env.dungeon.beaten`). The chamber before the depth room holds its mouth the same way: a flood or
// stair door opens once that chamber's cache is taken. A dungeon whose guard never stood has its door open from the
// first step in. Each front chamber holds one cache — the flood's sunk in its water, the stair's beside its arch, the
// guard's in the den's far corner — and the flood's water is knee-deep: the walker wades it at three-fifths pace.
//
// The plan itself (the rooms, the doors, the caches) is pure and lives in `world/dungeons.js`, because the rules read
// it too; this file re-exports it and draws it. The drawing reuses the pieces of `sites-build.js` and is built over
// frames like every other place. A place is a dungeon only when it is rolled so by its own id and its kind; the rest
// keep the wave-2 single room.
import { PAL, stoneWall, wallFor, rock, flames, arch, approach, ease } from './sites-build.js';
import { glowSprite, parts } from './places.js';
export { DUNGEON_FLAVOR, DUNGEON_KINDS, FLAVOR_SKIN, CACHE_NAMES, dungeonRoll, dungeonOf, dungeonDoorOpen, dungeonDepthDoorOpen, dungeonCaches, dungeonCacheAt } from '../world/dungeons.js';
import { dungeonOf, dungeonDoorOpen, dungeonDepthDoorOpen, dungeonCaches, dungeonCacheAt } from '../world/dungeons.js';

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
  // the doors in the cross walls: stone slabs like the puzzle room's own, sliding into the floor once the chamber
  // before them is beaten (a guard's door, while the guard stands). The wall across the gap holds the walker until
  // the slab has sunk.
  const doorGeo = (() => { const B = parts(K.kit); B.box(1.9, 2.5, 0.4, 0, 0, 0, PAL.stone3); B.box(1.5, 2.1, 0.06, 0, 0.2, -0.2, PAL.stone2); B.box(0.5, 0.5, 0.08, 0, 1.4, -0.23, PAL.copper); const g = B.geometry(); K.geos.push(g); return g; })();
  const doors = [];
  const slab = (gap, tz, name, part) => {
    const object = new T.Group(); object.position.set(0, fy, tz);
    const m = K.meshOf(doorGeo, part); m.scale.x = (gap[1] - gap[0]) / 1.9; object.add(m); K.add(object);
    K.target(`part:${part}`, object);
    const st = { k: 0 };
    K.wall(gap[0], tz, gap[1], tz, 0.25, fy - 0.5, fy + 3, () => st.k < 0.55);
    K.thing({ kind: 'part', part, type: 'door', act: null, at: [0, fy + 1.6, tz], radius: 1.0, reach: 5, name, target: { site: K.site.id, part } });
    return { st, m };
  };
  // the interior cross walls between the front chambers (the depth room's own front wall is the puzzle's door)
  for (let i = 0; i < plan.doors.length; i++) {
    const d = plan.doors[i], [, tz] = L(0, d.z);
    yield* chamberWall(K, plan, -plan.hw, tz, plan.hw, tz, fy, [d.gap]);
    doors.push({ i, ...slab(d.gap, tz, d.via === 'guard' ? 'porta da guarda' : 'porta de pedra', `dungeon-door-${i}`) });
  }
  // the depth room's mouth: a slab in each of the puzzle room's own front gaps, held by the chamber before it — the
  // signature room's cache, or the guard when the den is the only front chamber. The front wall itself is the puzzle
  // room's, so no second wall is drawn here, only the slab and the wall across its gap.
  const depthDoors = [];
  for (let i = 0; i < plan.depthDoors.length; i++) {
    const d = plan.depthDoors[i], [, tz] = L(0, d.z);
    depthDoors.push({ i, ...slab(d.gap, tz, d.via === 'guard' ? 'porta da guarda' : 'porta de pedra', `dungeon-depth-door-${i}`) });
  }
  // a cache per front chamber: a crate with the chamber's name on it, opened once for a few coins and a thing
  const cacheGeo = (() => { const B = parts(K.kit); B.box(0.95, 0.95, 0.95, 0, 0, 0, PAL.woodL); for (const y of [0.12, 0.8]) B.box(0.99, 0.09, 0.99, 0, y, 0, PAL.woodD); const g = B.geometry(); K.geos.push(g); return g; })();
  for (const c of dungeonCaches(plan)) {
    const at = dungeonCacheAt(plan, c.room), [cx, cz] = L(at.x, at.z);
    const object = new T.Group(); object.position.set(cx, fy + 0.48, cz);
    object.add(K.meshOf(cacheGeo, `dungeon-cache-${c.room}`)); K.add(object);
    K.target(`part:dungeon-cache-${c.room}`, object);
    K.post(cx, cz, 0.55);
    K.thing({ kind: 'cache', act: 'cache', part: `dungeon-cache-${c.room}`, at: [cx, fy + 0.7, cz], radius: 0.8, reach: 3, name: c.name, target: { site: K.site.id, part: `dungeon-cache-${c.room}` } });
  }
  // the front chambers' dressing, by their kind
  for (const rm of plan.rooms) {
    if (rm.i === 0) continue;
    const midX = (rm.x0 + rm.x1) / 2, midZ = (rm.z0 + rm.z1) / 2, [mx, mz] = L(midX, midZ);
    const depth = Math.abs(rm.z1 - rm.z0);
    if (rm.kind === 'flood') {
      // a wet floor: a dark still sheet of water over the chamber, knee-deep — the walker wades it at three-fifths pace
      const water = new T.Mesh(new T.PlaneGeometry(2 * plan.hw - 0.6, depth - 0.6).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: new T.Color('#1f6674'), transparent: true, opacity: 0.72, depthWrite: false }));
      water.position.set(mx, fy + 0.06, mz); K.add(water); K.geos.push(water.geometry); K.mats.push(water.material);
      const glint = glowSprite(T, '#7adce0', 5, 0.16); glint.position.set(mx, fy + 0.09, mz); K.add(glint); K.glows.push(glint); glints.push(glint);
      K.slow(mx, mz, 0, 1, plan.hw - 0.3, depth / 2 - 0.3, 0.6);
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
      // the doors read the dungeon's state live: whether a guard still stands, and which caches are taken
      const dun = env.dungeon ?? (env.beaten !== undefined ? { beaten: env.beaten } : undefined);
      for (const f of torches) { f.set(env.lamps > 0.05 ? 1 : 0.6); f.update(env.ts ?? env.t, env.lamps); }
      for (const g of glints) g.material.opacity = 0.12 + 0.08 * Math.max(0, Math.sin((env.ts ?? 0) * 2.1));
      for (const d of doors) {
        d.st.k = approach(d.st.k, dungeonDoorOpen(plan, d.i, dun) ? 1 : 0, dt, 2.4);
        d.m.position.y = -2.45 * ease(d.st.k);
        d.m.visible = d.st.k < 0.995;
      }
      for (const d of depthDoors) {
        d.st.k = approach(d.st.k, dungeonDepthDoorOpen(plan, d.i, dun) ? 1 : 0, dt, 2.4);
        d.m.position.y = -2.45 * ease(d.st.k);
        d.m.visible = d.st.k < 0.995;
      }
    },
  };
}
