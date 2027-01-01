// 모형을 짜 맞추는 도구. 조각을 더한 뒤 재질별로 하나로 합쳐 그리는 횟수를 줄인다.
// 앞은 -z, 위는 +y다.
import * as T from './vendor/three.min.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const swatch = new Map();
export const tint = hex => { if (!swatch.has(hex)) swatch.set(hex, new T.Color(hex)); return swatch.get(hex); };

// 세모 목록으로 각진 면의 형태를 만든다
function facets(tris) {
  const g = new T.BufferGeometry();
  const p = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => t.forEach((v, j) => { p[i * 9 + j * 3] = v.x; p[i * 9 + j * 3 + 1] = v.y; p[i * 9 + j * 3 + 2] = v.z; }));
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}
// 모서리를 깎은 상자. 깎인 면이 빛을 받아 쇳덩이처럼 보인다. taper를 주면 위가 좁아진다
export function slab(w, h, d, c = Math.min(w, h, d) * 0.12, taper = [1, 1]) {
  const half = [w / 2, h / 2, d / 2];
  const point = (s, axis) => {
    const q = s.map((sign, k) => sign * (half[k] - (k === axis ? 0 : c)));
    if (q[1] > 0) { q[0] *= taper[0]; q[2] *= taper[1]; }
    return V(...q);
  };
  const tris = [];
  const face = list => {
    const mid = list.reduce((a, v) => a.add(v), V(0, 0, 0)).divideScalar(list.length);
    for (let i = 1; i < list.length - 1; i++) {
      const t = [list[0], list[i], list[i + 1]];
      const n = V(0, 0, 0).crossVectors(t[1].clone().sub(t[0]), t[2].clone().sub(t[0]));
      tris.push(n.dot(mid) < 0 ? [t[0], t[2], t[1]] : t);
    }
  };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const [b, e] = [(a + 1) % 3, (a + 2) % 3];
    face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const q = []; q[a] = s; q[b] = u; q[e] = v; return point(q, a); }));
    for (const s2 of [-1, 1]) { const q = o => { const r = []; r[a] = s; r[b] = s2; r[e] = o; return r; }; face([point(q(-1), a), point(q(-1), b), point(q(1), b), point(q(1), a)]); }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face([0, 1, 2].map(k => point([x, y, z], k)));
  return facets(tris);
}
// 단면을 앞뒤로 이어 선체를 만든다. rings: [z, [[x, y], ...]] 단면의 점 수는 같아야 한다
export function loft(rings, smooth = false) {
  const tris = [];
  const at = rings.map(([z, pts]) => pts.map(([x, y]) => V(x, y, z)));
  const n = at[0].length;
  for (let i = 0; i < at.length - 1; i++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [at[i][j], at[i][(j + 1) % n], at[i + 1][(j + 1) % n], at[i + 1][j]];
    tris.push([a, b, c], [a, c, d]);
  }
  for (const [ring, flip] of [[at[0], true], [at.at(-1), false]]) {
    const mid = ring.reduce((a, v) => a.add(v), V(0, 0, 0)).divideScalar(n);
    for (let j = 0; j < n; j++) tris.push(flip ? [mid.clone(), ring[(j + 1) % n], ring[j]] : [mid.clone(), ring[j], ring[(j + 1) % n]]);
  }
  // 점을 도는 방향과 상관없이 바깥을 보게 한다
  const list = tris.filter(t => V(0, 0, 0).crossVectors(t[1].clone().sub(t[0]), t[2].clone().sub(t[0])).lengthSq() > 1e-10);
  let volume = 0;
  for (const [a, b, c] of list) volume += a.dot(V(0, 0, 0).crossVectors(b, c));
  const g = facets(volume < 0 ? list.map(([a, b, c]) => [a, c, b]) : list);
  if (!smooth) return g;
  const flat = new T.BufferGeometry();
  flat.setAttribute('position', g.getAttribute('position'));
  const m = T.mergeVertices(flat, 1e-3);
  m.computeVertexNormals();
  return m.toNonIndexed();
}
// 좌우가 같은 단면. 오른쪽 점만 아래에서 위로 적는다
export const sym = (...pts) => [...pts, ...pts.slice().reverse().filter(p => p[0] > 1e-4).map(([x, y]) => [-x, y])];
// 옆모습(z, y)을 x로 두껍게 한다
export function side(points, width, bevel = 0.08) {
  const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  const g = new T.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -width / 2 + bevel);
  g.rotateY(-Math.PI / 2); // (z, y, 두께) → x가 두께, z가 앞뒤
  return g;
}
// 위에서 본 모습(x, z)을 y로 두껍게 한다. 날개에 쓴다
export function plan(points, thick, bevel = 0.05) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  const g = new T.ExtrudeGeometry(shape, { depth: Math.max(0.01, thick - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 1.6, bevelOffset: -bevel * 1.6, bevelSegments: 1 });
  g.translate(0, 0, -thick / 2 + bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}
export const rod = (r1, r2, len, seg = 16) => new T.CylinderGeometry(r1, r2, len, seg, 1).rotateX(-Math.PI / 2); // r1이 앞쪽
export const post = (r1, r2, len, seg = 12) => new T.CylinderGeometry(r1, r2, len, seg, 1);
export const ball = (r, a = 20, b = 14) => new T.SphereGeometry(r, a, b);
export const hoop = (r, t, seg = 28, tube = 8) => new T.TorusGeometry(r, t, tube, seg);

const up = V(0, 1, 0);
export class Kit {
  // tile 철판 무늬가 한 번 되풀이되는 길이, dirt 아래쪽이 흙빛으로 물드는 정도, low와 high는 그 높이
  constructor({ tile = 5, dirt = null, low = 0, high = 3 } = {}) { Object.assign(this, { tile, dirt: dirt && tint(dirt), low, high, solid: [], light: [], count: 0 }); }
  add(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, metal = 0.55, rough = 0.62, glow = 0, both = false, shade = 1 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new T.Matrix4().compose(V(...at), new T.Quaternion().setFromEuler(new T.Euler(...rot, 'YXZ')), Array.isArray(scale) ? V(...scale) : V(scale, scale, scale));
    g.applyMatrix4(m);
    if (m.determinant() < 0) { // 뒤집힌 면을 바로잡는다
      for (const name of ['position', 'normal']) { const a = g.getAttribute(name); for (let i = 0; i < a.count; i += 3) { const t = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)]; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, ...t); } }
    }
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const n = pos.count;
    const uv = new Float32Array(n * 2);
    const col = new Float32Array(n * 3);
    const surf = new Float32Array(n * 2);
    const c = tint(color);
    const shift = [((this.count * 0.377) % 1), ((this.count * 0.619) % 1)];
    this.count++;
    const a = V(0, 0, 0);
    for (let i = 0; i < n; i += 3) {
      a.set(nor.getX(i) + nor.getX(i + 1) + nor.getX(i + 2), nor.getY(i) + nor.getY(i + 1) + nor.getY(i + 2), nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2));
      const [ax, ay, az] = [Math.abs(a.x), Math.abs(a.y), Math.abs(a.z)];
      for (let k = i; k < i + 3; k++) {
        const [x, y, z] = [pos.getX(k), pos.getY(k), pos.getZ(k)];
        const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
        uv[k * 2] = u / this.tile + shift[0];
        uv[k * 2 + 1] = v / this.tile + shift[1];
        // 아래를 보는 면과 낮은 곳은 어둡게 해서 무게를 준다
        const ny = nor.getY(k);
        const h = Math.min(1, Math.max(0, (y - this.low) / (this.high - this.low)));
        const ao = shade * (0.62 + 0.38 * Math.min(1, ny * 0.5 + 0.75)) * (0.6 + 0.4 * h);
        const d = this.dirt ? (1 - h) * 0.55 : 0;
        for (let q = 0; q < 3; q++) { const base = [c.r, c.g, c.b][q]; col[k * 3 + q] = glow ? base * glow : (this.dirt ? base * (1 - d) + [this.dirt.r, this.dirt.g, this.dirt.b][q] * d : base) * ao; }
        surf[k * 2] = metal;
        surf[k * 2 + 1] = rough + (this.dirt ? d * 0.5 : 0);
      }
    }
    g.deleteAttribute('uv');
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    if (!glow) g.setAttribute('surf', new T.BufferAttribute(surf, 2));
    (glow ? this.light : this.solid).push(g);
    if (both) this.add(geo, color, { at: [-at[0], at[1], at[2]], rot: [rot[0], -rot[1], -rot[2]], scale: Array.isArray(scale) ? [-scale[0], scale[1], scale[2]] : [-scale, scale, scale], metal, rough, glow, shade });
    return this;
  }
  // 이음새의 굵은 볼트를 줄지어 박는다
  bolts(from, to, count, r, color = '#3a3d40') {
    for (let i = 0; i < count; i++) { const t = count === 1 ? 0.5 : i / (count - 1); this.add(ball(r, 6, 4), color, { at: from.map((v, k) => v + (to[k] - v) * t), metal: 0.8, rough: 0.45 }); }
    return this;
  }
  build() {
    const out = {};
    if (this.solid.length) out.solid = T.mergeGeometries(this.solid);
    if (this.light.length) out.light = T.mergeGeometries(this.light);
    for (const g of [...this.solid, ...this.light]) g.dispose();
    return out;
  }
}
export { V, up };

