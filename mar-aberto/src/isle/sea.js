// The sea of the archipelago: the videos' sea ("Um mar calculado e estilizado", mar() in the Breu's sets/ilha.js). A
// fixed set of waves (lengths from 12 m down by 0.93 each, deep-water speed slowed to 0.38, so it is calm), summed as
// Gerstner waves in the vertex shader; the fragment shader takes the normal of the sum and the crest mask and colours
// the water by view angle, by the sun and by the crest, with foam on the crests and a lapping band of foam at every
// shore. It is drawn with the kit's material, so it takes the sun, the shadows, the fog and the toon bands of the day.
//
// The mesh is a disc of rings round the eye (fine at the middle, coarse out to the horizon), moved with the eye in
// whole steps; the waves too short for a ring's spacing fade out there, so moving it does not swim. The eight islands
// nearest the eye are handed to the shaders: the waves die out near their shores (over 9 m from the waterline) and in
// their piers' lee (about half: the swell runs on under a pier), so the water never climbs the grass or a deck.
// At each shore the surf breaks in lines of white water that run in (`breakAt`, wider and further out in a ressaca,
// calmer on the lee side of an island), and a rocky shore churns white; the wash up the beach is shore.js's. `height(x, z, t)` is the CPU twin of the vertex
// shader, for what floats (the boat). Quality: the computer gets 32 waves and a fine grid; the phone 10 and a coarse one.
import { islandsNear, wrapDx, terrainY } from '../world/island.js';
import { shelterOf } from './coast.js';

const MAR_N = 32, GERSTNER = 0.8, CALM = 0.38, SCALE = 0.62, LEN0 = 12;
/** Islands the shaders know about at once. */
/**
 * Shaders keep time in 32-bit floats. The sea's clock counts seconds since 1970 (about 1.8 billion), where such a
 * float moves in steps of two minutes: the waves would stand still and then jump. Everything that moves is given
 * this short time instead: the same clock, folded every 8192 s (steps under a millisecond), the same on both
 * devices, in the shader and in its CPU twin.
 */
export const SHORT_TIME = 8192;
export const shortTime = (t) => ((t % SHORT_TIME) + SHORT_TIME) % SHORT_TIME;

export const SEA_ISLANDS = 8;
const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function makeWaves() {
  const hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  const a0 = Math.atan2(-1, -0.32); // the main swell comes from the open sea in the south-south-east
  return Array.from({ length: MAR_N }, (_, i) => {
    const len = LEN0 * 0.93 ** i, k = (2 * Math.PI) / len;
    const a = i === 0 ? a0 : i <= 3 ? a0 + [0.62, -0.55, 1.0][i - 1] : a0 + (hash(i, 1) - 0.5) * 2 * (0.35 + 0.9 * (i / MAR_N));
    const omega = -CALM * Math.sqrt(9.8 * k);
    const amp = SCALE * (i === 0 ? 0.38 : i <= 3 ? [0.2, 0.16, 0.13][i - 1] : 0.3 * 0.32 * (len / 8) ** 1.25 * (0.8 + 0.4 * hash(i, 2)));
    return { kx: k * Math.cos(a), kz: k * Math.sin(a), k, omega, phase: i === 0 ? 0 : 2 * Math.PI * hash(i, 3), amp };
  });
}

const shoreR = (isl, a) => { let k = 1; for (const [amp, n, ph] of isl.lobes) k += amp * Math.sin(n * a + ph); return isl.r * k; };

/** How far (x, z) is from the nearest waterline, out to sea (negative inland), and that island. */
export function offshore(x, z) {
  let best = Infinity, isl = null;
  for (const s of islandsNear(x, z, 40)) {
    const dx = wrapDx(x - s.x), dz = z - s.z;
    if (Math.abs(dx) > s.reach + 40 || Math.abs(dz) > s.reach + 40) continue;
    const o = Math.hypot(dx, dz) - shoreR(s, Math.atan2(dz, dx));
    if (o < best) { best = o; isl = s; }
  }
  return { off: best, island: isl };
}

/**
 * How much of the waves is let be at (x, z): none where the water is shallow (the swell is spent before the beach,
 * and the breakers take over there), about half under a pier (the swell runs on under it), all of it over 3.5 m.
 */
export function calmAt(x, z) {
  let f = sm(0.15, 3.5, SURF.level - terrainY(x, z));
  for (const s of islandsNear(x, z, 30)) {
    const dx = wrapDx(x - s.x), dz = z - s.z;
    if (Math.abs(dx) > s.reach + 30 || Math.abs(dz) > s.reach + 30) continue;
    const p = s.dock, along = dx * p.c + dz * p.s, across = -dx * p.s + dz * p.c;
    const lee = 1 - (1 - sm(p.half + 0.3, p.half + 4, Math.abs(across))) * (1 - sm(p.d1 + 0.5, p.d1 + 5, along)) * sm(p.d0 - 3, p.d0, along);
    f = Math.min(f, 1 - 0.45 * (1 - lee));
  }
  return f;
}

