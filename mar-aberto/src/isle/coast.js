// What the coast is made of, as arithmetic shared by the drawing and the CPU twins: how far the still water's edge
// lies out from an island's dry shore (the beach goes on under the sea, world/island.js `terrainY`), and whether a
// stretch of water is sheltered behind a restinga (its lagoon is calm: no surf breaks there).
import { shoreOf, terrainY, SEA_LEVEL } from '../world/island.js';

const TAU = Math.PI * 2;
const wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/** Metres out from the dry shore (shoreOf) to where the still water starts, in the direction `a` (searched on terrainY). */
export function waterEdgeOut(isl, a) {
  const c = Math.cos(a), s = Math.sin(a), r0 = shoreOf(isl, a);
  let lo = 0, hi = 40;
  if (terrainY(isl.x + c * (r0 + hi), isl.z + s * (r0 + hi)) > SEA_LEVEL) return hi;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (terrainY(isl.x + c * (r0 + m), isl.z + s * (r0 + m)) > SEA_LEVEL) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** 1 where (x, z) lies in the lagoon behind one of an island's restingas (between its shore and the bar), else 0. */
export function shelterOf(isl, x, z) {
  if (!isl.spits?.length) return 0;
  const dx = x - isl.x, dz = z - isl.z, a = Math.atan2(dz, dx), out = Math.hypot(dx, dz) - shoreOf(isl, a);
  let k = 0;
  for (const sp of isl.spits) {
    const t = ((wrap(a - sp.a0) + TAU) % TAU) / ((sp.a1 - sp.a0) || 1);
    if (t < 0.05 || t > 0.95) continue;
    const off = sp.off * Math.min(1, t / 0.3);
    if (out > 0 && out < off - sp.half * 0.5) k = Math.max(k, Math.min(1, (t - 0.05) / 0.15) * Math.min(1, (0.95 - t) / 0.15));
  }
  return k;
}
