// The sky over the archipelago: a dome graded from the top to the horizon with the sun's glow, the sun's disc and its
// soft halo, the moon and the stars at night, a ring of low poly clouds drifting far out, and the specks that float in
// the air (pollen in the light). Everything here follows the eye; the colours come from the light of the day (looks.js).
import { rng } from '../world/island.js';

const DOME = 3600;

export function createSky(kit, { quality = 'alta' } = {}) {
  const T = kit.T;
  const group = new T.Group(); group.name = 'sky';
  const sunDir = new T.Vector3(0, 1, 0);
  const U = {
    uTop: { value: new T.Color() }, uMid: { value: new T.Color() }, uLow: { value: new T.Color() }, uFog: { value: new T.Color() },
    uSun: { value: new T.Color() }, uDir: { value: sunDir }, uGlow: { value: 0.35 },
  };
  const dome = new T.Mesh(new T.SphereGeometry(DOME, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `uniform vec3 uTop, uMid, uLow, uSun, uDir, uFog; uniform float uGlow; varying vec3 vP;
      void main() {
        vec3 p = normalize(vP); float y = p.y;
        vec3 col = y > 0.22 ? mix(uMid, uTop, smoothstep(0.22, 0.85, y)) : mix(uLow, uMid, smoothstep(-0.04, 0.22, y));
        col = mix(col, uFog, (1.0 - smoothstep(-0.02, 0.06, y)) * 0.9);
        col += uSun * pow(max(dot(p, uDir), 0.0), 10.0) * uGlow;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  const soft = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#ffffff'); r.addColorStop(0.3, 'rgba(255,255,255,0.65)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  })();
  const SUNR = DOME * 0.85;
  const discMat = new T.MeshBasicMaterial({ color: new T.Color(), fog: false, depthWrite: false });
  const disc = new T.Mesh(new T.CircleGeometry(SUNR * 0.027, 28), discMat);
  const haloMat = new T.SpriteMaterial({ map: soft, color: new T.Color(), transparent: true, opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  const halo = new T.Sprite(haloMat);
  halo.scale.set(SUNR * 0.21, SUNR * 0.21, 1);
  disc.renderOrder = -9; halo.renderOrder = -8;
  disc.frustumCulled = halo.frustumCulled = false;
  // the moon: a pale disc with a darker bite, and its own halo
  const moonMat = new T.MeshBasicMaterial({ color: new T.Color('#eef2ff'), fog: false, depthWrite: false, transparent: true });
  const moon = new T.Mesh(new T.CircleGeometry(SUNR * 0.02, 24), moonMat);
  const moonHaloMat = new T.SpriteMaterial({ map: soft, color: new T.Color('#9fb4ff'), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  const moonHalo = new T.Sprite(moonHaloMat); moonHalo.scale.set(SUNR * 0.12, SUNR * 0.12, 1);
  moon.renderOrder = -9; moonHalo.renderOrder = -8; moon.frustumCulled = moonHalo.frustumCulled = false;
  group.add(disc, halo, moon, moonHalo);

  // the stars: points on the upper dome, a few brighter, twinkling a little
  const R = rng(9137);
  const NS = quality === 'celular' ? 500 : 1100;
  const sp = new Float32Array(NS * 3), ss = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const y = 0.04 + Math.pow(R(), 0.8) * 0.96, a = R() * Math.PI * 2, h = Math.sqrt(1 - y * y);
    sp.set([Math.cos(a) * h * SUNR, y * SUNR, Math.sin(a) * h * SUNR], i * 3);
    ss[i] = R() < 0.08 ? 2.6 : 1 + R() * 0.9;
  }
  const sg = new T.BufferGeometry();
  sg.setAttribute('position', new T.BufferAttribute(sp, 3));
  sg.setAttribute('aSize', new T.BufferAttribute(ss, 1));
  const starU = { uAlpha: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 } };
  const stars = new T.Points(sg, new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, uniforms: starU,
    vertexShader: /* glsl */ `attribute float aSize; uniform float uTime, uPx; varying float vA;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        vA = 0.75 + 0.25 * sin(uTime * (0.5 + 0.3 * aSize) + position.x * 0.01);
        vA *= smoothstep(0.0, 0.12, normalize(position).y);
        gl_PointSize = aSize * uPx * 1.6; }`,
    fragmentShader: /* glsl */ `uniform float uAlpha; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; float d = 1.0 - smoothstep(0.15, 0.5, length(c));
        gl_FragColor = vec4(vec3(0.9, 0.94, 1.0) * d * vA * uAlpha, 1.0); }`,
  }));
  stars.renderOrder = -9; stars.frustumCulled = false;
  group.add(stars);

  // clouds: puffs of faceted balls far out, in the sun's colour at the golden hour and white by day; they drift with
  // the eye (they are sky, not places one sails to)
  const puffs = [];
  const nClouds = quality === 'celular' ? 10 : 16;
  for (let c = 0; c < nClouds; c++) {
    const a = (c / nClouds) * Math.PI * 2 + R() * 0.3, d = 1500 + R() * 700, h = 210 + R() * 220;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d, s = 38 + R() * 40;
    const n = 4 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) {
      const g = new T.IcosahedronGeometry(s * (0.55 + R() * 0.6), 1);
      const along = (k / (n - 1) - 0.5) * s * 3.2;
      const m = new T.Matrix4().compose(
        new T.Vector3(cx - Math.sin(a) * along, h + R() * s * 0.6, cz + Math.cos(a) * along),
        new T.Quaternion().setFromEuler(new T.Euler(R() * 3, R() * 3, 0)), new T.Vector3(1, 0.62, 1));
      kit.paint(g, '#ffe4ec', '#ffffff');
      puffs.push([g, m]);
    }
  }
  const clouds = new T.Mesh(kit.merge(puffs), kit.dual());
  // the weather draws the clouds now (weather.js); this old ring stays hidden
  clouds.visible = false;
  clouds.name = 'clouds';
  clouds.frustumCulled = false;
  kit.outline(clouds);
  group.add(clouds);

  // specks round the eye
  const N = quality === 'celular' ? 60 : 140;
  const speck = Array.from({ length: N }, () => [R() * 30 - 15, R() * 8, R() * 30 - 15, R() * 10]);
  const mp = new Float32Array(N * 3);
  const mg = new T.BufferGeometry();
  mg.setAttribute('position', new T.BufferAttribute(mp, 3));
  const moteMat = new T.PointsMaterial({ color: new T.Color(), map: soft, size: 0.16, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const motes = new T.Points(mg, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  const moonDir = new T.Vector3(0, 1, 0);
  return {
    group, sunDir, clouds, stars, motes, radius: DOME,
    /** The look, the sun's and the moon's directions, how much of the night it is. */
    setLook(L, sun, mdir, night) {
      U.uTop.value.set(L.skyTop); U.uMid.value.set(L.skyMid); U.uLow.value.set(L.skyLow); U.uFog.value.set(L.fog);
      U.uSun.value.set(L.sunDisc); U.uGlow.value = L.sunGlow * (1 - night);
      sunDir.copy(sun);
      discMat.color.set(L.sunDisc).multiplyScalar(L.disc);
      disc.visible = halo.visible = sun.y > -0.03;
      haloMat.color.set(L.sunDisc); haloMat.opacity = L.halo * (1 - night);
      moonDir.copy(mdir);
      moon.visible = moonHalo.visible = night > 0.02;
      moonMat.opacity = night; moonHaloMat.opacity = 0.5 * night;
      starU.uAlpha.value = L.stars;
      stars.visible = L.stars > 0.01;
      moteMat.color.set(L.mote).multiplyScalar(1.3);
    },
    /** Pixel ratio, for the stars' size. */
    setPixelRatio(px) { starU.uPx.value = px; },
    update(t, eye) {
      dome.position.copy(eye);
      disc.position.copy(sunDir).multiplyScalar(SUNR).add(eye);
      disc.lookAt(eye);
      halo.position.copy(sunDir).multiplyScalar(SUNR * 0.98).add(eye);
      moon.position.copy(moonDir).multiplyScalar(SUNR).add(eye); moon.lookAt(eye);
      moonHalo.position.copy(moonDir).multiplyScalar(SUNR * 0.98).add(eye);
      stars.position.copy(eye); starU.uTime.value = t;
      for (let i = 0; i < N; i++) {
        const [x0, h, z0, ph] = speck[i];
        let x = x0 + Math.sin(t * 0.21 + ph) * 1.2 + t * 0.15, z = z0 + Math.cos(t * 0.17 + ph) * 1.2;
        x = ((((x - eye.x) % 30) + 45) % 30) - 15 + eye.x;
        z = ((((z - eye.z) % 30) + 45) % 30) - 15 + eye.z;
        let y = eye.y - 1.2 + h + 0.5 * Math.sin(t * 0.4 + ph);
        if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < 4) y = -1000;
        mp[i * 3] = x; mp[i * 3 + 1] = y; mp[i * 3 + 2] = z;
      }
      mg.attributes.position.needsUpdate = true;
    },
  };
}
