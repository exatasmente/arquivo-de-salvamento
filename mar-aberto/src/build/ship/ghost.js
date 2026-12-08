// The ship's ghost in the shipyard: what a design would become, before it is paid for. The lofted hull, its houses
// and its rig in one see-through colour (green: it can be built; red: it cannot, and why is the caller's to say),
// the cells that changed outlined in a brighter box, so one sees where the work is, and the cells of a room or a
// house no way reaches (sol.issues, settle.js) in red, so one sees what to open up before launching. Cheap: drawn at
// low detail, made on the ship's worker where there is one, and made again only when the design changes.
//   const ghost = createShipGhost(T, kit, { seed, worker })
//   ghost.show(design, ok, { changed: ['i,l,j', …], issues = true })   ghost.hide()   ghost.group (the ship's frame)
//   ghost.busy() (a design on the worker, not shown yet)   ghost.issues() (the shown design's sol.issues, or null)
//   ghost.warm(renderer, camera) → promise: its shaders made ahead, so the first show costs no frame (call it with
//   the ghost in the scene, once the scene has drawn a frame in its look: the shaders are made for that look)
//   shipCellBox(design, sol, [i, l, j]) → { x, z, y0, y1, w, d } where a cell of the volume stands, in the ship's frame
//   ghostOf(design, seed) → { sol, position, boxes } what the ghost shows, made anywhere (the worker uses it)
import { solveShip } from './settle.js';
import { drawShip } from './draw.js';
import { linesOf, ALONG, ACROSS, LEVEL_H } from './lines.js';
import { seedOf } from '../hash.js';

/** Where a cell of the volume stands in the ship's frame (the station's middle along, the level's floor up). */
export function shipCellBox(design, sol, [i, l, j], L = null) {
  L ??= linesOf(design, sol);
  const mid = sol.stations[i]?.mid ?? sol.stations[Math.max(sol.i0, Math.min(sol.i1, i))].mid;
  const y0 = L.soleY(l);
  return { x: (j - mid / 2) * ACROSS, z: L.zOf(i), y0, y1: y0 + LEVEL_H, w: ACROSS, d: ALONG };
}

/** What the ghost of a design shows: the solution, the drawing's points in one array, where each cell stands. */
export function ghostOf(design, seed) {
  const sol = solveShip(design, { seed });
  const r = drawShip(design, sol, { low: true });
  // all of it in one mesh: the outside and its movers (booms, wheel, rudder) where they stand at rest
  const parts = [[r.geo, [0, 0, 0]], ...r.movers.map((m) => [m.geo, m.pivot])];
  let n = 0;
  for (const [g] of parts) for (const [, a] of g.arrays()) n += a.position.length;
  const position = new Float32Array(n);
  let o = 0;
  for (const [g, p] of parts) for (const [, a] of g.arrays()) { for (let q = 0; q < a.position.length; q += 3) { position[o++] = a.position[q] + p[0]; position[o++] = a.position[q + 1] + p[1]; position[o++] = a.position[q + 2] + p[2]; } }
  const boxes = {};
  for (const k of Object.keys(design.cells)) boxes[k] = shipCellBox(design, sol, k.split(',').map(Number), r.lines);
  return { sol, position, boxes };
}

const keyOf = (design) => JSON.stringify([Object.keys(design.cells).sort().map((c) => c + design.cells[c]), (design.parts ?? []).map((p) => p.kind + p.at.join(',')).sort()]);

