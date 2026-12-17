// The three cutouts in the world (design 5): each a piece of its own (scenes/liminar/attach.js) with a low collider at its feet, put where the
// system says (systems/liminar/promoters.js decides; this file only stands them up), the one in the hands drawn in front of the camera, and
// the card "PROMOÇÃO ENCERRADA" stuck on the register while a cutout stands at the counter. scenes/posto.js is not touched.
//
//   const R = createRecortesScene({ world, render }, hub, models, data);
//   R.place('caixa', x, z, ry)       stands it there (its collider follows)
//   R.show('caixa', bool)            in the world or not (in the rack under its tarp it is not drawn: the tarp is)
//   R.setSmile('caixa', k)           0, 1 or 2
//   R.box('caixa')                   its aim box (Box3), for the interaction that picks it up
//   R.hold('caixa' | null)           the one in the hands, in front of the camera
//   R.sign(bool)                     the card on the register
// Nothing here reads a clock or draws a random number.
import { CUTOUT_TYPES } from '../../models/liminar/recortes.js';
import { canvasTexture, paintSol, lift } from '../paint.js';

// the 3x5 letters the card needs (the scene's own font has only the keys of the pump panel)
const F = { P: '110101110100100', R: '110101110101101', O: '111101101101111', M: '101111111101101', C: '111100100100111', A: '010101111101101', E: '111100110100111', N: '101111111111101', D: '110101101101110' };
const font = (g, text, x, y, color) => { g.fillStyle = color; [...text].forEach((ch, i) => { const b = F[ch]; if (b) for (let q = 0; q < 15; q++) if (b[q] === '1') g.fillRect(x + i * 4 + (q % 3), y + ((q / 3) | 0), 1, 1); }); };

const R_FOOT = 0.17;      // half the side of a cutout's foot box (the strut reaches behind it)

export function createRecortesScene({ world, render }, hub, models, data) {
  const THREE = render.THREE;
  const T = data.textos || {};
  const cut = {};
  for (const tipo of CUTOUT_TYPES) {
    const c = models.cutout(tipo);
    // the foot: a movable solid (`vehicle`: the walkers go round it as it stands now, the nav's static graph never bakes it), and in the world's
    // list only while the board stands out of the rack (a hidden piece would leave a switched-off collider behind, which the first nav build reads)
    const col = { id: 'liminar-recorte-' + tipo, min: [0, 0, 0], max: [0, 0.9, 0], vehicle: true };
    const piece = hub.attach.add('recorte-' + tipo, { object3D: c.root }, { visible: false });
    cut[tipo] = { c, col, piece, foot: 'recorte-' + tipo + '-pe', box: new THREE.Box3(), x: 0, z: 0, ry: 0, solid: true };
  }
  const footOn = (k) => {
    const o = cut[k], want = o.piece.visible && o.solid, has = hub.attach.has(o.foot);
    if (want && !has) hub.attach.add(o.foot, { colliders: [o.col] });
    else if (!want && has) hub.attach.remove(o.foot);
  };
  const sync = (k) => {
    const o = cut[k], r = o.c.root;
    r.position.set(o.x, 0, o.z); r.rotation.y = o.ry; r.updateMatrixWorld(true);
    o.box.setFromObject(r).expandByScalar(0.04);
    const bx = R_FOOT + 0.08 * Math.abs(Math.cos(o.ry)), bz = R_FOOT + 0.08 * Math.abs(Math.sin(o.ry));
    o.col.min = [o.x - bx, 0, o.z - bz]; o.col.max = [o.x + bx, 0.9, o.z + bz];
    footOn(k);
  };

  // ---- the one in the hands: a second copy under the camera, held at the side, its edge toward the eye (it does not cover the view)
  const held = {};
  let holding = null;
  const handOf = (k) => {
    if (held[k]) return held[k];
    const h = models.cutout(k);
    h.root.position.set(0.56, -1.34, -0.7); h.root.rotation.set(0.03, 0.42, -0.06); h.root.scale.setScalar(0.92);
    h.root.visible = false; render.camera.add(h.root);
    return (held[k] = h);
  };

  // ---- the card on the register (only while a cutout stands at the counter): a pictogram of the sun crossed out, and the words
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32;
  const g = cv.getContext('2d');
  g.fillStyle = '#e9dfc8'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#b8432b'; g.fillRect(0, 0, 64, 3); g.fillRect(0, 29, 64, 3);
  const sun = document.createElement('canvas'); sun.width = sun.height = 20; paintSol(sun.getContext('2d'), 20, 0.2);
  g.drawImage(sun, 2, 6);
  g.strokeStyle = '#b8432b'; g.lineWidth = 2; g.beginPath(); g.moveTo(3, 25); g.lineTo(21, 7); g.stroke();
  font(g, 'PROMOCAO', 25, 9, '#2a1d14'); font(g, 'ENCERRADA', 25, 18, '#2a1d14');
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), lift(render.mat('#ffffff', { map: canvasTexture(render, cv) }), 1));
  card.name = 'promocao-encerrada';
  const cb = world.aimBox('caixa', 0);
  if (cb) {
    const c = cb.getCenter(new THREE.Vector3());
    card.position.set(c.x, cb.max.y + 0.07, c.z); card.rotation.set(-0.2, 0, 0);     // standing on the register, facing whoever attends (the +z side)
  } else card.position.set(13.9, 1.2, 9.0);
  const signPiece = hub.attach.add('promocao-encerrada', { object3D: card }, { visible: false });
  void T;

  return {
    types: CUTOUT_TYPES,
    place(k, x, z, ry, { solid = true } = {}) { const o = cut[k]; o.x = x; o.z = z; o.ry = ry; o.solid = solid; sync(k); },
    show(k, on) { const o = cut[k]; o.piece.show(on); if (on) models.want(); footOn(k); },
    shown: (k) => cut[k].piece.visible,
    where: (k) => ({ x: cut[k].x, z: cut[k].z, ry: cut[k].ry }),
    setSmile(k, level) { cut[k].c.setSmile(level); if (held[k]) held[k].setSmile(level); },
    smile: (k) => cut[k].c.level,
    box: (k) => cut[k].box,
    /** The point a cutout is looked at: its chest. */
    chest: (k, y = 1.25) => new THREE.Vector3(cut[k].x, y, cut[k].z),
    hold(k) {
      if (holding && held[holding]) held[holding].root.visible = false;
      holding = k || null;
      if (holding) { const h = handOf(holding); h.setSmile(cut[holding].c.level); h.root.visible = true; }
    },
    get holding() { return holding; },
    sign(on) { if (signPiece.visible !== Boolean(on)) signPiece.show(Boolean(on)); },
    get signShown() { return signPiece.visible; },
    reset() { for (const k of CUTOUT_TYPES) { cut[k].piece.show(false); footOn(k); } this.hold(null); this.sign(false); },
  };
}
