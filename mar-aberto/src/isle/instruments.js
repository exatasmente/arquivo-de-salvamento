// The things one reads and works aboard and on the first page, in the world's look: the sea chart (the islands one
// has found, the ports and their routes, where the freight goes, the ship and the two as marks that move), the
// binnacle's dials (compass, wind with the arc one cannot sail into, speed, depth, coal), the engine's telegraph, the
// handles one hauls or turns, and a small standing figure of each of the two.
//
// Every maker returns { object, … }: a group at the origin. A face (the chart's sheet, a dial's card, the telegraph's
// face) looks along +z, like writing.js's plates; a standing thing (the telegraph, a handle, the figure) has its foot
// at the origin and its front to +z.
import { parts } from './places.js';
import { shoreOf, weatherAt, windAt, wrapX, wrapDx, areas as areasOf, continents as continentsOf, WORLD, ICE } from '../world/island.js';
import { createAvatar } from './avatar.js';
import { FUEL_LASTS } from '../world/ship.js';

const P = {
  wood: ['#a8765a', '#c89a72'], woodD: ['#6e4a3a', '#8a6252'], woodL: ['#d8b48a', '#e8c49a'], iron: ['#3a3846', '#4a4c66'],
  brass: ['#c8a040', '#e0b850'], brassD: ['#8a6a28', '#a8823a'], rope: ['#d8c8a0', '#efe6d0'], red: ['#a83a2c', '#c04838'],
  paper: ['#efe4c8', '#f8eedc'], dark: ['#23263a', '#2c3048'],
};
const INK = '#25294a', RED = '#b23a2c', PAPER = '#efe2c0';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Where (x, z) of the sea falls on a chart of `bounds` ({ x0, z0, x1, z1 }): [u, v], 0..1 from the top left; north is up (-z). */
export function chartUV(bounds, x, z) {
  return [(x - bounds.x0) / (bounds.x1 - bounds.x0), (z - bounds.z0) / (bounds.z1 - bounds.z0)];
}
/** The part of the sea a chart of aspect w/h shows: every island with a margin, widened to the sheet's shape. */
export function chartBounds(list, aspect, margin = 140) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const i of list) { const r = i.reach ?? i.r ?? 50; x0 = Math.min(x0, i.x - r); x1 = Math.max(x1, i.x + r); z0 = Math.min(z0, i.z - r); z1 = Math.max(z1, i.z + r); }
  if (!Number.isFinite(x0)) { x0 = -500; x1 = 500; z0 = -400; z1 = 400; }
  x0 -= margin; x1 += margin; z0 -= margin; z1 += margin;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let w = x1 - x0, h = z1 - z0;
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  return { x0: cx - w / 2, x1: cx + w / 2, z0: cz - h / 2, z1: cz + h / 2 };
}

