// A stand-in for the world (src/isle/world.js), for when it does not load: the archipelago of the sea's seed as
// flat-shaded ground from groundY, a sea plane, the piers as boxes, a simple boat with a flat deck and the same
// boat() API, a sun that moves with setClock. Same API as the real one (the parts the game calls), small and ugly
// on purpose. The buildings are the real ones: they take the kit, which is the real kit.
import * as T from 'three';
import { createKit } from '../isle/kit.js';
import { useSea, islands, groundY, nearestIsland, TIDES, CELL } from '../world/island.js';
import { nodesOf, NODE_KINDS } from '../world/nodes.js';

const DAY = 900;   // seconds of the sea's clock for a whole day

export async function createStandinWorld(canvas, { quality = 'alta', seed = 0 } = {}) {
  useSea(seed >>> 0);
  const renderer = new T.WebGLRenderer({ canvas, antialias: quality === 'alta' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'alta' ? 2 : 1.25));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(65, 16 / 9, 0.1, 5200);
  const hemi = new T.HemisphereLight('#ffffff', '#445566', 1), sun = new T.DirectionalLight('#ffffff', 1);
  scene.add(hemi, sun, sun.target);
  const kit = createKit(T);

  // The ground of every island: triangles over groundY, 4 m apart.
  const pos = [], col = [], c = new T.Color();
  for (const isl of islands()) {
    const STEP = isl.r > 60 ? 4 : 3, R = Math.ceil(isl.reach / STEP) + 1;
    for (let i = -R; i < R; i++) for (let j = -R; j < R; j++) {
      const x0 = isl.x + i * STEP, z0 = isl.z + j * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
      const H = (x, z) => groundY(x, z) ?? -3;
      for (const tri of [[[x0, z0], [x0, z1], [x1, z0]], [[x1, z0], [x0, z1], [x1, z1]]]) {
        const ys = tri.map(([x, z]) => H(x, z));
        if (ys.every((y) => y < -2)) continue;
        const m = (ys[0] + ys[1] + ys[2]) / 3;
        c.set(m < 0.3 ? '#cdb98a' : m > 6 ? '#9a9a8e' : isl.kind === 'rocha' ? '#8d8a80' : isl.kind === 'areia' ? '#dccb98' : '#7fae5e');
        c.offsetHSL(0, 0, Math.sin(tri[0][0] * 0.7) * Math.cos(tri[0][1] * 0.9) * 0.025);
        tri.forEach(([x, z], k) => { pos.push(x, ys[k], z); col.push(c.r, c.g, c.b); });
      }
    }
  }
  const gg = new T.BufferGeometry();
  gg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); gg.setAttribute('color', new T.Float32BufferAttribute(col, 3)); gg.computeVertexNormals();
  scene.add(new T.Mesh(gg, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  const seaMat = new T.MeshLambertMaterial({ color: '#4d8fa3', transparent: true, opacity: 0.9 });
  const sea = new T.Mesh(new T.PlaneGeometry(9000, 9000), seaMat); sea.rotation.x = -Math.PI / 2; sea.position.y = TIDES[1]; scene.add(sea);
  const pierMat = new T.MeshLambertMaterial({ color: '#8a6a4a' });
  for (const isl of islands()) {
    const p = isl.dock, len = p.d1 - p.d0, m = new T.Mesh(new T.BoxGeometry(p.half * 2, 0.25, len), pierMat);
    const mid = (p.d0 + p.d1) / 2; m.position.set(p.x + p.c * mid, p.y - 0.15, p.z + p.s * mid); m.rotation.y = Math.atan2(p.c, p.s); scene.add(m);
  }
  const mount = new T.Group(); scene.add(mount);

  // The gatherable things: one instanced volume per kind, from the same numbers the rules use. setGone hides the gathered.
  const NODE_LOOK = { tree: ['#3f7a45', new T.ConeGeometry(1.1, 4.2, 6), 2.1], palm: ['#6aa04a', new T.ConeGeometry(1.0, 4.5, 5), 2.2], bush: ['#5c9a4a', new T.SphereGeometry(0.7, 6, 5), 0.5], berry: ['#c84a5a', new T.SphereGeometry(0.6, 6, 5), 0.5], boulder: ['#8d8a80', new T.IcosahedronGeometry(0.9, 0), 0.6], clay: ['#b0694a', new T.CylinderGeometry(1, 1, 0.12, 8), 0.06], sand: ['#e6d6a6', new T.CylinderGeometry(1.1, 1.1, 0.3, 8), 0.15], shell: ['#f1ead2', new T.SphereGeometry(0.25, 5, 4), 0.1], ore: ['#4a4a58', new T.IcosahedronGeometry(0.8, 0), 0.5] };
  const nodeMeshes = {}, nodeIndex = new Map();
  { const by = {}; for (const isl of islands()) for (const n of nodesOf(isl.id)) (by[n.kind] ??= []).push(n);
    for (const [kind, list] of Object.entries(by)) {
      const [col, geo, lift] = NODE_LOOK[kind], im = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: col }), list.length), m = new T.Matrix4();
      list.forEach((n, i) => { m.compose(new T.Vector3(n.x, (groundY(n.x, n.z) ?? 0) + lift * n.s, n.z), new T.Quaternion(), new T.Vector3(n.s, n.s, n.s)); im.setMatrixAt(i, m); nodeIndex.set(n.id, [kind, i, m.clone()]); });
      im.frustumCulled = false; scene.add(im); nodeMeshes[kind] = im;
    } }
  let goneNow = new Set();
  function setGone(map) {
    const zero = new T.Matrix4().makeScale(0, 0, 0), next = new Set(Object.keys(map ?? {}));
    for (const id of new Set([...goneNow, ...next])) { const e = nodeIndex.get(id); if (!e) continue; const [kind, i, m] = e; nodeMeshes[kind].setMatrixAt(i, next.has(id) ? zero : m); nodeMeshes[kind].instanceMatrix.needsUpdate = true; }
    goneNow = next;
  }

  // The boat: a hull box with a mast and a sail, in the contract's frame (+x starboard, +z aft, bow at -z).
  let theBoat = null;
  function boat() {
    if (theBoat) return theBoat;
    const g = new T.Group(), hull = new T.Mesh(new T.BoxGeometry(2.6, 1.0, 9), new T.MeshLambertMaterial({ color: '#c9b79a' }));
    hull.position.y = 0.2; g.add(hull);
    const mast = new T.Mesh(new T.CylinderGeometry(0.08, 0.1, 8, 6), new T.MeshLambertMaterial({ color: '#6a5a4a' })); mast.position.set(0, 4.5, -1); g.add(mast);
    const sailM = new T.Mesh(new T.PlaneGeometry(0.05, 6), new T.MeshLambertMaterial({ color: '#f4efe4', side: T.DoubleSide })); const boom = new T.Group(); boom.position.set(0, 4.5, -1);
    const cloth = new T.Mesh(new T.PlaneGeometry(4.5, 6), new T.MeshLambertMaterial({ color: '#f4efe4', side: T.DoubleSide })); cloth.rotation.y = Math.PI / 2; cloth.position.set(0, 0, 2.25); boom.add(cloth); g.add(boom);
    const DECK = 0.8, HELM = [0, 3.4];
    const api = {
      group: g,
      set(b) { g.position.set(b.x, 0, b.z); g.rotation.set(0, b.h ?? 0, 0, 'YXZ'); g.rotation.z = b.heel ?? 0; boom.rotation.y = b.boom ?? 0; cloth.visible = (b.sail ?? 0) > 0.05; },
      deck: ([x, z]) => (Math.abs(x) < 1.1 && Math.abs(z) < 4.1 ? DECK : null),
      toWorld(p) { const x = p[0], z = p.length === 3 ? p[2] : p[1], y = p.length === 3 ? p[1] : DECK, h = g.rotation.y; return [g.position.x + x * Math.cos(h) + z * Math.sin(h), y, g.position.z - x * Math.sin(h) + z * Math.cos(h)]; },
      toLocal(p) { const dx = p[0] - g.position.x, dz = p[2] - g.position.z, h = g.rotation.y; return [dx * Math.cos(h) - dz * Math.sin(h), p[1], dx * Math.sin(h) + dz * Math.cos(h)]; },
      helmAt: HELM, boardAt: [[1.0, 0], [-1.0, 0]],
    };
    scene.add(g); theBoat = api; return api;
  }

  let clock = 0, eye = [0, 0, 0];
  const people = new Map();
  const setSky = () => {
    const a = (clock % DAY) / DAY * Math.PI * 2, sh = Math.sin(a), day = Math.max(0, Math.min(1, sh * 1.6 + 0.35));
    sun.position.set(Math.cos(a) * 300 + eye[0], Math.max(40, sh * 300), 120 + eye[2]); sun.target.position.set(eye[0], 0, eye[2]);
    sun.intensity = 0.2 + day * 1.1; hemi.intensity = 0.35 + day * 0.7;
    const sky = new T.Color('#0f1a30').lerp(new T.Color(sh < 0.3 && sh > -0.1 ? '#f0b27a' : '#bfe8f4'), day);
    scene.background = sky; scene.fog = new T.Fog(sky.getHex(), 400, 3200);
  };
  const blocked = (x, z) => groundY(x, z) === null;
  const world = {
    T, renderer, scene, camera, kit, quality, seed, standin: true,
    get islands() { return islands(); },
    resize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    update(t) { sea.position.set(eye[0], TIDES[1] + Math.sin(t * 0.8) * 0.05, eye[2]); },
    draw() { renderer.render(scene, camera); },
    setView({ pos, yaw, pitch, fov }) {
      eye = pos;
      camera.position.set(...pos);
      camera.lookAt(pos[0] - Math.sin(yaw) * Math.cos(pitch), pos[1] + Math.sin(pitch), pos[2] - Math.cos(yaw) * Math.cos(pitch));
      if (fov && Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    },
    setGone, setEye(p) { if (p) eye = p; }, setClock(t) { clock = t; setSky(); }, setTide() {}, setSolid() {}, setTaken() {}, warm() { boat(); },
    move(feet, dx, dz) {
      let x = feet[0] + dx, z = feet[2] + dz;
      if (blocked(x, z)) { if (!blocked(feet[0] + dx, feet[2])) z = feet[2]; else if (!blocked(feet[0], feet[2] + dz)) x = feet[0]; else { x = feet[0]; z = feet[2]; } }
      return [x, groundY(x, z) ?? feet[1], z];
    },
    heightAt: (x, z) => groundY(x, z) ?? 0, seaHeight: () => 0,
    mount: () => mount, boat,
    avatar(seat, { tone = 0 } = {}) {
      people.get(seat)?.remove();
      const m = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 1.7, 10), new T.MeshLambertMaterial({ color: ['#c8543f', '#d9a23a', '#6fa86f', '#4a93bd', '#8d73c9', '#cf7fa3'][tone] ?? '#c8543f' }));
      scene.add(m);
      const handle = { set({ pos, yaw }) { m.position.set(pos[0], pos[1] + 0.85, pos[2]); m.rotation.y = yaw; }, wave() {}, remove() { scene.remove(m); people.delete(seat); } };
      people.set(seat, handle); return handle;
    },
  };
  void nearestIsland; void CELL;
  return world;
}