/**
 * The surf, shared by the shader and the CPU: { ressaca, runup, swell } from the weather and where the swell comes
 * from (it runs with the wind), set by the world each frame.
 */
export const SURF = { ressaca: 0, runup: 0.5, swell: 1, dir: [1, 0], level: -0.5 };
/** Rocky shores: the islands of rock. */
export const isRocky = (isl) => (isl.kind === 'rocha' ? 1 : 0);
/** How exposed the shore at angle `a` of an island is to the swell: 1 facing it, about a tenth in its lee. */
export const exposure = (a) => Math.max(0.12, Math.min(1, 0.3 + 0.7 * -(Math.cos(a) * SURF.dir[0] + Math.sin(a) * SURF.dir[1])));
/** The surf's shape: [zone width, line spacing, period] for the ressaca now. */
export const surfShape = () => { const r = SURF.ressaca; return [7 + 16 * r + 2 * (SURF.swell - 1), 8 + 7 * r, 6.5 - 1.2 * r]; };
/** How high the breakers stand today: knee high on an ordinary day, well over a head in a ressaca. */
export const breakerH = () => 0.42 + 1.4 * SURF.ressaca + 0.18 * (SURF.swell - 1);
/** Where in the water the swell breaks: where it is about as deep as the wave is high (0..1). */
export const breakZone = (depth, H = breakerH()) => sm(H * 4, H * 1.6, depth) * sm(0.02, 0.2, depth);
/**
 * The breaker's bump at (x, z): the swell's lines run in parallel to the shore (`off` metres out from the dry shore,
 * angle `a` round the island) and stand up and break where the water is shallow enough; none in a lagoon behind a
 * restinga, nor up a river past its bar.
 */
export function breakAt(off, a, rock, expo, t, depth = 99, shelter = 0) {
  const [, L, P] = surfShape(), H = breakerH();
  const zone = breakZone(depth, H) * (1 - shelter) * sm(-8, -2, off);
  if (zone <= 0) return 0;
  const set = 0.55 + 0.45 * Math.sin(t * 0.15 + a * 1.3);
  const p = off / L + t / P + 0.35 * Math.sin(a * 5);
  const c = Math.max(0, Math.sin(2 * Math.PI * p)) ** 4;
  return H * 0.8 * zone * c * set * (0.5 + 0.5 * expo) * (1 - 0.6 * rock);
}
/** The wash on the beach at `d` metres inland of the still water's edge: { cover (0 dry), front, reach, since }. */
export function washAt(d, a, rock, expo, t) {
  const [, , P] = surfShape(), set = 0.55 + 0.45 * Math.sin(t * 0.15 + a * 1.3);
  const R = SURF.runup * expo * (0.6 + 0.4 * set) * (rock ? 0.6 : 1);
  const c = (((t / P + 0.35 * Math.sin(a * 5) + 0.15) % 1) + 1) % 1;
  // it runs up fast, slides back slower
  const front = R * (c < 0.32 ? Math.sin((c / 0.32) * Math.PI / 2) : Math.pow(1 - (c - 0.32) / 0.68, 1.4));
  return { cover: d < front ? 1 - d / Math.max(front, 1e-3) : 0, front, reach: R, since: c < 0.32 ? 0 : (c - 0.32) * P };
}

