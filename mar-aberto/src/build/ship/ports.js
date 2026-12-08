// The openings in the hull's side, by the solution's side modules: portholes (one or two a station) and a cargo
// port, at a height that suits the room behind them and is clear of the water and the sheer. The same list draws
// them outside (on the planking) and inside (on the hull's inner skin), so the two always line up.
//   portsOf(L, sol) → [{ sd, z, y, kind: 'port' | 'cargo', r | w, h, i, level }]
//   drawPorts(g, L, sol, { inside, low })
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function portsOf(L, sol) {
  const out = [];
  for (const k of Object.keys(sol.side ?? {}).sort()) {
    const m = sol.side[k];
    if (m === 'plain') continue;
    const [i, level] = k.split(',').map(Number);
    const z = L.zOf(i), floor = L.soleY(level);
    // under the deck (the room's top is the deck, or the floor of the level above)
    const top = Math.min(L.sheerY(z), level + 1 <= sol.stations[i].top ? L.soleY(level + 1) : L.deckY(z)) - 0.35;
    const zs = m === 'ports' ? [z - 0.45, z + 0.45] : [z];
    for (const zz of zs) {
      if (m === 'cargo') {
        const y = clamp(floor + 0.25, 0.45, top - 1.0);
        if (y + 0.5 > top || L.halfAt(zz, y) < 0.6) continue;
        for (const sd of [1, -1]) out.push({ sd, z: zz, y, kind: 'cargo', w: 0.9, h: Math.min(1.0, top - y), i, level });
      } else {
        const y = clamp(floor + 1.5, 0.42, top - 0.12);   // (about the eye's height of one standing inside)
        if (y < 0.4 || y > top || L.halfAt(zz, y) < 0.45) continue;
        for (const sd of [1, -1]) out.push({ sd, z: zz, y, kind: 'port', r: 0.13, i, level });
      }
    }
  }
  return out;
}

/** A point on the hull's side sd at (z, y), moved `off` along its outward normal n: { o, n }. */
function frameOn(L, sd, z, y, off) {
  const e = 0.05, h = L.halfAt(z, y);
  const dy = (L.halfAt(z, y + e) - L.halfAt(z, y - e)) / (2 * e), dz = (L.halfAt(z + e, y) - L.halfAt(z - e, y)) / (2 * e);
  const n0 = [sd, -dy, -dz], l0 = Math.hypot(...n0), n = n0.map((v) => v / l0);
  return { o: [sd * h + n[0] * off, y + n[1] * off, z + n[2] * off], n };
}

export function drawPorts(g, L, sol, { inside = false, low = false } = {}) {
  const segs = low ? 8 : 12;
  for (const p of portsOf(L, sol)) {
    // outside: on the planking; inside: on the inner skin, the frame turned to face into the ship
    const f = frameOn(L, p.sd, p.z, p.y, inside ? -(L.PLANK + 0.05) : 0);
    const out = inside ? f.n.map((v) => -v) : f.n;
    // along the hull, chosen so the third axis points up: ua = out × up, uc = ua × out
    let ua = [-out[2], 0, out[0]];
    const la = Math.hypot(...ua); ua = [ua[0] / la, ua[1] / la, ua[2] / la];
    const uc = [ua[1] * out[2] - ua[2] * out[1], ua[2] * out[0] - ua[0] * out[2], ua[0] * out[1] - ua[1] * out[0]];
    g.frame(f.o, ua, out, uc);
    if (p.kind === 'port') {
      g.cyl('brass', 0, 0, p.r + 0.04, -0.01, 0.04, segs, p.r + 0.03);
      g.cyl(inside ? 'glassIn' : 'glassD', 0, 0, p.r, 0.04, 0.05, segs);
      if (inside && !low) for (const s of [-1, 1]) g.box('brass', s * (p.r + 0.04) - 0.025, 0.02, -0.03, s * (p.r + 0.04) + 0.025, 0.07, 0.03);
    } else {
      // a cargo port: a square door in the side, its hinges, its frame
      const w = p.w, h = p.h;
      g.box('trim', -w / 2 - 0.06, -0.01, -0.06, w / 2 + 0.06, 0.03, h + 0.06);
      g.box(inside ? 'woodD' : 'gate', -w / 2, 0.03, 0, w / 2, 0.06, h);
      if (!low) for (const s of [0.2, 0.8]) g.box('iron', -w / 2 - 0.02, 0.06, h * s - 0.03, w / 2 * 0.3, 0.075, h * s + 0.03);
    }
  }
  g.identity();
}
