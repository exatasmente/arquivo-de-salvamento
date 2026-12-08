// The things one holds: a small model for every key of ITEMS (craft.js), about a hand's width (0.15 m), drawn with
// the kit's toon light and the two palettes of the day. Each kind is one geometry, shared; a thing on a table, in a
// pack or a chest is one instanced mesh of it, so a pile is one draw however big. How many is how big the pile is:
// one, a few side by side, many heaped, in the way that thing piles (logs in a stack, planks crossed, stones in a heap,
// sand in a growing mound, tools in a row). A drawing of each, made once from the model, is the icon writing uses.
//
//   const items = createItems(kit, { renderer });
//   const it = items.item('wood'); scene.add(it.object); it.set(7);   // { object, set(n), hold, base, kind, n }
//   items.icon('wood') → a canvas of the thing (128 × 128, ink-edged), or null before there is a renderer
//
// The pile's places are a pure function (pileOf), so two people see the same pile.
import { ITEMS } from '../world/craft.js';
import { parts } from './places.js';

const MAXPILE = 14;
const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const hr = (...ns) => { let h = 0x9e3779b9; for (const n of ns) h = Math.imul(h ^ (Math.round(n * 1000) | 0), 0x85ebca6b) ^ (h >>> 13); h = Math.imul(h ^ (h >>> 16), 0x7feb352d); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** How the things of a kind lie together: its pile's style. */
export const PILE_STYLE = {
  wood: 'logs', plank: 'stack', brick: 'stack', iron: 'stack', cloth: 'stack', charcoal: 'heap', sand: 'mound', lime: 'heap',
  fiber: 'heap', stone: 'heap', clay: 'heap', ore: 'heap', resin: 'heap', shell: 'heap', coconut: 'heap', berry: 'heap', fish: 'logs',
  rope: 'heap', glass: 'row', pitch: 'row', meal: 'row', axe: 'row', shovel: 'row', pick: 'row', rod: 'row',
  bench: 'row', kiln: 'row', loom: 'row', forge: 'row', yard: 'row', post: 'row', coin: 'coins',
  pearl: 'heap', amber: 'heap', idol: 'row', silver: 'stack', lens: 'row', hardwood: 'logs', relic: 'row',
  cutlass: 'row', harpoon: 'row', lantern: 'row', horn: 'row', shot: 'heap',
};

/** How many are drawn for n: each one up to five, then a pile that grows slower and stops at fourteen. */
export function shownOf(n) {
  if (!(n > 0)) return 0;
  if (n <= 5) return Math.round(n);
  return Math.min(MAXPILE, 5 + Math.ceil(Math.log2(n / 5) * 3));
}

/**
 * Where the k-th of a pile of `count` lies: [x, y, z, yaw, tilt, scale], from the pile's middle on the surface. Pure.
 * `size` is the thing's [w, h, d] (its box), so the pile packs by it.
 */
export function pileOf(style, k, count, size, key = 0) {
  const [w, h, d] = size, j = (a) => (hr(key, k, a) - 0.5);
  switch (style) {
    case 'logs': {
      // rows across, each row one fewer: 4, 3, 2, 1 (and a second stack behind past ten)
      const rows = [4, 3, 2, 1]; let r = 0, i = k, back = 0;
      if (i >= 10) { back = 1; i -= 10; }
      while (r < rows.length - 1 && i >= rows[r]) { i -= rows[r]; r++; }
      const n = rows[r], dz = d * 1.02;
      return [j(1) * 0.02, r * h * 0.86, (i - (n - 1) / 2) * dz + back * 0, j(2) * 0.08, 0, 1].map((v, q) => (q === 0 ? v - back * w * 1.05 : v));
    }
    case 'stack': {
      // two by two, each layer crossed
      const layer = Math.floor(k / 2), s = k % 2, cross = layer % 2 === 1;
      const off = (s - 0.5) * (cross ? w : d) * 1.04;
      return [cross ? off : j(1) * 0.01, layer * h * 1.02, cross ? j(1) * 0.01 : off, (cross ? Math.PI / 2 : 0) + j(2) * 0.1, 0, 1];
    }
    case 'heap': {
      // a ring round the first, then a second layer in the hollows
      const r = Math.max(w, d) * 0.92;
      if (k === 0) return [0, 0, 0, j(2) * 6, 0, 1];
      if (k <= 6) { const a = (k - 1) / 6 * Math.PI * 2 + j(1) * 0.3; return [Math.cos(a) * r, 0, Math.sin(a) * r, j(2) * 6, j(3) * 0.3, 0.95 + j(4) * 0.1]; }
      if (k <= 12) { const a = (k - 7 + 0.5) / 6 * Math.PI * 2; return [Math.cos(a) * r * 0.55, h * 0.72, Math.sin(a) * r * 0.55, j(2) * 6, j(3) * 0.3, 0.95]; }
      return [j(1) * r * 0.2, h * 1.35, j(2) * r * 0.2, j(3) * 6, 0, 1];
    }
    case 'mound': return k === 0 ? [0, 0, 0, 0, 0, Math.cbrt(count)] : [0, 0, 0, 0, 0, 0];
    case 'coins': {
      // stacks of ten in a little row of rows
      const st = Math.floor(k / 10), i = k % 10, col = st % 4, row = Math.floor(st / 4);
      return [(col - 1.5) * w * 1.15, i * h * 1.0, (row - 0.5) * d * 1.15, j(1) * 0.6, 0, 1];
    }
    default: {
      // side by side, a hand apart, in rows of four going back (nothing that would topple is stacked)
      const n = Math.min(count, 4), i = k % 4, r = Math.floor(k / 4), rowsN = Math.ceil(Math.min(count, MAXPILE) / 4);
      return [(r - (rowsN - 1) / 2) * w * 1.12, 0, (i - (n - 1) / 2) * d * 1.18, j(1) * 0.15, 0, 1];
    }
  }
}

// colours as [golden hour, day]
const c = (day, gold) => [gold ?? day, day];
const C = {
  bark: c('#9a6a46', '#80563a'), wood: c('#d8b080', '#c09464'), plank: c('#e0b884', '#c89a68'), fibre: c('#b8c46a', '#a4ac58'), band: c('#e0c890', '#c8ac70'),
  stone: c('#a8a4b4', '#9a90a0'), clay: c('#c8704e', '#b0603e'), sand: c('#f0d8a0', '#e0c084'), ore: c('#5a5a6a', '#4a4656'), fleck: c('#e09a50', '#c88040'),
  resin: c('#e8a438', '#d08a28'), shell: c('#ffd8d0', '#f0c0b0'), coco: c('#7a5434', '#664428'), cocoD: c('#3a2818', '#2e2014'), berry: c('#d8405a', '#c03048'), leaf: c('#5aa84a', '#4a8a3c'),
  fish: c('#8ab8d0', '#7aa0b8'), fishD: c('#4a7088', '#3e6074'), eye: c('#1a1a24'), rope: c('#e0cc98', '#c8b07c'), cloth: c('#4a7ac0', '#3e68a8'), clothL: c('#f0e6d0', '#e0d0b0'),
  brick: c('#c8603e', '#b05434'), glass: c('#a8e0f0', '#90c8d8'), cork: c('#b8885a'), lime: c('#f6f4ea', '#e8e0d0'), sack: c('#d8c8a0', '#c0aa80'), charcoal: c('#3a363c', '#2e2a30'),
  iron: c('#8a90a0', '#727888'), pitch: c('#2a2420', '#221c18'), pot: c('#a86848', '#905838'), bowl: c('#c8946a', '#b08058'), food: c('#f0d898', '#e0c080'),
  steel: c('#b8bcc8', '#9ca0ac'), handle: c('#a87850', '#906440'), red: c('#c84a3a', '#b03a2c'), stoneD: c('#7a7480', '#6a6470'), anvil: c('#4a4c5a', '#3c3e4a'),
  gold: c('#f0c050', '#d8a838'), pane: c('#5a9ac0', '#4a84a8'), goldD: c('#c89a30', '#b08428'), hull: c('#3a4a7a', '#2e3c66'), sail: c('#f6f0e2', '#e8dcc6'),
  pearl: c('#fbf4f0', '#f0e2dc'), pearlS: c('#e8d4e8', '#d8c0d4'), oyster: c('#8a8494', '#746e80'), oysterIn: c('#e8e0ec', '#d8cce0'),
  amber: c('#f4a020', '#e08810'), amberL: c('#ffd060', '#f8b840'), idol: c('#8a9a7a', '#788a68'), idolD: c('#5a6a50', '#4a5a42'),
  silver: c('#d8dce8', '#c0c6d4'), silverD: c('#9aa0b0', '#868c9c'), brass: c('#d8a850', '#c09038'), lensG: c('#bfe8ff', '#a0d8f0'),
  hard: c('#7a3a2a', '#6a2e20'), hardL: c('#a85a40', '#94503a'), relic: c('#c8a040', '#b08830'), gem: c('#40c0a0', '#30a888'),
  blade: c('#dce0ea', '#c8ccd8'), guard: c('#c89a40', '#b08430'), grip: c('#5a3a2a', '#4a2e20'), flame: c('#ffd870', '#ffc850'),
  conch: c('#f8d8c0', '#f0c4a8'), conchIn: c('#f4a0a0', '#e88c8c'), shotD: c('#3a3c46', '#2e3038'),
};

/** Each thing's model: built at the origin, its base's middle at y 0, about 0.15 m. Returns its box [w, h, d]. */
const MODELS = {
  wood(B, T) { B.cyl(0.035, 0.035, 0.17, 8, 0, 0.035 - 0.085, 0, C.bark, 0, Math.PI / 2); for (const s of [-1, 1]) B.cyl(0.031, 0.031, 0.004, 8, s * 0.0855, 0.035 - 0.002, 0, C.wood, 0, Math.PI / 2); B.cyl(0.008, 0.01, 0.03, 5, 0.03, 0.06, 0.01, C.bark, 0.5, 0); return [0.17, 0.07, 0.07]; },
  fiber(B) { for (let i = 0; i < 6; i++) B.cyl(0.005, 0.005, 0.16, 4, 0, 0.012 - 0.08 + (i % 2) * 0.008, (i - 2.5) * 0.009, C.fibre, (i - 2.5) * 0.06, Math.PI / 2); B.cyl(0.024, 0.024, 0.02, 8, 0, 0.012 - 0.01, 0, C.band, 0, Math.PI / 2); return [0.16, 0.03, 0.06]; },
  stone(B, T) { B.add(new T.DodecahedronGeometry(0.05, 0), B.m4(0, 0.032, 0, 0.4, 0.3, 0, 1, 0.66, 0.85), C.stone); return [0.1, 0.065, 0.085]; },
  clay(B, T) { B.add(new T.IcosahedronGeometry(0.055, 1), B.m4(0, 0.03, 0, 0.2, 0, 0, 1.05, 0.55, 0.9), C.clay); return [0.115, 0.06, 0.1]; },
  sand(B, T) { B.add(new T.ConeGeometry(0.07, 0.055, 9), B.m4(0, 0.0275, 0), C.sand); return [0.14, 0.055, 0.14]; },
  ore(B, T) { B.add(new T.DodecahedronGeometry(0.048, 0), B.m4(0, 0.032, 0, 0.7, 0.2, 0.3, 1, 0.75, 0.9), C.ore); for (const [x, y, z] of [[0.02, 0.05, 0.02], [-0.025, 0.04, -0.01], [0.005, 0.055, -0.025]]) B.add(new T.OctahedronGeometry(0.011, 0), B.m4(x, y, z), C.fleck); return [0.1, 0.07, 0.09]; },
  resin(B, T) { B.add(new T.IcosahedronGeometry(0.04, 1), B.m4(0, 0.028, 0, 0, 0, 0, 1, 0.75, 0.85), C.resin); B.add(new T.IcosahedronGeometry(0.02, 0), B.m4(0.035, 0.015, 0.01), C.resin); return [0.1, 0.06, 0.07]; },
  shell(B, T) { const g = new T.ConeGeometry(0.05, 0.018, 10, 1, true, 0, Math.PI * 1.15); B.add(g, B.m4(0, 0.009, 0, 0, 0, 0, 1, 1, 0.9), C.shell); for (let i = 0; i < 5; i++) B.add(new T.BoxGeometry(0.004, 0.006, 0.05), B.m4(Math.sin((i - 2) * 0.35) * 0.02, 0.016, Math.cos((i - 2) * 0.35) * 0.02 - 0.005, (i - 2) * 0.35), C.goldD); B.box(0.03, 0.012, 0.012, 0, 0, -0.045, C.shell); return [0.1, 0.025, 0.1]; },
  coconut(B, T) { B.add(new T.IcosahedronGeometry(0.05, 1), B.m4(0, 0.048, 0, 0, 0, 0, 1, 0.95, 0.9), C.coco); for (const [x, z] of [[0, 0.012], [0.01, -0.006], [-0.01, -0.006]]) B.add(new T.SphereGeometry(0.006, 5, 4), B.m4(x, 0.094, z), C.cocoD); return [0.1, 0.095, 0.09]; },
  berry(B, T) { for (const [x, y, z] of [[0, 0.018, 0], [0.03, 0.018, 0.01], [-0.028, 0.018, 0.012], [0.008, 0.018, -0.03], [0.004, 0.046, 0.004], [-0.012, 0.018, 0.03]]) B.add(new T.IcosahedronGeometry(0.019, 1), B.m4(x, y, z), C.berry); B.add(new T.ConeGeometry(0.022, 0.006, 5), B.m4(0, 0.066, 0, 0.3, 0.4, 0), C.leaf); return [0.085, 0.07, 0.085]; },
  fish(B, T) { B.add(new T.SphereGeometry(0.045, 9, 6), B.m4(0, 0.026, 0, 0, 0, 0, 1.75, 0.55, 0.62), C.fish); B.add(new T.ConeGeometry(0.03, 0.04, 4), B.m4(-0.095, 0.026, 0, 0, 0, Math.PI / 2, 1, 1, 0.3), C.fishD); B.box(0.07, 0.006, 0.004, 0, 0.05, 0, C.fishD); B.add(new T.SphereGeometry(0.006, 5, 4), B.m4(0.058, 0.032, 0.022), C.eye); B.add(new T.SphereGeometry(0.006, 5, 4), B.m4(0.058, 0.032, -0.022), C.eye); return [0.2, 0.05, 0.06]; },
  plank(B) { B.box(0.18, 0.024, 0.06, 0, 0, 0, C.plank); B.box(0.17, 0.002, 0.004, 0, 0.024, 0.012, C.wood); return [0.18, 0.025, 0.06]; },
  rope(B, T) { B.add(new T.TorusGeometry(0.048, 0.014, 6, 14), B.m4(0, 0.014, 0, 0, Math.PI / 2), C.rope); B.add(new T.TorusGeometry(0.038, 0.012, 6, 12), B.m4(0.004, 0.038, 0, 0, Math.PI / 2), C.rope); B.cyl(0.008, 0.008, 0.05, 4, 0.05, 0.03, 0.02, C.rope, 0.3, 0.9); return [0.125, 0.05, 0.125]; },
  cloth(B) { B.box(0.15, 0.036, 0.1, 0, 0, 0, C.cloth); B.box(0.152, 0.037, 0.02, 0, 0, 0.022, C.clothL); B.box(0.02, 0.04, 0.102, 0.05, 0, 0, C.clothL); return [0.15, 0.04, 0.1]; },
  brick(B) { B.box(0.11, 0.05, 0.055, 0, 0, 0, C.brick); return [0.11, 0.05, 0.055]; },
  glass(B) { B.cyl(0.03, 0.034, 0.08, 9, 0, 0, 0, C.glass); B.cyl(0.012, 0.028, 0.03, 9, 0, 0.08, 0, C.glass); B.cyl(0.012, 0.012, 0.025, 7, 0, 0.11, 0, C.glass); B.cyl(0.011, 0.011, 0.015, 6, 0, 0.13, 0, C.cork); return [0.068, 0.145, 0.068]; },
  lime(B, T) { B.add(new T.IcosahedronGeometry(0.05, 1), B.m4(0, 0.042, 0, 0, 0, 0, 1, 0.85, 0.85), C.sack); B.cyl(0.014, 0.02, 0.025, 7, 0, 0.078, 0, C.sack); B.cyl(0.016, 0.016, 0.006, 7, 0, 0.088, 0, C.band); B.add(new T.SphereGeometry(0.024, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(0, 0.1, 0), C.lime); return [0.1, 0.11, 0.085]; },
  charcoal(B) { B.box(0.05, 0.035, 0.04, -0.018, 0, 0, C.charcoal, 0.3); B.box(0.045, 0.03, 0.035, 0.025, 0, 0.012, C.charcoal, -0.5); B.box(0.04, 0.028, 0.035, 0.004, 0.03, 0.004, C.charcoal, 1.1); return [0.09, 0.06, 0.07]; },
  iron(B, T) { B.add(new T.CylinderGeometry(0.03, 0.042, 0.035, 4), B.m4(0, 0.0175, 0, Math.PI / 4, 0, 0, 2.2, 1, 1), C.iron); return [0.16, 0.035, 0.06]; },
  pitch(B) { B.cyl(0.04, 0.034, 0.07, 10, 0, 0, 0, C.pot); B.cyl(0.042, 0.042, 0.008, 10, 0, 0.066, 0, C.pot); B.cyl(0.036, 0.036, 0.004, 10, 0, 0.068, 0, C.pitch); B.cyl(0.004, 0.004, 0.08, 4, 0.02, 0.07, 0, C.handle, 0, -0.5); return [0.085, 0.1, 0.085]; },
  meal(B, T) { B.cyl(0.06, 0.035, 0.04, 10, 0, 0, 0, C.bowl); B.add(new T.SphereGeometry(0.052, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(0, 0.034, 0, 0, 0, 0, 1, 0.4, 1), C.food); B.add(new T.SphereGeometry(0.03, 6, 4), B.m4(0.015, 0.05, -0.01, 0, 0, 0, 1.4, 0.5, 0.6), C.fish); B.add(new T.SphereGeometry(0.012, 5, 4), B.m4(-0.02, 0.054, 0.015), C.berry); return [0.12, 0.065, 0.12]; },
  axe(B) { B.cyl(0.009, 0.011, 0.22, 6, 0, 0.011 - 0.11, 0, C.handle, 0, Math.PI / 2); B.box(0.03, 0.02, 0.07, 0.095, 0.002, 0.02, C.steel); B.box(0.012, 0.022, 0.03, 0.095, 0.002, 0.058, C.steel); return [0.23, 0.025, 0.08]; },
  shovel(B) { B.cyl(0.009, 0.01, 0.2, 6, -0.02, 0.01 - 0.1, 0, C.handle, 0, Math.PI / 2); B.box(0.03, 0.016, 0.012, -0.125, 0.004, 0, C.handle); B.box(0.08, 0.008, 0.07, 0.115, 0.004, 0, C.steel); return [0.27, 0.02, 0.07]; },
  pick(B, T) { B.cyl(0.009, 0.011, 0.22, 6, 0, 0.011 - 0.11, 0, C.handle, 0, Math.PI / 2); for (const s of [-1, 1]) B.add(new T.ConeGeometry(0.012, 0.075, 5), B.m4(0.1, 0.012, s * 0.04, 0, s * Math.PI / 2, 0), C.steel); B.box(0.026, 0.024, 0.026, 0.1, 0, 0, C.steel); return [0.23, 0.026, 0.11]; },
  rod(B) { B.cyl(0.004, 0.008, 0.32, 5, 0, 0.008 - 0.16, 0, C.handle, 0, Math.PI / 2); B.cyl(0.016, 0.016, 0.012, 8, -0.1, 0.018, 0, C.steel, Math.PI / 2, 0); B.cyl(0.0015, 0.0015, 0.08, 3, 0.15, 0.006, 0.03, C.rope, Math.PI / 2, 0); return [0.33, 0.035, 0.05]; },
  bench(B) { B.box(0.15, 0.015, 0.07, 0, 0.065, 0, C.plank); for (const x of [-0.06, 0.06]) for (const z of [-0.025, 0.025]) B.box(0.012, 0.065, 0.012, x, 0, z, C.handle); B.box(0.04, 0.015, 0.02, 0.03, 0.08, 0, C.steel); B.box(0.13, 0.008, 0.05, 0, 0.025, 0, C.wood); return [0.15, 0.095, 0.07]; },
  kiln(B, T) { B.cyl(0.06, 0.065, 0.03, 10, 0, 0, 0, C.stoneD); B.add(new T.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(0, 0.03, 0), C.brick); B.box(0.03, 0.03, 0.02, 0, 0.03, 0.05, C.charcoal); B.cyl(0.012, 0.014, 0.03, 6, 0.01, 0.08, 0, C.brick); return [0.13, 0.11, 0.13]; },
  loom(B) { for (const x of [-0.06, 0.06]) B.box(0.012, 0.12, 0.012, x, 0, 0, C.handle); B.box(0.13, 0.012, 0.012, 0, 0.11, 0, C.handle); B.box(0.13, 0.012, 0.014, 0, 0.02, 0, C.handle); B.box(0.11, 0.075, 0.004, 0, 0.032, 0, C.cloth); for (const x of [-0.06, 0.06]) B.box(0.012, 0.01, 0.08, x, 0, 0, C.handle); return [0.14, 0.12, 0.08]; },
  forge(B) { B.cyl(0.035, 0.04, 0.05, 8, 0, 0, 0, C.handle); B.box(0.09, 0.02, 0.035, 0, 0.05, 0, C.anvil); B.box(0.06, 0.02, 0.03, 0, 0.07, 0, C.anvil); B.box(0.03, 0.012, 0.02, 0.05, 0.075, 0, C.anvil); return [0.12, 0.09, 0.08]; },
  yard(B, T) { B.box(0.15, 0.012, 0.05, 0, 0, 0, C.plank); for (const x of [-0.045, 0.045]) B.box(0.012, 0.025, 0.04, x, 0.012, 0, C.handle); B.add(new T.SphereGeometry(0.028, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), B.m4(0, 0.06, 0, 0, 0, 0, 2.4, 1, 0.9), C.hull); B.box(0.13, 0.006, 0.05, 0, 0.058, 0, C.plank); B.cyl(0.003, 0.003, 0.08, 4, 0.01, 0.06, 0, C.handle); B.box(0.004, 0.05, 0.04, 0.012, 0.075, 0, C.sail); return [0.15, 0.14, 0.06]; },
  post(B) { B.box(0.1, 0.06, 0.06, 0, 0, 0, C.wood); B.box(0.11, 0.008, 0.07, 0, 0.06, 0, C.plank); B.cyl(0.004, 0.006, 0.05, 5, 0.02, 0.068, 0, C.steel); B.box(0.07, 0.004, 0.006, 0.02, 0.118, 0, C.steel); for (const s of [-1, 1]) B.cyl(0.014, 0.01, 0.006, 8, 0.02 + s * 0.032, 0.09, 0, C.gold); return [0.11, 0.125, 0.07]; },
  // rare things (explore.js's finds)
  pearl(B, T) { B.add(new T.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), B.m4(0, 0.022, 0, 0, Math.PI, 0, 1.2, 0.45, 1), C.oyster); B.add(new T.CircleGeometry(0.056, 12).rotateX(-Math.PI / 2), B.m4(0, 0.0225, 0, 0, 0, 0, 1.06, 1, 0.94), C.oysterIn); B.add(new T.SphereGeometry(0.019, 10, 8), B.m4(0.006, 0.04, 0.004), C.pearl); B.add(new T.SphereGeometry(0.05, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(-0.012, 0.042, -0.045, 0, 1.15, 0, 1.15, 0.3, 0.95), C.oyster); return [0.13, 0.08, 0.12]; },
  amber(B, T) { B.add(new T.IcosahedronGeometry(0.045, 1), B.m4(0, 0.032, 0, 0.4, 0.2, 0, 1.15, 0.7, 0.85), C.amber); B.add(new T.IcosahedronGeometry(0.02, 0), B.m4(0.012, 0.05, 0.01, 0.6), C.amberL); B.add(new T.TetrahedronGeometry(0.007, 0), B.m4(-0.008, 0.04, 0.012), C.cocoD); return [0.105, 0.065, 0.08]; },
  idol(B, T) { B.box(0.06, 0.016, 0.05, 0, 0, 0, C.idolD); B.add(new T.CylinderGeometry(0.022, 0.028, 0.07, 7), B.m4(0, 0.051, 0), C.idol); B.add(new T.IcosahedronGeometry(0.03, 1), B.m4(0, 0.105, 0, 0, 0, 0, 1, 1.15, 0.9), C.idol); for (const s of [-1, 1]) { B.box(0.008, 0.006, 0.004, s * 0.011, 0.11, 0.026, C.idolD); B.box(0.014, 0.03, 0.012, s * 0.029, 0.045, 0.004, C.idol); } B.box(0.016, 0.004, 0.004, 0, 0.093, 0.026, C.idolD); B.add(new T.ConeGeometry(0.02, 0.02, 6), B.m4(0, 0.142, 0), C.idolD); return [0.07, 0.15, 0.06]; },
  silver(B, T) { B.add(new T.CylinderGeometry(0.028, 0.036, 0.024, 4), B.m4(0, 0.012, 0, Math.PI / 4, 0, 0, 2.3, 1, 1), C.silver); B.box(0.06, 0.002, 0.016, 0, 0.024, 0, C.silverD); return [0.16, 0.026, 0.06]; },
  lens(B, T) { B.add(new T.TorusGeometry(0.04, 0.007, 6, 16), B.m4(0, 0.05, 0), C.brass); B.add(new T.CylinderGeometry(0.038, 0.038, 0.006, 16), B.m4(0, 0.05, 0, 0, Math.PI / 2), C.lensG); B.cyl(0.006, 0.007, 0.012, 6, 0, 0, 0, C.brass); B.box(0.04, 0.008, 0.03, 0, 0, 0, C.grip); return [0.096, 0.1, 0.03]; },
  hardwood(B, T) { B.add(new T.CylinderGeometry(0.03, 0.03, 0.17, 6), B.m4(0, 0.03, 0, 0, 0, Math.PI / 2), C.hard); for (const s of [-1, 1]) B.add(new T.CylinderGeometry(0.026, 0.026, 0.004, 6), B.m4(s * 0.0855, 0.03, 0, 0, 0, Math.PI / 2), C.hardL); for (let k = 0; k < 3; k++) B.add(new T.CylinderGeometry(0.0305, 0.0305, 0.003, 6), B.m4(-0.05 + k * 0.05, 0.03, 0, 0, 0, Math.PI / 2), C.hardL); return [0.17, 0.06, 0.06]; },
  relic(B, T) { B.cyl(0.03, 0.036, 0.012, 8, 0, 0, 0, C.relic); B.cyl(0.012, 0.016, 0.05, 8, 0, 0.012, 0, C.relic); B.add(new T.SphereGeometry(0.035, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), B.m4(0, 0.06, 0, 0, Math.PI, 0, 1, 1.1, 1), C.relic); B.cyl(0.036, 0.036, 0.006, 10, 0, 0.06, 0, C.goldD); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; B.add(new T.OctahedronGeometry(0.007, 0), B.m4(Math.cos(a) * 0.026, 0.045, Math.sin(a) * 0.026), C.gem); } return [0.075, 0.07, 0.075]; },
  // arms (fight.js)
  cutlass(B, T) { const sh = new T.Shape([new T.Vector2(0, -0.012), new T.Vector2(0.17, -0.016), new T.Vector2(0.21, 0.004), new T.Vector2(0.17, 0.012), new T.Vector2(0, 0.01)]); B.add(new T.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: false }).translate(0, 0, -0.002).rotateX(-Math.PI / 2), B.m4(0.0, 0.012, 0), C.blade); B.add(new T.TorusGeometry(0.022, 0.004, 4, 10, Math.PI), B.m4(-0.005, 0.012, 0.0, 0, Math.PI / 2, Math.PI / 2), C.guard); B.box(0.012, 0.012, 0.05, -0.004, 0.006, 0, C.guard); B.cyl(0.009, 0.009, 0.07, 6, -0.045, 0.012 - 0.035, 0, C.grip, 0, Math.PI / 2); B.add(new T.SphereGeometry(0.011, 6, 4), B.m4(-0.082, 0.012, 0), C.guard); return [0.3, 0.03, 0.06]; },
  harpoon(B, T) { B.cyl(0.007, 0.008, 0.3, 6, -0.02, 0.014 - 0.15, 0, C.handle, 0, Math.PI / 2); B.add(new T.ConeGeometry(0.014, 0.06, 4), B.m4(0.16, 0.008, 0, 0, 0, -Math.PI / 2), C.steel); for (const s of [-1, 1]) B.add(new T.ConeGeometry(0.005, 0.03, 3), B.m4(0.135, 0.008, s * 0.012, s * 0.6, 0, Math.PI / 2), C.steel); B.add(new T.TorusGeometry(0.03, 0.006, 5, 12), B.m4(-0.1, 0.008, 0.035, 0, Math.PI / 2), C.rope); B.cyl(0.0025, 0.0025, 0.06, 3, -0.15, 0.008, 0.02, C.rope, Math.PI / 2, 0.3); return [0.36, 0.02, 0.1]; },
  lantern(B, T) { B.cyl(0.032, 0.036, 0.012, 8, 0, 0, 0, C.iron); B.cyl(0.026, 0.026, 0.06, 8, 0, 0.012, 0, C.glass); B.add(new T.ConeGeometry(0.01, 0.026, 6), B.m4(0, 0.035, 0), C.flame); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; B.cyl(0.003, 0.003, 0.06, 4, Math.cos(a) * 0.027, 0.012, Math.sin(a) * 0.027, C.iron); } B.add(new T.ConeGeometry(0.034, 0.03, 8), B.m4(0, 0.087, 0), C.iron); B.add(new T.TorusGeometry(0.014, 0.003, 4, 10), B.m4(0, 0.112, 0), C.iron); return [0.072, 0.125, 0.072]; },
  horn(B, T) { const pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(new T.Vector2(0.004 + 0.034 * Math.pow(u, 1.6), u * 0.13)); } B.add(new T.LatheGeometry(pts, 9), B.m4(0.06, 0.068, 0, 0, 0, Math.PI / 2 + 0.25), C.conch); for (let k = 0; k < 4; k++) B.add(new T.TorusGeometry(0.012 + k * 0.007, 0.004, 4, 9), B.m4(0.035 - k * 0.028, 0.068 + k * 0.005, 0, 0, Math.PI / 2, 0.25), C.conch); B.add(new T.CircleGeometry(0.03, 9), B.m4(-0.066, 0.102, 0, -Math.PI / 2, 0, 0.25), C.conchIn); B.cyl(0.0025, 0.0025, 0.08, 3, 0.02, 0.088, 0.02, C.rope, 0.4, 1.3); return [0.15, 0.14, 0.07]; },
  shot(B, T) { B.add(new T.IcosahedronGeometry(0.03, 1), B.m4(0, 0.03, 0), C.shotD); B.add(new T.SphereGeometry(0.006, 4, 3), B.m4(0.012, 0.055, 0.01), C.iron); return [0.06, 0.06, 0.06]; },
  coin(B) { B.cyl(0.016, 0.016, 0.004, 10, 0, 0, 0, C.gold); B.cyl(0.011, 0.011, 0.0042, 8, 0, 0, 0, C.goldD); return [0.032, 0.0042, 0.032]; },
};

