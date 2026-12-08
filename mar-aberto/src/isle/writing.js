// Writing in the world: words on paper, card, tag, slate and sign, drawn the way the rest of the sea is drawn. The text
// is laid on a canvas (pt-BR, accents and all) over the stuff it is written on, made a texture with mipmaps and the
// card's anisotropy, and put on the kit's own toon material, so a note on the board takes the same sun, the same
// bands and the same dusk as the wood it is pinned to. What is written is cached by what it says and what it is on:
// a hundred papers saying the same thing are one texture.
//
//   const W = createWriting(kit, { anisotropy })
//   W.written(kind, spec) → { object, size: { w, h }, update(spec), dispose() }   // the contract's call (see below)
//   W.plate({ on: 'paper', w: 0.34, h: 0.42, lines: ['madeira', { text: '× 12', size: 0.16 }, …] }) → a Mesh
//   W.texture(spec) → the CanvasTexture alone;  W.release(mesh) when a plate is thrown away;  W.dispose()
//
// A spec: { on, w, h (metres), lines: [string | { text, size (of h, 0..1), bold, font: 'serif' | 'sans' | 'hand',
// align: 'left' | 'centre' | 'right', colour, gap }], pad (metres), pin: true (a pin's dot), seed }. A line too wide
// for the surface is wrapped at its spaces and, if a word still does not fit, made smaller.
// The density is DPM pixels a metre (a little more on what is small), capped at MAX pixels a side: a paper of a hand's
// width has its words a thumb wide on a phone's screen at an arm's length, and keeps them sharp.

const DPM = 1100, MAX = 1024, MIN = 64;

/** What each surface is: its ground, its ink, its edge and the thickness of the thing. */
export const SURFACES = {
  paper: { ground: '#f2e8cf', grain: '#d9cba8', ink: '#25294a', edge: '#c9b78e', depth: 0.003, font: 'serif', ruled: true },
  card: { ground: '#fbf4e2', grain: '#e6d9bb', ink: '#25294a', edge: '#8c7550', depth: 0.006, font: 'serif', frame: true },
  tag: { ground: '#e8cd96', grain: '#d4b47a', ink: '#2c2418', edge: '#a8874e', depth: 0.004, font: 'sans', hole: true },
  page: { ground: '#f4ecd6', grain: '#dccfae', ink: '#25294a', edge: '#c9b78e', depth: 0.002, font: 'serif', ruled: true },
  slate: { ground: '#3b4347', grain: '#4a5357', ink: '#eef0e6', edge: '#7a5634', depth: 0.02, font: 'hand', wood: '#8a6038' },
  word: { ground: 'rgba(24, 28, 52, 0.84)', grain: '#000', ink: '#fff1c8', shadow: '#0c0e1c', edge: '#fff1c8', depth: 0, font: 'sans', badge: true },
  sign: { ground: '#9c6c40', grain: '#7e5430', ink: '#f7ecd2', shadow: '#3a2414', edge: '#5e3c20', depth: 0.05, font: 'sans', planks: true },
};

const FONTS = {
  serif: (px, bold) => `${bold ? '700' : '500'} ${px}px Georgia, "DejaVu Serif", "Noto Serif", "Times New Roman", serif`,
  sans: (px, bold) => `${bold ? '800' : '600'} ${px}px "Trebuchet MS", "DejaVu Sans", "Noto Sans", Verdana, system-ui, sans-serif`,
  hand: (px, bold) => `${bold ? '700' : '500'} ${px}px "Segoe Print", "Comic Neue", "Chalkboard SE", "DejaVu Sans", system-ui, sans-serif`,
};

// a small hash for the grain's pattern and the cache's key
function hashOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The size of each kind of writing, in metres: [w, h]. A sign grows with its title. */
export const KINDS = { card: [0.18, 0.25], paper: [0.34, 0.42], tag: [0.2, 0.13], slate: [0.5, 0.36], sign: [1.4, 0.42], page: [0.3, 0.4] };

/** What the parts, icon and missing marks are called until the items are drawn (craft.js ITEMS' names, given by the caller). */
const nameOf = (item, names) => names?.[item]?.name ?? names?.[item] ?? String(item ?? '');

/**
 * The contract's spec turned into a surface's lines: `{ title?, lines?: [text], icon?, parts?: [{ item, n, missing? }],
 * faded?, stamp? }`. The title is big and bold; the lines under it; each part "n × coisa", marked when it is missing.
 */
