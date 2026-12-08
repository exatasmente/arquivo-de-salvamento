// The buildings of the island: what the two build becomes architecture, by Wave Function Collapse.
//   solve(cells, { style, seed })            → the modules of every face, corner, roof wing and top (pure, Node too)
//   createBuildings(T, kit, { style, seed }) → { group, set(cells), update(t), walkable(gx, gz), taken(gx, gz) }
//   createGhost(T, kit, { style, seed })     → { group, show(cells, ok, { around }), hide() }
//   pick(origin, dir, { has, ground, reach }) → { add, remove, face, at }
export { solve, solveBuilding, components, makeWorld, toKeySet } from './solve.js';
export { STYLES } from './rules.js';
export { PALETTES } from './palette.js';
export { createBuildings, materials, STYLE_OF, styledCells } from './meshes.js';
export { createGhost } from './ghost.js';
export { pick } from './pick.js';
export { navOf, createNav } from './walk.js';
