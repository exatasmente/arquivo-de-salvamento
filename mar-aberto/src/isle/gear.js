// The things each activity happens at, in the world's look, each with named anchors for where things and words go:
// the pack laid open, the stash chest, a hold's crate, the purse, the journal, the builder's mallet, a recipe board
// behind a station, the plans table by the slip with its six wooden models, and the yard's winch.
//
// Every maker returns { object, rows, … }. `object` is a group at the origin; the person stands on its +z side and
// faces −z. Anchors are in the object's own frame (metres): put the object where it goes, and a thing at an anchor
// with object.localToWorld (or add it to `object`). A row is { pos (the first place's middle, on the surface), across
// (the step to the next place), n (how many places) }; a writing anchor is { pos (its middle), rot: [x, y, z]
// (the turn that lays a +z-facing plate from writing.js there), w, h }.
import { parts } from './places.js';

const P = {
  wood: ['#a8765a', '#c89a72'], woodL: ['#d8b48a', '#e8c49a'], woodD: ['#6e4a3a', '#8a6252'], iron: ['#3a3846', '#4a4c66'],
  leather: ['#8a5a3a', '#a46a44'], leatherD: ['#5e3c26', '#744a30'], canvas: ['#c8b890', '#dccca4'], cloth: ['#6a4a8a', '#7a5aa0'],
  brass: ['#c8a040', '#e0b850'], paper: ['#efe4c8', '#f8eedc'], red: ['#a83a2c', '#c04838'], hull: ['#3a4a7a', '#46588c'], slate: ['#3b4347', '#465056'],
  rope: ['#d8c8a0', '#efe6d0'], green: ['#4a6a4a', '#587a58'],
};
const row = (pos, across, n) => ({ pos, across, n });

