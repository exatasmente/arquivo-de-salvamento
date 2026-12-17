// What the two events of the cutouts (recortes-lonas, promotor-primeiro) ask of systems/liminar/promoters.js before they start. An event's `can`
// gets the game's ctx without the bus, so the system leaves its answer here (one game per page). Nothing else is kept.
let ask = null;
/** promoters.js: the function that answers { rack, leaving, out, rackAt }. */
export function answerPromotores(fn) { ask = fn; }
/** The events: the answer now (all false when the system is not there, as in a game without the expansion). */
export function promotoresNow() { return ask ? ask() : { rack: false, leaving: false, out: false, rackAt: null }; }
