// The store's models of the new picture (stage 4, part 1): the room, the counters, the register, the camera monitor, the
// scanner, the gondolas and wall shelves, the fridges, the coffee machine, the poster's frame, the ceiling lamps, the clock,
// the shop door and the windows' frames. Made and painted in Blender by script (tools/models/ and tools/loja/, assets/loja/*.glb).
//
// This file is the store's table: which files there are, which entity each one replaces (only in the store, only at the size
// the model was made for) and which nodes ride on what the game moves. The loader and the swap are models/swap.js, shared by
// every area (the 1998 mode keeps the procedural props, pixel for pixel; see there).

/** The models (assets/loja/<name>.glb). `sala-loja` (floor, walls, ceiling) and `janelas-loja` are placed in the world's frame. */
export const STORE_MODELS = ['balcao-5.7', 'balcao-3.0', 'caixa-registradora', 'monitor', 'leitor', 'gondola-3.6',
  'prateleira-parede-2.4', 'prateleira-parede-1.6', 'prateleira-balcao-1.6', 'geladeira', 'cafeteira', 'cartaz-1.9', 'luminaria', 'relogio', 'porta-vidro-1.2'];
export const STORE_WORLD = ['sala-loja', 'janelas-loja'];
/** The room's floor and ceiling throw no shadow anyone can see (a lamp's map looks down from under the ceiling, onto the floor):
 *  out of the shadow passes, which the high tier draws four times a frame. */
const NO_SHADOW = new Set(['piso', 'forro']);

const near = (a, b) => Math.abs(Number(a) - b) < 0.011;
/** The model that draws an entity in the new picture: only in the store, only at the size the model was made for. */
export function storeModelOf(type, p = {}, area) {
  if (area !== 'loja') return null;
  switch (type) {
    case 'balcao': return near(p.comprimento, 5.7) ? 'balcao-5.7' : near(p.comprimento, 3) ? 'balcao-3.0' : null;
    case 'caixa-registradora': case 'monitor': case 'leitor': case 'geladeira': case 'cafeteira': case 'relogio': return type;
    case 'prateleira': return near(p.comprimento, 3.6) ? 'gondola-3.6' : null;
    case 'prateleira-parede': return near(p.comprimento, 2.4) ? 'prateleira-parede-2.4' : near(p.comprimento, 1.6) ? 'prateleira-parede-1.6' : null;
    case 'prateleira-balcao': return near(p.comprimento, 1.6) ? 'prateleira-balcao-1.6' : null;
    case 'cartaz': return near(p.largura, 1.9) && near(p.altura, 2) ? 'cartaz-1.9' : null;
    case 'luminaria': return p.tipo === 'fluorescente' ? 'luminaria' : null;
    case 'porta': return p.tipo === 'vidro' && near(p.largura, 1.2) ? 'porta-vidro-1.2' : null;
    default: return null;
  }
}

/** The nodes of a model that ride on a part the game moves: node -> (the placed prop's handles) -> [{ parent, hide }]. */
const RIDERS = {
  gaveta: (ph) => (ph?.gaveta ? [{ parent: ph.gaveta, hide: [...ph.gaveta.children] }] : []),
  folha: (ph) => (ph?.pivot && ph.leaf ? [{ parent: ph.pivot, hide: [ph.leaf] }] : []),
};

export const LOJA = { dir: 'loja', models: STORE_MODELS, world: STORE_WORLD, noShadow: NO_SHADOW, modelOf: storeModelOf, riders: RIDERS };
