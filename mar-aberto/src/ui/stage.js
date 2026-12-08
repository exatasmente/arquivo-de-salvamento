// What the interface puts in the world itself: stand-ins for things while the world has no model of them
// (`world.item ?? stage.item`), the ring of progress at a thing being worked, things flying to the pack, the thing in
// the hand, and what was just said (read by the HUD). The marks on the screen are the HUD's (src/ui/hud.js).
import { ITEMS } from '../world/craft.js';

const INK = '#fff1c8', SHADE = '#1b1410';

/** How each thing looks while there is no model: a shape, a colour. */
const LOOK = {
  wood: ['log', '#8a5a34'], fiber: ['tuft', '#b9c46a'], stone: ['rock', '#9a9a94'], clay: ['rock', '#b5694a'], sand: ['pile', '#e3cf94'],
  ore: ['rock', '#5a6070'], resin: ['drop', '#d9a03a'], shell: ['shell', '#f1d9e0'], coconut: ['ball', '#6b4a2c'], berry: ['ball', '#b0304f'], fish: ['fish', '#7aa6c0'],
  plank: ['plank', '#c89a62'], rope: ['coil', '#cdb98a'], cloth: ['flat', '#f2eee0'], brick: ['brick', '#b5593b'], glass: ['drop', '#9fd6e8'], lime: ['pile', '#f4f1e6'],
  charcoal: ['rock', '#2a2a2e'], iron: ['bar', '#7d828c'], pitch: ['drop', '#22201c'], meal: ['bowl', '#d6a85a'],
  axe: ['tool', '#9a9a94'], shovel: ['tool', '#a8a8a0'], pick: ['tool', '#8c8c86'], rod: ['rod', '#8a6a3a'],
  bench: ['crate', '#8a5a3a'], kiln: ['dome', '#b5593b'], loom: ['crate', '#c9b79a'], forge: ['crate', '#4a4a52'], yard: ['crate', '#8a6a40'], post: ['crate', '#9a8a60'],
  coin: ['coin', '#e3b95e'],
};
export const ITEM_KEYS = Object.keys(ITEMS);

