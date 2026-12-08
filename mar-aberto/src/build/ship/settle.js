// Mending a solution until one can walk everywhere in it, or saying where one cannot. The collapse (solve.js) puts
// a way into every room and house by its rules, but an odd volume can leave a way that does not fit (a trunk over
// the bilge, a ladder whose foot lands on cargo, a deck so full there is nowhere to cut a hatch). Here the ship's
// plan is built and walked on a grid (walk.js reach) from the helm; for the first room or house not reached, mends
// are tried in turn, each kept only if it reaches it and loses nothing reached before:
//   - a door in the face of a raised deck, into the room under it, from the deck below;
//   - a ladder or a companionway put where the grid shows room for it: its top on floor one already reaches (the
//     deck over the room, a room or a house above it), its foot on the room's floor with room to step off, or up
//     into it from a room below; a long one first, then steeper ones, slid along and across;
//   - the same with the room's furniture taken out (sol.bare);
//   - the collapse's own kinds of way, where it would put them; for a house, another door and the deck before it
//     cleared, or a stair up into it from the room below;
//   - a way down taken out where it cuts the floor at its top in two (the room it led to then gets its own way).
// What no mend reaches is listed in sol.issues, with the volume's cells, for the yard to show before launching.
// Pure and deterministic, like the collapse.
//   solveShip(design, { seed }) → the solution, mended, with sol.issues = [{ kind: 'unreachable', cells, room | house }]
//   shipIssues(design, { seed }) → sol.issues
import { solveShip as collapse } from './solve.js';
import { linesOf } from './lines.js';
import { houseShapes } from './house.js';
import { holesOf, drawGear } from './gear.js';
import { rigOf } from './rig.js';
import { boardingOf } from './hull.js';
import { breakDoorOf } from './plan.js';
import { shipNav } from './walk.js';
import { Geo } from '../geo.js';

const GEAR = new Set(['plain', 'hatch', 'skylight', 'capstan', 'windlass']);
const MAX_TRIES = 64;

/** Builds the plan and walks it: → { missing: ['r3', 'h1'…], got: Set of reached 'r…'/'h…', nav, reach, L, houses }. */
function walkOf(design, sol) {
  const L = linesOf(design, sol), houses = houseShapes(L, sol), holes = holesOf(L, sol, houses);
  const { anchors } = drawGear(new Geo(), L, sol, houses, holes, { low: true });
  anchors.masts = rigOf(L, sol, houses).masts;
  const nav = shipNav(design, sol, { lines: L, anchors });
  const got = new Set();
  // from the wheel, or (where nothing at the wheel can be stood on) from where one comes aboard
  let r = anchors.helm ? nav.reach(anchors.helm.at) : null;
  if (!r || !r.areas.size) {
    const [b] = boardingOf(L, sol), x = Math.max(0, L.deckHalf(b.z) - 0.5);
    r = nav.reach([x, L.deckY(b.z) + L.camberAt(b.z, x), b.z]);
  }
  for (const id of r.rooms) got.add('r' + id);
  for (const id of r.houses) got.add('h' + id);
  nav.areas.forEach((a, ai) => { if (a.kind === 'deck' && r.areas.has(ai)) got.add('d' + a.deck.i0); });
  const missing = [];
  // (a run of deck one cannot get onto, where there is deck to stand on: first, since what stands on it hangs on it)
  nav.areas.forEach((a, ai) => {
    if (a.kind !== 'deck' || r.areas.has(ai)) return;
    let free = 0;
    for (let z = a.z0; z <= a.z1 && free < 20; z += 0.1) for (let x = -a.halfAt(z); x <= a.halfAt(z); x += 0.1) if (r.cell(ai, x, z)) free++;
    if (free >= 20) missing.push('d' + a.deck.i0);
  });
  // (the houses before the rooms: a way down often starts in a house)
  for (const H of houses) if (!H.trunk && !got.has('h' + H.id)) missing.push('h' + H.id);
  for (const room of nav.plan.rooms) if (!room.void && !got.has('r' + room.id)) missing.push('r' + room.id);
  return { missing, got, nav, reach: r, L, houses };
}

