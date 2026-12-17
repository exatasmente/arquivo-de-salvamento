// The vehicles' models of the new picture (stage 4, part 3): the three car styles, the box truck and the delivery bike. Made and
// painted in Blender by script (tools/veiculos/, assets/veiculos/*.glb). No real make or model: generic shapes, no badge, blank plates.
//
// This file is the vehicles' table. The loader is models/swap.js (the vehicles load with the store and the apron, all or nothing);
// the dressing of each car and bike as it is built is models/veiculos/wear.js. A vehicle is not an entity of the layout: the game
// builds them all night (models/car.js, models/moto.js), so each one wears its style's model, shared (geometry, texture, material).

/** One file per style (assets/veiculos/<name>.glb). Only read by the code, never placed by the posto. */
export const VEHICLE_MODELS = ['sedan', 'hatch', 'perua', 'caminhao', 'moto'];
/** The nodes painted in the car's own colour (the texture is a light neutral there; one shared material per colour). */
export const PAINTED = new Set(['carroceria', 'porta', 'tampa', 'pintura']);
/** The glass (the car with dark glass takes a darker material). */
export const GLASS = new Set(['vidro', 'porta-vidro']);
/** Where the driver's door hangs in the new picture (z of the hinge): the model's door, right behind the front wheel arch. */
export const DOOR_HINGE = { sedan: 0.92, hatch: 0.72, perua: 1.02, caminhao: 2.95 };

export const VEICULOS = { dir: 'veiculos', models: [], world: [], parts: VEHICLE_MODELS, modelOf: () => null };
