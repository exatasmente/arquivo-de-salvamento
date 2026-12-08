// The screen system: everything the interface draws lies on one 2D canvas (never in the page: the page is only the
// game's canvas) that is laid over the frame as a texture on a quad, at the drawing buffer's own pixels. The screens
// draw in CSS pixels each time something changed (immediate mode: a draw registers the things one can press), and
// the overlay answers every way of pressing: a mouse (hover, click, a right click or Shift is the long press), a
// touch (tap, long press, drag), the keys and a pad (arrows move the focus, E / Enter press, Esc steps back).
//
//   const ov = createOverlay(T); ov.attach(renderer);
//   ov.draw((g, ui) => { ui.button('ok', x, y, w, h, { act }) ... }, sig)   // redraws when sig changes or input did
//   ov.render()                                                            // after the world has drawn
//   ov.pointer('down' | 'move' | 'up' | 'cancel', { id, x, y, mouse, button, shift }) -> true when it took it
//   ov.nav(dx, dy) · ov.ok() · ov.wheel(x, y, dy) · ov.ring({ x, y, dx, dy } | null)

const LONG_MS = 480, SLOP = 10;

function safeArea() {
  try {
    const cs = getComputedStyle(document.documentElement), px = (n) => parseFloat(cs.getPropertyValue(n)) || 0;
    return { t: px('--sat'), r: px('--sar'), b: px('--sab'), l: px('--sal') };
  } catch { return { t: 0, r: 0, b: 0, l: 0 }; }
}

