// The apron's and the pumps' models of the new picture (stage 4, part 2): the four pumps (with their nozzles and valve wheels), the
// canopy's lamps, the bins by the pumps, the air and water post, the tall Sun sign and the breaker board; and, in the world's frame,
// the canopy (deck, fascia, underside, columns), the apron's concrete with the islands and the kerbs, and the shop's facade.
// Made and painted in Blender by script (tools/patio/, assets/patio/*.glb). And, in the old storeroom beside the service area (where
// the 1998 mode keeps the cardboard standee of the Sun), the replica of the mascot costume on its stand: `fantasia`, built by code
// from the Sol's head (tools/sol/fantasia.mjs), with the apron's files because the board in the service area is already this set's.
//
// This file is the apron's table: which files there are, which entity each one replaces and which nodes ride on what the game moves.
// The loader and the swap are models/swap.js, shared by every area (the 1998 mode keeps the procedural props, pixel for pixel).
// What stays the game's own, in both pictures: the pumps' displays (the plane that takes the value), their keys, fuel icons and Sun
// stickers, the sign's two Sun faces (the smile the game widens) and its price board, the board's labels, levers and lamps, the
// lamps' tubes, the bins' bags, the badge over pump 4 and every hit box.

/** Placed on entities (assets/patio/<name>.glb). */
export const PATIO_MODELS = ['bomba', 'luminaria-cobertura', 'lixeira', 'calibrador', 'placa-sol', 'quadro-forca'];
/** Placed in the world's frame. */
export const PATIO_WORLD = ['cobertura', 'chao', 'fachada', 'fantasia'];
/** Only read by the code: the nozzle's look, one node per fuel (models/swap.js, dressNozzle). */
export const PATIO_PARTS = ['bico'];
/** Out of the shadow passes: the ground, the canopy's deck and underside and the facade receive the lamps' shadows; their own
 *  would fall where nobody sees them (the columns, the pumps and the rest still cast). The costume in the storeroom neither: no lamp
 *  is lit there (the flashlight casts none). */
const NO_SHADOW = new Set(['chao', 'piso', 'guias', 'forro', 'fachada', 'parede', 'fantasia']);

/** The model that draws an entity in the new picture. A pump only with its four nozzles (the model has four holsters on each face). */
export function patioModelOf(type, p = {}, area) {
  switch (type) {
    case 'bomba': return p.comum !== false && p.aditivada !== false && p.etanol !== false && p.diesel !== false ? 'bomba' : null;
    case 'luminaria': return p.tipo === 'cobertura' ? 'luminaria-cobertura' : null;
    case 'lixeira': return area === 'bombas' ? 'lixeira' : null;
    case 'calibrador': case 'placa-sol': case 'quadro-forca': return type;
    default: return null;
  }
}

/** The nodes of a model that ride on a part the game moves: node -> (the placed prop's handles) -> [{ parent, hide }]. */
const RIDERS = {
  // the red hand wheel of the valve, on each face of the pump (the game turns it while the player holds the key)
  registro: (ph) => [ph?.valve, ph?.back?.valve].filter((v) => v?.root).map((v) => ({ parent: v.root, hide: [...v.root.children] })),
  // the breaker board's door (state.quadroAberto swings it)
  'porta-quadro': (ph) => (ph?.door ? [{ parent: ph.door, hide: [...ph.door.children] }] : []),
};

export const PATIO = { dir: 'patio', models: PATIO_MODELS, world: PATIO_WORLD, parts: PATIO_PARTS, noShadow: NO_SHADOW, modelOf: patioModelOf, riders: RIDERS };