const GLSL = (N, FN) => /* glsl */ `
#define SEA_N ${N}
#define SEA_FN ${FN}
#define SEA_I ${SEA_ISLANDS}
uniform vec4 uSA[ SEA_N ];
uniform vec4 uSB[ SEA_N ];
uniform vec4 uSI[ SEA_I * 4 ];
uniform float uST, uSLevel, uSwell;
uniform vec4 uSurf;   // ressaca, runup, swell
uniform vec2 uSwellDir;
uniform sampler2D uFloor;   // the height of the bottom round the eye (world.js draws it from the islands' ground)
uniform vec4 uFloorBox;     // its west and north edges, its size in metres, its size in texels
// the bottom's height at g (packed in two channels, read by hand between four texels), and the lagoon flag
vec2 seaFloorTexel( vec2 uv ) { vec4 c = texture2D( uFloor, uv ); return vec2( ( c.r * 255.0 + c.g ) / 255.0 * 40.0 - 32.0, c.b ); }
vec2 seaFloor( vec2 g ) {
  vec2 uv = vec2( ( g.x - uFloorBox.x ) / uFloorBox.z, 1.0 - ( g.y - uFloorBox.y ) / uFloorBox.z );
  if ( uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0 ) return vec2( -30.0, 0.0 );
  vec2 px = uv * uFloorBox.w - 0.5, f = fract( px ), b = ( floor( px ) + 0.5 ) / uFloorBox.w, e = vec2( 1.0 / uFloorBox.w, 0.0 );
  vec2 a = mix( seaFloorTexel( b ), seaFloorTexel( b + e.xy ), f.x ), c = mix( seaFloorTexel( b + e.yx ), seaFloorTexel( b + e.xx ), f.x );
  return mix( a, c, f.y );
}
float seaSm( float a, float b, float v ) { float t = clamp( ( v - a ) / ( b - a ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
// how far out to sea from the nearest shore (x), the angle round that island (y), whether it is rocky (z), and how
// exposed that shore is to the swell (w)
vec4 seaOff( vec2 g ) {
  vec4 best = vec4( 1e5, 0.0, 0.0, 1.0 );
  for ( int i = 0; i < SEA_I; i ++ ) {
    vec4 A = uSI[ i * 4 ], B = uSI[ i * 4 + 1 ], C = uSI[ i * 4 + 2 ], D = uSI[ i * 4 + 3 ];
    vec2 d = g - A.xy;
    if ( abs( d.x ) > A.w + 60.0 || abs( d.y ) > A.w + 60.0 ) continue;
    float a = atan( d.y, d.x );
    float r = A.z * ( 1.0 + B.x * sin( 2.0 * a + B.y ) + B.z * sin( 3.0 * a + B.w ) + C.x * sin( 5.0 * a + C.y ) );
    float o = length( d ) - r;
    if ( o < best.x ) best = vec4( o, a, D.z, clamp( 0.3 + 0.7 * - dot( vec2( cos( a ), sin( a ) ), uSwellDir ), 0.12, 1.0 ) );
  }
  return best;
}
float seaCalmO( vec2 g, float depth ) {
  float f = seaSm( 0.15, 3.5, depth );
  for ( int i = 0; i < SEA_I; i ++ ) {
    vec4 A = uSI[ i * 4 ], C = uSI[ i * 4 + 2 ], D = uSI[ i * 4 + 3 ];
    vec2 d = g - A.xy;
    if ( abs( d.x ) > A.w + 30.0 || abs( d.y ) > A.w + 30.0 ) continue;
    float c = cos( C.z ), s = sin( C.z );
    float along = d.x * c + d.y * s, across = - d.x * s + d.y * c;
    float lee = 1.0 - ( 1.0 - seaSm( D.y + 0.3, D.y + 4.0, abs( across ) ) ) * ( 1.0 - seaSm( D.x + 0.5, D.x + 5.0, along ) ) * seaSm( C.w - 3.0, C.w, along );
    f = min( f, 1.0 - 0.45 * ( 1.0 - lee ) );
  }
  return f;
}
float seaCalm( vec2 g ) { return seaCalmO( g, uSLevel - seaFloor( g ).x ); }
// the surf: lines of breakers running in parallel to each shore, standing up and breaking where the water is about
// as deep as they are high (see sea.js breakAt, its twin)
vec3 seaSurfShape() { float r = uSurf.x; return vec3( 7.0 + 16.0 * r + 2.0 * ( uSurf.z - 1.0 ), 8.0 + 7.0 * r, 6.5 - 1.2 * r ); }
float seaBreakH() { return 0.42 + 1.4 * uSurf.x + 0.18 * ( uSurf.z - 1.0 ); }
float seaBreakP( float off, float a ) { vec3 S = seaSurfShape(); return off / S.y + uST / S.z + 0.35 * sin( a * 5.0 ); }
float seaBreakZone( float depth, float shelter, float off ) { float H = seaBreakH(); return seaSm( H * 4.0, H * 1.6, depth ) * seaSm( 0.02, 0.2, depth ) * ( 1.0 - shelter ) * seaSm( -8.0, -2.0, off ); }
float seaBreak( vec4 o, float depth, float shelter ) {
  float zone = seaBreakZone( depth, shelter, o.x );
  if ( zone <= 0.0 ) return 0.0;
  float set = 0.55 + 0.45 * sin( uST * 0.15 + o.y * 1.3 );
  float c = pow( max( 0.0, sin( 6.2831853 * seaBreakP( o.x, o.y ) ) ), 4.0 );
  return seaBreakH() * 0.8 * zone * c * set * ( 0.5 + 0.5 * o.w ) * ( 1.0 - 0.6 * o.z );
}
float seaLod( float k, float stp ) { return stp <= 0.0 ? 1.0 : smoothstep( 2.0, 4.0, 6.2831853 / ( k * stp ) ); }
vec3 seaPos( vec2 g, float stp, float f ) {
  vec3 p = vec3( g.x, uSLevel, g.y );
  for ( int i = 0; i < SEA_N; i ++ ) {
    vec4 a = uSA[ i ], b = uSB[ i ];
    float k = length( a.xy ), amp = b.x * f * seaLod( k, stp );
    float th = dot( a.xy, g ) + a.z * uST + a.w;
    // a blow lifts the waves (uSwell) but not their reach sideways, so a crest never folds over itself
    p.xz += b.y * amp * ( a.xy / k ) * cos( th );
    p.y += amp * uSwell * sin( th );
  }
  return p;
}
vec3 seaNormal( vec2 g, float stp, float f, int n ) {
  vec3 tx = vec3( 1.0, 0.0, 0.0 ), tz = vec3( 0.0, 0.0, 1.0 );
  for ( int i = 0; i < SEA_N; i ++ ) {
    if ( i >= n ) break;
    vec4 a = uSA[ i ], b = uSB[ i ];
    float k = length( a.xy ), amp = b.x * f * seaLod( k, stp );
    float th = dot( a.xy, g ) + a.z * uST + a.w;
    vec2 d = a.xy / k; float s = sin( th ), c = cos( th ), q = b.y * amp * s, ay = amp * uSwell;
    tx += vec3( - q * d.x * a.x, ay * a.x * c, - q * d.y * a.x );
    tz += vec3( - q * d.x * a.y, ay * a.y * c, - q * d.y * a.y );
  }
  return normalize( cross( tz, tx ) );
}
float seaCrest( vec2 g, float t, float stp, float f ) {
  float c = 0.0;
  for ( int i = 0; i < SEA_FN; i ++ ) { vec4 a = uSA[ i ], b = uSB[ i ]; c += b.z * f * seaLod( length( a.xy ), stp ) * sin( dot( a.xy, g ) + a.z * t + a.w ); }
  return c;
}
`;

