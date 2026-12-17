// Contact sheets of the customers (stage 4, part 4): every type and recurring customer of data/cast.json (plus a few random ones),
// from the front, the side and three quarters, in a pose, under a night light like the store's (a fluorescent overhead, a weak warm
// fill, dark around). The page is the game's own render: ?look=1998 for the old picture, ?tier=alto|medio|leve for the new one.
//   window.__folha = { ready, errors, entries, info(), sheet({ ids, views, pose, t, cols, w, h, close }) -> dataURL }   (pose 'andando': mid-step)
import { createRender } from '../../src/render.js';
import { buildCustomer } from '../../src/models/customer.js';
import { loadClientes } from '../../src/models/clientes/index.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const mode = q.get('look') === '1998' ? '1998' : 'novo';
const r = createRender(canvas, { mode, tier: q.get('tier') || 'alto' });
const T = r.THREE;
const errors = [];
addEventListener('error', (e) => errors.push(String(e.message)));
if (mode === 'novo' && !q.has('procedural')) await loadClientes();

r.light({ ambient: '#5a5c6a', key: '#6a6a74', keyDir: [-0.3, -1, -0.5], fog: '#07080d', fogNear: 12, fogFar: 40 });
r.camera.rotation.order = 'YXZ';
for (let i = 0; i < r.POINT_LIGHTS; i++) r.point(i, { pos: [0, -50, 0], color: new T.Color(0, 0, 0), range: 1 });
r.point(0, { pos: [0.5, 2.7, 1.6], color: new T.Color(0.78, 0.84, 0.86), range: 7 });     // the fluorescent tube, over and in front
r.point(1, { pos: [-1.8, 1.5, -1.2], color: new T.Color(0.32, 0.26, 0.18), range: 5 });    // a warm fill from behind, the fridge's side
const floor = new T.Mesh(new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), r.mat(0xffffff, { map: 'floor', repeat: 7 }));
r.scene.add(floor);
const wall = new T.Mesh(new T.PlaneGeometry(16, 5), r.mat('#4a4e58', { map: 'wall', repeat: 4 }));
wall.position.set(0, 2.5, -3); r.scene.add(wall);

const cast = await (await fetch('../../data/cast.json')).json();
const entries = [];
for (const t of cast.tipos) {
  const a = t.aparencia.pessoas ? t.aparencia.pessoas[0] : t.aparencia;
  entries.push({ id: t.id, nome: t.nome, spec: { categoria: t.categoria, ...a }, seed: 100 + entries.length * 7 });
  if (t.aparencia.pessoas) t.aparencia.pessoas.slice(1).forEach((p, i) => entries.push({ id: `${t.id}-${i + 2}`, nome: `${t.nome} (${i + 2})`, spec: { categoria: t.categoria, ...p }, seed: 5 + i }));
}
for (const rec of cast.recorrentes) if (rec.aparencia?.roupa || rec.aparencia?.look) entries.push({ id: 'rec-' + rec.id, nome: rec.nome, spec: { categoria: 'recorrente', ...rec.aparencia }, seed: rec.aparencia.seed ?? 3 });
for (const s of [7, 21, 33, 48]) entries.push({ id: 'civil-' + s, nome: `cliente comum (semente ${s})`, spec: { categoria: 'comum', roupa: 'civil' }, seed: s });

const VIEWS = { frente: 0, lado: Math.PI / 2, tres: Math.PI / 4, costas: Math.PI };
let current = null;
function shot(e, { pose = 'parado', t = 1.3, view = 'frente', close = false, w, h }) {
  if (current) { r.scene.remove(current.root); current.dispose?.(); }
  const c = buildCustomer(r, { ...e.spec, id: e.id }, { seed: e.seed });
  c.root.rotation.y = VIEWS[view] ?? 0;
  r.scene.add(c.root);
  if (pose === 'andando') {
    // mid-step: the walk played from standing (the root moving as the game moves it), then the root brought back to the mark
    let tt = t; c.update(tt, { pose: 'parado' });
    for (let i = 0; i < 70; i++) { tt += 1 / 60; c.root.position.z += 1.3 / 60; c.update(tt, { andando: 1 }); }
    c.root.position.set(0, 0, 0);
  } else { c.setPose(pose, t); c.update(t, { pose }); }
  current = c;
  const hh = c.height;
  r.resize(w, h);
  // the distance that fits the figure (or the head and chest) in the cell's height, whatever the field of view
  const span = close ? 0.62 : hh + 0.22, d = span / 2 / Math.tan((r.camera.fov * Math.PI) / 360) + (close ? 0.1 : 0.3);
  const y = close ? hh * 0.86 : hh * 0.5;
  r.camera.position.set(0, y + (close ? 0 : 0.03), d);
  r.camera.rotation.set(close ? -0.02 : -0.03, 0, 0);
  r.time(t); r.draw();
  return c;
}
function label(g, x, y, text) { g.font = '11px monospace'; g.fillStyle = '#000'; g.fillText(text, x + 5, y + 14); g.fillStyle = '#cfe'; g.fillText(text, x + 4, y + 13); }

window.__folha = {
  ready: true, errors, entries, mode,
  info() { return { mode: r.mode, tier: r.tier, look: r.look, dressed: current?.modelo ? current.modelo.base : null, tris: r.renderer.info.render.triangles, mem: { ...r.renderer.info.memory } }; },
  /** One sheet: a row per customer, a column per view. */
  sheet({ ids, views = ['frente', 'lado', 'tres'], pose = 'parado', t = 1.3, w = 240, h = 300, close = false, title = '', perRow = 1 } = {}) {
    const list = (ids ?? entries.map((e) => e.id)).map((id) => entries.find((e) => e.id === id)).filter(Boolean);
    const out = document.createElement('canvas'); const top = title ? 22 : 0, rows = Math.ceil(list.length / perRow);
    out.width = w * views.length * perRow; out.height = h * rows + top;
    const g = out.getContext('2d'); g.fillStyle = '#101014'; g.fillRect(0, 0, out.width, out.height);
    if (title) { g.font = '13px monospace'; g.fillStyle = '#fff'; g.fillText(title, 6, 16); }
    list.forEach((e, i) => views.forEach((v, k) => {
      const c = shot(e, { pose, t, view: v, close, w, h });
      const x = ((i % perRow) * views.length + k) * w, y = top + Math.floor(i / perRow) * h;
      g.drawImage(canvas, x, y, w, h);
      label(g, x, y, k === 0 ? `${e.nome}${c.modelo ? '' : (mode === 'novo' ? ' (procedural)' : '')}` : v);
    }));
    return out.toDataURL('image/png');
  },
};
