// 세 전장과 격납고. 풍경은 플레이어를 따라 앞쪽에 이어 붙인다.
import * as T from './vendor/three.min.js';
import { Kit, slab, post, mesh, tint, loft } from './kit.js?v=71dc7f12';
import { F } from './fx.js?v=71dc7f12';

const SKY_GLSL = `uniform sampler2D sky; uniform vec3 top, low; uniform float boost;
  vec3 skyAt(vec3 d, float bias){ float az = atan(d.x, -d.z); float el = asin(clamp(d.y, -1.0, 1.0)); float u = abs(mod(0.5 + az / 2.5 + 1.0, 2.0) - 1.0); u = 1.0 - abs(1.0 - mod(0.5 + az / 2.5 + 2.0, 2.0)); float v = 0.25 + el / 1.05; vec3 c = texture2D(sky, vec2(u, clamp(v, 0.004, 0.996)), bias).rgb;
    c = mix(c, top, smoothstep(0.82, 1.15, v)); c = mix(c, low, smoothstep(0.05, -0.1, v)); float l = max(c.r, max(c.g, c.b)); return c * (1.0 + boost * pow(l, 5.0)); }`;
// 세 전장의 빛과 색
export const LOOK = {
  city: { sky: 'sky-city', top: '#2c1c26', low: '#4d3a38', boost: 1.6, fog: '#70503f', density: 0.0054, sun: '#ffc592', sunGain: 4.4, sunAt: [66, 54, -12], hemi: ['#b4c4e0', '#74523f', 2.8], env: 0.75, puff: '#e8c8ac', bloom: 0.42, exposure: 1, lift: [0.99, 1, 1.03], shade: [0.0, 0.014, 0.034], sat: 1, edge: '#7c3a1c' },
  sea: { sky: 'sky-sea', top: '#06161f', low: '#0c2a38', boost: 3, fog: '#1b4655', density: 0.0048, sun: '#d2ecff', sunGain: 4.4, sunAt: [-52, 60, -20], hemi: ['#a4d6ea', '#1c3c48', 3], env: 1.5, puff: '#b8d4de', bloom: 0.72, exposure: 1.16, lift: [0.97, 1, 1.05], shade: [0, 0.014, 0.03], sat: 1.05, edge: '#0c2833' },
  sky: { sky: 'sky-cloud', top: '#1b4f9c', low: '#d9a0a0', boost: 0.9, fog: '#9a7690', density: 0.0019, sun: '#ffdcae', sunGain: 4.6, sunAt: [52, 50, -16], hemi: ['#b4ccf4', '#8a6a80', 1.6], env: 0.95, puff: '#fff0dc', bloom: 0.3, exposure: 0.7, lift: [1, 1, 1.02], shade: [0.0, 0.004, 0.02], sat: 1.16, edge: '#3c5f92' },
  hangar: { sky: 'hangar', top: '#06090c', low: '#05080a', boost: 7, fog: '#0b161c', density: 0.006, sun: '#e6f2ff', sunGain: 7.5, sunAt: [34, 46, 52], hemi: ['#bfe0ee', '#4a3c34', 2.6], env: 2.4, puff: '#9fb8c4', bloom: 0.7, exposure: 1.06, lift: [1, 1, 1.02], shade: [0, 0.008, 0.016], sat: 1.05, edge: '#0a1216' },
};

