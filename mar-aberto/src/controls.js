// Every way to play, folded into one stream of intent: keyboard + mouse, gamepad and touch. The game gives it a
// `mode` ('walk' or 'panel') and listens to emit(name, down, arg). Walking: use, verb2, build, style, chart, manual,
// lift, primary, secondary, wave, pause, bag... A screen ('panel'): nav(dx, dy), ok, alt (the long press), back,
// tab, chart. Movement is read with poll(), which also fills `hands` for the helm (rudder, sail, oars, sheet).
//
// What the screen system draws takes the pointer first (`c.ui`: { takes(x, y), pointer(type, e), wheel(x, y, dy) }):
// in a screen every pointer goes to it, with the mouse free (the lock is let go); while playing, a touch on a drawn
// button goes to it, and anything else is the left thumb's ring, the look, a tap or a long press on the world.
import { createPad, createLook, radial, axial, typing } from '../vendor/engine/input.js';

export function createControls({ canvas, emit }) {
  const look = createLook({ mouse: 0.0022, touch: 0.0058 });
  const pad = createPad();
  const c = { mode: 'off', viewOk: false, pinchOk: false, look, device: 'keyboard', helmMode: false, atWheel: false, buildMode: false, hands: { rudder: 0, sail: 0, oars: 0, sheet: 0 }, flying: null, fly: { bank: 0, pitch: 0, thr: 0, keysBank: 0, keysPitch: 0, stick: false }, sens: 1, ui: null, hold: { sail: 0 } };
  const keys = new Set();
  const touch = { x: 0, y: 0, id: null, ox: 0, oy: 0, lookId: null, lx: 0, ly: 0 };
  const dev = (d) => { if (c.device !== d) { c.device = d; document.body.dataset.device = d; } document.body.classList.toggle('touch', d === 'touch'); };
  try { if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) dev('touch'); } catch { /* no media queries */ }
  const walking = () => c.mode === 'walk';
  const panel = () => c.mode === 'panel';

  // Keyboard
  const NAV = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
  addEventListener('keydown', (e) => {
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    dev('keyboard');
    if (panel()) {
      if (NAV[e.code]) { e.preventDefault(); emit('nav', true, NAV[e.code]); return; }
      if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) emit('back', true); return; }
      if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) emit('tab', true); return; }
      if (e.code === 'KeyM' && !e.repeat) { emit('chart', true); return; }
      if (e.code === 'KeyQ' && !e.repeat) { emit('alt', true); return; }
      if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') && !e.repeat) { e.preventDefault(); emit(e.shiftKey ? 'alt' : 'ok', true); return; }
      return;
    }
    if (!walking()) return;
    if (e.code === 'Escape' && !e.repeat) { emit('pause', true); return; }
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (e.code === 'KeyQ' && !e.repeat && !c.helmMode && !e.shiftKey) emit('verb2', true);
    keys.add(e.code);
    if (e.repeat) return;
    if (c.flying) {
      // in the air: A D / W S (or the arrows) are the wing's bank and pitch, R F the motor; L lets go or folds
      const h = { KeyL: 'wings', KeyG: 'wave', KeyM: 'chart', KeyI: 'bag', Tab: 'bag', KeyT: 'view' }[e.code];
      if (h) emit(h, true);
      return;
    }
    if (c.atWheel) {
      // at the wheel every key does one thing of the ship (A/D rudder and W/S sails are read in poll); Q lifts off
      // or sets down, when the ship is fitted with its envelope
      const h = { KeyE: 'use', KeyX: 'center', KeyH: 'hold', KeyZ: 'sheetOn', KeyC: 'sheetOn', KeyV: 'manual', KeyR: 'thrUp', KeyF: 'thrDown', KeyJ: 'anchor', KeyP: 'vane', KeyM: 'chart', KeyI: 'bag', Tab: 'bag', KeyG: 'wave', KeyT: 'view', KeyL: 'wings', KeyY: 'weapon', KeyU: 'eat', Digit1: 'mend', Digit2: 'flare', KeyQ: 'air' }[e.code];
      if (h) emit(h, true);
      return;
    }
    if (e.code === 'KeyT' && c.viewOk) { emit('view', true); return; }
    const act = { KeyE: 'use', KeyH: 'use', KeyB: 'build', KeyT: 'style', KeyM: 'chart', KeyI: 'bag', Tab: 'bag', KeyP: 'vane', KeyK: 'dinghy', KeyC: 'swim', KeyZ: 'thrUp', KeyV: 'thrDown', KeyJ: 'anchor', KeyF: 'manual', KeyG: 'wave', KeyN: 'log', KeyR: 'turn', KeyX: 'secondary', Space: 'primary', Enter: 'primary', KeyL: 'wings', KeyY: 'weapon', KeyU: 'eat', Digit1: 'mend', Digit2: 'flare' }[e.code];
    if (act) emit(act, true);
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (walking() && (e.code === 'KeyE' || e.code === 'KeyH')) emit('use', false);
  });
  addEventListener('blur', () => { keys.clear(); emit('use', false); });

  // Mouse: playing, the pointer is locked and moves the look; in a screen it is free and points.
  const locked = () => document.pointerLockElement === canvas;
  c.lock = (on) => {
    try {
      if (on && !locked() && c.device !== 'touch') { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); }
      if (!on && locked()) document.exitPointerLock?.();
    } catch { /* a browser that refuses */ }
  };
  addEventListener('mousemove', (e) => { if (locked() && walking()) { dev('keyboard'); look.mouse(e.movementX * c.sens, e.movementY * c.sens); } });
  document.addEventListener('pointerlockchange', () => { if (!locked() && walking()) emit('pause', true, 'lock'); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    if (!e.deltaY) return;
    e.preventDefault();
    if (panel() || !locked()) { c.ui?.wheel(e.clientX, e.clientY, e.deltaY); return; }
    if (walking() && (c.viewOk || c.flying)) { emit('zoom', true, e.deltaY > 0 ? 1.12 : 1 / 1.12); return; }
    if (walking()) emit('lift', true, e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  // Pointers (mouse and touch). The left thumb's stick sits where it lands (it is the tiller at the helm); a drag on
  // the right half looks; a short tap with little travel is a tap on whatever is under it; a long press there is the
  // second verb.
  const R = 52;
  const taps = new Map(), owned = new Set();
  let pinch = null;
  c.thumb = () => (touch.id !== null ? { x: touch.ox, y: touch.oy, dx: touch.x * R, dy: touch.y * R } : null);
  const pe = (e) => ({ id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', button: e.button, shift: e.shiftKey });
  canvas.addEventListener('pointerdown', (e) => {
    const mouse = e.pointerType === 'mouse';
    dev(mouse ? 'keyboard' : 'touch');
    if (c.ui && (panel() || (!locked() && c.ui.takes(e.clientX, e.clientY)))) {
      if (c.ui.pointer('down', pe(e))) { owned.add(e.pointerId); try { canvas.setPointerCapture(e.pointerId); } catch { /* none */ } e.preventDefault(); return; }
      if (panel()) return;
    }
    if (mouse) {
      if (!walking()) return;
      if (!locked()) { c.lock(true); return; }
      if (e.button === 0) emit('primary', true);
      if (e.button === 2) emit('secondary', true);
      return;
    }
    if (!walking()) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* none */ }
    const rec = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), far: false, done: false, timer: null };
    taps.set(e.pointerId, rec);
    // two fingers put down together on the sea, with the view from outside: a pinch (the distance), not a thumb and a look
    if (c.pinchOk && taps.size === 2 && !pinch) {
      const [ia, ib] = [...taps.keys()], ra = taps.get(ia), rb = taps.get(ib);
      if (Math.abs(ra.t0 - rb.t0) < 350) {
        pinch = { a: ia, b: ib, d: Math.max(20, Math.hypot(ra.x - rb.x, ra.y - rb.y)) };
        for (const r of [ra, rb]) { r.far = true; r.done = true; clearTimeout(r.timer); }
        touch.id = null; touch.lookId = null; touch.x = touch.y = 0;
        return;
      }
    }
    if (e.clientX < innerWidth * 0.5 && touch.id === null) {
      touch.id = e.pointerId; touch.ox = e.clientX; touch.oy = e.clientY; touch.x = touch.y = 0;
    } else if (touch.lookId === null) {
      touch.lookId = e.pointerId; touch.lx = e.clientX; touch.ly = e.clientY;
      rec.timer = setTimeout(() => { if (!rec.far && !rec.done && walking()) { rec.done = true; emit('press2', true, [rec.x0, rec.y0]); } }, 520);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (owned.has(e.pointerId)) { c.ui?.pointer('move', pe(e)); return; }
    if (e.pointerType === 'mouse') { if (!locked()) c.ui?.pointer('move', pe(e)); return; }
    const rec = taps.get(e.pointerId);
    if (rec) { rec.x = e.clientX; rec.y = e.clientY; }
    if (rec && Math.hypot(e.clientX - rec.x0, e.clientY - rec.y0) > 12) rec.far = true;
    if (pinch && (e.pointerId === pinch.a || e.pointerId === pinch.b)) {
      const ra = taps.get(pinch.a), rb = taps.get(pinch.b);
      if (ra && rb) { const d = Math.max(20, Math.hypot(ra.x - rb.x, ra.y - rb.y)); if (Math.abs(d - pinch.d) > 2) { emit('zoom', true, pinch.d / d); pinch.d = d; } }
      return;
    }
    if (e.pointerId === touch.id) {
      let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy; const m = Math.hypot(dx, dy);
      if (m > R) { dx = dx / m * R; dy = dy / m * R; }
      touch.x = dx / R; touch.y = dy / R;
    } else if (e.pointerId === touch.lookId) {
      look.touch((e.clientX - touch.lx) * c.sens, (e.clientY - touch.ly) * c.sens); touch.lx = e.clientX; touch.ly = e.clientY;
    }
  });
  const end = (e) => {
    if (owned.has(e.pointerId)) { owned.delete(e.pointerId); c.ui?.pointer(e.type === 'pointerup' ? 'up' : 'cancel', pe(e)); return; }
    if (pinch && (e.pointerId === pinch.a || e.pointerId === pinch.b)) pinch = null;
    const rec = taps.get(e.pointerId);
    if (rec) {
      clearTimeout(rec.timer); taps.delete(e.pointerId);
      if (e.type === 'pointerup' && !rec.far && !rec.done && performance.now() - rec.t0 < 320 && walking()) emit('tap', true, [e.clientX, e.clientY]);
    }
    if (e.pointerId === touch.id) { touch.id = null; touch.x = touch.y = 0; }
    if (e.pointerId === touch.lookId) touch.lookId = null;
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  c.releaseTouch = () => { pinch = null; touch.id = null; touch.lookId = null; touch.x = touch.y = 0; for (const t of taps.values()) clearTimeout(t.timer); taps.clear(); };

  c.wheelDelta = 0;
  /** What the drawn wheel was turned by since the last call (a fraction of the whole swing). */
  c.takeWheel = () => { const d = c.wheelDelta; c.wheelDelta = 0; return d; };

  /** Once per step: the walking vector [mx, mz] (right, back); fills `hands`; reads the gamepad's buttons. */
  c.poll = () => {
    const p = pad.read();
    if (panel()) {
      if (p) {
        dev('gamepad');
        if (p.nav) emit('nav', true, [p.nav.dx, p.nav.dy]);
        for (const [i, dx, dy] of [[14, -1, 0], [15, 1, 0], [12, 0, -1], [13, 0, 1]]) if (p.down[i]) emit('nav', true, [dx, dy]);
        if (p.down[0]) emit('ok', true);
        if (p.down[2]) emit('alt', true);
        if (p.down[1] || p.down[9]) emit('back', true);
        if (p.down[3]) emit('tab', true);
        if (p.down[8]) emit('chart', true);
      }
      return [0, 0];
    }
    if (!walking()) return [0, 0];
    if (c.flying) return pollFlight(p);
    let mx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    let mz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
    // At the helm the arrow keys row, so they do not also look.
    if (!c.helmMode) look.keys((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0));
    let oars = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0), sheet = c.atWheel ? (keys.has('KeyZ') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0) : 0;
    let tx = 0, txy = 0;
    if (touch.id !== null) {
      const [x, y] = radial(touch.x, touch.y, 0.15);
      if (x || y) { mx = x; mz = y; tx = x; if (c.helmMode) txy = y; }
    }
    oars -= txy;   // seated at the oars the thumb's up and down rows
    let sail = -mz + c.hold.sail;
    if (touch.id !== null && c.device === 'touch') sail = c.hold.sail;   // the thumb steers; the drawn buttons hoist
    if (p) {
      const [sx, sy] = radial(p.axes[0], p.axes[1]);
      if (sx || sy) { mx = sx; mz = sy; dev('gamepad'); sail = -sy; }
      const rx = axial(p.axes[2]), ry = axial(p.axes[3]);
      if (rx || ry) dev('gamepad');
      look.stick(rx * c.sens, ry * c.sens);
      if (p.down[0]) emit('use', true);
      if (p.up[0]) emit('use', false);
      if (p.down[2]) emit('verb2', true);
      if (p.down[1]) emit('center', true);
      if (p.down[10]) emit('anchor', true);
      if (p.down[4] && !c.helmMode) emit('dinghy', true);
      if (p.down[11]) emit('vane', true);
      if (p.down[14] && !c.helmMode) emit('swim', true);
      if (c.viewOk && p.down[15]) emit('view', true);
      if (c.viewOk && p.down[14]) emit('zoom', true, 'step');
      if (c.helmMode && p.down[12]) emit('thrUp', true);
      if (c.helmMode && p.down[13]) emit('thrDown', true);
      if (p.down[3]) emit(c.buildMode || c.shipMode ? 'style' : 'bag', true);
      if (p.down[5] && !c.helmMode) emit('build', true);
      if (p.down[8]) emit('chart', true);
      if (p.down[6] && !c.helmMode) emit('secondary', true);
      if (p.down[7] && !c.helmMode) emit('primary', true);
      if (p.down[9]) emit('pause', true);
      if (p.down[12] && !c.helmMode) emit('lift', true, 1);
      if (p.down[13] && !c.helmMode) { if (c.buildMode) emit('lift', true, -1); else emit('bag', true); }
      if (c.helmMode) { oars += (p.held[7] ? 1 : 0) - (p.held[6] ? 1 : 0); sheet += (p.held[4] ? 1 : 0) - (p.held[5] ? 1 : 0); }
      if (p.any) dev('gamepad');
    }
    const cl = (v) => Math.max(-1, Math.min(1, v));
    c.hands = { rudder: cl(c.device === 'touch' && touch.id !== null ? tx : mx), sail: cl(sail), oars: cl(oars), sheet: cl(sheet) };
    return [mx, mz];
  };
  /** The wing's hands: bank and pitch from the keys, the thumb's ring or the pad's stick; the motor's rate from R F or the triggers. */
  function pollFlight(p) {
    const f = c.fly, k = (n) => (keys.has(n) ? 1 : 0);
    f.keysBank = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft'); f.keysPitch = k('KeyW') - k('KeyS') + k('ArrowUp') - k('ArrowDown');
    let bank = f.keysBank, pitch = f.keysPitch, thr = k('KeyR') - k('KeyF'); f.stick = false;
    if (touch.id !== null) { const [x, y] = radial(touch.x, touch.y, 0.12); if (x || y) { bank = x; pitch = -y; f.stick = true; } }
    if (p) {
      const [sx, sy] = radial(p.axes[0], p.axes[1]);
      if (sx || sy) { bank = sx; pitch = -sy; dev('gamepad'); f.stick = true; }
      const rx = axial(p.axes[2]), ry = axial(p.axes[3]);
      if (rx || ry) dev('gamepad');
      thr += (p.held[7] ? 1 : 0) - (p.held[6] ? 1 : 0);
      if (p.down[1]) emit('wings', true);
      if (p.down[3]) emit('bag', true);
      if (p.down[8]) emit('chart', true);
      if (p.down[9]) emit('pause', true);
      if (p.down[12]) emit('thrStep', true, 0.25);
      if (p.down[13]) emit('thrStep', true, -0.25);
      if (p.down[2]) emit('wave', true);
      if (p.any) dev('gamepad');
    }
    f.bank = Math.max(-1, Math.min(1, bank)); f.pitch = Math.max(-1, Math.min(1, pitch)); f.thr = Math.max(-1, Math.min(1, thr));
    return [0, 0];
  }
  c.clear = () => { keys.clear(); c.releaseTouch(); };
  return c;
}
