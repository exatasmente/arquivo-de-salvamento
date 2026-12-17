// The shop that stretches (design 7.3, space C): the plan of the shop at three levels (0 normal, 1, 2). Level 1 and 2 add rows of gondolas between the door and the
// counter and take the counter, the register, the scanner and the camera monitor back to the south. Nothing is rebuilt: the extra gondolas are pieces of the
// attach (scenes/liminar/attach.js) switched on and off with their colliders, and the counter's own parts are MOVED, then put back exactly.
//
//   const shop = createStretchedShop(world, render, attach, cfg);   // cfg = data.liminar['espacos-c'].planta
//   shop.setLevel(n)       puts the plan at level n (0..2): colliders, anchors, meshes; the caller asks the nav to rebuild (attach.rebuildNav())
//   shop.level, shop.rects(n), shop.region(), shop.describe()
//
// How the counter moves: the posto merges the static parts of every prop into a few big meshes (scenes/paint.js), so the counter's body cannot be moved as an
// object. The vertices of the triangles that lie entirely inside the counter's box (counter, register, scanner, monitor) are found once and moved on z, and
// put back to their saved value at level 0 (so level 0 is the very same buffer). The loose parts (the dyn groups: hit boxes, drawer, screen, cups), the anchors and the counter's
// collider move with them; the models of the new picture (`storeModel` meshes with a fixed matrix) move too. Nothing here reads a clock or draws a random number.
// With `?editor` the entities are separate groups and this is not used (createSpaceC returns null).
// (entities.js reaches `three`, which Node cannot resolve: it is loaded when the shop is made, in the browser, so that the pure tests can import this file)

const MOVE_ANCHORS = ['balcao', 'caixa', 'leitor', 'monitor', 'monitorTela', 'esconderijo4', 'copoBalcao1', 'copoBalcao2'];
const MOVE_IDS = ['balcao', 'caixa', 'leitor', 'monitor'];     // the interactables whose group moves

