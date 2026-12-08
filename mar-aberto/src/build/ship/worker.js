// The ship's heavy work off the main thread: solve the design and draw its outside, draw its inside when one comes
// near, and make the shipyard's ghost; hand back the arrays.
// In:  { type: 'ship', id, seed, sea, design, low, smooth }
// Out: { id, sol, arrays, movers, anchors, fittings, bounds, triangles }   (the lines stay here: the main thread rebuilds them)
// In:  { type: 'inside', id, sea, design, sol, anchors, low, smooth }
// Out: { id, arrays }
// In:  { type: 'ghost', id, seed, sea, design }
// Out: { id, sol, position (one Float32Array), boxes: { 'i,l,j': { x, z, y0, y1, w, d } } }
// (smooth: each array also carries its smoothed normals for the ink outline, so the main thread need not make them)
import { solveShip } from './settle.js';
import { drawShip } from './draw.js';
import { ghostOf } from './ghost.js';
import { smoothNormals } from '../smooth.js';
import { useSea } from '../../world/island.js';

self.onmessage = (ev) => {
  const m = ev.data;
  if (m.type !== 'ship' && m.type !== 'inside' && m.type !== 'ghost') return;
  useSea(m.sea);
  const transfer = [];
  const arr = (geo) => [...geo.arrays()].map(([k, a]) => {
    const p = a.position.slice(), n = a.normal.slice(), o = { position: p, normal: n };
    transfer.push(p.buffer, n.buffer);
    if (m.smooth) { o.smooth = smoothNormals(p, n); transfer.push(o.smooth.buffer); }
    return [k, o];
  });
  if (m.type === 'inside') {
    const r = drawShip(m.design, m.sol, { low: m.low, part: 'interior', anchors: m.anchors });
    self.postMessage({ id: m.id, arrays: arr(r.geo) }, transfer);
    return;
  }
  if (m.type === 'ghost') {
    const g = ghostOf(m.design, m.seed);
    self.postMessage({ id: m.id, sol: g.sol, position: g.position, boxes: g.boxes }, [g.position.buffer]);
    return;
  }
  const sol = solveShip(m.design, { seed: m.seed });
  const r = drawShip(m.design, sol, { low: m.low, part: 'exterior' });
  const L = r.lines;
  const out = {
    id: m.id, sol, arrays: arr(r.geo), triangles: r.geo.triangles(), anchors: r.anchors, fittings: r.fittings, covers: arr(r.covers), far: arr(r.far),
    movers: r.movers.map((v) => ({ kind: v.kind, mast: v.mast, pivot: v.pivot, arrays: arr(v.geo), furl: v.furl ? arr(v.furl) : null })),
    bounds: { min: [-L.beam / 2 - 0.2, -L.draft, L.zBow - (r.anchors.sprit?.len ?? 0) - 0.2], max: [L.beam / 2 + 0.2, Math.max(...r.anchors.masts.map((q) => q.top[1]), L.sheerY(0) + 3), L.zStern + 0.8], length: L.length, beam: L.beam, draft: L.draft },
  };
  self.postMessage(out, transfer);
};
