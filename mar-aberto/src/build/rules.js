// The two architectures as data: which modules each time has, how often each is wanted (whole-number weights),
// where each may stand, and which may stand beside, above or below which. The solver (solve.js) reads only this;
// the meshes (past.js, future.js) draw what it decides.
//
// A face is the outside of one cell on one side (n, e, s, w). Its situation, given to `where`:
//   storey     0 on the column's lowest cell, 1 above it, and so on
//   top        nothing stands on this cell
//   below      the face under this one is outside too (a wall below it)
//   frontOk    open, level ground in front, near the floor's height: somewhere a door can open onto
//   frontOpen  nothing built in front (any height)
//   overRoof   a lower roof meets this wall right under it
//   stairOk    an outside stair fits: storey 1, with the two faces under it and to its left outside and open
//   pilotis    in front is a ground storey opened into stilts or an arcade, not the open air
//   round      the cell stands alone at its storey: it is drawn as a round tower
//   stilts     the cell stands on stilts over the water
// The first module of each list is the plain one: it fits beside anything, and it is what a cell falls back to
// when the rules contradict themselves.

const any = () => true;

export const STYLES = {
  past: {
    name: 'vila de pescadores',
    face: {
      modules: ['plain', 'window', 'flowers', 'small', 'door', 'balcony', 'stair', 'nets'],
      weight: { plain: 4, window: 7, flowers: 2, small: 2, door: 1, balcony: 2, stair: 2, nets: 1 },
      where: {
        plain: any,
        window: (f) => !f.overRoof,
        flowers: (f) => f.storey >= 1 && !f.overRoof,
        small: any,
        door: (f) => f.storey === 0 && f.frontOk,
        balcony: (f) => f.storey >= 1 && f.below && !f.overRoof,
        stair: (f) => f.stairOk && !f.overRoof && !f.round,
        nets: (f) => f.storey === 0 && f.frontOpen && !f.round && !f.stilts,
      },
      // upper: the modules that may stand under it (when the face under it is outside too). Windows line up:
      // a window stands only over another opening; a balcony over a wall or a door; an outside stair over the
      // bare wall it runs down.
      above: {
        window: ['window', 'flowers', 'door', 'balcony', 'stair'],
        flowers: ['window', 'flowers', 'door', 'balcony', 'stair'],
        balcony: ['plain', 'window', 'door', 'small', 'nets'],
        stair: ['plain'],
      },
      // Never side by side on one wall at one storey: openings keep a rhythm (a window, a wall, a window).
      apart: [['window', 'window'], ['window', 'flowers'], ['flowers', 'flowers'], ['window', 'balcony'], ['flowers', 'balcony'],
        ['balcony', 'balcony'], ['balcony', 'stair'], ['window', 'stair'], ['flowers', 'stair'], ['stair', 'stair'],
        ['door', 'door'], ['door', 'balcony'], ['small', 'small'], ['nets', 'nets'], ['door', 'stair']],
      // The outside stair runs down along the wall to its left: that wall stays bare.
      stairFoot: ['plain'],
    },
    // Each outside corner of a building: plain whitewash, or dressed stone quoins all the way up.
    corner: { modules: ['plain', 'quoin'], weight: { plain: 3, quoin: 2 } },
    // Each roof wing (a rectangle of the top): gabled, hipped, a lean-to against a taller wall, or a flat terrace
    // with a parapet where it meets a taller part of the house. A round tower's top is a cone (drawn, not chosen).
    wing: { modules: ['gable', 'hip', 'shed', 'terrace'], weight: { gable: 6, hip: 3, shed: 2, terrace: 2 } },
    // A ground-storey cell under another may open into an arcade of stone arches.
    open: { modules: ['closed', 'arcade'], weight: { closed: 6, arcade: 1 } },
    // On each top cell: nothing, a chimney, or a dormer window. One chimney a wing at most, never two together.
    roof: {
      modules: ['none', 'chimney', 'dormer'],
      weight: { none: 14, chimney: 2, dormer: 2 },
      where: { none: any, chimney: (r) => !r.round, dormer: (r) => r.eaveSide },
      apart: [['chimney', 'chimney'], ['dormer', 'dormer'], ['chimney', 'dormer']],
      oncePerWing: ['chimney'],
      oncePerBuilding: [],
    },
  },

  future: {
    name: 'solar',
    face: {
      modules: ['plain', 'band', 'glass', 'door', 'balcony', 'porthole', 'fins'],
      weight: { plain: 5, band: 3, glass: 3, door: 1, balcony: 3, porthole: 2, fins: 1 },
      where: {
        plain: any,
        band: (f) => !f.overRoof,
        glass: any,
        door: (f) => f.storey === 0 && f.frontOk,
        balcony: (f) => f.storey >= 1 && !f.overRoof && !f.round && (f.below || f.overPilotis),
        porthole: any,
        fins: (f) => f.storey >= 1 && !f.overRoof && !f.round,
      },
      // A glass bay rises from the ground or from a door, and does not start halfway up a wall.
      above: {
        glass: ['glass', 'door', 'fins'],
        fins: ['glass', 'fins', 'door'],
        porthole: ['plain', 'porthole', 'band'],
        balcony: ['plain', 'band', 'glass', 'door', 'balcony', 'fins'],
      },
      apart: [['door', 'door'], ['porthole', 'porthole'], ['balcony', 'porthole'], ['door', 'balcony']],
      // A ribbon window runs on along the wall: beside it only more ribbon, glass, or a door.
      along: { band: ['band', 'glass', 'door', 'fins'] },
      stairFoot: ['plain'],
    },
    // Each outside corner is rounded; where the walls on both sides are glass or ribbon, the glass wraps it.
    corner: { modules: ['round', 'glass'], weight: { round: 2, glass: 3 }, glassFaces: ['band', 'glass', 'fins'] },
    // A ground-storey cell under another may open into stilts.
    open: { modules: ['closed', 'pilotis'], weight: { closed: 5, pilotis: 2 } },
    roof: {
      modules: ['deck', 'garden', 'tree', 'panels', 'skylight', 'spinner', 'dome'],
      weight: { deck: 3, garden: 4, tree: 2, panels: 4, skylight: 1, spinner: 1, dome: 6 },
      // A round tower's top is a dome, a garden or a tree; the square tops take the rest.
      where: { deck: (r) => !r.round, garden: any, tree: any, panels: (r) => !r.round, skylight: (r) => !r.round, spinner: (r) => r.storeys >= 2 && !r.round, dome: (r) => r.round },
      // No tree shading the panels or crowding another tree; one spinner a building.
      apart: [['tree', 'tree'], ['tree', 'panels'], ['spinner', 'spinner'], ['skylight', 'skylight'], ['spinner', 'tree']],
      oncePerWing: [],
      oncePerBuilding: ['spinner'],
    },
  },
};

export const DIRS = {
  n: { d: [0, -1], u: [-1, 0] },
  e: { d: [1, 0], u: [0, -1] },
  s: { d: [0, 1], u: [1, 0] },
  w: { d: [-1, 0], u: [0, 1] },
};
export const DIR_NAMES = ['n', 'e', 's', 'w'];