export function createGear(kit, { items = null } = {}) {
  const T = kit.T;
  const piece = (B, name) => B.mesh(name, { flat: true });
  const pivot = (name, x, y, z) => { const g = new T.Group(); g.name = name; g.position.set(x, y, z); return g; };

  /** The pack laid open on the ground: a cloth before the bag, the lid standing open with the hand book's place. */
  function pack() {
    const B = parts(kit), object = new T.Group(); object.name = 'pack';
    // the cloth it is laid on, with a hem
    B.box(0.96, 0.012, 0.62, 0, 0, 0.06, P.canvas); B.box(0.98, 0.014, 0.03, 0, 0, 0.37, P.leather); B.box(0.98, 0.014, 0.03, 0, 0, -0.25, P.leather);
    // the bag at the back, its mouth open, straps
    B.box(0.5, 0.36, 0.22, 0, 0, -0.38, P.leather); B.box(0.52, 0.04, 0.24, 0, 0.34, -0.38, P.leatherD);
    for (const x of [-0.16, 0.16]) B.box(0.05, 0.38, 0.235, x, 0, -0.38, P.leatherD);
    B.box(0.18, 0.12, 0.05, 0, 0.1, -0.25, P.leatherD); B.box(0.04, 0.03, 0.06, 0, 0.16, -0.24, P.brass);
    // the lid, thrown back and leaning on the bag: its inside holds the little book
    const lid = parts(kit); lid.box(0.5, 0.02, 0.36, 0, 0, 0, P.leather); lid.box(0.44, 0.022, 0.3, 0, 0.002, 0, P.leatherD);
    const TH = 1.2, lidM = piece(lid, 'pack-lid'); lidM.position.set(0, 0.53, -0.52); lidM.rotation.x = TH;
    object.add(piece(B, 'pack-bag'), lidM);
    // the lid's inside faces the person (tipped back from upright); a plate laid there is turned by TH − 90°
    const nY = Math.cos(TH), nZ = Math.sin(TH);
    const book = { pos: [0, 0.53 + nY * 0.013, -0.52 + nZ * 0.013], rot: [TH - Math.PI / 2, 0, 0], w: 0.2, h: 0.27 };
    return {
      object, lid: lidM,
      rows: [0, 1, 2].map((r) => row([-0.36, 0.014, -0.12 + r * 0.16], [0.144, 0, 0], 6)),
      book, purse: { pos: [0.36, 0.014, 0.3] }, hand: { pos: [0, 0.014, 0.3] },
    };
  }

  /** The stash chest: `setOpen(k)` from shut (0) to open (1); its inside holds two rows of five. */
  function chest({ open = 0 } = {}) {
    const B = parts(kit), object = new T.Group(); object.name = 'chest';
    const w = 0.84, h = 0.42, d = 0.5;
    B.box(w, 0.04, d, 0, 0, 0, P.woodD);
    B.box(w, h - 0.04, 0.04, 0, 0.04, d / 2 - 0.02, P.wood); B.box(w, h - 0.04, 0.04, 0, 0.04, -d / 2 + 0.02, P.wood);
    B.box(0.04, h - 0.04, d - 0.08, w / 2 - 0.02, 0.04, 0, P.wood); B.box(0.04, h - 0.04, d - 0.08, -w / 2 + 0.02, 0.04, 0, P.wood);
    for (const x of [-0.3, 0.3]) { B.box(0.05, h + 0.005, 0.012, x, 0, d / 2 + 0.002, P.iron); B.box(0.05, h + 0.005, 0.012, x, 0, -d / 2 - 0.002, P.iron); }
    for (const x of [-0.28, 0.28]) B.box(0.1, 0.03, 0.04, x - Math.sign(x) * 0.0, h * 0.45, 0, P.iron);
    const body = piece(B, 'chest-body');
    // the lid on its hinge at the back's top
    const L = parts(kit);
    L.box(w + 0.02, 0.05, d + 0.02, 0, 0, d / 2, P.wood); L.box(w + 0.02, 0.06, 0.06, 0, 0.04, d / 2, P.woodD);
    for (const x of [-0.3, 0.3]) L.box(0.05, 0.11, d + 0.03, x, 0, d / 2, P.iron);
    L.box(0.07, 0.07, 0.02, 0, -0.04, d + 0.012, P.brass);
    const lid = piece(L, 'chest-lid');
    const hinge = pivot('chest-hinge', 0, h, -d / 2); hinge.add(lid);
    object.add(body, hinge);
    const api = {
      object, lid: hinge,
      rows: [0, 1].map((r) => row([-0.3, 0.045, -0.1 + r * 0.2], [0.15, 0, 0], 5)),
      /** Shut (0) to open (1): the lid swings back on its hinge. */
      setOpen(k) { api.open = Math.max(0, Math.min(1, k)); hinge.rotation.x = -api.open * 1.85; return api; },
      label: { pos: [0, 0.3, d / 2 + 0.012], rot: [0, 0, 0], w: 0.2, h: 0.13 },
    };
    return api.setOpen(open);
  }

  /** A crate of the hold: open topped, two rows of three inside, a tag's place on its front. */
  function crate() {
    const B = parts(kit), object = new T.Group(); object.name = 'crate';
    const w = 0.62, h = 0.44, d = 0.46;
    B.box(w, 0.03, d, 0, 0, 0, P.woodD);
    for (const [ww, dd, x, z] of [[w, 0.03, 0, d / 2 - 0.015], [w, 0.03, 0, -d / 2 + 0.015], [0.03, d, w / 2 - 0.015, 0], [0.03, d, -w / 2 + 0.015, 0]]) {
      for (let k = 0; k < 3; k++) B.box(ww, 0.12, dd, x, 0.03 + k * 0.14, z, k % 2 ? P.wood : P.woodL);
    }
    for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) B.box(0.05, h, 0.05, x, 0, z, P.woodD);
    object.add(piece(B, 'crate'));
    return { object, rows: [0, 1].map((r) => row([-0.18, 0.03, -0.1 + r * 0.2], [0.18, 0, 0], 3)), label: { pos: [0, 0.22, d / 2 + 0.02], rot: [0, 0, 0], w: 0.2, h: 0.13 } };
  }

  /** The purse: a pouch and its coins beside it, in stacks of ten one can count (`set(n)`). */
  function purse(n = 0) {
    const B = parts(kit), object = new T.Group(); object.name = 'purse';
    B.add(new T.IcosahedronGeometry(0.09, 1), B.m4(-0.16, 0.075, 0, 0, 0, 0, 1, 0.85, 0.9), P.leather);
    B.cyl(0.03, 0.05, 0.05, 8, -0.16, 0.13, 0, P.leather); B.add(new T.TorusGeometry(0.035, 0.008, 4, 10), B.m4(-0.16, 0.16, 0, 0, Math.PI / 2), P.leatherD);
    B.cyl(0.004, 0.004, 0.09, 3, -0.13, 0.12, 0.03, P.rope, 0.4, 0.8);
    B.cyl(0.13, 0.13, 0.008, 14, 0.07, 0, 0, P.cloth);
    object.add(piece(B, 'purse'));
    const coins = items ? items.item('coin') : null;
    if (coins) { coins.object.position.set(0.07, 0.008, 0); object.add(coins.object); }
    const api = {
      object, coins, n: 0,
      rows: [row([0.07 - 0.055, 0.008, -0.02], [0.037, 0, 0], 4)],
      tag: { pos: [0.07, 0.01, 0.16], rot: [-Math.PI / 2, 0, 0], w: 0.2, h: 0.13 },
      /** n coins: stacks of ten, as many as there are up to 120 (the game writes the sum on a tag past that). */
      set(k) { api.n = k; coins?.set(k); return api; },
    };
    return api.set(n);
  }

  /** The journal, open: two pages one lays a written('page') on (pages[0] the left, pages[1] the right). */
  function journal() {
    const B = parts(kit), object = new T.Group(); object.name = 'journal';
    const tilt = 0, pw = 0.32, ph = 0.42;  // lying open flat, so a page plate lies on it whole
    for (const s of [-1, 1]) {
      B.add(B.bevelBox(pw + 0.02, 0.012, ph + 0.03, 0.004), B.m4(s * (pw / 2 + 0.005), 0.006 + Math.sin(tilt) * pw / 2, 0, 0, 0, s * -tilt), P.red);
      B.add(B.bevelBox(pw - 0.01, 0.022, ph - 0.01, 0.003), B.m4(s * (pw / 2 + 0.002), 0.024 + Math.sin(tilt) * pw / 2, 0, 0, 0, s * -tilt), P.paper);
    }
    B.cyl(0.012, 0.012, ph + 0.02, 6, 0, 0.006 - (ph + 0.02) / 2, 0, P.red, Math.PI / 2, 0);
    B.box(0.012, 0.004, 0.2, 0.02, 0.04, ph / 2 + 0.06, P.brass);
    object.add(piece(B, 'journal'));
    const page = (s) => ({ pos: [s * (pw / 2 + 0.002), 0.036 + Math.sin(tilt) * pw / 2 + 0.001, 0], rot: [-Math.PI / 2, 0, s * -tilt], w: 0.3, h: 0.4 });
    return { object, pages: [page(-1), page(1)], rows: [] };
  }

  /** The builder's mallet: a handle and a head; the architecture's sample sits on the handle's end. */
  function mallet() {
    const B = parts(kit), object = new T.Group(); object.name = 'mallet';
    B.cyl(0.016, 0.02, 0.34, 7, 0, 0, 0, P.wood);
    B.cyl(0.05, 0.05, 0.16, 9, 0, 0.34 - 0.08 + 0.0, 0, P.woodD, 0, Math.PI / 2);
    for (const s of [-1, 1]) B.cyl(0.052, 0.052, 0.015, 9, s * 0.07, 0.34 - 0.0075, 0, P.iron, 0, Math.PI / 2);
    B.cyl(0.022, 0.022, 0.03, 7, 0, 0.0, 0, P.leatherD);
    object.add(piece(B, 'mallet'));
    return {
      object, rows: [],
      /** Where the sample of the architecture sits: on a peg at the handle's foot, about 6 cm across. */
      sample: { pos: [0, -0.035, 0], size: 0.06 },
      hold: { pos: [0.28, -0.3, -0.5], rot: [0.5, -0.2, 0.25] },
    };
  }

  /** A recipe board to stand behind a station: a framed board under a small roof, places for cards (3 × 2). */
  function recipeBoard({ cols = 3, rowsN = 2 } = {}) {
    const B = parts(kit), object = new T.Group(); object.name = 'recipe-board';
    const cw = 0.18, ch = 0.25, gx = 0.24, gy = 0.32, w = cols * gx + 0.12, h = rowsN * gy + 0.12, base = 0.75;
    for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) B.box(0.07, base + h + 0.2, 0.07, x, 0, -0.04, P.woodD);
    B.box(w, h, 0.04, 0, base, -0.04, P.wood); B.box(w + 0.04, 0.04, 0.07, 0, base - 0.02, -0.04, P.woodD); B.box(w + 0.04, 0.04, 0.07, 0, base + h, -0.04, P.woodD);
    for (const k of [-1, 1]) B.add(B.bevelBox(w + 0.25, 0.03, 0.26, 0.01), B.m4(0, base + h + 0.17, -0.04 + k * 0.1, 0, k * 0.45), P.woodD);
    object.add(piece(B, 'recipe-board'));
    const cards = [];
    for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) cards.push({ pos: [(c - (cols - 1) / 2) * gx, base + h - 0.06 - gy / 2 - r * gy + 0.01, -0.016], rot: [0, 0, 0], w: cw, h: ch });
    return { object, cards, rows: Array.from({ length: rowsN }, (_, r) => row(cards[r * cols].pos, [gx, 0, 0], cols)) };
  }

  /** The plans table by the slip: its six wooden models (hull, cabin, mast, wheel, engine, davit) and the slate's place. */
  function plansTable() {
    const B = parts(kit), object = new T.Group(); object.name = 'plans-table';
    const w = 1.5, d = 0.8, top = 0.86;
    B.box(w, 0.05, d, 0, top - 0.05, 0, P.woodL);
    for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) B.box(0.07, top - 0.05, 0.07, x, 0, z, P.woodD);
    B.box(w - 0.14, 0.04, 0.04, 0, 0.25, -d / 2 + 0.07, P.woodD);
    // a plan pinned on the table, under the models
    B.box(1.1, 0.004, 0.5, 0.0, top, 0.05, P.paper);
    for (let i = 0; i < 4; i++) B.box(0.9, 0.0045, 0.004, 0, top, -0.12 + i * 0.12, ['#8a9ac8', '#9aaad8']);
    // the slate's stand at the back
    B.box(0.06, 0.4, 0.04, -0.4, top, -d / 2 + 0.05, P.woodD); B.box(0.06, 0.4, 0.04, 0.4, top, -d / 2 + 0.05, P.woodD);
    object.add(piece(B, 'plans-table'));
    // the six models, each its own thing the hand can take
    const M = {
      hull(b) { b.add(new T.SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), b.m4(0, 0.07, 0, 0, 0, 0, 0.7, 1, 2.0), P.hull); b.box(0.1, 0.008, 0.28, 0, 0.066, 0, P.woodL); return 0.075; },
      cabin(b) { b.box(0.12, 0.08, 0.1, 0, 0, 0, P.woodL); b.add(b.bevelBox(0.14, 0.015, 0.12, 0.004), b.m4(0, 0.088, 0), P.woodD); b.box(0.03, 0.04, 0.004, 0, 0.02, 0.051, P.woodD); return 0.1; },
      mast(b) { b.cyl(0.008, 0.011, 0.22, 6, 0, 0, 0, P.wood); b.box(0.008, 0.008, 0.11, 0, 0.06, 0.05, P.wood); b.box(0.004, 0.14, 0.1, 0.004, 0.065, 0.05, ['#e8e0cc', '#f6f0e2']); b.box(0.06, 0.012, 0.06, 0, 0, 0, P.woodD); return 0.22; },
      wheel(b) { b.add(new T.TorusGeometry(0.055, 0.008, 5, 12), b.m4(0, 0.075, 0), P.wood); for (let k = 0; k < 4; k++) b.add(new T.CylinderGeometry(0.004, 0.004, 0.13, 4), b.m4(0, 0.075, 0, 0, 0, k * Math.PI / 4), P.woodD); b.box(0.03, 0.02, 0.03, 0, 0, 0, P.woodD); b.cyl(0.006, 0.006, 0.06, 4, 0, 0.0, 0, P.woodD); return 0.14; },
      engine(b) { b.cyl(0.045, 0.05, 0.1, 9, 0, 0, 0, P.iron); b.cyl(0.015, 0.015, 0.08, 6, 0.02, 0.1, 0.0, P.iron); b.box(0.12, 0.02, 0.08, 0, 0, 0, P.woodD); b.cyl(0.02, 0.02, 0.012, 8, -0.05, 0.05, 0, P.brass, 0, Math.PI / 2); return 0.18; },
      davit(b) { b.cyl(0.006, 0.007, 0.14, 5, 0, 0, 0, P.iron); b.add(new T.TorusGeometry(0.04, 0.006, 4, 8, Math.PI / 2), b.m4(0.04, 0.14, 0, 0, 0, Math.PI / 2), P.iron); b.cyl(0.002, 0.002, 0.05, 3, 0.08, 0.1, 0, P.rope); b.box(0.05, 0.015, 0.05, 0, 0, 0, P.woodD); return 0.18; },
    };
    const models = Object.keys(M).map((kind, i) => {
      const b = parts(kit), hgt = M[kind](b), mesh = piece(b, `model-${kind}`), g = new T.Group(); g.name = `model:${kind}`; g.add(mesh);
      const pos = [(i - 2.5) * 0.22, top + 0.006, 0.12];
      g.position.set(...pos); g.rotation.y = kind === 'hull' ? Math.PI / 2 : 0; object.add(g);
      return { kind, object: g, pos, height: hgt };
    });
    return {
      object, models,
      rows: [row(models[0].pos, [0.22, 0, 0], 6)],
      slate: { pos: [0, top + 0.27, -d / 2 + 0.075], rot: [-0.12, 0, 0], w: 0.5, h: 0.36 },
    };
  }

  /** The yard's winch: a frame, a drum with its cable and a crank; `turn(a)` turns them (a in radians of the crank). */
  function winch() {
    const B = parts(kit), object = new T.Group(); object.name = 'winch';
    for (const x of [-0.42, 0.42]) { B.box(0.1, 0.85, 0.5, x, 0, 0, P.woodD); }
    B.box(0.94, 0.1, 0.6, 0, 0, 0, P.wood); B.box(0.94, 0.08, 0.08, 0, 0.1, 0.25, P.woodD);
    object.add(piece(B, 'winch-frame'));
    const D = parts(kit);
    D.cyl(0.16, 0.16, 0.7, 12, 0, -0.35, 0, P.wood, 0, Math.PI / 2);
    for (const x of [-0.33, 0.33]) D.cyl(0.21, 0.21, 0.04, 12, x, -0.02, 0, P.iron, 0, Math.PI / 2);
    for (let k = 0; k < 5; k++) D.cyl(0.17, 0.17, 0.05, 12, -0.24 + k * 0.1, -0.025, 0, P.rope, 0, Math.PI / 2);
    const drum = pivot('winch-drum', 0, 0.62, 0); drum.add(piece(D, 'winch-drum'));
    const K = parts(kit);
    K.cyl(0.025, 0.025, 0.16, 6, 0.08, -0.08, 0, P.iron, 0, Math.PI / 2); K.box(0.04, 0.34, 0.04, 0.17, -0.3, 0, P.iron); K.cyl(0.025, 0.025, 0.16, 6, 0.25, -0.31 - 0.08, 0, P.woodL, 0, Math.PI / 2);
    const crank = pivot('winch-crank', 0.46, 0.62, 0); crank.add(piece(K, 'winch-crank'));
    object.add(drum, crank);
    const api = {
      object, rows: [], drum, crank,
      /** Where the hand takes the crank (in the object's frame, at turn 0) and the cable's lead off the drum. */
      handle: { pos: [0.79, 0.62 - 0.3, 0] }, lead: { pos: [0, 0.62, -0.17] },
      turn(a) { crank.rotation.x = a; drum.rotation.x = a / 4; api.angle = a; return api; },
    };
    return api.turn(0);
  }

  return { pack, chest, crate, purse, journal, mallet, recipeBoard, plansTable, winch };
}
