// 적과 대장의 모형. 모두 사람이 타지 않는 기계이고 검은 쇠와 붉은 눈으로 우리 편과 구별한다.
import * as T from './vendor/three.min.js';
import { Kit, V, slab, loft, sym, side, plan, rod, post, ball, hoop, mesh, spot, mats } from './kit.js?v=71dc7f12';

const BLACK = '#34323a';
const COAL = '#1c1b20';
const BLOOD = '#8f2420';
const STEEL = '#6d6a70';
const EYE = '#ff2a18';
const HOT = '#ff7a2a';

// 바퀴 대신 짧은 궤도. 멀리서 보므로 움직이지 않는다
function treads(k, x, len, h, w) {
  k.add(side([[-len / 2, h * 0.5], [-len * 0.38, h], [len * 0.38, h], [len / 2, h * 0.5], [len * 0.36, 0], [-len * 0.36, 0]], w, 0.08), COAL, { at: [x, 0, 0], both: true, rough: 0.9, metal: 0.4 });
  for (let i = 0; i < 9; i++) for (const y of [0, h]) k.add(slab(w * 1.06, 0.1, 0.16, 0.03), STEEL, { at: [x, y, -len * 0.34 + i * len * 0.085], both: true });
  for (let i = 0; i < 4; i++) k.add(rod(h * 0.34, h * 0.34, w * 1.1, 12), STEEL, { at: [x, h * 0.42, -len * 0.3 + i * len * 0.2], rot: [0, Math.PI / 2, 0], both: true });
}
const builders = {
  rover() {
    const k = new Kit({ tile: 4, dirt: '#5e4836', low: 0, high: 2 });
    treads(k, 1.75, 5.4, 1.35, 0.95);
    k.add(loft([[-3, sym([0.9, 0.9], [1.2, 1.1], [0.9, 1.3])], [-1.4, sym([1.3, 0.6], [1.7, 1.2], [1.3, 1.9])], [2, sym([1.3, 0.6], [1.7, 1.2], [1.4, 2])], [2.8, sym([1.1, 0.8], [1.4, 1.3], [1.1, 1.8])]]), BLACK);
    k.add(slab(1.7, 0.12, 0.9, 0.04), BLOOD, { at: [0, 1.72, -1.95], rot: [0.36, 0, 0] });
    for (const s of [-1, 1]) k.add(slab(0.2, 0.95, 0.5, 0.06, [1, 0.3]), BLOOD, { at: [s * 1.95, 1.9, 1.7], rot: [-0.5, 0, 0] });
    const t = new Kit({ tile: 3.4, low: -0.4, high: 0.9 });
    t.add(loft([[-1.5, sym([0.5, 0.25], [0.7, 0.5], [0.4, 0.7])], [-0.3, sym([1, 0.1], [1.3, 0.5], [0.8, 1.05])], [1.3, sym([0.8, 0.1], [1, 0.5], [0.6, 0.9])]]), BLACK);
    t.add(rod(0.14, 0.2, 3.2, 12), STEEL, { at: [0, 0.48, -2.8], metal: 0.85 }).add(rod(0.24, 0.24, 0.5, 12), COAL, { at: [0, 0.48, -4.2] });
    t.add(slab(1.1, 0.16, 0.1, 0.03), EYE, { at: [0, 0.78, -1.12], rot: [0.4, 0, 0], glow: 6 });
    const turret = mesh(t.build());
    turret.position.set(0, 1.9, 0);
    return { base: k, parts: { turret }, top: 3.4 };
  },
  heavy() {
    const k = new Kit({ tile: 5, dirt: '#5e4836', low: 0, high: 2.6 });
    treads(k, 2.75, 8, 1.9, 1.35);
    k.add(loft([[-4.4, sym([1.4, 1.2], [1.9, 1.6], [1.4, 1.9])], [-2.4, sym([2, 0.8], [2.6, 1.8], [2, 2.9])], [3.2, sym([2, 0.8], [2.6, 1.8], [2.1, 3.1])], [4.2, sym([1.7, 1.1], [2.2, 1.9], [1.7, 2.7])]]), BLACK);
    for (const s of [-1, 1]) { k.add(slab(1.5, 0.9, 3.4, 0.18), BLOOD, { at: [s * 2.8, 2.6, -1] }); k.add(slab(0.3, 1.9, 0.8, 0.08, [0.6, 0.3]), BLOOD, { at: [s * 2.9, 3.6, 1.8], rot: [-0.45, 0, s * -0.25] }); }
    k.add(slab(2.4, 0.1, 0.12, 0.03), HOT, { at: [0, 3.2, 2.4], glow: 3 }).add(slab(2.4, 0.1, 0.12, 0.03), HOT, { at: [0, 3.2, 2.9], glow: 3 });
    const t = new Kit({ tile: 4, low: -0.5, high: 1.5 });
    t.add(loft([[-2.4, sym([0.9, 0.4], [1.2, 0.8], [0.7, 1.1])], [-0.6, sym([1.7, 0.1], [2.1, 0.8], [1.3, 1.6])], [2.2, sym([1.5, 0.1], [1.8, 0.8], [1.1, 1.5])]]), BLACK);
    for (const s of [-1, 1]) t.add(rod(0.22, 0.3, 4.6, 14), STEEL, { at: [s * 0.62, 0.72, -4.2], metal: 0.85 }).add(rod(0.36, 0.36, 0.7, 14), COAL, { at: [s * 0.62, 0.72, -6.3] }).add(rod(0.38, 0.4, 0.8, 14), BLOOD, { at: [s * 0.62, 0.72, -2.7] });
    t.add(slab(1.7, 0.2, 0.12, 0.04), EYE, { at: [0, 1.32, -1.5], rot: [0.5, 0, 0], glow: 6.5 }).add(ball(0.5, 14, 10), HOT, { at: [0, 1.6, 0.9], glow: 2.4 }).add(hoop(0.6, 0.12, 16, 6), COAL, { at: [0, 1.62, 0.9], rot: [Math.PI / 2, 0, 0] });
    const turret = mesh(t.build());
    turret.position.set(0, 3, 0);
    return { base: k, parts: { turret }, top: 5.4 };
  },
  drone() {
    const k = new Kit({ tile: 3, low: -1.5, high: 0.4 });
    k.add(ball(0.85, 18, 12), BLACK, { scale: [1, 0.72, 1.15] }).add(slab(0.5, 0.5, 1.4, 0.1), BLOOD, { at: [0, 0.5, 0.25] });
    k.add(ball(0.42, 16, 12), EYE, { at: [0, -0.05, -0.78], glow: 6 }).add(hoop(0.5, 0.11, 18, 8), COAL, { at: [0, -0.05, -0.76] });
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.add(slab(1.75, 0.16, 0.34, 0.05), BLACK, { at: [x * 1, 0.1, z * 0.85], rot: [0, -x * z * 0.7, 0] }).add(hoop(0.95, 0.1, 22, 6), COAL, { at: [x * 1.8, 0.2, z * 1.5], rot: [Math.PI / 2, 0, 0] }).add(hoop(0.99, 0.035, 22, 4), EYE, { at: [x * 1.8, 0.28, z * 1.5], rot: [Math.PI / 2, 0, 0], glow: 1.6 }).add(post(0.16, 0.2, 0.34, 8), STEEL, { at: [x * 1.8, 0.2, z * 1.5] });
    k.add(rod(0.07, 0.1, 1.2, 8), STEEL, { at: [0.42, -0.62, -0.7], both: true });
    const spins = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => { const b = mesh(new Kit({ tile: 2 }).add(slab(1.75, 0.03, 0.17, 0.01), STEEL).add(slab(0.17, 0.03, 1.75, 0.01), STEEL).build(), { shadow: false }); b.position.set(x * 1.8, 0.3, z * 1.5); return b; });
    return { base: k, parts: {}, spins, top: 1.8 };
  },
  turret() {
    const k = new Kit({ tile: 4.4, dirt: '#5e4836', low: 0, high: 3 });
    k.add(post(2.1, 3, 1.6, 8), BLACK, { at: [0, 0.8, 0] }).add(post(1.3, 1.7, 2.6, 8), COAL, { at: [0, 2.6, 0] });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; k.add(slab(0.7, 0.5, 2.6, 0.1), BLOOD, { at: [Math.sin(a) * 2.6, 0.5, Math.cos(a) * 2.6], rot: [0.3, a, 0] }); }
    k.add(hoop(1.5, 0.07, 24, 6), EYE, { at: [0, 3.2, 0], rot: [Math.PI / 2, 0, 0], glow: 3 });
    const t = new Kit({ tile: 3.4, low: -0.6, high: 1.2 });
    t.add(ball(1.55, 18, 10), BLACK, { scale: [1.1, 0.85, 1.1] }).add(slab(0.5, 1.3, 1.7, 0.1), BLOOD, { at: [1.65, 0.2, 0], both: true });
    for (const s of [-1, 1]) t.add(rod(0.17, 0.25, 3.8, 12), STEEL, { at: [s * 0.6, 0.15, -2.8], metal: 0.85 }).add(rod(0.29, 0.29, 0.6, 12), COAL, { at: [s * 0.6, 0.15, -4.5] });
    t.add(ball(0.4, 14, 10), EYE, { at: [0, 0.78, -1.22], glow: 6 });
    const turret = mesh(t.build());
    turret.position.y = 4.3;
    return { base: k, parts: { turret }, top: 6.2 };
  },
  boat() {
    const k = new Kit({ tile: 4, low: -0.5, high: 1.6 });
    k.add(loft([[-4.6, sym([0.02, 0.9], [0.1, 1.1], [0.05, 1.3])], [-2.6, sym([0.3, -0.1], [1.1, 0.7], [0.9, 1.25])], [0.6, sym([0.7, -0.4], [1.5, 0.5], [1.3, 1.15])], [3.2, sym([0.8, -0.3], [1.5, 0.5], [1.3, 1]) ]]), BLACK);
    k.add(loft([[-1.2, sym([0.5, 1], [0.8, 1.1], [0.5, 1.2])], [0, sym([0.7, 1], [0.95, 1.4], [0.55, 1.95])], [1.7, sym([0.7, 1], [0.9, 1.4], [0.5, 1.75])]]), COAL);
    k.add(slab(1.05, 0.14, 0.08, 0.03), EYE, { at: [0, 1.62, -0.66], rot: [0.7, 0, 0], glow: 6 });
    k.add(slab(0.16, 0.9, 0.8, 0.05, [1, 0.5]), BLOOD, { at: [1.2, 1.5, 2.5], rot: [-0.4, 0, -0.35], both: true }).add(slab(0.34, 0.06, 3.4, 0.02), BLOOD, { at: [1.16, 1.22, -0.8], rot: [0, 0.1, 0], both: true });
    k.add(rod(0.3, 0.3, 0.1, 12), HOT, { at: [0.7, 0.45, 3.25], both: true, glow: 4 });
    const t = new Kit({ tile: 3 }).add(post(0.35, 0.45, 0.35, 12), COAL).add(rod(0.07, 0.11, 1.9, 8), STEEL, { at: [0.18, 0.28, -1], both: true });
    const turret = mesh(t.build());
    turret.position.set(0, 1.3, -1.9);
    return { base: k, parts: { turret }, top: 2.8 };
  },
  sub() {
    const k = new Kit({ tile: 5, low: -1.6, high: 1.4 });
    const r = (z, w, h, y = 0) => [z, Array.from({ length: 12 }, (_, i) => [Math.sin(i / 12 * 6.283) * w, y - Math.cos(i / 12 * 6.283) * h])];
    k.add(loft([r(-7, 0.3, 0.3, 0.1), r(-6, 1.3, 1.1, 0.05), r(-3.6, 2, 1.65), r(2, 2, 1.65), r(5, 1.3, 1.1), r(7.4, 0.25, 0.25, 0.2)], true), BLACK, { rough: 0.4 });
    k.add(loft([[-2.2, sym([0.3, 1], [0.35, 2.2], [0.2, 3.1])], [-1, sym([0.75, 1], [0.75, 2.2], [0.6, 3.3])], [1.4, sym([0.45, 1], [0.45, 2.2], [0.3, 3.1])]]), COAL);
    k.add(slab(0.9, 0.2, 0.08, 0.03), EYE, { at: [0, 2.75, -1.75], rot: [0.3, 0, 0], glow: 6.5 }).add(post(0.06, 0.08, 1.5, 6), STEEL, { at: [0, 4, 0] }).add(ball(0.18, 10, 8), EYE, { at: [0, 4.8, 0], glow: 7 });
    k.add(ball(0.42, 12, 8), EYE, { at: [1.15, 0.45, -5.9], both: true, glow: 4 });
    for (let i = 0; i < 5; i++) k.add(slab(0.14, 0.85 - i * 0.1, 0.9, 0.04, [1, 0.3]), BLOOD, { at: [0, 1.85 - i * 0.14, 1.9 + i * 0.95], rot: [-0.4, 0, 0] });
    k.add(slab(0.12, 2.3, 1.1, 0.04, [1, 0.6]), BLOOD, { at: [0, 1.3, 6.4], rot: [-0.3, 0, 0] });
    return { base: k, parts: {}, top: 5.2 };
  },
  copter() {
    const k = new Kit({ tile: 4, low: -1.8, high: 1 });
    k.add(loft([[-3.4, sym([0.25, -0.5], [0.35, -0.2], [0.2, 0.05])], [-1.8, sym([0.7, -0.9], [1, -0.1], [0.6, 0.7])], [0.8, sym([0.8, -1], [1.15, 0], [0.7, 1.1])], [2.2, sym([0.4, -0.5], [0.6, 0.1], [0.35, 0.9])], [5.6, sym([0.1, 0.25], [0.18, 0.45], [0.08, 0.7])]]), BLACK);
    k.add(slab(1.15, 0.22, 0.1, 0.04), EYE, { at: [0, 0.18, -2.58], rot: [0.55, 0, 0], glow: 6 }).add(slab(0.1, 1.5, 0.9, 0.04, [1, 0.5]), BLOOD, { at: [0, 1, 5.4], rot: [-0.35, 0, 0] });
    k.add(slab(4, 0.14, 0.9, 0.05), COAL, { at: [0, -0.2, 0.2] });
    for (const s of [-1, 1]) { k.add(rod(0.42, 0.42, 1.7, 12), BLOOD, { at: [s * 1.95, -0.55, -0.1] }); for (let i = 0; i < 5; i++) k.add(rod(0.09, 0.09, 0.06, 8), HOT, { at: [s * 1.95 + Math.sin(i * 1.257) * 0.22, -0.55 + Math.cos(i * 1.257) * 0.22, -0.97], glow: 3 }); }
    k.add(post(0.14, 0.2, 1.3, 10), STEEL, { at: [0, 1.6, 0.4] }).add(rod(0.06, 0.1, 1.6, 8), STEEL, { at: [0, -0.95, -2.4] });
    const spins = [1.75, 2.15].map((y, i) => { const b = mesh(new Kit({ tile: 2 }).add(slab(8.4, 0.04, 0.32, 0.015), COAL).add(slab(0.32, 0.04, 8.4, 0.015), COAL).build(), { shadow: false }); b.position.set(0, y, 0.4); b.userData.way = i ? -1 : 1; return b; });
    return { base: k, parts: {}, spins, top: 3.4 };
  },
  frigate() {
    const k = new Kit({ tile: 5, low: -1, high: 3 });
    const ring = (z, w, keel, deck) => [z, sym([0.02, keel], [w * 0.6, keel + 0.3], [w * 0.9, 0.3], [w, deck])];
    k.add(loft([ring(-10, 0.1, 1.2, 3), ring(-7, 1.3, -0.6, 2.5), ring(-2, 2.1, -1.1, 2), ring(6, 2, -1, 1.9), ring(8.6, 1.5, 0, 2)]), BLACK);
    k.add(slab(3, 1.5, 6, 0.3, [0.8, 0.9]), COAL, { at: [0, 2.7, 1.2] }).add(slab(2.2, 1.6, 3, 0.3, [0.75, 0.8]), BLACK, { at: [0, 4.1, 0.2] });
    k.add(slab(1.8, 0.2, 0.1, 0.03), EYE, { at: [0, 4.35, -1.28], rot: [0.16, 0, 0], glow: 6.5 }).add(post(0.08, 0.16, 3, 8), STEEL, { at: [0, 6.2, 0.6] }).add(ball(0.2, 10, 8), EYE, { at: [0, 7.8, 0.6], glow: 7 });
    for (const s of [-1, 1]) { k.add(slab(0.2, 2.4, 1.8, 0.07, [1, 0.5]), BLOOD, { at: [s * 1.5, 4, 3.4], rot: [-0.4, 0, s * -0.35] }); k.add(slab(0.06, 0.13, 9, 0.02), EYE, { at: [s * 2.02, 1.2, 1], glow: 1.8 }); }
    for (const z of [5.4, 6.5]) k.add(slab(1.9, 0.5, 0.7, 0.1), BLOOD, { at: [0, 2.2, z] });
    const t = new Kit({ tile: 3, low: -0.4, high: 1 }).add(slab(1.9, 0.9, 2.1, 0.25, [0.75, 0.75]), COAL, { at: [0, 0.3, 0] });
    for (const s of [-1, 1]) t.add(rod(0.13, 0.19, 3.2, 10), STEEL, { at: [s * 0.42, 0.35, -2.3], metal: 0.85 });
    const turret = mesh(t.build());
    turret.position.set(0, 2.5, -4);
    return { base: k, parts: { turret }, top: 8.4 };
  },
  wing() {
    const k = new Kit({ tile: 3.6, low: -0.7, high: 0.4 });
    k.add(loft([[-2.6, sym([0.05, -0.06], [0.12, 0], [0.05, 0.08])], [-0.8, sym([0.4, -0.4], [0.8, 0], [0.35, 0.5])], [1.6, sym([0.5, -0.35], [0.9, 0], [0.4, 0.45])], [2.2, sym([0.3, -0.2], [0.6, 0], [0.3, 0.25])]]), BLACK);
    k.add(plan([[0.5, -1], [3.9, 1.9], [4, 2.7], [2.1, 1.7], [0.5, 2]], 0.16, 0.05), BLACK, { both: true }).add(plan([[3.2, 1.32], [3.98, 2], [4.05, 2.75], [3.2, 2.3]], 0.2, 0.04), BLOOD, { both: true });
    k.add(slab(0.06, 0.06, 4.3, 0.015), EYE, { at: [2.2, 0.05, 0.45], rot: [0, 0.865, 0], both: true, glow: 3 }).add(ball(0.3, 14, 10), EYE, { at: [0, 0.16, -1.5], glow: 6 }).add(rod(0.34, 0.34, 0.1, 14), HOT, { at: [0, 0, 2.22], glow: 6 });
    k.add(side([[0.8, 0], [2.1, 1.2], [2.6, 1.2], [2.3, 0]], 0.1, 0.03), BLOOD, { at: [0.8, 0.2, 0], rot: [0, 0, -0.4], both: true });
    return { base: k, parts: {}, top: 1.8 };
  },
  mine() {
    const k = new Kit({ tile: 3.4, low: -2, high: 1 });
    k.add(new T.IcosahedronGeometry(1.5, 1), BLACK, { rough: 0.45 }).add(hoop(1.62, 0.17, 28, 8), BLOOD, { rot: [Math.PI / 2, 0, 0] }).add(hoop(1.56, 0.06, 28, 6), EYE, { glow: 4 }).add(hoop(1.56, 0.06, 28, 6), EYE, { rot: [0, Math.PI / 2, 0], glow: 4 });
    for (const d of new T.IcosahedronGeometry(1, 0).getAttribute('position').array.reduce((l, v, i, a) => { if (i % 3 === 0) { const q = V(a[i], a[i + 1], a[i + 2]); if (!l.some(p => p.distanceTo(q) < 0.01)) l.push(q); } return l; }, [])) {
      const g = new T.ConeGeometry(0.27, 1.25, 8).translate(0, 2, 0).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d));
      k.add(g, STEEL, { metal: 0.9, rough: 0.35 });
    }
    return { base: k, parts: {}, top: 2.8, tumble: true };
  },
  gunship() {
    const k = new Kit({ tile: 5, low: -2, high: 1.5 });
    k.add(loft([[-5.4, sym([0.4, -0.6], [0.6, -0.2], [0.3, 0.1])], [-3, sym([1.1, -1.4], [1.6, -0.2], [0.9, 0.9])], [1.5, sym([1.4, -1.5], [2, 0], [1.2, 1.6])], [4.8, sym([0.7, -0.5], [1, 0.3], [0.6, 1.1])]]), BLACK);
    k.add(slab(1.9, 0.3, 0.12, 0.05), EYE, { at: [0, 0.35, -3.95], rot: [0.5, 0, 0], glow: 6.5 }).add(slab(9, 0.4, 1.7, 0.12), COAL, { at: [0, 0.35, 0.6] });
    for (const s of [-1, 1]) {
      k.add(hoop(1.75, 0.4, 28, 8), BLACK, { at: [s * 4.9, 0.35, 0.6], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.6] }).add(hoop(1.95, 0.08, 28, 6), EYE, { at: [s * 4.9, 0.92, 0.6], rot: [Math.PI / 2, 0, 0], glow: 2.4 });
      k.add(slab(0.26, 2.4, 1.8, 0.08, [1, 0.5]), BLOOD, { at: [s * 1.1, 2, 3.8], rot: [-0.5, 0, s * -0.4] }).add(rod(0.2, 0.28, 3, 12), STEEL, { at: [s * 1.3, -1.2, -3.4], metal: 0.85 }).add(slab(1, 0.9, 2.4, 0.15), BLOOD, { at: [s * 2.5, -0.6, 0.2] });
    }
    const spins = [-1, 1].map(s => { const b = mesh(new Kit({ tile: 2 }).add(slab(3.1, 0.06, 0.34, 0.02), STEEL).add(slab(0.34, 0.06, 3.1, 0.02), STEEL).build(), { shadow: false }); b.position.set(s * 4.9, 0.4, 0.6); b.userData.way = s; return b; });
    return { base: k, parts: {}, spins, top: 4.2 };
  },
};
const stock = {};
// 같은 적은 한 번 만든 조각을 함께 쓴다
export function makeFoe(kind) {
  const base = (stock[kind] ||= (() => { const m = builders[kind](); return { ...m, body: mesh(m.base.build()) }; })());
  const root = new T.Group();
  const hull = new T.Group();
  root.add(hull);
  hull.add(base.body.clone());
  const parts = {};
  for (const [name, part] of Object.entries(base.parts)) { parts[name] = part.clone(); hull.add(parts[name]); }
  const spins = (base.spins || []).map(s => { const c = s.clone(); c.userData.way = s.userData.way || 1; hull.add(c); return c; });
  return { kind, root, hull, parts, spins, top: base.top, tumble: base.tumble };
}
export function flash(group, on, tone = 'flash') {
  group.traverse(o => { if (o.isMesh && o.userData.solid) o.material = on ? mats[tone] : mats.solid; });
}

