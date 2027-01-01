// 전투 장면. 규칙(sim.js)이 알려 준 자리를 모형과 불꽃으로 보여 준다.
import * as T from './vendor/three.min.js';
import { makeFoe, makeBoss, flash } from './foes.js?v=71dc7f12';
import { Kit, rod, slab, mesh, mats } from './kit.js?v=71dc7f12';
import { makeDebris, F } from './fx.js?v=71dc7f12';
import { waveAt } from './world.js?v=71dc7f12';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const R = (a, b) => a + Math.random() * (b - a);
// 카메라. back 뒤로, up 위로, ahead 앞을 보는 거리, look 보는 높이
const CAM = { tank: { back: 21, up: 11.5, ahead: 24, look: 3, follow: 0.9 }, ship: { back: 36, up: 17, ahead: 30, look: 3, follow: 0.88 }, jet: { back: 24, up: 7.5, ahead: 34, look: 1, follow: 0.74 } };
const SCALE = { tank: 1, ship: 0.92, jet: 0.92 };
const SCROLL = 78;
const HUE = { tank: '#ffb45a', ship: '#ffb45a', jet: '#7fe6ff' };
// 휴대폰에서 잘 보이도록 적은 조금 크게 그린다
const FOE = { rover: 1.35, heavy: 1.25, drone: 1.6, turret: 1.25, boat: 1.4, sub: 1.25, copter: 1.35, frigate: 1.2, wing: 1.95, mine: 1.5, gunship: 1.4 };
const BIG = { rover: 2.6, heavy: 4.6, drone: 1.9, turret: 3.8, boat: 2.4, sub: 4.4, copter: 2.8, frigate: 6, wing: 2.2, mine: 2.6, gunship: 4.8 };

