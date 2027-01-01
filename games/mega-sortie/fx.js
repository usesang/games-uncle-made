// 불꽃, 연기, 물보라, 광선, 조준 표시. 모두 한 번에 그린다.
import * as T from './vendor/three.min.js';

// fx.webp의 칸 번호. 16부터는 그림 없이 셰이더가 그린다
export const F = { smoke: 0, fire: 4, shock: 8, flare: 9, scorch: 10, spray: 11, glow: 12, streak: 13, ring: 14, foam: 15, bar: 16, lane: 17, lock: 18, gauge: 19, warn: 20, dome: 21 };
const MAX = 1400;

export function makeFx(texture) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const data = ['iPos', 'iAxis', 'iColor', 'iMisc'].map(name => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(name, a); return a; });
  const uniforms = { map: { value: texture }, fog: { value: new T.Color() }, density: { value: 0 }, time: { value: 0 }, sun: { value: new T.Color(1, 1, 1) } };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide,
    vertexShader: `attribute vec4 iPos, iAxis, iColor, iMisc; varying vec2 vUv; varying vec4 vColor; varying vec4 vMisc; varying float vFar; varying vec4 vAxis;
      void main(){ vUv = position.xy + 0.5; vColor = iColor; vMisc = iMisc; vAxis = iAxis; float size = iPos.w; float mode = iMisc.w; vec3 c = iPos.xyz; float s = sin(iMisc.x), k = cos(iMisc.x); vec2 q = position.xy;
        vec4 view;
        if(mode < 0.5 || mode > 2.5){ q *= vec2(1.0, iAxis.w); q = vec2(q.x * k - q.y * s, q.x * s + q.y * k); view = viewMatrix * vec4(c, 1.0); view.xy += q * size; }
        else if(mode < 1.5){ vec3 a = normalize(iAxis.xyz + vec3(1e-5)); vec3 e = normalize(cross(a, c - cameraPosition) + vec3(1e-6)); view = viewMatrix * vec4(c + e * q.x * size + a * q.y * size * iAxis.w, 1.0); }
        else { q *= vec2(1.0, iAxis.w); q = vec2(q.x * k + q.y * s, -q.x * s + q.y * k); view = viewMatrix * vec4(c + vec3(q.x, 0.0, q.y) * size, 1.0); }
        vFar = -view.z; gl_Position = projectionMatrix * view; if(mode > 2.5) gl_Position.z = -gl_Position.w * 0.98; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 fog, sun; uniform float density, time; varying vec2 vUv; varying vec4 vColor; varying vec4 vMisc; varying vec4 vAxis; varying float vFar;
      void main(){ float f = floor(vMisc.y + 0.5); vec4 t; vec2 u = vUv * 2.0 - 1.0; float add = vMisc.z;
        if(f < 15.5){ vec2 cell = vec2(mod(f, 4.0), floor(f / 4.0)); t = texture2D(map, vec2((cell.x + vUv.x) / 4.0, 1.0 - (cell.y + 1.0 - vUv.y) / 4.0)); if(f < 3.5) t.rgb *= mix(vec3(0.62), sun, smoothstep(-0.7, 0.9, u.y)); }
        else if(f < 16.5){ float n = 0.86 + 0.14 * sin(vUv.y * vAxis.w * 2.0 - time * 46.0); float e = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y); t = vec4(vec3(1.0), exp(-u.x * u.x * 7.0) * n * e); }
        else if(f < 17.5){ float edge = smoothstep(0.86, 0.94, abs(u.x)) * smoothstep(1.0, 0.97, abs(u.x)); float chev = smoothstep(0.42, 0.5, fract(vUv.y * vAxis.w * 0.9 + abs(u.x) * 0.5 - time * 2.2)) * 0.5; float fill = step(1.0 - vUv.y, vAxis.x) * 0.34; t = vec4(vec3(1.0), (edge + chev * 0.5 + fill + 0.1) * smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.8, 1.0 - vUv.y)); }
        else if(f < 18.5){ vec2 a = abs(u); float b = step(0.8, max(a.x, a.y)) * step(max(a.x, a.y), 0.94) * step(0.48, min(a.x, a.y)); float dotc = smoothstep(0.1, 0.06, length(u)); t = vec4(vec3(1.0), b + dotc * 0.9); }
        else if(f < 19.5){ float in1 = step(abs(u.y), 0.6) * step(abs(u.x), 0.97); float on = step(vUv.x, vAxis.x); t = vec4(mix(vec3(0.03), vColor.rgb, in1 * on) / max(vColor.rgb, 0.001), 0.9); }
        else if(f < 20.5){ float r = length(u); float ring = smoothstep(0.05, 0.0, abs(r - 0.94)) + smoothstep(0.035, 0.0, abs(r - vAxis.x * 0.94)) * 0.9; float a = atan(u.y, u.x); float seg = step(0.5, fract(a * 1.9099 + time * 0.5)); float mark = smoothstep(0.03, 0.0, abs(r - 0.76)) * seg * 0.7; t = vec4(vec3(1.0), (ring + mark + step(r, vAxis.x * 0.94) * 0.28 + step(r, 0.94) * 0.1) * step(r, 1.0)); }
        else { float r = length(u); float z = sqrt(max(0.0, 1.0 - r * r)); vec2 h = u / (0.55 + z * 0.6) * 5.0; vec2 p = vec2(h.x * 1.1547, h.y + mod(floor(h.x * 1.1547), 2.0) * 0.5); vec2 w = abs(fract(p) - 0.5); float hex = smoothstep(0.4, 0.5, max(w.x * 1.1, w.y)); t = vec4(vec3(1.0), step(r, 1.0) * (pow(r, 5.0) * 0.9 + hex * 0.35 * (0.3 + r) + 0.05)); }
        float a = t.a * vColor.a; if(a < 0.003) discard; vec3 c = t.rgb * vColor.rgb;
        float fogged = 1.0 - exp(-density * density * vFar * vFar); if(vMisc.w > 2.5) fogged = 0.0;
        c = mix(c, add > 0.5 ? vec3(0.0) : fog, fogged * (add > 0.5 ? 0.75 : 1.0));
        gl_FragColor = vec4(c * a, a * (1.0 - add)); }`,
  });
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;

  let live = [];
  let now = [];      // 이번 장면에만 그리는 것
  const free = [];
  let thin = 1;      // 느린 기기에서는 덜 뿌린다
  const color = new T.Color();
  const swatch = new Map();
  const rgb = c => { if (!swatch.has(c)) { color.set(c); swatch.set(c, [color.r, color.g, color.b]); } return swatch.get(c); };
  // 태어나는 조각. grow 커지는 빠르기, drag 느려지는 정도, rise 떠오르거나 떨어지는 힘
  function put(o) {
    if (live.length > MAX - 260) return null;
    const p = free.pop() || {};
    Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, t: 0, size: 1, grow: 0, color: '#ffffff', to: null, gain: 1, alpha: 1, frame: 0, rot: Math.random() * 6.28, spin: 0, drag: 0, rise: 0, add: 0, mode: 0, stretch: 1, ax: 0, ay: 1, az: 0, ease: 0.15, floor: null, stick: 0 }, o);
    live.push(p);
    return p;
  }
  const draw = o => { now.push({ gain: 1, alpha: 1, add: 1, rot: 0, mode: 0, stretch: 1, ax: 0, ay: 1, az: 0, ...o }); };
  const R = (a, b) => a + Math.random() * (b - a);
  const many = (n, make) => { const k = n * thin; for (let i = 0; i < Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); i++) put(make(i)); };

  function update(dt, scroll = 0) {
    uniforms.time.value = (uniforms.time.value + dt) % 100;
    const keep = [];
    for (const p of live) {
      p.t += dt;
      if (p.t >= p.life) { free.push(p); continue; }
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.rise * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += (p.vz + scroll * (1 - p.stick)) * dt;
      if (p.floor !== null && p.y < p.floor) { p.y = p.floor; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
      p.size += p.grow * dt; p.grow *= Math.max(0, 1 - p.drag * 0.6 * dt); p.rot += p.spin * dt;
      keep.push(p);
    }
    live = keep;
  }
  function flush() {
    const [pos, axis, col, misc] = data.map(a => a.array);
    const all = live.concat(now).sort((a, b) => a.z - b.z); // 카메라는 늘 -z를 보므로 먼 것부터다
    const n = Math.min(MAX, all.length);
    for (let i = 0; i < n; i++) {
      const p = all[i];
      const j = i * 4;
      let a = p.alpha;
      let c = rgb(p.color);
      if (p.life) {
        const t = p.t / p.life;
        a *= Math.min(1, p.t / (p.ease * p.life + 1e-4)) * (1 - t) ** (p.add ? 1 : 1.4) * (p.add ? 1 : 1.3);
        if (p.to) { const e = rgb(p.to); c = [c[0] + (e[0] - c[0]) * t, c[1] + (e[1] - c[1]) * t, c[2] + (e[2] - c[2]) * t]; }
      }
      pos[j] = p.x; pos[j + 1] = p.y; pos[j + 2] = p.z; pos[j + 3] = p.size;
      axis[j] = p.mode === 1 && p.life ? (p.follow ? p.vx : p.ax) : p.ax; axis[j + 1] = p.mode === 1 && p.follow ? p.vy : p.ay; axis[j + 2] = p.mode === 1 && p.follow ? p.vz : p.az; axis[j + 3] = p.stretch;
      col[j] = c[0] * p.gain; col[j + 1] = c[1] * p.gain; col[j + 2] = c[2] * p.gain; col[j + 3] = Math.min(1, a);
      misc[j] = p.rot; misc[j + 1] = p.frame; misc[j + 2] = p.add; misc[j + 3] = p.mode;
    }
    for (const a of data) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    g.instanceCount = n;
    now = [];
  }
  function clear() { free.push(...live); live = []; now = []; }

  // ── 자주 쓰는 모양 ───────────────────────────────────────
  const sparks = (x, y, z, n, speed, color = '#ffb45a', floor = null) => many(n, () => { const a = R(0, 6.28); const b = R(-0.2, 1.3); const v = R(0.3, 1) * speed; return { x, y, z, vx: Math.cos(a) * Math.cos(b) * v, vy: Math.sin(b) * v, vz: Math.sin(a) * Math.cos(b) * v, life: R(0.3, 0.95), size: R(0.1, 0.24) * (1 + speed / 60), stretch: 6, frame: F.streak, color, gain: 5, add: 1, mode: 1, follow: 1, rise: floor === null ? -6 : -32, drag: 1.1, floor, ease: 0.01 }; });
  const smoke = (x, y, z, n, size, o = {}) => many(n, () => ({ x: x + R(-1, 1) * size * 0.4, y: y + R(-0.3, 0.6) * size * 0.4, z: z + R(-1, 1) * size * 0.4, vx: R(-1, 1) * size * 0.9, vy: R(0.3, 1.5) * size * 0.7, vz: R(-1, 1) * size * 0.9, life: R(0.9, 2), size: size * R(0.6, 1.1), grow: size * 1.1, frame: F.smoke + Math.floor(R(0, 4)), color: '#4a423d', to: '#2b2827', alpha: 0.78, spin: R(-0.6, 0.6), drag: 1.5, rise: 1.5, ...o }));
  // size는 폭발의 반지름쯤. where는 city, sea, sky
  function blast(x, y, z, size, where = 'city', hue = null) {
    put({ x, y, z, life: 0.16, size: size * 5, frame: F.flare, color: hue || '#ffd9a0', gain: 5, add: 1, ease: 0.01 });
    put({ x, y, z, life: 0.34, size: size * 4.4, grow: size * 3, frame: F.glow, color: hue || '#ff9a3c', gain: 3.2, add: 1, ease: 0.01 });
    many(4 + size * 1.1, () => ({ x: x + R(-0.5, 0.5) * size, y: y + R(-0.3, 0.6) * size, z: z + R(-0.5, 0.5) * size, vx: R(-1, 1) * size * 1.6, vy: R(-0.2, 1.5) * size * 1.3, vz: R(-1, 1) * size * 1.6, life: R(0.28, 0.62), size: size * R(0.9, 1.7), grow: size * 3, frame: F.fire + Math.floor(R(0, 4)), color: hue || '#ffffff', to: hue || '#ff5a1e', gain: 2.6, add: 1, spin: R(-2, 2), drag: 3, ease: 0.02 }));
    smoke(x, y + size * 0.2, z, 4 + size * 1.5, size * 1.15, where === 'sea' ? { color: '#5a6266', to: '#39434a' } : where === 'sky' ? { color: '#8d7f88', to: '#b7a5a8', rise: -0.5 } : {});
    sparks(x, y, z, 8 + size * 3, 16 + size * 4, '#ffb45a', where === 'city' ? 0.1 : null);
    put({ x, y: where === 'sky' ? y : Math.max(0.4, y * 0.4), z, life: 0.5, size: size * 1.5, grow: size * 15, frame: F.shock, color: '#ffd0a0', gain: 1.5, alpha: 0.75, add: 1, mode: where === 'sky' ? 0 : 2, drag: 1.6, ease: 0.01 });
    if (where === 'city' && y < size * 1.6) put({ x, y: 0.09, z, life: 9, size: size * 3.4, frame: F.scorch, color: '#0b0908', alpha: 0.85, mode: 2, ease: 0.002 });
    if (where === 'sea' && y < size * 2) splash(x, z, size * 1.2);
  }
  function splash(x, z, size, y = 0) {
    many(3 + size * 0.7, () => ({ x: x + R(-0.4, 0.4) * size, y: y + size * 0.8, z: z + R(-0.4, 0.4) * size, vy: R(0.5, 1.2) * size * 1.9, vx: R(-1, 1) * size * 0.5, vz: R(-1, 1) * size * 0.5, life: R(0.6, 1.2), size: size * R(1.3, 2.3), stretch: 1.35, grow: size, rot: R(-0.25, 0.25), frame: F.spray, color: '#cfe4ee', to: '#8fb2c4', alpha: 0.85, drag: 0.5, rise: -size * 3.4, ease: 0.04 }));
    put({ x, y: y + 0.5, z, life: 1.8, size: size * 2, grow: size * 3.4, frame: F.foam, color: '#d8ecf4', alpha: 0.75, mode: 2, ease: 0.05 });
  }
  const puffs = (x, y, z, size, color = '#9a8a78') => smoke(x, y, z, 2, size, { color, to: '#6a5e54', alpha: 0.5, life: R(0.5, 1) });
  return { mesh, uniforms, put, draw, many, update, flush, clear, sparks, smoke, blast, splash, puffs, R, get count() { return live.length; }, set thin(v) { thin = v; } };
}

