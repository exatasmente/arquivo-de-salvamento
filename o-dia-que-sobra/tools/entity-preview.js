// Preview of the Sol entity, in the game's own render:
//   ?look=1998            the 1998 mode (default: the new picture)      ?tier=alto|medio|leve      ?procedural   the new picture without the model
//   ?pose=<name>&t=<s>    one sheet of that pose: the four weeks, far (top row) and close (bottom row)       window.__ent.sheet(pose, t)
//   window.__ent.folha({ w, h, title }) -> dataURL     every pose x every week, from the front and from the back, and a close of the mask each week
//   window.__ent.frames({ poses, stages, views }) -> [{ pose, stage, view, png }]   one picture per case (the 1998 check compares them)
//   window.__ent.mask(stage, { w, h, view, span, lift }) -> dataURL                         the mask of a week, big (view frente | tres | lado)
//   window.__ent.body(stage, { w, h, view, close, pose }) -> dataURL                        the whole figure (or close) of a week, big
import { createRender } from '../src/render.js';
import { buildEntity, ENTITY_POSES } from '../src/models/entity.js';
import { loadClientes } from '../src/models/clientes/index.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c'), sheet = document.getElementById('sheet');
const mode = q.get('look') === '1998' ? '1998' : 'novo';
const r = createRender(canvas, { mode, tier: q.get('tier') || 'alto' }); const T = r.THREE;
const errors = [];
addEventListener('error', (e) => errors.push(String(e.message)));
if (mode === 'novo' && !q.has('procedural')) await loadClientes();
r.resize(384, 216);
r.light({ ambient: '#5a5c6a', key: '#6a6a74', keyDir: [-0.3, -1, -0.5], fog: '#07080d', fogNear: 12, fogFar: 40 });
r.camera.rotation.order = 'YXZ';
for (let i = 0; i < r.POINT_LIGHTS; i++) r.point(i, { pos: [0, -50, 0], color: new T.Color(0, 0, 0), range: 1 });
r.point(0, { pos: [0.5, 2.9, 1.7], color: new T.Color(0.78, 0.84, 0.86), range: 7 });     // a fluorescent tube, over and in front
r.point(1, { pos: [-1.8, 1.6, -1.4], color: new T.Color(0.32, 0.26, 0.18), range: 5 });    // a warm fill from behind
r.scene.add(new T.Mesh(new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), r.mat(0xffffff, { map: 'floor', repeat: 7 })));
const wall = new T.Mesh(new T.PlaneGeometry(16, 5), r.mat('#4a4e58', { map: 'wall', repeat: 4 }));
wall.position.set(0, 2.5, -3); r.scene.add(wall);

const ents = [1, 2, 3, 4].map((s) => buildEntity(r, { seed: 1998, stage: s }));
// a moment of each pose that shows it: mid-stride for the walk and the run, the head all the way round, the tilt done, a frame of
// the flicker in which it is still there
const POSE_T = { costas: 1.3, olhando: 1.3, observar: 4, andar: 0.1, correr: 0.05, inclinar: 10, sumir: 0.62 };
let cur = null;
const g = sheet.getContext('2d');
function put(ent, pose, t, opts = {}) {
  if (cur && cur !== ent) r.scene.remove(cur.root);
  ent.root.position.set(0, 0, 0); ent.root.rotation.y = opts.view === 'costas' ? Math.PI : opts.view === 'tres' ? Math.PI / 4 : opts.view === 'lado' ? Math.PI / 2 : 0;
  ent.setPose(pose, t, pose === 'observar' ? { base: opts.base ?? 'costas' } : {});
  if (cur !== ent) r.scene.add(ent.root);
  cur = ent;
}
function frame(ent, { close = false, mask = false, w, h, lift = 0, span: maskSpan = 0.52, turn = 0 }) {
  r.resize(w, h);
  const hh = ent.height;
  if (mask) {
    // the face: the mask and the cap filling the cell, looked at straight from where the figure faces
    const span = maskSpan, d = span / 2 / Math.tan((r.camera.fov * Math.PI) / 360);
    const y = ent.eyeHeight - 0.03 + lift, a = ent.root.rotation.y + turn;
    r.camera.position.set(Math.sin(a) * d, y, Math.cos(a) * d); r.camera.rotation.set(0, a, 0);
  } else {
    const span = close ? 0.62 : hh + 0.24, d = span / 2 / Math.tan((r.camera.fov * Math.PI) / 360) + (close ? 0.1 : 0.3);
    const y = close ? hh * 0.86 : hh * 0.5;
    r.camera.position.set(0, y + (close ? 0 : 0.03), d); r.camera.rotation.set(close ? -0.02 : -0.03, 0, 0);
  }
  r.time(1.3); r.draw();
}
function label(o, x, y, text) { o.font = '11px monospace'; o.fillStyle = '#000'; o.fillText(text, x + 5, y + 14); o.fillStyle = '#cfe'; o.fillText(text, x + 4, y + 13); }

