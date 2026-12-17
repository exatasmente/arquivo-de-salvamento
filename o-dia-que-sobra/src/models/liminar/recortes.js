// The cutouts of the 1998 promotion (the "Promoters") and the iron rack they are kept in, under tarps. Flat cardboard, printed on both sides:
// no body, no joint, no face that moves. The only things that change are where a cutout stands and the printed smile (three textures).
//
// One description, two pictures:
//   SHAPES (below, plain JSON between the two markers) is the outline of each cutout, what is printed on its front and its back, where the
//   mouth is, and the shapes of the rack and of the tarps. This file builds the procedural pieces from it (the 1998 mode, and the new picture
//   until the models arrive); tools/liminar-promotores/models.py reads the very same block to make the models of the new picture
//   (assets/liminar-promotores/*.glb), so the two never disagree.
//   The printed smile is the game's own small plane over the mouth in both pictures (setSmile 0, 1, 2), like the Sun faces of the sign.
//
//   const M = createRecortes(r);           // once per render: follows r.mode, loads the models the first time they are wanted in the new picture
//   const c = M.cutout('frentista');       // { root, setSmile(k), apply(map) }; c.root faces +z
//   const g = M.rack();                    // { root, setSlot(i, 'coberto' | 'vazio'), slotX(i) }
//   M.want();                              // the first cutout or the rack is in the world: fetch the models (only in the new picture)
//
// Nothing here reads a clock or draws an unseeded number; the 1998 mode never downloads a model. three comes from the render (r.THREE), never imported.
import { canvasTexture, lift } from '../../scenes/paint.js';

