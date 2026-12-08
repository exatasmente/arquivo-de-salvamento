// The buildings' heavy work, off the main thread: solving a building and drawing its outside or its inside are
// pure (no three), so a module worker does them and hands back the arrays, which the main thread only uploads.
// Messages in:  { type: 'set', seed, sea, cells }               every room (the world a building looks out on)
//               { type: 'build', id, comp, style, lot, low, smooth } solve and draw the outside of one building (lot:
//                                                              a town house's, or null)
//               { type: 'inside', id, b, style, low, smooth }   draw the inside (and the furniture) of a solved building
// Messages out: { id, b?, arrays: [[material, position, normal, smooth?]], movers, triangles }
import { solveBuilding, makeWorld } from './solve.js';
import { drawBuilding } from './draw.js';
import { smoothNormals } from './smooth.js';
import { useSea } from '../world/island.js';

let world = makeWorld(new Set()), seed = 0;

function pack(geo, smooth) {
  const out = [], transfer = [];
  for (const [m, a] of geo.arrays()) {
    const pos = a.position.slice(), nor = a.normal.slice(), sm = smooth ? smoothNormals(pos, nor) : null;
    out.push([m, pos, nor, sm]);
    transfer.push(pos.buffer, nor.buffer);
    if (sm) transfer.push(sm.buffer);
  }
  return { arrays: out, transfer };
}

self.onmessage = (ev) => {
  const m = ev.data;
  // The sea first: the ground every building asks about is that sea's.
  if (m.type === 'set') { useSea(m.sea); seed = m.seed; world = makeWorld(new Set(m.cells)); return; }
  const style = m.style;
  if (m.type === 'build') {
    const b = solveBuilding(m.comp, world, { style, seed, lot: m.lot ?? null });
    const { geo, movers } = drawBuilding(b, style, world, seed, { low: m.low, part: 'exterior' });
    const { arrays, transfer } = pack(geo, m.smooth);
    self.postMessage({ id: m.id, b, arrays, movers, triangles: geo.triangles() }, transfer);
  } else if (m.type === 'inside') {
    const { geo, movers } = drawBuilding(m.b, style, world, seed, { low: m.low, part: 'interior' });
    const { arrays, transfer } = pack(geo, m.smooth);
    self.postMessage({ id: m.id, arrays, movers, triangles: geo.triangles() }, transfer);
  }
};