// ── 대장 ─────────────────────────────────────────────────
// 관절이 둘인 다리. 발은 땅에 붙어 있고 몸이 움직이면 한 걸음씩 옮긴다
function limb(tile, hipR, l1, l2) {
  const upper = new Kit({ tile, low: -3, high: 2 });
  upper.add(slab(3, 3.2, l1, 0.5), BLACK, { at: [0, 0, l1 / 2] }).add(slab(3.5, 1.6, l1 * 0.55, 0.3), BLOOD, { at: [0, 1.5, l1 * 0.48] }).add(post(2, 2, 4.2, 18), COAL, { rot: [0, 0, Math.PI / 2] }).add(rod(0.35, 0.35, l1 * 0.8, 10), STEEL, { at: [1.75, -1.2, l1 / 2], both: true, metal: 0.95, rough: 0.25 });
  upper.add(slab(0.14, 0.24, l1 * 0.5, 0.04), EYE, { at: [1.78, 0.5, l1 * 0.48], both: true, glow: 2.2 });
  const lower = new Kit({ tile, low: 0, high: 6 });
  lower.add(post(1.7, 1.7, 3.6, 18), COAL, { rot: [0, 0, Math.PI / 2] }).add(loft([[0, sym([1, -1.3], [1.3, 0], [1, 1.5])], [l2 * 0.35, sym([1.1, -1.5], [1.5, 0], [1.1, 1.7])], [l2 * 0.97, sym([0.5, -0.6], [0.7, 0], [0.5, 0.7])]]), BLACK).add(slab(2.7, 1.5, l2 * 0.4, 0.3), BLOOD, { at: [0, 1.2, l2 * 0.34] }).add(rod(0.3, 0.3, l2 * 0.7, 10), STEEL, { at: [1.3, -1, l2 * 0.4], both: true, metal: 0.95, rough: 0.25 });
  lower.add(post(1.1, 1.1, 2.6, 14), STEEL, { at: [0, 0, l2], rot: [0, 0, Math.PI / 2] });
  const foot = new Kit({ tile, dirt: '#5e4836', low: -1, high: 2 }).add(slab(4.4, 1.5, 5.2, 0.5, [0.7, 0.7]), BLACK, { at: [0, 0.2, 0] });
  for (const x of [-1.5, 0, 1.5]) foot.add(slab(1.1, 1, 2, 0.2, [1, 0.5]), STEEL, { at: [x, -0.1, 3] });
  return { upper: mesh(upper.build()), lower: mesh(lower.build()), foot: mesh(foot.build()), hipR, l1, l2 };
}
function walker() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 9, low: -6, high: 8 });
  // 몸통 (앞은 +z: 플레이어 쪽)
  k.add(loft([[-9, sym([3, -2], [4.5, 1], [3, 5])], [-4, sym([5, -4], [8, 1], [6, 7.5])], [4, sym([5.4, -4.4], [8.6, 1], [6.6, 8])], [8.5, sym([3.6, -3], [5.8, 0.6], [4.4, 5])]]), BLACK);
  k.add(slab(14, 2, 8, 0.6, [0.8, 0.8]), COAL, { at: [0, 8, -0.5] });
  for (const s of [-1, 1]) {
    k.add(side([[-5, 0], [-2, 7], [3, 5.5], [6, 0]], 1.3, 0.25), BLOOD, { at: [s * 7.6, 3, 0], rot: [0, 0, s * -0.3] });
    for (let i = 0; i < 4; i++) k.add(slab(0.7, 4.6 - i * 0.6, 1.5, 0.2, [0.6, 0.4]), STEEL, { at: [s * (2 + i * 1.3), 10.6 - i * 0.5, -3 - i * 0.6], rot: [-0.5, 0, s * -0.12] });
    k.add(slab(0.3, 0.4, 7, 0.1), EYE, { at: [s * 8.5, 1.2, 0.5], glow: 2.6 });
    k.add(rod(0.9, 1.1, 3, 14), STEEL, { at: [s * 3, 5, -9.6], rot: [0, 0, 0], metal: 0.9 }).add(rod(0.75, 0.75, 0.1, 14), HOT, { at: [s * 3, 5, -11.1], glow: 5 });
  }
  // 머리
  k.add(loft([[3, sym([1.8, 8], [2.6, 9.6], [1.7, 11.6])], [6.5, sym([1.7, 8], [2.4, 9.4], [1.5, 11])], [8.6, sym([0.9, 8.2], [1.3, 9], [0.8, 9.9])]]), COAL);
  k.add(slab(3.9, 0.5, 0.4, 0.12), EYE, { at: [0, 10.1, 7.35], rot: [-0.5, 0, 0], glow: 8 });
  for (const s of [-1, 1]) k.add(slab(0.4, 4, 1.1, 0.12, [1, 0.3]), BLOOD, { at: [s * 2.3, 12.2, 3.6], rot: [-0.55, 0, s * -0.3] });
  k.add(hoop(3.4, 0.7, 32, 10), COAL, { at: [0, 0.4, 8.2], metal: 0.85 }).add(hoop(2.75, 0.14, 32, 6), HOT, { at: [0, 0.4, 8.75], glow: 3 });
  body.add(mesh(k.build()));
  // 가슴의 심장과 덮개
  const core = mesh(new Kit({ tile: 4 }).add(ball(2.3, 28, 20), HOT, { glow: 4.5 }).build());
  core.position.set(0, 0.4, 7.4);
  body.add(core);
  const lids = [-1, 1].map(s => { const l = mesh(new Kit({ tile: 5, low: -3, high: 3 }).add(side([[0, -3.1], [0.9, -3], [1.5, 0], [0.9, 3], [0, 3.1]], 3, 0.15), BLACK, { at: [s * 1.55, 0, 0] }).add(slab(0.5, 4.4, 0.3, 0.1), BLOOD, { at: [s * 1.5, 0, 1.5] }).build()); l.position.set(0, 0.4, 8.5); l.userData.s = s; body.add(l); return l; });
  // 양팔 대포
  const arms = {};
  for (const [id, s] of [['armL', -1], ['armR', 1]]) {
    const g = new T.Group();
    const a = new Kit({ tile: 7, low: -4, high: 3 });
    a.add(ball(3.2, 20, 14), COAL).add(slab(5, 5.4, 9, 0.8), BLACK, { at: [0, 0, 1.5] }).add(slab(5.8, 2.4, 6.4, 0.5), BLOOD, { at: [0, 2.8, 0.5] });
    for (const [x, y] of [[-1.1, 0.9], [1.1, 0.9], [-1.1, -1.2], [1.1, -1.2]]) a.add(rod(0.85, 0.75, 7.4, 16), STEEL, { at: [x, y, 8.8], metal: 0.88, rough: 0.38 }).add(rod(1, 1, 1.2, 16), COAL, { at: [x, y, 11.6] }).add(rod(0.55, 0.55, 0.1, 14), HOT, { at: [x, y, 12.25], glow: 3.4 });
    a.add(slab(0.2, 0.4, 5.6, 0.06), EYE, { at: [2.58, 0, 1.5], both: true, glow: 2.6 });
    g.add(mesh(a.build()));
    g.position.set(s * 13, 2, 0);
    body.add(g);
    body.add(mesh(new Kit({ tile: 6, low: -2, high: 2 }).add(rod(1.5, 1.5, 7, 16), STEEL, { at: [s * 9.5, 2, 0], rot: [0, Math.PI / 2, 0], metal: 0.9 }).build()));
    arms[id] = g;
  }
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z], i) => {
    const l = limb(7, 0, 12.5, 19);
    root.add(l.upper, l.lower, l.foot);
    return { ...l, x, z, hip: V(x * 6.5, -2, z * 4), home: V(x * 18.5, 0, z * 12.5 - 1), foot3: V(x * 18.5, 0, z * 12.5 - 1), from: V(), to: V(), step: 1, order: i };
  });
  const H = 17;
  let worldX = 0;
  let worldZ = 0;
  let first = true;
  const hip = V();
  const knee = V();
  const foot = V();
  const mid = V();
  const bend = V();
  return {
    root, core, height: H, parts: { ...arms, core }, steps: [],
    pose({ dt, time, x, z, open, act, actT, dying, dead }) {
      const sink = dying ? Math.min(1, dying / 2.6) : 0;
      body.position.set(0, H + Math.sin(time * 1.3) * 0.35 - sink * 9, 0);
      body.rotation.set(sink * 0.25, Math.sin(time * 0.5) * 0.06, sink * 0.18 + Math.sin(time * 1.1) * 0.012);
      const want = open ? 1 : 0;
      for (const l of lids) { l.userData.o = (l.userData.o || 0) + (want - (l.userData.o || 0)) * Math.min(1, dt * 2.5); l.position.x = l.userData.s * l.userData.o * 2.4; l.rotation.y = l.userData.s * l.userData.o * 0.9; }
      core.scale.setScalar(1 + Math.sin(time * 6) * 0.05 + (act === 'beam' ? Math.min(1, actT) * 0.35 : 0));
      for (const [id, g] of Object.entries(arms)) if (!dead[id]) { g.rotation.x = act === 'barrage' ? -0.75 * Math.min(1, actT * 2) * (actT < 2 ? 1 : 0.3) : 0.12 + Math.sin(time * 1.7) * 0.03; }
      // 몸이 움직인 만큼 발은 제자리에 남는다
      const mx = first ? 0 : x - worldX;
      const mz = first ? 0 : z - worldZ;
      first = false;
      worldX = x; worldZ = z;
      const moving = legs.filter(l => l.step < 1).length;
      for (const l of legs) {
        l.foot3.x -= mx; l.foot3.z -= mz; l.from.x -= mx; l.from.z -= mz;
        const far = Math.hypot(l.foot3.x - l.home.x, l.foot3.z - l.home.z);
        if (l.step >= 1 && far > 4.5 && moving < 2 && !legs.some(o => o.step < 1 && o.x * o.z !== l.x * l.z)) { l.step = 0; l.from.copy(l.foot3); }
        if (far > 26) { l.foot3.copy(l.home); l.step = 1; }
        if (l.step < 1) {
          l.step = Math.min(1, l.step + dt * 2.4);
          const e = l.step * l.step * (3 - 2 * l.step);
          l.to.copy(l.home); l.to.x += Math.sign(mx) * 2; l.to.z += Math.sign(mz) * 3;
          l.foot3.lerpVectors(l.from, l.to, e); l.foot3.y = Math.sin(l.step * Math.PI) * 4;
          if (l.step >= 1) { l.foot3.y = 0; this.steps.push([l.foot3.x, l.foot3.z]); }
        }
        hip.copy(l.hip).applyEuler(body.rotation).add(body.position);
        foot.copy(l.foot3); foot.y += 1.4;
        mid.copy(foot).sub(hip);
        const d = Math.min(mid.length(), l.l1 + l.l2 - 0.1);
        mid.normalize();
        const a = (l.l1 ** 2 - l.l2 ** 2 + d * d) / (2 * d);
        const h = Math.sqrt(Math.max(0.01, l.l1 ** 2 - a * a));
        bend.set(l.x * 0.5, 1.3, l.z * 0.35).addScaledVector(mid, -mid.dot(bend)).normalize();
        knee.copy(hip).addScaledVector(mid, a).addScaledVector(bend, h);
        l.upper.position.copy(hip); l.upper.lookAt(root.localToWorld(knee.clone()));
        l.lower.position.copy(knee); l.lower.lookAt(root.localToWorld(foot.clone()));
        l.foot.position.copy(l.foot3); l.foot.position.y += 0.6;
      }
    },
  };
}
function kraken() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 8, low: -4, high: 14 });
  // 겹겹이 덮인 둥근 머리
  const dome = (r, y, z, sx, sy, sz, c, rough = 0.5) => k.add(ball(r, 28, 18), c, { at: [0, y, z], scale: [sx, sy, sz], rough });
  dome(9.5, 9, -5, 1, 1.25, 1.1, BLACK);
  for (let i = 0; i < 5; i++) k.add(hoop(9.2 - i * 0.9, 0.75, 40, 8), i % 2 ? BLOOD : COAL, { at: [0, 9.5 + i * 2.6, -5.6 - i * 0.7], rot: [Math.PI / 2 - 0.16, 0, 0], scale: [1, 1.08, 1.5] });
  for (let i = 0; i < 7; i++) k.add(slab(0.8, 5.5 - Math.abs(i - 3) * 0.6, 2.4, 0.2, [0.5, 0.25]), BLOOD, { at: [(i - 3) * 2.3, 20.4 - Math.abs(i - 3) * 1.1, -8.5], rot: [-0.75, 0, (i - 3) * -0.17] });
  // 눈 둘과 주둥이
  for (const s of [-1, 1]) { k.add(ball(2, 22, 16), EYE, { at: [s * 6, 11.6, 2.6], glow: 5.5 }).add(hoop(2.2, 0.6, 26, 8), COAL, { at: [s * 6.1, 11.6, 3.1], rot: [0, s * 0.6, 0], metal: 0.85 }).add(slab(4.8, 1.2, 2, 0.3), COAL, { at: [s * 6, 13.9, 3], rot: [0.3, s * 0.55, s * 0.32] }); }
  k.add(hoop(4.5, 1, 32, 10), COAL, { at: [0, 6.5, 4.6], metal: 0.85 }).add(hoop(3.55, 0.18, 32, 6), HOT, { at: [0, 6.5, 5.4], glow: 3.4 });
  for (let i = 0; i < 8; i++) { const a = i * 0.785; k.add(new T.ConeGeometry(0.7, 2.6, 7).rotateX(Math.PI), STEEL, { at: [Math.sin(a) * 3.3, 6.5 + Math.cos(a) * 3.3, 5.3], rot: [0, 0, -a], metal: 0.95, rough: 0.3 }); }
  body.add(mesh(k.build()));
  const core = mesh(new Kit({ tile: 4 }).add(ball(3, 28, 20), HOT, { glow: 4.5 }).build());
  core.position.set(0, 6.5, 2.6);
  body.add(core);
  const lid = mesh(new Kit({ tile: 5, low: -3, high: 3 }).add(ball(3.6, 24, 16), COAL, { scale: [1, 1, 0.5] }).add(slab(5.6, 0.6, 1.2, 0.15), BLOOD, { at: [0, 0, 1.5] }).build());
  lid.position.set(0, 6.5, 4.5);
  body.add(lid);
  // 다리: 마디를 이어 구부린다
  const SEG = 13;
  const joint = [0, 1].map(e => { const q = new Kit({ tile: 5, low: -3, high: 2 }); q.add(slab(3.5, 3.5, 3.1, 0.75), e ? BLACK : COAL).add(slab(1.3, 1, 2.3, 0.2), BLOOD, { at: [0, 1.95, 0] }).add(slab(2.4, 0.3, 0.9, 0.08), HOT, { at: [0, -1.78, 0], glow: 2.6 }); return q.build(); });
  const tip = new Kit({ tile: 4 }).add(new T.ConeGeometry(1.6, 6, 8).rotateX(Math.PI / 2).translate(0, 0, 2), STEEL, { metal: 0.95, rough: 0.3 }).add(ball(1.5, 14, 10), BLOOD).add(hoop(1.5, 0.2, 18, 6), EYE, { glow: 5 }).build();
  const legs = {};
  const defs = [['legA', -30, 10, -0.5, 1], ['legB', -15, 17, -0.2, 1], ['legC', 15, 17, 0.2, 1], ['legD', 30, 10, 0.5, 1], [null, -24, -12, -0.9, 0.9], [null, 24, -12, 0.9, 0.9]];
  const list = defs.map(([id, x, z, lean, s], n) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    root.add(g);
    const links = Array.from({ length: SEG }, (_, i) => { const m = mesh(joint[i % 2]); m.scale.setScalar(s * (1.15 - i * 0.055)); g.add(m); return m; });
    const end = mesh(tip);
    end.scale.setScalar(s * 0.8);
    g.add(end);
    if (id) legs[id] = g;
    return { id, g, links, end, lean, n, slam: 0, aim: 0 };
  });
  const p = V();
  const q = V();
  return {
    root, core, height: 14, parts: { ...legs, core }, steps: [],
    pose({ dt, time, open, act, actT, actId, target, dying, dead, enter }) {
      const sink = dying ? Math.min(1, dying / 3) : 0;
      const rise = enter;
      body.position.set(0, Math.sin(time * 0.9) * 0.8 - sink * 16 - rise * 30, 0);
      body.rotation.set(Math.sin(time * 0.7) * 0.03 + sink * 0.5, Math.sin(time * 0.4) * 0.1, Math.sin(time * 0.6) * 0.04);
      lid.userData.o = (lid.userData.o || 0) + ((open ? 1 : 0) - (lid.userData.o || 0)) * Math.min(1, dt * 2.4);
      lid.position.y = 6.5 - lid.userData.o * 6.6; lid.rotation.x = lid.userData.o * 1.2;
      core.scale.setScalar(1 + Math.sin(time * 6) * 0.05 + (act === 'beam' ? Math.min(1, actT) * 0.3 : 0));
      for (const l of list) {
        if (l.id && dead[l.id]) { l.g.position.y -= dt * 9; if (l.g.position.y < -46) l.g.visible = false; } else l.g.position.y = -sink * 30 - rise * 36;
        // 내려치기: 높이 들었다가 물 위로 쭉 뻗는다
        const mine = act === 'slam' && actId === l.id;
        const up = mine ? Math.min(1, actT / 1.1) : 0;
        const down = mine && actT > 1.3 ? Math.min(1, (actT - 1.3) / 0.16) * (1 - Math.max(0, Math.min(1, (actT - 2.1) / 0.8))) : 0;
        if (mine && target) l.aim = Math.atan2(target.x - l.g.position.x, target.z - l.g.position.z);
        const yaw = mine ? l.aim : Math.sin(time * 0.6 + l.n * 1.7) * 0.35 + l.lean;
        l.g.rotation.y += (yaw - l.g.rotation.y) * Math.min(1, dt * 5);
        p.set(0, -4, 0);
        let a = 0; // 0이면 곧게 위, 커질수록 플레이어 쪽(+z)으로 눕는다
        const len = 2.9;
        for (let i = 0; i < SEG; i++) {
          const t = i / (SEG - 1);
          const idle = (0.1 + 0.16 * t) * (1.1 + Math.sin(time * 1.5 + l.n * 2 - i * 0.45) * 0.9) + Math.sin(time * 1.1 + l.n + i * 0.3) * 0.05;
          const raise = -0.06 + 0.02 * i;
          const lie = i === 1 ? 0.9 : i === 2 ? 0.62 : 0.01;
          a += (idle * (1 - up) + raise * up) * (1 - down) + lie * down;
          q.set(Math.sin(time * 1.2 + i * 0.4 + l.n) * 0.25 * (1 - down), Math.cos(a) * len, Math.sin(a) * len);
          const m = l.links[i];
          m.position.copy(p).addScaledVector(q, 0.5);
          m.rotation.set(a - Math.PI / 2, 0, 0);
          p.add(q);
        }
        l.end.position.copy(p);
        l.end.rotation.set(a - Math.PI / 2, 0, 0);
      }
    },
  };
}
function carrier() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const k = new Kit({ tile: 11, low: -12, high: 6 });
  // 앞은 +z. 넓적한 갑판 아래로 배가 불룩하다
  const r = (z, w, top, belly) => [z, sym([0.02, -belly], [w * 0.5, -belly * 0.9], [w * 0.92, -belly * 0.25], [w, top - 0.8], [w * 0.96, top])];
  k.add(loft([r(-34, 12, 3, 4), r(-22, 19, 3, 8), r(-4, 21, 3, 10), r(10, 16, 3, 8), r(18, 8, 2.4, 5), r(21, 4.5, 1.6, 3.4)]), BLACK);
  k.add(slab(33, 0.5, 46, 0.2), COAL, { at: [0, 3.1, -10], metal: 0.3, rough: 0.85 });
  for (let i = 0; i < 12; i++) { k.add(slab(0.5, 0.1, 2.2, 0.03), HOT, { at: [-7, 3.4, 10 - i * 3.6], glow: 2.6 }); k.add(slab(0.5, 0.1, 2.2, 0.03), HOT, { at: [3, 3.4, 10 - i * 3.6], glow: 2.6 }); }
  // 함교
  k.add(slab(5.5, 5, 13, 0.6, [0.85, 0.85]), BLACK, { at: [12, 5.6, -10] }).add(slab(4.6, 4.5, 8, 0.5, [0.8, 0.75]), COAL, { at: [12, 10, -10.5] }).add(slab(6.4, 1.2, 4, 0.25), BLACK, { at: [12, 12.4, -8] });
  k.add(slab(5, 0.55, 0.3, 0.1), EYE, { at: [12, 12.5, -5.9], glow: 6.5 }).add(post(0.2, 0.4, 9, 8), STEEL, { at: [12, 17, -11] }).add(ball(0.45, 10, 8), EYE, { at: [12, 21.7, -11], glow: 8 }).add(slab(5, 0.2, 0.2, 0.05), STEEL, { at: [12, 18, -11] });
  for (let i = 0; i < 3; i++) k.add(slab(0.9, 7 - i, 3, 0.2, [1, 0.4]), BLOOD, { at: [12, 11 - i * 0.6, -16.5 - i * 2.6], rot: [-0.5, 0, 0] });
  // 옆날개와 붉은 줄
  for (const s of [-1, 1]) {
    k.add(plan([[16, -28], [34, -16], [36, -6], [30, 2], [17, 8]], 2.6, 0.5), BLACK, { at: [0, 0.8, 0], scale: [s, 1, 1] }).add(plan([[30, -18.6], [34.5, -15.6], [36.4, -6], [33, -1.6]], 3, 0.4), BLOOD, { at: [0, 0.8, 0], scale: [s, 1, 1] });
    k.add(slab(0.4, 0.5, 30, 0.1), EYE, { at: [s * 20, 0.4, -8], glow: 2.8 });
    for (let i = 0; i < 9; i++) k.add(slab(0.3, 0.7, 1.4, 0.1), '#ffb169', { at: [s * 17.8, -2.6, 4 - i * 3.4], glow: i % 3 ? 2.2 : 0.3 });
    for (let i = 0; i < 2; i++) k.add(hoop(4.2, 1, 32, 10), COAL, { at: [s * 26, 0.6, -14 + i * 11], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 2] }).add(post(3.6, 3.6, 0.3, 28), '#ff5a22', { at: [s * 26, -0.4, -14 + i * 11], glow: 1.7 });
  }
  k.add(hoop(4, 1, 32, 10), COAL, { at: [0, -0.8, 21.4], metal: 0.85 }).add(hoop(3.1, 0.2, 32, 6), HOT, { at: [0, -0.8, 22.2], glow: 3.4 });
  body.add(mesh(k.build()));
  const core = mesh(new Kit({ tile: 4 }).add(ball(2.7, 28, 20), HOT, { glow: 4.5 }).build());
  core.position.set(0, -0.8, 20.6);
  body.add(core);
  const lids = [-1, 1].map(s => { const l = mesh(new Kit({ tile: 5, low: -3, high: 3 }).add(loft([[0, [[-3.1, 0], [3.1, 0], [2.6, 2], [0, 3.1], [-2.6, 2]].map(([x, y]) => [x, y * s])], [1.6, [[-2, 0], [2, 0], [1.6, 1.2], [0, 1.9], [-1.6, 1.2]].map(([x, y]) => [x, y * s])]]), BLOOD).build()); l.position.set(0, -0.8, 21.9); l.userData.s = s; body.add(l); return l; });
  const parts = {};
  for (const [id, s] of [['gunL', -1], ['gunR', 1]]) {
    const g = new T.Group();
    const a = new Kit({ tile: 6, low: -3, high: 3 });
    a.add(post(3.4, 3.9, 1.6, 24), COAL, { at: [0, -1, 0] }).add(loft([[-4, sym([2.2, 0], [3, 1], [2, 2.6])], [0, sym([3, 0], [3.9, 1.3], [2.6, 3.4])], [4, sym([1.9, 0.2], [2.6, 1.2], [1.7, 2.4])]]), BLACK).add(slab(4, 0.4, 0.3, 0.1), EYE, { at: [0, 2.2, 3.6], rot: [-0.6, 0, 0], glow: 6 });
    for (const x of [-1.2, 1.2]) a.add(rod(0.75, 0.62, 9, 16), STEEL, { at: [x, 1.1, 7.4], metal: 0.88, rough: 0.38 }).add(rod(0.9, 0.9, 1.4, 16), BLOOD, { at: [x, 1.1, 10.6] }).add(rod(0.5, 0.5, 0.1, 14), HOT, { at: [x, 1.1, 12], glow: 3.6 });
    g.add(mesh(a.build()));
    g.position.set(s * 25, 3, 4);
    body.add(g);
    parts[id] = g;
  }
  for (const [id, s] of [['engL', -1], ['engR', 1]]) {
    const g = mesh(new Kit({ tile: 6, low: -4, high: 3 }).add(rod(3, 2.5, 11, 22), BLACK).add(hoop(2.9, 0.6, 26, 8), BLOOD, { at: [0, 0, 5.4] }).add(rod(2.3, 2.3, 0.3, 22), '#ff5a22', { at: [0, 0, 5.6], glow: 3.4 }).add(slab(1, 3.4, 6, 0.3), COAL, { at: [0, 3, -0.5] }).build());
    g.position.set(s * 12, -5, 9);
    body.add(g);
    parts[id] = g;
  }
  return {
    root, core, height: 6, parts: { ...parts, core }, steps: [],
    pose({ dt, time, open, act, actT, aimX = 0, dying, dead }) {
      const sink = dying ? Math.min(1, dying / 3.2) : 0;
      body.position.set(0, 4 + Math.sin(time * 0.6) * 0.9 - sink * sink * 40, 0);
      body.rotation.set(Math.sin(time * 0.5) * 0.02 + 0.06 + sink * 0.3, 0, Math.sin(time * 0.4) * 0.035 + sink * 0.5);
      for (const l of lids) { l.userData.o = (l.userData.o || 0) + ((open ? 1 : 0) - (l.userData.o || 0)) * Math.min(1, dt * 2.4); l.position.y = -0.8 + l.userData.s * l.userData.o * 3; l.rotation.x = l.userData.s * l.userData.o * -1; }
      core.scale.setScalar(1 + Math.sin(time * 6) * 0.05 + (act === 'beam' ? Math.min(1, actT) * 0.35 : 0));
      for (const id of ['gunL', 'gunR']) if (!dead[id]) parts[id].rotation.y += (Math.atan2(aimX - parts[id].position.x, 74) - parts[id].rotation.y) * Math.min(1, dt * 3);
    },
  };
}
export const makeBoss = kind => ({ walker, kraken, carrier })[kind]();
