// Where the new pieces enter the station without touching scenes/posto.js: a group under `world.group`, and the three lists the rest of the game
// already reads (`world.colliders`, `world.lights`, `world.interactables`, the very arrays of the scene), plus the scene's own handles
// (`displace`, `stickers`, `props`, `breakers`) passed through.
//
//   const att = createAttach(world, render, { onNav });
//   const h = att.add('gabarito', {
//     object3D,                    // optional: a THREE object, put in the pieces' group (and shown or hidden with the piece)
//     colliders: [{ min, max, id }],   // optional: solid boxes (same shape as the scene's: `enabled` false takes them away)
//     lights: [{ id, area, kind, pos, color, range, on, level }],   // optional: same shape as the scene's lights
//     interactables: [{ id, kind, object3D, anchor }],              // optional
//     update(t, dt) {},            // optional: called every frame while the piece is shown
//     dispose() {},                // optional
//   }, { visible: true });
//   h.enable(collider, false, { nav: true });   // one collider of a variant, then nav.rebuild()
//   h.show(false);                 // hides the object, takes the colliders away (`enabled`) and puts the lights out; nav.rebuild() if the walls changed
//   att.remove('gabarito');        // takes everything out again (the colliders, lights and interactables leave the shared lists)
//
// Colliders and lights of a piece keep their ids; a collider is tagged `liminar: <piece>` so that nothing else mistakes it for the scene's own.
// A piece that changes where the walls are (the shop that stretches, part 5) calls `att.rebuildNav()` after switching its colliders: the nav graph is
// built once (nav.js) and is rebuilt only by `nav.rebuild()`; the callers are told through `opts.onNav`.
// Nothing here reads a clock or draws a random number.
export function createAttach(world, render, { onNav = null } = {}) {
  const THREE = render.THREE;
  const group = new THREE.Group(); group.name = 'liminar';
  world.group.add(group);
  const pieces = new Map();       // id -> { id, parts, visible, handle }
  const drop = (list, items) => { for (const it of items) { const i = list.indexOf(it); if (i >= 0) list.splice(i, 1); } };

  function apply(p) {
    const on = p.visible;
    if (p.parts.object3D) p.parts.object3D.visible = on;
    for (const c of p.parts.colliders || []) c.enabled = on && c.__want !== false;
    for (const l of p.parts.lights || []) l.on = on && l.__want !== false;
  }
  function add(id, parts = {}, { visible = true } = {}) {
    if (pieces.has(id)) remove(id);
    const p = { id, parts, visible, handle: null };
    if (parts.object3D) group.add(parts.object3D);
    for (const c of parts.colliders || []) { c.liminar = id; c.__want = c.enabled !== false; world.colliders.push(c); }
    for (const l of parts.lights || []) { l.liminar = id; l.__want = l.on !== false; world.lights.push(l); }
    for (const it of parts.interactables || []) { it.liminar = id; world.interactables.push(it); }
    p.handle = {
      id,
      get visible() { return p.visible; },
      show(v, { nav = false } = {}) { p.visible = Boolean(v); apply(p); if (nav) rebuildNav(); },
      /** One collider of this piece on or off by itself (a variant of the plan); it stays off while the whole piece is hidden. Ask for the nav with `{ nav: true }` (or `att.rebuildNav()` after several). */
      enable(c, v, { nav = false } = {}) { c.__want = Boolean(v); apply(p); if (nav) rebuildNav(); },
      colliders: parts.colliders || [],
    };
    apply(p);
    pieces.set(id, p);
    return p.handle;
  }
  function remove(id) {
    const p = pieces.get(id); if (!p) return false;
    if (p.parts.object3D) group.remove(p.parts.object3D);
    drop(world.colliders, p.parts.colliders || []); drop(world.lights, p.parts.lights || []); drop(world.interactables, p.parts.interactables || []);
    p.parts.dispose?.();
    pieces.delete(id);
    return true;
  }
  function rebuildNav() { onNav?.(); }
  return {
    group, add, remove, rebuildNav,
    has: (id) => pieces.has(id), get: (id) => pieces.get(id)?.handle || null, ids: () => [...pieces.keys()],
    /** The scene's own handles, for the pieces that dress the station (the shelves, the stickers, the loose objects, the props, the board). */
    get posto() { return world.posto; },
    displace: (id, offset, ry) => world.posto.displace(id, offset, ry),
    stickers: () => world.posto.stickers, props: () => world.posto.props,
    update(t, dt) { for (const p of pieces.values()) if (p.visible) p.parts.update?.(t, dt); },
    dispose() { for (const id of [...pieces.keys()]) remove(id); world.group.remove(group); },
    describe() { return [...pieces.values()].map((p) => ({ id: p.id, visivel: p.visible, colisores: (p.parts.colliders || []).length, luzes: (p.parts.lights || []).length })); },
  };
}