/** The kinds that have a model of their own (every key of ITEMS, and the coin). */
export const MODELLED = Object.keys(MODELS);

/**
 * What a ship is built of, as small models for the icons (and `item`, if anyone wants one in the world): the parts of
 * PARTS (ship.js) and the two kinds of cell, `h` (hull) and `c` (cabin). The same scale and colours as the things.
 */
const SHIP_MODELS = {
  helm(B, T) {
    B.box(0.03, 0.075, 0.03, 0, 0, -0.012, C.handle); B.box(0.05, 0.012, 0.05, 0, 0, -0.012, C.bark);
    const y = 0.115;
    B.add(new T.TorusGeometry(0.05, 0.0075, 5, 18), B.m4(0, y, 0.012), C.wood);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (k < 4) B.add(new T.CylinderGeometry(0.004, 0.004, 0.1, 4), B.m4(0, y, 0.012, 0, 0, a), C.handle);
      B.add(new T.CylinderGeometry(0.005, 0.0035, 0.026, 5), B.m4(Math.sin(a) * 0.066, y + Math.cos(a) * 0.066, 0.012, 0, 0, -a), C.handle);
    }
    B.add(new T.CylinderGeometry(0.012, 0.012, 0.02, 8), B.m4(0, y, 0.012, 0, Math.PI / 2), C.steel);
    return [0.16, 0.19, 0.06];
  },
  bridge(B, T) {
    // a wheelhouse: a wooden house with glass all round, a roof that overhangs, a lamp on top
    B.box(0.15, 0.025, 0.11, 0, 0, 0, C.wood);
    B.box(0.148, 0.03, 0.108, 0, 0.025, 0, C.clothL);
    B.box(0.144, 0.036, 0.104, 0, 0.055, 0, C.pane);
    B.box(0.148, 0.014, 0.108, 0, 0.091, 0, C.clothL);
    // the window frames: corner posts and two mullions each long side, one across each end
    for (const x of [-0.071, -0.024, 0.024, 0.071]) B.box(0.007, 0.038, 0.11, x, 0.054, 0, C.bark);
    B.box(0.15, 0.038, 0.007, 0, 0.054, 0, C.bark);
    B.add(B.bevelBox(0.18, 0.014, 0.14, 0.004), B.m4(0, 0.107, 0), C.hull);
    B.cyl(0.004, 0.004, 0.03, 4, 0.05, 0.114, 0, C.steel); B.add(new T.SphereGeometry(0.008, 6, 4), B.m4(0.05, 0.148, 0), C.resin);
    // the wheel, seen through the front glass
    B.add(new T.TorusGeometry(0.018, 0.003, 4, 12), B.m4(0, 0.06, 0.035), C.handle);
    return [0.18, 0.155, 0.14];
  },
  mast(B, T) {
    B.box(0.05, 0.012, 0.05, 0, 0, 0, C.bark);
    B.cyl(0.0045, 0.006, 0.24, 6, 0, 0.012, 0, C.handle);
    B.cyl(0.0035, 0.0035, 0.13, 5, 0.065, 0.045, 0, C.handle, 0, Math.PI / 2);
    // a gaff sail: luff on the mast, foot on the boom
    const sh = new T.Shape([new T.Vector2(0.006, 0.05), new T.Vector2(0.125, 0.05), new T.Vector2(0.11, 0.2), new T.Vector2(0.006, 0.235)]);
    B.add(new T.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: false }).translate(0, 0, -0.0015), B.m4(0, 0, 0), C.sail);
    B.cyl(0.0025, 0.0025, 0.11, 4, 0.06, 0.218, 0, C.handle, 0, Math.PI / 2 - 0.3);
    B.add(new T.ConeGeometry(0.008, 0.04, 3).rotateZ(-Math.PI / 2), B.m4(0.02, 0.247, 0), C.red);
    return [0.13, 0.26, 0.05];
  },
  engine(B, T) {
    B.box(0.14, 0.012, 0.07, 0, 0, 0, C.bark);
    B.box(0.1, 0.055, 0.06, -0.01, 0.012, 0, C.ore);
    for (const x of [-0.035, 0.005]) { B.cyl(0.019, 0.019, 0.04, 9, x, 0.067, 0, C.iron); B.cyl(0.021, 0.021, 0.008, 9, x, 0.104, 0, C.steel); }
    B.add(new T.CylinderGeometry(0.038, 0.038, 0.012, 16), B.m4(0.058, 0.05, 0, 0, 0, Math.PI / 2), C.red);
    B.add(new T.CylinderGeometry(0.008, 0.008, 0.02, 8), B.m4(0.05, 0.05, 0, 0, 0, Math.PI / 2), C.steel);
    B.cyl(0.006, 0.006, 0.05, 6, -0.05, 0.06, 0.02, C.gold, 0.6, 0);
    return [0.15, 0.115, 0.08];
  },
  davit(B, T) {
    B.box(0.04, 0.012, 0.04, -0.04, 0, 0, C.bark);
    B.cyl(0.0055, 0.0065, 0.15, 6, -0.04, 0.012, 0, C.steel);
    B.add(new T.TorusGeometry(0.04, 0.0055, 5, 10, Math.PI / 2), B.m4(0, 0.162, 0, 0, 0, Math.PI / 2), C.steel);
    B.cyl(0.0015, 0.0015, 0.07, 3, 0.0, 0.135, 0, C.rope);
    B.add(new T.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), B.m4(0, 0.135, 0, 0, 0, 0, 2.1, 1.2, 0.9), C.hull);
    B.box(0.11, 0.004, 0.045, 0, 0.133, 0, C.plank);
    return [0.15, 0.2, 0.06];
  },
  harpoonGun(B, T) {
    // a swivel on a post, the gun's stock and barrel, a harpoon loaded with its line coiled in a tub
    B.cyl(0.03, 0.036, 0.012, 8, 0, 0, 0, C.iron); B.cyl(0.012, 0.014, 0.06, 7, 0, 0.012, 0, C.iron);
    B.box(0.05, 0.016, 0.03, 0, 0.07, 0, C.handle, 0);
    B.cyl(0.009, 0.01, 0.12, 7, 0.05, 0.085, 0, C.steel, 0, Math.PI / 2);
    B.add(new T.ConeGeometry(0.012, 0.035, 4), B.m4(0.125, 0.085, 0, 0, 0, -Math.PI / 2), C.steel);
    B.cyl(0.006, 0.006, 0.05, 5, -0.045, 0.077, 0, C.grip, 0, Math.PI / 2 - 0.4);
    B.cyl(0.024, 0.02, 0.025, 9, -0.04, 0, 0.04, C.wood); B.add(new T.TorusGeometry(0.016, 0.005, 4, 10), B.m4(-0.04, 0.026, 0.04, 0, Math.PI / 2), C.rope);
    return [0.18, 0.11, 0.1];
  },
  cannon(B, T) {
    // a short iron gun on a wooden carriage with four trucks
    B.box(0.11, 0.024, 0.06, 0, 0.012, 0, C.wood); B.box(0.08, 0.02, 0.05, -0.012, 0.036, 0, C.wood);
    for (const x of [-0.04, 0.04]) for (const s of [-1, 1]) B.add(new T.CylinderGeometry(0.016, 0.016, 0.01, 9), B.m4(x, 0.016, s * 0.034, 0, Math.PI / 2), C.bark);
    const pts = [new T.Vector2(0.024, 0), new T.Vector2(0.026, 0.01), new T.Vector2(0.021, 0.02), new T.Vector2(0.018, 0.1), new T.Vector2(0.021, 0.106), new T.Vector2(0.02, 0.114), new T.Vector2(0.012, 0.114)];
    B.add(new T.LatheGeometry(pts, 10), B.m4(-0.035, 0.07, 0, 0, 0, -Math.PI / 2 + 0.08), C.shotD);
    B.add(new T.SphereGeometry(0.012, 6, 4), B.m4(-0.04, 0.07, 0), C.shotD);
    return [0.16, 0.1, 0.08];
  },
  h(B) {
    // a cell of hull: planked sides in the hull's colour, a red boot top, the deck's planks on top
    B.box(0.12, 0.012, 0.12, 0, 0, 0, C.red);
    for (let k = 0; k < 4; k++) B.box(0.122, 0.022, 0.122, 0, 0.012 + k * 0.022, 0, k % 2 ? C.hull : C.fishD);
    B.box(0.124, 0.01, 0.124, 0, 0.1, 0, C.plank);
    for (let k = 0; k < 5; k++) B.box(0.002, 0.0015, 0.12, -0.048 + k * 0.024, 0.11, 0, C.bark);
    return [0.124, 0.112, 0.124];
  },
  c(B) {
    // a cell of cabin: wooden walls, a window each side, a door, a roof
    B.box(0.12, 0.09, 0.12, 0, 0, 0, C.wood);
    B.box(0.04, 0.03, 0.124, -0.02, 0.04, 0, C.pane); B.box(0.124, 0.03, 0.04, 0, 0.04, -0.02, C.pane);
    B.box(0.03, 0.06, 0.004, 0.03, 0, 0.061, C.bark);
    B.add(B.bevelBox(0.14, 0.014, 0.14, 0.004), B.m4(0, 0.097, 0), C.bark);
    return [0.14, 0.104, 0.14];
  },
};
const SHAPES = { ...MODELS, ...SHIP_MODELS };
/** Kinds drawn standing, seen from lower down than the things on a table. */
const UPRIGHT = new Set(['helm', 'bridge', 'mast', 'davit', 'engine', 'h', 'c', 'glass', 'kiln', 'loom', 'post', 'yard', 'bench', 'forge', 'idol', 'lens', 'lantern', 'relic', 'harpoonGun', 'cannon']);
/** Every kind `icon` draws: every thing, the coin, the ship's parts and its two cells. */
export const ICON_KINDS = Object.keys(SHAPES);