export function createStretchedShop(world, render, attach, cfg) {
  const T = render.THREE, posto = world.posto;
  const levels = cfg.niveis;                                    // [{ recuo, gondolas: [{ x, z, ry, comprimento, semente }] }, ...] (cumulative: level n shows the gondolas of 1..n)
  const box = cfg.regiao;                                       // { x: [a, b], z: [a, b], y: [a, b] } of what moves
  let level = 0;
  let index = null;                                             // lazily: the vertices to move
  const dynBase = new Map(), anchorBase = new Map();
  let counterCol = null, colBase = null, hitBox = null, hitBase = 0;
  const tintOf = (a) => posto.areas[a]?.tint ?? 1;
  const kit = { builder: null, seed: posto.seedInfo.seed, areaAt: (x, z) => posto.areaAt(x, z), tintOf };

  // ---- the extra gondolas: one piece per level, built now but put into the attach (and so into the shared collider list) only when first needed, so that the
  // first, non-live build of the nav never meets a collider that is switched off
  let buildEntity = null;
  const ready = import('../../entities.js').then((m) => { buildEntity = m.buildEntity; });
  const pieces = levels.map((lv, i) => ({ id: `loja-estica-${i + 1}`, lv, i, group: null, cols: [], handle: null }));
  function make(p) {
    p.group = new T.Group();
    (p.lv.gondolas || []).forEach((g, k) => {
      // a length that the store's model does not replace (3.5, not 3.6): the same procedural gondola in both looks
      const e = { id: `${p.id}-${k}`, type: 'prateleira', pos: [g.x, 0, g.z], rot: [0, g.ry || 0, 0], scale: [1, 1, 1], params: { comprimento: g.comprimento, semente: g.semente ?? k } };
      const m = buildEntity(render, kit, e);
      p.group.add(m.root); for (const c of m.colliders) p.cols.push({ ...c, id: e.id });
    });
  }
  /** The rectangles the gondolas of levels 1..n take ([x0, z0, x1, z1]), from the layout (no mesh needed). */
  const rects = (n) => { const out = []; for (let i = 0; i < n; i++) for (const g of levels[i].gondolas || []) { const al = Math.abs(Math.sin(g.ry || 0)) > 0.5, hx = (al ? 0.3 : g.comprimento / 2), hz = (al ? g.comprimento / 2 : 0.3); out.push([g.x - hx, g.z - hz, g.x + hx, g.z + hz]); } return out; };
  function showPiece(p, v) {
    if (v && !p.handle) { if (!p.group) make(p); p.handle = attach.add(p.id, { object3D: p.group, colliders: p.cols }, { visible: true }); }
    else if (p.handle) p.handle.show(v);
  }

  // ---- the counter
  function find() {
    if (index) return index;
    const inb = (x, y, z) => x >= box.x[0] && x <= box.x[1] && z >= box.z[0] && z <= box.z[1] && y >= box.y[0] && y <= box.y[1];
    const recs = [];
    for (const m of posto.group.children) {
      if (!m.isMesh || m.userData.storeModel || !m.geometry?.attributes?.position || m.geometry.index) continue;
      const p = m.geometry.attributes.position, n = p.count, take = [];
      for (let t = 0; t + 2 < n; t += 3) {
        let all = true;
        for (let k = 0; k < 3 && all; k++) all = inb(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
        if (all) take.push(t, t + 1, t + 2);
      }
      if (take.length) { const idx = Uint32Array.from(take); recs.push({ geo: m.geometry, idx, z0: Float32Array.from(idx, (i) => p.getZ(i)) }); }
    }
    for (const id of MOVE_IDS) {
      const it = world.interactables.find((q) => q.id === id), g = it?.object3D?.parent;
      if (g && !dynBase.has(g)) dynBase.set(g, g.position.z);
    }
    for (const cp of posto.cups?.list || []) if (cp.dyn && !dynBase.has(cp.dyn)) dynBase.set(cp.dyn, cp.dyn.position.z);
    const hb = world.interactables.find((q) => q.id === 'esconderijo4')?.object3D; if (hb) { hitBox = hb; hitBase = hb.position.z; }
    for (const n of MOVE_ANCHORS) { const a = world.anchors[n]; if (a) anchorBase.set(n, a.pos.z); }
    counterCol = world.colliders.find((c) => !c.door && Math.abs(c.min[0] - 10.2) < 0.02 && Math.abs(c.max[0] - 15.9) < 0.02 && Math.abs(c.min[2] - 8.05) < 0.02);
    if (counterCol) colBase = [counterCol.min[2], counterCol.max[2]];
    index = { recs };
    return index;
  }
  /** The meshes of the new picture that stand for the counter's parts (they appear when the models arrive: it is called again by `sync`). */
  function modelMeshes() {
    const out = [];
    world.group.traverse((o) => { if (o.isMesh && o.userData.storeModel && MOVE_IDS.includes(o.userData.entityId) && o.matrixAutoUpdate === false) out.push(o); });
    return out;
  }
  function moveCounter(dz) {
    const ix = find();
    for (const r of ix.recs) {
      const p = r.geo.attributes.position;
      for (let i = 0; i < r.idx.length; i++) p.setZ(r.idx[i], r.z0[i] + dz);
      p.needsUpdate = true; r.geo.computeBoundingSphere();
    }
    for (const [g, z] of dynBase) g.position.z = z + dz;
    if (hitBox) hitBox.position.z = hitBase + dz;
    for (const [n, z] of anchorBase) world.anchors[n].pos.z = z + dz;
    if (counterCol) { counterCol.min[2] = colBase[0] + dz; counterCol.max[2] = colBase[1] + dz; }
    for (const m of modelMeshes()) { if (m.userData.__z0 === undefined) m.userData.__z0 = m.matrix.elements[14]; m.matrix.elements[14] = m.userData.__z0 + dz; m.matrixWorldNeedsUpdate = true; }
  }

  function setLevel(n) {
    if (!buildEntity) return level;
    n = Math.max(0, Math.min(levels.length, n | 0));
    for (let i = 0; i < pieces.length; i++) showPiece(pieces[i], i < n);
    moveCounter(n ? levels[n - 1].recuo : 0);
    level = n;
    return level;
  }
  /** After the models of the new picture arrive late: their meshes take the counter's place too. */
  const sync = () => { if (level) for (const m of modelMeshes()) { if (m.userData.__z0 === undefined) m.userData.__z0 = m.matrix.elements[14]; m.matrix.elements[14] = m.userData.__z0 + levels[level - 1].recuo; } };

  return {
    setLevel, sync, rects, ready, get isReady() { return Boolean(buildEntity); }, get level() { return level; },
    levels: levels.length, recuo: (n) => (n ? levels[n - 1].recuo : 0),
    region: () => box,
    describe() { return { nivel: level, recuo: level ? levels[level - 1].recuo : 0, triangulosMovidos: index ? index.recs.reduce((s, r) => s + r.idx.length / 3, 0) : null, pronta: Boolean(buildEntity), gondolas: pieces.map((p) => p.lv.gondolas?.length || 0) }; },
  };
}
