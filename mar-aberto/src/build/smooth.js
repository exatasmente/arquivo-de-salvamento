// Smoothed normals for an ink outline (shared by the main thread and the buildings' worker).

/**
 * Normals averaged over every triangle that meets at a point (for an ink outline pushed out along them, which
 * then closes round corners instead of splitting). Points are matched to a millimetre, by number, not by string.
 */
export function smoothNormals(pos, nor) {
  const n = pos.length / 3, map = new Map(), id = new Int32Array(n), acc = [], keys = [];
  for (let i = 0; i < n; i++) {
    const xi = Math.round(pos[i * 3] * 1000), yi = Math.round(pos[i * 3 + 1] * 1000), zi = Math.round(pos[i * 3 + 2] * 1000);
    const h = (Math.imul(xi, 73856093) ^ Math.imul(yi, 19349663) ^ Math.imul(zi, 83492791)) | 0;
    let bucket = map.get(h), j = -1;
    if (bucket) for (const c of bucket) if (keys[c * 3] === xi && keys[c * 3 + 1] === yi && keys[c * 3 + 2] === zi) { j = c; break; }
    if (j < 0) { j = acc.length / 3; acc.push(0, 0, 0); keys.push(xi, yi, zi); if (bucket) bucket.push(j); else map.set(h, [j]); }
    id[i] = j; acc[j * 3] += nor[i * 3]; acc[j * 3 + 1] += nor[i * 3 + 1]; acc[j * 3 + 2] += nor[i * 3 + 2];
  }
  const out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const j = id[i] * 3, x = acc[j], y = acc[j + 1], z = acc[j + 2], l = Math.hypot(x, y, z);
    if (l < 1e-6) { out[i * 3] = nor[i * 3]; out[i * 3 + 1] = nor[i * 3 + 1]; out[i * 3 + 2] = nor[i * 3 + 2]; continue; }
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  return out;
}