/*SHAPES-BEGIN*/
export const SHAPES = {
  "espessura": 0.03,
  "papelao": "#9b7a52",
  "apoio": { "w": 0.09, "h": 0.98, "t": 0.008, "c": [0, 0.47, -0.155], "rx": 0.29 },
  "recortes": {
    "frentista": {
      "contorno": [[-0.15,0],[-0.03,0],[0,0.74],[0.03,0],[0.15,0],[0.16,0.08],[0.15,0.42],[0.17,0.82],[0.215,0.84],[0.235,0.9],[0.25,1.05],[0.25,1.25],[0.23,1.38],[0.17,1.45],[0.075,1.48],[0.065,1.54],[0.1,1.58],[0.105,1.66],[0.13,1.675],[0.13,1.7],[0.1,1.71],[0.09,1.77],[-0.09,1.77],[-0.1,1.71],[-0.13,1.7],[-0.13,1.675],[-0.105,1.66],[-0.1,1.58],[-0.065,1.54],[-0.075,1.48],[-0.17,1.45],[-0.23,1.38],[-0.25,1.25],[-0.25,1.05],[-0.235,0.9],[-0.215,0.84],[-0.17,0.82],[-0.15,0.42],[-0.16,0.08]],
      "boca": { "c": [0, 1.566], "w": 0.11, "h": 0.046, "pele": "#c89a76" },
      "frente": [
        ["r", [-0.3,0,0.3,1.9], "#2b3550"],
        ["r", [-0.3,1.44,0.3,1.9], "#e9dfc8"],
        ["r", [-0.16,0,-0.03,0.07], "#1a1a1c"], ["r", [0.03,0,0.16,0.07], "#1a1a1c"],
        ["p", [[-0.26,0.82],[0.26,0.82],[0.26,1.4],[0.17,1.46],[0.08,1.49],[-0.08,1.49],[-0.17,1.46],[-0.26,1.4]], "#e9dfc8"],
        ["p", [[-0.17,0.8],[0.17,0.8],[0.175,1.38],[0.07,1.46],[0.03,1.2],[-0.03,1.2],[-0.07,1.46],[-0.175,1.38]], "#d9822b"],
        ["r", [-0.17,0.955,0.17,0.985], "#e8c23a"], ["r", [-0.17,0.9,0.17,0.92], "#e8c23a"],
        ["r", [-0.17,0.8,0.17,0.84], "#1a1a1c"],
        ["l", [0.215,1.3,0.225,0.92,0.012], "#cfc4aa"],
        ["e", [0.225,0.875,0.03,0.042], "#c89a76"],
        ["l", [-0.23,1.08,0.0,1.17,0.075], "#e1d6bd"],
        ["e", [0.02,1.18,0.036,0.036], "#c89a76"],
        ["p", [[0.0,1.155],[0.1,1.24],[0.125,1.335],[0.098,1.345],[0.07,1.265],[-0.012,1.21]], "#2a2a2c"],
        ["l", [0.0,1.15,0.06,1.2,0.026], "#b8432b"],
        ["e", [-0.09,1.32,0.036,0.036], "#e8c23a"], ["e", [-0.09,1.32,0.022,0.022], "#d9822b"],
        ["r", [-0.045,1.46,0.045,1.56], "#b88a68"],
        ["e", [0.1,1.62,0.016,0.03], "#c89a76"], ["e", [-0.1,1.62,0.016,0.03], "#c89a76"],
        ["e", [0,1.615,0.1,0.11], "#c89a76"],
        ["p", [[-0.1,1.668],[0.1,1.668],[0.092,1.77],[-0.092,1.77]], "#d9822b"],
        ["r", [-0.13,1.665,0.13,1.705], "#b86a1e"],
        ["e", [0,1.728,0.022,0.022], "#e8c23a"],
        ["e", [-0.04,1.628,0.02,0.013], "#efe8d8"], ["e", [0.04,1.628,0.02,0.013], "#efe8d8"],
        ["e", [-0.038,1.628,0.009,0.01], "#1a1a1c"], ["e", [0.042,1.628,0.009,0.01], "#1a1a1c"],
        ["l", [-0.066,1.653,-0.018,1.66,0.008], "#3a2a1c"], ["l", [0.018,1.66,0.066,1.653,0.008], "#3a2a1c"],
        ["l", [0.0,1.625,0.008,1.592,0.01], "#a87a58"],
        ["e", [-0.062,1.594,0.02,0.012], "#d6896c"], ["e", [0.062,1.594,0.02,0.012], "#d6896c"]
      ],
      "verso": [
        ["r", [-0.3,0,0.3,1.9], "#2b3550"],
        ["r", [-0.3,1.44,0.3,1.9], "#e9dfc8"],
        ["r", [-0.16,0,-0.03,0.07], "#1a1a1c"], ["r", [0.03,0,0.16,0.07], "#1a1a1c"],
        ["p", [[-0.26,0.82],[0.26,0.82],[0.26,1.4],[0.17,1.46],[0.08,1.49],[-0.08,1.49],[-0.17,1.46],[-0.26,1.4]], "#e1d6bd"],
        ["p", [[-0.175,0.8],[0.175,0.8],[0.175,1.4],[-0.175,1.4]], "#c9772a"],
        ["r", [-0.175,0.955,0.175,0.985], "#e8c23a"],
        ["e", [0,1.17,0.075,0.075], "#e8c23a"], ["e", [0,1.17,0.05,0.05], "#c9772a"],
        ["e", [0.225,0.875,0.03,0.042], "#b88a68"], ["e", [-0.225,0.875,0.03,0.042], "#b88a68"],
        ["r", [-0.045,1.46,0.045,1.56], "#b88a68"],
        ["e", [0,1.615,0.1,0.11], "#2a1d14"],
        ["p", [[-0.1,1.66],[0.1,1.66],[0.092,1.77],[-0.092,1.77]], "#d9822b"],
        ["r", [-0.1,1.66,0.1,1.69], "#b86a1e"]
      ]
    },
    "caixa": {
      "contorno": [[-0.27,0],[0.27,0],[0.27,0.95],[0.2,0.97],[0.22,1.05],[0.23,1.25],[0.215,1.37],[0.16,1.44],[0.1,1.47],[0.12,1.55],[0.115,1.68],[0.08,1.75],[0,1.77],[-0.08,1.75],[-0.115,1.68],[-0.12,1.55],[-0.1,1.47],[-0.16,1.44],[-0.215,1.37],[-0.23,1.25],[-0.22,1.05],[-0.2,0.97],[-0.27,0.95]],
      "boca": { "c": [0, 1.558], "w": 0.1, "h": 0.042, "pele": "#a8775a" },
      "frente": [
        ["r", [-0.3,0,0.3,1.9], "#e9dfc8"],
        ["r", [-0.27,0,0.27,0.95], "#c9452e"],
        ["r", [-0.27,0.9,0.27,0.95], "#e8c23a"],
        ["r", [-0.27,0.16,0.27,0.2], "#e8c23a"],
        ["e", [0,0.53,0.125,0.125], "#e8c23a"], ["e", [0,0.53,0.085,0.085], "#d9822b"],
        ["r", [-0.27,0,0.27,0.03], "#7a2a1c"],
        ["p", [[-0.23,0.95],[0.23,0.95],[0.23,1.36],[0.16,1.44],[0.07,1.47],[-0.07,1.47],[-0.16,1.44],[-0.23,1.36]], "#e8c23a"],
        ["l", [-0.205,1.3,-0.13,0.99,0.07], "#d1aa2c"], ["l", [0.205,1.3,0.13,0.99,0.07], "#d1aa2c"],
        ["e", [-0.12,0.975,0.042,0.028], "#a8775a"], ["e", [0.12,0.975,0.042,0.028], "#a8775a"],
        ["e", [-0.09,1.3,0.035,0.035], "#b8432b"], ["e", [-0.09,1.3,0.022,0.022], "#e8c23a"],
        ["e", [0,1.625,0.12,0.14], "#2a1d14"], ["r", [-0.12,1.46,0.12,1.6], "#2a1d14"],
        ["r", [-0.04,1.44,0.04,1.53], "#93664c"],
        ["p", [[-0.06,1.47],[0.06,1.47],[0,1.39]], "#efe8d8"],
        ["e", [0,1.612,0.088,0.105], "#a8775a"],
        ["p", [[-0.092,1.675],[0.092,1.675],[0.102,1.72],[0.0,1.765],[-0.102,1.72]], "#2a1d14"],
        ["e", [-0.088,1.585,0.009,0.009], "#e8c23a"], ["e", [0.088,1.585,0.009,0.009], "#e8c23a"],
        ["e", [-0.036,1.625,0.019,0.012], "#efe8d8"], ["e", [0.036,1.625,0.019,0.012], "#efe8d8"],
        ["e", [-0.034,1.625,0.009,0.01], "#1a1a1c"], ["e", [0.038,1.625,0.009,0.01], "#1a1a1c"],
        ["l", [-0.06,1.648,-0.016,1.656,0.007], "#1a120c"], ["l", [0.016,1.656,0.06,1.648,0.007], "#1a120c"],
        ["l", [0.0,1.62,0.007,1.588,0.009], "#8c5f44"],
        ["e", [-0.055,1.59,0.019,0.011], "#c0705a"], ["e", [0.055,1.59,0.019,0.011], "#c0705a"]
      ],
      "verso": [
        ["r", [-0.3,0,0.3,1.9], "#e9dfc8"],
        ["r", [-0.27,0,0.27,0.95], "#9b7a52"],
        ["r", [-0.24,0.08,0.24,0.86], "#86683f"],
        ["r", [-0.27,0.9,0.27,0.95], "#c9452e"],
        ["p", [[-0.23,0.95],[0.23,0.95],[0.23,1.36],[0.16,1.44],[0.07,1.47],[-0.07,1.47],[-0.16,1.44],[-0.23,1.36]], "#d9b232"],
        ["e", [0,1.63,0.125,0.15], "#2a1d14"], ["r", [-0.125,1.42,0.125,1.62], "#2a1d14"]
      ]
    },
    "motorista": {
      "contorno": [[-0.15,0],[-0.03,0],[0,0.76],[0.03,0],[0.15,0],[0.16,0.08],[0.155,0.44],[0.18,0.86],[0.19,1.05],[0.205,1.2],[0.235,1.3],[0.27,1.45],[0.28,1.62],[0.27,1.72],[0.255,1.84],[0.215,1.84],[0.2,1.72],[0.19,1.6],[0.17,1.5],[0.08,1.48],[0.065,1.54],[0.1,1.58],[0.105,1.68],[0.07,1.76],[-0.07,1.76],[-0.105,1.68],[-0.1,1.58],[-0.065,1.54],[-0.08,1.48],[-0.19,1.44],[-0.24,1.36],[-0.25,1.2],[-0.245,1.0],[-0.225,0.88],[-0.18,0.84],[-0.155,0.44],[-0.16,0.08]],
      "boca": { "c": [0, 1.548], "w": 0.1, "h": 0.04, "pele": "#d2a684" },
      "frente": [
        ["r", [-0.3,0,0.3,1.9], "#3d5577"],
        ["r", [-0.3,1.44,0.3,1.9], "#e9dfc8"],
        ["r", [-0.16,0,-0.03,0.07], "#4a3020"], ["r", [0.03,0,0.16,0.07], "#4a3020"],
        ["l", [-0.09,0.08,-0.085,0.7,0.006], "#2f4462"], ["l", [0.09,0.08,0.085,0.7,0.006], "#2f4462"],
        ["p", [[-0.245,0.84],[0.19,0.84],[0.205,1.25],[0.18,1.45],[0.08,1.49],[-0.08,1.49],[-0.19,1.44],[-0.245,1.36]], "#8a5a32"],
        ["p", [[0.18,1.3],[0.24,1.3],[0.28,1.6],[0.27,1.71],[0.2,1.71],[0.19,1.5]], "#7c5029"],
        ["p", [[-0.05,0.86],[0.05,0.86],[0.06,1.47],[-0.06,1.47]], "#d8d0b8"],
        ["l", [-0.055,0.86,-0.06,1.47,0.008], "#6a4222"], ["l", [0.055,0.86,0.06,1.47,0.008], "#6a4222"],
        ["e", [0.235,1.74,0.036,0.042], "#d2a684"],
        ["l", [0.235,1.765,0.235,1.835,0.014], "#c8b048"], ["e", [0.235,1.772,0.013,0.013], "#8a8c8e"],
        ["e", [-0.232,0.862,0.03,0.042], "#d2a684"],
        ["e", [-0.11,1.32,0.034,0.034], "#e8c23a"], ["e", [-0.11,1.32,0.021,0.021], "#d9822b"],
        ["r", [-0.045,1.46,0.045,1.56], "#bc9070"],
        ["e", [0.1,1.62,0.016,0.03], "#d2a684"], ["e", [-0.1,1.62,0.016,0.03], "#d2a684"],
        ["e", [0,1.615,0.1,0.11], "#d2a684"],
        ["p", [[-0.1,1.66],[0.1,1.66],[0.095,1.72],[0.06,1.762],[-0.06,1.762],[-0.095,1.72]], "#4a3a2c"],
        ["e", [-0.04,1.628,0.02,0.013], "#efe8d8"], ["e", [0.04,1.628,0.02,0.013], "#efe8d8"],
        ["e", [-0.038,1.628,0.009,0.01], "#1a1a1c"], ["e", [0.042,1.628,0.009,0.01], "#1a1a1c"],
        ["l", [-0.066,1.653,-0.018,1.66,0.009], "#4a3a2c"], ["l", [0.018,1.66,0.066,1.653,0.009], "#4a3a2c"],
        ["l", [0.0,1.625,0.008,1.592,0.01], "#b08462"],
        ["l", [-0.038,1.578,0.038,1.578,0.015], "#4a3a2c"],
        ["e", [-0.062,1.594,0.02,0.012], "#dc917a"], ["e", [0.062,1.594,0.02,0.012], "#dc917a"]
      ],
      "verso": [
        ["r", [-0.3,0,0.3,1.9], "#3d5577"],
        ["r", [-0.3,1.44,0.3,1.9], "#e9dfc8"],
        ["r", [-0.16,0,-0.03,0.07], "#4a3020"], ["r", [0.03,0,0.16,0.07], "#4a3020"],
        ["p", [[-0.245,0.84],[0.19,0.84],[0.205,1.25],[0.18,1.45],[0.08,1.49],[-0.08,1.49],[-0.19,1.44],[-0.245,1.36]], "#7c5029"],
        ["p", [[0.18,1.3],[0.24,1.3],[0.28,1.6],[0.27,1.71],[0.2,1.71],[0.19,1.5]], "#7c5029"],
        ["l", [-0.2,1.12,0.18,1.12,0.01], "#6a4222"],
        ["e", [0.235,1.74,0.036,0.042], "#bc9070"], ["e", [-0.232,0.862,0.03,0.042], "#bc9070"],
        ["r", [-0.045,1.46,0.045,1.56], "#bc9070"],
        ["e", [0,1.62,0.1,0.11], "#4a3a2c"]
      ]
    }
  },
  "gabarito": {
    "vagas": 3, "largura": 0.55, "fundo": 0.4, "altura": 1.25,
    "ferro": "#3b3d3f", "ferrugem": "#6e3f22"
  },
  "lona": {
    "cor": "#3f5a78",
    "coberta": [[0.0,0.36,0.22],[0.08,0.31,0.17],[0.5,0.29,0.13],[1.1,0.28,0.12],[1.42,0.27,0.11],[1.52,0.16,0.1],[1.6,0.125,0.1],[1.74,0.11,0.09],[1.82,0.05,0.05]],
    "chao": [[0.0,0.42,0.3],[0.05,0.4,0.28],[0.11,0.3,0.2],[0.15,0.12,0.09]]
  }
};
/*SHAPES-END*/

