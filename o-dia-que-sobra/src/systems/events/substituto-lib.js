// What the Substitute's pieces share (systems/liminar/substitute.js and the prelude of night 9): where somebody stands to work on a shelf, and the
// slow loop of a figure working in place, drawn only in a camera (`cameras.ghost`, kind 'voce'). Pure functions of their arguments.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The yaw (the player's convention: forward is (-sin, -cos)) of somebody at (x, z) who looks at (tx, tz). */
export const yawTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));

/**
 * Where a person stands to work on a shelf row, 0.95 m in front of it: the row's thin side is the one it is reached from (the gondolas run along z; `face` 0
 * is the +x side, 1 the -x). `c` is the row's centre (a THREE vector or { x, z }), `sz` its size.
 */
export function shelfStand(row, c, sz, towards = { x: 11, z: 8 }) {
  const thinX = sz.x <= sz.z;
  let sx = 0, sz_ = 0;
  if (thinX) sx = (row.face === 1 ? -1 : row.face === 0 ? 1 : Math.sign(towards.x - c.x) || 1) * 0.95;
  else sz_ = (Math.sign(towards.z - c.z) || 1) * 0.95;
  const x = c.x + sx, z = c.z + sz_;
  return { x, z, yaw: yawTo(x, z, c.x, c.z) };
}

/** A short loop of somebody working in place: a few steps of lateral shuffle along the shelf, so the camera's figure is never a statue. */
export function workPath(x, z, yaw, len = 0.25) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), sx = -fz, sz = fx;     // forward, and sideways
  const pts = [[0, 0], [len, 0.05], [len * 0.3, -0.04], [-len, 0.03], [0, 0]];
  const out = []; let t = 0, d = 0, prev = null;
  for (const [a, b] of pts) {
    const px = x + sx * a + fx * b, pz = z + sz * a + fz * b;
    if (prev) { const dd = Math.hypot(px - prev[0], pz - prev[1]); d += dd; t += dd / 0.45 + 0.35; }
    out.push({ t, x: px, z: pz, yaw: wrap(yaw), d, moving: Boolean(prev), crouch: false });
    prev = [px, pz];
  }
  return out;
}

/**
 * Where Heitor is drawn on each camera. The cameras frame little of their areas, and a figure close to a lens is cut by the frame or hidden behind a world object (cam1 has a black
 * mass near the counter), so the spots are picked by measuring: tools/liminar-substituto.mjs renders the picture with and without the figure and measures the box of what changes
 * (on the 160 x 120 picture: at least 25 px tall on cam1, 12 px on cam2, cam3 and cam5, and taller than 1.8 times its width). The figure stands upright, with its back to the lens.
 * `at` is the camera's own position, only to turn him away from it.
 */
export const CAMS = {
  cam1: { at: [15.55, 3.45], spots: [[13, 7], [12, 7], [13, 8]] },
  cam2: { at: [0.45, -6.5], spots: [[4, -6], [5, -6], [4, -7], [5, -5]] },
  cam3: { at: [24.55, -6.5], spots: [[21, -6], [20, -6], [21, -7], [19, -6]] },
  cam4: { at: [16.7, 12.35], spots: [[13, 14], [12, 14], [13, 13], [14, 16]] },
  cam5: { at: [17.35, 19.65], spots: [[19, 16], [19.5, 16.5], [19, 15]] },
  cam6: { at: [1.5, 10.0], spots: [[-4, 10], [-5, 10], [-4, 9], [-6, 9]] },
};
const away = (c, x, z) => wrap(Math.atan2(-(x - c.at[0]), -(z - c.at[1])));
export const CAM1_SPOT = { x: 13, z: 7, yaw: away(CAMS.cam1, 13, 7) };
/** The verified spot of `cam` nearest to where the work really is (`to`); null for a camera that has none. */
export function camSpot(cam, to) {
  const c = CAMS[cam]; if (!c) return null;
  let best = c.spots[0], bd = Infinity;
  for (const q of c.spots) { const d = Math.hypot(q[0] - to.x, q[1] - to.z); if (d < bd) { bd = d; best = q; } }
  return { x: best[0], z: best[1], yaw: away(c, best[0], best[1]) };
}
