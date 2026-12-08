// The sea's floor map: the height of the bottom round the eye, drawn from above out of the islands' ground meshes
// (layer 2: the land, its beach going on under the water, its rivers' beds and its restingas) into a small texture
// the sea reads to colour the water by its depth and to break the swell where it shoals. The height is packed in two
// 8-bit channels (40 m of range in steps of a few millimetres) and the lagoon flag in the third; the sea reads it by
// hand between four texels. Redrawn when the eye has moved far enough, or the islands built round it change.
const RANGE = 40, LOW = -32;

export function createFloorMap(T, renderer, scene, { quality = 'alta' } = {}) {
  const N = quality === 'celular' ? 256 : 512, SIZE = quality === 'celular' ? 420 : 560;
  const rt = new T.WebGLRenderTarget(N, N, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true, generateMipmaps: false });
  const mat = new T.ShaderMaterial({
    vertexShader: /* glsl */ `attribute float aShelter; varying float vY; varying float vS;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vS = aShelter; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying float vY; varying float vS;
      void main() { float v = clamp((vY - (${LOW.toFixed(1)})) / ${RANGE.toFixed(1)}, 0.0, 0.9999) * 255.0;
        gl_FragColor = vec4(floor(v) / 255.0, fract(v), vS, 1.0); }`,
  });
  const cam = new T.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, 1, 600);
  cam.up.set(0, 0, -1);
  cam.layers.set(2);
  const box = new T.Vector4(-1e5, -1e5, SIZE, N);
  const deepV = ((-30 - LOW) / RANGE) * 255, clear = new T.Color(Math.floor(deepV) / 255, deepV % 1, 0);
  let at = null, dirty = true;
  const keepC = new T.Color();
  function draw(cx, cz) {
    cam.position.set(cx, 300, cz); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
    const prevT = renderer.getRenderTarget(), prevO = scene.overrideMaterial, prevA = renderer.getClearAlpha(), prevAuto = renderer.shadowMap.autoUpdate;
    const fog = scene.fog, bg = scene.background;
    renderer.getClearColor(keepC);
    scene.overrideMaterial = mat; scene.fog = null; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(clear, 1); renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevT); renderer.setClearColor(keepC, prevA);
    scene.overrideMaterial = prevO; scene.fog = fog; scene.background = bg; renderer.shadowMap.autoUpdate = prevAuto;
    box.set(cx - SIZE / 2, cz - SIZE / 2, SIZE, N);
    at = [cx, cz]; dirty = false; api.draws++;
  }
  const api = {
    draws: 0,
    texture: rt.texture, box, size: SIZE,
    /** Redraws round the eye when it has gone a quarter of the map's width, or when told the ground changed. */
    follow(eye) {
      const step = SIZE / 8;
      if (dirty || !at || Math.abs(eye.x - at[0]) > SIZE / 4 || Math.abs(eye.z - at[1]) > SIZE / 4) draw(Math.round(eye.x / step) * step, Math.round(eye.z / step) * step);
    },
    /** The ground round the eye changed (an island built or dropped): redraw at the next frame. */
    touch() { dirty = true; },
  };
  return api;
}