const cellsOf = (k) => k.split(',').map(Number);
const bareOf = (ids) => (s) => { s.bare = [...new Set([...(s.bare ?? []), ...ids])].sort((a, b) => a - b); };

/**
 * Where a ladder can go between a lower and an upper floor, by the walk's grid: its top on the upper floor, its foot
 * on the lower, clear of what stands on the upper one, with room to step on and off it at the ends. `need` says
 * which end must be on floor one already reaches ('up' or 'lo'); `width(z0, z1, x, end)` is false where the hole
 * would cut the hull or a house's wall (end 'lo': the floor one steps off onto). `loose`: the lower floor's furniture
 * is to be taken out, so only the hull is asked there. → [{ z0, z1, zTop, zBot, x, len }], the gentlest first.
 */
function placesFor(w, aUp, aLo, za, zb, need, width, { max = 4, loose = false } = {}) {
  const cell = w.reach.cell, out = [];
  const want = (a, x, z, reached) => { const c = cell(a, x, z); return reached ? c === 2 : c >= 1; };
  for (const len of [1.25, 1.0, 0.85, 0.65]) {
    const found = [];
    for (let z0 = za; z0 + len <= zb + 1e-6; z0 += 0.1) {
      const z1 = z0 + len;
      for (const away of [1, -1]) {
        const zTop = away > 0 ? z1 : z0, zBot = away > 0 ? z0 : z1;
        for (const x of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]) {
          if (!width(z0, z1, x)) continue;
          // stepping onto its top, and the hole clear of what stands on the upper floor
          if (!want(aUp, x, zTop + away * 0.55, need === 'up') || !want(aUp, x, zTop + away * 0.4, false)) continue;
          let clear = true;
          for (let z = z0; z <= z1 + 1e-6 && clear; z += 0.2) for (const dx of [-0.3, 0, 0.3]) if (!want(aUp, x + dx, z, false)) { clear = false; break; }
          if (!clear) continue;
          // stepping off its foot onto the lower floor
          const off = zBot - away * 0.55;
          if (loose ? !width(off - 0.05, off + 0.05, x, 'lo') : !want(aLo, x, off, need === 'lo')) continue;
          found.push({ z0, z1, zTop, zBot, x, len });
        }
      }
    }
    // the middle of the span first, then outwards; one per place
    const mid = (za + zb) / 2;
    found.sort((a, b) => Math.abs((a.z0 + a.z1) / 2 - mid) - Math.abs((b.z0 + b.z1) / 2 - mid) || Math.abs(b.x) - Math.abs(a.x));
    for (const f of found) if (!out.some((o) => Math.abs(o.z0 - f.z0) < 0.45 && Math.abs(o.x - f.x) < 0.5)) { out.push(f); if (out.length >= max) return out; }
  }
  return out;
}

