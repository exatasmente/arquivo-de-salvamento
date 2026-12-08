// The lift, drawn. The shaft stands still (in the building's outside geometry); the platform (and the village
// hoist's counterweight) are movers that meshes.js places every frame at liftOf(st).at(t), the sea's clock.
// Solar: a glass tube with frame rings and a round platform. Fishing village: a wooden hoist, four posts, a wheel
// on a beam at the top, ropes, a plank platform with a low rail, and a stone counterweight.
import { liftOf, LEVEL } from './plan.js';
import { DIRS } from './rules.js';

const R = 0.86;   // the tube's radius

/** The shaft of lift `st`, into g (identity frame). */
export function drawShaft(g, ctx, st) {
  const L = liftOf(st, ctx.style), { cx, cz } = L;
  const head = L.topY + 2.5;
  g.identity();
  if (ctx.style === 'future') {
    const n = 16;
    for (const stop of L.stops) {
      const y0 = stop.y, y1 = stop.y + (stop.roof ? 2.4 : LEVEL);
      const [dx, dz] = DIRS[stop.dir].d, open = Math.atan2(dz, dx);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
        let da = Math.abs(am - open) % (Math.PI * 2);
        if (da > Math.PI) da = Math.PI * 2 - da;
        const P = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
        const pane = (ya, yb) => g.loft('glass', [P(a0, R - 0.03, ya), P(a1, R - 0.03, ya), P(a1, R + 0.01, ya), P(a0, R + 0.01, ya)], [P(a0, R - 0.03, yb), P(a1, R - 0.03, yb), P(a1, R + 0.01, yb), P(a0, R + 0.01, yb)]);
        if (da < Math.PI / 4.2) pane(y0 + 2.12, y1);   // the opening, with a pane over it
        else pane(y0, y1);
        // A frame ring at each floor.
        g.loft(ctx.tone.acc, [P(a0, R - 0.05, y0 - 0.04), P(a1, R - 0.05, y0 - 0.04), P(a1, R + 0.05, y0 - 0.04), P(a0, R + 0.05, y0 - 0.04)], [P(a0, R - 0.05, y0 + 0.05), P(a1, R - 0.05, y0 + 0.05), P(a1, R + 0.05, y0 + 0.05), P(a0, R + 0.05, y0 + 0.05)]);
      }
    }
    // The cap.
    g.cyl('frame', cx, cz, R + 0.06, head - 0.1, head, 16);
    g.cyl('glass', cx, cz, R * 0.7, head, head + 0.25, 12, 0.25);
    return;
  }
  // The village hoist: four posts, a beam at each floor on the closed sides, the wheel on its beam at the top.
  const s = 0.74;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.bevel('woodD', cx + sx * s - 0.07, L.bottom - 0.3, cz + sz * s - 0.07, cx + sx * s + 0.07, head, cz + sz * s + 0.07, 0.02);
  for (const stop of L.stops) {
    for (const d of ['n', 'e', 's', 'w']) {
      if (d === stop.dir) continue;
      const [dx, dz] = DIRS[d].d;
      const a = dx ? [cx + dx * s - 0.04, cz - s, cx + dx * s + 0.04, cz + s] : [cx - s, cz + dz * s - 0.04, cx + s, cz + dz * s + 0.04];
      g.box('wood', a[0], stop.y + 0.95, a[1], a[2], stop.y + 1.02, a[3]);
    }
  }
  g.bevel('wood', cx - s - 0.1, head - 0.12, cz - 0.08, cx + s + 0.1, head, cz + 0.08, 0.02);
  // The wheel, upright, on the beam.
  g.frame([cx, head + 0.38, cz], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const rim = Array.from({ length: 12 }, (_, i) => { const t = (i / 12) * Math.PI * 2; return [Math.cos(t) * 0.36, Math.sin(t) * 0.36]; });
  g.extrudeAB('woodL', rim, -0.05, 0.05);
  g.extrudeAB('woodD', rim.map(([a, b]) => [a * 0.3, b * 0.3]), -0.09, 0.09);
  g.identity();
  g.box('woodD', cx - 0.05, head, cz - 0.05, cx + 0.05, head + 0.38, cz + 0.05);
  // The ropes, down the shaft.
  for (const sx of [-0.33, 0.33]) g.rod('rope', [cx + sx, head + 0.38, cz], [cx + sx, L.bottom, cz], 0.02, 4);
}

/** The platform (and counterweight) of lift `st`, at height 0, round its middle. → { platform: Geo-ready fn } */
export function drawPlatform(g, style, acc) {
  g.identity();
  if (style === 'future') {
    g.cyl(acc, 0, 0, 0.78, -0.1, 0, 20);
    g.cyl('frame', 0, 0, 0.82, -0.14, -0.1, 20);
    g.cyl('lamp', 0, 0, 0.3, -0.16, -0.14, 12);
    return;
  }
  for (let i = 0; i < 5; i++) g.box(i % 2 ? 'woodL' : 'wood', -0.66 + i * 0.265, -0.1, -0.66, -0.66 + i * 0.265 + 0.25, 0, 0.66);
  g.box('woodD', -0.7, -0.2, -0.7, 0.7, -0.1, -0.6); g.box('woodD', -0.7, -0.2, 0.6, 0.7, -0.1, 0.7);
  for (const sx of [-0.33, 0.33]) g.rod('rope', [sx, 0, -0.64], [sx, 2.1, 0], 0.018, 3), g.rod('rope', [sx, 0, 0.64], [sx, 2.1, 0], 0.018, 3);
}
export function drawCounterweight(g) {
  g.identity();
  g.bevel('stone', -0.16, 0, -0.16, 0.16, 0.6, 0.16, 0.04);
  g.rod('rope', [0, 0.6, 0], [0, 1.4, 0], 0.02, 3);
}
