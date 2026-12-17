// The house's models of the new picture (stage 4, part 5): Heitor's bedroom and kitchen-living room, the neighbourhood pharmacy
// and the bit of street between them. Made and painted in Blender by script (tools/casa/, assets/casa/*.glb).
//
// This file is the house's table. The loader and the swap are models/swap.js (the house's files load with the posto's, all or
// nothing); scenes/casa.js places them, since the house is not a layout of entities:
//  - interior, farmacia, rua: in the world's frame (each holds the large surfaces of its rooms and the kits of furniture);
//  - porta-madeira, porta-farmacia, relogio, poste: placed like the props they replace (the street lamp twice).
// What rides on what the game moves: the doors' leaves (`folha`, on the door's pivot) and the phone's handset (`fone`, on the group
// that trembles when it rings). What stays the game's own in both pictures: the lamps' glow, the answering machine's light, the Sun
// sticker on the fridge, the clock's hands, the white bottle on the counter, the window glass, the road's dashes, the battery cards
// and their hooks, the pharmacy's glowing crosses, the neighbour's lit window and the parked car (it wears its own model).

/** Only read by the code (scenes/casa.js places them): assets/casa/<name>.glb. */
export const CASA_FILES = ['interior', 'farmacia', 'rua', 'porta-madeira', 'porta-farmacia', 'relogio', 'poste'];
/** Out of the shadow passes: the floors and the ground (nothing under them to shade). */
const NO_SHADOW = new Set(['quarto-piso', 'cozinha-piso', 'cozinha-ladrilho', 'farmacia-piso', 'rua-terra', 'rua-calcada', 'rua-asfalto']);

/** The area of a node of the world's files (its name says it): the dark of that area tints it, as it tints the procedural parts. */
export function areaOfNode(node = '') {
  if (/^quarto/.test(node)) return 'quarto';
  if (/^(cozinha|sala|mesa|fone)/.test(node)) return 'cozinha';
  if (/^farmacia/.test(node)) return 'farmacia';
  return 'rua';
}

/** The nodes of a model that ride on a part the game moves: node -> (the handles casa.js gives) -> [{ parent, hide }]. */
const RIDERS = {
  folha: (ph) => (ph?.pivot && ph.leaf ? [{ parent: ph.pivot, hide: [ph.leaf] }] : []),
  fone: (ph) => (ph?.fone && ph.foneMesh ? [{ parent: ph.fone, hide: [ph.foneMesh] }] : []),
};

export const CASA = { dir: 'casa', models: [], world: [], parts: CASA_FILES, noShadow: NO_SHADOW, modelOf: () => null, riders: RIDERS };
