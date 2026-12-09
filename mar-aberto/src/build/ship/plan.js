// The ship's inside and its ways, as numbers both the drawing (inside.js) and the walking (walk.js) read: each
// room's floor, ceiling, ends and furniture, the stairs and ladders as ramps, the doors, and what stands on the deck
// in a walker's way. Pure.
import { SIDE_DECK, DOOR_H } from './house.js';
import { roomFloor, fifeOf, helmPlace } from './gear.js';

export const R = 0.22;       // a walker's radius aboard
export const STEP = 0.45;    // the most the feet rise or fall in one move
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A small hash for the furniture's sides (whole numbers only). */
const hsh = (a, b, c = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 7, 0x27d4eb2f); h ^= h >>> 15; return h >>> 0; };

/**
 * Where across the ladders up a break stand (sol.stairs { kind: 'break' }): one up each side deck where the deck is
 * wide enough to leave a way between them, else one up a side (or the middle, on a deck too narrow for that), or where
 * the mending (settle.js) put it. → [x…]
 */
export function breakXs(L, sol, s) {
  if (s.at) return s.at.xs;
  const lowI = s.i, highI = s.i + s.toward, ze = (L.zOf(lowI) + L.zOf(highI)) / 2, dir = Math.sign(L.zOf(lowI) - L.zOf(highI));
  const half = Math.min(L.deckHalf(ze + dir * 1.3), L.deckHalf(ze)), x = Math.max(0, half - 0.62);
  if (x >= 0.75) return [x, -x];
  const x1 = Math.max(0, half - 0.5);
  return x1 < 0.3 ? [0] : [(hsh(s.i, s.toward + 2, 17) % 2 ? 1 : -1) * x1];
}

/**
 * A door in the face of a raised deck, from the deck below it into the room under it (sol.doors { break: true, i,
 * toward, room }: i the low station, i + toward the high one): where it stands across, clear of the ladders up the
 * break → { z, x, y (the room's floor), top, dir (into the room) }, or null where the face leaves no room for one.
 */
export function breakDoorOf(L, sol, d) {
  const S = sol.stations, lowI = d.i, highI = d.i + d.toward, room = sol.rooms[d.room];
  if (!room || !S[lowI] || !S[highI]) return null;
  const ze = (L.zOf(lowI) + L.zOf(highI)) / 2, dir = Math.sign(L.zOf(highI) - L.zOf(lowI));
  const y = L.soleY(room.level), top = Math.min(y + DOOR_H, L.deckOf(S[highI].top) + L.rise(ze) - 0.12);
  if (top - y < DOOR_H - 0.2) return null;
  // the ladders up this break (as the plan puts them below)
  const bs = sol.stairs.find((q) => q.kind === 'break' && ((q.i === lowI && q.i + q.toward === highI) || (q.i === highI && q.i + q.toward === lowI)));
  const lads = bs ? breakXs(L, sol, bs) : [];
  const w = L.innerTable(y + 0.3);
  for (const x of [0, 0.55, -0.55, 0.85, -0.85, 0.4, -0.4, 0.7, -0.7]) {
    if (L.deckHalf(ze - dir * 0.5) - 0.2 < Math.abs(x) + 0.45 || Math.min(w(ze + dir * 0.3), w(ze + dir * 0.9)) < Math.abs(x) + 0.45) continue;
    if (lads.some((lx) => Math.abs(lx - x) < 0.36 + 0.45 + 0.12)) continue;
    return { z: ze, x, y, top, dir };
  }
  return null;
}

