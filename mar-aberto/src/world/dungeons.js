// The dungeons' plan: a pure function of the site (no three.js). A dungeon is a place (a cave, a ruin, a ship's hold, a
// mine) with a puzzle whose drawing is no longer one room but a chain of chambers the walker makes its way through —
// the entrance hall (and the guard's den), then a wet squeeze or a stair, and finally the rules' own puzzle room, whose
// chest is the prize. The rules do not change: the site still has one puzzle, one chest that opens when the puzzle is
// solved and the foes beaten, one hostile flag (the something that guards it).
//
// The plan lives here, in the world, because the rules read it too — the doors' trials, the chambers' caches, the
// clearing — while the drawing stays in `isle/sites-dungeon.js`, which re-exports this module. The layout is a pure
// function of the site, so it is tested in node; a place is a dungeon only when it is rolled so by its own id and its
// kind; the rest keep the wave-2 single room.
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
 * Whether a place is a dungeon. Unrolled places (no puzzle) and a wreck one dives to are never; a wreck with a puzzle
 * is always her hold (the puzzle is the hold's own); a mine always; a puzzle-holding cave or ruin about half the time
 * (more on wilder lands), deterministic by its id.
 */
export function dungeonRoll(site) {
  if (!site?.puzzle || !DUNGEON_KINDS.has(site.kind)) return false;
  if (site.kind === 'wreck' && site.shallow) return false;
  if (site.kind === 'wreck') return true;
  if (site.kind === 'mine') return true;
  return rngOf(hashOf(site.id))() < 0.45 + site.tier * 0.15;
}

/**
 * The dungeon's plan, in the place's own frame (x right of where it faces, z ahead). Rooms are listed from the depth
 * room (the innermost, index 0, the rules' own box) out to the entrance; `doors` are the interior cross walls between
 * the front chambers, each with a gap in x; `depthDoors` are the slabs in the depth room's own front wall, held by the
 * chamber before it (the signature room, or the guard's den when it is the only front chamber) — their gaps are the
 * puzzle room's own front gaps, so each slab sits in the doorway the walker uses; `entrance` is the mouth one walks in
 * by. Room z runs `z0` (toward the back, lower) to `z1` (toward the entrance, higher). Pure and deterministic.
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
  // A door sits between two front chambers; `via` is the kind of the chamber on the entrance side of it — the one a
  // walker must beat before the door opens — and `room` is that chamber's index, so the door knows whose trial holds
  // it. With three rooms the outer chamber is the guard's den, so its door is held by the guard; with two rooms there
  // is no interior door (the depth room's own mouth is the puzzle's door, below).
  for (let k = 1; k <= frontN - 1; k++) doors.push({ z: half + k * D, gap: [-1.0, 1.0], via: rooms[k + 1].kind, room: k + 1 });
  // The depth room's mouth: one slab per front gap of the puzzle room (the symbols room has two mouths), held by the
  // chamber before it — the signature room, or the guard's den when it is the only front chamber.
  const frontGaps = site.puzzle === 'symbols'
    ? [[-hw * 0.5 - 0.9, -hw * 0.5 + 0.9], [hw * 0.5 - 0.9, hw * 0.5 + 0.9]]
    : site.puzzle === 'mirrors' ? [[-hw * 0.55 - 0.9, -hw * 0.55 + 0.9]] : [[-1.0, 1.0]];
  const depthDoors = frontGaps.map((gap) => ({ z: half, gap, via: rooms[1].kind, room: 1 }));
  const entrance = { z: half + frontN * D, gap: [-1.6, 1.6] };
  const area = round1(rooms.reduce((a, m) => a + (m.x1 - m.x0) * (m.z1 - m.z0), 0));
  const pieces = n * 26 + (doors.length + depthDoors.length) * 8;
  return { id: site.id, flavor, kind: site.kind, r, half, hw, n, D, rooms, doors, depthDoors, entrance, signature: SIGNATURE[flavor], area, pieces };
}

/**
 * Whether one door stands open, by what holds it. `state` is what the sea knows of this dungeon: { beaten (every foe
 * of the site beaten, or no foe at all), caches (the front chambers' caches taken, by room index) }; a bare boolean
 * stands for { beaten } alone. A guard's door opens once no guard is left standing; a flood or stair door, once that
 * chamber's cache is taken; an unknown door stays shut.
 */
function doorOpenFor(door, state) {
  if (!door) return false;
  const st = typeof state === 'boolean' ? { beaten: state } : state ?? {};
  if (door.via === 'guard') return st.beaten === true;
  if (door.via === 'flood' || door.via === 'stair') return st.caches?.[door.room] !== undefined;
  return false;
}
/** Whether a dungeon's interior door stands open. */
export function dungeonDoorOpen(plan, door, state) { return doorOpenFor(plan?.doors?.[door], state); }
/** Whether a dungeon's depth-room mouth door stands open. */
export function dungeonDepthDoorOpen(plan, door, state) { return doorOpenFor(plan?.depthDoors?.[door], state); }

/** The cache of each front chamber: what it is called. */
export const CACHE_NAMES = { guard: 'caixa do guarda', flood: 'caixa afundada', stair: 'caixa da escada' };
/** The caches a dungeon holds, one per front chamber: { room (the chamber's index), kind, name }. */
export function dungeonCaches(plan) {
  if (!plan) return [];
  return plan.rooms.filter((rm) => rm.i > 0).map((rm) => ({ room: rm.i, kind: rm.kind, name: CACHE_NAMES[rm.kind] ?? 'caixa' }));
}
/**
 * Where a front chamber's cache stands (the place's own frame: x right, z ahead): clear of the door's gap, the
 * stair's arch and the guard's torches — the flood's sunk in its water, the stair's beside its arch, the guard's in the
 * den's far corner.
 */
export function dungeonCacheAt(plan, roomI) {
  const rm = plan?.rooms?.[roomI];
  if (!rm || rm.i === 0) return null;
  const midZ = (rm.z0 + rm.z1) / 2, depth = Math.abs(rm.z1 - rm.z0);
  if (rm.kind === 'flood') return { x: plan.hw - 1.6, z: midZ };
  if (rm.kind === 'stair') return { x: -(plan.hw - 1.6), z: midZ - depth * 0.25 };
  return { x: -(plan.hw - 1.6), z: midZ - depth * 0.3 };
}