/** The mends to try for one room or house not reached, cheapest first: each a function that changes a copy. */
function mendsFor(design, sol, target, w) {
  const S = sol.stations, out = [];
  const rooms = sol.rooms, { nav, L, houses } = w, plan = nav.plan;
  const near = (a, b) => a.i0 <= b.i1 + 1 && b.i0 <= a.i1 + 1;
  const areaOf = (pred) => nav.areas.findIndex(pred);
  const roomArea = (id) => areaOf((a) => a.kind === 'room' && a.room.id === id);
  const houseArea = (id) => areaOf((a) => a.kind === 'house' && a.house.id === id);
  const deckArea = (i) => areaOf((a) => a.kind === 'deck' && i >= a.deck.i0 && i <= a.deck.i1);
  const fits = (half, x, ...zs) => zs.every((z) => half(z) >= Math.abs(x) + 0.42);
  const inLo = (lo) => (z0, z1, x, end) => (end === 'lo' ? z0 > lo.z0 + 0.2 && z1 < lo.z1 - 0.2 : true) && fits(lo.half, x, z0, z1);
  // ways into room r found on the grid (loose: with its furniture taken out)
  const ladders = (r, loose) => {
    const pr = plan.rooms[r.id], aT = roomArea(r.id), list = [];
    if (aT < 0) return list;
    // from the deck over it
    for (let i = r.i0; i <= r.i1; i++) {
      if (S[i].top !== r.level || S[i].house !== null) continue;
      const aD = deckArea(i);
      if (aD < 0) continue;
      const za = L.zOf(i) - 0.9, zb = L.zOf(i) + 0.9, lo = inLo(pr);
      const width = (z0, z1, x, end) => lo(z0, z1, x, end) && (end === 'lo' || Math.min(L.deckHalf(z0), L.deckHalf(z1)) >= Math.abs(x) + 0.55);
      for (const p of placesFor(w, aD, aT, Math.max(za, pr.z0 + 0.1), Math.min(zb, pr.z1 - 0.1), 'up', width, { max: 2, loose })) {
        const at = { z0: p.z0, z1: p.z1, dir: p.zTop > p.zBot ? 1 : -1, x: p.x, half: p.len < 1.1 ? 0.36 : 0.4 };
        list.push((s) => {
          if (GEAR.has(s.deck[i]) && s.deck[i] !== 'plain') s.deck[i] = 'companion';
          // (the collapse's own companionway into it, where it found no room, put here instead)
          const k = s.stairs.findIndex((q) => q.kind === 'companion' && q.room === r.id && q.i === i && !q.at);
          const st = { kind: 'companion', i, from: r.level, to: r.level + 1, room: r.id, mended: true, at };
          if (k >= 0) s.stairs[k] = st; else s.stairs.push(st);
        });
      }
    }
    // from a room over it, or up from a room under it
    for (const o of rooms) {
      if (o.i1 < r.i0 || o.i0 > r.i1 || Math.abs(o.level - r.level) !== 1) continue;
      const po = plan.rooms[o.id], aO = roomArea(o.id);
      if (po.void || aO < 0 || !w.got.has('r' + o.id)) continue;
      const up = o.level > r.level, hi = up ? po : pr, lo = up ? pr : po;
      const za = Math.max(hi.z0, lo.z0) + 0.1, zb = Math.min(hi.z1, lo.z1) - 0.1;
      const width = (z0, z1, x, end) => inLo(lo)(z0, z1, x, end) && (end === 'lo' || fits(hi.half, x, z0, z1));
      for (const p of placesFor(w, up ? aO : aT, up ? aT : aO, za, zb, up ? 'up' : 'lo', width, { max: 2, loose })) {
        const at = { zTop: p.zTop, zBot: p.zBot, x: p.x, half: 0.34 };
        const i = Math.max(r.i0, o.i0, Math.min(r.i1, o.i1, L.iOf((p.z0 + p.z1) / 2)));
        list.push((s) => { s.stairs.push({ kind: 'ladder', i, from: lo.level, to: hi.level, room: lo.id, upper: hi.id, mended: true, at }); });
      }
    }
    // from a house standing on it
    for (const H of houses) {
      if (H.trunk || H.under !== null || H.level !== r.level + 1 || H.i1 < r.i0 || H.i0 > r.i1 || !w.got.has('h' + H.id)) continue;
      const aH = houseArea(H.id);
      if (aH < 0) continue;
      const za = Math.max(H.zA + 0.2, pr.z0 + 0.1), zb = Math.min(H.zB - 0.2, pr.z1 - 0.1);
      const width = (z0, z1, x, end) => inLo(pr)(z0, z1, x, end) && (end === 'lo' || Math.min(H.half(z0), H.half(z1)) - 0.08 >= Math.abs(x) + 0.4);
      for (const p of placesFor(w, aH, aT, za, zb, 'up', width, { max: 2, loose })) {
        const at = { z0: p.z0, z1: p.z1, top: p.zTop > p.zBot ? 'z1' : 'z0', x: p.x };
        const i = Math.max(r.i0, H.i0, Math.min(r.i1, H.i1, L.iOf((p.z0 + p.z1) / 2)));
        list.push((s) => { s.stairs.push({ kind: 'house', house: H.id, i, from: r.level, to: r.level + 1, room: r.id, mended: true, at }); });
      }
    }
    return list;
  };
  // a way down that cuts the floor its top stands on in two (a stair across a narrow wheelhouse, between its door and
  // the wheel), taken out: the room it led to is then given a way of its own
  const cutters = [];
  sol.stairs.forEach((q, k) => {
    if (q.kind === 'house' && q.room !== undefined && w.got.has('h' + q.house)) cutters.push([k, sol.helm?.house === q.house ? 0 : 1]);
    else if (q.kind === 'companion' && !w.got.has('r' + q.room)) cutters.push([k, 2]);
  });
  cutters.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const cuts = cutters.slice(0, 3).map(([k]) => (s) => { s.stairs.splice(k, 1); });
  if (target[0] === 'd') {
    // a deck one cannot get onto: the ladders up the break to it put elsewhere across, or steeper, or the gear by them cleared
    const ai = deckArea(+target.slice(1)), D = nav.areas[ai].deck;
    for (const [lowI, highI] of [[D.i0, D.i0 - 1], [D.i0 - 1, D.i0], [D.i1, D.i1 + 1], [D.i1 + 1, D.i1]]) {
      if (!S[lowI] || !S[highI] || S[highI].top <= S[lowI].top) continue;
      const aL = deckArea(lowI), aH = deckArea(highI);
      if (aL < 0 || aH < 0) continue;
      const ze = (L.zOf(lowI) + L.zOf(highI)) / 2, dir = Math.sign(L.zOf(lowI) - L.zOf(highI));
      const hiIn = w.reach.areas.has(aH), cell = w.reach.cell;
      const k = sol.stairs.findIndex((q) => q.kind === 'break' && ((q.i === lowI && q.i + q.toward === highI) || (q.i === highI && q.i + q.toward === lowI)));
      const found = [];
      for (const run of [1.3, 1.0]) {
        // (just off the face on both sides: at the face itself the deck's half is the step's, nothing)
        const half = Math.min(L.deckHalf(ze - dir * 0.3), L.deckHalf(ze + dir * 0.3), L.deckHalf(ze + dir * run));
        for (let x = -1.8; x <= 1.81; x += 0.3) {
          if (Math.abs(x) + 0.36 + 0.12 > half) continue;
          const on = cell(aH, x, ze - dir * 0.45), off = cell(aL, x, ze + dir * (run + 0.4));
          if (hiIn ? on !== 2 || off < 1 : off !== 2 || on < 1) continue;
          found.push({ x: Math.round(x * 100) / 100, run });
        }
      }
      found.sort((a, b) => b.run - a.run || Math.abs(b.x) - Math.abs(a.x));
      for (const f of found.slice(0, 4)) {
        out.push((s) => {
          const at = { xs: [f.x], run: f.run };
          if (k >= 0) s.stairs[k] = { ...s.stairs[k], at, mended: true };
          else s.stairs.push({ kind: 'break', i: lowI, toward: highI - lowI, from: S[lowI].top, to: S[highI].top, deck: true, at, mended: true });
        });
      }
      out.push((s) => { for (const i of [lowI, highI]) if (GEAR.has(s.deck[i]) && s.deck[i] !== 'plain') s.deck[i] = 'plain'; });
    }
    // a house one is in (the wheel's) whose door gives onto this deck with a way down cut right before it: the way
    // down to the other side, or the house's door in another face, or the deck before the door cleared
    for (const h of sol.houses) {
      if (!w.got.has('h' + h.id) || h.i1 < D.i0 - 1 || h.i0 > D.i1 + 1) continue;
      const door = sol.doors.find((q) => q.house === h.id);
      const land = door ? (door.face === 'aft' ? h.i0 - 1 : door.face === 'fore' ? h.i1 + 1 : null) : null;
      sol.stairs.forEach((q, k) => {
        if (q.kind !== 'companion' || (land !== null && Math.abs(q.i - land) > 1) || (land === null && (q.i < h.i0 - 1 || q.i > h.i1 + 1))) return;
        out.push((s2) => { s2.stairs[k] = { ...s2.stairs[k], side: -(s2.stairs[k].side ?? 1), mended: true }; });
      });
      for (const face of ['aft', 'fore', 'side']) {
        if (door && door.face === face) continue;
        out.push((s2) => {
          const d = s2.doors.find((q) => q.house === h.id);
          if (d) { d.face = face; d.i = face === 'fore' ? h.i1 : h.i0; } else s2.doors.push({ house: h.id, face, i: face === 'fore' ? h.i1 : h.i0, level: h.level });
          const ld = face === 'aft' ? h.i0 - 1 : face === 'fore' ? h.i1 + 1 : null;
          if (ld !== null && GEAR.has(s2.deck[ld]) && s2.deck[ld] !== 'plain') s2.deck[ld] = 'plain';
        });
      }
      if (land !== null && S[land]) out.push((s2) => {
        if (GEAR.has(s2.deck[land])) s2.deck[land] = 'plain';
        const k = s2.stairs.findIndex((q) => q.kind === 'companion' && q.i === land);
        if (k >= 0) s2.stairs[k] = { ...s2.stairs[k], side: -(s2.stairs[k].side ?? 1), mended: true };
      });
    }
    out.push(...cuts);
  } else if (target[0] === 'r') {
    const r = rooms[+target.slice(1)];
    // a door in the face of a raised deck, from the deck below into the room under it
    for (let i = sol.i0; i <= sol.i1; i++) {
      for (const toward of [1, -1]) {
        const hiI = i + toward;
        if (!S[hiI] || S[hiI].top <= S[i].top || (toward > 0 ? r.i0 !== hiI : r.i1 !== hiI)) continue;
        if (r.level !== S[i].top + 1 || sol.doors.some((d) => d.break && d.room === r.id)) continue;
        const d = { break: true, i, toward, room: r.id, level: r.level };
        if (!breakDoorOf(L, sol, d)) continue;
        out.push((s) => { s.doors.push({ ...d, mended: true }); });
        // (and the same with the ladders up that break moved to one side, so the door's way onto the deck is not
        // walled in between them and what stands on the deck before it)
        const ze = (L.zOf(i) + L.zOf(hiI)) / 2, dir = Math.sign(L.zOf(i) - L.zOf(hiI)), half = Math.min(L.deckHalf(ze + dir * 1.3), L.deckHalf(ze + dir * 0.3), L.deckHalf(ze - dir * 0.3));
        const k = sol.stairs.findIndex((q) => q.kind === 'break' && ((q.i === i && q.i + q.toward === hiI) || (q.i === hiI && q.i + q.toward === i)));
        if (k >= 0 && half > 0.75) for (const sd of [1, -1]) for (const run of [1.3, 1.0]) {
          out.push((s) => {
            s.stairs[k] = { ...s.stairs[k], at: { xs: [Math.round(sd * Math.max(0.3, half - 0.45) * 100) / 100], run }, mended: true };
            s.doors.push({ ...d, mended: true });
            const b = breakDoorOf(L, s, d);
            if (!b) s.doors.pop();
          });
        }
      }
    }
    out.push(...ladders(r, false));
    // a trunk over it whose door (and the steps down from it) is at an end with no deck before it: the other end
    for (const h of sol.houses) {
      if (h.style !== 'trunk' || h.i1 < r.i0 || h.i0 > r.i1) continue;
      const door = sol.doors.find((q) => q.house === h.id);
      for (const face of ['fore', 'aft']) {
        if (door && door.face === face) continue;
        out.push((s) => {
          const d = s.doors.find((q) => q.house === h.id);
          if (d) { d.face = face; d.i = face === 'fore' ? h.i1 : h.i0; } else s.doors.push({ house: h.id, face, i: face === 'fore' ? h.i1 : h.i0, level: h.level });
          const k = s.stairs.findIndex((q) => q.kind === 'trunk' && q.house === h.id);
          if (k >= 0) s.stairs[k] = { ...s.stairs[k], room: r.id, mended: true }; else s.stairs.push({ kind: 'trunk', house: h.id, i: h.i0, from: r.level, to: r.level + 1, room: r.id, mended: true });
        });
      }
    }
    // furniture out of the way: in it and the rooms round it; then the ways found with its furniture out
    out.push(bareOf(rooms.filter((o) => o.id === r.id || (Math.abs(o.level - r.level) <= 1 && near(o, r))).map((o) => o.id)));
    for (const m of ladders(r, true).slice(0, 3)) out.push((s) => { bareOf([r.id])(s); m(s); });
    // the collapse's own kinds of way, where it would put them: a companionway, a stair from a house on it, a ladder
    const order = [];
    for (let i = r.i0; i <= r.i1; i++) order.push(i);
    const mid = (r.i0 + r.i1) / 2;
    order.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
    for (const i of order) {
      if (S[i].top !== r.level || S[i].house !== null || sol.stairs.some((q) => q.kind === 'companion' && q.i === i)) continue;
      out.push((s) => { if (GEAR.has(s.deck[i])) s.deck[i] = 'companion'; s.stairs.push({ kind: 'companion', i, from: r.level, to: r.level + 1, room: r.id, mended: true }); });
    }
    for (const h of sol.houses) {
      if (h.level !== r.level + 1 || h.i1 < r.i0 || h.i0 > r.i1 || h.under !== null || sol.stairs.some((q) => q.house === h.id && q.room !== undefined)) continue;
      const i = Math.max(r.i0, Math.min(r.i1, Math.round((h.i0 + h.i1) / 2)));
      out.push((s) => { s.stairs.push({ kind: h.style === 'trunk' ? 'trunk' : 'house', house: h.id, i: h.style === 'trunk' ? h.i0 : i, from: r.level, to: r.level + 1, room: r.id, mended: true }); });
    }
    for (const o of rooms) {
      if (o.i1 < r.i0 || o.i0 > r.i1) continue;
      const i = Math.max(r.i0, o.i0, Math.min(r.i1, o.i1, Math.round((Math.max(r.i0, o.i0) + Math.min(r.i1, o.i1)) / 2)));
      if (o.level === r.level + 1) out.push((s) => { s.stairs.push({ kind: 'ladder', i, from: r.level, to: o.level, room: r.id, upper: o.id, mended: true }); });
      if (o.level === r.level - 1) out.push((s) => { s.stairs.push({ kind: 'ladder', i, from: o.level, to: r.level, room: o.id, upper: r.id, mended: true }); });
    }
    out.push(...cuts);
  } else {
    const h = sol.houses[+target.slice(1)], H = houses[h.id];
    const door = sol.doors.find((d) => d.house === h.id);
    // another door, the deck before it cleared
    for (const face of ['aft', 'fore', 'side']) {
      if (door && door.face === face) continue;
      out.push((s) => {
        const d = s.doors.find((q) => q.house === h.id);
        if (d) { d.face = face; d.i = face === 'fore' ? h.i1 : h.i0; } else s.doors.push({ house: h.id, face, i: face === 'fore' ? h.i1 : h.i0, level: h.level });
        const land = face === 'aft' ? h.i0 - 1 : face === 'fore' ? h.i1 + 1 : null;
        if (land !== null && GEAR.has(s.deck[land]) && s.deck[land] !== 'plain') s.deck[land] = 'plain';
      });
    }
    // the deck round it cleared
    out.push((s) => { for (const i of [h.i0 - 1, h.i1 + 1]) if (s.deck[i] !== undefined && GEAR.has(s.deck[i])) s.deck[i] = 'plain'; });
    // its own stair down (in a narrow house, across it inside the door) taken out, with the door where it is or in
    // another face: the room it led to is then given a way of its own
    if (sol.stairs.some((q) => q.house === h.id && q.room !== undefined)) {
      for (const face of [door?.face ?? 'aft', 'fore', 'aft', 'side'].filter((f, k, a) => a.indexOf(f) === k)) {
        out.push((s) => {
          s.stairs = s.stairs.filter((q) => !(q.house === h.id && q.room !== undefined));
          const d = s.doors.find((q) => q.house === h.id);
          if (d) { d.face = face; d.i = face === 'fore' ? h.i1 : h.i0; } else s.doors.push({ house: h.id, face, i: face === 'fore' ? h.i1 : h.i0, level: h.level });
        });
      }
    }
    // a stair up into it from a room under it one reaches: where the grid shows room for it, or where the collapse would
    const aH = houseArea(h.id);
    for (const r of rooms) {
      if (r.level !== h.level - 1 || r.i1 < h.i0 || r.i0 > h.i1 || !w.got.has('r' + r.id) || aH < 0 || h.under !== null) continue;
      const pr = plan.rooms[r.id], aR = roomArea(r.id);
      if (pr.void || aR < 0) continue;
      const za = Math.max(H.zA + 0.2, pr.z0 + 0.1), zb = Math.min(H.zB - 0.2, pr.z1 - 0.1);
      const width = (z0, z1, x, end) => inLo(pr)(z0, z1, x, end) && (end === 'lo' || Math.min(H.half(z0), H.half(z1)) - 0.08 >= Math.abs(x) + 0.4);
      for (const p of placesFor(w, aH, aR, za, zb, 'lo', width, { max: 2 })) {
        const at = { z0: p.z0, z1: p.z1, top: p.zTop > p.zBot ? 'z1' : 'z0', x: p.x };
        const i = Math.max(r.i0, h.i0, Math.min(r.i1, h.i1, L.iOf((p.z0 + p.z1) / 2)));
        out.push((s) => { s.stairs.push({ kind: 'house', house: h.id, i, from: r.level, to: h.level, room: r.id, mended: true, at }); });
      }
      if (sol.stairs.some((q) => q.house === h.id && q.room !== undefined)) continue;
      const i = Math.max(r.i0, Math.min(r.i1, Math.round((h.i0 + h.i1) / 2)));
      out.push((s) => { s.stairs.push({ kind: 'house', house: h.id, i, from: r.level, to: h.level, room: r.id, mended: true }); });
    }
    out.push(...cuts);
  }
  return out;
}

