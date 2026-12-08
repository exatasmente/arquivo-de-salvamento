// The ghost: before a block or a photograph's volume is put down, the architecture it would become, solved with
// the cells already standing round it, drawn pale and translucent (green when it may be put, red when not), with
// its edges traced. Never a box: what shows is the wall, the window, the roof that would be there.
import { solveBuilding, components, makeWorld, toKeySet } from './solve.js';
import { STYLE_OF, styledCells } from './meshes.js';
import { drawBuilding } from './draw.js';
import { seedOf } from './hash.js';
import { CELL, LEVEL, floorY, columnGround } from '../world/island.js';

const MARGIN = 0.75;   // how far beyond its columns a ghost keeps what it draws (eaves, sills, a balcony)

/**
 * Only the triangles that belong to the new cells: those whose middle falls over one of their columns (with a
 * margin) and between their floors (from the ground under the lowest, up to the roof over the highest).
 */
export function ghostTriangles(arrays, fresh, set) {
  const cols = new Map();
  for (const k of fresh) {
    const [x, l, z] = k.split(',').map(Number), ck = `${x},${z}`;
    const c = cols.get(ck) ?? { x, z, lo: l, hi: l };
    c.lo = Math.min(c.lo, l); c.hi = Math.max(c.hi, l);
    cols.set(ck, c);
  }
  const ranges = [...cols.values()].map((c) => ({
    x0: c.x * CELL - MARGIN, x1: (c.x + 1) * CELL + MARGIN, z0: c.z * CELL - MARGIN, z1: (c.z + 1) * CELL + MARGIN,
    y0: set.has(`${c.x},${c.lo - 1},${c.z}`) ? floorY(c.lo) - 0.05 : floorY(c.lo) - 4,
    y1: set.has(`${c.x},${c.hi + 1},${c.z}`) ? floorY(c.hi + 1) + 0.05 : floorY(c.hi + 1) + 3,
  }));
  const pos = [], nor = [];
  for (const a of arrays.values()) {
    const P = a.position, N = a.normal;
    for (let i = 0; i < P.length; i += 9) {
      const x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3;
      if (!ranges.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && y >= r.y0 && y <= r.y1)) continue;
      for (let k = 0; k < 9; k++) { pos.push(P[i + k]); nor.push(N[i + k]); }
    }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor) };
}

/** createGhost(T, kit, { style, seed, ground }) → { group, show(cells, ok, { around }), hide() }. */
/** createGhost(T, kit, { seed, ground }) → { group, show(cells, ok, { around, style: 'v' | 's' }), hide() }. */
export function createGhost(T, kit, { style: oneStyle = 'v', seed = 0, ground = columnGround } = {}) {
  seed = seedOf(seed);
  const group = new T.Group();
  group.name = 'ghost';
  group.visible = false;
  const body = new T.MeshLambertMaterial({ color: 0xc8ffd8, emissive: 0x2a6040, transparent: true, opacity: 0.5, depthWrite: false });
  const line = new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
  const TINT = { ok: [0xc8ffd8, 0x2a6040, 0xf0fff4], no: [0xffb0a8, 0x702820, 0xffe0dc] };
  let lastKey = '', mesh = null, edges = null;

  function clear() {
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); mesh = null; }
    if (edges) { group.remove(edges); edges.geometry.dispose(); edges = null; }
  }

  function show(cells, ok = true, { around, style: st = oneStyle } = {}) {
    const code = st === 's' || st === 'future' ? 's' : 'v', style = STYLE_OF[code];
    const fresh = [...toKeySet(cells)];
    const [c, e, l] = ok ? TINT.ok : TINT.no;
    body.color.setHex(c); body.emissive.setHex(e); line.color.setHex(l);
    group.visible = fresh.length > 0;
    const aroundStyles = styledCells(around);
    const others = new Set(aroundStyles.keys());
    const key = code + fresh.sort().join(';') + '|' + [...others].length + ':' + [...aroundStyles].map((p) => p.join('')).sort().join(';').length;
    if (key === lastKey) return;
    lastKey = key;
    clear();
    if (!fresh.length) return;
    const set = new Set([...others, ...fresh]);
    const world = makeWorld(set, ground);
    const mine = new Set(fresh);
    const merged = new Map();
    // The ghost's architecture: it joins the rooms of that architecture round it, and meets the others wall to wall.
    const same = new Set([...fresh, ...[...others].filter((k) => aroundStyles.get(k) === code)]);
    for (const comp of components(same, fresh)) {
      if (!comp.some((k) => mine.has(k))) continue;
      const b = solveBuilding(comp, world, { style, seed });
      const { geo } = drawBuilding(b, style, world, seed, { part: 'exterior' });
      const part = ghostTriangles(geo.arrays(), fresh.filter((k) => comp.includes(k)), set);
      merged.set(comp[0], part);
    }
    let n = 0;
    for (const p of merged.values()) n += p.position.length;
    const pos = new Float32Array(n), nor = new Float32Array(n);
    let o = 0;
    for (const p of merged.values()) { pos.set(p.position, o); nor.set(p.normal, o); o += p.position.length; }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    mesh = new T.Mesh(geo, body);
    mesh.renderOrder = 10;
    edges = new T.LineSegments(new T.EdgesGeometry(geo, 35), line);
    edges.renderOrder = 11;
    group.add(mesh, edges);
  }

  return { group, show, hide() { group.visible = false; } };
}
void LEVEL;