const FRAG_HEAD = /* glsl */ `
// the ship's hull keeps the sea out: no water is drawn inside its waterplane (seen from its rooms, or down a hatch)
uniform mat4 uShipInv;
uniform vec3 uShipZ;
uniform float uShipHB[ 72 ];
float seaShipHalf( int i, float y ) {
  float k = clamp( ( y + 0.5 ) / 0.55, 0.0, 2.0 );
  int k0 = int( floor( min( k, 1.999 ) ) );
  float f = k - float( k0 );
  return mix( uShipHB[ i * 3 + k0 ], uShipHB[ i * 3 + k0 + 1 ], f );
}
varying float vSE2;
varying vec4 vSO;
varying vec2 vSE;
varying vec2 vSD;
uniform vec3 uSand;
uniform vec3 uSeaCol, uSeaDeep, uSeaLight, uSeaFoam, uSeaInk, uSeaSun, uSeaSunCol;
uniform float uSeaGlint, uSeaFoamOn;
varying vec2 vSG;
varying vec3 vSW;
`;
const FRAG_MAIN = /* glsl */ `
  if ( uShipZ.z > 0.5 ) {
    vec3 sl = ( uShipInv * vec4( vSW, 1.0 ) ).xyz;
    if ( sl.z > uShipZ.x && sl.z < uShipZ.y && sl.y < 3.0 ) {
      float f = ( sl.z - uShipZ.x ) / ( uShipZ.y - uShipZ.x ) * 24.0 - 0.5;
      int i0 = int( clamp( floor( f ), 0.0, 23.0 ) ), i1 = min( i0 + 1, 23 );
      float hb = mix( seaShipHalf( i0, sl.y ), seaShipHalf( i1, sl.y ), clamp( f - floor( f ), 0.0, 1.0 ) );
      if ( abs( sl.x ) < hb ) discard;
    }
  }
  vec2 sg = vSG;
  float sPix = max( fwidth( sg.x ), fwidth( sg.y ) );
  // the shore's distance, angle, rock and exposure, and the calm, from the vertices (cheap per pixel)
  vec4 sOA = vec4( vSO.x, atan( vSO.z, vSO.y ), vSO.w, vSE.x );
  float sOff = sOA.x, sAng = sOA.y;
  float sF = vSE.y;
  vec3 sN = seaNormal( sg, 4.0 * sPix, sF, SEA_FN );
  vec3 sV = normalize( cameraPosition - vSW );
  float sCrestRaw = vSE2;   // the crest mask, from the vertices (the grid is fine where it shows)
  float sGraze = smoothstep( 0.5, 0.97, 1.0 - clamp( dot( sN, sV ), 0.0, 1.0 ) );
  vec2 sLook = vSW.xz - cameraPosition.xz;
  float sTowards = pow( clamp( dot( sLook / max( length( sLook ), 1e-4 ), normalize( uSeaSun.xz + vec2( 1e-4 ) ) ), 0.0, 1.0 ), 2.0 );
  float sCrest = smoothstep( 0.35, 1.0, sCrestRaw );
  float sM = clamp( 0.62 * sGraze + 0.28 * sTowards * sGraze + 0.6 * sCrest, 0.0, 1.0 );
  // the toon: three flat tones by how a slope faces the sun, and the mix in two bands
  float sl = dot( sN, uSeaSun ) - uSeaSun.y, sw = fwidth( sl );
  float sTone = 0.84 + 0.16 * smoothstep( - 0.05 - sw, - 0.05 + sw, sl ) + 0.45 * smoothstep( 0.06 - sw, 0.06 + sw, sl );
  float sw1 = fwidth( sM );
  float sMq = 0.5 * ( smoothstep( 0.36 - sw1, 0.36 + sw1, sM ) + smoothstep( 0.72 - sw1, 0.72 + sw1, sM ) );
  sM = mix( sM, sMq, uToon );
  vec3 sCol = mix( uSeaDeep, uSeaLight, sM );
  sCol = mix( sCol, uSeaCol, 0.35 );
  sTone = mix( 1.0, sTone, uToon );
  sCol = sTone > 1.0 ? mix( sCol, uSeaLight, 0.55 * ( sTone - 1.0 ) ) : sCol * sTone;
  // the depth read from the colour: clear and pale over sand in the shallows, aqua over a few metres, deep blue
  // off the shelf (in steps, a little, in the toon day: the helmsman reads the lines like a chart)
  float sDep = vSD.x;
  float dq = sDep < 0.8 ? 0.0 : sDep < 2.5 ? 1.0 : sDep < 7.0 ? 2.0 : sDep < 16.0 ? 3.0 : 4.0;
  float dS = mix( sDep, ( dq + 0.5 ) * ( dq + 0.5 ) * 1.3, uToon * 0.55 );
  vec3 sClear = mix( uSand, uSeaLight, 0.42 );
  sCol = mix( sCol, uSeaLight, ( 1.0 - smoothstep( 1.5, 8.0, dS ) ) * 0.65 );
  sCol = mix( sCol, sClear, ( 1.0 - smoothstep( 0.1, 2.2, dS ) ) * 0.85 );
  sCol = mix( sCol, uSeaDeep * 0.78, smoothstep( 9.0, 26.0, dS ) * 0.55 );
  // foam on the crests
  // whitecaps: more and wider as the sea gets up
  float sSw = clamp( uSwell - 1.0, 0.0, 1.4 );
  float sFoam = smoothstep( 1.0 - 0.2 * sSw, 1.35 - 0.16 * sSw, sCrestRaw ) * ( 0.85 + 0.08 * sSw );
  // the shore: a band that laps, and a thin line that runs out and fades
  // the water's edge: a band of foam where it is only a hand deep, lapping
  float lap = 0.55 + 0.25 * sin( uST * 0.9 + sAng * 23.0 ) + 0.2 * sin( uST * 0.55 - sAng * 41.0 );
  float sBand = ( 1.0 - smoothstep( lap * 0.07, lap * 0.07 + 0.05 + 1.5 * fwidth( sDep ), sDep ) ) * ( 1.0 - vSD.y * 0.6 );
  sFoam = max( sFoam, sBand );
  // the surf: white water where the lines break and run in, a trail of foam behind each; on rocks, white churn
  {
    vec3 S = seaSurfShape();
    // where the lines break: white along the crest, and the white water rolling in behind it to the beach
    float zone = seaBreakZone( sDep, vSD.y, sOff ), bp = seaBreakP( sOff, sAng ), fp = fract( bp );
    float inner = ( 1.0 - smoothstep( 0.05, seaBreakH() * 2.0, sDep ) ) * ( 1.0 - vSD.y ) * seaSm( -8.0, -2.0, sOff );
    float strength = 0.8 + 0.2 * sOA.w + 0.3 * uSurf.x;
    float lineW = 0.14 + 0.05 * uSurf.x + 2.0 * sPix / S.y;
    float crest = seaSm( 0.25 - lineW, 0.25, fp ) * seaSm( 0.25 + lineW * 2.5, 0.25, fp );
    float trail = seaSm( 0.25, 0.3, fp ) * seaSm( 0.7, 0.32, fp ) * ( 0.6 + 0.4 * sin( sAng * 61.0 + bp * 3.0 ) );
    // the crest stands up white before it breaks (the lip), then the white water rolls in behind it
    float lip = crest * seaSm( seaBreakH() * 6.0, seaBreakH() * 3.5, sDep ) * ( 1.0 - vSD.y ) * seaSm( -8.0, -2.0, sOff ) * 0.6;
    float surf = max( max( crest * zone, lip ), trail * max( zone, inner ) * 0.9 ) * strength;
    float churn = sOA.z * seaSm( 5.0 + 4.0 * uSurf.x, 0.5, sOff ) * step( 0.0, sOff ) * ( 0.45 + 0.4 * sin( sAng * 47.0 + uST * 1.3 ) * sin( sOff * 2.1 - uST * 2.2 ) ) * ( 0.4 + 0.8 * strength );
    sFoam = max( sFoam, clamp( max( surf, churn ), 0.0, 1.0 ) );
  }
  float sFoamQ = smoothstep( 0.45 - fwidth( sFoam ), 0.45 + fwidth( sFoam ), sFoam );
  sFoam = mix( sFoam, sFoamQ, uToon ) * uSeaFoamOn;
  sCol = mix( sCol, uSeaFoam, sFoam * 0.9 );
  // the ink where a crest turns away from the eye, near (in the toon day)
  float sNV = dot( sN, sV ), sDist = length( cameraPosition - vSW );
  float sInk = uToon * 0.8 * ( 1.0 - smoothstep( 0.05, 0.05 + 1.5 * fwidth( sNV ), sNV ) ) * ( 1.0 - smoothstep( 14.0, 30.0, sDist ) );
`;