export function specLines(kind, spec = {}, names = null) {
  const out = [];
  const ink = spec.faded ? 'rgba(60, 60, 80, 0.42)' : undefined;
  const big = kind === 'sign' ? 0.62 : kind === 'tag' ? 0.34 : 0.2;
  // the thing drawn (its picture from items.js), and how many a press makes beside it
  if (spec.icon) out.push({ text: spec.out > 1 ? `× ${spec.out}` : '', pic: spec.icon, size: kind === 'tag' ? 0.5 : kind === 'card' || kind === 'paper' || kind === 'page' ? 0.34 : 0.4, bold: true, colour: ink });
  if (spec.icon && !spec.title) out.push({ text: nameOf(spec.icon, names), bold: true, size: big * 0.8, colour: ink });
  if (spec.title) out.push({ text: String(spec.title), bold: true, size: big, colour: ink });
  for (const l of spec.lines ?? []) out.push(typeof l === 'string' ? { text: l, size: kind === 'tag' ? 0.28 : 0.13, colour: ink } : { size: 0.13, colour: ink, ...l });
  for (const p of spec.parts ?? []) out.push({ text: `${p.n} × ${nameOf(p.item, names)}${p.via ? ` (${p.via})` : ''}${p.missing ? `  (faltam ${p.missing})` : ''}`, pic: p.item, size: 0.12, colour: p.missing ? '#b23a2c' : ink, align: 'left' });
  return out;
}

const norm = (l) => (typeof l === 'string' ? { text: l } : { ...l, text: String(l.text ?? '') });

/**
 * Lays the lines out on a surface of w × h pixels with `measure(text, px, line) → width`: which words go on which row,
 * at what size and where. Pure, so the layout can be tested without a canvas.
 */
export function layoutLines(lines, w, h, pad, measure) {
  const L = lines.map(norm).filter((l) => l.text.length || l.pic);
  if (!L.length) return [];
  const avail = w - 2 * pad, availH = h - 2 * pad;
  // the sizes asked for (a share of the height each); by default the first line big and the rest smaller
  const asked = L.map((l, i) => l.size ?? (L.length === 1 ? 0.5 : i === 0 ? Math.min(0.3, 0.9 / (L.length + 1)) : Math.min(0.2, 0.75 / (L.length + 0.5))));
  for (let shrink = 1; shrink > 0.25; shrink *= 0.9) {
    const rows = [];
    let total = 0, fits = true;
    L.forEach((l, i) => {
      const px = Math.max(8, Math.round(asked[i] * h * shrink));
      // wrap at the spaces
      const words = l.text.split(/\s+/);
      let cur = '';
      let first = true;
      const flush = () => { if (cur) { rows.push({ ...l, text: cur, px, pic: first ? l.pic : undefined }); first = false; total += px * 1.18 + (l.gap ?? 0) * h; } cur = ''; };
      // a picture alone takes its row
      if (!l.text && l.pic) { rows.push({ ...l, px }); total += px * 1.18 + (l.gap ?? 0) * h; return; }
      for (const wd of words) {
        const tryText = cur ? cur + ' ' + wd : wd;
        if (measure(tryText, px, l) <= avail) cur = tryText;
        else { if (measure(wd, px, l) > avail) fits = false; flush(); cur = wd; }
      }
      flush();
    });
    if (fits && total <= availH) {
      // centred down the surface
      let y = pad + (availH - total) / 2;
      for (const r of rows) { r.y = y + r.px * 0.59; y += r.px * 1.18 + (r.gap ?? 0) * h; }
      return rows;
    }
  }
  // the last resort: everything at the smallest, as it falls
  let y = pad;
  return L.map((l) => { const px = Math.max(8, Math.round(availH / L.length / 1.2)); const r = { ...l, px, y: y + px * 0.59 }; y += px * 1.2; return r; });
}

/** The size in pixels a surface of w × h metres is drawn at. */
export function pixelsOf(w, h) {
  const k = Math.min(DPM * (w < 0.25 ? 1.4 : 1), MAX / Math.max(w, h));
  return [Math.max(MIN, Math.round(w * k)), Math.max(MIN, Math.round(h * k))];
}

/**
 * Writing for the world. `kit` is the isle's kit (its toon material and light); `anisotropy` the renderer's best
 * (renderer.capabilities.getMaxAnisotropy()).
 */
