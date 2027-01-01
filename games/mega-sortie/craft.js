// 우리 편 세 대의 모형. 거대해지면 숨어 있던 무기가 펼쳐진다.
import * as T from './vendor/three.min.js';
import { Kit, slab, loft, sym, side, plan, rod, post, ball, hoop, mesh, spot, mats } from './kit.js?v=71dc7f12';

const AMBER = '#ff8a1e';
const CYAN = '#35d8ff';
const RED = '#ff3a1c';

// ── 탱크 ─────────────────────────────────────────────────
// 궤도가 지나가는 길. 앞뒤 바퀴는 들려 있다
function trackPath() {
  const pts = [[-4.9, 1.25], [-4.55, 1.95], [-3.6, 2.15], [0, 2.1], [3.6, 2.15], [4.6, 1.95], [4.95, 1.3], [4.55, 0.62], [3.4, 0.12], [0, 0.1], [-3.4, 0.12], [-4.5, 0.55]];
  return new T.CatmullRomCurve3(pts.map(([z, y]) => new T.Vector3(0, y, z)), true, 'catmullrom', 0.35);
}
const LINKS = 46;
function tank() {
  const olive = '#5c6044';
  const dark = '#2a2d2b';
  const steel = '#6a6d6b';
  const trim = '#c8611d';
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 5.2, dirt: '#6d5540', low: 0, high: 2.4 });
  // 차체: 앞이 비스듬하고 뒤는 높다
  k.add(loft([
    [-5.3, sym([1.5, 1.5], [1.75, 1.65], [1.5, 1.85])], [-4.5, sym([1.75, 0.95], [2.1, 1.7], [1.8, 2.25])], [-2.6, sym([1.85, 0.75], [2.3, 1.8], [2, 2.85])],
    [3.9, sym([1.85, 0.75], [2.3, 1.8], [2.05, 2.95])], [5, sym([1.75, 1], [2.1, 1.9], [1.85, 2.75])],
  ]), olive);
  // 앞쪽 덧댄 장갑 벽돌
  for (let r = 0; r < 2; r++) for (let i = -2; i <= 2; i++) k.add(slab(0.72, 0.16, 0.66, 0.05), i === 0 && r === 0 ? trim : olive, { at: [i * 0.78, 2.32 + r * 0.33, -4.02 + r * 0.75], rot: [0.43, 0, 0] });
  k.add(slab(3.9, 0.34, 0.5, 0.1), dark, { at: [0, 1.25, -5.1] });
  k.add(hoop(0.2, 0.07, 12, 6), steel, { at: [1.1, 1.15, -5.42], rot: [0, 0, 0], both: true, metal: 0.9 });
  // 옆 치마 장갑: 조각마다 틈이 있다
  for (let i = 0; i < 6; i++) {
    const z = -4.05 + i * 1.64;
    k.add(slab(0.3, 1.25, 1.52, 0.1), i === 0 || i === 5 ? trim : olive, { at: [3.62, 1.72 + (i === 0 || i === 5 ? 0.12 : 0), z], rot: [0, 0, -0.07], both: true });
    k.add(slab(0.1, 0.16, 1.1, 0.03), dark, { at: [3.8, 2.05, z], both: true });
    k.bolts([3.81, 1.4, z - 0.55], [3.81, 1.4, z + 0.55], 3, 0.05); k.bolts([-3.81, 1.4, z - 0.55], [-3.81, 1.4, z + 0.55], 3, 0.05);
  }
  k.add(slab(1.55, 0.2, 10.2, 0.07), olive, { at: [2.75, 2.42, 0.02], both: true });
  k.add(slab(1.5, 0.18, 0.95, 0.06), olive, { at: [2.75, 2.2, -5.3], rot: [-0.55, 0, 0], both: true });
  for (let i = 0; i < 3; i++) k.add(slab(0.75, 0.42, 1.15, 0.1), i % 2 ? dark : olive, { at: [2.95, 2.72, -0.6 + i * 1.35], both: true });
  // 바퀴
  for (let i = 0; i < 6; i++) { const z = -3.25 + i * 1.3; k.add(rod(0.56, 0.56, 1.1, 18), dark, { at: [2.72, 0.72, z], rot: [0, Math.PI / 2, 0], both: true, metal: 0.3, rough: 0.9 }); k.add(rod(0.3, 0.36, 1.24, 12), steel, { at: [2.76, 0.72, z], rot: [0, -Math.PI / 2, 0], both: true, metal: 0.85, rough: 0.4 }); }
  for (const z of [-4.35, 4.4]) { k.add(rod(0.66, 0.66, 1.05, 14), steel, { at: [2.72, 1.28, z], rot: [0, Math.PI / 2, 0], both: true, metal: 0.85, rough: 0.45 }); for (let i = 0; i < 10; i++) k.add(slab(0.9, 0.18, 0.16, 0.03), steel, { at: [2.72, 1.28 + Math.sin(i * 0.628) * 0.74, z + Math.cos(i * 0.628) * 0.74], rot: [-i * 0.628, 0, 0], both: true }); }
  // 엔진 덮개와 배기구
  k.add(slab(3.3, 0.3, 2.3, 0.1), dark, { at: [0, 3, 3.6] });
  for (let i = 0; i < 6; i++) { k.add(slab(3, 0.16, 0.16, 0.03), steel, { at: [0, 3.19, 2.75 + i * 0.33], rot: [0.5, 0, 0], metal: 0.8 }); if (i < 5) k.add(slab(2.7, 0.03, 0.12, 0.01), AMBER, { at: [0, 3.165, 2.92 + i * 0.33], glow: 2.6 }); }
  for (const x of [1.35, -1.35]) { k.add(rod(0.34, 0.38, 1.1, 14), steel, { at: [x, 2.15, 5.25], metal: 0.9, rough: 0.35 }); k.add(rod(0.25, 0.25, 0.06, 14), AMBER, { at: [x, 2.15, 5.82], glow: 1.8 }); k.add(hoop(0.34, 0.07, 14, 6), dark, { at: [x, 2.15, 5.8] }); }
  // 불빛
  k.add(slab(0.62, 0.17, 0.1, 0.03), '#ffd9a0', { at: [1.5, 2.08, -5.16], rot: [0.3, 0, 0], both: true, glow: 7 });
  k.add(slab(0.85, 0.3, 0.3, 0.07), dark, { at: [1.5, 2.1, -4.98], rot: [0.3, 0, 0], both: true });
  k.add(slab(0.07, 0.1, 2.7, 0.02), AMBER, { at: [2.14, 2.64, -0.7], both: true, glow: 2.4 });
  k.add(slab(0.5, 0.15, 0.06, 0.02), RED, { at: [2.7, 2.1, 5.13], both: true, glow: 3.5 });
  body.add(mesh(k.build()));

  // 궤도
  const shoe = new Kit({ tile: 3, dirt: '#5b4632', low: -1, high: 0.3 }).add(slab(1.34, 0.17, 0.44, 0.04), '#3b3a37', { metal: 0.75, rough: 0.55 }).add(slab(1.28, 0.14, 0.11, 0.03), '#55524c', { at: [0, 0.14, 0], metal: 0.85, rough: 0.45 }).build();
  const belt = new T.InstancedMesh(shoe.solid, mats.solid, LINKS * 2);
  belt.castShadow = true;
  belt.frustumCulled = false;
  body.add(belt);
  const path = trackPath();
  const marks = Array.from({ length: 401 }, (_, i) => ({ p: path.getPointAt((i / 400) % 1), t: path.getTangentAt((i / 400) % 1) }));
  const roll = [0, 0];
  const mat = new T.Matrix4();
  function belts(left, right) {
    roll[0] = (roll[0] + left / 22 + 10) % 1;
    roll[1] = (roll[1] + right / 22 + 10) % 1;
    for (let s = 0; s < 2; s++) for (let i = 0; i < LINKS; i++) {
      const m = marks[Math.floor((((i / LINKS) + roll[s]) % 1) * 400)];
      const a = Math.atan2(-m.t.y, m.t.z);
      mat.makeRotationX(a + Math.PI);
      mat.setPosition(s ? 2.72 : -2.72, m.p.y, m.p.z);
      belt.setMatrixAt(s * LINKS + i, mat);
    }
    belt.instanceMatrix.needsUpdate = true;
  }
  belts(0, 0);

  // 포탑
  const turret = new T.Group();
  turret.position.set(0, 2.95, 0.15);
  body.add(turret);
  const t = new Kit({ tile: 4.6, low: -0.6, high: 1.2 });
  t.add(post(1.9, 2.05, 0.35, 28), dark, { at: [0, 0.05, 0] });
  t.add(loft([
    [-2.9, sym([0.8, 0.42], [1.05, 0.8], [0.72, 1.18])], [-1.5, sym([1.75, 0.2], [2.25, 0.75], [1.35, 1.55])], [0.9, sym([2.1, 0.2], [2.5, 0.8], [1.6, 1.72])],
    [2.6, sym([1.75, 0.35], [2, 0.9], [1.4, 1.6])], [3.3, sym([1.5, 0.55], [1.65, 0.95], [1.2, 1.4])],
  ]), olive);
  // 쐐기 모양 볼 장갑
  t.add(side([[-3.1, 0.35], [-1.1, 0.15], [1.2, 0.2], [1.2, 1.2], [-1, 1.35]], 0.34, 0.08), olive, { at: [2.22, 0, 0], rot: [0, -0.17, 0.1], both: true });
  t.add(slab(0.1, 0.5, 0.9, 0.03), trim, { at: [2.5, 0.78, -0.9], rot: [0, -0.17, 0.1], both: true });
  t.add(slab(0.1, 0.5, 0.26, 0.03), trim, { at: [2.57, 0.78, -0.05], rot: [0, -0.17, 0.1], both: true });
  t.add(slab(0.05, 0.1, 1.5, 0.02), AMBER, { at: [2.56, 1.17, 0.15], rot: [0, -0.17, 0.1], both: true, glow: 2.6 });
  t.add(post(0.62, 0.7, 0.42, 18), dark, { at: [0.72, 1.85, 0.75] });
  t.add(post(0.52, 0.58, 0.16, 18), olive, { at: [0.72, 2.12, 0.75] });
  for (let i = 0; i < 7; i++) t.add(slab(0.24, 0.13, 0.08, 0.02), '#7fe0ff', { at: [0.72 + Math.sin(i * 0.9) * 0.68, 1.9, 0.75 - Math.cos(i * 0.9) * 0.68], rot: [0, -i * 0.9, 0], glow: 1.6 });
  t.add(slab(0.55, 0.5, 0.8, 0.1), dark, { at: [-0.85, 1.85, -0.35] });
  t.add(slab(0.36, 0.22, 0.04, 0.02), AMBER, { at: [-0.85, 1.92, -0.77], glow: 4 });
  for (let i = 0; i < 4; i++) t.add(rod(0.11, 0.11, 0.5, 8), steel, { at: [1.72 + i * 0.12, 1.3 - i * 0.05, -1 + i * 0.24], rot: [0.5, -0.9, 0], both: true, metal: 0.85 });
  t.add(slab(2.9, 0.62, 0.95, 0.1), dark, { at: [0, 0.98, 3.6] });
  for (let i = 0; i < 5; i++) t.add(slab(0.08, 0.68, 1.02, 0.02), steel, { at: [-1.2 + i * 0.6, 0.98, 3.62], metal: 0.85 });
  for (const [x, h] of [[-1.35, 3.1], [1.5, 2.3]]) { t.add(post(0.02, 0.045, h, 6), '#1a1b1b', { at: [x, 1.5 + h / 2, 2.6] }); t.add(ball(0.06, 8, 6), RED, { at: [x, 1.5 + h, 2.6], glow: 5 }); }
  turret.add(mesh(t.build()));

  // 포신. 쏠 때 뒤로 밀린다
  const barrel = (parent, x, y, z, s) => {
    const gun = new T.Group();
    gun.position.set(x, y, z);
    gun.scale.setScalar(s);
    parent.add(gun);
    const b = new Kit({ tile: 3.4, low: -2, high: 0.4 });
    b.add(slab(1.15, 0.95, 1.3, 0.2), dark, { at: [0, 0, -0.1] });
    b.add(rod(0.33, 0.4, 3, 20), olive, { at: [0, 0, -2], metal: 0.6 });
    b.add(rod(0.27, 0.3, 3.6, 20), steel, { at: [0, 0, -4.9], metal: 0.85, rough: 0.42 });
    b.add(rod(0.42, 0.42, 0.95, 20), olive, { at: [0, 0, -3.9] });
    for (const q of [-1.1, -1.9, -2.7, -3.4]) b.add(rod(0.42, 0.42, 0.14, 20), dark, { at: [0, 0, q], metal: 0.8 });
    b.add(slab(0.95, 0.66, 1.25, 0.12), dark, { at: [0, 0, -6.95], metal: 0.8, rough: 0.45 });
    b.add(slab(1.06, 0.36, 0.22, 0.05), '#121212', { at: [0, 0, -6.75] }); b.add(slab(1.06, 0.36, 0.22, 0.05), '#121212', { at: [0, 0, -7.15] });
    b.add(rod(0.25, 0.25, 0.05, 18), '#0a0705', { at: [0, 0, -7.58] });
    b.add(hoop(0.27, 0.035, 18, 6), AMBER, { at: [0, 0, -7.58], glow: 2.2 });
    gun.add(mesh(b.build()));
    return { gun, home: z, kick: 0, muzzle: spot(gun, 0, 0, -7.7) };
  };
  const main = barrel(turret, 0, 0.82, -2.35, 1);
  // 거대해질 때만 나오는 것: 양옆 포신, 미사일 상자, 등 뒤의 동력로
  const extra = new T.Group();
  turret.add(extra);
  const wings = [barrel(extra, -2.5, 1.2, -1.6, 0.82), barrel(extra, 2.5, 1.2, -1.6, 0.82)];
  const e = new Kit({ tile: 4, low: -0.5, high: 2 });
  const tubes = [];
  for (const s of [-1, 1]) {
    e.add(slab(1.5, 1.3, 2.5, 0.16), olive, { at: [s * 2.5, 2.5, 1.3], rot: [0.16, 0, 0] });
    e.add(slab(1.62, 0.22, 2.62, 0.08), trim, { at: [s * 2.5, 3.1, 1.3], rot: [0.16, 0, 0] });
    for (let i = 0; i < 4; i++) { const [x, y] = [s * 2.5 + (i % 2 - 0.5) * 0.66, 2.42 + (i > 1 ? 0.6 : 0)]; e.add(rod(0.27, 0.27, 0.12, 14), '#140d0a', { at: [x, y, 0.02], rot: [0.16, 0, 0] }); e.add(hoop(0.27, 0.05, 14, 6), RED, { at: [x, y, -0.03], rot: [0.16, 0, 0], glow: 3.4 }); tubes.push(spot(extra, x, y, -0.2)); }
    e.add(slab(0.34, 1.6, 1.3, 0.12, [1, 0.5]), trim, { at: [s * 1.5, 2.1, 2.9], rot: [-0.35, 0, s * -0.2] });
  }
  e.add(ball(0.72, 20, 14), AMBER, { at: [0, 2, 3.05], glow: 3.6 });
  e.add(hoop(0.95, 0.16, 24, 8), dark, { at: [0, 2, 3.05], rot: [0.35, 0, 0] });
  e.add(hoop(0.95, 0.12, 24, 8), steel, { at: [0, 2, 3.05], rot: [1.4, 0, 0] });
  extra.add(mesh(e.build()));

  return {
    root, body, extra, length: 10,
    muzzles: { cannon: [main.muzzle, wings[0].muzzle, wings[1].muzzle], missile: tubes },
    exhaust: [spot(body, 1.35, 2.15, 5.9), spot(body, -1.35, 2.15, 5.9)],
    fire(slot) { const g = [main, ...wings][slot % 3]; g.kick = 1; },
    pose({ dt, aim, heading, speed, spin, pitch = 0 }) {
      turret.rotation.y = -(aim - heading);
      for (const g of [main, ...wings]) { g.kick = Math.max(0, g.kick - dt * 2.8); g.gun.position.z = g.home + g.kick ** 2 * 1.3; g.gun.rotation.x = pitch; }
      belts((speed + spin * 3) * dt, (speed - spin * 3) * dt);
    },
  };
}