// 튀어 나가는 쇳조각
export function makeDebris(material, max = 130) {
  const geo = new T.BoxGeometry(1, 0.34, 0.7, 1, 1, 1).toNonIndexed();
  const n = geo.getAttribute('position').count;
  geo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(0.06), 3));
  geo.setAttribute('surf', new T.BufferAttribute(new Float32Array(n * 2).fill(0.7), 2));
  const mesh = new T.InstancedMesh(geo, material, max);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const bits = Array.from({ length: max }, () => ({ on: false, p: new T.Vector3(0, -999, 0), v: new T.Vector3(), r: new T.Euler(), w: new T.Vector3(), s: 1, t: 0 }));
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const sc = new T.Vector3();
  let next = 0;
  return {
    mesh,
    burst(x, y, z, count, speed, size) {
      for (let i = 0; i < count; i++) {
        const b = bits[next++ % max];
        const a = Math.random() * 6.28;
        const k = (0.3 + Math.random()) * speed;
        b.on = true; b.t = 0; b.life = 1.6 + Math.random() * 1.6; b.s = size * (0.35 + Math.random());
        b.p.set(x + (Math.random() - 0.5) * size, y + 0.5, z + (Math.random() - 0.5) * size);
        b.v.set(Math.cos(a) * k, (0.5 + Math.random()) * speed, Math.sin(a) * k);
        b.w.set(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6);
      }
    },
    update(dt, floor, scroll, fx) {
      bits.forEach((b, i) => {
        if (b.on) {
          b.t += dt;
          b.v.y -= 30 * dt;
          b.p.addScaledVector(b.v, dt);
          b.p.z += scroll * dt;
          if (floor !== null && b.p.y < floor) { b.p.y = floor; if (b.sink) { b.on = false; } b.v.y *= -0.35; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.5); }
          b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
          if (fx && b.s > 0.7 && b.t < 0.9 && Math.random() < dt * 16) fx.put({ x: b.p.x, y: b.p.y, z: b.p.z, life: 0.8, size: b.s * 0.9, grow: b.s * 1.8, frame: F.smoke + (i % 4), color: '#5a4a40', alpha: 0.5, drag: 1 });
          if (b.t > b.life) b.on = false;
        }
        const s = b.on ? b.s * Math.min(1, (b.life - b.t) * 3) : 0;
        m.compose(b.p, q.setFromEuler(b.r), sc.setScalar(Math.max(1e-4, s)));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { for (const b of bits) b.on = false; },
  };
}
