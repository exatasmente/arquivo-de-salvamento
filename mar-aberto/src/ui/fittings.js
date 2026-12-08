// The ship's fittings as things to use: the telegraph is pushed, the halyard hauled, the sheet cleated, the windlass
// turned, the falls let go, the firebox fed, the chart table read; the panel (or, on a ship without one, a stand at the
// binnacle) carries the world's dials, fed from the game's helm model (`readout()`).
//
//   const fit = createFittings({ T, world, scene, G, boat, clock, say, sound, readout, act });
//   fit.frame(eye) -> entries for the focus (kind 'fitting', `target` the fitting's id)

export function createFittings(c) {
  const { T, G } = c;
  // The world's dials, when it has them: the panel's instruments. At BUILD's `panel` fitting each sits at its face;
  // a ship without one carries them on a small stand at the binnacle, turned to the eye.
  const KINDS = ['compass', 'wind', 'speed', 'depth', 'rudder', 'fuel', 'sails', 'anchor', 'glass'];
  let dials = null;
  function dialsOf(faces) {
    if (typeof c.world.dial !== 'function') return null;
    const key = faces ? faces.map((f) => `${f.kind}@${f.pos}`).join('|') : 'stand';
    if (dials && dials.key === key) return dials;
    if (dials) c.scene.remove(dials.group);
    const group = new T.Group(), made = {}, at = {};
    if (faces) {
      for (const f of faces) {
        if (f.kind === 'telegraph') continue;   // the telegraph's lever is the fitting's own (worn below)
        let d = null; try { d = c.world.dial(f.kind, { radius: f.r ?? 0.08 }); } catch { d = null; }
        if (!d) continue; group.add(d.object); made[f.kind] = d; at[f.kind] = f;
      }
    } else {
      KINDS.forEach((k, i) => {
        let d = null; try { d = c.world.dial(k, { radius: 0.1 }); } catch { d = null; }
        if (!d) return; const row = i < 5 ? 0 : 1, col = row ? i - 5 : i, n = row ? 4 : 5;
        d.object.position.set((col - (n - 1) / 2) * 0.25, row ? -0.25 : 0, 0); group.add(d.object); made[k] = d;
      });
    }
    group.visible = false; c.scene.add(group); dials = { group, made, at, key, faces: Boolean(faces) }; return dials;
  }
  let glassAt = 0;
  function feed(D, v) {
    const m = D.made;
    m.compass?.set(v.h); m.wind?.set({ from: v.wind.rel, noGo: v.wind.noGo }); m.speed?.set(v.kn); m.depth?.set({ under: v.depth, draft: 0 });
    m.rudder?.set(v.rudder); m.fuel?.set({ left: v.fuelLeft, sacks: v.coal }); m.sails?.set({ set: v.sail, sheet: v.sheet, side: v.side }); m.anchor?.set(v.anchored);
    if (m.glass && performance.now() - glassAt > 2000) { glassAt = performance.now(); try { m.glass.set(); } catch { /* none */ } }
  }

  // What is pressed shows on the thing: the telegraph's lever, the hauled and turned handles.
  const shown = new Map();
  function worn(f, w, b) {
    let o = shown.get(f.id);
    if (!o) {
      let made = null;
      try { made = f.kind === 'telegraph' ? c.world.lever?.({ steps: c.thrWords() }) : ['halyard', 'sheet', 'falls', 'windlass'].includes(f.kind) ? c.world.handle?.(f.kind) : null; } catch { made = null; }
      if (!made) { shown.set(f.id, { none: true }); return null; }
      c.scene.add(made.object); o = { made, kind: f.kind }; shown.set(f.id, o);
    }
    if (o.none) return null;
    const ob = o.made.object; ob.position.set(w[0], w[1], w[2]); ob.rotation.set(0, (b.h ?? 0) + (f.yaw ?? 0), 0);
    // the telegraph stands right before the wheel's eye: hidden for whoever steers (its copy is on the screen's panel)
    ob.visible = !(f.kind === 'telegraph' && G.helm && !G.outside);
    const v = f.kind === 'telegraph' ? G.thr : f.kind === 'halyard' ? (G.boat.sail ?? G.sail ?? 0) : f.kind === 'sheet' ? (G.manual ? G.sheetV : 0.5) : f.kind === 'falls' ? (G.state.dinghy.on === 'boat' ? 0 : 1) : (G.state.boat.under ? 1 : 0);
    o.made.set(v);
    return o;
  }
  let lying = null, lyingAt = 0;
  function hideWorn() { if (lying) lying.object.visible = false; for (const o of shown.values()) if (!o.none) o.made.object.visible = false; }

  function list() {
    const b = c.boat();
    if (!b || !G.aboard || G.inDin || G.swim || G.state?.slip) return [];
    return (b.fittings ?? b.ship?.fittings ?? []).map((f) => ({ f, w: b.toWorld(f.pos) }));
  }

  function frame(eye) {
    const out = [], fs = list();
    if (dials) dials.group.visible = false; hideWorn();
    for (const { f, w } of fs) {
      if (c.boat()) worn(f, w, c.G.boat);
      const near = Math.hypot(w[0] - c.me.pos[0], w[2] - c.me.pos[2]);
      if (near > 6 || Math.abs(w[1] - (c.me.pos[1] + 0.9)) > 3) continue;
      const rad = Math.max(0.35, Math.max(f.box?.[0] ?? 0.3, f.box?.[2] ?? 0.3) + 0.15), base = { id: `fit:${f.id}`, kind: 'fitting', at: w, radius: rad, reach: 3.6, target: { boat: f.id } };
      const st = G.state.boat, sail = G.sail ?? 0;
      switch (f.kind) {
        case 'panel': {
          const v = c.readout(), D = v ? dialsOf(f.faces ?? []) : null;
          if (D) {
            feed(D, v);
            for (const [k, d] of Object.entries(D.made)) { const fc = D.at[k], p = c.boat().toWorld(fc.pos); d.object.position.set(p[0] - w[0], p[1] - w[1], p[2] - w[2]); d.object.rotation.set(0, (c.G.boat.h ?? 0) + (fc.yaw ?? 0), 0); }
            D.group.position.set(w[0], w[1], w[2]); D.group.rotation.set(0, 0, 0); D.group.visible = true;
          }
          break;
        }
        case 'binnacle': {
          if (fs.some((x) => x.f.kind === 'panel')) break;
          const v = c.readout(), dx = eye[0] - w[0], dz = eye[2] - w[2], D = v ? dialsOf(null) : null;
          if (D) { feed(D, v); D.group.position.set(w[0], w[1] + 1.05, w[2]); D.group.rotation.set(0, Math.atan2(dx, dz), 0); D.group.visible = true; }
          out.push({ ...base, word: `bitácula · piloto de vento ${G.vane != null ? 'ligado' : 'desligado'}`, verb2: 'centrar o leme', act: () => c.act.vane(), act2: () => c.act.center() });
          break;
        }
        case 'telegraph': out.push({ ...base, word: `telégrafo · mais força`, verb2: 'menos força', act: () => c.act.throttle(1), act2: () => c.act.throttle(-1) }); break;
        case 'halyard': { const n = Number(String(f.id).split(':')[1] ?? 0) + 1; out.push({ ...base, word: `vela ${n} · ${sail > 0.5 ? 'arriar' : 'içar'}`, act: () => c.act.sail(sail > 0.5 ? 0 : 1) }); break; }
        case 'sheet': out.push({ ...base, word: G.manual ? 'escota · caçar' : 'escota · pegar na mão', verb2: G.manual ? 'folgar' : null, act: () => c.act.sheet(-1), act2: () => c.act.sheet(1) }); break;
        case 'windlass': out.push({ ...base, word: `molinete · ${st.under ? 'lançar a âncora' : 'içar a âncora'}`, act: () => c.act.anchor() }); break;
        case 'falls': out.push({ ...base, word: `talha · ${G.state.dinghy.on === 'boat' ? 'baixar o bote' : 'içar o bote'}`, act: () => c.act.dinghy() }); break;
        case 'firebox': out.push({ ...base, word: `fornalha · jogar carvão (${c.coal()})`, act: () => c.act.fuel() }); break;
        case 'chartTable': {
          if (typeof c.world.chart === 'function') {
            try {
              if (!lying) { lying = c.world.chart(c.chartSpec(), { w: 0.5, h: 0.5 }); lying.object.rotation.order = 'YXZ'; c.scene.add(lying.object); }
              if (performance.now() - lyingAt > 1000) { lyingAt = performance.now(); lying.update(c.chartSpec()); }
              lying.object.position.set(w[0], w[1] + 0.03, w[2]); lying.object.rotation.set(-Math.PI / 2, (c.G.boat.h ?? 0) + (f.yaw ?? 0), 0); lying.object.visible = true;
            } catch { /* none */ }
          }
          out.push({ ...base, word: 'mesa de cartas · abrir a carta', act: () => c.act.chart() }); break; }
        default: break;
      }
    }
    return out;
  }
  return { frame };
}
