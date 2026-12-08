// What the look rests on: the ink highlight round the very thing one will use, and the small word that stays by it.
// One of each at a time. The highlight is the world's own ink (an inverted hull pushed out along smoothed normals),
// twice: a warm light band and, outside it, a dark one, so it reads on pale sand and on dark water alike; it breathes
// slowly. It goes on every mesh of a thing, on one instance of an instanced mesh (one tree, not the wood), or on the
// part of a merged mesh inside a box (a fitting in the ship's hull, the board in a town's props). The word is written
// with writing.js on a dark badge, turned to the eye, never smaller than a thumb's width of a phone's screen.
//
//   const marks = createMarks(kit, scene, writing, { phone });
//   marks.outline(target | null) → true when something is outlined;  marks.word(target | null, text);
//   marks.update(camera, heightPx, t, pixelRatio)  // each frame (heightPx: the drawing buffer's height)
//   target: an Object3D, or { key, parts: [{ object } | { mesh, i } | { object, box: Matrix4, frame? }] }
//   (box: the unit cube [-1, 1]³ → the frame's space, the world's when no frame; what lies outside is not outlined)
const HL_VS = /* glsl */ `
  uniform float uWidth; uniform vec2 uRes; attribute vec3 aSmooth;
  #ifdef KIT_SWAY
  uniform float uTime; uniform vec3 uWind;
  SWAY_FN
  #endif
  #ifdef HL_CLIP
  uniform mat4 uClip; varying vec3 vClip;
  #endif
  void main() {
    vec4 p = vec4( position, 1.0 ); vec3 n = aSmooth;
    #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3( instanceMatrix ) * n;
    #endif
    #ifdef KIT_SWAY
    #ifdef USE_INSTANCING
    p.xyz += kitSway( position, instanceMatrix );
    #else
    p.xyz += kitSway( position, mat4( 1.0 ) );
    #endif
    #endif
    #ifdef HL_CLIP
    vClip = ( uClip * modelMatrix * p ).xyz;
    #endif
    // pushed out on the screen by uWidth pixels along the normal's direction there: the same width whatever the
    // slant of a facet (a low-poly crown's smoothed normals lean towards the eye at its rim)
    vec4 mv = modelViewMatrix * p;
    vec3 nv = normalize( normalMatrix * n );
    #ifdef HL_FLAT
    // a sheet with no thickness: drawn a few millimetres behind itself, pushed out from its middle on the screen
    mv.xyz += normalize( mv.xyz ) * 0.004;
    vec4 c = projectionMatrix * mv;
    #ifdef USE_INSTANCING
    vec4 c0 = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
    #else
    vec4 c0 = projectionMatrix * modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
    #endif
    vec2 d = c.xy / c.w - c0.xy / c0.w;
    #else
    vec4 c = projectionMatrix * mv;
    vec2 d = ( projectionMatrix * vec4( nv, 0.0 ) ).xy;
    #endif
    float l = length( d );
    if ( l > 1e-5 ) c.xy += d / l * uWidth * 2.0 / uRes * c.w;
    gl_Position = c;
  }`;
