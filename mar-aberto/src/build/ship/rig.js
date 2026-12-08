// The rig: masts on the centreline where the two stood them, a bowsprit when the bow or the rig wants one, booms
// and gaffs that swing (movers), spreaders, shrouds to the chainplates, stays, and the anchors where the WORLD
// builder hangs its cloth. Every point is in the ship's frame (x starboard, y up from the water, z aft).
//
// Each sail's anchor: { kind: 'main' | 'fore' | 'mizzen' | 'jib' | 'staysail' | 'topsail', frame: 'boom' | 'ship',
//   tack, clew, head (a triangle) or throat and peak (a gaff sail; the topsail has throat, peak and head), luff:
//   [a, b] the edge held to the mast or the stay, foot: [a, b] the edge along the boom (or loose) }. A sail in the
// boom's frame swings with it: its points are in the frame of `mast.boom.pivot` (origin at the gooseneck, +z along
// the boom when it lies fore and aft, x to starboard); the game's boom angle turns that frame about y.
import { Geo } from '../geo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function rigOf(L, sol, houses) {
  const R = sol.rig, out = { masts: [], sprit: null, stemHead: null };
  const stemHead = [0, L.sheerY(L.zBow) + 0.06, L.zBow + 0.08];
  out.stemHead = stemHead;
  if (R.kind === 'none') return out;
  const Lm = L.length;
  const gaff = R.cut === 'gaff';
  const Hmain = gaff ? 0.8 * Lm + 0.9 : 0.98 * Lm + 0.5;
  if (R.sprit) {
    const len = clamp(0.2 * Lm, 1.3, 5.5);
    out.sprit = { from: [0, stemHead[1] - 0.05, L.zBow + 0.9], end: [0, stemHead[1] + 0.12 + len * 0.12, L.zBow - len], len };
  }
  const tackFore = out.sprit ? out.sprit.end : stemHead;
  const masts = R.masts.map((m) => ({ ...m, z: L.zOf(m.i) }));
  masts.forEach((m, n) => {
    const z = m.z, deck = L.deckY(z);
    const house = houses.find((h) => z > h.zA - 0.05 && z < h.zB + 0.05 && !h.trunk) ?? null;
    const trunk = houses.find((h) => z > h.zA - 0.05 && z < h.zB + 0.05 && h.trunk) ?? null;
    const on = house ? house.top + 0.1 : trunk ? trunk.top + 0.08 : deck;   // where the boom's gear stands
    // the boom reaches aft to the next mast, or to the stern (a yawl's mizzen past it, over a bumkin)
    const next = masts[n + 1];
    const aftLimit = next ? next.z - 0.55 : L.zStern + (m.role === 'mizzen' && R.kind === 'yawl' ? 0.7 : -0.25);
    const boomLen = clamp(aftLimit - z, 1.2, 0.5 * Lm);
    // (a long ship's masts in proportion to its beam and to the sail each carries, not to its length: a great ship
    // has more masts, not one pole taller than the hull is long; a small boat's are as before)
    const H = Math.min(Hmain * m.k, (3.2 * L.beam + 3) * Math.max(0.75, m.k), 3.2 * boomLen + 2.5);
    const heel = L.soleY(0) + 0.05, top = deck + H;
    const r0 = 0.055 + 0.0045 * Math.min(Lm, H * 1.1) * Math.sqrt(m.k), r1 = r0 * 0.58;
    const goose = on + (house ? 1.15 : 1.78);
    const hounds = gaff ? deck + 0.72 * H : deck + 0.82 * H;
    const mast = {
      i: m.i, role: m.role, at: [0, deck, z], heel: [0, heel, z], top: [0, top, z], height: H, radius: r0, rig: R.cut, kind: R.kind,
      boom: { pivot: [0, goose, z], length: boomLen }, sails: [], hounds: [0, hounds, z],
    };
    if (gaff) {
      const throat = goose + (top - 0.25 - goose) * 0.84 - (gaff ? 0 : 0);
      const gl = boomLen * 0.66, ang = 0.62;
      mast.gaff = { throat: [0, throat - goose, 0.12], peak: [0, throat - goose + Math.sin(ang) * gl, 0.12 + Math.cos(ang) * gl], length: gl, angle: ang };
      if (Lm >= 12.6 && m.sails.includes('topsail')) mast.topmast = { from: [0, top - 1.0, z - r0 * 1.6], to: [0, top + 0.26 * H, z - r0 * 1.6] };
    }
    // the sails this mast carries
    for (const kind of m.sails) {
      if (kind === 'main' || kind === 'fore' || kind === 'mizzen' || kind === 'jigger') {
        const tack = [0, 0.06, 0.1], clew = [0, 0.06, boomLen - 0.15];
        if (gaff) mast.sails.push({ kind, frame: 'boom', tack, clew, throat: mast.gaff.throat, peak: [mast.gaff.peak[0], mast.gaff.peak[1] - 0.05, mast.gaff.peak[2] - 0.12], luff: [tack, mast.gaff.throat], foot: [tack, clew] });
        else { const head = [0, top - 0.35 - goose, 0.1]; mast.sails.push({ kind, frame: 'boom', tack, clew, head, luff: [tack, head], foot: [tack, clew] }); }
      } else if (kind === 'topsail' && mast.gaff) {
        const head = mast.topmast ? [0, mast.topmast.to[1] - 0.3 - goose, 0.0] : [0, top - 0.2 - goose, 0.05];
        mast.sails.push({ kind, frame: 'boom', throat: mast.gaff.throat, peak: mast.gaff.peak, head, tack: mast.gaff.throat, clew: mast.gaff.peak, luff: [mast.gaff.throat, head], foot: [mast.gaff.throat, mast.gaff.peak] });
      } else if (kind === 'jib' || kind === 'staysail') {
        const outer = kind === 'jib';
        const tack = outer ? tackFore : stemHead;
        const head = lerp3([0, (outer ? (gaff ? hounds : top - 0.4) : hounds - 0.12 * H), z], tack, outer ? 0.04 : 0.06);
        const clewZ = outer ? z + (out.sprit ? -0.2 : 0.55) : z - 0.35, clew = [0, L.deckY(clewZ) + (outer ? 0.85 : 0.6), clewZ];
        mast.sails.push({ kind, frame: 'ship', tack, head, clew, luff: [tack, head], foot: [tack, clew] });
      }
    }
    mast.on = on;
    out.masts.push(mast);
  });
  return out;
}