export function createStage(world) {
  const T = world.T, scene = world.scene, camera = world.camera;
  if (camera.parent !== scene) scene.add(camera);
  const touch = () => document.body.classList.contains('touch');
  const tanHalf = () => Math.tan((camera.fov * Math.PI) / 360);

  // ----- textures: a canvas drawn once, nearest-neighbour so it keeps the look of the rest
  function texture(canvas) { const t = new T.CanvasTexture(canvas); t.magFilter = T.NearestFilter; t.minFilter = T.LinearFilter; t.generateMipmaps = false; if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; return t; }
  const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ----- things: a small shape for every key of ITEMS
  const geos = {}, mats = {};
  const geo = (k, make) => (geos[k] ??= make());
  const mat = (color) => (mats[color] ??= new T.MeshLambertMaterial({ color }));
  function shape(kind) {
    const [s, color] = LOOK[kind] ?? ['rock', '#aaa'], m = mat(color), g = new T.Group();
    const add = (geometry, x = 0, y = 0, z = 0, mm = m) => { const o = new T.Mesh(geometry, mm); o.position.set(x, y, z); g.add(o); return o; };
    switch (s) {
      case 'log': add(geo('log', () => new T.CylinderGeometry(0.035, 0.035, 0.16, 7)), 0, 0.035, 0).rotation.z = Math.PI / 2; break;
      case 'plank': add(geo('plank', () => new T.BoxGeometry(0.2, 0.03, 0.07)), 0, 0.015, 0); break;
      case 'brick': add(geo('brick', () => new T.BoxGeometry(0.12, 0.06, 0.06)), 0, 0.03, 0); break;
      case 'bar': add(geo('bar', () => new T.BoxGeometry(0.16, 0.04, 0.05)), 0, 0.02, 0); break;
      case 'rock': add(geo('rock', () => new T.DodecahedronGeometry(0.06, 0)), 0, 0.05, 0); break;
      case 'ball': add(geo('ball', () => new T.SphereGeometry(0.05, 8, 6)), 0, 0.05, 0); break;
      case 'tuft': add(geo('tuft', () => new T.ConeGeometry(0.07, 0.12, 6)), 0, 0.06, 0); break;
      case 'pile': add(geo('pile', () => new T.ConeGeometry(0.1, 0.07, 8)), 0, 0.035, 0); break;
      case 'drop': add(geo('drop', () => new T.OctahedronGeometry(0.05, 0)), 0, 0.05, 0); break;
      case 'shell': add(geo('shell', () => new T.SphereGeometry(0.06, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), 0, 0.01, 0); break;
      case 'fish': add(geo('fish', () => new T.SphereGeometry(0.08, 8, 5)), 0, 0.04, 0).scale.set(1.6, 0.6, 0.6); break;
      case 'coil': add(geo('coil', () => new T.TorusGeometry(0.06, 0.02, 5, 10)), 0, 0.03, 0).rotation.x = Math.PI / 2; break;
      case 'flat': add(geo('flat', () => new T.BoxGeometry(0.16, 0.02, 0.12)), 0, 0.01, 0); break;
      case 'bowl': add(geo('bowl', () => new T.CylinderGeometry(0.07, 0.04, 0.05, 8)), 0, 0.025, 0); break;
      case 'coin': add(geo('coin', () => new T.CylinderGeometry(0.04, 0.04, 0.012, 10)), 0, 0.006, 0); break;
      case 'tool': add(geo('stick', () => new T.CylinderGeometry(0.012, 0.012, 0.2, 5)), 0, 0.1, 0); add(geo('head', () => new T.BoxGeometry(0.1, 0.05, 0.02)), 0.03, 0.19, 0, mat(color)); break;
      case 'rod': add(geo('rodg', () => new T.CylinderGeometry(0.008, 0.012, 0.3, 5)), 0, 0.15, 0); break;
      case 'dome': add(geo('dome', () => new T.SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), 0, 0, 0); break;
      case 'crate': add(geo('crate', () => new T.BoxGeometry(0.2, 0.14, 0.2)), 0, 0.07, 0); break;
      default: add(geo('rock', () => new T.DodecahedronGeometry(0.06, 0)), 0, 0.05, 0);
    }
    return g;
  }
  const PILE = [[0, 0, 0], [0.09, 0, 0.03], [-0.08, 0, 0.05], [0.02, 0.05, 0.02], [-0.03, 0, -0.09], [0.1, 0, -0.07], [-0.1, 0, -0.04], [0.04, 0.1, 0]];
  /** `world.item(kind)` -> { object, set(n), hold, base }: about 0.15 m, resting on its base; the pile says how many. */
  function item(kind) {
    const object = new T.Group(), parts = PILE.map(([x, y, z]) => { const s = shape(kind); s.position.set(x, y, z); s.rotation.y = (x + z) * 9; object.add(s); return s; });
    const api = {
      object, kind, hold: { pos: [0.25, -0.22, -0.55], rot: [0.3, -0.5, 0] }, base: 0,
      set(n) { const k = n <= 0 ? 0 : n === 1 ? 1 : n <= 4 ? 3 : n <= 12 ? 5 : 8; parts.forEach((p, i) => { p.visible = i < k; }); api.n = n; return api; },
    };
    api.set(1); return api;
  }
  /** Drops what a thing's materials hold, for things that are thrown away (a pop, a hand): shapes and materials are shared. */
  const onTop = (obj) => obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.depthTest = false; o.renderOrder = 997; } });

  // ----- progress drawn at the thing: sixteen ring textures, made on first use
  const prog = [];
  const progMark = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
  progMark.renderOrder = 1001; progMark.visible = false; progMark.frustumCulled = false; scene.add(progMark);
  function progress(at, p) {
    if (!at || p == null) { progMark.visible = false; return; }
    const i = Math.max(0, Math.min(15, Math.round(p * 15)));
    if (!prog[i]) {
      const c = makeCanvas(96, 96), g = c.getContext('2d'); g.lineWidth = 12; g.strokeStyle = SHADE; g.beginPath(); g.arc(48, 48, 36, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(255,241,200,.3)'; g.lineWidth = 8; g.beginPath(); g.arc(48, 48, 36, 0, 7); g.stroke();
      g.strokeStyle = INK; g.lineCap = 'round'; g.beginPath(); g.arc(48, 48, 36, -Math.PI / 2, -Math.PI / 2 + (i / 15) * Math.PI * 2); g.stroke();
      prog[i] = texture(c); prog[i].needsUpdate = true;
    }
    progMark.material.map = prog[i]; progMark.material.needsUpdate = true;
    const f = touch() ? 0.1 : 0.08, th = tanHalf(); progMark.scale.set(f * 2 * th, f * 2 * th, 1); progMark.position.set(at[0], at[1], at[2]); progMark.visible = true;
  }

  // ----- a cloth, a chest, crates: where things are laid
  function chest() {
    const g = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(0.9, 0.5, 0.55), mat('#7a5230')), lid = new T.Mesh(new T.CylinderGeometry(0.275, 0.275, 0.9, 8, 1, false, 0, Math.PI), mat('#6a4528'));
    body.position.y = 0.25; lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2; lid.position.y = 0.5; lid.scale.set(1, 1, 1);
    g.add(body, lid); return g;
  }
  function crates() {
    const g = new T.Group();
    for (const [x, y, z] of [[0, 0.17, 0], [0.4, 0.17, 0], [0.2, 0.51, 0]]) { const m = new T.Mesh(new T.BoxGeometry(0.36, 0.34, 0.36), mat('#9a7442')); m.position.set(x, y, z); g.add(m); }
    return g;
  }

  // ----- things that fly to the pack, the thing in the hand, a word said to the eye
  const pops = [];
  function pop(kind, from, to, ms = 800) { const it = item(kind); it.set(1); it.object.scale.setScalar(1.6); onTop(it.object); it.object.position.set(...from); scene.add(it.object); pops.push({ it, from, to, t0: performance.now(), ms }); }
  let handKind = null, handObj = null;
  function setHand(kind) {
    if (kind === handKind) return; handKind = kind;
    if (handObj) { camera.remove(handObj); handObj = null; }
    if (!kind) return;
    const it = item(kind); it.set(1); handObj = it.object; onTop(handObj); handObj.scale.setScalar(1.8);
    handObj.position.set(...it.hold.pos); handObj.rotation.set(...it.hold.rot); camera.add(handObj);
  }
  let said = null;
  function say(text, ms = 2600) { said = text ? { text, until: performance.now() + ms } : null; }

  function update() {
    const now = performance.now();
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i], k = Math.min(1, (now - p.t0) / p.ms), e = k * k;
      p.it.object.position.set(p.from[0] + (p.to[0] - p.from[0]) * e, p.from[1] + (p.to[1] - p.from[1]) * e + Math.sin(k * Math.PI) * 0.25, p.from[2] + (p.to[2] - p.from[2]) * e);
      if (k >= 1) { scene.remove(p.it.object); pops.splice(i, 1); }
    }
    if (said && now > said.until) said = null;
    if (handObj) handObj.rotation.y = (handObj.rotation.y * 0 + Math.sin(now / 900) * 0.2) - 0.5;
    return said?.text ?? null;
  }

  return {
    item, progress, chest, crates, pop, setHand, say, update, shape, onTop,
    get handKind() { return handKind; }, get progressing() { return progMark.visible; }, get saidNow() { return said?.text ?? null; },
  };
}
