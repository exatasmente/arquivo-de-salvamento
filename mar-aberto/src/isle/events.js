// The sea's events drawn: the few shapes the rules describe (a bottle afloat, a derelict with a chest, a ship asking
// for help, a whale surfacing, a ghost ship), each a small group of kit meshes, shown only while its event is live and
// within the world's sight. Purely for the eye: the rules in src/world/events.js decide what is live; this only places
// the shape on the water and gives it a little life. Nothing here throws and nothing changes a rule.
//
//   const events = createEventsDrawing(world.T, world.kit, world.parts.sea, world.scene, { quality, seed });
//   events.update(list, boat, t);     // list: eventsNear/eventAt's events; boat: [x, z, h] the live boat
import { painted, M } from './foes-rig.js';

/** One shape per kind from the parts `painted` takes (geometry, past colour, day colour, matrix), sitting `y` over the water. */
function makeShape(T, kit, parts, y = 0) {
  const g = new T.Group();
  try {
    const geo = painted(kit, parts);
    const mesh = new T.Mesh(geo, kit.dual({ flat: true }));
    mesh.position.y = y;
    kit.outline(mesh); kit.shadow(mesh);
    g.add(mesh);
  } catch { /* a shape that fails to build draws nothing */ }
  g.visible = false;
  return g;
}

export function createEventsDrawing(T, kit, sea, scene, { quality = 'alta', seed = 0 } = {}) {
  const root = new T.Group(); root.name = 'events';
  scene.add(root);

  const K = {
    // a corked bottle bobbing on its side
    bottle: makeShape(T, kit, [
      [new T.CylinderGeometry(0.16, 0.16, 0.66, 8).rotateZ(Math.PI / 2), '#3a8f6f', '#2fb08a'],
      [new T.CylinderGeometry(0.07, 0.07, 0.12, 6).rotateZ(Math.PI / 2), '#8a6248', '#a5704f', M(T, 0, 0, 0.4)],
      [new T.CylinderGeometry(0.05, 0.05, 0.03, 6), '#e8d8a0', '#f4e8b0', M(T, 0, 0, 0.85)],
    ], 0.3),
    // a derelict: a low, tilted broken hull with a chest on it and a stub of mast
    wreck: makeShape(T, kit, [
      [new T.BoxGeometry(5.8, 2.0, 2.6), '#5a4a40', '#6c584a', M(T, 0, 0.3, 0, 0, 0, -0.08)],
      [new T.CylinderGeometry(0.1, 0.12, 2.4, 5), '#3a322c', '#453a33', M(T, -1.4, 1.7, 0.4, 0.16, 0, 0)],
      [new T.BoxGeometry(1.1, 0.7, 0.8), '#7a5a34', '#8f6c40', M(T, 1.3, 0.75, -0.5, 0, 0.3, 0)],
    ]),
    // a ship in distress: a hull under a raised staysail, a figure waving
    distress: makeShape(T, kit, [
      [new T.BoxGeometry(5.4, 1.5, 2.4), '#6a5a4c', '#7a6856', M(T, 0, 0.35, 0)],
      [new T.CylinderGeometry(0.1, 0.12, 4.6, 6), '#453a31', '#544233', M(T, 0, 3.6, -0.4)],
      [new T.BoxGeometry(2.6, 2.9, 0.08), '#ece8da', '#f4f0e4', M(T, 0, 3.1, 0.5, 0, -0.08, 0)],
      [new T.BoxGeometry(0.3, 0.8, 0.26), '#c8704a', '#d8805a', M(T, 0.6, 1.25, 0.7)],
    ]),
    // a whale: a broad back and a fluke, fins out either side
    whale: makeShape(T, kit, [
      [new T.BoxGeometry(6.4, 1.5, 2.2), '#36414f', '#444f60', M(T, 0, 0.15, 0)],
      [new T.BoxGeometry(1.6, 0.3, 2.4), '#36414f', '#444f60', M(T, -3.4, 0.9, 0, 0, 0, 0.2)],
      [new T.BoxGeometry(0.4, 1.2, 1.4), '#2f3946', '#3a4656', M(T, -2.4, -0.4, 1.2, 0.15, 0, 0)],
      [new T.BoxGeometry(0.4, 1.2, 1.4), '#2f3946', '#3a4656', M(T, -2.4, -0.4, -1.2, -0.15, 0, 0)],
    ]),
    // a ghost ship: a pale hull with bare masts and a cold light
    ghost: makeShape(T, kit, [
      [new T.BoxGeometry(6.0, 1.6, 2.5), '#cfe0ea', '#dceaf0', M(T, 0, 0.35, 0)],
      [new T.CylinderGeometry(0.08, 0.1, 4.8, 5), '#8fb0c0', '#a0c0cc', M(T, 0, 3.7, -0.4)],
      [new T.CylinderGeometry(0.07, 0.09, 3.4, 5), '#8fb0c0', '#a0c0cc', M(T, 1.4, 2.8, 1.1)],
    ]),
  };
  for (const g of Object.values(K)) root.add(g);

  // the far signal: seen across the water so one can sail toward the event (a spout of white, a small pale column)
  const far = makeShape(T, kit, [
    [new T.CylinderGeometry(0.6, 0.5, 3.4, 6), '#ffffff', '#eef6ff', M(T, 0, 2.0, 0)],
  ]);
  root.add(far);

  const glow = new T.PointLight('#9fd8ff', 0, 26, 1.6);
  glow.visible = false;
  root.add(glow);

  /** Puts `g` at (x, z) on the drawn water, bobbing gently. */
  function place(g, x, z, t, scale = 1, yaw = 0) {
    let y = 0;
    try { y = sea.surfaceAt(x, z, t); } catch { /* the stand-in has no surface */ }
    g.position.set(x, y + Math.sin(t * 1.3 + x * 0.11 + z * 0.05) * 0.06, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);
    g.visible = true;
  }

  /** Shows the live events (`eventsNear`/`eventAt` gave them) within sight: near ones whole, far ones as their signal. */
  function update(list, boat, t) {
    for (const g of [...Object.values(K), far]) g.visible = false;
    glow.visible = false;
    if (!Array.isArray(list)) return;
    const ev = list[0];
    if (!ev || !K[ev.kind]) return;
    const dx = Array.isArray(boat) && Number.isFinite(boat[0]) ? ev.x - boat[0] : 0;
    const dz = Array.isArray(boat) && Number.isFinite(boat[1]) ? ev.z - boat[1] : 0;
    const near = Math.hypot(dx, dz) <= 640;      // within the meet, the full thing; beyond it, its signal
    if (near) {
      place(K[ev.kind], ev.x, ev.z, t, 1, 0);
      if (ev.kind === 'ghost') { glow.visible = true; glow.position.set(ev.x, 4, ev.z); glow.intensity = 1.6; }
    } else {
      place(far, ev.x, ev.z, t, 0.9, 0);
      if (ev.kind === 'ghost') { glow.visible = true; glow.position.set(ev.x, 7, ev.z); glow.intensity = 0.9; }
    }
  }

  return { update, get group() { return root; } };
}