const HL_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uGlow;
  #ifdef HL_CLIP
  varying vec3 vClip;
  #endif
  void main() {
    #ifdef HL_CLIP
    if ( any( greaterThan( abs( vClip ), vec3( 1.0 ) ) ) ) discard;
    #endif
    gl_FragColor = vec4( uColor * uGlow, 1.0 );
  }`;

/** How the word is split: "o que é · o que o aperto faz" on two rows when it is long. */
export function wordRows(text) {
  const t = String(text ?? '').trim();
  if (!t) return [];
  const cut = t.indexOf(' · ');
  return t.length > 22 && cut > 0 ? [t.slice(0, cut), t.slice(cut + 3)] : [t];
}

/** A mesh the highlight goes on: drawn, solid, not an ink, a highlight, an inner lining, a glow or a sheet of glass. */
function takes(o) {
  if (!o.isMesh || o.isSprite || !o.geometry?.attributes?.position) return false;
  if (o.userData.ink || o.userData.highlight || o.userData.lining || o.userData.noHighlight) return false;
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!m || m.isMeshBasicMaterial || m.isSpriteMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.transparent) return false;
  return true;
}
/** Is a part's object still in the drawn scene (every parent up to a scene, all visible)? */
function shown(o) {
  for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p.isScene) return true; }
  return false;
}

export function createMarks(kit, scene, writing, { phone = false } = {}) {
  const T = kit.T;
  const glow = { value: 1 }, widthIn = { value: 4 }, widthOut = { value: 7 }, res = { value: new T.Vector2(1280, 800) };
  const light = new T.Color('#ffe7a0'), dark = new T.Color('#1f2954');
  const mats = new Map();
  /** The highlight's material: the light band or the dark one, swaying with a plant, clipped to a box. */
  function matOf(outer, sway, clip, flat = false) {
    const key = `${outer}:${sway ?? ''}:${flat}`;
    if (!clip && mats.has(key)) return mats.get(key);
    const defines = {};
    if (sway !== undefined) defines.KIT_SWAY = sway;
    if (clip) defines.HL_CLIP = '';
    if (flat) defines.HL_FLAT = '';
    const m = new T.ShaderMaterial({
      side: flat ? T.DoubleSide : T.BackSide, depthWrite: false, defines,
      uniforms: {
        uColor: { value: outer ? dark : light }, uWidth: outer ? widthOut : widthIn, uGlow: outer ? { value: 1 } : glow,
        uRes: res, uTime: kit.U.uTime, uWind: kit.U.uWind, ...(clip ? { uClip: { value: new T.Matrix4() } } : {}),
      },
      vertexShader: HL_VS.replace('SWAY_FN', kit.swayFn ?? ''), fragmentShader: HL_FS,
    });
    if (clip) m.userData.own = true; else mats.set(key, m);
    return m;
  }
  const sway0 = (o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return m?.defines?.KIT_SWAY; };
  function readySmooth(geo) {
    if (geo.attributes.aSmooth) return;
    // big merged shapes take their own normals (smoothing them would cost more than a frame)
    if (geo.attributes.position.count > 40000) { if (!geo.attributes.normal) geo.computeVertexNormals(); geo.setAttribute('aSmooth', geo.attributes.normal); }
    else kit.smoothNormals(geo);
  }

  let hulls = [], target = null, key = null, sig = '';
  const tmpM = new T.Matrix4(), tmpV = new T.Vector3();
  /** Two hulls (light inside, dark outside) on mesh `o`: all of it, one instance `i`, or clipped by `clip`. */
  function hullOn(o, i = null, clip = null) {
    readySmooth(o.geometry);
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const sz = g.boundingBox.getSize(tmpV), flat = Math.min(sz.x, sz.y, sz.z) < 1e-4;
    for (const outer of [true, false]) {
      const mat = matOf(outer, sway0(o), clip, flat);
      let h;
      if (o.isInstancedMesh && i == null) { h = new T.InstancedMesh(o.geometry, mat, o.instanceMatrix.count); h.instanceMatrix = o.instanceMatrix; h.count = o.count; h.userData.of = o; }
      else if (o.isInstancedMesh) { h = new T.InstancedMesh(o.geometry, mat, 1); h.userData.one = { of: o, i }; o.getMatrixAt(i, tmpM); h.setMatrixAt(0, tmpM); }
      else h = new T.Mesh(o.geometry, mat);
      h.userData.highlight = true; h.raycast = () => {}; h.castShadow = false; h.receiveShadow = false; h.frustumCulled = false;
      // the dark band first, the light one over it: only the dark band's outer edge shows past the light
      h.renderOrder = (o.renderOrder ?? 0) + (outer ? 1 : 2);
      if (clip) h.userData.clip = clip;
      o.add(h); hulls.push(h);
    }
  }
  /** What a target puts its hulls on, as a signature: the same signature from frame to frame changes nothing. */
  function partsOf(t) {
    if (!t) return [];
    if (t.isObject3D) return [{ object: t }];
    return (t.parts ?? []).filter((p) => (p.object ?? p.mesh));
  }
  const sigOf = (parts) => parts.map((p) => `${(p.object ?? p.mesh).uuid}:${p.i ?? ''}:${p.box ? p.box.elements.map((v) => v.toFixed(2)).join(',') : ''}:${p.frame?.uuid ?? ''}`).join('|');
  function clear() {
    for (const h of hulls) { h.removeFromParent(); if (h.material.userData.own) h.material.dispose(); if (h.isInstancedMesh && h.userData.one) h.dispose?.(); }
    hulls = [];
  }

  /**
   * The highlight on `t` (an Object3D: every mesh in it; or { key, parts } as the world resolves a description), or
   * off with null. Called each frame with the same thing, it changes nothing. True when something is outlined.
   */
  function outline(t) {
    const parts = partsOf(t), s = sigOf(parts), k = t?.isObject3D ? t.uuid : t?.key ?? null;
    if (k === key && s === sig) return hulls.length > 0;
    clear(); key = k; sig = s; target = parts.length ? t : null;
    for (const p of parts) {
      if (p.mesh) { if (takes(p.mesh)) hullOn(p.mesh, p.i ?? null); continue; }
      const clip = p.box ? { box: p.box, frame: p.frame ?? null } : null;
      p.object.traverse((o) => { if (takes(o)) hullOn(o, null, clip); });
    }
    if (!hulls.length) target = null;
    return hulls.length > 0;
  }
  /** The world box of a target (empty when it has none). */
  const pb = new T.Box3(), corner = new T.Vector3(), inv = new T.Matrix4();
  function boxOf(t, out) {
    out.makeEmpty();
    for (const p of partsOf(t)) {
      if (p.mesh) {
        const g = p.mesh.geometry; if (!g.boundingBox) g.computeBoundingBox();
        p.mesh.getMatrixAt(p.i, tmpM); if (Math.abs(tmpM.determinant()) < 1e-12) continue;
        pb.copy(g.boundingBox).applyMatrix4(tmpM).applyMatrix4(p.mesh.matrixWorld); out.union(pb);
      } else if (p.box) {
        inv.copy(p.box); if (p.frame) inv.premultiply(p.frame.matrixWorld);
        for (let c = 0; c < 8; c++) out.expandByPoint(corner.set(c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1).applyMatrix4(inv));
      } else { pb.setFromObject(p.object); out.union(pb); }
    }
    return out;
  }
  const alive = (t) => partsOf(t).some((p) => shown(p.object ?? p.mesh));

  // ---- the word -------------------------------------------------------------------------------------------------
  const wordMat = new T.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const word_ = new T.Mesh(new T.PlaneGeometry(1, 1), wordMat);
  word_.renderOrder = 1000; word_.frustumCulled = false; word_.visible = false; word_.name = 'word';
  scene.add(word_);
  let wordOf = null, wordText = '', aspect = 1, wordTex = null, wordKey = null;
  const box = new T.Box3(), v = new T.Vector3(), ndc = new T.Vector3();
  /** The word `text` by `object` (or by nothing: low in the middle of the eye), or off with null. */
  function word(object, text) {
    const rows = wordRows(text);
    if (!rows.length) { word_.visible = false; wordOf = null; return; }
    wordOf = object ?? null;
    if (text === wordText && wordTex) { word_.visible = true; return; }
    wordText = text;
    const lineH = 0.1, n = rows.length;
    const longest = Math.max(...rows.map((r) => r.length));
    const w = Math.max(0.3, longest * lineH * 0.56 + 0.12), h = lineH * 1.25 * n + 0.06;
    const spec = { on: 'word', w, h, lines: rows.map((r, i) => ({ text: r, size: (lineH / h) * (i === 0 ? 1 : 0.92), bold: i === 0 })), pad: 0.03 };
    if (wordKey) writing.releaseKey?.(wordKey);
    const tex = writing.texture(spec);
    wordKey = writing.keyOf?.(spec) ?? null;
    wordTex = tex; wordMat.map = tex; wordMat.needsUpdate = true;
    aspect = w / h;
    word_.visible = true;
  }

  /** Each frame: the highlight's width and breath, the word turned to the eye and sized for the screen. */
  function update(camera, heightPx, t = 0, ratio = 1) {
    const th = Math.tan((camera.fov * Math.PI) / 360);
    // the bands' widths in pixels of the screen (a phone's a little wider, for a thumb's distance)
    res.value.set(Math.max(1, heightPx * camera.aspect), Math.max(1, heightPx));
    widthIn.value = (phone ? 6 : 5.5) * ratio; widthOut.value = (phone ? 9 : 8) * ratio;
    glow.value = 0.92 + 0.1 * Math.sin(t * 3.2);
    for (const h of hulls) {
      if (h.userData.clip) {
        // the box follows its frame (a ship at sea): world → the unit box, each frame
        const { box: b, frame } = h.userData.clip, u = h.material.uniforms.uClip.value;
        u.copy(b); if (frame) u.premultiply(frame.matrixWorld); u.invert();
      }
      if (h.userData.of) h.count = h.userData.of.count;
      else if (h.userData.one) {
        // one instance follows its own (a tree that shakes, pops back, or is gone)
        const { of, i } = h.userData.one; of.getMatrixAt(i, tmpM);
        h.count = Math.abs(tmpM.determinant()) < 1e-12 ? 0 : 1;
        h.setMatrixAt(0, tmpM); h.instanceMatrix.needsUpdate = true;
      }
    }
    if (!word_.visible) return;
    // where: over the thing's top, or (when that is off the screen) low in the middle of the eye, a metre ahead
    let placed = false;
    if (wordOf && alive(wordOf)) {
      boxOf(wordOf, box);
      if (!box.isEmpty()) {
        box.getCenter(v); v.y = box.max.y + 0.08;
        ndc.copy(v).project(camera);
        if (ndc.z < 1 && Math.abs(ndc.x) < 0.85 && ndc.y > -0.8 && ndc.y < 0.8) placed = true;
      }
    }
    if (!placed) { v.set(0, -0.32, -1).applyMatrix4(camera.matrixWorld); }
    const dist = Math.max(0.3, v.distanceTo(camera.position));
    // a row of the word at least 5.5% of the screen's height on a phone (a thumb's width), 3.8% on a computer
    const frac = phone ? 0.055 : 0.038, rowsN = wordRows(wordText).length;
    let hw = frac * 2 * th * dist * (rowsN * 1.25 + 0.6);
    // never wider than most of the screen
    const maxW = 0.92 * 2 * th * dist * camera.aspect;
    if (hw * aspect > maxW) hw = maxW / aspect;
    word_.scale.set(hw * aspect, hw, 1);
    if (placed) {
      v.y += hw / 2;
      // kept whole on the screen: slid in from an edge (a paper at the side of a phone's narrow view)
      ndc.copy(v).project(camera);
      const half = (hw * aspect) / 2 / (dist * th * camera.aspect) + 0.02, halfY = hw / 2 / (dist * th) + 0.02;
      const nx = Math.max(-1 + half, Math.min(1 - half, ndc.x)), ny = Math.max(-1 + halfY, Math.min(1 - halfY, ndc.y));
      if (nx !== ndc.x || ny !== ndc.y) { ndc.x = nx; ndc.y = ny; v.copy(ndc).unproject(camera); }
    }
    word_.position.copy(v);
    word_.quaternion.copy(camera.quaternion);
  }

  return {
    outline, word, update,
    get outlined() { return target; },
    boxOf,
    get worded() { return word_.visible ? { object: wordOf, text: wordText } : null; },
    dispose() { outline(null); word_.removeFromParent(); for (const m of mats.values()) m.dispose(); wordMat.dispose(); },
  };
}