export function createWriting(kit, { anisotropy = 4, icons = null, flatSheets = false } = {}) {
  const T = kit.T;
  const textures = new Map();   // key → { tex, mat, uses }
  const geos = new Map();        // w:h:d → BoxGeometry
  const edges = new Map();       // surface → the plain material of its edge and back
  let canvas = null, ctx = null;
  const measureCtx = () => { if (!ctx) { canvas = document.createElement('canvas'); ctx = canvas.getContext('2d'); } return ctx; };
  const measure = (text, px, l) => { const c = measureCtx(); c.font = FONTS[l.font ?? 'serif'](px, l.bold); return c.measureText(text).width; };

  function keyOf(spec) {
    return JSON.stringify([!!icons, spec.on ?? 'paper', +(spec.w ?? 0.3).toFixed(3), +(spec.h ?? 0.2).toFixed(3), (spec.lines ?? []).map(norm), spec.pad ?? null, !!spec.pin, spec.seed ?? 0, spec.drawKey ?? null, !!spec.faded, spec.stamp ?? null]);
  }

  /** Paints the surface and its words on a new canvas. */
  function paint(spec) {
    const S = SURFACES[spec.on ?? 'paper'] ?? SURFACES.paper;
    const [W, H] = pixelsOf(spec.w ?? 0.3, spec.h ?? 0.2);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const rnd = rngOf(hashOf(keyOf(spec)) ^ (spec.seed ?? 0));
    if (S.badge) {
      // a word's badge: a dark rounded plate, a thin warm rim, its words in light ink
      const r = Math.min(W, H) * 0.28;
      c.clearRect(0, 0, W, H); c.fillStyle = S.ground; c.beginPath(); c.roundRect(2, 2, W - 4, H - 4, r); c.fill();
      c.strokeStyle = 'rgba(255, 241, 200, 0.55)'; c.lineWidth = Math.max(2, H * 0.025); c.beginPath(); c.roundRect(2, 2, W - 4, H - 4, r); c.stroke();
    } else {
    // the ground
    c.fillStyle = S.ground; c.fillRect(0, 0, W, H);
    if (S.planks) {
      // boards across, their joints and the grain along them
      const n = Math.max(1, Math.round((spec.h ?? 0.4) / 0.16));
      for (let i = 0; i < n; i++) {
        const y0 = (i / n) * H, y1 = ((i + 1) / n) * H;
        c.fillStyle = i % 2 ? S.ground : shade(S.ground, -0.06); c.fillRect(0, y0, W, y1 - y0);
        c.strokeStyle = S.grain; c.lineWidth = Math.max(1, H * 0.006);
        for (let g = 0; g < 5; g++) { const y = y0 + (y1 - y0) * (0.15 + 0.7 * rnd()); c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(W * 0.3, y + (rnd() - 0.5) * H * 0.04, W * 0.7, y + (rnd() - 0.5) * H * 0.04, W, y); c.stroke(); }
        c.fillStyle = S.edge; c.fillRect(0, y1 - Math.max(2, H * 0.012), W, Math.max(2, H * 0.012));
      }
    } else {
      // fibres: short strokes of the grain colour, few and faint, so the ground is not flat
      c.globalAlpha = 0.35; c.strokeStyle = S.grain; c.lineWidth = Math.max(1, W * 0.002);
      for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = W * (0.02 + 0.05 * rnd()); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
      c.globalAlpha = 1;
    }
    if (S.ruled) {
      c.strokeStyle = 'rgba(70, 90, 140, 0.16)'; c.lineWidth = Math.max(1, H * 0.004);
      for (let y = H * 0.18; y < H * 0.95; y += H * 0.11) { c.beginPath(); c.moveTo(W * 0.06, y); c.lineTo(W * 0.94, y); c.stroke(); }
    }
    if (S.wood) {
      // the slate's wooden frame
      const f = Math.max(4, Math.min(W, H) * 0.07);
      c.fillStyle = S.wood; c.fillRect(0, 0, W, f); c.fillRect(0, H - f, W, f); c.fillRect(0, 0, f, H); c.fillRect(W - f, 0, f, H);
      c.strokeStyle = shade(S.wood, -0.25); c.lineWidth = Math.max(1, f * 0.12); c.strokeRect(f, f, W - 2 * f, H - 2 * f);
    }
    if (S.frame) { const f = Math.max(2, Math.min(W, H) * 0.035); c.strokeStyle = S.edge; c.lineWidth = Math.max(1.5, f * 0.35); c.strokeRect(f, f, W - 2 * f, H - 2 * f); }
    // the edge darkens a hair (the paper's thickness catching the light)
    c.strokeStyle = shade(S.ground, -0.18); c.lineWidth = Math.max(1.5, Math.min(W, H) * 0.012); c.strokeRect(0, 0, W, H);
    }
    let holeR = 0;
    if (S.hole) {
      holeR = Math.min(W, H) * 0.09;
      c.fillStyle = '#2a2018'; c.beginPath(); c.arc(holeR * 2, H / 2, holeR, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#f4e8c8'; c.lineWidth = holeR * 0.45; c.beginPath(); c.arc(holeR * 2, H / 2, holeR * 1.25, 0, Math.PI * 2); c.stroke();
    }
    if (spec.pin) { c.fillStyle = '#b8402c'; c.beginPath(); c.arc(W / 2, H * 0.06, Math.min(W, H) * 0.035, 0, Math.PI * 2); c.fill(); }
    if (spec.draw) spec.draw(c, W, H);
    if (spec.faded) { c.fillStyle = 'rgba(235, 228, 210, 0.35)'; c.fillRect(0, 0, W, H); }
    // the words
    const padPx = (spec.pad ?? Math.min(spec.w ?? 0.3, spec.h ?? 0.2) * (S.wood ? 0.14 : 0.08)) * (W / (spec.w ?? 0.3));
    const lines = (spec.lines ?? []).map(norm).map((l) => ({ font: S.font, ...l }));
    const left = holeR ? holeR * 3.6 : 0;
    const picOf = (k) => (k && icons ? icons(k) : null);
    const rows = layoutLines(lines, W - left, H, padPx, (text, px, l) => { c.font = FONTS[l.font ?? S.font](px, l.bold); return c.measureText(text).width + (picOf(l.pic) ? px * 1.3 : 0); });
    c.textBaseline = 'middle';
    for (const r of rows) {
      c.font = FONTS[r.font ?? S.font](r.px, r.bold);
      const align = r.align ?? 'centre';
      c.textAlign = align === 'centre' ? 'center' : align;
      let x = left + (align === 'left' ? padPx : align === 'right' ? W - left - padPx : (W - left) / 2);
      const pic = picOf(r.pic);
      if (pic) {
        // the thing's picture before its words (or alone, bigger, in the middle)
        const tw = r.text ? c.measureText(r.text).width : 0, ps = r.text ? r.px * 1.15 : r.px * 0.98;
        const total = r.text ? r.px * 1.3 + tw : ps;
        const x0 = align === 'left' ? left + padPx : align === 'right' ? W - padPx - total : left + (W - left - total) / 2;
        if (r.colour && String(r.colour).startsWith('rgba')) { c.globalAlpha = 0.5; c.filter = 'grayscale(1)'; }
        c.drawImage(pic, x0, r.y - ps / 2, ps, ps);
        c.globalAlpha = 1; c.filter = 'none';
        if (!r.text) continue;
        c.textAlign = 'left'; x = x0 + r.px * 1.3;
      }
      if (S.shadow) { c.fillStyle = S.shadow; c.fillText(r.text, x + r.px * 0.05, r.y + r.px * 0.06); }
      c.fillStyle = r.colour ?? S.ink;
      if (S.wood) c.globalAlpha = 0.92;
      c.fillText(r.text, x, r.y);
      c.globalAlpha = 1;
    }
    if (spec.stamp) {
      // a stamp across: red ink, a frame, a little askew
      c.save(); c.translate(W / 2, H / 2); c.rotate(-0.28);
      const px = Math.round(Math.min(W * 0.16, H * 0.2)); c.font = FONTS.sans(px, true); c.textAlign = 'center'; c.textBaseline = 'middle';
      const tw = c.measureText(String(spec.stamp)).width;
      c.globalAlpha = 0.78; c.strokeStyle = '#b23a2c'; c.lineWidth = px * 0.12; c.strokeRect(-tw / 2 - px * 0.3, -px * 0.75, tw + px * 0.6, px * 1.5);
      c.fillStyle = '#b23a2c'; c.fillText(String(spec.stamp), 0, 0); c.restore(); c.globalAlpha = 1;
    }
    return cv;
  }

  /** The texture (and its toon material) for a spec, cached; each call counts a use. */
  function entry(spec) {
    const key = keyOf(spec);
    let e = textures.get(key);
    if (!e) {
      const tex = new T.CanvasTexture(paint(spec));
      tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = anisotropy;
      tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
      const mat = kit.make({ color: '#ffffff', flat: true });
      mat.map = tex;
      e = { key, tex, mat, uses: 0 };
      textures.set(key, e);
    }
    e.uses++;
    return e;
  }
  function edgeOf(on) {
    if (!edges.has(on)) { const S = SURFACES[on] ?? SURFACES.paper; edges.set(on, kit.make({ color: S.wood ?? S.edge, flat: true })); }
    return edges.get(on);
  }
  function geoOf(w, h, d) {
    const k = `${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(4)}`;
    if (!geos.has(k)) {
      // two draws, not six: the box's faces regrouped as the edges and back (material 0) and the written face (1);
      // a thin sheet on a phone is only its face (one draw)
      let g;
      if (flatSheets && d < 0.01) { g = new T.PlaneGeometry(w, h); g.translate(0, 0, d / 2); g.clearGroups(); g.addGroup(0, Infinity, 1); }
      else {
        g = new T.BoxGeometry(w, h, d);
        const idx = Array.from(g.index.array), face = idx.slice(24, 30), rest = idx.slice(0, 24).concat(idx.slice(30));
        g.setIndex(rest.concat(face)); g.clearGroups(); g.addGroup(0, rest.length, 0); g.addGroup(rest.length, 6, 1);
      }
      geos.set(k, g);
    }
    return geos.get(k);
  }

  /**
   * A thing with writing on it: a thin box of w × h, its face (+z) carrying the words, the rest the surface's plain
   * stuff. Its origin is its middle; it faces +z. `mesh.userData.writing` is its key, for release().
   */
  function plate(spec) {
    const on = spec.on ?? 'paper', S = SURFACES[on] ?? SURFACES.paper;
    const w = spec.w ?? 0.3, h = spec.h ?? 0.2, d = spec.depth ?? S.depth;
    const e = entry(spec), edge = edgeOf(on);
    const m = new T.Mesh(geoOf(w, h, d), [edge, e.mat]);
    m.name = `writing-${on}`; m.castShadow = d > 0.01; m.receiveShadow = true;
    m.userData.writing = e.key;
    return m;
  }

  /** Gives back what a plate held; the texture goes when nothing shows it any more. */
  function release(mesh) {
    const key = mesh?.userData?.writing; if (!key) return;
    const e = textures.get(key); if (!e) return;
    mesh.userData.writing = null;
    if (--e.uses <= 0) { e.tex.dispose(); e.mat.dispose(); textures.delete(key); }
  }

  /**
   * The contract's writing: a thing of `kind` (card, paper, tag, slate, sign, page) saying `spec`. Its object faces
   * +z with its middle at the origin; `update(spec)` rewrites it in place (the texture swapped, the mesh kept; a sign
   * whose title grows is widened); `dispose()` gives back what it held. `opts`: { w, h } to size it otherwise, pin.
   */
  function written(kind, spec = {}, opts = {}) {
    const on = SURFACES[kind] ? kind : 'paper';
    const sizeOf = (sp) => {
      let [w, h] = KINDS[on] ?? KINDS.paper;
      if (opts.w) w = opts.w; if (opts.h) h = opts.h;
      if (on === 'sign' && !opts.w) w = Math.min(2.4, Math.max(0.9, 0.3 + 0.13 * String(sp.title ?? '').length));
      return [w, h];
    };
    const surf = (sp) => { const [w, h] = sizeOf(sp); return { on, w, h, lines: specLines(on, sp, opts.names), pin: opts.pin ?? on === 'paper', faded: !!sp.faded, stamp: sp.stamp ?? null, seed: opts.seed ?? 0 }; };
    let cur = surf(spec);
    const object = plate(cur);
    const size = { w: cur.w, h: cur.h };
    return {
      object, size,
      update(sp = {}) {
        const next = surf(sp);
        if (keyOf(next) === object.userData.writing) return;
        const e = entry(next);
        release(object);
        object.userData.writing = e.key;
        const mats = object.material.slice(); mats[1] = e.mat; object.material = mats;
        if (next.w !== cur.w || next.h !== cur.h) { object.geometry = geoOf(next.w, next.h, SURFACES[on].depth); size.w = next.w; size.h = next.h; }
        cur = next;
      },
      dispose() { release(object); object.removeFromParent(); },
    };
  }

  return {
    plate, release, written,
    texture: (spec) => entry(spec).tex,
    keyOf,
    /** Gives back a use of the texture of `key` (from keyOf), as release() does for a plate. */
    releaseKey(key) { const e = textures.get(key); if (e && --e.uses <= 0) { e.tex.dispose(); e.mat.dispose(); textures.delete(key); } },
    get size() { return textures.size; },
    dispose() { for (const e of textures.values()) { e.tex.dispose(); e.mat.dispose(); } textures.clear(); for (const g of geos.values()) g.dispose(); geos.clear(); },
  };
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v + (k < 0 ? v * k : (255 - v) * k))));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