/** The volume's cells of a room or a house. */
function cellsFor(design, sol, target) {
  if (target[0] === 'h') return sol.houses[+target.slice(1)].cells.map(cellsOf).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const r = sol.rooms[+target.slice(1)];
  return Object.keys(design.cells).filter((k) => design.cells[k] === 'h').map(cellsOf)
    .filter(([i, l]) => l === r.level && i >= r.i0 && i <= r.i1).sort((a, b) => a[0] - b[0] || a[2] - b[2]);
}

export function solveShip(design, { seed = 0 } = {}) {
  let sol = collapse(design, { seed });
  let w = walkOf(design, sol), tries = 0;
  const lost = new Set();
  while (w.missing.some((m) => !lost.has(m)) && tries < MAX_TRIES) {
    const target = w.missing.find((m) => !lost.has(m));
    let fixed = false, best = null, after = 0;
    for (const mend of mendsFor(design, sol, target, w)) {
      if (tries++ >= MAX_TRIES || (best && after++ >= 3)) break;
      const s2 = structuredClone(sol);
      mend(s2);
      const w2 = walkOf(design, s2);
      // kept only if it reaches the target and loses nothing reached before; of the first few that do, the one that
      // reaches the most (a way whose foot blocks a door reaches the room and no further)
      if (w2.got.has(target) && [...w.got].every((g) => w2.got.has(g)) && (!best || w2.got.size > best[1].got.size)) {
        best = [s2, w2];
        if (w2.missing.length === 0) break;
      }
    }
    if (best) { [sol, w] = best; fixed = true; }
    // (a room reached anew can open a way to one given up on before)
    if (fixed) lost.clear(); else lost.add(target);
  }
  // Where one boards: the widest station whose deck the wheel's is joined to (a deck cut off by a house that fills
  // its breadth is no place to come aboard).
  {
    const { L, nav, reach } = w, cand = [];
    for (let i = sol.i1 - 1; i >= sol.i0 + 1; i--) cand.push([L.deckHalf(L.zOf(i)), i]);
    cand.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const ok = cand.find(([half, i]) => {
      const z = L.zOf(i), x = Math.max(0, half - 0.5), b = nav.land(x, z, L.deckY(z) + L.camberAt(z, x));
      return b && b.area.kind === 'deck' && reach.cell(nav.areas.indexOf(b.area), b.x, b.z) === 2;
    });
    if (ok && reach.areas.size) sol.boardI = ok[1];
  }
  sol.issues = w.missing.filter((m) => m[0] !== 'd').map((m) => ({ kind: 'unreachable', ...(m[0] === 'r' ? { room: +m.slice(1) } : { house: +m.slice(1) }), cells: cellsFor(design, sol, m) }));
  return sol;
}

/** What the yard should say before launching: the rooms and houses no way reaches, with their cells. */
export function shipIssues(design, { seed = 0 } = {}) {
  return solveShip(design, { seed }).issues;
}