export function createSea(kit, { quality = 'alta' } = {}) {
  const T = kit.T;
  const phone = quality !== 'alta';
  const all = makeWaves();
  const waves = phone ? all.slice(0, 10) : all;
  let kA = 0; for (const w of waves) kA += w.k * w.amp;
  const q = GERSTNER / kA;
  let s2 = 0; for (const w of waves) s2 += (w.k * w.amp / kA) ** 2;
  const UA = waves.map((w) => new T.Vector4(w.kx, w.kz, w.omega, w.phase));
  const UB = waves.map((w) => new T.Vector4(w.amp, q, (w.k * w.amp / kA) / Math.sqrt(s2), 1));
  const UI = Array.from({ length: SEA_ISLANDS * 4 }, (_, i) => new T.Vector4(i % 4 === 0 ? 1e6 : 0, i % 4 === 0 ? 1e6 : 0, 0, 0));
  const U = {
    uSA: { value: UA }, uSB: { value: UB }, uSI: { value: UI }, uST: { value: 0 }, uSLevel: { value: -0.5 }, uSwell: { value: 1 }, uSurf: { value: new T.Vector4(0, 0.5, 1, 0) }, uSwellDir: { value: new T.Vector2(1, 0) }, uFloor: { value: null }, uFloorBox: { value: new T.Vector4(-1e5, -1e5, 1, 1) }, uShipInv: { value: new T.Matrix4() }, uShipZ: { value: new T.Vector3(0, 0, 0) }, uShipHB: { value: new Array(72).fill(0) }, uSand: { value: new T.Color('#f0dcaa') },
    uSeaCol: { value: new T.Color('#22d3c8') }, uSeaDeep: { value: new T.Color('#2a7fb0') }, uSeaLight: { value: new T.Color('#7ae8d0') },
    uSeaFoam: { value: new T.Color('#fff1e0') }, uSeaInk: { value: new T.Color('#1f2954') },
    uSeaSun: { value: new T.Vector3(0, 1, 0) }, uSeaSunCol: { value: new T.Color('#ffd9a8') }, uSeaGlint: { value: 1 }, uSeaFoamOn: { value: 1 },
  };
  const G = GLSL(waves.length, Math.min(waves.length, phone ? 8 : 10));
  const extra = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${G}\nattribute float aSpacing;\nvarying vec2 vSG;\nvarying vec3 vSW;\nvarying vec4 vSO;\nvarying vec2 vSE;\nvarying vec2 vSD;\nvarying float vSE2;`)
      .replace('#include <beginnormal_vertex>', 'vec2 sGw = ( modelMatrix * vec4( position, 1.0 ) ).xz;\n// the shores only matter where the grid is fine enough to show them\nvec4 sOv = aSpacing < 8.0 ? seaOff( sGw ) : vec4( 1e5, 0.0, 0.0, 1.0 );\nvec2 sFl = seaFloor( sGw );\n// past the floor map edge the inside of an island (a river) is shallow, the open sea deep\nif ( sFl.x <= -29.9 && sOv.x < 0.0 ) sFl.x = uSLevel - 0.8;\nfloat sDp = uSLevel - sFl.x;\nfloat sFv = aSpacing < 8.0 ? seaCalmO( sGw, sDp ) : seaSm( 0.15, 3.5, sDp );\nvec3 objectNormal = seaNormal( sGw, aSpacing, sFv, SEA_N );')
      
      .replace('#include <begin_vertex>', 'vec3 transformed = seaPos( sGw, aSpacing, sFv ) - vec3( modelMatrix[ 3 ].x, 0.0, modelMatrix[ 3 ].z );\ntransformed.y += seaBreak( sOv, sDp, sFl.y );\nvSO = vec4( min( sOv.x, 1e4 ), cos( sOv.y ), sin( sOv.y ), sOv.z );\nvSE = vec2( sOv.w, sFv );\nvSD = vec2( sDp, sFl.y );\nvSE2 = seaCrest( sGw, uST, aSpacing, sFv );\nvSG = sGw;\nvSW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${G}\n${FRAG_HEAD}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_MAIN}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = sCol;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( ( viewMatrix * vec4( mix( sN, vec3( 0.0, 1.0, 0.0 ), uToon ), 0.0 ) ).xyz );')
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 sR = reflect( - sV, sN );
          float g = pow( max( dot( sR, uSeaSun ), 0.0 ), 400.0 ) * 1.3 + pow( max( dot( sR, uSeaSun ), 0.0 ), 40.0 ) * 0.06;
          outgoingLight += uSeaSunCol * g * uSeaGlint * ( 1.0 - uToon ) * ( 1.0 - sFoam );
        }
        #include <opaque_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, uSeaInk, sInk );`);
  };
  extra.key = `sea${waves.length}`;
  const mat = kit.make({ color: '#ffffff', extra });

  // the disc: a middle fan, then rings whose spacing grows with their radius, out past the haze
  const ANG = phone ? 144 : 208, R0 = phone ? 2.5 : 1.8, RMAX = 3400;
  const radii = [R0];
  while (radii.at(-1) < RMAX) radii.push(radii.at(-1) * (1 + (2 * Math.PI) / ANG));
  const nv = 1 + radii.length * ANG;
  const pos = new Float32Array(nv * 3), spacing = new Float32Array(nv);
  spacing[0] = R0;
  radii.forEach((r, i) => {
    const dr = (radii[Math.min(radii.length - 1, i + 1)] - radii[Math.max(0, i - 1)]) / 2;
    for (let j = 0; j < ANG; j++) {
      const a = (j / ANG) * Math.PI * 2 + (i % 2) * (Math.PI / ANG), v = 1 + i * ANG + j;
      pos[v * 3] = r * Math.cos(a); pos[v * 3 + 2] = r * Math.sin(a);
      spacing[v] = Math.max(dr, (2 * Math.PI * r) / ANG);
    }
  });
  const idx = [];
  for (let j = 0; j < ANG; j++) idx.push(0, 1 + ((j + 1) % ANG), 1 + j);
  for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < ANG; j++) {
    const a = 1 + i * ANG + j, b = 1 + i * ANG + ((j + 1) % ANG), c = 1 + (i + 1) * ANG + ((j + 1) % ANG), d = 1 + (i + 1) * ANG + j;
    if (i % 2 === 0) idx.push(a, c, d, a, b, c); else idx.push(a, b, d, b, c, d);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const nrm = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) nrm[i * 3 + 1] = 1;
  geo.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  geo.setAttribute('aSpacing', new T.BufferAttribute(spacing, 1));
  geo.setIndex(new T.BufferAttribute(new Uint32Array(idx), 1));
  geo.boundingSphere = new T.Sphere(new T.Vector3(), RMAX);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'sea';
  // drawn after the land: the water under an island is never shaded (it was most of a frame standing ashore)
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;

  // which islands the shaders know: the nearest to the eye, re-chosen when the eye has moved a little
  let chosenAt = null;
  function follow(eye) {
    const snap = phone ? 4 : 2;
    mesh.position.set(Math.round(eye.x / snap) * snap, 0, Math.round(eye.z / snap) * snap);
    if (chosenAt && Math.hypot(eye.x - chosenAt[0], eye.z - chosenAt[1]) < 20) return;
    chosenAt = [eye.x, eye.z];
    // the shore the eye can see the surf on: within a block or so, the shorter way round (by the sea's blocks)
    const near = islandsNear(eye.x, eye.z, 1200).map((s) => [Math.max(0, Math.hypot(wrapDx(s.x - eye.x), s.z - eye.z) - s.reach), s]).sort((a, b) => a[0] - b[0]).slice(0, SEA_ISLANDS);
    for (let i = 0; i < SEA_ISLANDS; i++) {
      const s = near[i]?.[1];
      if (!s) { UI[i * 4].set(1e6, 1e6, 0, 0); continue; }
      const [[a0, , p0], [a1, , p1], [a2, , p2]] = s.lobes;
      UI[i * 4].set(eye.x + wrapDx(s.x - eye.x), s.z, s.r, s.reach);
      UI[i * 4 + 1].set(a0, p0, a1, p1);
      UI[i * 4 + 2].set(a2, p2, s.dock.a, s.dock.d0);
      UI[i * 4 + 3].set(s.dock.d1, s.dock.half, isRocky(s), 0);
    }
  }

  /** The height of the surface over (x, z) at time t (the vertical part of the sum at the undisplaced point). */
  function height(x, z, t) {
    t = shortTime(t);
    const f = calmAt(x, z);
    let y = U.uSLevel.value;
    // the breakers near a shore
    const o = offshore(x, z);
    if (o.island && o.off > -8 && o.off < 90) {
      const a = Math.atan2(z - o.island.z, wrapDx(x - o.island.x)), depth = U.uSLevel.value - terrainY(x, z);
      y += breakAt(o.off, a, isRocky(o.island), exposure(a), t, depth, shelterOf(o.island, x, z));
    }
    if (f <= 0) return y;
    const sw = U.uSwell.value;
    for (const w of waves) y += w.amp * f * sw * Math.sin(w.kx * x + w.kz * z + w.omega * t + w.phase);
    return y;
  }
  /**
   * The height of the drawn surface over the world point (x, z) at time t: the mesh moves each point sideways too
   * (the Gerstner part), so this finds the point that lands on (x, z) first. What a low eye must stay above.
   */
  function surfaceAt(x, z, t) {
    const ts = shortTime(t);
    let px = x, pz = z;
    for (let it = 0; it < 4; it++) {
      const f = calmAt(px, pz);
      if (f <= 0) break;
      let ox = 0, oz = 0;
      for (const w of waves) { const c = Math.cos(w.kx * px + w.kz * pz + w.omega * ts + w.phase), a = q * w.amp * f * c / w.k; ox += w.kx * a; oz += w.kz * a; }
      px = x - ox; pz = z - oz;
    }
    return height(px, pz, t);
  }
  const tmpC = new T.Color();
  return {
    mesh, height, surfaceAt, U, waves: waves.length, vertices: nv, follow,
    setLevel(y) { U.uSLevel.value = y; SURF.level = y; },
    /**
     * The hull that keeps the sea out: `matrixWorld` the ship's (its frame: +z aft, y up from the waterline) and its
     * waterplane ({ z0, z1, n: 24, hb: half-breadths at y -0.5, 0, 0.6 per station }), or null to draw the sea everywhere.
     */
    setShip(matrixWorld, plane) {
      if (!matrixWorld || !plane) { U.uShipZ.value.z = 0; return; }
      U.uShipInv.value.copy(matrixWorld).invert();
      U.uShipZ.value.set(plane.z0, plane.z1, 1);
      const a = U.uShipHB.value; for (let i = 0; i < 72; i++) a[i] = plane.hb[i] ?? 0;
    },
    get level() { return U.uSLevel.value; },
    time(t) { U.uST.value = shortTime(t); },
    /** How many times the calm sea's waves (weather's `swell`); the shader and height() alike. */
    setSwell(k) { U.uSwell.value = k; },
    /** The surf: the ressaca, the wash's runup, the swell, and the way the swell runs (with the wind); CPU and shader alike. */
    setSurf(ressaca, runup, swell, dir) {
      SURF.ressaca = ressaca; SURF.runup = runup; SURF.swell = swell; SURF.dir = dir;
      U.uSurf.value.set(ressaca, runup, swell, 0); U.uSwellDir.value.set(dir[0], dir[1]);
    },
    /** The colours of a look (looks.js), and the light's direction (a unit vector towards it). */
    setLook(L, sunDir, glint = 1) {
      U.uSeaCol.value.set(L.sea); U.uSeaDeep.value.set(L.seaDeep);
      U.uSeaLight.value.set(L.sea).lerp(tmpC.set('#d2ffe0'), 0.5 * (1 - L.stars * 0.6));
      U.uSeaFoam.value.set(L.foam); U.uSeaInk.value.set(L.outline);
      U.uSeaSunCol.value.set(L.sun); U.uSeaSun.value.copy(sunDir); U.uSeaGlint.value = glint;
    },
  };
}