export const CUTOUT_TYPES = Object.keys(SHAPES.recortes);
/** Which file draws what in the new picture (assets/liminar-promotores/<name>.glb). */
export const MODEL_FILES = [...CUTOUT_TYPES.map((t) => `recorte-${t}`), 'gabarito', 'lona'];

// ---------------------------------------------------------------------------------------------------- the print, drawn on a canvas
/** Draws one list of SHAPES primitives with `map(x, y) -> [px, py]` and a scale `s` (pixels per metre, for the widths). */
export function drawPrint(g, list, map, s) {
  for (const [k, a, color] of list) {
    g.fillStyle = color; g.strokeStyle = color;
    g.beginPath();
    if (k === 'r') { const [x0, y0] = map(a[0], a[3]), [x1, y1] = map(a[2], a[1]); g.rect(x0, y0, x1 - x0, y1 - y0); g.fill(); }
    else if (k === 'e') { const [cx, cy] = map(a[0], a[1]); g.ellipse(cx, cy, Math.max(0.5, a[2] * s), Math.max(0.5, a[3] * s), 0, 0, Math.PI * 2); g.fill(); }
    else if (k === 'p') { a.forEach(([x, y], i) => { const [px, py] = map(x, y); if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fill(); }
    else if (k === 'l') { const [x0, y0] = map(a[0], a[1]), [x1, y1] = map(a[2], a[3]); g.lineWidth = Math.max(1, a[4] * s); g.lineCap = 'round'; g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  }
}
/** The mouth at a smile level (0 a polite smile, 1 wide with teeth, 2 far too wide): a small canvas the size of SHAPES.boca. */
export function drawSmile(g, w, h, level, skin) {
  g.fillStyle = skin; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.42;
  const half = w * [0.24, 0.34, 0.47][level], drop = h * [0.22, 0.34, 0.46][level];
  g.fillStyle = '#5a1c18';
  g.beginPath(); g.moveTo(cx - half, cy - drop * 0.25);
  g.quadraticCurveTo(cx, cy + drop * 2.1, cx + half, cy - drop * 0.25);
  g.quadraticCurveTo(cx, cy + drop * (level ? 0.75 : 1.2), cx - half, cy - drop * 0.25);
  g.fill();
  if (level >= 1) {   // the teeth: a white band under the upper lip
    g.fillStyle = '#efe8d8';
    g.beginPath(); g.moveTo(cx - half * 0.85, cy - drop * 0.05);
    g.quadraticCurveTo(cx, cy + drop * (level === 2 ? 1.35 : 1.15), cx + half * 0.85, cy - drop * 0.05);
    g.quadraticCurveTo(cx, cy + drop * 0.7, cx - half * 0.85, cy - drop * 0.05);
    g.fill();
  }
  g.fillStyle = '#7a3a2c';   // the corners of the mouth
  g.fillRect(Math.round(cx - half) - 1, Math.round(cy - drop * 0.3), 2, 2); g.fillRect(Math.round(cx + half) - 1, Math.round(cy - drop * 0.3), 2, 2);
}

// ---------------------------------------------------------------------------------------------------- the procedural pieces
const PX = 128, PY = 256;          // each face of the print: 128 x 256 px (the 1998 mode's 64 to 128 px per object)
const X0 = -0.31, X1 = 0.31, Y1 = 1.9;
const uvOf = (x, y, back) => { const u = (x - X0) / (X1 - X0) * 0.5; return [back ? 1 - u : u, y / Y1]; };

/** A flat plate of the outline, `t` thick: the print in front (left half of the canvas), the print behind (right half), the cut edge in cardboard. */
export function plateGeometry(THREE, outline, t) {
  const pts = outline.map(([x, y]) => new THREE.Vector2(x, y));
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const pos = [], uv = [], nor = [];
  const push = (x, y, z, n, u) => { pos.push(x, y, z); nor.push(...n); uv.push(...u); };
  for (const [a, b, c] of tris) {
    for (const i of [a, b, c]) push(pts[i].x, pts[i].y, t / 2, [0, 0, 1], uvOf(pts[i].x, pts[i].y, false));
    for (const i of [a, c, b]) push(pts[i].x, pts[i].y, -t / 2, [0, 0, -1], uvOf(pts[i].x, pts[i].y, true));
  }
  const ccw = THREE.ShapeUtils.isClockWise(pts) ? -1 : 1;
  const edgeUV = [0.003, 0.003];        // the canvas corner is plain cardboard
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, n = [ccw * dy / l, -ccw * dx / l, 0];
    for (const [v, z] of [[p, t / 2], [p, -t / 2], [q, -t / 2], [p, t / 2], [q, -t / 2], [q, t / 2]]) push(v.x, v.y, z, n, edgeUV);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

const cache = new WeakMap();      // render -> { prints, smiles, mats }
function store(r) { let c = cache.get(r); if (!c) cache.set(r, (c = { prints: {}, smiles: {}, mats: {} })); return c; }
function printTexture(r, tipo) {
  const C = store(r); if (C.prints[tipo]) return C.prints[tipo];
  const S = SHAPES.recortes[tipo];
  const cv = document.createElement('canvas'); cv.width = PX * 2; cv.height = PY;
  const g = cv.getContext('2d');
  g.fillStyle = SHAPES.papelao; g.fillRect(0, 0, PX * 2, PY);
  const s = PY / Y1;
  const front = (x, y) => [(x - X0) / (X1 - X0) * PX, PY - y * s];
  const back = (x, y) => [PX * 2 - (x - X0) / (X1 - X0) * PX, PY - y * s];
  g.save(); g.beginPath(); g.rect(0, 0, PX, PY); g.clip(); drawPrint(g, S.frente, front, s); g.restore();
  g.save(); g.beginPath(); g.rect(PX, 0, PX, PY); g.clip(); drawPrint(g, S.verso, back, s); g.restore();
  g.fillStyle = SHAPES.papelao; g.fillRect(0, 0, 3, 3);       // (the corner the cut edge reads)
  return (C.prints[tipo] = canvasTexture(r, cv));
}
function smileMat(r, tipo, level) {
  const C = store(r), key = tipo + level; if (C.smiles[key]) return C.smiles[key];
  const b = SHAPES.recortes[tipo].boca, w = 32, h = Math.max(8, Math.round(32 * b.h / b.w));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  drawSmile(cv.getContext('2d'), w, h, level, b.pele);
  return (C.smiles[key] = lift(r.mat('#ffffff', { map: canvasTexture(r, cv) }), 1));
}
const matOf = (r, key, make) => { const C = store(r); return (C.mats[key] ??= make()); };

/** The easel strut on the back: a narrow board from the middle of the back down to the floor behind. */
function strutMesh(r) {
  const THREE = r.THREE;
  const A = SHAPES.apoio;
  const m = new THREE.Mesh(new THREE.BoxGeometry(A.w, A.h, A.t), matOf(r, 'apoio', () => r.mat('#86683f')));
  m.position.set(...A.c); m.rotation.x = A.rx;
  return m;
}

/** A tarp from a profile of rings [height, half width, half depth]: wrinkled by a seeded noise of the angle and the height. */
export function tarpGeometry(THREE, profile, seed = 1, sides = 14) {
  const pos = [], idx = [];
  const n = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453; return s - Math.floor(s); };
  profile.forEach(([y, rx, rz], i) => {
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, w = 1 + (n(k, i) - 0.5) * 0.16;
      pos.push(Math.cos(a) * rx * w, y + (i ? (n(i, k) - 0.5) * 0.02 : 0), Math.sin(a) * rz * w);
    }
  });
  for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides;
    idx.push(a, a + sides, b, b, a + sides, b + sides);
  }
  const top = pos.length / 3; const last = profile[profile.length - 1];
  pos.push(0, last[0] + 0.01, 0);
  for (let k = 0; k < sides; k++) idx.push((profile.length - 1) * sides + k, top, (profile.length - 1) * sides + (k + 1) % sides);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------------------------------- the models of the new picture
let loading = null, loaded = null;
/** Loads the five files once (the new picture only); resolves to Map(name -> [{ node, geo, map, colors }]) or null when one of them fails. */
export function loadRecortes(THREE) {
  return (loading ??= (async () => {
    const { GLTFLoader } = await import('../../../vendor/three/GLTFLoader.js');
    const out = new Map();
    for (const name of MODEL_FILES) {
      const url = new URL(`../../../assets/liminar-promotores/${name}.glb`, import.meta.url).href;
      const g = await new GLTFLoader().loadAsync(url);
      g.scene.updateMatrixWorld(true);
      const parts = [];
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        geo.computeBoundingSphere(); geo.computeBoundingBox();
        const map = o.material?.map ?? null;
        if (map) { map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 4; map.needsUpdate = true; }
        parts.push({ node: o.name, geo, map });
      });
      if (!parts.length) throw new Error('no mesh in ' + name);
      out.set(name, parts);
    }
    return out;
  })().then((m) => (loaded = m), (e) => { console.info(`recortes: os modelos não carregaram (${e?.message ?? e}); ficam os de papel pintado`); return (loaded = null); }));
}
export const recortesReady = () => loaded;

