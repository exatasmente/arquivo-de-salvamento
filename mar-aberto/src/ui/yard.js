// What the shipyard's screens share: the brushes one builds the ship with, the words for why a design cannot be
// launched, and for why an op was refused. Pure data and small functions (no DOM), used by the game and the panel.
import { CELL_COST, PARTS } from '../world/ship.js';

/** The things one puts on the ship, in the order the style key cycles them. */
export const BRUSHES = [
  { id: 'h', cell: 'h', name: 'casco', cost: CELL_COST.h },
  { id: 'c', cell: 'c', name: 'cabine', cost: CELL_COST.c },
  { id: 'helm', part: 'helm', name: PARTS.helm.name, cost: PARTS.helm.cost },
  { id: 'bridge', part: 'bridge', name: PARTS.bridge.name, cost: PARTS.bridge.cost },
  { id: 'mast', part: 'mast', name: PARTS.mast.name, cost: PARTS.mast.cost },
  { id: 'engine', part: 'engine', name: PARTS.engine.name, cost: PARTS.engine.cost },
  { id: 'davit', part: 'davit', name: PARTS.davit.name, cost: PARTS.davit.cost },
  { id: 'harpoonGun', part: 'harpoonGun', name: PARTS.harpoonGun.name, cost: PARTS.harpoonGun.cost },
  { id: 'cannon', part: 'cannon', name: PARTS.cannon.name, cost: PARTS.cannon.cost },
];

/** Why a design cannot be launched (ship.js flaw codes). */
export const FLAW_WORDS = {
  empty: 'o navio está vazio: ponha casco', small: 'curto demais: são três células de comprimento, no mínimo',
  apart: 'está em pedaços: tudo tem de se tocar', cabin: 'uma cabine ou um convés sem casco embaixo',
  part: 'uma peça fora do lugar', helm: 'falta o timão ou a ponte de comando', engine: 'falta o motor', cell: 'uma célula inválida',
};
/** Why the rules refused an op at the yard (the codes of haul, ship and float). */
export const YARD_WORDS = {
  yard: 'Não há estaleiro aí.', 'no-yard': 'Este porto é pequeno demais para ter estaleiro.', slip: 'O barco não está na carreira.', 'under-way': 'O barco está sob vigia: lance a âncora e solte o timão.',
  dinghy: 'Icem o bote a bordo antes.', far: 'O barco está longe: ancore-o a menos de 45 m da carreira.',
  cell: 'Aí não cabe uma célula.', taken: 'Já há algo aí.', need: 'Falta material.',
  empty: 'Nada aí para tirar.', part: 'A peça não cabe aí.', many: 'Já há peças demais desse tipo.', op: 'Não deu.',
  shallow: 'Falta água sob a carreira para este calado.', hold: 'O porão novo é menor que a carga: descarregue.',
  ...FLAW_WORDS,
};