export function shipPlan(L, sol, houses, holes, anchors = null) {
  const S = sol.stations;
  const stOf = (z) => clamp(L.iOf(z), sol.i0, sol.i1);
  const plan = { rooms: [], ramps: [], doors: [], decks: [], houseFloors: [], deckObstacles: [], gaps: [] };

  // ---- rooms ---------------------------------------------------------------------------------------------------------
  for (const r of sol.rooms) {
    const fl = roomFloor(L, r), y = fl.y, wAt = fl.half, z0 = fl.z0, z1 = fl.z1;
    const trunkHole = holes.find((h) => h.trunk && h.stair?.room === r.id) ?? null;
    const ceil = (z) => {
      const i = stOf(z);
      if (S[i].top > r.level) return L.soleY(r.level + 1) - 0.08;
      if (trunkHole && z > trunkHole.z0 && z < trunkHole.z1) return trunkHole.trunk.top - 0.08;
      return L.deckY(z) - 0.08;
    };
    // a room the hull's shape leaves no floor in (the lowest level at a fine end) is bilge: solid, not a room
    const room = { id: r.id, level: r.level, use: r.use, i0: r.i0, i1: r.i1, y, z0, z1, half: wAt, ceil, furniture: [], lamps: [], ends: { fore: null, aft: null }, void: fl.void };
    plan.rooms.push(room);
  }

  // ---- ramps: companionways, a trunk's steps, a house's stair, ladders between levels and decks ---------------------------
  const ramp = (o) => { const r = { half: 0.36, x: 0, ...o }; plan.ramps.push(r); return r; };
  for (const h of holes) {
    const s = h.stair, room = plan.rooms[s.room];
    if (!room) continue;
    if (s.kind === 'companion') { const up = h.dir < 0 ? h.z0 : h.z1, dn = h.dir < 0 ? h.z1 - 0.12 : h.z0 + 0.12; ramp({ kind: 'companion', room: room.id, x: h.x ?? 0, zTop: up, yTop: L.deckY(up) + L.camberAt(up, h.x ?? 0), zBot: dn, yBot: room.y, deck: true, half: Math.min(0.36, h.half - 0.04) }); }
    else if (s.kind === 'trunk') {
      // down from its door: the aft end, or the forward one
      const H = h.trunk, fore = H.door?.face === 'fore', ze = fore ? H.zA : H.zB, k = fore ? 1 : -1;
      const top = L.deckY(ze) + L.camber * 0.5;
      // (steeper where the room under it is short: its foot on the floor, clear of the far bulkhead)
      const room1 = k < 0 ? ze - (room.z0 + 0.3) : room.z1 - 0.3 - ze, run = Math.min(clamp((top - room.y) / 1.45, 0.9, 1.4), Math.max(0.9, room1));
      // a door in the bulkhead its top stands against (a room beyond, with floor): the steps to one side, the door the other
      const endI = fore ? room.i1 + 1 : room.i0;
      const walled = sol.doors.some((d) => d.bulkhead && d.i === endI && d.between.includes(room.id) && d.between.some((o) => o !== room.id && !plan.rooms[o].void));
      const x = walled ? (hsh(s.i, room.id, 13) % 2 ? 1 : -1) * 0.22 : 0;
      // its foot must land on the room's floor (a trunk over the bilge at a fine end has none under it)
      if (room.void || ze + k * run < room.z0 + 0.3 || ze + k * run > room.z1 - 0.3) continue;
      ramp({ kind: 'trunk', room: room.id, house: H.id, x, zTop: ze - k * 0.02, yTop: top, zBot: ze + k * run, yBot: room.y, deck: true, half: walled ? 0.3 : 0.36 });
    } else if (s.kind === 'house') { const fore = h.top === 'z0'; ramp({ kind: 'house', room: room.id, house: h.inHouse.id, x: h.x ?? 0, half: h.steep ? 0.32 : 0.36, zTop: fore ? h.z0 : h.z1, yTop: h.inHouse.floor, zBot: fore ? h.z1 - 0.1 : h.z0 + 0.1, yBot: room.y }); }
  }
  for (const s of sol.stairs) {
    if (s.kind === 'ladder' && s.at) {
      // where the mending (settle.js) found room for it
      const lo = plan.rooms[s.room], hi = plan.rooms[s.upper];
      if (!lo.void && !hi.void) ramp({ kind: 'ladder', room: lo.id, upper: hi.id, zTop: s.at.zTop, yTop: hi.y, zBot: s.at.zBot, yBot: lo.y, x: s.at.x, i: s.i, half: s.at.half ?? 0.36 });
    } else if (s.kind === 'ladder') {
      // against the hull's side, so the middle of both rooms stays free (and clear of any other way down)
      const lo = plan.rooms[s.room];
      if (lo.void) continue;
      // the station the solution chose, or the nearest one with a room over it, where the hull leaves floor at both ends
      const cands = [];
      for (let i = lo.i0; i <= lo.i1; i++) for (const up of plan.rooms) if (!up.void && up.level === lo.level + 1 && i >= up.i0 && i <= up.i1) cands.push([i, up]);
      cands.sort((a, b) => (a[1].id !== s.upper) - (b[1].id !== s.upper) || Math.abs(a[0] - s.i) - Math.abs(b[0] - s.i) || a[0] - b[0]);
      const inside = (room, z) => z > room.z0 + 0.4 && z < room.z1 - 0.4;
      // the other ways in either room: this one keeps off them with an aisle between, and off the floor one steps on and
      // off them by (two ladders side by side at one station would leave none, or one's foot in the other's hole)
      const clash = (xx, zTop, zBot, up) => plan.ramps.some((r) => [r.room, r.upper].some((id) => id === lo.id || id === up.id)
        && Math.min(r.zTop, r.zBot) < Math.max(zTop, zBot) + 0.85 && Math.max(r.zTop, r.zBot) > Math.min(zTop, zBot) - 0.85
        && Math.abs(r.x - xx) < r.half + 0.42 + 2 * R + 0.3);
      let got = null, hi = null, first = null;
      for (const [i, up] of cands) {
        const zc = L.zOf(i);
        hi = up;
        // centred on the station, slid along it, or (in a short room over it) a steeper one with its top just clear of
        // the upper room's bulkhead
        const tries = [[zc + 0.62, zc - 0.62], [zc - 0.62, zc + 0.62], [zc + 0.4, zc - 0.84], [zc - 0.4, zc + 0.84],
          [up.z1 - 0.64, up.z1 - 1.64], [up.z0 + 0.64, up.z0 + 1.64]];
        for (const [zTop, zBot] of tries) {
          // room to step onto it at the top (on the upper floor, beyond the hole) and off it at the foot
          const away = Math.sign(zTop - zBot), steep = Math.abs(zTop - zBot) < 1.1;
          // (the floor beyond its hole, past the coaming and a walker's radius, with a little to stand on)
          const stepOn = zTop + away * (steep ? 0.4 : 0.62), stepOff = zBot - away * 0.55;
          if (!inside(lo, zBot) || !inside(hi, zTop) || !inside(lo, (zTop + zBot) / 2) || !(stepOn > hi.z0 + (steep ? 0.2 : 0.25) && stepOn < hi.z1 - (steep ? 0.2 : 0.25)) || !(stepOff > lo.z0 + 0.25 && stepOff < lo.z1 - 0.25)) continue;
          const w = Math.min(lo.half(zBot), lo.half(zTop), hi.half(zTop), hi.half(zBot));
          if (w < 0.85) continue;
          const x = Math.max(0, w - 0.5), sd0 = hsh(i, s.from, 11) % 2 ? 1 : -1;
          const sd = [sd0, -sd0].find((q) => !clash(q * x, zTop, zBot, up));
          first ??= { i, zTop, zBot, x: sd0 * x, up };
          if (sd === undefined) continue;
          got = { i, zTop, zBot, x: sd * x, up };
          break;
        }
        if (got) break;
      }
      // (nowhere with an aisle: the first place it fits, and the mending (settle.js) finds another way if need be)
      got ??= first;
      if (!got) continue;
      hi = got.up;
      ramp({ kind: 'ladder', room: lo.id, upper: hi.id, zTop: got.zTop, yTop: hi.y, zBot: got.zBot, yBot: lo.y, x: got.x, i: got.i });
    } else if (s.kind === 'break') {
      // a ladder up each side deck (or one, up a side), out of the way of what stands on the centreline
      const lowI = s.i, highI = s.i + s.toward, ze = (L.zOf(lowI) + L.zOf(highI)) / 2, dir = Math.sign(L.zOf(lowI) - L.zOf(highI)), run = s.at?.run ?? 1.3;
      for (const x of breakXs(L, sol, s)) {
        const yHi = L.deckOf(S[highI].top) + L.rise(ze) + L.camberAt(ze, x), yLo = L.deckOf(S[lowI].top) + L.rise(ze + dir * run) + L.camberAt(ze, x);
        ramp({ kind: 'break', zTop: ze - dir * 0.02, yTop: yHi, zBot: ze + dir * run, yBot: yLo, deck: true, x });
      }
    } else if (s.kind === 'house' && s.up !== undefined) {
      // a steep ladder up against one side, its top inside the upper house, its foot in the lower
      const lowH = houses[s.house], upH = houses[s.up];
      // its top inside the upper house, its foot and the floor one steps off onto inside the lower, clear of a mast
      // coming down through it and of the stair down out of it
      const masts = (anchors?.masts ?? []).map((m) => m.at[2]);
      const lowHoles = holes.filter((h) => h.inHouse === lowH).map((h) => [h.z0, h.z1]);
      // (and, up into the command bridge, clear of its panel, its wheel and the place one stands at it: the hole comes up
      // aft of them)
      // (or out of it, where the bridge is the lower house: the ladder's foot and underside clear of them)
      const helmH = sol.helm?.house === upH.id ? upH : sol.helm?.house === lowH.id ? lowH : null;
      const HP = helmH ? helmPlace(L, sol, houses) : null, helmZ = HP ? [HP.panel.z0 - 0.1, HP.standZ + 0.35] : null;
      const inUp = (a, b) => [Math.max(a, helmH.zA), Math.min(b, helmH.zB)];
      // (a bridge too short for both: the ladder where it would be without it)
      let helmOn = !!helmZ;
      const free = (a, b) => !masts.some((mz) => mz > a - 0.45 && mz < b + 0.45) && !lowHoles.some(([u, v]) => v > a - 0.3 && u < b + 0.3)
        && !(helmOn && (([u, v]) => v > helmZ[0] && u < helmZ[1])(inUp(a, b)));
      let zTop = upH.zA + 0.5, zBot = zTop - 1.3;
      if (zBot < lowH.zA + 0.35) { zTop = upH.zB - 0.5; zBot = zTop + 1.3; }
      const candsOf = () => {
        const out = [];
        for (const run of [1.3, 1.0]) for (let t = upH.zA + 0.4; t <= upH.zB - 0.4 + 1e-6; t += 0.1) for (const k of [-1, 1]) {
          const b = t + k * run, off = b + k * 0.55;
          if (Math.min(b, off) < lowH.zA + 0.35 || Math.max(b, off) > lowH.zB - 0.35) continue;
          if (free(Math.min(t, off), Math.max(t, off))) out.push([t, b]);
        }
        return out;
      };
      let cands = candsOf();
      // (cramped: no place clear of the wheel; the ladder stands where one would stand at it, and the wheel's place moves)
      let cramped = false;
      if (!cands.length && helmOn) { helmOn = false; cands = candsOf(); cramped = true; }
      if (cands.length && !free(Math.min(zTop, zBot) - 0.55, Math.max(zTop, zBot) + 0.55)) [zTop, zBot] = cands[0];
      const w = Math.min(upH.half(zTop), lowH.half(zBot), lowH.half(zTop)) - 0.08;
      const x = (hsh(s.i, s.from, 3) % 2 ? 1 : -1) * Math.max(0, w - 0.5);
      ramp({ kind: 'up', house: lowH.id, upHouse: upH.id, zTop, yTop: upH.floor, zBot, yBot: lowH.floor, x, ...(cramped ? { cramped: true } : {}) });
    }
  }

  // ---- bulkheads and their doors: in the middle, or to one side where a way down stands in the middle -----------------
  for (const d of sol.doors) {
    if (d.break) {
      // a door in the face of a raised deck, into the room under it
      const room = plan.rooms[d.room], b = room && !room.void ? breakDoorOf(L, sol, d) : null;
      if (!b) continue;
      plan.doors.push({ kind: 'break', axis: 'z', z: b.z, x: b.x, y: room.y, half: 0.4, rooms: [room.id], dir: b.dir });
      if (b.dir < 0) room.ends.aft = { z: b.z, door: b.x }; else room.ends.fore = { z: b.z, door: b.x };
      continue;
    }
    if (!d.bulkhead) continue;
    const a = plan.rooms[d.between[0]], b = plan.rooms[d.between[1]];
    if (a.void || b.void) continue;   // the bilge behind it: a plain bulkhead
    const zb = L.zOf(d.i) + 0.9;   // between station i (forward) and i - 1 (aft)
    const w = Math.min(a.half(zb - 0.3), b.half(zb + 0.3));
    // (both doors of an engine room on one side, so one walks past the engine from one to the other)
    const eng = a.use === 'engine' ? a : b.use === 'engine' ? b : null;
    const xs = Math.max(0.45, w - 0.7), sd = (eng ? hsh(eng.i0, eng.level, 9) : hsh(d.i, d.level, 5)) % 2 ? 1 : -1;
    const blocked = (x) => plan.ramps.some((r) => (r.room === a.id || r.room === b.id || r.upper === a.id || r.upper === b.id || (r.deck && false)) && Math.abs(r.x - x) < r.half + 0.3 && Math.min(r.zTop, r.zBot) - R < zb + 0.75 && Math.max(r.zTop, r.zBot) + R > zb - 0.75);
    // an engine stands in the middle of its room: its doors go to one side
    const engine = a.use === 'engine' || b.use === 'engine';
    const x = (engine ? [sd * xs, -sd * xs, 0] : [0, sd * xs, -sd * xs]).find((c) => !blocked(c) && Math.abs(c) + 0.4 < w + 0.05 && !(engine && c === 0 && w > 1.0)) ?? 0;
    plan.doors.push({ kind: 'bulkhead', z: zb, x, y: a.y, half: 0.4, rooms: [a.id, b.id] });
    a.ends.aft = { z: zb, door: x }; b.ends.fore = { z: zb, door: x };
  }

  // ---- furniture, station by station ----------------------------------------------------------------------------------------
  for (const room of plan.rooms) {
    // the ways down and up in this room: furniture keeps off their side, and off both where one reaches into the aisle
    const busy = plan.ramps.filter((r) => r.room === room.id || r.upper === room.id).map((r) => [Math.min(r.zTop, r.zBot) - 0.6, Math.max(r.zTop, r.zBot) + 0.6, Math.abs(r.x) - r.half < 0.5 ? 0 : Math.sign(Math.round(r.x * 10))]);
    const mastAt = (anchors?.masts ?? []).filter((m) => m.at[2] > room.z0 && m.at[2] < room.z1 && m.heel[1] < room.y + 0.5);
    // a room the mending found blocked keeps only its engine (sol.bare: settle.js)
    const bare = (sol.bare ?? []).includes(room.id);
    // the engines in this room, each at its station (one whose station has no floor here goes to the nearest that has)
    const engHere = [];
    if (room.use === 'engine') {
      const ok = (i) => i >= room.i0 && i <= room.i1 && Math.min(room.z1, L.zOf(i) + 0.88) - Math.max(room.z0, L.zOf(i) - 0.88) >= 0.6;
      (sol.engines ?? []).forEach((e, n) => {
        if (e.i < room.i0 || e.i > room.i1 || room.level !== 0) return;
        let i = e.i;
        for (let d = 1; !ok(i) && d <= room.i1 - room.i0; d++) i = ok(e.i - d) ? e.i - d : ok(e.i + d) ? e.i + d : i;
        engHere.push({ i, n });
      });
      if (!engHere.length) for (let i = room.i1; i >= room.i0; i--) if (ok(i)) { engHere.push({ i, n: 0 }); break; }
    }
    for (let i = room.i1; i >= room.i0; i--) {
      const zc = L.zOf(i), za = Math.max(room.z0, zc - 0.88), zb = Math.min(room.z1, zc + 0.88);
      if (zb - za < 0.6) continue;
      if (bare && room.use !== 'engine') continue;
      const w = Math.min(room.half((za + zb) / 2), room.half(za + 0.1), room.half(zb - 0.1));
      const use = room.use === 'living' ? sol.living[`${i},${room.level}`] ?? 'saloon' : room.use;
      const side = hsh(i, room.level, sol.seed) % 2 ? 1 : -1;
      const doorsHere = plan.doors.filter((d) => (d.kind === 'bulkhead' || d.kind === 'break') && d.rooms.includes(room.id)).map((d) => [d.z - 0.95, d.z + 0.95, d.x === 0 ? 0 : Math.sign(d.x), Math.abs(d.x)]);
      const clear = (z0, z1, sd = 0) => !busy.some(([a, b, rs]) => z1 > a && z0 < b && (sd === 0 || rs === 0 || rs === sd))
        && !doorsHere.some(([a, b, ds, dx]) => z1 > a && z0 < b && sd !== 0 && ds === sd && dx > 0.2);
      const add = (kind, sd, x0, x1, z0, z1, h, extra = {}) => { if (x1 - x0 > 0.15 && z1 - z0 > 0.2) room.furniture.push({ kind, side: sd, x0: sd > 0 ? x0 : -x1, x1: sd > 0 ? x1 : -x0, z0, z1, y0: room.y, y1: room.y + h, ...extra }); };
      const inner = 0.42;   // the aisle down the middle stays free
      const deep = Math.min(0.72, w - inner);
      if (use === 'engine') {
        // the engine stands where the design put it (each engine at its own station; two at one station side by
        // side), in the middle with a way round it, or against a side where the room is narrow, or under the floor
        const here = engHere.filter((e) => e.i === i);
        if (!here.length) {
          // the rest of the engine room: a bench along one side, the coal along the other
          if (!bare && w - 0.42 >= 0.3) for (const sd of [1, -1]) if (clear(za + 0.05, zb - 0.05, sd)) add(sd === side ? 'locker' : 'cargo', sd, w - Math.min(0.5, w - 0.42), w, za + 0.05, zb - 0.05, sd === side ? 0.85 : 0.9, { coal: sd !== side });
          continue;
        }
        // (a door at this station's end, where the engine would stand in front of it: the engine stops short of it)
        const span = (ex, hw) => {
          let z0 = za + 0.2, z1 = zb - 0.2;
          for (const d of plan.doors) {
            if ((d.kind !== 'bulkhead' && d.kind !== 'break') || !d.rooms.includes(room.id)) continue;
            if (d.x + d.half < ex - hw - 0.1 || d.x - d.half > ex + hw + 0.1) continue;
            if (d.z > (za + zb) / 2) z1 = Math.min(z1, d.z - 0.75); else z0 = Math.max(z0, d.z + 0.75);
          }
          return [z0, z1];
        };
        // (a way down into the room beside it: kept clear by a step's width, and a way past it on one side)
        const ways = plan.ramps.filter((r) => r.room === room.id || r.upper === room.id);
        // (a room the mending laid bare: its engine goes under the floor)
        const fits = (ex, hw, z0, z1) => !bare && Math.abs(ex) + hw <= w - 0.02 && z1 - z0 >= 0.6
          && ways.every((r) => Math.max(r.zTop, r.zBot) + 0.4 < z0 || Math.min(r.zTop, r.zBot) - 0.4 > z1 || r.x - r.half > ex + hw + 0.7 || r.x + r.half < ex - hw - 0.7)
          && (w - (ex + hw) >= 0.6 || ex - hw + w >= 0.6);
        const drawnHere = [];
        const pair = here.length > 1 && w >= 1.55;
        if (pair) {
          const ex = Math.min(0.62, w * 0.42), [z0, z1] = span(0, ex + 0.33);
          if (fits(-ex, 0.33, z0, z1) && fits(ex, 0.33, z0, z1) && z1 - z0 >= 0.8) for (const [k, e] of here.slice(0, 2).entries()) drawnHere.push({ e, ex: (k ? 1 : -1) * ex, hw: 0.33, z0, z1, h: 1.45 });
        }
        if (!drawnHere.length) {
          // one engine: in the middle, else off to the side away from the way down, else a small one against a side
          const e = here[0], away = ways.length ? -Math.sign(ways[0].x || 1) : side;
          const cands = [[0, 0.42, 1.45], [away * (w - 0.5), 0.42, 1.45], [-away * (w - 0.5), 0.42, 1.45], [away * (w - 0.27), 0.25, 1.2], [-away * (w - 0.27), 0.25, 1.2]];
          for (const [ex, hw, h] of cands) {
            const [z0, z1] = span(ex, hw);
            if (fits(ex, hw, z0, z1) && (hw < 0.4 || z1 - z0 >= 0.8)) { drawnHere.push({ e, ex, hw, z0, z1, h, small: hw < 0.4 }); break; }
          }
        }
        for (const d of drawnHere) room.furniture.push({ kind: 'engine', side: Math.sign(Math.round(d.ex * 10)), x0: d.ex - d.hw, x1: d.ex + d.hw, z0: d.z0, z1: d.z1, y0: room.y, y1: room.y + d.h, engine: d.e.n, ...(d.small ? { small: true } : {}) });
        // (nowhere it stands clear of the ways: under the floor, its top a grating)
        if (!drawnHere.length) room.furniture.push({ kind: 'engineLow', side: 0, x0: -0.4, x1: 0.4, z0: za + 0.2, z1: zb - 0.2, y0: room.y - 0.02, y1: room.y + 0.04, flat: true, engine: here[0].n });
        continue;
      }
      if (deep < 0.3) continue;
      // a mast coming down through the room: one side of it kept free to walk past
      const mast = mastAt.find((m) => m.at[2] > za - 0.5 && m.at[2] < zb + 0.5);
      // the galley stands where it stands clear: its own side first, else the other one. A bulkhead door by the
      // galley station used to leave the room with a locker and no galley at all.
      const sideClear = (sd) => clear(za + 0.05, zb - 0.05, sd) && !(mast && sd === side && w - deep < mast.radius + 2 * R + 0.12);
      const galleySide = use === 'galley' ? ([side, -side].find(sideClear) ?? null) : null;
      for (const sd of [1, -1]) {
        const zz0 = za + 0.05, zz1 = zb - 0.05;
        if (!clear(zz0, zz1, sd)) continue;
        if (mast && sd === side && w - deep < mast.radius + 2 * R + 0.12) continue;
        if (use === 'berths') { add('bunk', sd, w - deep, w, zz0, zz1, 0.45); }
        else if (use === 'saloon') add('settee', sd, w - Math.min(0.55, deep), w, zz0, zz1, 0.42);
        else if (use === 'galley') add(sd === galleySide ? 'galley' : 'locker', sd, w - Math.min(0.6, deep), w, zz0, zz1, sd === galleySide ? 0.9 : 0.85);
        else if (use === 'chart') add(sd === side ? 'chart' : 'settee', sd, w - Math.min(0.6, deep), w, zz0, zz1, sd === side ? 0.75 : 0.42);
        else if (use === 'hold') add('cargo', sd, w - deep, w, zz0, zz1, 1.0 + (hsh(i, sd + 3, room.level) % 3) * 0.3);
        else if (use === 'fore' && i === room.i1) add('sails', sd, w - deep, w, zz0, zz1, 0.6);
        else if (use === 'aft') add('locker', sd, w - Math.min(0.45, deep), w, zz0, zz1, 0.8);
      }
      // a saloon's table, where the room is wide enough to walk round it
      if (use === 'saloon' && w >= 1.32 && clear(za + 0.3, zb - 0.3) && !mastAt.some((m) => Math.abs(m.at[2] - zc) < 0.9)) {
        // short of a door in the middle of a bulkhead, so one walks straight through
        let t0 = za + 0.35, t1 = zb - 0.35;
        for (const [a, b, , dx] of doorsHere) if (dx < 0.9) { const zd = (a + b) / 2; if (Math.abs(zd - t0) < 0.8) t0 = Math.max(t0, zd + 0.8); if (Math.abs(zd - t1) < 0.8) t1 = Math.min(t1, zd - 0.8); }
        if (t1 - t0 > 0.6) room.furniture.push({ kind: 'table', side: 0, x0: -0.3, x1: 0.3, z0: t0, z1: t1, y0: room.y, y1: room.y + 0.72 });
      }
    }
    room.lamps.push([0, room.ceil((room.z0 + room.z1) / 2) - 0.25, (room.z0 + room.z1) / 2]);
    room.masts = mastAt.map((m) => ({ x: 0, z: m.at[2], r: m.radius }));
  }

  // ---- the weather deck: runs of stations at one height, and what stands on them --------------------------------------
  for (let i = sol.i1; i >= sol.i0;) {
    let j = i;
    while (j - 1 >= sol.i0 && S[j - 1].top === S[i].top) j--;
    plan.decks.push({ top: S[i].top, i0: j, i1: i, z0: i === sol.i1 ? L.zBow : L.zOf(i) - 0.9, z1: j === sol.i0 ? L.zStern : L.zOf(j) + 0.9, base: L.deckOf(S[i].top) });
    i = j - 1;
  }
  const ob = plan.deckObstacles;
  for (const H of houses) if (H.under === null) ob.push({ kind: 'house', H });
  for (const h of holes) if (!h.trunk && !h.inHouse) ob.push({ kind: 'box', x0: (h.x ?? 0) - h.half - 0.06, x1: (h.x ?? 0) + h.half + 0.06, z0: h.z0 - 0.06, z1: h.z1 + 0.06, hole: true });
  for (let i = sol.i0; i <= sol.i1; i++) {
    const z = L.zOf(i), half = L.deckHalf(z), m = sol.deck[i];
    if (m === 'hatch') { const w = clamp(half * 0.6, 0.35, 0.85); ob.push({ kind: 'box', x0: -w - 0.04, x1: w + 0.04, z0: z - 0.66, z1: z + 0.66 }); }
    else if (m === 'skylight') { const w = clamp(half * 0.45, 0.3, 0.6); ob.push({ kind: 'box', x0: -w, x1: w, z0: z - 0.5, z1: z + 0.5 }); }
    else if (m === 'capstan') ob.push({ kind: 'circle', x: 0, z, r: 0.32 });
    else if (m === 'windlass') { const zc = Math.min(z + 0.25, L.zBow + Math.max(0.9, 0.5 * (z - L.zBow) + 0.5)), w = clamp(half * 0.9, 0.35, 0.9); ob.push({ kind: 'box', x0: -w - 0.06, x1: w + 0.06, z0: zc - 0.2, z1: zc + 0.2 }); }
    else if (m === 'mast' && fifeOf(half)) ob.push({ kind: 'box', x0: -fifeOf(half) - 0.06, x1: fifeOf(half) + 0.06, z0: z + 0.36, z1: z + 0.48 });
  }
  for (const mm of anchors?.masts ?? []) ob.push({ kind: 'circle', x: 0, z: mm.at[2], r: mm.radius + 0.04 });
  if (anchors?.helm && anchors.helm.house === null) {
    // (the instrument panel's post before the wheel; right before a house's door, where a fine stern pushed the wheel
    // forward, nothing: one squeezes by it)
    const P = anchors.helm.panel, z = (P.z0 + P.z1) / 2, Hs = houses ?? [];
    const atDoor = sol.doors.some((d) => d.house !== undefined && Hs[d.house] && ((d.face === 'aft' && Math.abs(Hs[d.house].zB - z) < 0.9) || (d.face === 'fore' && Math.abs(Hs[d.house].zA - z) < 0.9)));
    // (its cabinet is put on the deck by fittings.js, where it closes no way)
    if (!atDoor) ob.push({ kind: 'circle', x: 0, z, r: 0.06 });
  }
  if (anchors?.funnel?.kind === 'funnel' && sol.funnel.onHouse === null) ob.push({ kind: 'circle', x: 0, z: anchors.funnel.at[2], r: anchors.funnel.radius + 0.05 });
  // (what the fittings put on the deck: fittings.js, through the anchors)
  for (const o of anchors?.fittingObstacles ?? []) ob.push(o);
  for (const r of plan.ramps) if (r.kind === 'break') ob.push({ kind: 'box', x0: r.x - r.half - 0.05, x1: r.x + r.half + 0.05, z0: Math.min(r.zTop, r.zBot) + (r.zBot > r.zTop ? 0 : 0.05), z1: Math.max(r.zTop, r.zBot) - (r.zBot > r.zTop ? 0.05 : 0), ramp: r, deckOnly: true });

  // ---- houses' floors and doors ------------------------------------------------------------------------------------------
  for (const H of houses) {
    if (H.trunk) continue;
    plan.houseFloors.push({ house: H.id, H, y: H.floor, style: H.style });
    const d = H.door;
    if (!d) continue;
    if (d.face === 'aft') plan.doors.push({ kind: 'house', house: H.id, axis: 'z', z: H.zB, half: 0.4, y: H.floor });
    else if (d.face === 'fore') plan.doors.push({ kind: 'house', house: H.id, axis: 'z', z: H.zA, half: 0.4, y: H.floor });
    else plan.doors.push({ kind: 'house', house: H.id, axis: 'x', x: H.half((H.zA + H.zB) / 2), z: (H.zA + H.zB) / 2, half: 0.4, y: H.floor });
  }
  // ---- where one boards: the gaps in the rail ---------------------------------------------------------------------------------
  for (const gp of anchors?.gaps ?? []) plan.gaps.push(gp);
  void SIDE_DECK;
  return plan;
}