export function createInstruments(kit, { islands = () => [], phone = false, anisotropy = 4, weather = () => null, clock = () => null } = {}) {
  const T = kit.T;
  const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const texOf = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = anisotropy; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; return t; };
  const faceMat = (tex, opts = {}) => { const m = kit.make({ color: '#ffffff', flat: true, ...opts }); m.map = tex; return m; };
  const piece = (B, name, ink = true) => B.mesh(name, { flat: true, ink });
  const pivot = (name, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.name = name; g.position.set(x, y, z); return g; };
  const serif = (px, bold = false) => `${bold ? 'bold ' : ''}${px}px Georgia, 'DejaVu Serif', serif`;
  const sans = (px, bold = false) => `${bold ? 'bold ' : ''}${px}px 'DejaVu Sans', 'Noto Sans', sans-serif`;
  /** A small plate whose number is written again when it changes: { mesh, write(text) }. */
  function numberPlate(w, h, { ground = '#1c2030', ink = '#ffe9b0' } = {}) {
    const c = canvasOf(phone ? 128 : 192, Math.round((phone ? 128 : 192) * h / w)), g = c.getContext('2d'), tex = texOf(c);
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), faceMat(tex));
    let last = null;
    return {
      mesh,
      write(text) {
        if (text === last) return; last = text;
        g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
        let px = Math.round(c.height * 0.62); g.font = sans(px, true);
        while (g.measureText(text).width > c.width * 0.92 && px > 8) { px--; g.font = sans(px, true); }
        g.fillText(text, c.width / 2, c.height / 2 + 1);
        tex.needsUpdate = true;
      },
      dispose() { tex.dispose(); mesh.material.dispose(); mesh.geometry.dispose(); },
    };
  }

  // ---- the sea chart -------------------------------------------------------------------------------------------
  /**
   * The sea chart: { object, size: { w, h }, update(spec), at(x, z) → [u, v], bounds }. spec: { islands: [{ id, found }],
   * ports: [{ id, name, level }], routes: [[a, b]], cargo: [{ to }], ship: { x, z, h }, me: { x, z }, peer?: { x, z },
   * weather?: true | { t } | null }. Only found islands are drawn; the ship, the two and the freight's flags are marks
   * over the sheet. `weather` (true: the sea's clock now; { t }: at that clock; null: none) lays the weather over the
   * sheet as the chart's own marks: rain as slanting strokes, hard wind as arrows with barbs the way it blows, fog as
   * a stippled grey, and a small key in the corner. It is drawn again when the clock has moved 15 s.
   */
  function chart(spec = {}, { w = 0.62, h = 0.44 } = {}) {
    const object = new T.Group(); object.name = 'chart';
    const W = phone ? 768 : 1280, H = Math.round(W * h / w);
    const c = canvasOf(W, H), g = c.getContext('2d'), tex = texOf(c);
    const sheet = new T.Mesh(new T.PlaneGeometry(w, h), faceMat(tex)); sheet.name = 'chart-sheet';
    const back = new T.Mesh(new T.PlaneGeometry(w, h), kit.make({ color: '#d9c9a0', flat: true })); back.rotation.y = Math.PI;
    object.add(sheet, back);
    const all = islands(), home = chartBounds(all.filter((i) => i.id < 26), w / h);
    // the stretch shown: the home waters, or `span` metres across round `center` (the seam crossed the shorter way)
    const bounds = { ...home };
    let shown = null;
    const mid = () => (bounds.x0 + bounds.x1) / 2;
    const near = (x) => mid() + wrapDx(x - mid());
    const at = (x, z) => chartUV(bounds, near(x), z);
    const toLocal = (x, z, lift = 0.002) => { const [u, v] = at(x, z); return [(u - 0.5) * w, (0.5 - v) * h, lift]; };
    const islById = new Map(all.map((i) => [i.id, i]));
    const portXZ = (id) => { const i = islById.get(id); if (!i) return null; return i.dock ? [i.dock.x, i.dock.z] : [i.x, i.z]; };
    const px = (x, z) => { const [u, v] = at(x, z); return [u * W, v * H]; };
    let sx = W / (bounds.x1 - bounds.x0);   // canvas pixels per metre (set again at each paint)

    let drawnKey = '';
    function paint(s) {
      const found = new Set([...(s.islands ?? []).filter((i) => i.found).map((i) => i.id), ...(s.found ?? [])]);
      // the parchment: a warm ground, a grain, a darker edge
      g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < (phone ? 900 : 2200); k++) { g.fillStyle = `rgba(120, 90, 40, ${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1); }
      const grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(110, 70, 20, 0.28)');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      // the grid of the sea, faint
      g.strokeStyle = 'rgba(60, 70, 110, 0.14)'; g.lineWidth = 1;
      for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo((k / 8) * W, 0); g.lineTo((k / 8) * W, H); g.stroke(); }
      for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(0, (k / 6) * H); g.lineTo(W, (k / 6) * H); g.stroke(); }
      // the islands found: the shore, rings of shallow water round it, the land tinted by its kind
      const LAND = { prado: '#cfd8a0', mata: '#b8cf98', rocha: '#d6cbb2', areia: '#eedcaa', serra: '#cdbfa4' };
      const spanX = bounds.x1 - bounds.x0;
      sx = W / spanX;
      const inView = (isl) => Math.abs(near(isl.x) - mid()) < spanX / 2 + isl.reach && isl.z > bounds.z0 - isl.reach && isl.z < bounds.z1 + isl.reach;
      const drawn = all.filter((isl) => found.has(isl.id) && inView(isl));
      // a great land's shore is long: more points round it
      for (const pass of [0, 1]) for (const isl of drawn) {
        const N = isl.r > 300 ? 160 : 64;
        const ring = (grow) => { g.beginPath(); for (let k = 0; k <= N; k++) { const a = (k / N) * TAU, r = shoreOf(isl, a) + grow, [X, Y] = px(isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r); if (k) g.lineTo(X, Y); else g.moveTo(X, Y); } g.closePath(); };
        // the lands of a continent overlap: their shallows and ink first (pass 0), then every land filled over them
        // (pass 1), so where two meet there is one land and no shore inside it
        if (pass === 0) { for (const [grow, a] of [[36, 0.1], [20, 0.16]]) { ring(grow); g.strokeStyle = `rgba(50, 70, 120, ${a + 0.1})`; g.lineWidth = 1.2; g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]); } ring(0); g.strokeStyle = INK; g.lineWidth = phone ? 4 : 5.2; g.stroke(); continue; }
        ring(0); g.fillStyle = LAND[isl.kind] ?? '#d4d0a0'; g.fill();
        // a hint of hills: little hatched marks
        g.strokeStyle = 'rgba(60, 50, 40, 0.4)'; g.lineWidth = 1;
        for (const hl of isl.hills ?? []) { const [X, Y] = px(isl.x + hl.x, isl.z + hl.z), r = hl.r * sx * 0.5; g.beginPath(); g.arc(X, Y, r, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      }
      // the names: the areas entered on the water, the continents and great islands found on their land
      const inBox = (x, z) => { const X = near(x); return X > bounds.x0 && X < bounds.x1 && z > bounds.z0 && z < bounds.z1; };
      const label = (text, x, z, { size, italic = false, colour = INK, spaced = false }) => {
        if (!text || !inBox(x, z)) return;
        const [X, Y] = px(x, z), t = spaced ? text.toUpperCase().split('').join(' ') : text;
        g.font = `${italic ? 'italic ' : ''}${size}px Georgia, 'DejaVu Serif', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = Math.max(3, size * 0.18); g.strokeStyle = 'rgba(239, 226, 192, 0.85)'; g.strokeText(t, X, Y); g.fillStyle = colour; g.fillText(t, X, Y);
      };
      const big = Math.round(H * 0.042), mid_ = Math.round(H * 0.034);
      for (const id of s.areas ?? []) { const ar = areasOf()[id]; if (ar && id !== 0) label(ar.name, ar.x, ar.z, { size: mid_, italic: true, colour: '#2f4a8a' }); }
      for (const c of continentsOf()) if (c.islands.some((i) => found.has(i))) label(c.name, c.x, c.z, { size: big, spaced: true });
      for (const isl of drawn) if (isl.continent == null && isl.r > 330 && isl.name) label(isl.name, isl.x, isl.z, { size: mid_ });
      // the routes: dashed lines between ports
      g.strokeStyle = 'rgba(40, 50, 100, 0.7)'; g.lineWidth = phone ? 2 : 3; g.setLineDash([10, 8]);
      for (const [a, b] of s.routes ?? []) { const A = portXZ(a), B = portXZ(b); if (!A || !B) continue; const [ax, ay] = px(...A), [bx, by] = px(...B); g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2 + (by - ay) * 0.12, (ay + by) / 2 - (bx - ax) * 0.12, bx, by); g.stroke(); }
      g.setLineDash([]);
      // the ports: a dot, a little stack of houses by its level, its name
      const fs = Math.round(H * 0.034);
      for (const p of s.ports ?? []) {
        const at_ = portXZ(p.id); if (!at_) continue;
        const [X, Y] = px(...at_);
        g.fillStyle = INK; g.beginPath(); g.arc(X, Y, fs * 0.28, 0, TAU); g.fill();
        for (let k = 0; k < clamp(p.level ?? 1, 0, 5); k++) { g.fillStyle = '#7a4a34'; g.fillRect(X + fs * 0.45 + k * fs * 0.34, Y - fs * 0.5, fs * 0.26, fs * 0.3); }
        if (p.name) { g.font = serif(fs, true); g.textAlign = 'left'; g.textBaseline = 'top'; g.lineWidth = 4; g.strokeStyle = 'rgba(239, 226, 192, 0.85)'; g.strokeText(p.name, X + fs * 0.4, Y - fs * 0.1); g.fillStyle = INK; g.fillText(p.name, X + fs * 0.4, Y - fs * 0.1); }
      }
      // the compass rose, a corner's frame
      const rx = W * 0.09, ry = H * 0.14, rr = H * 0.08;
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 1.5;
      g.beginPath(); g.arc(rx, ry, rr, 0, TAU); g.stroke();
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU - Math.PI / 2; g.beginPath(); g.moveTo(rx + Math.cos(a) * rr * 1.05, ry + Math.sin(a) * rr * 1.05); g.lineTo(rx + Math.cos(a + 0.5) * rr * 0.2, ry + Math.sin(a + 0.5) * rr * 0.2); g.lineTo(rx + Math.cos(a - 0.5) * rr * 0.2, ry + Math.sin(a - 0.5) * rr * 0.2); g.closePath(); if (k === 0) g.fill(); else g.stroke(); }
      g.font = serif(Math.round(rr * 0.5), true); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('N', rx, ry - rr * 1.08);
      g.strokeStyle = 'rgba(37, 41, 74, 0.8)'; g.lineWidth = 3; g.strokeRect(10, 10, W - 20, H - 20); g.lineWidth = 1; g.strokeRect(18, 18, W - 36, H - 36);
      tex.needsUpdate = true;
    }

    // the marks that move: the ship (a hull pointing its way), the two (a disc each), the freight's flags
    const shipMark = new T.Mesh(new T.ShapeGeometry(new T.Shape([new T.Vector2(0, 0.016), new T.Vector2(0.006, 0.002), new T.Vector2(0.005, -0.012), new T.Vector2(-0.005, -0.012), new T.Vector2(-0.006, 0.002)])), kit.make({ color: '#7a2a20', flat: true }));
    shipMark.name = 'chart-ship';
    const disc = (col) => { const m = new T.Mesh(new T.CircleGeometry(0.006, 12), kit.make({ color: col, flat: true })); return m; };
    const meMark = disc('#2a5ab0'), peerMark = disc('#d07a20');
    const flags = new T.Group(); flags.name = 'chart-flags';
    object.add(shipMark, meMark, peerMark, flags);
    // the weather: a layer of its own over the sheet, painted from the sea's weather on a coarse grid
    const WW = Math.round(W / 2), WH = Math.round(H / 2), wc = canvasOf(WW, WH), wg = wc.getContext('2d'), wtex = texOf(wc);
    const wxLayer = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: wtex, transparent: true, depthWrite: false, toneMapped: false }));
    wxLayer.position.z = 0.001; wxLayer.name = 'chart-weather'; wxLayer.visible = false; object.add(wxLayer);
    let wxT = null;
    function paintWeather(t) {
      wg.clearRect(0, 0, WW, WH);
      const NX = phone ? 22 : 30, NZ = Math.max(8, Math.round(NX * WH / WW)), cw = WW / NX, ch = WH / NZ;
      let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const has = { rain: false, wind: false, fog: false };
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const u = (i + 0.5) / NX, v = (j + 0.5) / NZ, x = bounds.x0 + u * (bounds.x1 - bounds.x0), z = bounds.z0 + v * (bounds.z1 - bounds.z0);
        const W_ = weatherAt(wrapX(x), z, t), X = u * WW, Y = v * WH;
        if (W_.fog > 0.2) {
          has.fog = true;
          const grd = wg.createRadialGradient(X, Y, 0, X, Y, cw * 0.95);
          grd.addColorStop(0, `rgba(150, 156, 170, ${0.5 * W_.fog})`); grd.addColorStop(1, 'rgba(150, 156, 170, 0)');
          wg.fillStyle = grd; wg.fillRect(X - cw, Y - ch, cw * 2, ch * 2);
          wg.fillStyle = `rgba(80, 86, 104, ${0.7 * W_.fog})`;
          for (let k = 0; k < 5; k++) wg.fillRect(X + (rnd() - 0.5) * cw, Y + (rnd() - 0.5) * ch, 2, 2);
        }
        if (W_.rain > 0.2) {
          has.rain = true;
          wg.strokeStyle = `rgba(40, 70, 140, ${0.35 + 0.5 * W_.rain})`; wg.lineWidth = phone ? 1.5 : 2; wg.lineCap = 'round';
          const n = 1 + Math.round(W_.rain * 3);
          for (let k = 0; k < n; k++) { const a = X + (rnd() - 0.5) * cw * 0.9, b = Y + (rnd() - 0.5) * ch * 0.9, l = ch * 0.38; wg.beginPath(); wg.moveTo(a + l * 0.35, b - l / 2); wg.lineTo(a - l * 0.35, b + l / 2); wg.stroke(); }
        }
      }
      // hard wind, on a coarser grid so the arrows do not crowd: the way it blows, a barb for each step of strength
      const AX = Math.round(NX / 2.5), AZ = Math.max(4, Math.round(AX * WH / WW));
      for (let j = 0; j < AZ; j++) for (let i = 0; i < AX; i++) {
        const u = (i + 0.5) / AX, v = (j + 0.5) / AZ, x = bounds.x0 + u * (bounds.x1 - bounds.x0), z = bounds.z0 + v * (bounds.z1 - bounds.z0);
        const [wx, wz] = windAt(wrapX(x), z, t), sp = Math.hypot(wx, wz);
        if (sp < 10) continue;
        has.wind = true;
        const X = u * WW, Y = v * WH, dx = wx / sp, dy = wz / sp, L = Math.min(WW / AX, WH / AZ) * 0.7;
        const x0 = X - dx * L / 2, y0 = Y - dy * L / 2, x1 = X + dx * L / 2, y1 = Y + dy * L / 2;
        wg.strokeStyle = 'rgba(150, 40, 30, 0.85)'; wg.fillStyle = wg.strokeStyle; wg.lineWidth = phone ? 2 : 2.5; wg.lineCap = 'round';
        wg.beginPath(); wg.moveTo(x0, y0); wg.lineTo(x1, y1); wg.stroke();
        wg.beginPath(); wg.moveTo(x1 + dx * 4, y1 + dy * 4); wg.lineTo(x1 - dx * 7 - dy * 5, y1 - dy * 7 + dx * 5); wg.lineTo(x1 - dx * 7 + dy * 5, y1 - dy * 7 - dx * 5); wg.closePath(); wg.fill();
        const barbs = Math.min(3, Math.floor((sp - 8) / 3));
        for (let k = 0; k < barbs; k++) { const bx = x0 + dx * k * 5, by = y0 + dy * k * 5; wg.beginPath(); wg.moveTo(bx, by); wg.lineTo(bx - dy * 8 - dx * 4, by + dx * 8 - dy * 4); wg.stroke(); }
      }
      // the key, in the corner, of what is on the sheet now
      const keys = [has.rain && 'chuva', has.wind && 'vento forte', has.fog && 'névoa'].filter(Boolean);
      if (keys.length) {
        const fs = Math.max(10, Math.round(WH * 0.03));
        wg.font = sans(fs, true);
        const bw = fs * 2.3 + Math.max(...keys.map((k) => wg.measureText(k).width)), x = WW - bw - fs * 0.9, y = WH - fs * (1.6 * keys.length + 0.9);
        wg.fillStyle = 'rgba(239, 226, 192, 0.92)'; wg.fillRect(x - fs * 0.4, y - fs * 0.5, bw, fs * (1.6 * keys.length + 0.4));
        wg.strokeStyle = INK; wg.lineWidth = 1; wg.strokeRect(x - fs * 0.4, y - fs * 0.5, bw, fs * (1.6 * keys.length + 0.4));
        keys.forEach((k, i) => {
          const cy = y + fs * (0.4 + 1.6 * i);
          if (k === 'chuva') { wg.strokeStyle = 'rgba(40, 70, 140, 0.9)'; wg.lineWidth = 2; for (let q = 0; q < 3; q++) { wg.beginPath(); wg.moveTo(x + q * fs * 0.45 + fs * 0.25, cy - fs * 0.4); wg.lineTo(x + q * fs * 0.45, cy + fs * 0.4); wg.stroke(); } }
          if (k === 'vento forte') { wg.strokeStyle = 'rgba(150, 40, 30, 0.9)'; wg.lineWidth = 2.5; wg.beginPath(); wg.moveTo(x, cy); wg.lineTo(x + fs * 1.3, cy); wg.stroke(); wg.beginPath(); wg.moveTo(x, cy); wg.lineTo(x - fs * 0.2, cy - fs * 0.5); wg.stroke(); }
          if (k === 'névoa') { wg.fillStyle = 'rgba(120, 126, 140, 0.8)'; for (let q = 0; q < 8; q++) wg.fillRect(x + (q % 4) * fs * 0.35, cy - fs * 0.3 + Math.floor(q / 4) * fs * 0.45, 2, 2); }
          wg.font = sans(fs, true); wg.fillStyle = INK; wg.textAlign = 'left'; wg.textBaseline = 'middle'; wg.fillText(k, x + fs * 1.7, cy);
        });
      }
      wtex.needsUpdate = true;
    }
    const flagGeo = new T.ShapeGeometry(new T.Shape([new T.Vector2(0, 0), new T.Vector2(0, 0.022), new T.Vector2(0.014, 0.017), new T.Vector2(0, 0.012)]));
    const flagMat = kit.make({ color: RED, flat: true });
    const place = (m, p, lift) => { if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) { m.visible = false; return; } m.visible = true; m.position.set(...toLocal(p.x, p.z, lift)); };

    let cur = {};
    function update(s = {}) {
      cur = { ...cur, ...s };
      // the stretch shown: moved when the centre has gone a twentieth of the span, or the span changed
      const c = Array.isArray(cur.center) && cur.center.every(Number.isFinite) ? cur.center : null;
      if (!c) { if (shown) { shown = null; Object.assign(bounds, home); wxT = null; } }
      else {
        const span = Number.isFinite(cur.span) && cur.span > 50 ? cur.span : 3000;
        if (!shown || shown.span !== span || Math.hypot(wrapDx(c[0] - shown.x), c[1] - shown.z) > span / 20) {
          shown = { x: wrapX(c[0]), z: c[1], span };
          const hz = span * (h / w) / 2;
          Object.assign(bounds, { x0: shown.x - span / 2, x1: shown.x + span / 2, z0: shown.z - hz, z1: shown.z + hz });
          wxT = null;
        }
      }
      const key = JSON.stringify([cur.islands ?? [], cur.found ?? [], cur.areas ?? [], cur.ports ?? [], cur.routes ?? [], bounds]);
      if (key !== drawnKey) { drawnKey = key; paint(cur); }
      place(shipMark, cur.ship, 0.003); if (cur.ship) shipMark.rotation.z = -(cur.ship.h ?? 0);
      place(meMark, cur.me, 0.004); place(peerMark, cur.peer, 0.0035);
      const want = (cur.cargo ?? []).map((cg) => portXZ(cg.to)).filter(Boolean);
      while (flags.children.length > want.length) flags.remove(flags.children[flags.children.length - 1]);
      while (flags.children.length < want.length) flags.add(new T.Mesh(flagGeo, flagMat));
      want.forEach(([x, z], i) => flags.children[i].position.set(...toLocal(x, z, 0.0025)));
      const wt = cur.weather === true ? clock() : Number.isFinite(cur.weather?.t) ? cur.weather.t : null;
      wxLayer.visible = wt != null;
      if (wt != null && (wxT == null || Math.abs(wt - wxT) >= 15)) { wxT = wt; paintWeather(wt); }
      return api;
    }
    const api = {
      object, size: { w, h }, bounds, update, at,
      /** A point of the sea on the sheet, in the object's frame: [x, y, z] (z a hair over the sheet). */
      local: (x, z) => toLocal(x, z),
      dispose() { tex.dispose(); wtex.dispose(); sheet.material.dispose(); sheet.geometry.dispose(); back.geometry.dispose(); wxLayer.material.dispose(); wxLayer.geometry.dispose(); },
    };
    return update(spec);
  }

  // ---- the globe -------------------------------------------------------------------------------------------------
  /**
   * The world as a globe in the chart's paper and ink: { object, size, update(spec), turn(dLon, dLat), zoom(k),
   * face(x, z), at(x, z) → { u, v, visible }, pick(u, v) → { port } | null, dispose() }. A sphere of diameter `size`
   * with its middle at the origin, seen from +z. The world's x is the longitude (once round), z the latitude (z −10240
   * the north pole). spec: { found: [ids], areas: [ids], ship?: { x, z, h }, me?: { x, z }, peer?: { x, z } }: the lands
   * found are drawn with their shores, the ice caps always, the names of the areas entered on the water and of the
   * continents and great islands found on their land, the found ports as dots; the ship and the two as marks.
   */
  function globe(spec = {}, { size = 0.5 } = {}) {
    const object = new T.Group(); object.name = 'globe';
    const spin = new T.Group(); spin.rotation.order = 'XYZ';
    object.add(spin);
    const CW = phone ? 2048 : 4096, CH = CW / 2;
    const c = canvasOf(CW, CH), g = c.getContext('2d'), tex = texOf(c);
    const R = size / 2;
    // the latitude: the sailable sea out to ±75°, the ice beyond it to the poles (so the caps read as caps)
    const LAT_ICE = 1.31;
    const lonOf = (x) => (wrapX(x) / (WORLD.w / 2)) * Math.PI;
    const latOf = (z) => { const a = Math.abs(z), l = a <= ICE ? (a / ICE) * LAT_ICE : LAT_ICE + Math.min(1, (a - ICE) / (WORLD.h / 2 - ICE)) * (Math.PI / 2 - LAT_ICE); return z < 0 ? l : -l; };
    // the sphere, made here so its texture lies as the chart's (canvas x = the world's x, canvas y = its z)
    const geo = (() => {
      const NU = phone ? 64 : 96, NV = NU / 2, pos = [], uv = [], idx = [];
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
        const lon = (i / NU - 0.5) * TAU, lat = (0.5 - j / NV) * Math.PI;
        pos.push(Math.cos(lat) * Math.sin(lon) * R, Math.sin(lat) * R, Math.cos(lat) * Math.cos(lon) * R);
        uv.push(i / NU, 1 - j / NV);
      }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g2 = new T.BufferGeometry();
      g2.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g2.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g2.setIndex(idx);
      g2.computeVertexNormals();
      return g2;
    })();
    const ball = new T.Mesh(geo, faceMat(tex)); ball.name = 'globe-ball';
    kit.outline(ball);
    spin.add(ball);
    const onBall = (x, z, lift = 1.004) => { const lo = lonOf(x), la = latOf(z); return new T.Vector3(Math.cos(la) * Math.sin(lo) * R * lift, Math.sin(la) * R * lift, Math.cos(la) * Math.cos(lo) * R * lift); };
    const mark = (col, r) => { const m = new T.Mesh(new T.SphereGeometry(r, 10, 8), kit.make({ color: col, flat: true })); m.visible = false; spin.add(m); return m; };
    const shipMark = mark('#7a2a20', size * 0.014), meMark = mark('#2a5ab0', size * 0.009), peerMark = mark('#d07a20', size * 0.009);
    let lon0 = 0, lat0 = 0, scale = 1;
    const pose = () => { spin.rotation.set(lat0, -lon0, 0); spin.scale.setScalar(scale); spin.updateMatrix(); spin.updateMatrixWorld(true); };

    const X = (x) => ((wrapX(x) + WORLD.w / 2) / WORLD.w) * CW, Y = (z) => (0.5 - latOf(z) / Math.PI) * CH;
    let drawnKey = '', ports = [];
    function paint(s) {
      const found = new Set(s.found ?? []), all = islands();
      g.fillStyle = '#e6dcc0'; g.fillRect(0, 0, CW, CH);
      let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < (phone ? 2500 : 6000); k++) { g.fillStyle = `rgba(120, 90, 40, ${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * CW, rnd() * CH, 1 + rnd() * 3, 1); }
      // the graticule
      g.strokeStyle = 'rgba(60, 70, 110, 0.18)'; g.lineWidth = 1.5;
      for (let k = 1; k < 16; k++) { g.beginPath(); g.moveTo((k / 16) * CW, 0); g.lineTo((k / 16) * CW, CH); g.stroke(); }
      for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(0, (k / 8) * CH); g.lineTo(CW, (k / 8) * CH); g.stroke(); }
      // the ice caps
      for (const [y0, y1] of [[0, Y(-ICE)], [Y(ICE), CH]]) {
        g.fillStyle = '#f4f8fb'; g.fillRect(0, y0, CW, y1 - y0);
        g.strokeStyle = 'rgba(90, 130, 170, 0.5)'; g.lineWidth = 1.5;
        for (let x = 0; x < CW; x += 14) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x + 10, y1); g.stroke(); }
        const edge = y0 === 0 ? y1 : y0;
        g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, edge); for (let x = 0; x <= CW; x += 12) g.lineTo(x, edge + Math.sin(x * 0.21) * 2 + Math.sin(x * 0.047) * 2.5); g.stroke();
      }
      // the lands found: ink and shallows under every land, then the lands over them (one land where two overlap)
      const LAND = { prado: '#cfd8a0', mata: '#b8cf98', rocha: '#d6cbb2', areia: '#eedcaa', serra: '#cdbfa4' };
      const lands = all.filter((i) => found.has(i.id));
      const ring = (isl, grow, dx) => { const N = isl.r > 300 ? 96 : 32; g.beginPath(); for (let k = 0; k <= N; k++) { const a = (k / N) * TAU, r = shoreOf(isl, a) + grow, px_ = (isl.x + Math.cos(a) * r + WORLD.w / 2) / WORLD.w * CW + dx, py = Y(isl.z + Math.sin(a) * r); if (k) g.lineTo(px_, py); else g.moveTo(px_, py); } g.closePath(); };
      const copies = (isl) => { const x = (isl.x + WORLD.w / 2) / WORLD.w * CW, r = isl.reach / WORLD.w * CW; return [0, x - r < 0 ? CW : null, x + r > CW ? -CW : null].filter((v) => v !== null); };
      for (const isl of lands) for (const dx of copies(isl)) { ring(isl, 60, dx); g.strokeStyle = 'rgba(50, 70, 120, 0.25)'; g.lineWidth = 2; g.setLineDash([5, 5]); g.stroke(); g.setLineDash([]); ring(isl, 0, dx); g.strokeStyle = INK; g.lineWidth = 4; g.stroke(); }
      for (const isl of lands) for (const dx of copies(isl)) { ring(isl, 0, dx); g.fillStyle = LAND[isl.kind] ?? '#d4d0a0'; g.fill(); }
      // the names
      const label = (text, x, z, size, { italic = false, colour = INK, spaced = false } = {}) => {
        if (!text) return;
        const t = spaced ? text.toUpperCase().split('').join(' ') : text;
        g.font = `${italic ? 'italic ' : ''}${size}px Georgia, 'DejaVu Serif', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = Math.max(3, size * 0.2); g.strokeStyle = 'rgba(239, 226, 192, 0.9)'; g.strokeText(t, X(x), Y(z)); g.fillStyle = colour; g.fillText(t, X(x), Y(z));
      };
      const fs = Math.round(CH * 0.026);
      for (const id of s.areas ?? []) { const ar = areasOf()[id]; if (ar) label(ar.name, ar.x, ar.z, Math.round(fs * 0.75), { italic: true, colour: '#2f4a8a' }); }
      for (const cn of continentsOf()) if (cn.islands.some((i) => found.has(i))) label(cn.name, cn.x, cn.z, Math.round(fs * 1.3), { spaced: true });
      for (const isl of lands) if (isl.continent == null && isl.r > 330 && isl.name) label(isl.name, isl.x, isl.z, Math.round(fs * 0.85));
      // the ports found
      ports = lands.filter((i) => i.port).map((i) => ({ id: i.id, x: i.dock ? i.dock.x : i.x, z: i.dock ? i.dock.z : i.z }));
      for (const p of ports) { g.fillStyle = INK; g.beginPath(); g.arc(X(p.x), Y(p.z), fs * 0.22, 0, TAU); g.fill(); g.strokeStyle = PAPER; g.lineWidth = 2; g.stroke(); }
      tex.needsUpdate = true;
    }

    const v3 = new T.Vector3();
    /** Where the world's (x, z) is seen: u, v 0..1 over the square of side `size` round the middle, looking along −z. */
    function at(x, z) {
      v3.copy(onBall(x, z, 1)).applyMatrix4(spin.matrix);
      return { u: 0.5 + v3.x / size, v: 0.5 - v3.y / size, visible: v3.z > 0 };
    }
    let cur = {};
    const api = {
      object, size, at,
      update(s2 = {}) {
        cur = { ...cur, ...s2 };
        const key = JSON.stringify([cur.found ?? [], cur.areas ?? []]);
        if (key !== drawnKey) { drawnKey = key; paint(cur); }
        for (const [m, p] of [[shipMark, cur.ship], [meMark, cur.me], [peerMark, cur.peer]]) {
          m.visible = !!p && Number.isFinite(p?.x) && Number.isFinite(p?.z);
          if (m.visible) m.position.copy(onBall(p.x, p.z, 1.012));
        }
        return api;
      },
      /** Turns the globe: the middle of the view moves by those radians (latitude held within ±1.2). */
      turn(dLon, dLat) { lon0 = ((lon0 + dLon + Math.PI) % TAU + TAU) % TAU - Math.PI; lat0 = clamp(lat0 + dLat, -1.2, 1.2); pose(); return api; },
      /** Multiplies the scale, held to 1 … 8. */
      zoom(k) { if (Number.isFinite(k) && k > 0) scale = clamp(scale * k, 1, 8); pose(); return api; },
      /** Turns so the world's (x, z) is in the middle of the view. */
      face(x, z) { lon0 = lonOf(x); lat0 = clamp(latOf(z), -1.2, 1.2); pose(); return api; },
      /** The found port whose dot is nearest (u, v) of the view, within 0.04: { port: id }, or null. */
      pick(u, v) {
        let best = null, bd = 0.04;
        for (const p of ports) { const a = at(p.x, p.z); if (!a.visible) continue; const d = Math.hypot(a.u - u, a.v - v); if (d < bd) { bd = d; best = p.id; } }
        return best === null ? null : { port: best };
      },
      get view() { return { lon: lon0, lat: lat0, zoom: scale }; },
      dispose() { tex.dispose(); geo.dispose(); ball.material.dispose(); for (const m of [shipMark, meMark, peerMark]) { m.geometry.dispose(); m.material.dispose(); } },
    };
    pose();
    return api.update(spec);
  }

  // ---- the binnacle's dials ------------------------------------------------------------------------------------
  const DIAL = {
    compass: { label: '' },
    wind: { label: 'vento' },
    speed: { label: 'nós', max: 12, ticks: 12 },
    depth: { label: 'metros', max: 30, ticks: 6 },
  };
  /** The panel's other faces, each drawn by `panelDial`: the rudder, the fuel, the sails, the anchor's lamp, the glass. */
  const PANEL_KINDS = new Set(['rudder', 'fuel', 'coal', 'sails', 'anchor', 'glass']);
  /**
   * A dial of the panel: kind 'compass' | 'wind' | 'speed' | 'depth' | 'rudder' | 'fuel' (alias 'coal') | 'sails' |
   * 'anchor' | 'glass' → { object, kind, radius, set(value) }.
   * compass: the heading (radians, 0 north, growing clockwise as seen from above): the card turns under a fixed line.
   * wind: { from, noGo } (radians from the bow, + to starboard): the arrow points where the wind comes from, the arc
   * shades where one cannot sail. speed: knots. depth: metres under the keel, or { under, draft } (a red mark at the
   * draft). The others: see `panelDial`. The number is written under the needle. `opts`: { radius = 0.07, max }.
   */
  function dial(kind, opts = {}) {
    if (PANEL_KINDS.has(kind)) return panelDial(kind, opts);
    const { radius = 0.07, max } = opts;
    const D = DIAL[kind] ?? DIAL.speed, R = radius, M = max ?? D.max ?? 1;
    const object = new T.Group(); object.name = `dial-${kind}`;
    // the bezel: a brass ring and a dark bowl behind
    const B = parts(kit);
    B.add(new T.TorusGeometry(R * 1.04, R * 0.08, 6, 28), B.m4(0, 0, 0.004), P.brass);
    B.add(new T.CylinderGeometry(R * 1.06, R * 1.1, 0.02, 24).rotateX(Math.PI / 2), B.m4(0, 0, -0.01), P.brassD);
    if (kind === 'compass') B.add(new T.ConeGeometry(R * 0.07, R * 0.16, 3).rotateZ(Math.PI), B.m4(0, R * 1.02, 0.012), P.red);
    object.add(piece(B, `dial-${kind}-bezel`, false));
    // the card
    const S = phone ? 256 : 384, c = canvasOf(S, S), g = c.getContext('2d'), tex = texOf(c);
    const card = new T.Mesh(new T.CircleGeometry(R, 40), faceMat(tex)); card.position.z = 0.002; card.name = `dial-${kind}-card`;
    object.add(card);
    const cx = S / 2, rr = S * 0.47;
    g.fillStyle = kind === 'compass' ? '#f3ead2' : '#f6f0e0'; g.beginPath(); g.arc(cx, cx, S / 2, 0, TAU); g.fill();
    g.strokeStyle = INK; g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tick = (a, len, wdt) => { g.lineWidth = wdt; g.beginPath(); g.moveTo(cx + Math.sin(a) * rr, cx - Math.cos(a) * rr); g.lineTo(cx + Math.sin(a) * (rr - len), cx - Math.cos(a) * (rr - len)); g.stroke(); };
    const SWEEP = 0.75 * Math.PI;   // a gauge's needle sweeps from -SWEEP (zero) to +SWEEP (full)
    const angleOf = (v) => -SWEEP + clamp(v / M, 0, 1) * 2 * SWEEP;
    if (kind === 'compass') {
      for (let k = 0; k < 72; k++) tick((k / 72) * TAU, k % 9 === 0 ? S * 0.07 : S * 0.035, k % 9 === 0 ? 3 : 1.5);
      g.font = serif(Math.round(S * 0.13), true);
      ['N', 'L', 'S', 'O'].forEach((t, k) => { const a = (k / 4) * TAU; g.fillStyle = k === 0 ? RED : INK; g.fillText(t, cx + Math.sin(a) * rr * 0.68, cx - Math.cos(a) * rr * 0.68); });
      g.fillStyle = INK; g.font = serif(Math.round(S * 0.07));
      ['NE', 'SE', 'SO', 'NO'].forEach((t, k) => { const a = ((k + 0.5) / 4) * TAU; g.fillText(t, cx + Math.sin(a) * rr * 0.7, cx - Math.cos(a) * rr * 0.7); });
      // the rose
      g.beginPath(); g.moveTo(cx, cx - rr * 0.45); g.lineTo(cx + rr * 0.08, cx); g.lineTo(cx, cx + rr * 0.45); g.lineTo(cx - rr * 0.08, cx); g.closePath(); g.fillStyle = 'rgba(37, 41, 74, 0.7)'; g.fill();
    } else if (kind === 'wind') {
      for (let k = 0; k < 36; k++) tick((k / 36) * TAU, k % 9 === 0 ? S * 0.07 : S * 0.03, k % 9 === 0 ? 3 : 1.5);
      // the ship from above, its bow up
      g.fillStyle = '#5a4a3a'; g.beginPath(); g.moveTo(cx, cx - rr * 0.42); g.quadraticCurveTo(cx + rr * 0.2, cx - rr * 0.1, cx + rr * 0.14, cx + rr * 0.36); g.lineTo(cx - rr * 0.14, cx + rr * 0.36); g.quadraticCurveTo(cx - rr * 0.2, cx - rr * 0.1, cx, cx - rr * 0.42); g.fill();
      g.font = sans(Math.round(S * 0.06), true); g.fillStyle = INK; g.fillText('proa', cx, cx - rr * 0.6);
    } else {
      const n = D.ticks ?? 10;
      for (let k = 0; k <= n * 2; k++) { const a = -SWEEP + (k / (n * 2)) * 2 * SWEEP; tick(a, k % 2 ? S * 0.035 : S * 0.07, k % 2 ? 1.5 : 3); }
      g.font = sans(Math.round(S * 0.075), true);
      for (let k = 0; k <= n; k++) { const a = -SWEEP + (k / n) * 2 * SWEEP, v = (M * k) / n; g.fillText(String(Math.round(v)), cx + Math.sin(a) * rr * 0.72, cx - Math.cos(a) * rr * 0.72); }
      g.fillStyle = INK; g.font = sans(Math.round(S * 0.07)); g.fillText(D.label, cx, cx + rr * 0.36);
    }
    tex.needsUpdate = true;

    // the needle (or, for the compass, the card turns), and the number written under it
    let needle = null, arc = null, draftMark = null;
    if (kind !== 'compass') {
      const N = parts(kit), L = kind === 'wind' ? R * 0.86 : R * 0.8;
      N.box(R * 0.06, L, 0.003, 0, kind === 'wind' ? -L * 0.15 : -L * 0.12, 0, kind === 'wind' ? P.red : P.dark);
      N.add(new T.ConeGeometry(R * 0.08, R * 0.16, 3), N.m4(0, kind === 'wind' ? L * 0.85 : L * 0.88, 0.0015), kind === 'wind' ? P.red : P.dark);
      N.cyl(R * 0.07, R * 0.07, 0.006, 10, 0, 0, 0, P.brass, Math.PI / 2);
      needle = pivot(`dial-${kind}-needle`, 0, 0, 0.006); needle.add(piece(N, `dial-${kind}-needle`, false));
      object.add(needle);
    }
    if (kind === 'wind') {
      arc = new T.Mesh(new T.BufferGeometry(), kit.make({ color: RED, flat: true, transparent: true, opacity: 0.35 }));
      arc.position.z = 0.003; arc.name = 'dial-wind-nogo'; object.add(arc);
    }
    if (kind === 'depth') {
      draftMark = new T.Mesh(new T.PlaneGeometry(R * 0.05, R * 0.22), kit.make({ color: RED, flat: true }));
      draftMark.name = 'dial-depth-draft'; object.add(draftMark);
    }
    const plate = kind === 'compass' ? null : numberPlate(R * 0.8, R * 0.26);
    if (plate) { plate.mesh.position.set(0, -R * 0.58, 0.004); object.add(plate.mesh); }
    let noGoNow = null;
    const api = {
      object, kind, radius: R, value: null,
      set(v) {
        api.value = v;
        if (kind === 'compass') { card.rotation.z = Number.isFinite(v) ? v : 0; return api; }
        if (kind === 'wind') {
          const from = Number.isFinite(v) ? v : v?.from ?? 0, noGo = v?.noGo ?? 0.75;
          needle.rotation.z = -from;
          if (noGo !== noGoNow) { noGoNow = noGo; arc.geometry.dispose(); arc.geometry = new T.RingGeometry(R * 0.5, R * 0.95, 16, 1, Math.PI / 2 - noGo, noGo * 2); }
          const deg = Math.round(Math.abs(from) * 180 / Math.PI);
          plate.write(deg < 2 ? 'de proa' : `${deg}° ${from > 0 ? 'BE' : 'BB'}`);
          return api;
        }
        let x = Number.isFinite(v) ? v : v?.under ?? 0;
        if (kind === 'depth') {
          const draft = Number.isFinite(v?.draft) ? v.draft : 0;
          const total = x + draft;
          needle.rotation.z = -angleOf(total);
          const a = angleOf(draft); draftMark.visible = draft > 0;
          draftMark.position.set(Math.sin(a) * R * 0.84, Math.cos(a) * R * 0.84, 0.004); draftMark.rotation.z = -a;
          plate.write(x < 0.05 ? 'encalhado' : `${x < 10 ? x.toFixed(1) : Math.round(x)} m`);
          return api;
        }
        needle.rotation.z = -angleOf(x);
        if (kind === 'speed') plate.write(`${x.toFixed(1)} nós`);
        return api;
      },
      dispose() { tex.dispose(); card.material.dispose(); plate?.dispose(); arc?.geometry.dispose(); },
    };
    return api.set(kind === 'wind' ? { from: 0.6, noGo: 0.75 } : 0);
  }

  // ---- the panel's other faces ---------------------------------------------------------------------------------
  /** How bad the weather is, 0 (fair) .. 1 (storm), from a number or the world's weather { cover, rain, storm, fog }. */
  const badnessOf = (w) => {
    if (Number.isFinite(w)) return clamp(w, 0, 1);
    if (!w) return 0;
    return clamp(Math.max((w.cover ?? 0) * 0.4, (w.rain ?? 0) * 0.72, (w.storm ?? 0) * 1.0, (w.fog ?? 0) * 0.3, ((w.swell ?? 1) - 1) * 0.35), 0, 1);
  };
  const GLASS_WORDS = [[0.2, 'bom tempo'], [0.45, 'variável'], [0.75, 'chuva'], [Infinity, 'tormenta']];
  /**
   * The faces the panel has beside the binnacle's four, the same size, bezel and call (`{ object, kind, radius,
   * value, set(value) }`), drawn to be read from the wheel on a phone: one bold needle, few marks, a word or one
   * number on the plate.
   * - rudder: -1 (hard to port) .. 1 (hard to starboard); the needle stands up amidships, port red, starboard green.
   * - fuel (and its old name coal): seconds of fire left in the sack burning (0 .. FUEL_LASTS; `max` changes it; more
   *   than that reads full), or { left, sacks } (sacks: how many more in the hold, written on a second plate).
   * - sails: { set: 0..1 (how much is hoisted), sheet: 0..1 (0 hauled in, 1 eased right out) or null (it trims itself),
   *   side: -1 | 1 (the boom's side, default 1) }: a bar for the hoist and the boom over a ship seen from above.
   * - anchor: a lamp, lit while the anchor is down: true | 'down' (lit), false | 'up' (dark), 'moving' (half lit).
   * - glass: a weather glass, fair on the right to storm on the left: a number 0 (fair) .. 1 (storm), or the world's
   *   weather ({ cover, rain, storm, fog, swell }); null or nothing reads `weather()` (the world's, at the eye).
   */
  function panelDial(kind, { radius = 0.07, max, weather: weatherNow = weather } = {}) {
    const R = radius, real = kind === 'coal' ? 'fuel' : kind;
    const object = new T.Group(); object.name = `dial-${kind}`;
    const B = parts(kit);
    B.add(new T.TorusGeometry(R * 1.04, R * 0.08, 6, 28), B.m4(0, 0, 0.004), P.brass);
    B.add(new T.CylinderGeometry(R * 1.06, R * 1.1, 0.02, 24).rotateX(Math.PI / 2), B.m4(0, 0, -0.01), P.brassD);
    object.add(piece(B, `dial-${kind}-bezel`, false));
    const S = phone ? 256 : 384, c = canvasOf(S, S), g = c.getContext('2d'), tex = texOf(c);
    const card = new T.Mesh(new T.CircleGeometry(R, 40), faceMat(tex)); card.position.z = 0.002; card.name = `dial-${kind}-card`;
    object.add(card);
    const cx = S / 2, rr = S * 0.47;
    g.fillStyle = real === 'anchor' ? '#2a2c3c' : '#f6f0e0'; g.beginPath(); g.arc(cx, cx, S / 2, 0, TAU); g.fill();
    g.strokeStyle = INK; g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'round';
    // a canvas angle measured from straight up, clockwise
    const P2 = (a, r) => [cx + Math.sin(a) * r, cx - Math.cos(a) * r];
    const tick = (a, len, wdt, col = INK) => { g.strokeStyle = col; g.lineWidth = wdt; g.beginPath(); g.moveTo(...P2(a, rr)); g.lineTo(...P2(a, rr - len)); g.stroke(); };
    const band = (a0, a1, r0, r1, col) => { g.fillStyle = col; g.beginPath(); g.arc(cx, cx, r1, a0 - Math.PI / 2, a1 - Math.PI / 2); g.arc(cx, cx, r0, a1 - Math.PI / 2, a0 - Math.PI / 2, true); g.closePath(); g.fill(); };
    const word = (t, a, r, px, col = INK, bold = true) => { g.font = sans(Math.round(px), bold); g.fillStyle = col; g.fillText(t, ...P2(a, r)); };
    const SWEEP = 0.75 * Math.PI, RS = 0.42 * Math.PI;   // a gauge's sweep; the rudder's, either side of up
    const M = max ?? FUEL_LASTS;
    if (real === 'rudder') {
      band(-RS, 0, rr * 0.8, rr, 'rgba(178, 58, 44, 0.55)'); band(0, RS, rr * 0.8, rr, 'rgba(58, 140, 80, 0.55)');
      for (let k = -4; k <= 4; k++) tick((k / 4) * RS, k % 2 ? S * 0.06 : S * 0.11, k % 2 ? 3 : 6);
      word('BB', -RS - 0.3, rr * 0.8, S * 0.12, RED); word('BE', RS + 0.3, rr * 0.8, S * 0.12, '#2c7a44');
      g.fillStyle = INK; g.font = sans(Math.round(S * 0.08)); g.fillText('leme', cx, cx + rr * 0.3);
    } else if (real === 'fuel') {
      band(-SWEEP, -SWEEP + 0.2 * 2 * SWEEP, rr * 0.78, rr, 'rgba(178, 58, 44, 0.5)');
      for (let k = 0; k <= 8; k++) tick(-SWEEP + (k / 8) * 2 * SWEEP, k % 2 ? S * 0.06 : S * 0.11, k % 2 ? 3 : 6);
      word('vazio', -SWEEP + 0.42, rr * 0.6, S * 0.08, RED); word('cheio', SWEEP - 0.42, rr * 0.6, S * 0.08);
      g.fillStyle = INK; g.font = sans(Math.round(S * 0.08)); g.fillText('carvão', cx, cx - rr * 0.62);
    } else if (real === 'sails') {
      // the ship from above, bow up, the mast a dot; the boom swings over the arc aft of it; the hoist's bar at the left
      g.fillStyle = '#7a6250'; g.beginPath(); g.moveTo(cx, cx - rr * 0.62); g.quadraticCurveTo(cx + rr * 0.3, cx - rr * 0.2, cx + rr * 0.2, cx + rr * 0.5); g.lineTo(cx - rr * 0.2, cx + rr * 0.5); g.quadraticCurveTo(cx - rr * 0.3, cx - rr * 0.2, cx, cx - rr * 0.62); g.fill();
      for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) { const a = Math.PI - s * (k / 4) * 1.4; g.strokeStyle = INK; g.lineWidth = k % 2 ? 3 : 5; g.beginPath(); g.moveTo(...P2(a, rr * 0.86)); g.lineTo(...P2(a, rr * 0.98)); g.stroke(); }
      g.fillStyle = '#e8dcc0'; g.strokeStyle = INK; g.lineWidth = 4; g.fillRect(cx - rr * 0.86, cx - rr * 0.5, rr * 0.2, rr * 1.0); g.strokeRect(cx - rr * 0.86, cx - rr * 0.5, rr * 0.2, rr * 1.0);
      g.fillStyle = INK; g.beginPath(); g.arc(cx, cx - rr * 0.12, S * 0.035, 0, TAU); g.fill();
    } else if (real === 'anchor') {
      g.strokeStyle = '#c8a040'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cx, rr * 0.92, 0, TAU); g.stroke();
      g.fillStyle = '#e8d8b0'; g.font = sans(Math.round(S * 0.085), true); g.fillText('ferro', cx, cx - rr * 0.72);
    } else {
      // the glass: storm on the left to fair on the right, the weather's words round the arc in bands of colour
      const cols = ['rgba(70, 76, 110, 0.55)', 'rgba(100, 130, 170, 0.45)', 'rgba(200, 200, 170, 0.45)', 'rgba(240, 196, 80, 0.55)'];
      const cut = [1, 0.75, 0.45, 0.2, 0], at = (b) => SWEEP - b * 2 * SWEEP;   // badness → angle (fair at the right)
      for (let k = 0; k < 4; k++) band(at(cut[k]), at(cut[k + 1]), rr * 0.76, rr, cols[k]);
      for (let k = 0; k <= 8; k++) tick(-SWEEP + (k / 8) * 2 * SWEEP, k % 2 ? S * 0.05 : S * 0.09, k % 2 ? 2.5 : 5);
      [['tormenta', 0.88], ['chuva', 0.6], ['variável', 0.32], ['bom', 0.1]].forEach(([t, b]) => word(t, at(b), rr * 0.6, S * 0.07));
    }
    tex.needsUpdate = true;
    // the needle: bold, dark with a red tip (the rudder's and the glass's pivot at the middle; the sails' at the mast)
    let needle = null, bar = null, lens = null, sacksPlate = null;
    if (real !== 'anchor') {
      const N = parts(kit), Ln = real === 'sails' ? R * 0.72 : R * 0.84;
      N.box(R * 0.1, Ln, 0.003, 0, real === 'sails' ? 0 : -Ln * 0.14, 0, real === 'sails' ? P.woodD : P.dark);
      N.add(new T.ConeGeometry(R * 0.11, R * 0.2, 3), N.m4(0, Ln * (real === 'sails' ? 1.02 : 0.9), 0.0015), real === 'sails' ? P.woodD : P.red);
      N.cyl(R * 0.09, R * 0.09, 0.006, 10, 0, 0, 0, P.brass, Math.PI / 2);
      needle = pivot(`dial-${kind}-needle`, 0, real === 'sails' ? R * 0.12 : 0, 0.006); needle.add(piece(N, `dial-${kind}-needle`, false));
      object.add(needle);
    }
    if (real === 'sails') {
      // the hoist: a cloth bar rising in its frame at the card's left
      const g2 = new T.PlaneGeometry(R * 0.17, R * 0.94); g2.translate(0, R * 0.47, 0);
      bar = new T.Mesh(g2, kit.make({ color: '#fffaf0', flat: true })); bar.position.set(-R * 0.71, -R * 0.47, 0.003); bar.name = 'dial-sails-hoist';
      object.add(bar);
    }
    if (real === 'anchor') {
      // the lamp's lens: an anchor drawn on amber glass, lit or dark
      const lensTex = (lit) => {
        const s2 = phone ? 128 : 256, c2 = canvasOf(s2, s2), q = c2.getContext('2d'), m = s2 / 2;
        const grd = q.createRadialGradient(m * 0.8, m * 0.7, 0, m, m, m);
        grd.addColorStop(0, lit ? '#fff2b0' : '#6a5440'); grd.addColorStop(0.6, lit ? '#ffb23a' : '#4a3a2e'); grd.addColorStop(1, lit ? '#d0701c' : '#2e2420');
        q.fillStyle = grd; q.beginPath(); q.arc(m, m, m, 0, TAU); q.fill();
        q.strokeStyle = lit ? '#5a2c10' : '#8a7458'; q.fillStyle = q.strokeStyle; q.lineWidth = s2 * 0.06; q.lineCap = 'round';
        q.beginPath(); q.moveTo(m, m * 0.42); q.lineTo(m, m * 1.5); q.stroke();
        q.beginPath(); q.moveTo(m * 0.62, m * 0.64); q.lineTo(m * 1.38, m * 0.64); q.stroke();
        q.beginPath(); q.arc(m, m * 0.32, m * 0.11, 0, TAU); q.lineWidth = s2 * 0.04; q.stroke();
        q.lineWidth = s2 * 0.06; q.beginPath(); q.arc(m, m * 1.0, m * 0.52, Math.PI * 0.2, Math.PI * 0.8); q.stroke();
        for (const sd of [-1, 1]) { const x = m + sd * m * 0.52 * Math.cos(Math.PI * 0.2), y = m + m * 0.52 * Math.sin(Math.PI * 0.2); q.beginPath(); q.moveTo(x, y); q.lineTo(x + sd * m * 0.04, y - m * 0.2); q.lineTo(x - sd * m * 0.14, y - m * 0.06); q.closePath(); q.fill(); }
        return texOf(c2);
      };
      const on = lensTex(true), off = lensTex(false);
      const mat = new T.MeshBasicMaterial({ map: off, toneMapped: false });
      lens = new T.Mesh(new T.CircleGeometry(R * 0.5, 28), mat);
      lens.position.set(0, R * 0.06, 0.004); lens.name = 'dial-anchor-lamp'; lens.userData.tex = { on, off };
      const rim = parts(kit); rim.add(new T.TorusGeometry(R * 0.52, R * 0.06, 6, 24), rim.m4(0, R * 0.06, 0.004), P.brass);
      object.add(lens, piece(rim, 'dial-anchor-rim', false));
    }
    const plate = numberPlate(R * 0.92, R * 0.28);
    plate.mesh.position.set(0, real === 'sails' ? R * 0.6 : -R * 0.6, 0.004); object.add(plate.mesh);
    if (real === 'fuel') { sacksPlate = numberPlate(R * 0.62, R * 0.2, { ground: '#3a2c24' }); sacksPlate.mesh.position.set(0, R * 0.34, 0.004); sacksPlate.mesh.visible = false; object.add(sacksPlate.mesh); }
    const api = {
      object, kind, radius: R, value: null,
      set(v) {
        api.value = v;
        if (real === 'rudder') {
          const r = clamp(Number.isFinite(v) ? v : v?.angle ?? 0, -1, 1);
          needle.rotation.z = -r * RS;
          plate.write(Math.abs(r) < 0.04 ? 'a meio' : Math.abs(r) > 0.96 ? `todo ${r > 0 ? 'BE' : 'BB'}` : `${Math.round(Math.abs(r) * 35)}° ${r > 0 ? 'BE' : 'BB'}`);
        } else if (real === 'fuel') {
          const s = Math.max(0, Number.isFinite(v) ? v : v?.left ?? 0), sacks = Number.isFinite(v?.sacks) ? v.sacks : null;
          needle.rotation.z = -(-SWEEP + clamp(s / M, 0, 1) * 2 * SWEEP);
          plate.write(s <= 0.5 ? 'apagado' : s > M ? 'cheio' : `${Math.ceil(s)} s`);
          sacksPlate.mesh.visible = sacks != null;
          if (sacks != null) sacksPlate.write(sacks === 1 ? '+1 saco' : `+${Math.max(0, Math.round(sacks))} sacos`);
        } else if (real === 'sails') {
          const set = clamp(Number.isFinite(v) ? v : v?.set ?? 0, 0, 1), sheet = v?.sheet, side = (v?.side ?? 1) >= 0 ? 1 : -1;
          bar.scale.y = Math.max(0.001, set);
          // the boom: aft (down) hauled in, out to the side eased; left to trim itself it shows half out, the plate says so
          const out = sheet == null ? 0.5 : clamp(sheet, 0, 1);
          needle.rotation.z = Math.PI + side * out * 1.4;
          plate.write(set < 0.03 ? 'recolhidas' : `${Math.round(set * 100)}% · ${sheet == null ? 'sozinha' : out < 0.3 ? 'caçada' : out > 0.7 ? 'folgada' : 'meia'}`);
        } else if (real === 'anchor') {
          const k = v === 'moving' ? 0.5 : v === true || v === 'down' || v === 1 ? 1 : 0;
          lens.material.map = k >= 0.5 ? lens.userData.tex.on : lens.userData.tex.off;
          lens.material.color.setScalar(k === 0.5 ? 0.7 : 1); lens.material.needsUpdate = true;
          plate.write(k === 1 ? 'fundeado' : k === 0.5 ? 'manobrando' : 'suspenso');
        } else {
          const b = badnessOf(v ?? weatherNow?.());
          needle.rotation.z = -(SWEEP - b * 2 * SWEEP);
          plate.write(GLASS_WORDS.find(([to]) => b < to)[1]);
        }
        return api;
      },
      dispose() { tex.dispose(); card.material.dispose(); plate.dispose(); sacksPlate?.dispose(); if (lens) { lens.userData.tex.on.dispose(); lens.userData.tex.off.dispose(); lens.material.dispose(); } },
    };
    return api.set(real === 'sails' ? { set: 0, sheet: 0.5 } : real === 'anchor' ? 'up' : real === 'glass' ? null : 0);
  }

  // ---- the engine's telegraph --------------------------------------------------------------------------------------
  /**
   * The engine's telegraph: a pedestal with a round face, the steps' words written round its top, and a handle that
   * stands at one of them. { steps } (words, astern first; default ré toda … toda força) → { object, steps, set(i),
   * at(i) → { pos, angle } (where step i's word is, in the object's frame), index, face: { pos, radius } }.
   */
  function lever({ steps = ['ré toda', 'ré', 'parar', 'devagar', 'meia', 'toda força'] } = {}) {
    const object = new T.Group(); object.name = 'telegraph';
    const n = Math.max(1, steps.length), H = 1.02, R = 0.16;
    const B = parts(kit);
    B.cyl(0.13, 0.16, 0.06, 12, 0, 0, 0, P.brassD);
    B.cyl(0.06, 0.08, H - 0.1, 10, 0, 0.06, 0, P.brass);
    B.add(new T.CylinderGeometry(R * 1.08, R * 1.08, 0.12, 24).rotateX(Math.PI / 2), B.m4(0, H, -0.02), P.brass);
    B.add(new T.TorusGeometry(R * 1.02, 0.012, 6, 28), B.m4(0, H, 0.045), P.brassD);
    object.add(piece(B, 'telegraph-body'));
    const S = phone ? 256 : 512, c = canvasOf(S, S), g = c.getContext('2d'), tex = texOf(c);
    const face = new T.Mesh(new T.CircleGeometry(R, 40), faceMat(tex)); face.position.set(0, H, 0.041); face.name = 'telegraph-face';
    object.add(face);
    const SPAN = 0.8 * Math.PI, angle = (i) => (n === 1 ? 0 : -SPAN / 2 + (i / (n - 1)) * SPAN);   // from the left (astern) over the top
    const cx = S / 2, rr = S * 0.47;
    g.fillStyle = '#f6efdc'; g.beginPath(); g.arc(cx, cx, S / 2, 0, TAU); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    steps.forEach((word, i) => {
      const a = angle(i), stop = /parar|stop/i.test(word), back = i < steps.findIndex((s) => /parar/i.test(s));
      // a wedge per step, astern and ahead told apart
      g.fillStyle = stop ? '#e8dcc0' : back ? '#e8c8b8' : '#cfdcc8';
      g.beginPath(); g.moveTo(cx, cx); g.arc(cx, cx, rr, a - SPAN / (2 * (n - 1 || 1)) - Math.PI / 2, a + SPAN / (2 * (n - 1 || 1)) - Math.PI / 2); g.closePath(); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      g.save(); g.translate(cx + Math.sin(a) * rr * 0.66, cx - Math.cos(a) * rr * 0.66); g.rotate(a);
      let px = Math.round(S * 0.075); g.font = sans(px, true);
      while (g.measureText(word).width > rr * 0.62 && px > 8) { px--; g.font = sans(px, true); }
      g.fillStyle = back ? RED : INK; g.fillText(word, 0, 0); g.restore();
    });
    g.fillStyle = INK; g.font = serif(Math.round(S * 0.07), true); g.fillText('máquina', cx, cx + rr * 0.42);
    tex.needsUpdate = true;
    // the handle: an arm from the hub to a grip over the rim
    const A = parts(kit);
    A.box(0.025, R * 1.15, 0.018, 0, 0, 0, P.brass);
    A.cyl(0.022, 0.022, 0.1, 8, 0, R * 1.15, 0.0, P.woodD, Math.PI / 2);
    A.cyl(0.028, 0.028, 0.03, 10, 0, -0.015, 0, P.brassD, Math.PI / 2);
    const arm = pivot('telegraph-arm', 0, H, 0.07); arm.add(piece(A, 'telegraph-arm'));
    object.add(arm);
    const api = {
      object, steps: [...steps], index: 0, face: { pos: [0, H, 0.041], radius: R },
      at(i) { const a = angle(clamp(i | 0, 0, n - 1)); return { pos: [Math.sin(a) * R * 0.66, H + Math.cos(a) * R * 0.66, 0.045], angle: a }; },
      set(i) { api.index = clamp(Math.round(i), 0, n - 1); arm.rotation.z = -angle(api.index); return api; },
      dispose() { tex.dispose(); face.material.dispose(); },
    };
    return api.set(steps.findIndex((s) => /parar/i.test(s)) >= 0 ? steps.findIndex((s) => /parar/i.test(s)) : 0);
  }

  // ---- what is hauled or turned -----------------------------------------------------------------------------------
  /**
   * What one hauls or turns, so a press or a drag shows on the thing: kind 'halyard' | 'sheet' | 'falls' (a rope
   * through a block, its tail hauled down onto a cleat) | 'windlass' (a drum and its bars) | 'winch' (the yard's,
   * gear.js) → { object, kind, set(0..1), value, grip: { pos } (where the hand is now, in the object's frame) }.
   */
  function handle(kind, { gear = null } = {}) {
    const object = new T.Group(); object.name = `handle-${kind}`;
    if (kind === 'winch' && gear) {
      const w = gear.winch(); object.add(w.object);
      const api = { object, kind, value: 0, grip: { pos: [...w.handle.pos] }, set(k) { api.value = clamp(k, 0, 1); w.turn(api.value * TAU * 6); const a = api.value * TAU * 6; api.grip.pos = [0.79, 0.62 - 0.3 * Math.cos(a), 0.3 * Math.sin(a)]; return api; } };
      return api.set(0);
    }
    if (kind === 'windlass') {
      const B = parts(kit);
      for (const x of [-0.32, 0.32]) B.box(0.12, 0.55, 0.3, x, 0, 0, P.woodD);
      B.box(0.8, 0.06, 0.34, 0, 0, 0, P.wood);
      object.add(piece(B, 'windlass-bitts'));
      const D = parts(kit);
      D.cyl(0.13, 0.13, 0.52, 10, 0, -0.26, 0, P.wood, 0, Math.PI / 2);
      for (let k = 0; k < 4; k++) D.add(new T.TorusGeometry(0.135, 0.018, 4, 10), D.m4(-0.15 + k * 0.1, 0, 0, Math.PI / 2), P.iron);
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; D.cyl(0.018, 0.018, 0.34, 6, 0.3, 0, 0, P.woodL, a, 0); }
      const drum = pivot('windlass-drum', 0, 0.42, 0); drum.add(piece(D, 'windlass-drum'));
      object.add(drum);
      // the chain going out over the bow
      const C = parts(kit); C.span(-0.03, 0.36, -0.9, 0.03, 0.42, -0.12, P.iron); object.add(piece(C, 'windlass-chain'));
      const api = { object, kind, value: 0, grip: { pos: [0.3, 0.42, 0.34] }, set(k) { api.value = clamp(k, 0, 1); drum.rotation.x = api.value * TAU * 3; const a = drum.rotation.x; api.grip.pos = [0.3, 0.42 + Math.sin(a) * 0.34, Math.cos(a) * 0.34]; return api; } };
      return api.set(0);
    }
    // a rope through a block: the block overhead (on the falls, a davit's arm), the tail down to a cleat on a post
    const top = kind === 'falls' ? 1.6 : kind === 'sheet' ? 0.9 : 1.9;
    const B = parts(kit);
    B.box(0.1, 0.95, 0.1, 0.18, 0, 0, P.woodD);                                     // the post or rail it is belayed on
    B.box(0.24, 0.035, 0.05, 0.18, 0.72, 0.06, P.wood);                             // the cleat
    B.add(new T.SphereGeometry(0.05, 8, 6).scale(0.7, 1, 0.5), B.m4(0, top, 0), P.woodD);   // the block
    B.add(new T.TorusGeometry(0.035, 0.008, 4, 10), B.m4(0, top + 0.07, 0), P.iron);
    object.add(piece(B, `${kind}-post`));
    const ropeMat = kit.dual({ flat: true });
    const ropeGeo = new T.CylinderGeometry(0.011, 0.011, 1, 6); ropeGeo.translate(0, -0.5, 0); kit.paint(ropeGeo, ...P.rope);
    const rope = new T.Mesh(ropeGeo, ropeMat); rope.name = `${kind}-rope`; rope.position.set(0, top - 0.04, 0);
    const lead = new T.Mesh(ropeGeo, ropeMat); lead.name = `${kind}-load`; lead.position.set(0.035, top, 0); lead.rotation.z = Math.PI;   // the standing part going up to what is hoisted
    const gripGeo = new T.CylinderGeometry(0.02, 0.02, 0.1, 8).rotateZ(Math.PI / 2); kit.paint(gripGeo, ...P.woodL);
    const grip = new T.Mesh(gripGeo, ropeMat); grip.name = `${kind}-grip`;
    const coil = new T.Mesh(new T.TorusGeometry(0.06, 0.016, 4, 12).rotateX(Math.PI / 2), ropeMat); kit.paint(coil.geometry, ...P.rope); coil.name = `${kind}-coil`;
    coil.position.set(0.18, 0.02, 0.1);
    object.add(rope, lead, grip, coil);
    for (const m of [rope, lead, grip, coil]) { kit.shadow(m); kit.outline(m); }
    const api = {
      object, kind, value: 0, grip: { pos: [0, 0, 0] },
      set(k) {
        api.value = clamp(k, 0, 1);
        // hauled: the hand comes down from overhead to the cleat's height, the tail piles in the coil
        const reach = 0.12 + api.value * Math.max(0, top - 0.04 - 0.75 - 0.12);
        rope.scale.y = reach; grip.position.set(0, top - 0.04 - reach, 0.0);
        lead.scale.y = 0.5 + (1 - api.value) * 0.4;
        coil.scale.setScalar(0.6 + api.value * 0.7);
        api.grip.pos = [0, top - 0.04 - reach, 0];
        return api;
      },
    };
    return api.set(0);
  }

  // ---- a small standing figure ---------------------------------------------------------------------------------
  /**
   * A small figure of one of the two, standing, facing +z, its feet at the origin: { object, height, set(avatar,
   * tone), dispose() }. `height` (metres, default 0.12) is the figure's; the body is the avatar's own (avatar.js).
   */
  function figure(avatar = 0, tone = 0, { height = 0.12 } = {}) {
    const object = new T.Group(); object.name = 'figure';
    let av = null;
    const api = {
      object, height,
      set(a, t) {
        if (av) { object.remove(av.root); av.dispose(); }
        av = createAvatar(kit, { avatar: a | 0, tone: t | 0 });
        av.set({ pos: [0, 0, 0], yaw: Math.PI, pitch: 0, moving: false });
        av.snap(0);
        object.add(av.root);
        object.scale.setScalar(height / 1.72);
        api.avatar = a | 0; api.tone = t | 0;
        return api;
      },
      dispose() { if (av) { object.remove(av.root); av.dispose(); av = null; } },
    };
    return api.set(avatar, tone);
  }

  return { chart, globe, dial, lever, handle, figure };
}
