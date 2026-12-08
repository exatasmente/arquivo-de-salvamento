// The ship's fittings: the things a person goes to and uses aboard, each with where it is, which way one faces it,
// a generous box to pick it by, and the place one stands to use it (reached on foot from where one boards).
//
//   fittingsOf(design, sol, { L, houses, holes, anchors }) → { list, obstacles, draw(g, { low }) }
//     list: [{ id, kind, pos, yaw, box, stand }] in the ship's frame (x starboard, y up, z aft); yaw the way the
//       person faces it ([sin yaw, cos yaw] in x, z); box the half extents of the pick volume round pos; stand the
//       feet's place to use it from.
//     obstacles: what the fittings put on the deck that a walker goes round (for shipPlan, through anchors).
//   Kinds: wheel, panel (the instrument panel at the wheel: also `faces: [{ kind, pos, yaw, r }]`, where each
//   instrument sits, upright and facing aft; kinds compass, wind, speed, depth, rudder, telegraph (the lever's
//   place), fuel, sails, anchor, glass), halyard:n and sheet:n (one of each per mast), windlass, falls (with a
//   davit), firebox (with an engine), chartTable, hatch (the hold's: where its crates are reached from the deck),
//   ladder:n (each way down from the deck and between rooms). Until the game reads the panel, `binnacle` (the panel's
//   place) and `telegraph` (its lever's place) stand as aliases.
//
// Where a fitting's own place cannot be stood at (a narrow deck, a house in the way), it is put at the rail nearest
// to it where one can; a ship whose solution has no windlass, no hold hatch or no chart room still gets one each
// (a winch at the bow's rail, a scuttle in the deck, a chart box by the wheel), so every ship has the four.
import { shipNav } from './walk.js';
import { roomFloor, fifeOf, drawPanel } from './gear.js';
import { R } from './plan.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r3 = (v) => Math.round(v * 1000) / 1000;
const P = (p) => p.map(r3);
const yawTo = (from, to) => r3(Math.atan2(to[0] - from[0], to[2] - from[2]));
/** How far a gun's stand must be from the wheel's: the game offers a gun within 2.4 m of the feet, so 2.6 clears it. */
const HELM_CLEAR = 2.6;