// ── 배 ───────────────────────────────────────────────────
function gunHouse(s, colors, count = 3) {
  const g = new T.Group();
  const k = new Kit({ tile: 4.2, low: -0.6, high: 1.2 });
  k.add(post(1.15, 1.25, 0.5, 22), colors.dark, { at: [0, 0.1, 0] });
  k.add(loft([[-1.5, sym([0.95, 0.35], [1.2, 0.7], [0.95, 0.95])], [-0.5, sym([1.3, 0.3], [1.55, 0.75], [1.2, 1.3])], [1.25, sym([1.2, 0.3], [1.4, 0.75], [1.1, 1.3])], [1.7, sym([0.95, 0.45], [1.1, 0.75], [0.9, 1.1])]]), colors.main);
  k.add(slab(0.5, 0.22, 0.4, 0.05), colors.dark, { at: [0.9, 1.35, 0.5], both: true });
  k.add(slab(1.5, 0.06, 0.06, 0.02), RED, { at: [0, 1.06, -1.33], glow: 2.6 });
  g.add(mesh(k.build()));
  const guns = [];
  for (let i = 0; i < count; i++) {
    const b = new Kit({ tile: 3, low: -1.4, high: 0.3 });
    b.add(rod(0.13, 0.19, 3.9, 14), colors.steel, { at: [0, 0, -2.1], metal: 0.85, rough: 0.4 });
    b.add(rod(0.24, 0.26, 0.9, 14), colors.dark, { at: [0, 0, -0.6] });
    b.add(rod(0.19, 0.17, 0.4, 14), colors.dark, { at: [0, 0, -3.95] });
    const gun = mesh(b.build());
    gun.position.set((i - (count - 1) / 2) * 0.72, 0.72, -1);
    gun.rotation.x = 0.06;
    g.add(gun);
    guns.push({ gun, kick: 0, home: -1, muzzle: spot(gun, 0, 0, -4.2) });
  }
  g.scale.setScalar(s);
  return { g, guns };
}
function ship() {
  const navy = '#4d5a68';
  const dark = '#242a31';
  const steel = '#77818a';
  const deckC = '#5b5348';
  const colors = { main: navy, dark, steel };
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 6, low: -1.4, high: 3 });
  // 뱃머리가 높고 허리가 낮은 선체
  const ring = (z, w, keel, deck, flare = 1) => [z, sym([0.02, keel], [w * 0.55 * flare, keel + 0.35], [w * 0.88 * flare, 0.35], [w, deck])];
  k.add(loft([ring(-16.6, 0.12, 1.4, 4.1, 0.4), ring(-14.5, 1, -0.4, 3.75, 0.5), ring(-11, 2.15, -1.2, 3.25, 0.72), ring(-6, 2.95, -1.6, 2.75, 0.95), ring(2, 3.15, -1.6, 2.55, 1), ring(9, 2.9, -1.5, 2.55, 1), ring(13, 2.3, -0.9, 2.7, 0.95), ring(14.6, 1.7, 0.2, 2.8, 0.85)]), navy);
  // 물에 잠기는 붉은 배밑과 흰 줄
  k.add(loft([[-13.9, sym([0.02, -0.5], [0.5, -0.1], [0.72, 0.5])], [-10.5, sym([0.02, -1.3], [1.35, -0.9], [1.72, 0.5])], [-6, sym([0.02, -1.75], [1.9, -1.3], [2.72, 0.5])], [2, sym([0.02, -1.75], [2, -1.3], [2.96, 0.5])], [9, sym([0.02, -1.65], [1.9, -1.2], [2.72, 0.5])], [13.6, sym([0.02, -0.9], [1.3, -0.5], [1.98, 0.5])]]), '#7a2a1e', { rough: 0.8, metal: 0.2 });
  k.add(loft([[-15.7, sym([0.02, 3.86], [0.42, 3.9], [0.02, 3.98])], [-11, sym([0.02, 3.2], [2.02, 3.24], [0.02, 3.34])], [-6, sym([0.02, 2.7], [2.82, 2.74], [0.02, 2.84])], [2, sym([0.02, 2.5], [3.02, 2.54], [0.02, 2.64])], [9, sym([0.02, 2.5], [2.78, 2.54], [0.02, 2.64])], [14.3, sym([0.02, 2.74], [1.65, 2.78], [0.02, 2.88])]]), deckC, { metal: 0.05, rough: 0.9 });
  // 난간
  const railAt = [[-14.5, 0.95, 3.8], [-11, 2.1, 3.3], [-6, 2.9, 2.8], [2, 3.1, 2.6], [9, 2.85, 2.6], [13, 2.25, 2.75]];
  for (let i = 0; i < railAt.length - 1; i++) {
    const [a, b] = [railAt[i], railAt[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (const h of [0.34, 0.6]) k.add(post(0.022, 0.022, len, 4), steel, { at: [(a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + h, (a[0] + b[0]) / 2], rot: [Math.PI / 2 - Math.atan2(b[2] - a[2], b[0] - a[0]), Math.atan2(b[1] - a[1], b[0] - a[0]), 0], both: true });
    for (let j = 0; j < 7; j++) { const t = j / 7; k.add(post(0.025, 0.025, 0.62, 4), steel, { at: [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + 0.3, a[0] + (b[0] - a[0]) * t], both: true }); }
  }
  // 층층이 쌓은 함교
  k.add(slab(4.5, 1.25, 9.4, 0.2), navy, { at: [0, 3.15, 1.1] });
  k.add(slab(3.7, 1.15, 6.4, 0.2), navy, { at: [0, 4.3, 0.5] });
  k.add(loft([[-3.1, sym([1.1, 4.8], [1.35, 5.3], [1.15, 6.7])], [-1.6, sym([1.5, 4.8], [1.7, 5.5], [1.4, 7.1])], [0.9, sym([1.45, 4.8], [1.6, 5.5], [1.3, 7])]]), navy);
  k.add(slab(3.9, 0.55, 2.1, 0.12), dark, { at: [0, 6.85, -1.5] });
  for (let i = -4; i <= 4; i++) k.add(slab(0.33, 0.24, 0.06, 0.02), '#ffd9a0', { at: [i * 0.41, 6.9, -2.57], glow: 3.4 });
  for (let i = 0; i < 4; i++) k.add(slab(0.06, 0.24, 0.33, 0.02), '#ffd9a0', { at: [1.96, 6.9, -2.2 + i * 0.42], both: true, glow: 2.6 });
  for (let i = 0; i < 9; i++) k.add(slab(0.05, 0.2, 0.24, 0.02), '#ffc27a', { at: [1.87, 4.4, -2.1 + i * 0.64], both: true, glow: i % 3 ? 2 : 0.3 });
  k.add(slab(2.5, 1.4, 1.6, 0.16, [0.75, 0.8]), navy, { at: [0, 7.9, -0.9] });
  k.add(slab(1.3, 0.8, 1, 0.1), dark, { at: [0, 8.95, -0.9] });
  k.add(slab(3.3, 0.24, 0.34, 0.07), steel, { at: [0, 8.45, -1.5] });
  k.add(post(0.07, 0.15, 4.4, 8), steel, { at: [0, 11, -0.5] });
  for (const [y, w] of [[10.4, 2.2], [11.6, 1.5], [12.5, 0.9]]) k.add(slab(w, 0.06, 0.06, 0.01), steel, { at: [0, y, -0.5] });
  k.add(ball(0.11, 8, 6), RED, { at: [0, 13.25, -0.5], glow: 7 });
  // 굴뚝 둘
  for (const z of [2.1, 4.5]) { k.add(loft([[z - 0.95, sym([0.5, 4.6], [0.55, 6], [0.5, 7.9])], [z, sym([0.95, 4.6], [0.95, 6], [0.85, 8.15])], [z + 1, sym([0.55, 4.6], [0.6, 6], [0.5, 8.4])]]), dark); k.add(slab(1.55, 0.3, 1.5, 0.06), '#a5401d', { at: [0, 7.35, z] }); k.add(slab(0.8, 0.05, 0.9, 0.02), AMBER, { at: [0, 8.18, z], glow: 1.6 }); }
  k.add(slab(2.6, 1.6, 2, 0.18, [0.8, 0.8]), navy, { at: [0, 4.9, 6.1] });
  k.add(post(0.05, 0.1, 3.2, 6), steel, { at: [0, 7.2, 6.3] });
  // 미사일 문
  const hatch = [];
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const at = [s * 1.55, 3.86, -2.6 + (i % 6) * 0.95 + 0.8];
    k.add(slab(0.78, 0.12, 0.78, 0.04), dark, { at }); k.add(slab(0.5, 0.05, 0.5, 0.02), RED, { at: [at[0], at[1] + 0.07, at[2]], glow: 2.6 });
    hatch.push(spot(body, ...at));
  }
  // 작은 포와 구명정, 닻
  for (const z of [-0.6, 1.6, 3.8]) { k.add(ball(0.45, 12, 8), dark, { at: [2.5, 3.95, z], both: true }); k.add(rod(0.06, 0.08, 1.3, 8), steel, { at: [2.75, 4.1, z - 0.6], rot: [0.25, -0.4, 0], both: true }); }
  for (const z of [5.6, 7.4]) k.add(ball(0.5, 12, 8), '#c8611d', { at: [2.35, 3.05, z], scale: [0.7, 0.6, 1.7], both: true, metal: 0.1 });
  k.add(slab(0.16, 0.9, 0.5, 0.05), dark, { at: [1.5, 2.7, -12.6], rot: [0, -0.28, 0.35], both: true });
  for (let i = 0; i < 12; i++) k.add(slab(0.06, 0.12, 0.3, 0.02), '#bfe6ff', { at: [2.92 - Math.abs(i - 6) ** 2 * 0.012, 1.55, -7.5 + i * 1.45], both: true, glow: i % 2 ? 1.5 : 0.5 });
  body.add(mesh(k.build()));

  const dish = mesh(new Kit({ tile: 3 }).add(slab(2.6, 0.7, 0.16, 0.05), steel, { rot: [-0.18, 0, 0] }).add(slab(2.2, 0.06, 0.2, 0.02), AMBER, { at: [0, 0.42, 0], glow: 1.5 }).add(post(0.08, 0.1, 0.5, 8), dark, { at: [0, -0.4, 0.05] }).build());
  dish.position.set(0, 9.95, -0.9);
  body.add(dish);

  const houses = [];
  for (const [x, y, z, s, back] of [[0, 2.95, -9.4, 1.12, 0], [0, 3.95, -5.6, 1.12, 0], [0, 2.75, 9.4, 1.12, 1]]) { const h = gunHouse(s, colors); h.g.position.set(x, y, z); body.add(h.g); houses.push({ ...h, back }); }
  const stand = mesh(new Kit({ tile: 4 }).add(post(1.3, 1.5, 1.2, 22), navy, { at: [0, 3.4, -5.6] }).build());
  body.add(stand);

  // 거대해질 때: 양옆 포탑과 등 뒤로 솟는 미사일 벽
  const extra = new T.Group();
  body.add(extra);
  for (const s of [-1, 1]) { const h = gunHouse(1.05, colors); h.g.position.set(s * 4.2, 2.9, -1.6); extra.add(h.g); houses.push({ ...h, back: 0, extra: true }); }
  const e = new Kit({ tile: 4.5, low: 0, high: 5 });
  for (const s of [-1, 1]) {
    e.add(slab(2.9, 1.2, 4, 0.25), navy, { at: [s * 3.9, 2.3, -1.4], rot: [0, 0, s * 0.12] });
    e.add(slab(0.5, 5, 3.4, 0.2, [1, 0.7]), navy, { at: [s * 2.5, 7.4, 4.3], rot: [0, 0, s * -0.3] });
    for (let i = 0; i < 9; i++) e.add(slab(0.1, 0.72, 0.72, 0.03), RED, { at: [s * (2.72 + Math.floor(i / 3) * 0.43), 6.1 + Math.floor(i / 3) * 1.35, 3.3 + (i % 3) * 1.05], rot: [0, 0, s * -0.3], glow: 2.8 });
    e.add(slab(0.24, 0.14, 11, 0.04), AMBER, { at: [s * 3.2, 1.9, 2], glow: 2.2 });
  }
  extra.add(mesh(e.build()));

  return {
    root, body, extra, length: 30,
    muzzles: { cannon: houses.flatMap(h => h.guns.slice(0, 1).map(g => g.muzzle)), missile: hatch },
    exhaust: [spot(body, 0, 8.3, 2.1), spot(body, 0, 8.5, 4.5)],
    fire(slot) { const h = houses[slot % houses.length]; for (const g of h.guns) g.kick = 1; },
    pose({ dt, aim, heading, time }) {
      dish.rotation.y = time * 1.4;
      for (const h of houses) {
        let a = Math.atan2(Math.sin(aim - heading), Math.cos(aim - heading));
        if (h.back && Math.abs(a) < 0.7) a = Math.PI; // 뒤 포탑은 함교를 쏘지 않는다
        const now = -h.g.rotation.y;
        h.g.rotation.y = -(now + Math.atan2(Math.sin(a - now), Math.cos(a - now)) * Math.min(1, dt * 4));
        for (const g of h.guns) { g.kick = Math.max(0, g.kick - dt * 2.4); g.gun.position.z = g.home + g.kick ** 2 * 0.9; }
      }
    },
  };
}

// ── 전투기 ───────────────────────────────────────────────
function jet() {
  const skin = '#4a5058';
  const dark = '#22262c';
  const steel = '#7b858f';
  const trim = '#d0571c';
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 4.6, low: -1.2, high: 0.5 });
  const r = (z, w, chine, belly, top, y = 0) => [z, sym([0.02, y - belly], [w * 0.6, y - belly * 0.8], [w, y + chine], [w * 0.52, y + top * 0.78], [0.02, y + top])];
  k.add(loft([r(-7.4, 0.05, 0, 0.04, 0.04, -0.12), r(-6.3, 0.34, 0, 0.24, 0.24, -0.08), r(-4.8, 0.72, 0, 0.45, 0.5), r(-3, 1.05, 0, 0.6, 0.78), r(-1, 1.5, 0, 0.72, 0.85), r(2, 1.95, 0, 0.72, 0.72), r(4.2, 1.8, 0, 0.6, 0.5), r(5.3, 1.45, 0.02, 0.42, 0.34)]), skin);
  // 흡입구
  for (const s of [-1, 1]) {
    k.add(loft([[-2.5, [[s * 0.95, -0.75], [s * 1.95, -0.62], [s * 1.85, 0.2], [s * 1, 0.28]]], [0.6, [[s * 0.8, -0.85], [s * 2.05, -0.72], [s * 2.1, 0.26], [s * 0.9, 0.4]]], [4.6, [[s * 0.55, -0.55], [s * 1.6, -0.5], [s * 1.6, 0.3], [s * 0.6, 0.4]]]]), skin);
    k.add(slab(0.82, 0.62, 0.12, 0.04), '#07090b', { at: [s * 1.43, -0.24, -2.5], rot: [0, s * 0.1, 0], metal: 0.1, rough: 1 });
    k.add(slab(0.95, 0.07, 0.1, 0.02), CYAN, { at: [s * 1.43, 0.18, -2.52], glow: 2 });
  }
  // 날개와 꼬리
  k.add(plan([[1.5, -2], [6.9, 2.9], [6.9, 3.9], [3.6, 3.5], [1.5, 4]], 0.2, 0.06), skin, { at: [0, 0.02, 0], rot: [0, 0, -0.035], both: true });
  k.add(plan([[0.9, -4.6], [1.6, -2], [1.5, 0.4], [0.7, -0.5]], 0.14, 0.05), skin, { at: [0, 0.08, 0], both: true });
  k.add(plan([[1.3, 3.6], [3.8, 5.4], [3.8, 6.2], [1.4, 5.6]], 0.13, 0.04), skin, { at: [0, -0.02, 0], both: true });
  k.add(plan([[6.2, 2.28], [6.95, 2.92], [6.95, 3.92], [6.2, 3.84]], 0.23, 0.05), trim, { at: [0, 0.02, 0], rot: [0, 0, -0.035], both: true });
  for (const s of [-1, 1]) {
    k.add(side([[2.6, 0], [4.9, 2.5], [5.8, 2.5], [5.5, 0]], 0.13, 0.04), skin, { at: [s * 1.5, 0.3, 0], rot: [0, 0, -s * 0.42] });
    k.add(side([[4.35, 1.9], [4.9, 2.5], [5.8, 2.5], [5.72, 1.9]], 0.17, 0.04), trim, { at: [s * 1.5, 0.3, 0], rot: [0, 0, -s * 0.42] });
    k.add(slab(0.05, 0.05, 1.5, 0.01), CYAN, { at: [s * 1.98, 1.42, 4.75], rot: [-0.75, 0, -s * 0.42], glow: 2.4 });
  }
  k.add(slab(0.05, 0.05, 4.6, 0.01), CYAN, { at: [4.17, 0.0, 0.4], rot: [0, 0.834, -0.035], both: true, glow: 3 });
  k.add(ball(0.1, 8, 6), RED, { at: [6.95, -0.18, 3.1], glow: 7 }); k.add(ball(0.1, 8, 6), '#3dff8c', { at: [-6.95, -0.18, 3.1], glow: 5 });
  for (const z of [0.6, 1.5]) k.add(slab(0.5, 0.05, 0.5, 0.02), dark, { at: [0.55, 0.86, z], both: true });
  k.add(slab(0.28, 0.2, 2.2, 0.06), dark, { at: [0, 0.86, 2.4] });
  // 조종석
  k.add(loft([
    [-4.95, sym([0.02, 0.4], [0.28, 0.42], [0.16, 0.52], [0.02, 0.55])], [-4, sym([0.02, 0.5], [0.5, 0.52], [0.3, 0.98], [0.02, 1.08])],
    [-2.7, sym([0.02, 0.6], [0.52, 0.66], [0.3, 1.14], [0.02, 1.22])], [-1.3, sym([0.02, 0.7], [0.3, 0.78], [0.16, 0.92], [0.02, 0.95])],
  ], true), '#e09a3a', { metal: 1, rough: 0.14 });
  // 무기
  for (const x of [2.5, 3.5]) { k.add(rod(0.16, 0.16, 2.2, 10), '#8d949b', { at: [x, -0.42, 1.2 + (x - 2.5) * 0.8], both: true }); k.add(rod(0.02, 0.16, 0.45, 10), trim, { at: [x, -0.42, -0.12 + (x - 2.5) * 0.8], both: true }); k.add(slab(0.1, 0.25, 1, 0.03), dark, { at: [x, -0.2, 1.4 + (x - 2.5) * 0.8], both: true }); }
  k.add(rod(0.09, 0.12, 1.7, 10), steel, { at: [1.05, -0.1, -4], both: true, metal: 0.9 });
  k.add(slab(0.36, 0.3, 1.6, 0.08), dark, { at: [0.78, -0.5, -3.3], both: true }); k.add(rod(0.08, 0.14, 0.5, 12), CYAN, { at: [0.78, -0.5, -4.25], both: true, glow: 5 });
  body.add(mesh(k.build()));
  // 분사구
  const flames = [];
  const nozzle = (parent, x, y, z, s) => {
    const n = new Kit({ tile: 3, low: -2, high: 0 }).add(rod(0.62, 0.5, 1.3, 20), '#3a3d42', { metal: 0.9, rough: 0.35 }).add(hoop(0.52, 0.09, 20, 8), steel, { at: [0, 0, 0.62], metal: 0.95, rough: 0.3 }).add(rod(0.44, 0.44, 0.06, 20), CYAN, { at: [0, 0, 0.6], glow: 6 });
    for (let i = 0; i < 10; i++) n.add(slab(0.05, 0.13, 0.95, 0.02), steel, { at: [Math.cos(i * 0.628) * 0.57, Math.sin(i * 0.628) * 0.57, 0.1], rot: [0, 0, i * 0.628] });
    const g = mesh(n.build());
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    parent.add(g);
    flames.push(spot(g, 0, 0, 0.75));
  };
  nozzle(body, 0.85, -0.08, 5.5, 1);
  nozzle(body, -0.85, -0.08, 5.5, 1);

  // 거대해질 때: 아래로 한 쌍 더 펼쳐지는 날개, 대형 포, 엔진 둘
  const extra = new T.Group();
  body.add(extra);
  const fold = [];
  for (const s of [-1, 1]) {
    const w = new T.Group();
    const q = new Kit({ tile: 4.6, low: -1.5, high: 0.4 });
    q.add(plan([[0, -1], [6.4, 4.6], [6.4, 5.6], [0, 3.4]], 0.24, 0.07), skin).add(plan([[5.3, 3.64], [6.5, 4.6], [6.5, 5.65], [5.3, 5.2]], 0.28, 0.06), trim).add(slab(0.06, 0.06, 7.2, 0.02), CYAN, { at: [3.16, 0.04, 1.74], rot: [0, 0.852, 0], glow: 3.4 });
    q.add(rod(0.26, 0.34, 4.6, 16), dark, { at: [2.4, -0.5, 0.4], metal: 0.85, rough: 0.4 }).add(rod(0.36, 0.36, 0.5, 16), steel, { at: [2.4, -0.5, -1.7] }).add(hoop(0.27, 0.05, 16, 6), AMBER, { at: [2.4, -0.5, -1.96], glow: 3.6 }).add(slab(0.5, 0.5, 2, 0.1), skin, { at: [2.4, -0.3, 1.3] });
    const m = mesh(q.build());
    m.scale.x = s;
    w.position.set(s * 1.5, -0.35, 1.2);
    w.add(m);
    extra.add(w);
    fold.push({ w, s, muzzle: spot(w, s * 2.4, -0.5, -2) });
    nozzle(extra, s * 2.3, 0.15, 4.7, 0.85);
  }
  return {
    root, body, extra, length: 12, flames,
    muzzles: { cannon: [spot(body, 1.05, -0.1, -4.9), spot(body, -1.05, -0.1, -4.9), ...fold.map(f => f.muzzle)], missile: [spot(body, 2.5, -0.5, 0), spot(body, -2.5, -0.5, 0), spot(body, 3.5, -0.5, 0.8), spot(body, -3.5, -0.5, 0.8)], laser: [spot(body, 0.78, -0.5, -4.5), spot(body, -0.78, -0.5, -4.5)] },
    exhaust: flames,
    fire() {},
    pose({ grown = 0 }) { for (const f of fold) f.w.rotation.z = -f.s * (0.42 * grown + 1.5 * (1 - grown)); },
  };
}

export const makeCraft = { tank, ship, jet };