/** Masts, the bowsprit and the standing rigging into g; each mast's boom (and gaff) as a mover drawn in its pivot's frame. */
export function drawRig(g, L, sol, rig, { low = false } = {}) {
  const movers = [];
  const wood = 'spar';
  g.identity();
  if (rig.sprit) {
    const s = rig.sprit;
    g.rod(wood, s.from, s.end, 0.07 + 0.004 * L.length, 7);
    // the bobstay down to the stem near the water, and a pair of whisker stays
    g.rod('wire', s.end, [0, 0.25, L.zBow + (L.zW - L.zBow) * 0.75], 0.012, 3);
    for (const sd of [1, -1]) g.rod('wire', s.end, [sd * L.hb(L.zBow + 0.5), L.sheerY(L.zBow + 0.5) - 0.05, L.zBow + 0.5], 0.01, 3);
  }
  const ms = rig.masts;
  ms.forEach((m, n) => {
    const z = m.at[2];
    // the mast, tapering, a band at the deck and at the hounds, a truck at the top
    g.identity();
    g.cyl(wood, 0, z, m.radius, m.heel[1], m.at[1], 9);
    {
      const segs = 6;
      for (let k = 0; k < segs; k++) {
        const y0 = m.at[1] + ((m.top[1] - m.at[1]) * k) / segs, y1 = m.at[1] + ((m.top[1] - m.at[1]) * (k + 1)) / segs;
        const r0 = m.radius * (1 - 0.42 * (k / segs)), r1 = m.radius * (1 - 0.42 * ((k + 1) / segs));
        g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
        g.cyl(wood, 0, z, r0, y0, y1, 9, r1);
      }
    }
    g.cyl('trim', 0, z, m.radius * 1.35, m.at[1], m.at[1] + 0.16, 10);
    g.cyl('iron', 0, z, m.radius * 0.8, m.hounds[1] - 0.06, m.hounds[1] + 0.06, 8);
    g.cyl('spar', 0, z, m.radius * 0.75, m.top[1], m.top[1] + 0.1, 8);
    if (m.topmast) { g.rod(wood, m.topmast.from, m.topmast.to, m.radius * 0.45, 6); }
    // spreaders: one pair on a small mast, two on a tall one
    const spreaders = m.rig === 'gaff' ? [0.5] : m.height > 12 ? [0.36, 0.66] : [0.56];
    const tips = [];
    for (const f of spreaders) {
      const y = m.at[1] + m.height * f, w = clamp(0.12 * m.height * (1.15 - f), 0.6, 1.8);
      for (const sd of [1, -1]) { g.rod(wood, [0, y, z], [sd * w, y + 0.05, z], 0.035, 4); tips.push([sd, [sd * w, y + 0.05, z]]); }
    }
    // shrouds: masthead (or hounds) over the spreaders to the chainplates; lower shrouds fore and aft of the mast
    const chainZ = z + 0.25;
    for (const sd of [1, -1]) {
      const plate = [sd * (L.hb(chainZ) + 0.04), L.sheerY(chainZ) - 0.12, chainZ];
      let from = m.rig === 'gaff' ? m.hounds : [0, m.top[1] - 0.3, z];
      for (const [s2, tip] of tips.filter((t) => t[0] === sd).reverse()) { void s2; g.rod('wire', from, tip, 0.012, 3); from = tip; }
      g.rod('wire', from, plate, 0.012, 3);
      const lowY = m.at[1] + m.height * spreaders[0];
      for (const dz of [-0.45, 0.45]) g.rod('wire', [0, lowY, z], [sd * (L.hb(z + dz) + 0.04), L.sheerY(z + dz) - 0.12, z + dz], 0.011, 3);
      // chainplates and deadeyes on the hull side
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.box('iron', sd > 0 ? plate[0] - 0.02 : plate[0] - 0.02, plate[1] - 0.5, chainZ - 0.04, sd > 0 ? plate[0] + 0.03 : plate[0] + 0.03, plate[1] + 0.12, chainZ + 0.04);
    }
    // the forestay (from the foremost mast to the stem head; the jib's stay to the bowsprit's end)
    if (n === 0) {
      for (const s of m.sails) if (s.kind === 'jib' || s.kind === 'staysail') g.rod('wire', s.head, s.tack, 0.012, 3);
      if (!m.sails.some((s) => s.kind === 'jib' || s.kind === 'staysail')) g.rod('wire', m.hounds, rig.stemHead, 0.012, 3);
    } else {
      // a spring stay between the mastheads
      const p = ms[n - 1];
      g.rod('wire', [0, Math.min(p.top[1], m.top[1]) - 0.4, p.at[2]], [0, m.hounds[1], z], 0.01, 3);
    }
    // the backstay from the aftmost mast to the stern (a yawl's to the bumkin)
    if (n === ms.length - 1) {
      const tz = L.zStern - 0.1, ty = L.sheerY(L.zStern - 0.1) + 0.05;
      if (m.rig === 'gaff') for (const sd of [1, -1]) g.rod('wire', [0, m.hounds[1], z], [sd * (L.hb(z + 1.6) + 0.02), L.sheerY(z + 1.6) - 0.1, z + 1.6], 0.011, 3);
      else g.rod('wire', [0, m.top[1] - 0.1, z], [0, ty, tz + (sol.rig.kind === 'yawl' ? 0.7 : 0)], 0.012, 3);
      if (sol.rig.kind === 'yawl') g.rod(wood, [0, L.sheerY(L.zStern) - 0.15, L.zStern - 0.3], [0, L.sheerY(L.zStern) - 0.05, L.zStern + 0.75], 0.045, 5);
    }
    // the boom (and the gaff), in the pivot's frame
    const b = new Geo();
    const bl = m.boom.length, br = 0.045 + 0.0035 * L.length;
    b.rod(wood, [0, 0, 0.05], [0, 0, bl], br, 7);
    b.rod('spar', [0, 0, bl - 0.02], [0, 0, bl + 0.06], br * 0.8, 7);
    b.cyl('iron', 0, 0, br * 1.25, -0.06, 0.06, 6);
    if (m.gaff) {
      b.rod(wood, m.gaff.throat, m.gaff.peak, br * 0.8, 6);
      // the jaws round the mast
      b.frame([0, m.gaff.throat[1], 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      b.box('woodD', -m.radius * 1.1, -0.06, -m.radius * 1.2, m.radius * 1.1, 0.06, 0.14);
    }
    // the sail stowed on the boom: a furled roll, shown when the sail is down
    const furl = new Geo();
    furl.rod('canvas', [0, br + 0.08, 0.25], [0, br + 0.06, bl - 0.25], 0.12 + 0.004 * L.length, 7);
    movers.push({ kind: 'boom', mast: n, pivot: m.boom.pivot, geo: b, furl });
    void low;
  });
  return movers;
}