export function fittingsOf(design, sol, { L, houses, holes, anchors }) {
  const list = [], obstacles = [], drawn = [];
  const nav = shipNav(design, sol, { lines: L, anchors });
  // from the wheel, else from where one boards (as the mending does)
  let start = anchors.helm?.at ?? null, reach = start ? nav.reach(start) : null;
  if (!reach || !reach.areas.size) {
    const g = anchors.gaps?.[0] ?? { z: 0 }, x = Math.max(0, L.deckHalf(g.z) - 0.5);
    start = [x, L.deckY(g.z) + L.camberAt(g.z, x), g.z];
    reach = nav.reach(start);
  }
  /** Where the feet land near p (x, y, z), if that is reached: [x, y, z] or null. */
  const standAt = (p, { kinds = null } = {}) => {
    const b0 = nav.land(p[0], p[2], p[1]);
    if (!b0 || Math.hypot(b0.x - p[0], b0.z - p[2]) > 0.25 || (kinds && !kinds.includes(b0.area.kind))) return null;
    // (on the walk's grid, and clear there: so whoever stands the feet there by hand lands where it says)
    const gx = Math.round(b0.x * 10) / 10, gz = Math.round(b0.z * 10) / 10, b = nav.land(gx, gz, b0.y);
    if (!b || Math.hypot(b.x - gx, b.z - gz) > 0.01 || (kinds && !kinds.includes(b.area.kind))) return null;
    return reach.cell(nav.areas.indexOf(b.area), b.x, b.z) === 2 ? [b.x, b.y, b.z] : null;
  };
  /** The nearest place reached round p, within rMax (rings 0.1 apart). */
  const standNear = (p, rMax = 0.9, opts = {}) => {
    for (let r = 0; r <= rMax + 1e-9; r += 0.1) {
      const n = r === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * r) / 0.1));
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, st = standAt([p[0] + Math.sin(a) * r, p[1], p[2] + Math.cos(a) * r], opts); if (st) return st; }
    }
    return null;
  };
  const deckAt = (x, z) => L.deckY(z) + L.camberAt(z, x);
  const onHouse = (z, x = 0) => houses.some((H) => H.under === null && z > H.zA - 0.25 && z < H.zB + 0.25 && Math.abs(x) < H.half(clamp(z, H.zA + 0.01, H.zB - 0.01)) + 0.3);
  const nearGap = (z) => (anchors.gaps ?? []).some((g) => Math.abs(z - g.z) < g.half + 0.35);
  const used = [];   // rail places taken: [x, z]
  /**
   * A place at the rail near z (on `side`, then the other): the fitting against the bulwark's inside, the feet
   * inboard of it, reached, with the deck either side of the feet reached too (so the fitting narrows the side deck
   * without closing it). → { pos, stand, side, z } or null.
   */
  const railSpot = (zWant, side = 1, { span = 3, need = 0.6, loose = false, clear = null } = {}) => {
    for (let k = 0; k <= span / 0.2; k++) {
      for (const dz of k ? [k * 0.2, -k * 0.2] : [0]) {
        const z = zWant + dz;
        // (not beside a house on deck: its side deck is the way past it, and its door may open there)
        if (z < L.zBow + 0.5 || z > L.zStern - 0.4 || nearGap(z) || (!loose && houses.some((H) => H.under === null && z > H.zA - 0.7 && z < H.zB + 0.7))) continue;
        const half = L.deckHalf(z);
        if (half < 0.4) continue;
        // (a narrow deck: the feet on the middle, the fitting flat against the bulwark, in nobody's way)
        // (loose: the last resort, anywhere one can stand by the bulwark, the fitting flat against it)
        const narrow = half < 0.85 || loose;
        for (const sd of [side, -side]) {
          if (used.some(([ux, uz]) => Math.sign(ux) === sd && Math.abs(uz - z) < (loose ? 0.45 : 0.7))) continue;
          const xs = narrow ? sd * Math.max(0, half - R - 0.05) * (loose && half >= 0.85 ? 1 : 0) : sd * (half - need), st = standAt([xs, deckAt(xs, z), z], { kinds: ['deck'] });
          if (!st) continue;
          // (a fitting that may not stand at the wheel: `clear` is the wheel's own stand [x, z] and how far off it must be)
          if (clear && Math.hypot(st[0] - clear[0], st[2] - clear[1]) < clear[2]) continue;
          // (the way along the side deck past it stays: reached a little fore and aft of the feet)
          const lane = [-0.5, 0.5].every((d) => { const xl = narrow ? xs : sd * Math.max(0, half - need - 0.1); return standAt([xl, deckAt(xl, z + d), z + d], { kinds: ['deck'] }); });
          if (!lane) continue;
          const xf = sd * (half - (narrow ? 0.06 : 0.14));
          used.push([xf, z]);
          return { pos: [xf, deckAt(xf, z), z], stand: st, side: sd, z, narrow };
        }
      }
    }
    return null;
  };
  const add = (id, kind, pos, stand, box) => { list.push({ id, kind, pos: P(pos), yaw: yawTo(stand, pos), box: box.map(r3), stand: P(stand) }); };

  // ---- the wheel and its instrument panel ------------------------------------------------------------------------------
  const helm = anchors.helm;
  if (helm) {
    // (behind the wheel; where that cannot be stood at, the nearest place beside it one reaches)
    const st = standNear(helm.at, 1.0) ?? helm.at;
    add('wheel', 'wheel', helm.wheel, st, [helm.radius + 0.12, helm.radius + 0.12, 0.25]);
    // the panel: its board's middle, the faces where each instrument sits (upright, facing aft: one reads them from
    // the wheel, facing forward)
    const B = helm.panel, zf = B.face + 0.03, yaw = r3(Math.PI);
    const pos = [0, (B.y0 + B.y1) / 2, zf], box = [B.cw + 0.04, (B.y1 - B.y0) / 2 + 0.06, 0.2];
    list.push({ id: 'panel', kind: 'panel', pos: P(pos), yaw, box: box.map(r3), stand: P(st), faces: B.faces.map((f) => ({ kind: f.kind, pos: P([f.x, f.y, zf]), yaw, r: f.r })) });
    // (the names it had before the panel, at the same place, until the game reads the panel: the binnacle, and the
    // telegraph at its lever)
    list.push({ id: 'binnacle', kind: 'binnacle', pos: P(pos), yaw, box: box.map(r3), stand: P(st) });
    const tg = B.faces.find((f) => f.kind === 'telegraph');
    if (tg) list.push({ id: 'telegraph', kind: 'telegraph', pos: P([tg.x, tg.y, zf]), yaw, box: [0.12, 0.14, 0.12], stand: P(st) });
    // its cabinet: in a house as it is (the walk goes round it there); on deck, where it closes no way, else only a post
    drawn.push({ kind: 'panel', P: B, body: B.body });
    if (helm.house === null && B.body > 0) obstacles.push({ kind: 'box', x0: -B.body, x1: B.body, z0: B.z0 + 0.04, z1: B.z1 });
  }

  // ---- the masts: a halyard on the pins, a sheet at the boom's end ---------------------------------------------------
  (anchors.masts ?? []).forEach((m, n) => {
    const z = m.at[2], half = L.deckHalf(z), y = deckAt(0, z);
    const inHouse = houses.find((H) => !H.trunk && H.under === null && z > H.zA - 0.05 && z < H.zB + 0.05) ?? null;
    // the halyard: on the fife rail where there is one (the feet aft of it), else at a pin rail by the mast
    let done = false;
    const w = fifeOf(half);
    if (w && !inHouse && !onHouse(z)) {
      const zf = z + 0.42, pos = [w * 0.6, y + 0.62, zf];
      const st = standAt([w * 0.6, deckAt(w * 0.6, zf + 0.5), zf + 0.5], { kinds: ['deck'] }) ?? standAt([w * 0.6, deckAt(w * 0.6, zf - 0.75), zf - 0.75], { kinds: ['deck'] });
      if (st) { add(`halyard:${n}`, 'halyard', pos, st, [0.3, 0.25, 0.2]); done = true; }
    }
    if (!done && inHouse) {
      // a mast through a house: the cleat on the mast inside it, the feet beside it
      const fy = inHouse.floor, pos = [0, fy + 1.1, z + m.radius + 0.06];
      const st = standAt([0, fy, z + m.radius + 0.5]) ?? standAt([0, fy, z - m.radius - 0.5]) ?? standAt([0.45, fy, z]) ?? standAt([-0.45, fy, z]);
      if (st) { add(`halyard:${n}`, 'halyard', pos, st, [0.2, 0.25, 0.2]); drawn.push({ kind: 'mastCleat', x: 0, y: fy + 1.1, z: z + m.radius + 0.02 }); done = true; }
    }
    if (!done) {
      // (at the rail by the mast; where the deck by it cannot be reached, at the nearest rail that can)
      const sp = railSpot(z, 1) ?? railSpot(z, 1, { span: L.length }) ?? railSpot(z, 1, { span: L.length, loose: true });
      if (sp) { add(`halyard:${n}`, 'halyard', [sp.pos[0], sp.pos[1] + 0.62, sp.pos[2]], sp.stand, [0.25, 0.3, 0.35]); drawn.push({ kind: 'pinRail', ...sp }); }
    }
    // the sheet: a traveller across the deck under the boom's end, else a cleat at the rail by it
    if (m.boom) {
      const ze = clamp(z + m.boom.length - 0.15, L.zBow + 0.6, L.zStern - 0.35);
      const holeAt = (zz) => holes.some((h) => !h.inHouse && !h.trunk && zz > h.z0 - 0.3 && zz < h.z1 + 0.3);
      const hw = Math.min(0.55, L.deckHalf(ze) - 0.35);
      let got = false;
      if (hw > 0.2 && !onHouse(ze) && !holeAt(ze)) {
        const pos = [0, deckAt(0, ze) + 0.1, ze];
        const st = standAt([0, deckAt(0, ze + 0.45), ze + 0.45], { kinds: ['deck'] }) ?? standAt([0, deckAt(0, ze - 0.45), ze - 0.45], { kinds: ['deck'] })
          ?? standAt([hw + 0.3, deckAt(hw + 0.3, ze), ze], { kinds: ['deck'] }) ?? standAt([-hw - 0.3, deckAt(-hw - 0.3, ze), ze], { kinds: ['deck'] });
        if (st) { add(`sheet:${n}`, 'sheet', pos, st, [hw + 0.1, 0.25, 0.25]); drawn.push({ kind: 'traveller', z: ze, hw }); got = true; }
      }
      if (!got) {
        const sp = railSpot(ze, -1) ?? railSpot(ze, -1, { span: L.length }) ?? railSpot(ze, -1, { span: L.length, loose: true });
        if (sp) { add(`sheet:${n}`, 'sheet', [sp.pos[0], sp.pos[1] + 0.5, sp.pos[2]], sp.stand, [0.25, 0.3, 0.3]); drawn.push({ kind: 'cleat', ...sp }); }
      }
    }
  });

  // ---- the windlass: the solution's, else a winch at the bow's rail ----------------------------------------------------
  {
    let done = false;
    for (let i = sol.i1; i >= sol.i0 && !done; i--) {
      if (sol.deck[i] !== 'windlass') continue;
      const z = L.zOf(i), zc = Math.min(z + 0.25, L.zBow + Math.max(0.9, 0.5 * (z - L.zBow) + 0.5)), y = deckAt(0, zc);
      const w = clamp(L.deckHalf(z) * 0.9, 0.35, 0.9), pos = [0, y + 0.32, zc];
      const st = standAt([0, deckAt(0, zc + 0.6), zc + 0.6], { kinds: ['deck'] }) ?? standAt([0, deckAt(0, zc + 0.8), zc + 0.8], { kinds: ['deck'] })
        ?? standAt([w + 0.35, deckAt(w + 0.35, zc), zc], { kinds: ['deck'] }) ?? standAt([-w - 0.35, deckAt(-w - 0.35, zc), zc], { kinds: ['deck'] });
      if (st) { add('windlass', 'windlass', pos, st, [w + 0.1, 0.35, 0.3]); done = true; }
    }
    if (!done) {
      const sp = railSpot(L.zBow + 1.0, 1, { span: Math.max(3, L.length) }) ?? railSpot(L.zBow + 1.0, 1, { span: L.length, loose: true });
      if (sp) { add('windlass', 'windlass', [sp.pos[0] - sp.side * 0.1, sp.pos[1] + 0.35, sp.z], sp.stand, [0.3, 0.35, 0.3]); drawn.push({ kind: 'winch', ...sp }); if (!sp.narrow) obstacles.push({ kind: 'circle', x: sp.pos[0] - sp.side * 0.08, z: sp.z, r: 0.2 }); }
    }
  }

  // ---- the davit's falls: belayed at the davit's foot --------------------------------------------------------------------
  if (anchors.davit) {
    const D = anchors.davit, z = clamp(D.heading === 'across' ? D.at[2] - 0.15 : D.at[2], L.zBow + 0.6, L.zStern - 0.4);
    const sp = railSpot(z, D.at[0] < 0 ? -1 : 1, { span: 2 }) ?? railSpot(z, D.at[0] < 0 ? -1 : 1, { span: L.length, loose: true });
    if (sp) { add('falls', 'falls', [sp.pos[0], sp.pos[1] + 0.6, sp.pos[2]], sp.stand, [0.25, 0.4, 0.3]); drawn.push({ kind: 'cleat', ...sp }); }
  }

  // ---- the plan below: firebox, chart table, ladders, the hold's hatch -------------------------------------------------------
  const plan = nav.plan;
  if (sol.engines.length) {
    const eng = plan.rooms.filter((r) => !r.void && r.use === 'engine').flatMap((r) => r.furniture.filter((f) => f.kind === 'engine' || f.kind === 'engineLow').map((f) => [r, f]));
    for (const [r, f] of eng) {
      // the firebox door at an end of the engine: whichever end one can stand before
      const tries = [[f.z0, -1], [f.z1, 1]], xm = (f.x0 + f.x1) / 2;
      let got = null;
      for (const [ze, dir] of tries) { const st = standAt([xm, r.y, ze + dir * 0.5]) ?? standAt([xm + 0.5, r.y, ze + dir * 0.4]) ?? standAt([xm - 0.5, r.y, ze + dir * 0.4]); if (st) { got = { ze, dir, st }; break; } }
      if (!got) continue;
      const pos = [xm, r.y + (f.kind === 'engine' ? 0.5 : 0.25), got.ze + got.dir * 0.02];
      add('firebox', 'firebox', pos, got.st, [0.3, 0.3, 0.25]);
      drawn.push({ kind: 'firebox', x: xm, z: got.ze, dir: got.dir, y: r.y, low: f.kind !== 'engine', w: Math.min(0.2, (f.x1 - f.x0) / 2 - 0.04) });
      break;
    }
    // an engine down in the bilge (no floor round it): its firebox door in the bulkhead of the room beside it, else
    // a stokehole in the deck over it
    if (!list.some((f) => f.kind === 'firebox')) {
      for (const e of sol.rooms.filter((q) => q.use === 'engine')) {
        for (const o of plan.rooms) {
          if (o.void || o.level !== e.level || !reach.rooms.has(o.id)) continue;
          const fore = o.i0 === e.i1 + 1, aft = o.i1 === e.i0 - 1;
          if (!fore && !aft) continue;
          const zw = fore ? o.z1 : o.z0, dir = fore ? -1 : 1;   // the wall's z, and the way into the room from it
          if (Math.abs(zw - (fore ? L.zOf(o.i0) + 0.9 : L.zOf(o.i1) - 0.9)) > 0.35) continue;   // (its end is the bulkhead)
          const st = standAt([0, o.y, zw + dir * 0.55]) ?? standAt([0.4, o.y, zw + dir * 0.55]) ?? standAt([-0.4, o.y, zw + dir * 0.55]);
          if (!st) continue;
          add('firebox', 'firebox', [0, o.y + 0.5, zw + dir * 0.03], st, [0.3, 0.3, 0.25]);
          drawn.push({ kind: 'firebox', z: zw, dir, y: o.y, low: false });
          break;
        }
        if (list.some((f) => f.kind === 'firebox')) break;
      }
    }
    if (!list.some((f) => f.kind === 'firebox')) {
      const zc = L.zOf(sol.engines[0].i);
      let put = false;
      for (let k = 0; k < 80 && !put; k++) {
        const z = zc + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3;
        for (const x of [0, 0.4, -0.4]) {
          const p = [x, deckAt(x, z), z], st = standAt(p, { kinds: ['deck'] });
          const st2 = standAt([x, deckAt(x, z + 0.5), z + 0.5], { kinds: ['deck'] }) ?? standAt([x, deckAt(x, z - 0.5), z - 0.5], { kinds: ['deck'] });
          if (st && st2 && !onHouse(z, x) && !list.some((f) => Math.hypot(f.pos[0] - x, f.pos[2] - z) < 0.6)) { add('firebox', 'firebox', [x, p[1] + 0.05, z], st2, [0.32, 0.25, 0.32]); drawn.push({ kind: 'scuttle', x, z, coal: true }); put = true; break; }
        }
      }
    }
  }
  // the chart table: a chart room's table, else a chart box by the wheel
  {
    let done = false;
    for (const r of plan.rooms) {
      if (r.void || done) continue;
      for (const f of r.furniture) {
        if (f.kind !== 'chart') continue;
        const xm = (f.x0 + f.x1) / 2, zm = (f.z0 + f.z1) / 2, inward = -Math.sign(xm || 1);
        const xs = inward > 0 ? f.x1 + R + 0.15 : f.x0 - R - 0.15;
        const st = standAt([xs, r.y, zm]) ?? standAt([xs + inward * 0.1, r.y, zm + 0.3]) ?? standAt([xs + inward * 0.1, r.y, zm - 0.3]);
        if (st) { add('chartTable', 'chartTable', [xm, f.y1 + 0.02, zm], st, [(f.x1 - f.x0) / 2 + 0.05, 0.15, (f.z1 - f.z0) / 2 + 0.05]); done = true; break; }
      }
    }
    if (!done) {
      const z0 = helm ? helm.at[2] - 0.5 : L.zStern - 1.5;
      const sp = railSpot(z0, -1, { span: Math.max(3, L.length) }) ?? railSpot(z0, -1, { span: L.length, loose: true });
      if (sp) { add('chartTable', 'chartTable', [sp.pos[0] - sp.side * 0.12, sp.pos[1] + 0.98, sp.z], sp.stand, [0.3, 0.2, 0.32]); drawn.push({ kind: 'chartBox', ...sp }); if (!sp.narrow) obstacles.push({ kind: 'box', x0: Math.min(sp.pos[0], sp.pos[0] - sp.side * 0.36), x1: Math.max(sp.pos[0], sp.pos[0] - sp.side * 0.36), z0: sp.z - 0.3, z1: sp.z + 0.3 }); }
    }
  }
  // the ways down and between rooms: each ladder's top (where one steps onto it)
  let nl = 0;
  plan.ramps.forEach((r) => {
    if (r.kind === 'break') return;
    const away = Math.sign(r.zTop - r.zBot) || 1, top = [r.x, r.yTop, r.zTop];
    const st = standAt([r.x, r.yTop, r.zTop + away * 0.45]) ?? standAt([r.x, r.yTop, r.zTop + away * 0.6]) ?? standAt([r.x + 0.45, r.yTop, r.zTop]) ?? standAt([r.x - 0.45, r.yTop, r.zTop]);
    if (!st) return;
    add(`ladder:${nl++}`, 'ladder', [top[0], top[1] + 0.4, top[2]], st, [r.half + 0.05, 0.6, 0.4]);
  });
  // the side ladders: a way up from the water at the boarding gap, down the hull's side to the waterline, where the
  // game already lets one board from the water (the person, 2026-12-07: "podemos ter escadas laterais")
  for (const gap of anchors.gaps ?? []) {
    const z = clamp(gap.z, L.zBow + 0.6, L.zStern - 0.6), out = L.hb(z);
    if (!(out > 0.35)) continue;
    for (const sd of [1, -1]) drawn.push({ kind: 'sideLadder', side: sd, z, out, top: L.sheerY(z) + 0.12, bottom: -0.5 });
  }
  // the hold's hatch: the cargo hatch over a hold (closed; one walks round it), else the way down into the hold,
  // else the way down into the biggest room, else a scuttle in the deck
  {
    let done = false;
    const holds = plan.rooms.filter((r) => !r.void && r.use === 'hold');
    for (let i = sol.i0; i <= sol.i1 && !done; i++) {
      if (sol.deck[i] !== 'hatch') continue;
      const z = L.zOf(i), w = clamp(L.deckHalf(z) * 0.6, 0.35, 0.85), y = deckAt(0, z);
      if (holds.length && !holds.some((r) => z > r.z0 - 0.9 && z < r.z1 + 0.9)) continue;
      const cand = [[w + R + 0.2, z], [-w - R - 0.2, z], [0, z + 0.66 + R + 0.2], [0, z - 0.66 - R - 0.2]];
      for (const [x, zz] of cand) { const st = standAt([x, deckAt(x, zz), zz], { kinds: ['deck'] }); if (st) { add('hatch', 'hatch', [0, y + 0.38, z], st, [w + 0.08, 0.3, 0.7]); done = true; break; } }
    }
    if (!done) {
      const target = holds[0] ?? plan.rooms.filter((r) => !r.void && reach.rooms.has(r.id)).sort((a, b) => (b.z1 - b.z0) * b.half((b.z0 + b.z1) / 2) - (a.z1 - a.z0) * a.half((a.z0 + a.z1) / 2))[0];
      const way = target && plan.ramps.find((r) => r.deck && r.kind !== 'break' && r.room === target.id);
      if (way) {
        const away = Math.sign(way.zTop - way.zBot) || 1;
        const st = standAt([way.x, way.yTop, way.zTop + away * 0.45]) ?? standAt([way.x + 0.45, way.yTop, way.zTop]) ?? standAt([way.x - 0.45, way.yTop, way.zTop]);
        if (st) { add('hatch', 'hatch', [way.x, way.yTop + 0.2, way.zTop - away * 0.3], st, [way.half + 0.1, 0.4, 0.5]); done = true; }
      }
    }
    if (!done) {
      // a scuttle: a small flush hatch in the deck, where one stands (stepped over, nothing in the way)
      const z0 = (L.zBow + L.zStern) / 2;
      for (let k = 0; k < 80 && !done; k++) {
        const z = z0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3, h = L.deckHalf(z) - 0.5;
        for (const x of [0, 0.4, -0.4, h, -h]) {
          const p = [x, deckAt(x, z), z], st = standAt(p, { kinds: ['deck'] });
          const st2 = standAt([x, deckAt(x, z + 0.5), z + 0.5], { kinds: ['deck'] }) ?? standAt([x, deckAt(x, z - 0.5), z - 0.5], { kinds: ['deck'] });
          if (st && st2 && !onHouse(z, x)) { add('hatch', 'hatch', [x, p[1] + 0.05, z], st2, [0.32, 0.25, 0.32]); drawn.push({ kind: 'scuttle', x, z }); done = true; break; }
        }
      }
    }
  }

  // ---- the guns on deck (fight.js: `harpoonGun`, `cannon`): each at the rail of its side by its station, numbered in
  // the design's order of that kind (the rules' `gun` index). Only the mount is drawn here (the cannon's carriage, the
  // harpoon gun's post); the barrel that turns and tilts to aim is the world's (src/isle/hurt-guns.js), at `pos`.
  {
    const n = { cannon: 0, harpoonGun: 0 };
    for (const p of design.parts ?? []) {
      if (p.kind !== 'cannon' && p.kind !== 'harpoonGun') continue;
      const k = n[p.kind]++, [i, , j] = p.at;
      let jMin = Infinity, jMax = -Infinity;
      for (const key of Object.keys(design.cells)) { const c = key.split(','); if (+c[0] === i) { jMin = Math.min(jMin, +c[2]); jMax = Math.max(jMax, +c[2]); } }
      const mid = Number.isFinite(jMin) ? jMin + jMax : 0, side = j * 2 > mid ? 1 : j * 2 < mid ? -1 : (k % 2 ? -1 : 1);
      const z = clamp(L.zOf(i), L.zBow + 0.8, L.zStern - 0.6);
      // a gun's stand must not be where the wheel's is: the game offers a gun within 2.4 m of the feet, so a gun nearer
      // the wheel than that would take the wheel's own prompt (the person, 2026-12-07: "os canhões atrapalharam o
      // controle do navio não sendo possível assumir o timão"). Cleared of the wheel where the deck leaves room; where it
      // cannot be (a very small deck), as far from it as the deck offers, so the gun is never lost.
      const clear = helm ? [helm.at[0], helm.at[2], HELM_CLEAR] : null;
      const sp = railSpot(z, side, { span: 2.4, clear }) ?? railSpot(z, side, { span: L.length, clear })
        ?? railSpot(z, side, { span: L.length, loose: true, clear })
        ?? railSpot(z, side, { span: 2.4 }) ?? railSpot(z, side, { span: L.length, loose: true });
      if (!sp) continue;
      const big = p.kind === 'cannon', inset = big ? 0.42 : 0.3;
      const pos = [sp.pos[0] - sp.side * inset, sp.pos[1] + (big ? 0.42 : 0.95), sp.pos[2]];
      list.push({ id: `${p.kind}:${k}`, kind: p.kind, pos: P(pos), yaw: r3(sp.side > 0 ? -Math.PI / 2 : Math.PI / 2), box: big ? [0.4, 0.35, 0.45] : [0.3, 0.35, 0.3], stand: P(sp.stand), side: sp.side, n: k });
      drawn.push({ kind: big ? 'carriage' : 'gunPost', pos: sp.pos, side: sp.side, inset });
    }
  }

  // What stands on the deck must not close a way: walked again with it, nothing reached before may be lost; where
  // something is, every fitting goes flat against the bulwark instead (nothing on the deck).
  if (obstacles.length) {
    const nav2 = shipNav(design, sol, { lines: L, anchors: { ...anchors, fittingObstacles: obstacles } });
    const r2 = nav2.reach(start);
    const lost = [...reach.rooms].some((id) => !r2.rooms.has(id)) || [...reach.houses].some((id) => !r2.houses.has(id))
      || list.some((f) => { const b = nav2.land(f.stand[0], f.stand[2], f.stand[1]); return !b || r2.cell(nav2.areas.indexOf(b.area), b.x, b.z) !== 2; });
    if (lost) { obstacles.length = 0; for (const d of drawn) if (d.kind === 'winch' || d.kind === 'chartBox') d.narrow = true; for (const d of drawn) if (d.kind === 'panel' && d.P && helm.house === null) d.body = 0; }
  }

  /** Draws the fittings the rest of the ship does not already draw. */
  function draw(g, { low = false } = {}) {
    g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    for (const d of drawn) {
      if (d.kind === 'panel') drawPanel(g, d.P, d.body, { low });
      else if (d.kind === 'mastCleat') {
        g.box('iron', d.x - 0.12, d.y - 0.02, d.z - 0.02, d.x + 0.12, d.y + 0.03, d.z + 0.06);
        if (!low) for (const s of [-1, 1]) g.rod('rope', [d.x + s * 0.08, d.y + 0.03, d.z + 0.04], [d.x + s * 0.1, d.y - 0.5, d.z + 0.06], 0.012, 3);
      } else if (d.kind === 'pinRail') {
        const [x, y, z] = d.pos, s = d.side, xi = x - s * 0.06;
        g.box('wood', Math.min(xi, x) - 0.03, y + 0.55, z - 0.32, Math.max(xi, x) + 0.03, y + 0.62, z + 0.32);
        for (const zz of [-0.2, 0, 0.2]) g.rod('woodD', [xi, y + 0.48, z + zz], [xi, y + 0.78, z + zz], 0.014, 4);
        if (!low) for (const zz of [-0.2, 0.2]) g.rod('rope', [xi, y + 0.62, z + zz], [xi - s * 0.02, y + 0.2, z + zz], 0.02, 4);
        for (const zz of [-0.3, 0.3]) g.box('woodD', x - 0.03, y, z + zz - 0.03, x + 0.03, y + 0.6, z + zz + 0.03);
      } else if (d.kind === 'cleat') {
        const [x, y, z] = d.pos, s = d.side, xi = x - s * 0.05;
        g.box('woodD', Math.min(x, xi) - 0.03, y, z - 0.08, Math.max(x, xi) + 0.03, y + 0.5, z + 0.08);
        g.box('iron', xi - 0.03, y + 0.42, z - 0.13, xi + 0.03, y + 0.47, z + 0.13);
        if (!low) g.rod('rope', [xi, y + 0.45, z], [xi - s * 0.02, y + 0.08, z + 0.1], 0.018, 4);
      } else if (d.kind === 'traveller') {
        const y = L.deckY(d.z) + L.camber;
        g.box('iron', -d.hw, y + 0.06, d.z - 0.025, d.hw, y + 0.1, d.z + 0.025);
        for (const s of [-1, 1]) g.box('iron', s * d.hw - 0.03, y - 0.01, d.z - 0.04, s * d.hw + 0.03, y + 0.1, d.z + 0.04);
        g.cyl('woodD', 0, d.z, 0.06, y + 0.1, y + 0.24, 8);
      } else if (d.kind === 'winch') {
        // a small anchor winch against the rail: two cheeks, a drum, a crank, the chain to the hawse
        const [x, y, z] = d.pos, s = d.side, xc = x - s * (d.narrow ? 0.1 : 0.16);
        for (const dz of [-0.16, 0.16]) g.bevel('woodD', xc - 0.12, y, z + dz - 0.03, xc + 0.12, y + 0.45, z + dz + 0.03, 0.01);
        g.frame([xc, y + 0.32, z - 0.13], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
        g.cyl('iron', 0, 0, 0.09, 0, 0.26, 10);
        g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
        g.rod('iron', [xc, y + 0.32, z + 0.19], [xc - s * 0.18, y + 0.32, z + 0.19], 0.02, 4);
        g.rod('woodD', [xc - s * 0.18, y + 0.32, z + 0.19], [xc - s * 0.18, y + 0.32, z + 0.3], 0.022, 4);
        if (!low) g.rod('iron', [xc, y + 0.24, z - 0.13], [x, y + 0.05, Math.max(L.zBow + 0.3, z - 0.9)], 0.025, 4);
      } else if (d.kind === 'chartBox') {
        // a chart box on legs against the rail: its lid slopes toward the one who reads it
        // (on a narrow deck a shallow case hung on the bulwark, on a bracket, nothing on the deck)
        const [x, y, z] = d.pos, s = d.side, xo = x, xi = x - s * (d.narrow ? 0.2 : 0.36);
        const a = Math.min(xo, xi), b = Math.max(xo, xi);
        if (d.narrow) g.rod('iron', [xo, y + 0.35, z], [xi + s * 0.03, y + 0.7, z], 0.02, 4);
        else for (const [lx, lz] of [[xo - s * 0.04, z - 0.26], [xo - s * 0.04, z + 0.26], [xi + s * 0.04, z - 0.26], [xi + s * 0.04, z + 0.26]]) g.box('woodD', lx - 0.025, y, lz - 0.025, lx + 0.025, y + 0.7, lz + 0.025);
        g.bevel('wood', a, y + 0.7, z - 0.3, b, y + 0.86, z + 0.3, 0.02);
        const hiX = xo, loX = xi;
        g.poly('woodL', s > 0 ? [[loX, y + 0.9, z - 0.3], [hiX, y + 1.02, z - 0.3], [hiX, y + 1.02, z + 0.3], [loX, y + 0.9, z + 0.3]] : [[loX, y + 0.9, z + 0.3], [hiX, y + 1.02, z + 0.3], [hiX, y + 1.02, z - 0.3], [loX, y + 0.9, z - 0.3]]);
        g.box('wood', a, y + 0.86, z - 0.3, b, y + 0.9, z + 0.3);
        g.box('canvas', Math.min(loX, hiX) + 0.05, y + 0.95, z - 0.2, Math.max(loX, hiX) - 0.05, y + 0.97, z + 0.2);
      } else if (d.kind === 'firebox') {
        const zf = d.z + d.dir * 0.01, y0 = d.y + (d.low ? 0.06 : 0.3), y1 = y0 + 0.36, x = d.x ?? 0, w = d.w ?? 0.2;
        g.box('soot', x - w, y0, Math.min(zf, zf + d.dir * 0.05), x + w, y1, Math.max(zf, zf + d.dir * 0.05));
        g.box('copper', x - w + 0.06, y0 + 0.05, Math.min(zf, zf + d.dir * 0.07), x + w - 0.06, y1 - 0.05, Math.max(zf, zf + d.dir * 0.07));
        g.rod('brass', [x + 0.08, y0 + 0.18, zf + d.dir * 0.08], [x + w - 0.02, y0 + 0.18, zf + d.dir * 0.08], 0.015, 4);
        g.box('lampIn', x - w + 0.1, y0 + 0.02, Math.min(zf, zf + d.dir * 0.075), x + w - 0.1, y0 + 0.06, Math.max(zf, zf + d.dir * 0.075));
      } else if (d.kind === 'carriage') {
        // a gun's carriage: two cheeks on four small trucks, a breeching rope to the bulwark (the barrel is the world's)
        const [x, y, z] = d.pos, s = d.side, xc = x - s * d.inset;
        for (const dz of [-0.17, 0.17]) g.bevel('woodD', xc - 0.3, y + 0.08, z + dz - 0.04, xc + 0.3, y + 0.38, z + dz + 0.04, 0.015);
        g.box('woodD', xc - 0.28, y + 0.08, z - 0.15, xc + 0.28, y + 0.14, z + 0.15);
        for (const ax of [-0.2, 0.2]) {
          g.frame([xc + ax, y + 0.07, z - 0.24], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
          g.cyl('iron', 0, 0, 0.07, 0, 0.48, 8);
          g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
        }
        if (!low) for (const dz of [-0.2, 0.2]) g.rod('rope', [xc - s * 0.2, y + 0.3, z + dz], [x, y + 0.5, z + dz * 2], 0.018, 4);
      } else if (d.kind === 'gunPost') {
        // the harpoon gun's post: a stout timber post with an iron collar the gun swivels on
        const [x, y, z] = d.pos, s = d.side, xc = x - s * d.inset;
        g.cyl('woodD', xc, z, 0.11, y, y + 0.82, 8, 0.09);
        g.cyl('iron', xc, z, 0.12, y + 0.78, y + 0.88, 8);
        g.box('iron', xc - 0.14, y, z - 0.14, xc + 0.14, y + 0.05, z + 0.14);
      } else if (d.kind === 'sideLadder') {
        // two rails and the rungs down the hull's side at the gap, with a handhold above the rail
        const x = d.side * (d.out - 0.02);
        for (const dz of [-0.24, 0.24]) {
          g.rod('wood', [x, d.top, d.z + dz], [x, d.bottom, d.z + dz], 0.032, 5);
          g.rod('iron', [x, d.top, d.z + dz], [x, d.top + 0.5, d.z + dz], 0.03, 5);
        }
        for (let y = d.top - 0.22; y > d.bottom + 0.06; y -= 0.32) g.rod('wood', [x, y, d.z - 0.24], [x, y, d.z + 0.24], 0.022, 5);
      } else if (d.kind === 'scuttle') {
        const y = L.deckY(d.z) + L.camberAt(d.z, d.x);
        g.bevel('trim', d.x - 0.3, y - 0.02, d.z - 0.3, d.x + 0.3, y + 0.05, d.z + 0.3, 0.015);
        g.box(d.coal ? 'iron' : 'hatchTop', d.x - 0.24, y + 0.05, d.z - 0.24, d.x + 0.24, y + 0.07, d.z + 0.24);
        g.rod('brass', [d.x - 0.08, y + 0.08, d.z], [d.x + 0.08, y + 0.08, d.z], 0.012, 4);
      }
    }
  }
  return { list, obstacles, draw, drawn };
}