// ── 재질 ─────────────────────────────────────────────────
// 모든 기계가 같은 철판 그림을 나눠 쓰고 색과 광택은 꼭짓점에 적어 둔다
export const mats = {};
export function makeMaterials(tex) {
  const metal = extra => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, color: new T.Color(1.55, 1.55, 1.55), map: tex.plate, normalMap: tex.plateN, roughness: 1, metalness: 1, envMapIntensity: 1, ...extra });
    m.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), texture2D(map, vMapUv).rgb * 2.7, 0.92);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.y * (0.55 + 0.75 * texture2D(normalMap, vNormalMapUv).b), 0.08, 1.0);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.x;')
        .replace('#include <normal_fragment_maps>', 'vec2 bump = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale; normal = normalize(tbn * vec3(bump, sqrt(max(0.05, 1.0 - dot(bump, bump)))));');
    };
    return m;
  };
  mats.solid = metal({});
  mats.flash = metal({ emissive: new T.Color(1.6, 1.3, 1.1) });
  mats.charged = metal({ emissive: new T.Color(0.5, 0.16, 0.02) });
  mats.light = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  mats.dead = new T.MeshBasicMaterial({ color: '#1b1614' });
  return mats;
}
// 합친 조각을 그릴 수 있는 덩이로 만든다
export function mesh(built, { shadow = true } = {}) {
  const g = new T.Group();
  if (built.solid) { const m = new T.Mesh(built.solid, mats.solid); m.castShadow = shadow; m.receiveShadow = true; m.userData.solid = true; g.add(m); }
  if (built.light) { const m = new T.Mesh(built.light, mats.light); m.userData.light = true; g.add(m); }
  return g;
}
export const spot = (parent, x, y, z) => { const o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