export function createOverlay(T) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  let renderer = null, tex = null, quad = null, scene = null, cam = null, ringM = null, knobM = null, idleM = null;
  const size = { W: 1, H: 1, ratio: 1, safe: { t: 0, r: 0, b: 0, l: 0 }, portrait: false, phone: false };
  let widgets = [], regions = new Map(), lastSig = null, dirty = true, empty = true;
  const st = { hover: null, focus: null, focusVisible: false, press: null, ptr: null, scrollOff: new Map(), want: null };

  function build() {
    scene = new T.Scene();
    cam = new T.OrthographicCamera(0, 1, 0, -1, -10, 10);
    tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
    const mat = (o) => new T.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    quad = new T.Mesh(new T.PlaneGeometry(1, 1), mat({ map: tex })); quad.renderOrder = 10; quad.frustumCulled = false;
    ringM = new T.Mesh(new T.RingGeometry(48, 53, 48), mat({ color: '#f4ecd9', opacity: 0.55 })); ringM.renderOrder = 1;
    knobM = new T.Mesh(new T.CircleGeometry(24, 32), mat({ color: '#f4ecd9', opacity: 0.6 })); knobM.renderOrder = 2;
    idleM = new T.Mesh(new T.RingGeometry(40, 43, 48), mat({ color: '#f4ecd9', opacity: 0.22 })); idleM.renderOrder = 1;
    for (const m of [ringM, knobM, idleM]) { m.visible = false; m.frustumCulled = false; }
    scene.add(quad, ringM, knobM, idleM);
  }
  function drop() {
    if (!scene) return;
    for (const m of [quad, ringM, knobM, idleM]) { m.geometry.dispose(); m.material.dispose(); }
    tex.dispose(); scene = null;
  }
  /** Binds to a renderer (the first page's own, then the world's): the GL objects are made anew for it. */
  function attach(r) { if (r === renderer) return; drop(); renderer = r; build(); resize(); }
  function detach() { drop(); renderer = null; }

  function resize() {
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight), ratio = renderer ? renderer.getPixelRatio() : Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(W * ratio), ch = Math.round(H * ratio);
    Object.assign(size, { W, H, ratio, safe: safeArea(), portrait: H > W });
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; if (tex) tex.dispose(); }
    if (cam) { cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.updateProjectionMatrix(); quad.scale.set(W, H, 1); quad.position.set(W / 2, -H / 2, 0); }
    dirty = true;
  }
  addEventListener('resize', () => setTimeout(resize, 0));

  // ----- immediate mode: what a draw registers
  const ui = {
    get W() { return size.W; }, get H() { return size.H; }, get safe() { return size.safe; }, get portrait() { return size.portrait; }, get ratio() { return size.ratio; },
    phone: false,
    /** The state a widget is drawn in. */
    state(id, disabled = false) { return { hover: st.hover === id, pressed: st.press?.id === id && st.press.inside, focus: st.focusVisible && st.focus === id, disabled }; },
    /**
     * Registers a thing one can press: { act(o), long?, hold?(down), drag?(phase, p), disabled, nav (default true),
     * scroll: region id, group }. Returns its state for drawing.
     */
    hit(id, x, y, w, h, o = {}) { widgets.push({ id, x, y, w, h, ...o }); return ui.state(id, o.disabled); },
    /** A scrolled region: returns its offset (clamped to the content's height). The draw clips and shifts by it. */
    scroll(id, x, y, w, h, content) {
      const max = Math.max(0, content - h); let off = Math.max(0, Math.min(max, st.scrollOff.get(id) ?? 0));
      st.scrollOff.set(id, off); regions.set(id, { id, x, y, w, h, max }); return off;
    },
    resetScroll(id) { st.scrollOff.set(id, 0); },
    /** The widget the keys / pad start on when nothing has the focus. */
    want(id) { st.want = id; },
    get focus() { return st.focus; }, set focus(id) { st.focus = id; },
    get focusVisible() { return st.focusVisible; },
  };

  /** Redraws when the signature changed or input asked for it; returns whether it drew. */
  function draw(fn, sig) {
    if (!renderer) return false;
    if (!dirty && sig === lastSig) return false;
    lastSig = sig; dirty = false;
    widgets = []; regions = new Map(); st.want = null;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
    empty = fn ? fn(g, ui) === false : true;
    if (st.focus != null && !widgets.some((w) => w.id === st.focus && w.nav !== false)) st.focus = st.want ?? null;
    if (st.focus == null) st.focus = st.want ?? null;
    if (st.press && !widgets.some((w) => w.id === st.press.id)) st.press = null;
    if (tex) tex.needsUpdate = true;
    return true;
  }
  const invalidate = () => { dirty = true; };

  function render() {
    if (!renderer || !scene) return;
    if (empty && !ringM.visible && !idleM.visible) return;
    quad.visible = !empty;
    const ac = renderer.autoClear; renderer.autoClear = false;
    renderer.render(scene, cam);
    renderer.autoClear = ac;
  }

  // ----- the thumb's ring (moved every frame: drawn as meshes, not in the canvas)
  function ring(r, idle = null) {
    if (!ringM) return;
    ringM.visible = knobM.visible = Boolean(r);
    if (r) { ringM.position.set(r.x, -r.y, 0); knobM.position.set(r.x + r.dx, -(r.y + r.dy), 0); }
    idleM.visible = !r && Boolean(idle);
    if (idle) idleM.position.set(idle.x, -idle.y, 0);
  }

  // ----- input
  const inside = (w, x, y) => x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h;
  function at(x, y) {
    for (let i = widgets.length - 1; i >= 0; i--) {
      const w = widgets[i];
      if (!inside(w, x, y)) continue;
      if (w.scroll) { const r = regions.get(w.scroll); if (r && !inside(r, x, y)) continue; }
      return w;
    }
    return null;
  }
  const regionAt = (x, y) => { for (const r of regions.values()) if (inside(r, x, y)) return r; return null; };
  /** Whether a point is on something drawn that takes presses (so a tap there is not a tap on the world). */
  const takes = (x, y) => Boolean(at(x, y));

  function fire(w, kind, o = {}) {
    if (!w || w.disabled) return;
    if (kind === 'long') { if (w.long) w.long(o); else w.act?.({ ...o, long: true }); } else w.act?.(o);
    dirty = true;
  }
  function pointer(type, e) {
    const { x, y } = e;
    if (type === 'down') {
      if (e.mouse) st.focusVisible = false;
      // a second finger on a thing that pinches (the chart): the two make a pinch until one lifts
      const q = st.press;
      if (q && q.pid !== e.id && q.w?.pinch && inside(q.w, x, y) && !q.two) { q.two = { pid: e.id, x, y, d0: Math.hypot(x - q.x, y - q.y) || 1 }; q.w.pinch('down'); return true; }
      const w = at(x, y), reg = regionAt(x, y);
      if (!w && !reg) return false;
      if (q && q.pid !== e.id) { clearTimeout(q.timer); if (q.w?.hold) q.w.hold(false); }   // one press at a time: a second finger takes over
      const p = { pid: e.id, id: w?.id ?? null, w, x0: x, y0: y, x, y, t0: performance.now(), inside: true, moved: false, longDone: false, timer: null, region: reg, scrolling: false, shift: Boolean(e.shift), right: e.button === 2 };
      st.press = p; dirty = true;
      if (w?.disabled) { p.id = null; p.w = null; }
      if (p.w?.drag) p.w.drag('down', { x, y, dx: 0, dy: 0 });
      if (p.w?.hold) p.w.hold(true);
      if (p.w && !e.mouse && (p.w.long || p.w.longAct)) p.timer = setTimeout(() => { if (st.press === p && !p.moved && p.inside) { p.longDone = true; fire(p.w, 'long'); } }, LONG_MS);
      return true;
    }
    const p = st.press;
    if (type === 'move') {
      if (e.mouse && !p) { const w = at(x, y), id = w && !w.disabled ? w.id : null; if (id !== st.hover) { st.hover = id; dirty = true; } return Boolean(w); }
      if (p?.two && (p.two.pid === e.id || p.pid === e.id)) {
        if (p.two.pid === e.id) { p.two.x = x; p.two.y = y; } else { p.x = x; p.y = y; }
        const d = Math.hypot(p.two.x - p.x, p.two.y - p.y) || 1; p.w.pinch('move', { k: d / p.two.d0, cx: (p.x + p.two.x) / 2, cy: (p.y + p.two.y) / 2 }); p.two.d0 = d; dirty = true; return true;
      }
      if (!p || p.pid !== e.id) return false;
      const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
      if (Math.hypot(x - p.x0, y - p.y0) > SLOP) p.moved = true;
      if (p.w?.drag) { p.w.drag('move', { x, y, dx, dy }); dirty = true; return true; }
      if (p.region && !p.scrolling && p.moved && Math.abs(y - p.y0) > Math.abs(x - p.x0)) { p.scrolling = true; if (p.w?.hold) p.w.hold(false); p.w = null; p.id = null; clearTimeout(p.timer); }
      if (p.scrolling) { const r = p.region; st.scrollOff.set(r.id, Math.max(0, Math.min(r.max, (st.scrollOff.get(r.id) ?? 0) - dy))); dirty = true; return true; }
      const was = p.inside; p.inside = p.w ? inside(p.w, x, y) : false;
      if (was !== p.inside) dirty = true;
      return true;
    }
    if (type === 'up' || type === 'cancel') {
      if (p?.two && p.two.pid === e.id) { p.two = null; p.w.pinch('up'); dirty = true; return true; }
      if (p?.two && p.pid === e.id) { p.pid = p.two.pid; p.x = p.two.x; p.y = p.two.y; p.two = null; p.w.pinch('up'); p.moved = true; dirty = true; return true; }
      if (!p || p.pid !== e.id) return false;
      clearTimeout(p.timer); st.press = null; dirty = true;
      if (p.w?.drag) { p.w.drag('up', { x, y, dx: 0, dy: 0 }); return true; }
      if (p.w?.hold) p.w.hold(false);
      if (type === 'up' && p.w && !p.longDone && !p.scrolling && inside(p.w, x, y)) {
        const long = p.right || (p.shift && p.w.long);
        fire(p.w, long ? 'long' : 'tap', { shift: p.shift });
      }
      return true;
    }
    return false;
  }
  function wheel(x, y, dy) {
    const r = regionAt(x, y); if (!r) return Boolean(at(x, y));
    st.scrollOff.set(r.id, Math.max(0, Math.min(r.max, (st.scrollOff.get(r.id) ?? 0) + dy))); dirty = true; return true;
  }

  // keys and pad: the focus moves to the nearest thing in that direction
  const navs = () => widgets.filter((w) => w.nav !== false && !w.drag);
  function ensureSeen(w) {
    const r = w?.scroll && regions.get(w.scroll); if (!r) return;
    const off = st.scrollOff.get(r.id) ?? 0;
    if (w.y < r.y) st.scrollOff.set(r.id, Math.max(0, off - (r.y - w.y) - 8));
    else if (w.y + w.h > r.y + r.h) st.scrollOff.set(r.id, Math.min(r.max, off + (w.y + w.h - r.y - r.h) + 8));
  }
  function nav(dx, dy) {
    st.focusVisible = true; dirty = true;
    const list = navs(); if (!list.length) return;
    const cur = list.find((w) => w.id === st.focus);
    if (!cur) { const f = list.find((w) => w.id === st.want) ?? list[0]; st.focus = f.id; ensureSeen(f); return; }
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
    let best = null, bs = Infinity;
    for (const w of list) {
      if (w === cur) continue;
      const x = w.x + w.w / 2 - cx, y = w.y + w.h / 2 - cy, along = x * dx + y * dy;
      if (along <= 2) continue;
      const across = Math.abs(dx ? y : x), s = along + across * 2.4;
      if (s < bs) { bs = s; best = w; }
    }
    if (best) { st.focus = best.id; ensureSeen(best); }
  }
  function ok(long = false) {
    const w = widgets.find((x) => x.id === st.focus);
    if (!w) { nav(0, 0); return false; }
    st.focusVisible = true; fire(w, long ? 'long' : 'tap'); return true;
  }
  function hold(down) { const w = widgets.find((x) => x.id === st.focus); if (w?.hold) { w.hold(down); return true; } return false; }

  return {
    canvas, g, ui, size, attach, detach, resize, draw, render, invalidate, ring, pointer, wheel, nav, ok, hold, takes,
    /** Whether a point is over a scrolled region (a wheel there scrolls it). */
    overScroll: (x, y) => Boolean(regionAt(x, y)),
    get focusVisible() { return st.focusVisible; },
    get renderer() { return renderer; }, get pressing() { return Boolean(st.press); },
    clearPress() { if (st.press) { clearTimeout(st.press.timer); if (st.press.w?.hold) st.press.w.hold(false); st.press = null; dirty = true; } },
    focusOn(id) { st.focus = id; dirty = true; },
    showFocus(on) { st.focusVisible = on; dirty = true; },
  };
}