function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function skyDome(look, tex) {
  const uniforms = { sky: { value: tex }, top: { value: new T.Color(look.top) }, low: { value: new T.Color(look.low) }, boost: { value: look.boost }, flash: { value: 0 } };
  const m = new T.ShaderMaterial({ uniforms, side: T.BackSide, depthWrite: false, toneMapped: false, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p; }', fragmentShader: `varying vec3 vDir; uniform float flash; ${SKY_GLSL} void main(){ vec3 c = skyAt(normalize(vDir), 0.0); gl_FragColor = vec4(c * (1.0 + flash * 2.5) + flash * vec3(0.05,0.08,0.1), 1.0); }` });
  const dome = new T.Mesh(new T.SphereGeometry(900, 48, 32), m);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return { dome, uniforms };
}
// 물결과 젖은 땅에 쓰는 이어지는 잔물결 무늬
function rippleTexture(size = 256) {
  const r = dice(11);
  const waves = Array.from({ length: 34 }, () => { const k = 2 + Math.floor(r() ** 1.6 * 22); const a = r() * 6.283; return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * 6.283, 1 / (k + 2)]; }).filter(w => w[0] || w[1]);
  const h = new Float32Array(size * size);
  const line = waves.map(([kx, ky, ph]) => [Float32Array.from({ length: size }, (_, i) => kx * i / size * 6.28318 + ph), Float32Array.from({ length: size }, (_, i) => ky * i / size * 6.28318)]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0; for (let i = 0; i < waves.length; i++) v += Math.sin(line[i][0][x] + line[i][1][y]) * waves[i][3]; h[y * size + x] = v; }
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (a, b) => h[((b + size) % size) * size + ((a + size) % size)];
    const i = (y * size + x) * 4;
    d[i] = 127.5 + Math.max(-1, Math.min(1, (at(x + 1, y) - at(x - 1, y)) * 3.4)) * 127;
    d[i + 1] = 127.5 + Math.max(-1, Math.min(1, (at(x, y + 1) - at(x, y - 1)) * 3.4)) * 127;
    d[i + 2] = Math.max(0, Math.min(255, 128 + at(x, y) * 150));
    d[i + 3] = 255;
  }
  const t = new T.DataTexture(d, size, size, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
let ripple = null;

// ── 도시 ─────────────────────────────────────────────────
function makeCity(tex, group) {
  ripple ||= rippleTexture();
  const ground = new T.MeshStandardMaterial({ map: tex.ground, normalMap: tex.groundN, roughness: 1, metalness: 0 });
  ground.onBeforeCompile = s => {
    s.uniforms.ripple = { value: ripple };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform sampler2D ripple; float wet = 0.0;')
      .replace('#include <map_fragment>', `vec2 gu = vW / 26.0; vec3 g1 = texture2D(map, gu).rgb; vec3 g2 = texture2D(map, gu.yx * 0.23 + 0.37).rgb; float big = texture2D(ripple, vW / 190.0).b; float mid = texture2D(ripple, vW / 61.0 + 0.3).b;
        wet = smoothstep(0.6, 0.78, big * 0.62 + mid * 0.38 + (0.5 - g1.g) * 0.34) * 0.85; vec3 gc = g1 * (0.55 + g2.g * 1.5); gc *= 1.15 - 0.5 * smoothstep(0.35, 0.7, mid);
        gc *= 1.25; float road = smoothstep(0.35, 0.2, abs(abs(vW.x) - 12.0)) * step(0.45, fract(vW.y / 15.0)); gc = mix(gc, vec3(0.5, 0.46, 0.4), road * 0.4 * smoothstep(0.25, 0.5, g1.r)); diffuseColor.rgb = gc * (1.0 - wet * 0.62);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.94, 0.16, wet);')
      .replace('#include <normal_fragment_maps>', 'vec2 gb = (texture2D(normalMap, vW / 26.0).xy * 2.0 - 1.0) * (1.3 - wet * 1.24); normal = normalize((viewMatrix * vec4(normalize(vec3(gb.x, 1.0, -gb.y)), 0.0)).xyz);');
  };
  const floor = new T.Mesh(new T.PlaneGeometry(760, 760).rotateX(-Math.PI / 2), ground);
  floor.receiveShadow = true;
  group.add(floor);

  const wall = new T.MeshStandardMaterial({ map: tex.facade, emissiveMap: tex.facadeGlow, emissive: new T.Color(2.4, 1.3, 0.5), vertexColors: true, roughness: 0.92, metalness: 0 });
  wall.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(0.66, fract(sin(dot(floor(vMapUv * 6.0), vec2(12.98, 78.23))) * 43758.5));'); };
  const rubble = new T.MeshStandardMaterial({ map: tex.ground, vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
  const LEN = 72;
  const paint = (g, c, tile) => {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const col = new Float32Array(p.count * 3);
    const uv = new Float32Array(p.count * 2);
    const q = tint(c);
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
      const f = (ay > ax && ay > az ? 0.55 : 1) * (0.5 + 0.5 * Math.min(1, Math.max(0, y) / 9));
      col.set([q.r * f, q.g * f, q.b * f], i * 3);
      const [u, v] = ay > ax && ay > az ? [x * 0.1, z * 0.1] : ax > az ? [z, y] : [x, y];
      uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    return g;
  };
  const box = (w, h, d, x, y, z, ry = 0, rz = 0) => new T.BoxGeometry(w, h, d).toNonIndexed().rotateZ(rz).rotateY(ry).translate(x, y, z);
  const stone = (r, x, y, z, rnd) => { const g = new T.IcosahedronGeometry(r, 0).rotateY(rnd() * 6).rotateX(rnd() * 6).scale(1, 0.62, 1.2).translate(x, y, z); g.computeVertexNormals(); return g; };
  // 무너진 도시 한 토막. 칸마다 높이가 달라 지붕선이 부서져 보인다
  function block(seed) {
    const r = dice(seed * 97 + 5);
    const walls = [];
    const tall = [];
    const rocks = [];
    for (const s of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        let z = -LEN / 2 + r() * 4;
        while (z < LEN / 2 - 8) {
          const d = 11 + r() * 12;
          const w = 11 + r() * 9;
          const x = s * (47 + row * 27 + r() * 5 + w / 2);
          const height = (row === 0 ? 9 + r() * 20 : 20 + r() * 46) * (r() < 0.25 ? 0.45 : 1);
          const nx = 3;
          const nz = 3;
          const shade = ['#b7a392', '#a08f80', '#c0a78c', '#8f8580'][Math.floor(r() * 4)];
          const ruin = 0.25 + r() * 0.5;
          const corner = [r() < 0.5 ? 0 : 2, r() < 0.5 ? 0 : 2];
          for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            const far = (Math.abs(i - corner[0]) + Math.abs(j - corner[1])) / 4; // 한 모퉁이부터 무너졌다
            const h = Math.max(1.6, height * (1 - ruin * (1 - far) * (0.6 + r() * 0.8)) * (0.9 + r() * 0.12));
            (row ? tall : walls).push(paint(box(w / nx, h, d / nz, x + (i - 1) * w / nx, h / 2, z + d / 2 + (j - 1) * d / nz), shade, 10));
            if (row < 2) {
              rocks.push(paint(box(w / nx * 1.04, 0.35, d / nz * 1.04, x + (i - 1) * w / nx, h + 0.1, z + d / 2 + (j - 1) * d / nz, 0, (r() - 0.5) * 0.12), '#9a8a7c', 8));
              if (r() < 0.5) for (let q = 0; q < 3; q++) rocks.push(paint(box(0.13, 1.4 + r() * 2.4, 0.13, x + (i - 1) * w / nx + (r() - 0.5) * 3, h + 1, z + d / 2 + (j - 1) * d / nz + (r() - 0.5) * 3, 0, (r() - 0.5) * 0.8), '#3b2a22', 8));
            }
          }
          if (row === 0) for (let q = 0; q < 9; q++) { const a = 0.7 + r() * 2.1; rocks.push(paint(stone(a, x - s * (w / 2 + r() * 7), a * 0.3, z + r() * d, r), '#a39383', 9)); }
          z += d + 2 + r() * 7;
        }
      }
      // 길가의 부러진 전봇대와 가드레일
      for (let i = 0; i < 2; i++) { const z = -LEN / 2 + 14 + i * 36 + r() * 8; const lean = (r() - 0.5) * 0.7; rocks.push(paint(box(0.32, 9, 0.32, s * 40, 4.3, z, 0, lean), '#4a4541', 9)); rocks.push(paint(box(3.4, 0.24, 0.3, s * 40 - s * 1.5 - Math.sin(lean) * 4.4, 8.7, z), '#4a4541', 9)); }
      for (let i = 0; i < 7; i++) if (r() < 0.6) rocks.push(paint(box(0.5, 1.2, 8.4, s * 42.4, 0.5, -LEN / 2 + 6 + i * 10, (r() - 0.5) * 0.3, (r() - 0.5) * 0.4), '#9a8f84', 9));
    }
    const g = new T.Group();
    const a = new T.Mesh(T.mergeGeometries(walls), wall);
    const b = new T.Mesh(T.mergeGeometries(rocks), rubble);
    const c = new T.Mesh(T.mergeGeometries(tall), wall);
    a.castShadow = true;
    for (const m of [a, b, c]) { m.receiveShadow = m !== c; g.add(m); }
    return g;
  }
  const chunks = Array.from({ length: 7 }, (_, i) => { const g = block(i + 1); group.add(g); return { g, slot: null }; });
  // 밟으면 부서지는 자동차와 벽돌 더미
  const car = new Kit({ tile: 5, dirt: '#6d5540', low: 0, high: 1 });
  car.add(slab(1.5, 0.62, 3.5, 0.16), '#b9b2a6', { at: [0, 0.62, 0], metal: 0.4 }).add(slab(1.3, 0.56, 1.8, 0.16, [0.8, 0.7]), '#2a2a2c', { at: [0, 1.15, 0.15], rough: 0.25 });
  for (const z of [-1.1, 1.1]) car.add(post(0.34, 0.34, 1.6, 10), '#161514', { at: [0, 0.34, z], rot: [0, 0, Math.PI / 2] });
  const carMesh = mesh(car.build()).children[0];
  const cars = new T.InstancedMesh(carMesh.geometry, carMesh.material, 34);
  cars.castShadow = true;
  cars.frustumCulled = false;
  group.add(cars);
  const r = dice(4);
  const wrecks = Array.from({ length: 34 }, (_, i) => ({ x: (r() - 0.5) * 72, z: 20 - i * 9 - r() * 6, a: r() * 6.28, flat: 0, c: ['#c9c2b4', '#8e2f22', '#3d5a6b', '#b08a3a', '#5c5f5c'][i % 5], roll: r() < 0.25 ? 1.5 : 0 }));
  wrecks.forEach((w, i) => cars.setColorAt(i, new T.Color(w.c)));
  const m4 = new T.Matrix4();
  const q4 = new T.Quaternion();
  const e4 = new T.Euler();
  const fires = Array.from({ length: 10 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (43 + r() * 12), z: -i * 34 - r() * 20, s: 1.5 + r() * 2 }));
  return {
    floor: 0,
    update(dt, p, fx, size, crushed) {
      floor.position.set(0, 0, p.z - 150);
      for (let i = 0; i < chunks.length; i++) {
        const base = Math.round((-p.z + 20) / LEN);
        const slot = base - 1 + (((i - (base - 1)) % chunks.length) + chunks.length) % chunks.length;
        if (chunks[i].slot !== slot) { chunks[i].slot = slot; chunks[i].g.position.z = -slot * LEN; chunks[i].g.scale.x = slot % 2 ? 1 : -1; }
      }
      wrecks.forEach((w, i) => {
        if (w.z > p.z + 46) { w.z -= 310; w.flat = 0; w.x = (Math.random() - 0.5) * 72; }
        if (!w.flat && Math.hypot(w.x - p.x, w.z - p.z) < 3.2 * size + 1) { w.flat = 1; crushed?.(w.x, w.z); }
        m4.compose(new T.Vector3(w.x, w.roll ? 0.75 : 0, w.z), q4.setFromEuler(e4.set(0, w.a, w.roll)), new T.Vector3(1 + w.flat * 0.25, w.flat ? 0.3 : 1, 1 + w.flat * 0.15));
        cars.setMatrixAt(i, m4);
      });
      cars.instanceMatrix.needsUpdate = true;
      for (const f of fires) {
        if (f.z > p.z + 40) f.z -= 340;
        if (f.z < p.z - 210) continue;
        if (Math.random() < dt * 9) fx.put({ x: f.x + fx.R(-1, 1) * f.s, y: f.s * 0.6, z: f.z + fx.R(-1, 1) * f.s, vy: 5, life: 0.7, size: f.s * 1.8, frame: F.fire + Math.floor(Math.random() * 4), color: '#ffffff', to: '#ff5a1e', gain: 1.7, add: 1, rise: 3 });
        if (Math.random() < dt * 4) fx.put({ x: f.x, y: f.s * 2, z: f.z, vx: 2.4, vy: 7, life: 4.4, size: f.s * 2.4, grow: f.s * 2.1, frame: F.smoke + Math.floor(Math.random() * 4), color: '#2e2522', to: '#4d362b', alpha: 0.62, spin: 0.3, rise: 0.6 });
      }
      if (Math.random() < dt * 22) fx.put({ x: p.x + fx.R(-60, 60), y: fx.R(1, 26), z: p.z - fx.R(0, 90), vx: fx.R(1, 5), vy: fx.R(0.4, 3), life: fx.R(2, 4), size: fx.R(0.1, 0.24), frame: F.glow, color: '#ff8a3c', gain: 6, add: 1, ease: 0.3 });
      if (Math.random() < dt * 2.5) fx.put({ x: p.x + fx.R(-70, 70), y: fx.R(2, 7), z: p.z - fx.R(20, 110), vx: 3.5, life: 5, size: 26, grow: 3, frame: F.smoke + Math.floor(Math.random() * 4), color: '#a86a44', alpha: 0.13, spin: 0.08, ease: 0.4 });
    },
  };
}

// ── 바다 ─────────────────────────────────────────────────
const WAVES = [[0.055, 0.9, 0.95, 1.25], [0.09, -0.35, 0.62, 1.6], [0.145, 2.2, 0.36, 2.1], [0.23, 1.35, 0.2, 2.7], [0.37, -1.1, 0.1, 3.5]]; // 촘촘함, 방향, 높이, 빠르기
export const waveAt = (x, z, t) => WAVES.reduce((h, [k, a, amp, w]) => h + (1 - Math.abs(Math.sin((x * Math.sin(a) + z * Math.cos(a)) * k * 0.5 + t * w * 0.5))) ** 1.6 * amp * 2 - amp * 0.8, 0);
function makeSea(tex, group, look, sky) {
  ripple ||= rippleTexture();
  const n = 150;
  const pos = new Float32Array((n + 1) * (n + 1) * 3);
  const idx = [];
  const bow = v => Math.sign(v) * (Math.abs(v) ** 2.1); // 가까운 곳을 촘촘하게
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = (j * (n + 1) + i) * 3; pos[k] = bow(i / n * 2 - 1) * 420; pos[k + 2] = bow(j / n * 2 - 1) * 420; if (i < n && j < n) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setIndex(idx);
  const uniforms = { ...sky, time: { value: 0 }, ripple: { value: ripple }, fogC: { value: new T.Color(look.fog) }, density: { value: look.density }, sunDir: { value: new T.Vector3(...look.sunAt).normalize() }, lamp: { value: new T.Vector4(0, 0, 0, 0) }, ship: { value: new T.Vector4(0, 0, 1, 0) } };
  const list = WAVES.map(([k, a, amp, w]) => `h += wave(p, ${(k * 0.5).toFixed(4)}, vec2(${Math.sin(a).toFixed(4)}, ${Math.cos(a).toFixed(4)}), ${amp.toFixed(3)}, ${(w * 0.5).toFixed(3)});`).join('');
  const field = `uniform float time; float wave(vec2 p, float k, vec2 d, float amp, float w){ return pow(1.0 - abs(sin(dot(p, d) * k + time * w)), 1.6) * amp * 2.0 - amp * 0.8; } float sea(vec2 p){ float h = 0.0; ${list} return h; }`;
  const water = new T.Mesh(g, new T.ShaderMaterial({
    uniforms,
    vertexShader: `${field} varying vec3 vW; varying float vH; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); float far = length(w.xz - cameraPosition.xz); vH = sea(w.xz) * smoothstep(420.0, 90.0, far); w.y += vH; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${field} ${SKY_GLSL} uniform sampler2D ripple; uniform vec3 fogC, sunDir; uniform vec4 lamp, ship; uniform float density, flash; varying vec3 vW; varying float vH;
      void main(){ vec3 toEye = cameraPosition - vW; float far = length(toEye); vec3 e = toEye / far; float s = 0.35 + far * 0.004; float fade = smoothstep(360.0, 60.0, far);
        float h0 = sea(vW.xz), hx = sea(vW.xz + vec2(s, 0.0)), hz = sea(vW.xz + vec2(0.0, s)); vec2 slope = vec2(hx - h0, hz - h0) / s * fade;
        vec3 r1 = texture2D(ripple, vW.xz / 23.0 + vec2(time * 0.021, time * 0.034)).rgb, r2 = texture2D(ripple, vW.zx / 9.0 + vec2(-time * 0.045, time * 0.03)).rgb; slope += ((r1.xy - 0.5) * 0.62 + (r2.xy - 0.5) * 0.5) * (0.35 + 0.65 * fade);
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y)); float f = 0.03 + 0.97 * pow(1.0 - max(dot(n, e), 0.0), 5.0); vec3 rd = reflect(-e, n); rd.y = abs(rd.y) + 0.02;
        vec3 sk = min(skyAt(normalize(rd), 4.0), vec3(1.1)) * (1.0 + flash * 3.0); vec3 deep = mix(vec3(0.004, 0.028, 0.04), vec3(0.02, 0.17, 0.19), smoothstep(-0.6, 2.2, vH) * 0.85); deep *= 1.0 + flash * 1.5;
        vec3 c = mix(deep, sk, clamp(f * 1.2, 0.0, 1.0)); float sp = pow(max(dot(rd, normalize(vec3(-0.42, 0.3, -0.86))), 0.0), 260.0); c += vec3(0.8, 0.95, 1.0) * min(sp * 2.2, 1.6);
        vec2 q = vW.xz - lamp.xy; c += vec3(1.0, 0.45, 0.14) * lamp.w * exp(-dot(q, q) / (lamp.z * lamp.z + 1.0)) * (0.25 + f * 2.0);
        float foam = smoothstep(1.35, 2.5, vH + (r1.b - 0.5) * 1.8) * smoothstep(0.42, 0.7, r2.b) * fade; c = mix(c, vec3(0.5, 0.64, 0.68) * (1.0 + flash), foam * 0.75);
        vec2 b = vW.xz - ship.xy; float wake = exp(-dot(b, b) / (ship.z * ship.z)); c = mix(c, vec3(0.42, 0.56, 0.6), wake * smoothstep(0.35, 0.75, r2.b + wake * 0.3) * 0.55);
        float fg = 1.0 - exp(-density * density * far * far); c = mix(c, fogC * (1.0 + flash * 1.5), fg); gl_FragColor = vec4(c, 1.0); }`,
  }));
  water.frustumCulled = false;
  group.add(water);
  // 바위섬과 부서진 배
  const r = dice(21);
  const rock = new T.MeshStandardMaterial({ map: tex.ground, normalMap: null, vertexColors: true, roughness: 0.55, metalness: 0, flatShading: true });
  const spires = Array.from({ length: 12 }, (_, i) => {
    const parts = [];
    for (let j = 0; j < 7; j++) {
      const h = (10 + r() * 30) * (j ? 0.55 : 1);
      const c = new T.CylinderGeometry(0.4 + r() * 1.4, 4 + r() * 5, h, 7, 5).toNonIndexed();
      const p = c.getAttribute('position');
      const seen = new Map();
      for (let k = 0; k < p.count; k++) { const key = `${p.getX(k).toFixed(2)},${p.getY(k).toFixed(2)},${p.getZ(k).toFixed(2)}`; if (!seen.has(key)) seen.set(key, [(r() - 0.5) * 2.4, (r() - 0.5) * 1.6, (r() - 0.5) * 2.4]); const o = seen.get(key); p.setXYZ(k, p.getX(k) + o[0], p.getY(k) + o[1], p.getZ(k) + o[2]); }
      c.rotateZ((r() - 0.5) * 0.5).translate((r() - 0.5) * 15 * (j ? 1 : 0), h / 2 - 4, (r() - 0.5) * 15 * (j ? 1 : 0));
      c.computeVertexNormals();
      const col = new Float32Array(p.count * 3);
      const uv = new Float32Array(p.count * 2);
      for (let k = 0; k < p.count; k++) { const y = Math.min(1, Math.max(0, (p.getY(k) + 1) / 16)); col.set([0.2 + y * 0.35, 0.26 + y * 0.36, 0.3 + y * 0.36], k * 3); uv[k * 2] = (p.getX(k) + p.getZ(k)) / 9; uv[k * 2 + 1] = p.getY(k) / 9; }
      c.setAttribute('color', new T.BufferAttribute(col, 3));
      c.setAttribute('uv', new T.BufferAttribute(uv, 2));
      parts.push(c);
    }
    const m = new T.Mesh(T.mergeGeometries(parts), rock);
    m.castShadow = m.receiveShadow = true;
    m.position.set((i % 2 ? 1 : -1) * (74 + r() * 74), 0, -i * 32);
    m.rotation.y = r() * 6;
    group.add(m);
    return m;
  });
  let bolt = 2;
  let glow = 0;
  const rain = Array.from({ length: 130 }, () => [r(), r(), r(), 0.7 + r() * 0.6]);
  return {
    floor: null,
    uniforms,
    update(dt, p, fx, size, crushed, api) {
      uniforms.time.value += dt;
      const t = uniforms.time.value;
      water.position.set(Math.round(p.x / 4) * 4, 0, Math.round((p.z - 120) / 4) * 4);
      uniforms.ship.value.set(p.x, p.z, 9 * size, 0);
      uniforms.lamp.value.w *= Math.max(0, 1 - dt * 5);
      for (const s of spires) if (s.position.z > p.z + 60) { s.position.z -= 384; s.position.x = (Math.random() < 0.5 ? -1 : 1) * (74 + Math.random() * 74); }
      bolt -= dt;
      if (bolt < 0) {
        bolt = 3 + Math.random() * 6;
        glow = 1;
        const x0 = p.x + fx.R(-190, 190);
        const z = p.z - fx.R(240, 330);
        let [x, y] = [x0, 150];
        while (y > 0) { const nx = x + fx.R(-15, 15); const ny = y - fx.R(8, 20); const len = Math.hypot(nx - x, ny - y); const at = { x: (x + nx) / 2, y: (y + ny) / 2, z, mode: 1, ax: nx - x, ay: ny - y, az: 0, life: 0.3, frame: F.streak, add: 1, ease: 0.001 }; fx.put({ ...at, size: 2.6, stretch: len * 1.5 / 2.6, color: '#dff4ff', gain: 16 }); fx.put({ ...at, size: 16, stretch: len * 1.5 / 16, color: '#4aa8d8', gain: 1.6 }); [x, y] = [nx, ny]; }
        api?.thunder?.();
      }
      glow = Math.max(0, glow - dt * 3.2);
      const f = glow * (0.6 + 0.4 * Math.sin(t * 70));
      sky.flash.value = f * 0.5;
      api?.flash?.(f);
      for (const [a, b, c, v] of rain) { const y = 44 - ((t * 75 * v + b * 60) % 60); fx.draw({ x: p.x + (a - 0.5) * 110, y: y + 8, z: p.z + 24 - c * 76, mode: 1, ax: 0.14, ay: -1, az: 0.06, size: 0.09, stretch: 46, frame: F.streak, color: '#a9d2e2', gain: 0.9, alpha: 0.42, add: 1 }); }
    },
  };
}

// ── 하늘 ─────────────────────────────────────────────────
function makeSky(tex, group, look) {
  const N = 150;
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  const kind = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  g.setAttribute('at', at);
  g.setAttribute('kind', kind);
  const u = { map: { value: tex.clouds }, fogC: { value: new T.Color(look.fog) }, density: { value: look.density } };
  const m = new T.Mesh(g, new T.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'attribute vec4 at, kind; varying vec2 vUv; varying vec4 vK; varying float vFar; varying float vY; void main(){ vUv = position.xy + 0.5; vK = kind; vec4 v = viewMatrix * vec4(at.xyz, 1.0); v.xy += position.xy * vec2(kind.y, 0.62) * at.w; vFar = -v.z; vY = at.y + position.y * at.w * 0.62; gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform sampler2D map; uniform vec3 fogC; uniform float density; varying vec2 vUv; varying vec4 vK; varying float vFar; varying float vY; void main(){ vec2 c = vec2(mod(vK.x, 2.0), floor(vK.x / 2.0)); vec4 t = texture2D(map, (c + vec2(vUv.x, 0.14 + vUv.y * 0.72)) * 0.5); float a = t.a * vK.z * smoothstep(6.0, 46.0, vFar); if(a < 0.004) discard;
      float lit = smoothstep(0.05, 0.85, vUv.y * 0.75 + t.r * 0.3); vec3 k = mix(vec3(0.42, 0.34, 0.5), vec3(1.25, 0.96, 0.78), lit) * (0.5 + 0.6 * t.r); k = mix(vec3(0.55, 0.42, 0.52), k, smoothstep(-95.0, -25.0, vY)); float f = 1.0 - exp(-density * density * vFar * vFar); gl_FragColor = vec4(mix(k, fogC, f * 0.86), a * (1.0 - f * 0.35)); }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 2;
  group.add(m);
  const r = dice(8);
  const DEEP = 420;
  const puffs = Array.from({ length: N }, (_, i) => {
    const deck = i < 118;
    const wide = deck ? 260 : 150;
    return { x: deck ? (r() - 0.5) * 2 * wide : (r() < 0.5 ? -1 : 1) * (66 + r() * 90), y: deck ? -34 - r() * 30 : -12 + r() * 46, z: 40 - r() * DEEP, s: deck ? 58 + r() * 66 : 36 + r() * 46, f: Math.floor(r() * 4), flip: r() < 0.5 ? -1 : 1, a: deck ? 0.95 : 0.85 };
  });
  // 구름을 뚫고 솟은 산봉우리
  const rock = new T.MeshStandardMaterial({ map: tex.ground, vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true });
  const peaks = Array.from({ length: 7 }, (_, i) => {
    const h = 70 + r() * 50;
    const c = new T.ConeGeometry(38 + r() * 20, h, 11, 9).toNonIndexed();
    const p = c.getAttribute('position');
    const seen = new Map();
    for (let k = 0; k < p.count; k++) { const key = `${p.getX(k).toFixed(1)},${p.getY(k).toFixed(1)},${p.getZ(k).toFixed(1)}`; if (!seen.has(key)) seen.set(key, [(r() - 0.5) * 11, (r() - 0.5) * 8, (r() - 0.5) * 11]); const o = seen.get(key); p.setXYZ(k, p.getX(k) + o[0], p.getY(k) + o[1], p.getZ(k) + o[2]); }
    c.computeVertexNormals();
    const nor = c.getAttribute('normal');
    const col = new Float32Array(p.count * 3);
    const uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) { const snow = nor.getY(k) > 0.34 && p.getY(k) > h * 0.02 ? 1 : 0; col.set(snow ? [2.6, 2.7, 3.1] : [0.55, 0.5, 0.56], k * 3); uv[k * 2] = (p.getX(k) + p.getZ(k)) / 34; uv[k * 2 + 1] = p.getY(k) / 34; }
    c.setAttribute('color', new T.BufferAttribute(col, 3));
    c.setAttribute('uv', new T.BufferAttribute(uv, 2));
    const q = new T.Mesh(c, rock);
    q.position.set((i % 2 ? 1 : -1) * (115 + r() * 95), -62 - r() * 12, 30 - i * 66);
    group.add(q);
    return q;
  });
  return {
    floor: null,
    update(dt, p, fx, size, crushed, api) {
      const v = api.scroll;
      for (const c of puffs) { c.z += v * (c.y < -30 ? 0.86 : 1) * dt; if (c.z > 46) { c.z -= DEEP; } }
      for (const q of peaks) { q.position.z += v * 0.86 * dt; if (q.position.z > 90) q.position.z -= 462; }
      puffs.sort((a, b) => a.z - b.z);
      puffs.forEach((c, i) => { const fade = Math.min(1, (c.z + DEEP - 40) / 60); at.array.set([c.x + p.x * 0.12, c.y, c.z, c.s], i * 4); kind.array.set([c.f, c.flip, c.a * Math.max(0, fade), 0], i * 4); });
      at.needsUpdate = kind.needsUpdate = true;
      if (Math.random() < dt * 26) fx.put({ x: fx.R(-60, 60), y: fx.R(-16, 26), z: -130, vz: 60, life: 1.5, size: 0.09, stretch: 90, mode: 1, ax: 0, ay: 0, az: 1, frame: F.streak, color: '#fff3e0', gain: 1, alpha: 0.35, add: 1 });
    },
  };
}

export function makeWorld(name, tex, stage) {
  const look = LOOK[name];
  const scene = new T.Scene();
  const sky = skyDome(look, tex[look.sky]);
  const probe = new T.Scene();
  const dome = new T.Mesh(sky.dome.geometry, sky.dome.material.clone());
  dome.material.uniforms = sky.uniforms;
  dome.material.vertexShader = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  probe.add(dome);
  scene.environment = stage.light(probe);
  scene.environmentIntensity = look.env;
  scene.fog = new T.FogExp2(look.fog, look.density);
  scene.add(sky.dome);
  const sun = new T.DirectionalLight(look.sun, look.sunGain);
  sun.castShadow = true;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  const hemi = new T.HemisphereLight(...look.hemi);
  scene.add(hemi);
  const lamps = [0].map(() => { const l = new T.PointLight('#ff9a4a', 0, 90, 1.6); scene.add(l); return l; });
  const group = new T.Group();
  scene.add(group);
  const part = name === 'city' ? makeCity(tex, group) : name === 'sea' ? makeSea(tex, group, look, sky.uniforms) : name === 'sky' ? makeSky(tex, group, look) : { floor: 0, update() {} };
  let turn = 0;
  let span = 0;
  const off = new T.Vector3(...look.sunAt).normalize().multiplyScalar(150);
  return {
    name, look, scene, group, sun, hemi, sky: sky.uniforms, part, floor: part.floor,
    // 번쩍이는 빛. 포를 쏘거나 터질 때
    lamp(x, y, z, gain, color = '#ff9a4a') { const l = lamps[turn++ % lamps.length]; if (gain < l.intensity) return; l.position.set(x, y, z); l.intensity = gain; l.color.set(color); if (part.uniforms) part.uniforms.lamp.value.set(x, z, 10 + gain * 0.012, Math.min(2.2, gain * 0.0016)); },
    update(dt, p, fx, size, crushed, api) {
      for (const l of lamps) l.intensity *= Math.max(0, 1 - dt * 9);
      part.update(dt, p, fx, size, crushed, api);
      const want = Math.round(52 + 26 * size);
      if (want !== span || sun.shadow.mapSize.x !== stage.quality.shadow) {
        span = want;
        const c = sun.shadow.camera;
        Object.assign(c, { left: -span, right: span, top: span, bottom: -span, near: 10, far: 330 });
        c.updateProjectionMatrix();
        if (sun.shadow.mapSize.x !== stage.quality.shadow) { sun.shadow.mapSize.setScalar(stage.quality.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      }
      const step = span * 2 / stage.quality.shadow * 8; // 그림자가 떨리지 않게 칸에 맞춰 옮긴다
      sun.target.position.set(Math.round(p.x / step) * step, 0, Math.round((p.z - span * 0.55) / step) * step);
      sun.position.copy(sun.target.position).add(off);
    },
  };
}