export function makeBattle({ stage, world, fx, craft, name, audio, shock }) {
  const { camera, grade } = stage;
  const where = world.name;
  const sky = where === 'sky';
  const sea = where === 'sea';
  const scene = world.scene;
  const debris = makeDebris(mats.solid, 110);
  scene.add(debris.mesh);
  // 미사일
  const shell = new Kit({ tile: 2, low: -1, high: 1 }).add(rod(0.2, 0.2, 1.7, 8), '#c9ced2').add(new T.ConeGeometry(0.2, 0.6, 8).rotateX(-Math.PI / 2), '#e0501c', { at: [0, 0, -1.14] }).add(slab(0.95, 0.05, 0.45, 0.02), '#3b3f45', { at: [0, 0, 0.65] }).add(slab(0.05, 0.95, 0.45, 0.02), '#3b3f45', { at: [0, 0, 0.65] }).build().solid;
  const rockets = new T.InstancedMesh(shell, mats.solid, 48);
  rockets.frustumCulled = false;
  scene.add(rockets);
  const foes = new Map();
  const pool = {};
  const seen = new Map(); // 포탄이 포구에서 나오는 것처럼 보이게 하는 처음의 어긋남
  let boss = null;
  let trauma = 0;
  let time = 0;
  let cine = 0;
  let grown = 0;
  let pop = 0;
  let hurt = 0;
  let white = 0;
  let glowHurt = 0;
  let fall = 0;
  let scorch = 0;
  let crush = 0;
  let duel = 0;
  const camAt = new T.Vector3();
  const lookAt = new T.Vector3();
  let snap = true;
  const v = new T.Vector3();
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const one = new T.Vector3(1, 1, 1);
  const none = new T.Matrix4().makeScale(0, 0, 0);
  const forward = new T.Vector3(0, 0, -1);
  const shake = n => { trauma = Math.min(1, trauma + n); };
  const api = { scroll: SCROLL, thunder: () => audio.play.thunder(), flash: f => { world.hemi.intensity = world.look.hemi[2] * (1 + f * 2.2); } };
  const pan = (x, p) => clamp((x - p.x) / 60, -1, 1);
  const far = (z, p) => clamp((p.z - z) / 110, 0, 1);

  scene.add(craft.root);
  craft.root.scale.setScalar(SCALE[name]);
  craft.extra.visible = false;

  const foeView = f => {
    let w = foes.get(f.id);
    if (!w) {
      w = (pool[f.kind] ||= []).pop() || makeFoe(f.kind);
      w.seed = Math.random() * 6.28;
      w.root.visible = true;
      w.root.scale.setScalar(FOE[f.kind]);
      w.hot = false;
      w.up = f.under ? 0 : 1;
      w.seen = true;
      flash(w.root, false);
      scene.add(w.root);
      foes.set(f.id, w);
    }
    return w;
  };
  const dropFoe = id => { const w = foes.get(id); if (!w) return; foes.delete(id); w.root.visible = false; pool[w.kind].push(w); };
  const heightOf = (x, z) => (sea ? waveAt(x, z, world.part.uniforms.time.value) : 0);

  // ── 일어난 일 ───────────────────────────────────────────
  function on(e, sim) {
    const p = sim.player;
    const a = audio.play;
    switch (e.type) {
      case 'fire': {
        const list = craft.muzzles[e.weapon];
        if (e.weapon === 'cannon') {
          for (let i = 0; i < e.shots; i++) {
            const at = list[i % list.length].getWorldPosition(v);
            craft.fire(i);
            craft.kick = 1;
            const s = (name === 'jet' ? 0.5 : name === 'ship' ? 0.9 : 1.25) * (e.giant ? 1.9 : 1);
            fx.put({ x: at.x, y: at.y, z: at.z, life: 0.09, size: s * 4.6, frame: F.flare, color: HUE[name], gain: 5, add: 1, ease: 0.001 });
            fx.put({ x: at.x, y: at.y, z: at.z - s * 0.6, life: 0.11, size: s * 2.8, frame: F.fire + (i % 4), gain: 3, add: 1, ease: 0.001 });
            if (name !== 'jet') {
              fx.smoke(at.x, at.y, at.z - s, 3, s * 1.1, { color: world.look.puff, to: '#6b5a50', alpha: 0.5, vz: -9 * s, drag: 3 });
              fx.sparks(at.x, at.y, at.z, 5, 26 * s);
            }
          }
          const at = list[0].getWorldPosition(v);
          if (name !== 'jet') {
            world.lamp(at.x, at.y + 1, at.z, e.giant ? 1500 : 620);
            shake(e.giant ? 0.34 : name === 'tank' ? 0.24 : 0.15);
            if (where === 'city') fx.many(7, () => ({ x: p.x + R(-5, 5) * p.size, y: 0.6, z: p.z + R(-5, 5) * p.size, vx: R(-8, 8), vy: R(0.5, 2), vz: R(-8, 8), life: R(0.5, 1), size: 2.2 * p.size, grow: 4, frame: F.smoke + Math.floor(R(0, 4)), color: '#a87a54', alpha: 0.34, drag: 2 }));
          }
        }
        if (e.weapon === 'missile') { shake(0.1); world.lamp(p.x, p.y + 4, p.z, 300 * p.size); }
        a[e.weapon]?.(e.giant, e.weapon === 'missile' ? e.shots : name);
        break;
      }
      case 'laser': a.laser(e.on, e.giant); break;
      case 'overheat': a.overheat(); break;
      case 'hit': {
        const s = e.kind === 'missile' ? 1.7 : name === 'tank' ? 2.5 : name === 'ship' ? 1.5 : 0;
        if (!s) { fx.sparks(e.x, e.y, e.z, 2, 16); if (Math.random() < 0.3) a.clang(pan(e.x, p)); break; }
        fx.blast(e.x, e.y, e.z, s * (e.big ? 1.7 : 1), where);
        a.boom(s * (e.big ? 1.8 : 1), pan(e.x, p), far(e.z, p));
        if (name === 'tank' || e.big) { world.lamp(e.x, e.y + 2, e.z, 420); shake(0.08); }
        break;
      }
      case 'kill': {
        const w = foes.get(e.id);
        const s = BIG[e.kind] * (p.giant > 0 ? 1.2 : 1);
        const y = w ? Math.max(w.root.position.y, sky ? -99 : 0.6) : e.y;
        fx.blast(e.x, y + 0.6, e.z, s, where);
        debris.burst(e.x, y + 1, e.z, Math.round(4 + s * 1.6), 9 + s * 2.4, (0.45 + s * 0.2) * (sky ? 0.6 : 1));
        world.lamp(e.x, y + 3, e.z, 260 + s * 160);
        a.boom(s * 1.25, pan(e.x, p), far(e.z, p));
        shake(0.05 + s * 0.035);
        dropFoe(e.id);
        break;
      }
      case 'crush': if (crush <= 0) { crush = 0.12; a.crunch(); shake(0.14); fx.sparks(e.x, 1, e.z, 14, 24, '#ffb45a', 0.1); } break;
      case 'foefire': fx.put({ x: e.x, y: e.y + 0.5, z: e.z + 2, life: 0.1, size: 3.6, frame: F.flare, color: '#ff6a4a', gain: 4, add: 1, ease: 0.001 }); a.foe(e.kind, pan(e.x, p), far(e.z, p)); break;
      case 'hurt': {
        hurt = 1;
        glowHurt = Math.min(1, glowHurt + (e.heavy ? 0.9 : 0.5));
        shake(e.heavy ? 0.55 : 0.28);
        fx.sparks(e.x, p.y, e.z, 14, 26);
        fx.blast(lerp(e.x, p.x, 0.4), p.y, lerp(e.z, p.z, 0.4), e.heavy ? 2.4 : 1.1, where);
        a.hurt(e.heavy);
        break;
      }
      case 'guard': fx.put({ x: p.x, y: p.y, z: p.z, life: 0.3, size: 15 * p.size, frame: F.dome, color: '#ffb45a', gain: 0.8, add: 1, ease: 0.01, rot: 0 }); a.guard(); break;
      case 'bullethit': case 'bulletend': if (e.kind === 'torpedo') { fx.blast(e.x, 0.4, e.z, 2.4, 'sea'); a.splash(pan(e.x, p)); } else if (sea && e.type === 'bulletend') fx.splash(e.x, e.z, 1); else if (!sky) fx.sparks(e.x, 0.3, e.z, 5, 12, '#ff7a4a', 0.1); break;
      case 'surface': case 'dive': fx.splash(e.x, e.z, 3.4); a.splash(pan(e.x, p)); break;
      case 'device': a.energy(); for (let i = 0; i < 2; i++) fx.put({ x: p.x, y: p.y, z: p.z, life: 0.7 + i * 0.25, size: 5, grow: 30, frame: F.ring, color: '#ffb04a', gain: 2.2, add: 1, mode: 2, ease: 0.01 }); break;
      case 'alert': a.alarm(); break;
      case 'charging': a.charge(true); break;
      case 'release': a.charge(false); break;
      case 'transform': {
        a.charge(false); a.transform(); audio.layer(1);
        cine = 1; pop = 1; white = 1;
        shake(1);
        shock(p.x, p.y, p.z, 1.3);
        craft.extra.visible = true;
        fx.put({ x: p.x, y: 30, z: p.z, life: 1, size: 13, stretch: 9, mode: 1, ax: 0, ay: 1, az: 0, frame: F.bar, color: '#ffb04a', gain: 5, add: 1, ease: 0.02 });
        for (let i = 0; i < 3; i++) fx.put({ x: p.x, y: sky ? p.y : 0.6, z: p.z, life: 0.9 + i * 0.2, size: 4, grow: 110 - i * 24, frame: F.shock, color: '#ffc070', gain: 2.6, add: 1, mode: 2, drag: 1, ease: 0.01 });
        fx.sparks(p.x, p.y, p.z, 70, 60, '#ffc46a', sky ? null : 0.1);
        fx.smoke(p.x, sky ? p.y : 1, p.z, 16, 6, { color: world.look.puff, alpha: 0.6, drag: 1.2 });
        world.lamp(p.x, p.y + 12, p.z, 5200, '#ffb04a');
        break;
      }
      case 'shrink': a.shrink(); audio.layer(0); fx.smoke(p.x, p.y, p.z, 14, 6, { color: '#cfd6d8', to: '#8a9296', alpha: 0.6 }); white = Math.max(white, 0.3); break;
      case 'boss': a.warn(); boss.root.visible = true; boss.on = true; break;
      case 'ready': shake(0.8); a.boom(9); break;
      case 'attack': if (e.name === 'barrage' || e.name === 'beam' || e.name === 'slam') a.zone(); break;
      case 'boom': fx.blast(e.x, sky ? 0 : 1, e.z, 4, where); world.lamp(e.x, 5, e.z, 800); a.boom(5, pan(e.x, p), far(e.z, p)); shake(0.24); break;
      case 'beam': a.bossBeam(); shake(0.3); break;
      case 'slam': { a.boom(9); a.splash(); shake(0.75); for (let i = 1; i < 8; i++) fx.splash(e.x + Math.sin(e.angle) * i * 10, e.z + Math.cos(e.angle) * i * 10, 5.4); break; }
      case 'part': { const g = boss.model.parts[e.id]; fx.blast(e.x, e.y, e.z, 7.5, where); debris.burst(e.x, e.y, e.z, 26, 24, 2); world.lamp(e.x, e.y, e.z + 6, 2600); a.boom(10, pan(e.x, p)); shake(0.7); shock(e.x, e.y, e.z, 0.6); if (!e.core && where === 'city') g.visible = false; else if (!e.core && !sea) g.traverse(o => { if (o.isMesh) o.material = mats.dead; }); boss.dead[e.id] = { t: 0 }; break; }
      case 'open': white = Math.max(white, 0.25); shake(0.5); break;
      case 'bossdown': cine = Math.max(cine, 0.001); duckAll(); break;
      case 'win': { const b = sim.state.boss; fx.blast(b.x, 14, b.z, 17, where); fx.blast(b.x - 14, 8, b.z + 4, 9, where); fx.blast(b.x + 14, 10, b.z + 4, 9, where); debris.burst(b.x, 14, b.z, 60, 38, 2.6); world.lamp(b.x, 20, b.z + 10, 9000); a.boom(14); shake(1); white = 1; shock(b.x, 12, b.z, 1.6); boss.root.visible = false; break; }
      case 'dead': { fx.blast(p.x, p.y, p.z, 6.5, where); debris.burst(p.x, p.y, p.z, 30, 20, 1.3); world.lamp(p.x, p.y + 4, p.z, 3000); a.boom(11); a.charge(false); a.laser(false); shake(1); white = 0.6; fall = 0.001; break; }
      case 'kit': fx.put({ x: p.x, y: p.y, z: p.z, life: 0.6, size: 5 * p.size, grow: 26, frame: F.ring, color: '#8dff7a', gain: 2, add: 1, mode: 2, ease: 0.01 }); fx.many(16, () => ({ x: p.x + R(-4, 4) * p.size, y: p.y + R(-1, 2), z: p.z + R(-4, 4) * p.size, vy: R(6, 13), life: R(0.5, 1), size: 0.7, frame: F.glow, color: '#8dff7a', gain: 3, add: 1 })); a.kit(); break;
      default: break;
    }
  }
  const duckAll = () => {};

  // ── 그리기 ─────────────────────────────────────────────
  function drawFoes(sim, dt) {
    const p = sim.player;
    for (const [id, w] of foes) if (!w.seen) dropFoe(id); else w.seen = false;
    for (const f of sim.state.foes) {
      const w = foeView(f);
      w.seen = true;
      const t = time + w.seed;
      const h = sea && f.y < 6 ? heightOf(f.x, f.z) : 0;
      let y = f.kind === 'turret' ? 0 : f.y > 5 || sky ? f.y + Math.sin(t * 2.1) * 0.8 + (sky ? f.y : 0) : 0;
      if (f.kind === 'turret') y = -6 * Math.max(0, 1 - f.t * 1.6);
      if (f.spec.dive) { w.up += ((f.under ? 0 : 1) - w.up) * Math.min(1, dt * 4); y = h * 0.5 - 7.5 * (1 - w.up) - 0.2; w.root.visible = w.up > 0.06; } else if (sea && f.y < 6) y = h * (f.kind === 'boat' ? 0.9 : 0.55) + 0.1;
      w.root.position.set(f.x, y, f.z);
      w.root.rotation.y = f.heading + Math.PI;
      const local = (f.vx * Math.cos(f.heading) - f.vz * Math.sin(f.heading));
      w.hull.rotation.z = clamp(local * 0.022, -0.5, 0.5) * (sky || f.y > 5 ? 1.5 : sea ? 1 : 0) + (sea ? Math.sin(t * 1.3) * 0.05 : 0);
      w.hull.rotation.x = f.y > 5 ? -0.12 : sea ? Math.sin(t * 1.7) * 0.05 + (f.kind === 'boat' ? 0.1 : 0) : 0;
      if (w.tumble) w.hull.rotation.set(t * 0.9, t * 1.3, 0);
      if (w.parts.turret) w.parts.turret.rotation.y = f.face - f.heading;
      for (const s of w.spins) s.rotation.y += dt * 34 * (s.userData.way || 1);
      const hot = f.flash > 0;
      if (hot !== w.hot) { w.hot = hot; flash(w.root, hot); }
      const moving = Math.hypot(f.vx, f.vz);
      if (where === 'city' && f.y < 5 && moving > 4 && Math.random() < dt * 9) fx.put({ x: f.x + R(-2, 2), y: 0.6, z: f.z - 1, vy: 1.4, life: 1, size: 2, grow: 3.4, frame: F.smoke + Math.floor(R(0, 4)), color: '#a06f4c', alpha: 0.3, drag: 1 });
      if (sea && f.y < 6 && !f.under && moving > 5 && Math.random() < dt * 20) fx.put({ x: f.x - f.vx * 0.12, y: h + 0.35, z: f.z - f.vz * 0.12, life: 1.5, size: f.r * 1.1, grow: 3.4, frame: F.foam, color: '#d8ecf4', alpha: 0.6, mode: 2 });
      if (f.kind === 'mine') fx.draw({ x: f.x, y, z: f.z, size: 7 + Math.sin(t * 8) * 2, frame: F.glow, color: '#ff2a18', gain: 0.9 });
      if (f.hp < f.max && f.hp > 0 && !f.under && f.max > 110) fx.draw({ x: f.x, y: y + w.top * FOE[f.kind] + 1.4, z: f.z, size: f.r * 1.5, stretch: 0.13, mode: 3, frame: F.gauge, ax: f.hp / f.max, color: '#ff5a3a', gain: 1.5, add: 0 });
    }
    // 겨눈 곳
    const t = p.target;
    if (t && t.hp > 0 && !p.dead) { const w = foes.get(t.id); const y = w ? w.root.position.y + w.top * 0.45 * FOE[t.kind] : t.y; fx.draw({ x: t.x, y, z: t.z, size: t.r * 2.5 + Math.sin(time * 9) * 0.25, mode: 3, frame: F.lock, color: sky ? '#ff2a12' : p.giant > 0 ? '#ffd24a' : '#ff8a3c', gain: sky ? 1.2 : 1.5, alpha: 0.9, add: sky ? 0 : 1 }); }
  }
  function drawShots(sim, dt) {
    const p = sim.player;
    let n = 0;
    for (const s of sim.state.shots) {
      if (s.t < 0) continue;
      let o = seen.get(s.id);
      if (!o) { const list = craft.muzzles[s.kind]; const at = list[s.slot % list.length].getWorldPosition(v); o = { x: at.x - s.x, y: at.y - s.y, z: at.z - s.z, puff: 0 }; seen.set(s.id, o); }
      o.live = true;
      const k = Math.max(0, 1 - s.t / 0.16);
      const [x, y, z] = [s.x + o.x * k, s.y + o.y * k, s.z + o.z * k];
      if (s.kind === 'missile') {
        if (n < 48) { v.set(s.vx, s.vy, s.vz).normalize(); m.compose(new T.Vector3(x, y, z), q.setFromUnitVectors(forward, v), one.setScalar(s.big ? 2 : 1.25)); rockets.setMatrixAt(n++, m); }
        fx.draw({ x: x - v.x, y: y - v.y, z: z - v.z, size: s.big ? 4.6 : 2.7, frame: F.glow, color: '#ff9a3c', gain: 3.4 });
        o.puff -= dt;
        if (o.puff <= 0) { o.puff = 0.022; fx.put({ x: x - v.x * 1.4, y: y - v.y * 1.4, z: z - v.z * 1.4, life: 0.85, size: s.big ? 1.5 : 0.8, grow: 2.4, frame: F.smoke + (s.id % 4), color: world.look.puff, to: '#8a7f78', alpha: 0.48, drag: 1, ease: 0.02 }); }
      } else {
        const d = Math.hypot(s.vx, s.vy, s.vz) || 1;
        const w = (name === 'tank' ? 0.95 : name === 'ship' ? 0.6 : 0.3) * (s.big ? 1.9 : 1);
        const at = { x, y, z, mode: 1, ax: s.vx / d, ay: s.vy / d, az: s.vz / d, frame: F.streak };
        fx.draw({ ...at, size: w, stretch: 9, color: '#fff2d8', gain: 7 });
        fx.draw({ ...at, size: w * 3, stretch: 4.4, color: HUE[name], gain: 2 });
        if (name === 'tank' && Math.random() < dt * 80) fx.put({ x, y, z, life: 0.5, size: 0.9, grow: 1.6, frame: F.smoke, color: world.look.puff, alpha: 0.3 });
      }
    }
    for (let i = n; i < 48; i++) rockets.setMatrixAt(i, none);
    rockets.instanceMatrix.needsUpdate = true;
    for (const [id, o] of seen) { if (!o.live) seen.delete(id); else o.live = false; }
    for (const b of sim.state.bullets) {
      const d = Math.hypot(b.vx, b.vy, b.vz) || 1;
      if (b.kind === 'torpedo') { const h = heightOf(b.x, b.z); fx.draw({ x: b.x, y: h + 0.6, z: b.z, size: 5, frame: F.glow, color: '#ff3a1c', gain: 1.9 }); if (Math.random() < dt * 40) fx.put({ x: b.x, y: h + 0.4, z: b.z, life: 1.5, size: 1.8, grow: 2.2, frame: F.foam, color: '#eef8fc', alpha: 0.85, mode: 2 }); continue; }
      if (b.kind === 'shell' || b.kind === 'rocket') {
        fx.draw({ x: b.x, y: b.y, z: b.z, mode: 1, ax: b.vx / d, ay: b.vy / d, az: b.vz / d, size: 1, stretch: 5, frame: F.streak, color: '#ffe2c8', gain: 5 });
        fx.draw({ x: b.x, y: b.y, z: b.z, size: 4, frame: F.glow, color: '#ff3a1c', gain: 2.2 });
        if (b.kind === 'rocket' && Math.random() < dt * 40) fx.put({ x: b.x, y: b.y, z: b.z, life: 0.7, size: 0.7, grow: 2, frame: F.smoke + (b.id % 4), color: '#8d8480', alpha: 0.5 });
      } else {
        const s = b.kind === 'orb' ? 1.5 : 1;
        if (sky) fx.draw({ x: b.x, y: b.y, z: b.z, size: 5.4 * s, frame: F.glow, color: '#8a0016', gain: 1, alpha: 0.95, add: 0 });
        fx.draw({ x: b.x, y: b.y, z: b.z, size: 1.5 * s, frame: F.glow, color: '#fff0e8', gain: 8 });
        fx.draw({ x: b.x, y: b.y, z: b.z, size: 4.2 * s, frame: F.glow, color: b.kind === 'orb' ? '#ff2a6a' : '#ff3a1c', gain: 2.6 });
      }
    }
  }
  function drawZones(sim) {
    const y = sky ? -1.5 : 0.35;
    for (const z of sim.state.zones) {
      const t = clamp(z.t / z.delay, 0, 1);
      const h = sea ? 1.6 : y;
      if (z.kind === 'circle') {
        fx.draw({ x: z.x, y: h, z: z.z, size: z.r * 2, mode: 2, frame: F.warn, ax: t, color: '#ff2a12', gain: 2 });
        if (t > 0.72) { const k = (t - 0.72) / 0.28; fx.draw({ x: z.x, y: 60 * (1 - k) + 2, z: z.z, mode: 1, ax: 0, ay: 1, az: 0, size: 2, stretch: 10, frame: F.streak, color: '#ffd0a0', gain: 6 }); }
      } else {
        const from = boss?.model.parts[z.from];
        const at = from && z.from === 'core' ? boss.model.core.getWorldPosition(v) : v.set(z.x, 10, z.z);
        const cx = z.x + Math.sin(z.angle) * z.len / 2;
        const cz = z.z + Math.cos(z.angle) * z.len / 2;
        if (z.t < z.delay) fx.draw({ x: cx, y: h, z: cz, size: z.w * 2, stretch: z.len / (z.w * 2), mode: 2, rot: z.angle, frame: F.lane, ax: t, color: '#ff2a12', gain: 1.9 });
        else if (!z.slam) {
          const ex = z.x + Math.sin(z.angle) * z.len;
          const ez = z.z + Math.cos(z.angle) * z.len;
          const d = new T.Vector3(ex - at.x, y - at.y, ez - at.z);
          const len = d.length();
          d.divideScalar(len);
          const k = 1 - Math.max(0, (z.t - z.delay - z.hold + 0.2) / 0.2);
          const mid = { x: at.x + d.x * len / 2, y: at.y + d.y * len / 2, z: at.z + d.z * len / 2, mode: 1, ax: d.x, ay: d.y, az: d.z, frame: F.bar };
          fx.draw({ ...mid, size: 11 * k, stretch: len / (11 * k + 0.01), color: '#ff2410', gain: 2.6 });
          fx.draw({ ...mid, size: 4 * k, stretch: len / (4 * k + 0.01), color: '#ffe6d8', gain: 11 });
          fx.draw({ x: cx, y: h, z: cz, size: z.w * 2.4, stretch: z.len / (z.w * 2.4), mode: 2, rot: z.angle, frame: F.bar, color: '#ff5a1e', gain: 2.4 });
          if (Math.random() < 0.7) { const s = Math.random() * z.len; if (sea) fx.splash(z.x + Math.sin(z.angle) * s, z.z + Math.cos(z.angle) * s, 1.8); else fx.sparks(z.x + Math.sin(z.angle) * s, sky ? 0 : 0.5, z.z + Math.cos(z.angle) * s, 6, 24); }
        }
      }
    }
  }
  function drawBoss(sim, dt) {
    if (!boss) return;
    const b = sim.state.boss;
    if (!boss.on || !b) { boss.root.visible = false; return; }
    boss.root.position.set(b.x, 0, b.z);
    const dying = b.phase === 'dying' ? b.t : 0;
    const act = b.act;
    const p = sim.player;
    boss.model.pose({ dt, time, x: b.x, z: b.z, open: b.phase === 'open' || dying > 0, act: act?.name, actT: act?.t ?? 0, actId: act?.id, target: { x: p.x - b.x, z: p.z - b.z }, aimX: p.x - b.x, dying, dead: boss.dead, enter: clamp(1 - b.t / 2.6, 0, b.phase === 'enter' ? 1 : 0) });
    for (const [x, z] of boss.model.steps.splice(0)) { audio.play.step(); shake(0.12); fx.many(8, () => ({ x: b.x + x + R(-3, 3), y: 0.8, z: b.z + z + R(-3, 3), vx: R(-9, 9), vy: R(1, 4), vz: R(-9, 9), life: R(0.8, 1.5), size: 4, grow: 6, frame: F.smoke + Math.floor(R(0, 4)), color: '#a87a54', alpha: 0.45, drag: 2 })); }
    for (const part of b.parts) {
      const dead = boss.dead[part.id];
      if (dead) { dead.t += dt; if (Math.random() < dt * 16 && dead.t < 40) { fx.put({ x: part.x + R(-2, 2), y: part.y, z: part.z - 3, vy: 8, life: 1.7, size: 5, grow: 5, frame: F.smoke + Math.floor(R(0, 4)), color: '#1c1715', to: '#3a302a', alpha: 0.7 }); fx.put({ x: part.x + R(-2, 2), y: part.y - 1, z: part.z - 2, vy: 7, life: 0.6, size: 4, frame: F.fire + Math.floor(R(0, 4)), gain: 2, add: 1 }); } continue; }
      const g = boss.model.parts[part.id];
      if (g) { const hot = part.flash > 0; if (g.userData.hot !== hot) { g.userData.hot = hot; flash(g, hot); } }
    }
    const core = boss.model.core.getWorldPosition(v);
    if (b.phase === 'open' || (act?.name === 'beam' && act.t < 2.6)) fx.draw({ x: core.x, y: core.y, z: core.z + 2, size: 15 + Math.sin(time * 12) * 2 + (act?.name === 'beam' ? Math.min(act.t, 1.5) * 14 : 0), frame: F.glow, color: '#ff5a1e', gain: 1.7 });
    if (act?.name === 'beam' && act.t < 1.5) fx.many(3, () => { const a = R(0, 6.28); const c = R(0, 3.14); const r = R(12, 20); const d = [Math.cos(a) * Math.sin(c), Math.cos(c), Math.sin(a) * Math.sin(c)]; return { x: core.x + d[0] * r, y: core.y + d[1] * r, z: core.z + 3 + d[2] * r, vx: -d[0] * r * 2.4, vy: -d[1] * r * 2.4, vz: -d[2] * r * 2.4, life: 0.4, size: 0.5, stretch: 5, mode: 1, follow: 1, frame: F.streak, color: '#ff8a4a', gain: 5, add: 1 }; });
    if (dying > 0 && dying < 3.3) {
      if (Math.random() < dt * (5 + dying * 4)) { const [x, y, z] = [b.x + R(-22, 22), R(3, 26), b.z + R(-10, 14)]; fx.blast(x, sky ? y - 10 : y, z, R(3, 6.5), where); audio.play.boom(R(5, 9), pan(x, p)); world.lamp(x, y, z + 6, 1800); shake(0.25); debris.burst(x, y, z, 6, 20, 1.6); }
    }
    if (sea && Math.random() < dt * 12) fx.put({ x: b.x + R(-14, 14), y: heightOf(b.x, b.z) + 0.6, z: b.z + R(-6, 14), life: 2, size: 9, grow: 5, frame: F.foam, color: '#d8ecf4', alpha: 0.55, mode: 2 });
  }
  function drawCraft(sim, dt, input) {
    const p = sim.player;
    grown = clamp((p.size - 1) / (sim.spec.big - 1), 0, 1);
    pop = Math.max(0, pop - dt * 1.1);
    const wob = pop > 0 ? Math.sin((1 - pop) * 21) * pop * 0.12 : 0;
    const s = p.size * (1 + wob) * SCALE[name];
    craft.extra.visible = grown > 0.02;
    craft.extra.scale.setScalar(Math.max(0.01, ease(grown)));
    const h = heightOf(p.x, p.z);
    const root = craft.root;
    const t = world.part.uniforms?.time.value ?? time;
    if (fall > 0) fall = Math.min(1, fall + dt * 0.5);
    root.scale.setScalar(s);
    if (name === 'ship') {
      root.position.set(p.x, h * 0.45 + 0.1 - fall * 7, p.z);
      const fx1 = Math.sin(p.heading) * 9 * p.size;
      const fz = -Math.cos(p.heading) * 9 * p.size;
      const nose = heightOf(p.x + fx1, p.z + fz) - heightOf(p.x - fx1, p.z - fz);
      craft.body.rotation.set(nose * 0.028 / p.size + Math.sin(t * 0.9) * 0.022, 0, Math.sin(t * 0.75) * 0.035 + p.vx * 0.003 + fall * 0.5, 'YXZ');
    } else if (name === 'tank') {
      root.position.set(p.x, 0, p.z);
      const going = Math.hypot(p.vx, p.vz);
      craft.body.rotation.set(Math.sin(time * 23) * 0.0022 * going * 0.2 + clamp(p.vz * 0.002, -0.03, 0.03) + craft.kick * 0.035, 0, Math.sin(time * 17) * 0.0015 * going * 0.2 + fall * 0.12);
    } else {
      root.position.set(p.x, Math.sin(time * 1.3) * 0.5 - fall * 46 + 0.2, p.z);
      craft.body.rotation.set(clamp(p.vz * 0.006, -0.16, 0.2) - 0.02 - fall * 0.9, clamp(-p.vx * 0.004, -0.14, 0.14), clamp(-p.vx * 0.024, -0.72, 0.72) + fall * 5, 'YXZ');
    }
    craft.kick = Math.max(0, (craft.kick || 0) - dt * 4);
    root.rotation.y = -p.heading;
    const speed = -(p.vz * Math.cos(p.heading)) + p.vx * Math.sin(p.heading);
    const spin = clamp((p.heading - (craft.was ?? 0)) / Math.max(dt, 1e-3), -3, 3);
    craft.was = p.heading;
    craft.pose({ dt, aim: p.aim, heading: p.heading, speed: speed / p.size, spin, time, grown: ease(grown) });
    root.updateMatrixWorld(true);
    const hot = p.charge > 0 && p.open;
    if (hot !== craft.hot) { craft.hot = hot; flash(root, hot, 'charged'); }
    const going = Math.hypot(p.vx, p.vz);
    // 배기, 먼지, 물살
    for (const e of craft.exhaust) {
      const at = e.getWorldPosition(v);
      if (name === 'jet') {
        const k = (0.75 + clamp(-p.vz / 40, -0.25, 0.5) + Math.random() * 0.15) * s * (1 - fall);
        fx.draw({ x: at.x, y: at.y, z: at.z + 2.6 * k, mode: 1, ax: 0, ay: 0, az: 1, size: 1.1 * s, stretch: 5.4 * k / s ** 1.5, frame: F.streak, color: '#c8f6ff', gain: 6 });
        fx.draw({ x: at.x, y: at.y, z: at.z + 2.4 * k, mode: 1, ax: 0, ay: 0, az: 1, size: 2.6 * s, stretch: 3 * k / s ** 1.5, frame: F.streak, color: '#2a9cff', gain: 2.4 });
        fx.draw({ x: at.x, y: at.y, z: at.z + 0.4, size: 3.4 * s, frame: F.glow, color: '#4ad0ff', gain: 1.4 });
      } else if (Math.random() < dt * (name === 'ship' ? 9 : 7 + going * 0.5)) fx.put({ x: at.x, y: at.y + 0.3, z: at.z, vx: R(-1, 1), vy: name === 'ship' ? 5 * s : 2.4, vz: 2.5 * s, life: name === 'ship' ? 2.4 : 1, size: 0.8 * s, grow: 2.3 * s, frame: F.smoke + Math.floor(R(0, 4)), color: '#2a2624', to: '#4c4540', alpha: 0.5, drag: 0.6 });
    }
    if (name === 'tank' && going > 3) fx.many(dt * going * 1.6, () => { const side = Math.random() < 0.5 ? -1 : 1; return { x: p.x + side * 2.8 * s + R(-0.6, 0.6), y: 0.5, z: p.z + R(-1, 5) * s, vx: R(-2, 2), vy: R(1, 3), vz: R(0, 4), life: R(0.8, 1.6), size: 1.5 * s, grow: 2.6 * s, frame: F.smoke + Math.floor(R(0, 4)), color: '#a87850', to: '#7c5a40', alpha: 0.36, drag: 1 }; });
    if (name === 'ship') {
      const [sx, cx] = [Math.sin(p.heading), -Math.cos(p.heading)];
      const k = (0.3 + going / 19) * s;
      fx.many(dt * 15 * k, () => { const side = Math.random() < 0.5 ? -1 : 1; const along = R(6, 13) * s; return { x: p.x + sx * along - cx * side * 2.3 * s, y: h + 0.5, z: p.z + cx * along + sx * side * 2.3 * s, vx: -cx * side * 5 - sx * 3, vy: R(2, 5) * k, vz: sx * side * 5 - cx * 3, life: 0.8, size: 2.1 * s, grow: 2, rise: -11, frame: F.spray, rot: R(-0.3, 0.3), color: '#d8ecf4', alpha: 0.5 }; });
      fx.many(dt * 17, () => ({ x: p.x - sx * 14 * s + R(-2, 2) * s, y: h * 0.5 + 0.5, z: p.z - cx * 14 * s + R(-2, 2), life: 2.6, size: 3.4 * s, grow: 2.6 * s, frame: F.foam, color: '#d8ecf4', alpha: 0.5, mode: 2 }));
    }
    if (name === 'jet') for (const side of [-1, 1]) { v.set(side * 6.9, 0, 3.6).applyMatrix4(craft.body.matrixWorld); if (Math.random() < dt * 60) fx.put({ x: v.x, y: v.y, z: v.z, vz: SCROLL * 0.9, life: 0.5, size: 0.34 * s, stretch: 7, mode: 1, ax: 0, ay: 0, az: 1, frame: F.streak, color: '#ffffff', alpha: 0.24 + Math.abs(p.vx) * 0.008, add: 1 }); }
    // 레이저
    if (p.beam) {
      const big = p.giant > 0;
      const end = v.set(p.beam.x, p.beam.y, p.beam.z).clone();
      const beams = craft.muzzles.laser.map(o => o.getWorldPosition(new T.Vector3()));
      for (const at of beams) {
        const d = end.clone().sub(at);
        let len = d.length();
        d.divideScalar(len || 1);
        if (big) len = 150;
        const w = (big ? 5.2 : 1.05) * (0.92 + Math.sin(time * 60) * 0.08);
        const mid = { x: at.x + d.x * len / 2, y: at.y + d.y * len / 2, z: at.z + d.z * len / 2, mode: 1, ax: d.x, ay: d.y, az: d.z, frame: F.bar };
        fx.draw({ ...mid, size: w * 2.6, stretch: len / (w * 2.6), color: '#1f9cff', gain: big ? 1.9 : 2.2 });
        fx.draw({ ...mid, size: w, stretch: len / w, color: '#d8fbff', gain: big ? 7 : 8 });
        fx.draw({ x: at.x, y: at.y, z: at.z, size: w * 5, frame: F.glow, color: '#59dcff', gain: 2.2 });
      }
      if (p.beam.hit) { fx.draw({ x: end.x, y: end.y, z: end.z + 1, size: (big ? 17 : 6) + Math.random() * 2, frame: F.flare, color: '#9ff0ff', gain: 4, rot: time * 3 }); fx.sparks(end.x, end.y, end.z, 1.4, 30, '#8be8ff'); if (Math.random() < dt * 20) fx.smoke(end.x, end.y, end.z, 1, 1.2, { color: '#6f7f88', alpha: 0.5 }); }
      if (big) shake(dt * 1.4);
    }
    // 꾹 누르는 동안 빛이 모인다
    if (hot) {
      const k = p.charge;
      fx.many(dt * (70 + k * 130), () => { const a = R(0, 6.28); const r = R(11, 20); const y = R(-2, 12); return { x: p.x + Math.cos(a) * r, y: p.y + y, z: p.z + Math.sin(a) * r, vx: -Math.cos(a) * r * 2.3, vy: -y * 2.1, vz: -Math.sin(a) * r * 2.3, life: 0.42, size: 0.34, stretch: 8, mode: 1, follow: 1, frame: F.streak, color: '#ffb04a', gain: 6, add: 1 }; });
      fx.draw({ x: p.x, y: p.y, z: p.z, size: 11 + k * 11 + Math.random() * 2, frame: F.glow, color: '#ff8a2a', gain: 0.7 + k * 1.7 });
      fx.draw({ x: p.x, y: p.y, z: p.z, size: 16, frame: F.dome, color: '#ffb45a', gain: 0.9 });
      shake(dt * (0.7 + k * 2.2));
    } else if (p.mercy > 0 && p.giant <= 0 && sim.state.time > 2) fx.draw({ x: p.x, y: p.y, z: p.z, size: 15, frame: F.dome, color: '#7fe6ff', gain: 0.55 + Math.sin(time * 16) * 0.3 });
    if (p.giant > 0 && Math.random() < dt * 30) fx.put({ x: p.x + R(-5, 5) * s, y: p.y + R(-2, 3) * s, z: p.z + R(-5, 5) * s, vy: R(3, 9), vz: sky ? 40 : 0, life: 0.8, size: 0.5, frame: F.glow, color: '#ffc24a', gain: 4, add: 1 });
    if (p.hp < p.max * 0.34 && p.giant <= 0 && !p.dead) { scorch -= dt; if (scorch < 0) { scorch = 0.07; fx.put({ x: p.x + R(-2, 2), y: p.y + 1, z: p.z + R(0, 3), vy: 5, vz: sky ? 34 : 2, life: 1.2, size: 1.8, grow: 3, frame: F.smoke + Math.floor(R(0, 4)), color: '#1b1716', to: '#37302c', alpha: 0.66 }); if (Math.random() < 0.4) fx.put({ x: p.x + R(-2, 2), y: p.y + 0.8, z: p.z + R(0, 3), vy: 4, vz: sky ? 30 : 0, life: 0.4, size: 2, frame: F.fire + Math.floor(R(0, 4)), gain: 1.8, add: 1 }); } }
    for (const k of sim.state.kits) { const y = (sky ? 0 : 2.4 + heightOf(k.x, k.z)) + Math.sin(time * 4) * 0.4; fx.draw({ x: k.x, y, z: k.z, size: 7, frame: F.glow, color: '#4dff5a', gain: 1.5 }); fx.draw({ x: k.x, y, z: k.z, size: 3.4, frame: F.ring, color: '#c8ffc0', gain: 3, rot: 0 }); fx.draw({ x: k.x, y, z: k.z, size: 0.9, stretch: 2.8, frame: F.glow, color: '#eaffe6', gain: 6 }); fx.draw({ x: k.x, y, z: k.z, size: 0.9, stretch: 2.8, rot: Math.PI / 2, frame: F.glow, color: '#eaffe6', gain: 6 }); }
  }
  function moveCamera(sim, dt) {
    const p = sim.player;
    const c = CAM[name];
    const grow = 1 + (p.size - 1) * 0.52;  // 덜 물러나야 거대해 보인다
    const wide = clamp(camera.aspect / 2.1, 0.7, 1);          // 화면이 좁으면 조금 물러난다
    const foe = sim.state.boss && sim.state.boss.phase !== 'enter' || sim.state.boss?.t > 1 ? 1 : 0;
    duel += (foe - duel) * Math.min(1, dt * 1.2);           // 대장이 나오면 천천히 물러나 올려다본다
    const fight = 1 + duel * (where === 'city' ? 0.34 : 0.2);
    cine = Math.max(0, cine - dt / 1.5);
    const orbit = ease(clamp(cine * 1.5, 0, 1));
    const back = c.back * grow * fight / wide;
    const fx0 = p.x * c.follow;
    const pz = sky ? p.z * 0.5 : p.z;
    v.set(fx0 - orbit * back * 0.62, c.up * grow * fight * (1 - orbit * 0.52), pz + back * (1 - orbit * 0.2));
    const k = snap ? 1 : 1 - Math.exp(-dt * 5.5);
    camAt.lerp(v, k);
    v.set(lerp(fx0 + p.vx * 0.06, p.x, orbit), lerp(c.look * grow + duel * (where === 'city' ? 5 : 3), p.y + 2, orbit), lerp(pz - c.ahead * grow ** 0.5, p.z, orbit));
    lookAt.lerp(v, snap ? 1 : 1 - Math.exp(-dt * 7));
    snap = false;
    trauma = Math.max(0, trauma - dt * 1.5);
    const t2 = trauma * trauma * 1.5 * grow ** 0.6;
    camera.position.set(camAt.x + Math.sin(time * 61) * t2, camAt.y + Math.sin(time * 73 + 2) * t2, camAt.z + Math.sin(time * 47) * t2 * 0.6);
    camera.up.set(Math.sin(time * 53) * t2 * 0.014, 1, 0);
    camera.lookAt(lookAt);
    camera.fov = 46 + (sky ? clamp(-p.vz * 0.16, -3, 5) : 0) + orbit * 6;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function update(sim, dt, real, input) {
    time += dt;
    crush -= dt;
    const p = sim.player;
    drawCraft(sim, dt, input);
    drawFoes(sim, dt);
    drawBoss(sim, dt);
    drawShots(sim, dt);
    drawZones(sim);
    world.update(dt, p, fx, p.size, (x, z) => { audio.play.crunch(); shake(0.08); fx.sparks(x, 1, z, 10, 16, '#ffb45a', 0.1); fx.puffs(x, 1, z, 1.6, '#a07a5a'); debris.burst(x, 0.6, z, 5, 8, 0.5); }, api);
    debris.update(dt, world.floor === null ? null : 0.12, sky ? SCROLL : 0, fx);
    fx.update(dt, sky ? SCROLL * 0.55 : 0);
    fx.flush();
    moveCamera(sim, real);
    hurt = Math.max(0, hurt - real * 3);
    glowHurt = Math.max(0, glowHurt - real * 2.2);
    white = Math.max(0, white - real * 2.4);
    const low = !p.dead && p.giant <= 0 && p.hp < p.max / 3 ? 0.34 + Math.sin(time * 7) * 0.16 : 0;
    grade.hurt.value = Math.max(glowHurt, low);
    grade.flash.value.setRGB(white ** 2, white ** 2 * 0.86, white ** 2 * 0.62);
    grade.split.value = trauma * 0.9 + (p.charge > 0 ? p.charge * 1.6 : 0);
    grade.zoom.value = Math.max(p.charge * 0.5 * (p.open ? 1 : 0), cine > 0.5 ? (cine - 0.5) * 1.3 : 0);
  }
  function addBoss(kind) { const model = makeBoss(kind); boss = { model, root: model.root, on: false, dead: {} }; scene.add(boss.root); boss.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); }
  // 처음 나올 때 멈칫하지 않도록 쓸 것을 미리 만들어 둔다
  function warm(kinds, bossKind) {
    addBoss(bossKind);
    const list = kinds.map(k => { const w = makeFoe(k); scene.add(w.root); (pool[k] ||= []).push(w); return w; });
    craft.extra.visible = true;
    stage.renderer.compile(scene, camera);
    craft.extra.visible = false;
    for (const w of list) w.root.visible = false;
    boss.root.visible = false;
  }
  function close() {
    for (const w of foes.values()) scene.remove(w.root);
    for (const l of Object.values(pool)) for (const w of l) scene.remove(w.root);
    scene.remove(debris.mesh, rockets, craft.root);
    for (const o of [debris.mesh, rockets]) { o.geometry.dispose(); o.dispose(); }
    if (boss) { scene.remove(boss.root); boss.root.traverse(o => o.isMesh && o.geometry.dispose()); }
    flash(craft.root, false);
    craft.hot = false;
    craft.extra.visible = false;
    craft.body.rotation.set(0, 0, 0);
    fx.clear();
    Object.assign(grade, {});
    grade.hurt.value = grade.split.value = grade.zoom.value = 0;
    grade.flash.value.setRGB(0, 0, 0);
    world.hemi.intensity = world.look.hemi[2];
  }
  return { on, update, warm, close, shake, get boss() { return boss; }, get foes() { return foes; } };
}