// ---------------------------------------------------------------------------------------------------- the pieces
/**
 * The manager of one render: every cutout and rack made through it follows the picture's mode (the models in the new picture once they are
 * in, the procedural pieces otherwise, only by visibility).
 */
export function createRecortes(r) {
  const THREE = r.THREE;
  const items = new Set();
  let map = null, wanted = false;
  const mode = () => (r.mode === 'novo' ? 'novo' : '1998');      // (a render without modes, the editor's, keeps the procedural pieces)
  const apply = () => { const on = mode() === 'novo' && map ? map : null; for (const it of items) it.apply(on); };
  const fetchNow = () => { if (map || !wanted || mode() !== 'novo') return; loadRecortes(THREE).then((m) => { if (m) { map = m; apply(); } }); };
  r.onMode?.(() => { fetchNow(); apply(); });
  const modelMat = (key, p) => matOf(r, 'glb:' + key + '/' + p.node, () => r.mat('#ffffff', { map: p.map }));

  /** One cutout (facing +z, feet at the origin). */
  function cutout(tipo) {
    const S = SHAPES.recortes[tipo]; if (!S) throw new Error('recorte? ' + tipo);
    const root = new THREE.Group(); root.name = 'recorte-' + tipo;
    const proc = new THREE.Group(); proc.name = 'papel';
    const plate = new THREE.Mesh(plateGeometry(THREE, S.contorno, SHAPES.espessura), matOf(r, 'print:' + tipo, () => r.mat('#ffffff', { map: printTexture(r, tipo) })));
    proc.add(plate, strutMesh(r));
    root.add(proc);
    const b = S.boca;
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), smileMat(r, tipo, 0));
    mouth.position.set(b.c[0], b.c[1], SHAPES.espessura / 2 + 0.002); mouth.name = 'sorriso';
    root.add(mouth);
    let model = null, level = 0;
    const it = {
      root, tipo,
      get level() { return level; },
      /** 0, 1 or 2: the printed smile. */
      setSmile(k) { level = Math.max(0, Math.min(2, k | 0)); mouth.material = smileMat(r, tipo, level); },
      apply(m) {
        if (m && !model) {
          model = new THREE.Group(); model.name = 'modelo';
          for (const p of m.get('recorte-' + tipo) || []) { const mesh = new THREE.Mesh(p.geo, modelMat('recorte-' + tipo, p)); mesh.userData.storeModel = true; model.add(mesh); }
          root.add(model);
        }
        proc.visible = !m; if (model) model.visible = Boolean(m);
      },
      dispose() { items.delete(it); },
    };
    items.add(it); it.apply(mode() === 'novo' ? map : null);
    return it;
  }

  /** The iron rack, its slots along x (slot 0 at the left), the boards' front toward +z; a tarp per slot, over the board or fallen at its foot. */
  function rack() {
    const G = SHAPES.gabarito, n = G.vagas, W = G.largura, D = G.fundo, H = G.altura, L = n * W;
    const root = new THREE.Group(); root.name = 'gabarito';
    const proc = new THREE.Group(); proc.name = 'papel';
    const iron = matOf(r, 'ferro', () => r.mat(G.ferro));
    const bar = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), iron); m.position.set(x, y, z); proc.add(m); };
    for (const z of [-D / 2 + 0.03, D / 2 - 0.03]) bar(L + 0.06, 0.04, 0.04, 0, 0.02, z);                  // the base rails
    for (let i = 0; i <= n; i++) { const x = -L / 2 + i * W; bar(0.035, 0.04, D, x, 0.03, 0); bar(0.035, H, 0.035, x, H / 2, -D / 2 + 0.03); bar(0.03, 0.5, 0.03, x, 0.27, D / 2 - 0.03); }
    bar(L + 0.06, 0.035, 0.035, 0, H, -D / 2 + 0.03);                                                     // the top rail, at the back
    bar(L + 0.06, 0.03, 0.03, 0, 0.5, D / 2 - 0.03);                                                     // the low stop in front
    root.add(proc);
    const tarpMat = matOf(r, 'lona', () => r.mat(SHAPES.lona.cor));
    const slots = [];
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + W * (i + 0.5);
      const cov = new THREE.Mesh(tarpGeometry(THREE, SHAPES.lona.coberta, 11 + i), tarpMat); cov.position.set(x, 0, 0);
      const fell = new THREE.Mesh(tarpGeometry(THREE, SHAPES.lona.chao, 21 + i), tarpMat); fell.position.set(x + 0.04, 0, D / 2 + 0.28); fell.rotation.y = 0.4 + i;
      proc.add(cov, fell);
      slots.push({ x, cov, fell, state: 'coberto', mCov: null, mFell: null });
    }
    let model = null;
    const show = (s) => {
      const m = Boolean(model?.visible);
      s.cov.visible = !m && s.state === 'coberto'; s.fell.visible = !m && s.state !== 'coberto';
      if (s.mCov) { s.mCov.visible = m && s.state === 'coberto'; s.mFell.visible = m && s.state !== 'coberto'; }
    };
    const it = {
      root, slots,
      slotX: (i) => slots[i].x,
      /** 'coberto' (the tarp over the board) or 'vazio' (the tarp fallen at the foot: the board is out, or came back uncovered). */
      setSlot(i, state) { const s = slots[i]; if (!s) return; s.state = state === 'coberto' ? 'coberto' : 'vazio'; show(s); },
      apply(m) {
        if (m && !model) {
          model = new THREE.Group(); model.name = 'modelo';
          for (const p of m.get('gabarito') || []) { const mesh = new THREE.Mesh(p.geo, modelMat('gabarito', p)); mesh.userData.storeModel = true; model.add(mesh); }
          const parts = m.get('lona') || [];
          const cov = parts.find((p) => p.node !== 'chao') || parts[0], fell = parts.find((p) => p.node === 'chao') || parts[0];
          for (const s of slots) {
            s.mCov = new THREE.Mesh(cov.geo, modelMat('lona', cov)); s.mCov.position.copy(s.cov.position);
            s.mFell = new THREE.Mesh(fell.geo, modelMat('lona', fell)); s.mFell.position.copy(s.fell.position); s.mFell.rotation.y = s.fell.rotation.y;
            model.add(s.mCov, s.mFell);
          }
          root.add(model);
        }
        proc.visible = !m; if (model) model.visible = Boolean(m);
        for (const s of slots) show(s);
      },
      dispose() { items.delete(it); },
    };
    items.add(it); it.apply(mode() === 'novo' ? map : null);
    return it;
  }

  return {
    cutout, rack,
    /** The first piece is in the world: fetch the models now (only in the new picture; the 1998 mode never downloads them). */
    want() { wanted = true; fetchNow(); },
    /** True while the models draw the pieces. */
    get active() { return Boolean(map) && mode() === 'novo'; },
  };
}