/** Where each thing is gripped, in the camera's frame (the stand-in's shape): pos, rot. */
const HOLD = { tool: { pos: [0.26, -0.24, -0.5], rot: [0.2, -0.3, 1.1] }, raw: { pos: [0.24, -0.22, -0.52], rot: [0.35, -0.5, 0] }, station: { pos: [0.22, -0.26, -0.55], rot: [0.3, -0.6, 0] } };
HOLD.rare = HOLD.raw;

/**
 * The things. `renderer` (optional) is what draws the icons; without it `icon` returns null and writing falls back to
 * the thing's name.
 */
export function createItems(kit, { renderer = null } = {}) {
  const T = kit.T;
  const geos = new Map(), boxes = new Map();
  const mat = kit.dual({ instanced: true, vertex: true, flat: true });

  function geometryOf(kind) {
    const k = SHAPES[kind] ? kind : 'stone';
    if (!geos.has(k)) {
      const B = parts(kit);
      const box = SHAPES[k](B, T);
      const g = B.geometry();
      geos.set(k, g); boxes.set(k, box);
    }
    return geos.get(k);
  }

  /** A thing of `kind`, a pile of it: { object, set(n), hold, base, kind, n, size }. */
  function item(kind) {
    const geo = geometryOf(kind), size = boxes.get(SHAPES[kind] ? kind : 'stone'), style = PILE_STYLE[kind] ?? (SHIP_MODELS[kind] ? 'row' : 'heap');
    const cap = style === 'coins' ? 120 : MAXPILE;
    // one white instance colour per place (the model's own colours are on its vertices)
    const g = geo.clone();
    const ones = new Float32Array(cap * 3).fill(1);
    g.setAttribute('iColA', new T.InstancedBufferAttribute(ones, 3));
    g.setAttribute('iColB', new T.InstancedBufferAttribute(ones.slice(), 3));
    const mesh = new T.InstancedMesh(g, mat, cap);
    mesh.name = `item-${kind}`; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0;
    const object = new T.Group(); object.name = `item:${kind}`; object.add(mesh);
    object.userData.item = kind;
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3();
    const kindOf = ITEMS[kind]?.kind ?? 'raw', key = hashOf(kind);
    const api = {
      object, kind, n: 0, size,
      base: 0,
      hold: HOLD[kindOf] ?? HOLD.raw,
      /** Makes the pile for n things (one, a few side by side, many heaped). */
      set(n) {
        api.n = n;
        const count = style === 'coins' ? Math.min(cap, Math.max(0, Math.round(n))) : shownOf(n);
        let top = 0;
        for (let k = 0; k < count; k++) {
          const [x, y, z, yaw, tilt, sc] = pileOf(style, k, n, size, key);
          e.set(tilt, yaw, 0); q.setFromEuler(e); v.set(x, y, z); s.setScalar(sc);
          m.compose(v, q, s); mesh.setMatrixAt(k, m);
          top = Math.max(top, y + size[1] * sc);
        }
        mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere?.(); mesh.computeBoundingBox?.();
        api.top = top;
        return api;
      },
      dispose() { g.dispose(); mesh.dispose?.(); object.removeFromParent(); },
    };
    api.set(1);
    return api;
  }

  // ---- the icons: each thing drawn once into a small picture with an ink edge --------------------------------------
  const icons = new Map();
  let iconRig = null;
  function rig() {
    if (iconRig) return iconRig;
    // drawn at twice the size and brought down, so the edges are clean at 128 px and still read at 48
    const S = 256, rt = new T.WebGLRenderTarget(S, S, { samples: 4 });
    rt.texture.colorSpace = T.SRGBColorSpace;
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight('#ffffff', '#8a7a6a', 2.2));
    const sun = new T.DirectionalLight('#fff4e0', 2.4); sun.position.set(1, 2, 1.4); scene.add(sun);
    const cam = new T.PerspectiveCamera(24, 1, 0.01, 10);
    iconRig = { S, rt, scene, cam, buf: new Uint8Array(S * S * 4), box: new T.Box3(), sphere: new T.Sphere() };
    return iconRig;
  }
  const ICON = 128, PAD = 7, EDGE = 3;
  /**
   * A picture of the thing (a canvas, 128 px, transparent around it), or null without a renderer: every key of ITEMS,
   * the coin, the ship's parts (helm, bridge, mast, engine, davit) and its cells (`h` hull, `c` cabin). The thing fills
   * the frame (cropped to what was drawn, a small margin kept), lit the same for all, with an ink edge.
   */
  function icon(kind) {
    if (!renderer || typeof document === 'undefined') return null;
    if (icons.has(kind)) return icons.get(kind);
    const R = rig(), it = item(kind);
    R.scene.add(it.object); it.object.updateMatrixWorld(true);
    R.box.setFromObject(it.object); R.box.getBoundingSphere(R.sphere);
    const c = R.sphere.center, r = Math.max(0.01, R.sphere.radius);
    // the things on a table seen from above (what lies flat shows its face); what stands, from lower down
    const dir = UPRIGHT.has(kind) ? [1.4, 1.1, 2.4] : [1.5, 2.9, 2.3], dl = Math.hypot(...dir);
    const dist = r / Math.sin((R.cam.fov * Math.PI) / 360) * 1.02;
    R.cam.position.set(c.x + (dir[0] / dl) * dist, c.y + (dir[1] / dl) * dist, c.z + (dir[2] / dl) * dist); R.cam.lookAt(c);
    R.cam.near = Math.max(0.001, dist - r * 1.5); R.cam.far = dist + r * 1.5; R.cam.updateProjectionMatrix();
    const prev = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new T.Color()), prevAlpha = renderer.getClearAlpha();
    const prevShadow = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(R.rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(R.scene, R.cam);
    renderer.readRenderTargetPixels(R.rt, 0, 0, R.S, R.S, R.buf);
    renderer.setRenderTarget(prev); renderer.setClearColor(prevClear, prevAlpha); renderer.shadowMap.enabled = prevShadow;
    R.scene.remove(it.object); it.dispose();
    // into a canvas, upright; the box of what was drawn
    const S = R.S, raw = document.createElement('canvas'); raw.width = raw.height = S;
    const rc = raw.getContext('2d'), img = rc.createImageData(S, S);
    let x0 = S, y0 = S, x1 = -1, y1 = -1;
    for (let y = 0; y < S; y++) {
      const row = R.buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4);
      img.data.set(row, y * S * 4);
      for (let x = 0; x < S; x++) if (row[x * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    rc.putImageData(img, 0, 0);
    if (x1 < 0) { x0 = y0 = 0; x1 = y1 = S - 1; }
    // the thing brought down to fill the frame, its middle at the middle
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = (ICON - 2 * PAD) / Math.max(bw, bh);
    const fit = document.createElement('canvas'); fit.width = fit.height = ICON;
    const fc = fit.getContext('2d'); fc.imageSmoothingEnabled = true; fc.imageSmoothingQuality = 'high';
    fc.drawImage(raw, x0, y0, bw, bh, (ICON - bw * k) / 2, (ICON - bh * k) / 2, bw * k, bh * k);
    // the ink edge round its shape
    const out = document.createElement('canvas'); out.width = out.height = ICON;
    const oc = out.getContext('2d');
    const ink = document.createElement('canvas'); ink.width = ink.height = ICON;
    const ic = ink.getContext('2d'); ic.drawImage(fit, 0, 0); ic.globalCompositeOperation = 'source-in'; ic.fillStyle = '#1f2954'; ic.fillRect(0, 0, ICON, ICON);
    for (let a = 0; a < 16; a++) oc.drawImage(ink, Math.cos(a * Math.PI / 8) * EDGE, Math.sin(a * Math.PI / 8) * EDGE);
    oc.drawImage(fit, 0, 0);
    icons.set(kind, out);
    return out;
  }

  return {
    item, icon, geometryOf,
    get kinds() { return Object.keys(MODELS); },
    setRenderer(r) { renderer = r; },
    dispose() { for (const g of geos.values()) g.dispose(); geos.clear(); icons.clear(); iconRig?.rt.dispose(); },
  };
}