export function createShipGhost(T, kit, { seed = 0, worker = 'auto' } = {}) {
  const seaSeed = seed;
  seed = seedOf(seed);
  const group = new T.Group();
  group.name = 'ship-ghost';
  const mats = {
    ok: new T.MeshBasicMaterial({ color: '#8ef0b0', transparent: true, opacity: 0.3, depthWrite: false }),
    bad: new T.MeshBasicMaterial({ color: '#ff7a66', transparent: true, opacity: 0.3, depthWrite: false }),
    cell: new T.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.35, depthWrite: false }),
    edge: new T.LineBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.9 }),
    lost: new T.MeshBasicMaterial({ color: '#ff3b2e', transparent: true, opacity: 0.32, depthWrite: false }),
    lostEdge: new T.LineBasicMaterial({ color: '#ff3b2e', transparent: true, opacity: 0.95 }),
  };
  let key = null, body = null, marks = null, okNow = null, made = null, want = null;
  const clear = (o) => { if (o) { group.remove(o); o.traverse((c) => { if (c.geometry) c.geometry.dispose(); }); } };

  // the worker: the ghost made off the main thread (a browser); else here
  let pool = null, nextId = 1, pending = null;
  if (worker !== false && typeof Worker !== 'undefined') {
    try {
      pool = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      pool.onmessage = (ev) => {
        const res = ev.data;
        if (!pending || res.id !== pending.id) return;
        const p = pending;
        pending = null;
        put(p.key, res);
        if (want) draw(want);
      };
      pool.onerror = () => { pool = null; const p = pending; pending = null; if (p) { put(p.key, ghostOf(p.design, seed)); if (want) draw(want); } };
    } catch { pool = null; }
  }

  /** Puts up a made ghost as the body. */
  function put(k, g) {
    clear(body);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(g.position, 3));
    body = new T.Mesh(geo, okNow === false ? mats.bad : mats.ok);
    body.renderOrder = 2;
    group.add(body);
    key = k;
    made = { sol: g.sol, boxes: g.boxes };
  }
  const boxMesh = (b, mat, edge) => {
    const geo = new T.BoxGeometry(b.w - 0.04, b.y1 - b.y0 - 0.04, b.d - 0.04);
    const m = new T.Mesh(geo, mat);
    m.position.set(b.x, (b.y0 + b.y1) / 2, b.z);
    m.renderOrder = 3;
    m.add(new T.LineSegments(new T.EdgesGeometry(geo), edge));
    return m;
  };
  /** The colour, the changed cells and the cells no way reaches, over the body made for this design. */
  function draw({ ok, changed, issues }) {
    if (!body) return;
    body.material = ok ? mats.ok : mats.bad;
    okNow = ok;
    clear(marks); marks = null;
    const lost = issues ? (made.sol.issues ?? []).flatMap((q) => q.cells.map((c) => c.join(','))) : [];
    if (!changed.length && !lost.length) return;
    marks = new T.Group();
    const at = (k) => made.boxes[k] ?? null;
    for (const k of new Set(lost)) { const b = at(k); if (b) marks.add(boxMesh(b, mats.lost, mats.lostEdge)); }
    for (const c of changed) { const b = at(typeof c === 'string' ? c : c.join(',')); if (b) marks.add(boxMesh(b, mats.cell, mats.edge)); }
    group.add(marks);
  }

  function show(design, ok = true, { changed = [], issues = true } = {}) {
    group.visible = true;
    const k = keyOf(design);
    want = { ok, changed, issues };
    if (k !== key) {
      if (pool) {
        // the old ghost stays up (recoloured) until the new one comes back
        if (!pending || pending.key !== k) {
          const id = nextId++;
          pending = { id, key: k, design: structuredClone(design) };
          pool.postMessage({ type: 'ghost', id, seed, sea: seaSeed, design: pending.design });
        }
        if (body) { body.material = ok ? mats.ok : mats.bad; okNow = ok; }
        return api;
      }
      put(k, ghostOf(design, seed));
    }
    draw(want);
    return api;
  }
  const api = {
    group, show,
    hide() { group.visible = false; return api; },
    busy: () => pending !== null,
    /**
     * Readies the ghost's materials on the GPU ahead of the first show (their shaders made then cost a frame,
     * ~0.1 s, the first time a ghost comes up): a throwaway mesh of each, compiled off-screen. → a promise.
     */
    warm(renderer, camera) {
      if (!renderer?.compile) return Promise.resolve();
      // (in the scene the ghost is in, so the shaders are the ones it will use: its fog, its lights)
      let root = group;
      while (root.parent) root = root.parent;
      // (each material on the kind of geometry it will draw: the body's points alone, the boxes, their edges)
      const geo = new T.BoxGeometry(0.1, 0.1, 0.1), edges = new T.EdgesGeometry(geo), bare = new T.BufferGeometry(), probe = new T.Group();
      bare.setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3));
      for (const m of [mats.ok, mats.bad]) probe.add(new T.Mesh(bare, m));
      for (const m of [mats.cell, mats.lost]) probe.add(new T.Mesh(geo, m));
      for (const m of [mats.edge, mats.lostEdge]) probe.add(new T.LineSegments(edges, m));
      // (not in a scene yet: in one of its own, without fog or lights)
      const scene = root.isScene ? root : new T.Scene(), holder = root.isScene ? group : scene;
      const vis = group.visible;
      group.visible = true;
      holder.add(probe);
      // (the programs are made as the call walks the scene; the probe comes straight out, never drawn)
      let p;
      try { p = renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera)); } catch { p = Promise.resolve(); }
      holder.remove(probe); group.visible = vis;
      const done = () => { geo.dispose(); edges.dispose(); bare.dispose(); };
      return p.then(done, done);
    },
    issues: () => made?.sol.issues ?? null,
    dispose() { clear(body); clear(marks); body = marks = null; key = null; pool?.terminate(); for (const m of Object.values(mats)) m.dispose(); },
  };
  void kit;
  return api;
}