window.__ent = {
  POSES: ENTITY_POSES, POSE_T, ents, errors, mode, r,
  info() { const e = ents[0]; e.root.updateMatrixWorld(true); return { mode: r.mode, tier: r.tier, modelo: Boolean(e.modelo), on: Boolean(e.modelo?.on), mem: { ...r.renderer.info.memory } }; },
  sheet(pose, t = 1.3, opts = {}) {
    sheet.width = 384 * 4; sheet.height = 216 * 2; sheet.style.width = sheet.width * 2 + 'px'; sheet.style.height = sheet.height * 2 + 'px';
    g.imageSmoothingEnabled = false; g.fillStyle = '#101014'; g.fillRect(0, 0, sheet.width, sheet.height);
    ['far', 'near'].forEach((m, k) => ents.forEach((e, s) => {
      put(e, pose, t, opts); frame(e, { close: m === 'near', w: 384, h: 216 });
      const x = s * 384, y = k * 216;
      g.drawImage(canvas, x, y); label(g, x, y, `estagio ${s + 1} - ${pose} - ${m === 'far' ? 'longe' : 'perto'}`);
    }));
  },
  /** Every pose x every week, from the front and the back; the last row, a close of the mask each week (front and three quarters). */
  folha({ w = 170, h = 230, title = '' } = {}) {
    const views = ['frente', 'costas'], cols = 4 * views.length, top = title ? 22 : 0;
    const out = document.createElement('canvas'); out.width = w * cols; out.height = top + h * (ENTITY_POSES.length + 1);
    const o = out.getContext('2d'); o.fillStyle = '#101014'; o.fillRect(0, 0, out.width, out.height);
    if (title) { o.font = '13px monospace'; o.fillStyle = '#fff'; o.fillText(title, 6, 16); }
    ENTITY_POSES.forEach((pose, row) => ents.forEach((e, s) => views.forEach((v, k) => {
      put(e, pose, POSE_T[pose], { view: v }); frame(e, { w, h });
      const x = (s * views.length + k) * w, y = top + row * h;
      o.drawImage(canvas, x, y, w, h); label(o, x, y, `${pose} s${s + 1} ${v}`);
    })));
    ents.forEach((e, s) => ['frente', 'tres'].forEach((v, k) => {
      put(e, 'olhando', 1.3, {}); frame(e, { mask: true, w, h, lift: 0.03, span: 0.6, turn: v === 'tres' ? Math.PI / 4 : 0 });
      const x = (s * 2 + k) * w, y = top + ENTITY_POSES.length * h;
      o.drawImage(canvas, x, y, w, h); label(o, x, y, `cabeca s${s + 1} ${v === 'tres' ? '3/4' : 'frente'}`);
    }));
    return out.toDataURL('image/png');
  },
  /** One picture per case, as PNG data URLs. */
  frames({ poses = ENTITY_POSES, stages = [1, 2, 3, 4], views = ['frente', 'costas'], w = 192, h = 256, mask = false } = {}) {
    const list = [];
    for (const pose of poses) for (const s of stages) for (const v of views) {
      const e = ents[s - 1]; put(e, pose, POSE_T[pose] ?? 1.3, { view: v }); frame(e, { w, h, mask });
      list.push({ pose, stage: s, view: v, png: canvas.toDataURL('image/png') });
    }
    return list;
  },
  /** The whole figure (or the chest and head, close) of a week, big: view frente | costas | tres. */
  body(stage, { w = 480, h = 640, view = 'frente', close = false, pose = 'olhando' } = {}) {
    const e = ents[stage - 1]; put(e, pose, POSE_T[pose] ?? 1.3, { view }); frame(e, { w, h, close });
    return canvas.toDataURL('image/png');
  },
  /** A close look at the mask of a week, big (for the crops). */
  mask(stage, { w = 512, h = 512, view = 'frente', span = 0.6, lift = 0.03 } = {}) {
    const e = ents[stage - 1]; put(e, 'olhando', 1.3, {}); frame(e, { mask: true, w, h, lift, span, turn: { frente: 0, tres: Math.PI / 4, lado: Math.PI / 2 }[view] ?? 0 });
    return canvas.toDataURL('image/png');
  },
};
window.__ent.ready = true;
if (q.get('pose')) window.__ent.sheet(q.get('pose'), Number(q.get('t') ?? 1.3));
