// The whole ship drawn from its design and solution: pure (no three), so a worker can do it. The outside (hull,
// deck, houses, rig, gear) and the inside (holds and cabins, drawn near the eye) are separate parts.
//   drawShip(design, sol, { low, part: 'exterior' | 'interior' }) → { geo, movers, anchors, lines, houses, holes }
//   (the exterior also → covers: the lids over the deck's openings while the inside is not drawn; far: the far shape)
import { Geo } from '../geo.js';
import { linesOf } from './lines.js';
import { drawHull, drawDeck, boardingOf } from './hull.js';
import { houseShapes, drawHouse } from './house.js';
import { rigOf, drawRig } from './rig.js';
import { holesOf, drawGear } from './gear.js';
import { drawInside, drawDeckLadders } from './inside.js';
import { drawPorts } from './ports.js';
import { fittingsOf } from './fittings.js';

/** Mixes two hex colours. */
export function mixHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, k) => Math.round(v + (B[k] - v) * t).toString(16).padStart(2, '0')).join('');
}
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255); return 0.3 * r + 0.59 * g + 0.11 * b; };

/** The ship's palette: material key → [colour, kit options]. */
export function shipPalette(sol) {
  const C = sol.colours, dark = lum(C.top) < 0.45;
  const varnish = '#b07a4e';
  return {
    // (the band under the sheer: pale on a dark hull, dark on a pale one)
    band: [dark ? mixHex(C.house, '#ffffff', 0.25) : mixHex(C.trim === '#f6efe0' ? '#2f5d4a' : C.trim, '#000000', 0.15)],
    top: [C.top], topB: [mixHex(C.top, dark ? '#ffffff' : '#c8b8a0', dark ? 0.06 : 0.1)], trim: [C.trim], boot: [C.boot], bottom: [C.bottom],
    transom: [dark ? C.top : varnish], keel: [mixHex(C.bottom, '#000000', 0.35)],
    deck: [C.deck], deckB: [mixHex(C.deck, '#7a5a3a', 0.14)], bulwarkIn: [mixHex(C.house, '#ffffff', 0.3)], gate: [mixHex(C.house, varnish, 0.5)], cap: [varnish],
    house: [C.house], roof: [mixHex(C.deck, '#ffffff', 0.35)], roofU: ['#f2ead8'], trimH: [varnish], door: [mixHex(varnish, '#5a3a28', 0.3)],
    spar: ['#d8a878'], wood: ['#c08a5e'], woodL: ['#c89a72'], woodD: ['#7a4e38'], iron: ['#3a3846'], metal: ['#c8ccd6'], wire: ['#545260'], brass: ['#d4a64a'],
    glassD: ['#2a3550', { glass: true }], glassW: ['#6a88a8', { glass: true, opacity: 0.28 }], rope: ['#e2d2aa'], canvas: ['#f0e2c8'], hatchTop: [mixHex(C.deck, '#5a4030', 0.25)],
    funnel: [C.trim === '#f6efe0' ? '#c8452f' : C.trim], soot: ['#26242c'], lamp: ['#ffd27a', { emissive: '#ffb84a' }], ring: ['#ff6f61'],
    // inside
    inner: ['#f4ead8', { emissive: '#6a5a46' }], frame: ['#c8a072', { emissive: '#4a3826' }], sole: ['#b8865a', { emissive: '#4a3220' }],
    ceil: ['#f8f0e2', { emissive: '#8a7c66' }], bunk: ['#c8946a'], cushion: ['#5a8ac0'], cushionB: ['#d86a5a'], stove: ['#2a2a32'],
    cargo: ['#c49a62'], cargoB: ['#9a7448'], sack: ['#e0cfa0'], engine: ['#4a6a8a'], engineB: ['#2c3644'], copper: ['#d07a48'], lampIn: ['#fff0c0', { emissive: '#ffd890' }],
    glassIn: ['#bfe0f0', { emissive: '#7fb8d8' }], bulk: ['#e6d6b8', { emissive: '#5e5040' }], tread: ['#c89a6a', { emissive: '#3a2818' }],
  };
}

export function drawShip(design, sol, { low = false, part = 'exterior', anchors: given = null } = {}) {
  const L = linesOf(design, sol);
  const houses = houseShapes(L, sol);
  const holes = holesOf(L, sol, houses);
  const g = new Geo();
  if (part === 'interior') {
    const movers = drawInside(g, L, sol, houses, holes, { low, anchors: given });
    return { geo: g, movers, anchors: null, lines: L, houses, holes };
  }
  drawHull(g, L, sol, { low });
  drawPorts(g, L, sol, { low });
  drawDeck(g, L, sol, holes, { low });
  drawDeckLadders(g, L, sol, houses, holes, { low });
  for (const H of houses) drawHouse(g, L, H, sol, { low });
  const rig = rigOf(L, sol, houses);
  const rigMovers = drawRig(g, L, sol, rig, { low });
  const { movers, anchors } = drawGear(g, L, sol, houses, holes, { low });
  const board = boardingOf(L, sol);
  anchors.masts = rig.masts;
  anchors.sprit = rig.sprit;
  anchors.bow = rig.stemHead;
  anchors.stern = [0, L.sheerY(L.zStern), L.zStern];
  anchors.boarding = board.flatMap((b) => [[-(L.deckHalf(b.z) - 0.3), b.z], [L.deckHalf(b.z) - 0.3, b.z]]);
  anchors.gaps = board;
  // the fittings one goes to and uses (fittings.js): placed where the walk reaches, and what of them is not drawn yet
  const F = fittingsOf(design, sol, { L, houses, holes, anchors });
  F.draw(g, { low });
  anchors.fittingObstacles = F.obstacles;
  // the side ladders (the way up from the water at the boarding gap), so the game and the tests can find them
  anchors.sideLadders = (F.drawn ?? []).filter((d) => d.kind === 'sideLadder');
  // the lids over the openings in the deck, shown while the inside is not drawn (from afar, from the slip): no well
  // seen into an empty hull
  const covers = new Geo();
  covers.identity();
  for (const h of holes) {
    if (h.trunk || h.inHouse) continue;
    const x = h.x ?? 0, half = h.half ?? 0.4, zm = (h.z0 + h.z1) / 2, y = L.deckY(zm) + L.camberAt(zm, x) + (h.coaming ?? 0);
    covers.box('hatchTop', x - half - 0.02, y, h.z0 - 0.02, x + half + 0.02, y + 0.04, h.z1 + 0.02);
  }
  // the far shape: the hull, its deck and houses, the masts and the bowsprit (the sails hang on the booms, which stay)
  const far = new Geo();
  drawHull(far, L, sol, { low: true });
  drawDeck(far, L, sol, [], { low: true });
  for (const H of houses) drawHouse(far, L, H, sol, { low: true });
  far.identity();
  for (const m of rig.masts) far.cyl('spar', 0, m.at[2], m.radius, m.at[1], m.top[1], 6, m.radius * 0.6);
  if (rig.sprit) far.rod('spar', rig.sprit.from, rig.sprit.end, 0.07 + 0.004 * L.length, 5);
  return { geo: g, movers: [...movers, ...rigMovers], anchors, lines: L, houses, holes, fittings: F.list, covers, far };
}
