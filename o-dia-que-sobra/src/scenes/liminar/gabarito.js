// The iron rack of the promotion's cutouts, in the old storeroom (design 5.1): against the south wall, beside the crates, out of the middle of
// what the door's peephole shows (the seventh camera and its lamp stay in the clear). It enters the station from outside (scenes/liminar/attach.js),
// scenes/posto.js is not touched. From the night of the open storeroom (17) on it stands there, three tarps over three boards.
//
//   const g = createGabarito({ world, render }, hub, models, data);
//   g.show(true)                    the rack in the world (and the models of the new picture asked for)
//   g.slot('frentista')             { x, z, ry } where that board stands in the rack, facing the wall (ry: its front toward the wall)
//   g.setCovered('frentista', b)    the tarp over its slot, or fallen at the foot
//   g.box()                         the rack's aim box (Box3) for the interaction that gives a board back
// Nothing here reads a clock or draws a random number.
export function createGabarito({ world, render }, hub, models, data) {
  const THREE = render.THREE;
  const G = data.gabarito || { x: 22.25, z: 18.8, ry: Math.PI };
  const VAGA = data.vagas || { frentista: 0, caixa: 1, motorista: 2 };
  const rack = models.rack();
  const root = rack.root;
  root.position.set(G.x, 0, G.z); root.rotation.y = G.ry;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  // one low box for the feet (the boards stand inside it): the player walks round it, the sight passes over it (below 1 m, as kit.clear reads).
  // It is in the world's list only while the rack stands (from night 17): a hidden piece would leave a switched-off collider, which the nav's
  // first build reads as a wall.
  const col = { id: 'liminar-gabarito', min: [box.min.x, 0, box.min.z], max: [box.max.x, 0.95, box.max.z] };
  const piece = hub.attach.add('gabarito', { object3D: root }, { visible: false });
  const footOn = (on) => { const has = hub.attach.has('gabarito-pe'); if (on && !has) hub.attach.add('gabarito-pe', { colliders: [col] }); else if (!on && has) hub.attach.remove('gabarito-pe'); };
  const v = new THREE.Vector3();
  const api = {
    root, rack,
    get visible() { return piece.visible; },
    show(on) { piece.show(on); footOn(Boolean(on)); if (on) models.want(); },
    /** Where a board stands in its slot (world), and the yaw that turns its front to the wall. */
    slot(tipo) {
      const i = VAGA[tipo] ?? 0;
      v.set(rack.slotX(i), 0, 0).applyMatrix4(root.matrixWorld);
      return { x: v.x, z: v.z, ry: G.ry + Math.PI };
    },
    setCovered(tipo, covered) { rack.setSlot(VAGA[tipo] ?? 0, covered ? 'coberto' : 'vazio'); },
    covered: (tipo) => rack.slots[VAGA[tipo] ?? 0]?.state === 'coberto',
    box: () => box,
    center: () => new THREE.Vector3(G.x, 1.0, G.z),
  };
  return api;
}
