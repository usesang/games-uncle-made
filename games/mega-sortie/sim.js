// 놀이 규칙. 화면을 모르므로 노드에서도 돌아간다.
// x는 오른쪽, z는 앞으로 갈수록 작아진다. y는 높이. 전투기의 z는 화면 안의 자리이고 풍경만 흐른다.

export const DT = 1 / 60;
export const RULE = {
  start: 0.65,       // 처음에 차 있는 업그레이드 에너지. 첫 무리를 다 부수면 가득 차서 장치가 열린다
  fill: 0.7,         // 적을 부술 때 차는 에너지의 배율
  danger: 1 / 3,     // 체력이 이 아래로 떨어지면 비상 전력이 장치를 바로 연다. 한 판에 한 번
  floor: 0.2,        // 위험해지는 순간 장치를 쓸 수 있으면 체력이 이보다 더 깎이지 않는다
  mercy: 2.6,        // 그 뒤 다치지 않는 시간
  hold: 1.5,         // 꾹 눌러야 하는 시간
  giant: 15,         // 거대해져 있는 시간
  grow: 1.1,         // 커지는 데 걸리는 시간
  heal: 0.5,         // 변신하면 차는 체력
  armor: 0.22,       // 거대할 때 받는 피해의 배율
  rest: 2.4,         // 다음 무리가 오기까지
};

// speed 빠르기, limit 좌우로 갈 수 있는 거리, big 거대해졌을 때의 배율
export const CRAFT = {
  tank: {
    name: '거대 탱크', field: 'city', hp: 1450, speed: 17, accel: 4, turn: 3, limit: 32, radius: 4.2, y: 3.4, big: 2.3,
    arms: { cannon: { gap: 0.92, shots: 1, damage: 105, splash: 9, speed: 165 } },
    giant: {
      cannon: { gap: 0.72, shots: 3, damage: 125, splash: 15, speed: 190 },
      missile: { gap: 2, shots: 8, damage: 75, splash: 8, speed: 70 },
    },
  },
  ship: {
    name: '거대 배', field: 'sea', hp: 1050, speed: 19, accel: 1.9, turn: 1.25, limit: 52, radius: 6, y: 4.5, big: 2.1,
    arms: {
      cannon: { gap: 1.25, shots: 4, damage: 27, splash: 6, speed: 150 },
      missile: { gap: 3.6, shots: 6, damage: 42, splash: 6, speed: 62 },
    },
    giant: {
      cannon: { gap: 0.9, shots: 6, damage: 60, splash: 12, speed: 170 },
      missile: { gap: 1.9, shots: 18, damage: 52, splash: 8, speed: 74 },
    },
  },
  jet: {
    name: '대형 전투기', field: 'sky', hp: 680, speed: 34, accel: 5, turn: 9, limit: 40, radius: 3.6, y: 0, big: 2.2,
    arms: {
      laser: { rate: 78, width: 0, heat: 4.2, cool: 2.6 },
      cannon: { gap: 0.115, shots: 2, damage: 5.2, splash: 0, speed: 230 },
      missile: { gap: 3.2, shots: 4, damage: 48, splash: 6, speed: 90 },
    },
    giant: {
      laser: { rate: 330, width: 7, heat: 0, cool: 1 },
      cannon: { gap: 0.1, shots: 4, damage: 11, splash: 4, speed: 250 },
      missile: { gap: 1.7, shots: 12, damage: 60, splash: 8, speed: 100 },
    },
  },
};

// range 머무는 거리, gap 쏘는 사이, shots 한 번에 쏘는 수, energy 부수면 차는 에너지
export const FOES = {
  rover: { hp: 100, speed: 15, range: [34, 54], y: 2.4, r: 4, gap: 3.1, shots: 1, damage: 52, bullet: 'shell', speedB: 42, energy: 0.05 },
  heavy: { hp: 330, speed: 10, range: [46, 60], y: 3.6, r: 5.4, gap: 3.6, shots: 3, damage: 44, bullet: 'shell', speedB: 46, energy: 0.13 },
  drone: { hp: 45, speed: 26, range: [28, 44], y: 11, r: 3.2, gap: 2.7, shots: 1, damage: 30, bullet: 'bolt', speedB: 50, sway: 20, energy: 0.035 },
  turret: { hp: 210, speed: 0, range: [70, 84], y: 5.6, r: 4.2, gap: 2.9, shots: 2, damage: 42, bullet: 'shell', speedB: 50, energy: 0.09 },

  boat: { hp: 62, speed: 30, range: [42, 70], y: 2, r: 4.2, gap: 2.8, shots: 2, damage: 24, bullet: 'bolt', speedB: 52, sway: 30, energy: 0.04 },
  sub: { hp: 190, speed: 18, range: [54, 74], y: 2, r: 5.6, gap: 2.5, shots: 1, damage: 72, bullet: 'torpedo', speedB: 25, dive: [2.6, 6.4], energy: 0.1 },
  copter: { hp: 90, speed: 20, range: [46, 62], y: 15, r: 4.2, gap: 3.3, shots: 2, damage: 32, bullet: 'rocket', speedB: 44, sway: 16, energy: 0.06 },
  frigate: { hp: 400, speed: 12, range: [72, 88], y: 4.5, r: 8.5, gap: 3.4, shots: 4, damage: 34, bullet: 'shell', speedB: 50, energy: 0.16 },

  wing: { hp: 48, speed: 38, range: [42, 66], y: 0, r: 3.8, gap: 2.6, shots: 1, damage: 30, bullet: 'bolt', speedB: 62, sway: 24, dash: 9, energy: 0.035 },
  mine: { hp: 60, speed: 12, range: [0, 0], y: 0, r: 3.6, gap: 0, shots: 0, damage: 105, seek: true, energy: 0.045 },
  gunship: { hp: 330, speed: 18, range: [60, 78], y: 2, r: 6, gap: 3, shots: 5, damage: 30, bullet: 'orb', speedB: 44, sway: 12, energy: 0.14 },
};

// 대장은 둘레의 부품을 먼저 부수면 가운데 심장이 열린다
export const BOSSES = {
  walker: {
    name: '보행 요새 타이탄', range: 64, speed: 15, attacks: ['barrage', 'volley', 'beam', 'call'], call: ['drone', 3], gap: [3.1, 2.3],
    parts: [
      { id: 'armL', x: -15, y: 19, z: 5, r: 5.5, hp: 1300 }, { id: 'armR', x: 15, y: 19, z: 5, r: 5.5, hp: 1300 },
      { id: 'core', x: 0, y: 17, z: 9, r: 7, hp: 3800, core: true },
    ],
  },
  kraken: {
    name: '기계 문어 크라켄', range: 68, speed: 20, attacks: ['slam', 'volley', 'barrage', 'slam', 'beam'], gap: [3, 2.2],
    parts: [
      { id: 'legA', x: -30, y: 11, z: 10, r: 5, hp: 720 }, { id: 'legB', x: -15, y: 13, z: 17, r: 5, hp: 720 },
      { id: 'legC', x: 15, y: 13, z: 17, r: 5, hp: 720 }, { id: 'legD', x: 30, y: 11, z: 10, r: 5, hp: 720 },
      { id: 'core', x: 0, y: 7, z: 6, r: 7, hp: 3600, core: true },
    ],
  },
  carrier: {
    name: '공중 항모 레비아탄', range: 78, speed: 24, attacks: ['volley', 'beam', 'call', 'barrage', 'beam'], call: ['wing', 4], gap: [2.9, 2.1],
    parts: [
      { id: 'gunL', x: -25, y: 3, z: 12, r: 5.5, hp: 1000 }, { id: 'gunR', x: 25, y: 3, z: 12, r: 5.5, hp: 1000 },
      { id: 'engL', x: -12, y: -3, z: 16, r: 5, hp: 850 }, { id: 'engR', x: 12, y: -3, z: 16, r: 5, hp: 850 },
      { id: 'core', x: 0, y: -1, z: 20, r: 7, hp: 3900, core: true },
    ],
  },
};

// 무리는 [종류, 몇 대, 처음 나오는 때, 나오는 사이]의 묶음이다
export const FIELDS = {
  city: {
    name: '노을 진 도시', boss: 'walker',
    waves: [
      [['rover', 8, 0, 2.5], ['drone', 5, 6, 3]],
      [['rover', 9, 0, 2.5], ['drone', 8, 3, 2.3], ['turret', 2, 6, 9]],
      [['heavy', 3, 0, 8], ['rover', 9, 2, 2.5], ['drone', 8, 6, 2.2]],
      [['turret', 2, 0, 10], ['heavy', 4, 2, 6.5], ['rover', 11, 3, 2.3], ['drone', 10, 5, 2.1]],
    ],
  },
  sea: {
    name: '번개 치는 바다', boss: 'kraken',
    waves: [
      [['boat', 10, 0, 2], ['copter', 3, 7, 4]],
      [['boat', 11, 0, 2], ['sub', 2, 3, 8], ['copter', 4, 6, 4]],
      [['frigate', 2, 0, 11], ['boat', 11, 2, 2], ['copter', 5, 4, 3.6], ['sub', 2, 8, 8]],
      [['frigate', 3, 0, 8], ['sub', 3, 2, 7], ['boat', 13, 3, 1.8], ['copter', 7, 5, 3]],
    ],
  },
  sky: {
    name: '해 뜨는 구름 위', boss: 'carrier',
    waves: [
      [['wing', 5, 0, 0.5], ['wing', 5, 9, 0.5], ['wing', 5, 18, 0.5]],
      [['wing', 5, 0, 0.5], ['mine', 8, 4, 2.2], ['wing', 5, 9, 0.5], ['wing', 5, 18, 0.5]],
      [['gunship', 2, 0, 12], ['wing', 5, 3, 0.5], ['mine', 8, 7, 2], ['wing', 5, 12, 0.5], ['wing', 5, 21, 0.5]],
      [['gunship', 3, 0, 9], ['wing', 5, 2, 0.5], ['mine', 11, 5, 1.9], ['wing', 5, 11, 0.5], ['wing', 5, 18, 0.5], ['wing', 5, 25, 0.5]],
    ],
  },
};

// hurt 받는 피해, hp 적의 체력, gap 적이 쏘는 사이
export const LEVELS = {
  easy: { name: '쉬움', hurt: 1, hp: 0.8, gap: 1.15, auto: true },
  normal: { name: '보통', hurt: 1, hp: 1, gap: 1, auto: false },
  hard: { name: '어려움', hurt: 1.4, hp: 1.25, gap: 0.8, auto: false },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function dice(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function create({ craft = 'tank', level = 'normal', seed = Math.random() * 4294967296 } = {}) {
  const spec = CRAFT[craft];
  const field = FIELDS[spec.field];
  const diff = LEVELS[level];
  const random = dice(seed);
  const between = (a, b) => a + (b - a) * random();
  const sky = craft === 'jet';
  const player = {
    x: 0, y: spec.y, z: 0, vx: 0, vz: 0, heading: 0, aim: 0, pitch: 0, hp: spec.hp, max: spec.hp, size: 1,
    energy: RULE.start, spare: true, charge: 0, open: false, alert: false, giant: 0, mercy: 1.5, hurt: 0, heat: 0, hot: false, lasing: false, beam: null,
    cool: {}, target: null, dead: false,
  };
  const state = { time: 0, wave: -1, waves: field.waves.length, rest: 1.6, phase: 'rest', foes: [], boss: null, shots: [], bullets: [], zones: [], kits: [], kills: 0, used: 0, over: false, won: false, front: 0 };
  const queue = [];
  let events = [];
  let serial = 0;
  const emit = (type, more) => { events.push({ type, ...more }); };
  const arms = () => (player.giant > 0 ? spec.giant : spec.arms);
  const radius = () => spec.radius * lerp(1, player.size, 0.75);

  // ── 겨눌 수 있는 것 ─────────────────────────────────────
  function targets() {
    const list = state.foes.filter(f => !f.under && f.z < player.z + 14);
    const boss = state.boss;
    if (boss && boss.phase !== 'enter' && boss.phase !== 'dying') {
      const guards = boss.parts.filter(p => !p.core && p.hp > 0);
      list.push(...(guards.length ? guards : boss.parts.filter(p => p.core && p.hp > 0)));
    }
    return list;
  }
  const alive = t => t && t.hp > 0 && !t.under;
  function choose(list) {
    let best = null;
    let low = Infinity;
    for (const t of list) {
      const dx = t.x - player.x;
      const dz = t.z - player.z;
      const far = Math.hypot(dx, dz);
      const score = far + Math.abs(dx) * 0.5 + (dz > 0 ? 45 : 0) + (t === player.target ? -9 : 0) + (t.kind === 'mine' ? -18 : 0);
      if (score < low) { low = score; best = t; }
    }
    return best;
  }

  // ── 피해 ───────────────────────────────────────────────
  function hurt(amount, x, z, heavy) {
    const p = player;
    if (p.dead || state.over) return;
    if (p.mercy > 0 || (p.charge > 0 && p.open)) { emit('guard', { x, z }); return; }
    const lost = amount * diff.hurt * (p.giant > 0 ? RULE.armor : 1);
    const before = p.hp;
    p.hp -= lost;
    p.hurt = 0.35;
    const line = p.max * RULE.danger;
    if (p.hp < line && before >= line && (p.energy >= 1 || p.spare) && p.giant <= 0) {
      p.hp = Math.max(p.hp, p.max * RULE.floor);
      p.mercy = RULE.mercy;
    }
    emit('hurt', { amount: lost, x, z, heavy: !!heavy });
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      state.over = true;
      emit('dead', { x: p.x, y: p.y, z: p.z });
    }
  }
  function charge(amount) {
    const p = player;
    if (p.giant > 0 || p.energy >= 1) return;
    p.energy = Math.min(1, p.energy + amount * RULE.fill);
  }
  function strike(t, damage, x = t.x, y = t.y, z = t.z) {
    if (!alive(t)) return;
    t.hp -= damage;
    t.flash = 0.1;
    if (t.part) charge(damage / 3200);
    if (t.hp > 0) return;
    t.hp = 0;
    if (t.part) {
      emit('part', { id: t.id, x: t.x, y: t.y, z: t.z, core: !!t.core });
      const boss = state.boss;
      if (t.core) {
        boss.phase = 'dying';
        boss.t = 0;
        state.bullets.length = 0;
        state.zones.length = 0;
        for (const f of state.foes) { f.hp = 0; emit('kill', { id: f.id, kind: f.kind, x: f.x, y: f.y, z: f.z }); }
        state.foes.length = 0;
        emit('bossdown', { x: boss.x, y: t.y, z: boss.z });
      } else if (!boss.parts.some(p => !p.core && p.hp > 0)) { boss.phase = 'open'; boss.wait = 2.2; emit('open', { x: boss.x, z: boss.z }); }
      return;
    }
    state.kills++;
    charge(t.spec.energy);
    emit('kill', { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z });
    if (state.kills % 7 === 0) state.kits.push({ id: ++serial, x: clamp(t.x, -spec.limit, spec.limit), y: sky ? 0 : 2, z: t.z, t: 0 });
  }
  function burst(x, y, z, splash, damage, skip) {
    if (!splash) return;
    for (const t of targets()) {
      if (t === skip) continue;
      const far = Math.hypot(t.x - x, (t.y - y) * 0.6, t.z - z) - t.r;
      if (far < splash) strike(t, damage * (far < splash * 0.5 ? 0.7 : 0.4));
    }
  }

  // ── 쏘기 ───────────────────────────────────────────────
  function shoot(name, gun) {
    const p = player;
    const list = targets();
    const scale = p.size;
    const aim = p.target;
    if (name === 'missile') {
      const order = [...list].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      for (let i = 0; i < gun.shots; i++) {
        const side = i % 2 ? 1 : -1;
        const spread = (Math.floor(i / 2) + 1) / (gun.shots / 2);
        state.shots.push({
          id: ++serial, kind: 'missile', slot: i, x: p.x + side * 1.5 * scale, y: p.y + 2.4 * scale, z: p.z,
          vx: side * (sky ? 20 : 10) * spread * scale ** 0.5 + p.vx * 0.4, vy: sky ? -9 - 6 * spread : 30 + 12 * spread, vz: sky ? -26 : 4 - 8 * spread, speed: gun.speed,
          damage: gun.damage, splash: gun.splash, target: order.length ? order[i % order.length] : null, t: -0.045 * i, life: 5, big: p.giant > 0,
        });
      }
    } else {
      const far = aim ? Math.hypot(aim.x - p.x, aim.z - p.z) : 80;
      for (let i = 0; i < gun.shots; i++) {
        const off = (i - (gun.shots - 1) / 2);
        const sx = p.x + Math.sin(p.aim) * 5 * scale + Math.cos(p.aim) * off * 1.4 * scale;
        const sz = p.z - Math.cos(p.aim) * 5 * scale + Math.sin(p.aim) * off * 1.4 * scale;
        const sy = p.y + (sky ? 0 : 1.4 * scale);
        const time = far / gun.speed;
        let tx = p.x + Math.sin(p.aim) * 110;
        let ty = sky ? 0 : 1;
        let tz = p.z - Math.cos(p.aim) * 110;
        if (aim) { tx = aim.x + (aim.vx || 0) * time; ty = aim.y; tz = aim.z + (aim.vz || 0) * time; }
        if (aim && gun.shots > 1 && !sky) { tx += off * aim.r * 0.5; }
        const d = Math.hypot(tx - sx, ty - sy, tz - sz) || 1;
        state.shots.push({
          id: ++serial, kind: name, slot: i, x: sx, y: sy, z: sz, vx: (tx - sx) / d * gun.speed, vy: (ty - sy) / d * gun.speed, vz: (tz - sz) / d * gun.speed, speed: gun.speed,
          damage: gun.damage, splash: gun.splash, target: aim, t: 0, life: 1.1, big: p.giant > 0,
        });
      }
    }
    emit('fire', { weapon: name, giant: p.giant > 0, shots: gun.shots });
  }
  function laser(gun, dt, pressed) {
    const p = player;
    if (gun.heat) {
      if (p.hot && p.heat < 0.3) p.hot = false;
      p.heat = clamp(p.heat + (pressed && !p.hot ? dt / gun.heat : -dt / gun.cool), 0, 1);
      if (p.heat >= 1 && !p.hot) { p.hot = true; emit('overheat', {}); }
    } else p.heat = Math.max(0, p.heat - dt / gun.cool);
    const on = pressed && !(gun.heat && p.hot);
    if (on !== p.lasing) { p.lasing = on; emit('laser', { on, giant: p.giant > 0 }); }
    p.beam = null;
    if (!on) return;
    const aim = p.target;
    const end = aim ? { x: aim.x, y: aim.y, z: aim.z } : { x: p.x, y: 0, z: p.z - 120 };
    p.beam = { ...end, hit: !!aim };
    if (!gun.width) { if (aim) strike(aim, gun.rate * dt); return; }
    // 굵은 레이저는 지나가는 길의 적을 모두 태운다
    const dx = end.x - p.x;
    const dz = end.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    for (const t of targets()) {
      const along = ((t.x - p.x) * dx + (t.z - p.z) * dz) / d;
      const off = Math.abs((t.x - p.x) * dz - (t.z - p.z) * dx) / d;
      if (along > 0 && off < gun.width + t.r) strike(t, gun.rate * dt * (t === aim ? 1 : 0.6));
    }
  }

  // ── 적 ─────────────────────────────────────────────────
  function spawn(kind, order = 0) {
    const s = FOES[kind];
    const side = random() < 0.5 ? -1 : 1;
    const flank = kind === 'boat' || kind === 'copter';
    const f = {
      id: ++serial, kind, spec: s, hp: s.hp * diff.hp, max: s.hp * diff.hp, r: s.r, y: s.y, t: 0, flash: 0, vx: 0, vz: 0, heading: Math.PI,
      ox: between(-0.85, 0.85) * spec.limit, range: between(...s.range), phase: between(0, 6.28), wait: s.gap * between(0.6, 1.2) + 0.8, left: 0, under: false,
      x: 0, z: 0, dash: s.dash ? s.dash + order * 0.25 + between(0, 2) : 0, order,
    };
    if (kind === 'wing') { const slot = order % 5; const rank = Math.ceil(slot / 2) * (slot % 2 ? -1 : 1); f.form = rank; f.ox = rank * 9; f.phase = 0; f.range = 56 + Math.abs(rank) * 6; }
    f.x = flank ? player.x + side * 95 : clamp(f.ox * 1.1, -spec.limit, spec.limit);
    f.z = player.z - (flank ? f.range + 30 : kind === 'turret' ? f.range + 16 : 135);
    if (kind === 'turret') f.x = side * between(0.72, 0.98) * spec.limit;
    if (kind === 'mine') { f.x = player.x + between(-26, 26); f.z = player.z - 110; }
    if (s.dive) { f.under = true; f.cycle = 0; f.x = f.ox; f.z = player.z - f.range; }
    state.foes.push(f);
    emit('spawn', { id: f.id, kind });
  }
  function shootAt(f, kind, damage, speed, spread = 0, from = f) {
    const dx = player.x - from.x + between(-1, 1) * 2.2;
    const dz = player.z - from.z + between(-1, 1) * 2.2;
    const angle = Math.atan2(dx, dz) + spread;
    const d = Math.hypot(dx, dz) || 1;
    const time = d / speed;
    state.bullets.push({ id: ++serial, kind, x: from.x, y: from.y, z: from.z, vx: Math.sin(angle) * speed, vy: ((kind === 'torpedo' ? 0.2 : player.y) - from.y) / time, vz: Math.cos(angle) * speed, speed, damage, t: 0, life: time + 1.6, r: kind === 'orb' ? 1.5 : 1.1 });
  }
  function moveFoe(f, dt) {
    const s = f.spec;
    const p = player;
    f.t += dt;
    f.flash = Math.max(0, f.flash - dt);
    let tx = f.ox;
    let tz = p.z - f.range;
    if (s.sway) { tx = (kindWing(f) ? 0 : p.x * 0.5) + f.ox * (kindWing(f) ? 1 : 0.7) + Math.sin(f.t * 0.9 + f.phase) * s.sway; tz += Math.cos(f.t * 0.7 + f.phase) * 8; }
    if (s.seek) { tx = p.x; tz = p.z; }
    if (s.dash && f.t > f.dash) { // 플레이어 옆을 스쳐 지나갔다가 다시 앞에서 온다
      tx = f.x + (f.x - p.x > 0 ? 6 : -6);
      tz = p.z + 60;
      if (f.z > p.z + 34) { f.z = p.z - 140; f.x = f.ox; f.dash = f.t + s.dash + 3; }
    }
    if (s.dive) {
      f.cycle += dt;
      if (f.under && f.cycle > s.dive[0]) { f.under = false; f.cycle = 0; f.wait = 1.1; emit('surface', { id: f.id, x: f.x, z: f.z }); }
      else if (!f.under && f.cycle > s.dive[1]) { f.under = true; f.cycle = 0; f.ox = between(-0.85, 0.85) * spec.limit; f.range = between(...s.range); emit('dive', { id: f.id, x: f.x, z: f.z }); }
    }
    if (s.speed) {
      const dx = tx - f.x;
      const dz = tz - f.z;
      const d = Math.hypot(dx, dz);
      const fast = s.speed * (f.z > p.z - 12 && !s.seek && !s.dash ? 2 : d > 50 ? 2.1 : 1) * (s.dive && !f.under ? 0.25 : 1);
      const go = Math.min(fast, d * 1.5);
      const k = Math.min(1, dt * 3);
      f.vx += ((d ? dx / d : 0) * go - f.vx) * k;
      f.vz += ((d ? dz / d : 0) * go - f.vz) * k;
      for (const o of state.foes) { // 서로 겹치지 않게 밀어 낸다
        if (o === f || s.seek) continue;
        const ex = f.x - o.x;
        const ez = f.z - o.z;
        const near = (f.r + o.r) * 1.25;
        const e = Math.hypot(ex, ez);
        if (e < near && Math.abs(f.y - o.y) < 6) { f.vx += (e ? ex / e : 1) * 30 * dt; f.vz += (e ? ez / e : 0) * 30 * dt; }
      }
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      const facing = Math.atan2(p.x - f.x, p.z - f.z);
      const moving = Math.hypot(f.vx, f.vz) > 3 ? Math.atan2(f.vx, f.vz) : facing;
      const want = s.y > 5 || sky || f.kind === 'heavy' ? (s.dash && f.t > f.dash ? moving : facing) : moving;
      f.heading += wrap(want - f.heading) * Math.min(1, dt * 3);
    }
    f.face = Math.atan2(p.x - f.x, p.z - f.z);
    // 부딪침
    const gap = Math.hypot(f.x - p.x, f.z - p.z) - f.r - radius();
    if (gap < 0 && !f.under && (sky || f.y < 8 * p.size)) {
      if (p.giant > 0) { strike(f, 900 * dt + (f.max < 250 ? 999 : 0)); emit('crush', { x: f.x, y: f.y, z: f.z }); } else if (s.seek) { f.hp = 0; charge(s.energy); emit('kill', { id: f.id, kind: f.kind, x: f.x, y: f.y, z: f.z }); hurt(s.damage, f.x, f.z, true); } else {
        strike(f, 70 * dt);
        const e = Math.hypot(f.x - p.x, f.z - p.z) || 1;
        f.x += (f.x - p.x) / e * 20 * dt;
        f.z += (f.z - p.z) / e * 20 * dt;
      }
    }
    if (f.hp <= 0) return;
    // 쏘기
    if (!s.shots || f.under || (s.dash && f.t > f.dash) || f.z > p.z - 8 || p.z - f.z > 105) return;
    f.wait -= dt;
    if (f.wait <= 0) { f.left = s.shots; f.wait = s.gap * diff.gap * between(0.85, 1.2); f.next = 0; }
    if (f.left > 0) {
      f.next -= dt;
      if (f.next <= 0) {
        f.next = 0.16;
        f.left--;
        const fan = f.kind === 'gunship' ? (f.left - 2) * 0.13 : f.kind === 'frigate' ? (f.left - 1.5) * 0.07 : 0;
        shootAt(f, s.bullet, s.damage, s.speedB, fan);
        emit('foefire', { id: f.id, kind: s.bullet, x: f.x, y: f.y, z: f.z });
      }
    }
  }
  const kindWing = f => f.kind === 'wing';

  // ── 대장 ───────────────────────────────────────────────
  function callBoss() {
    const kind = field.boss;
    const s = BOSSES[kind];
    state.boss = {
      kind, name: s.name, spec: s, x: 0, y: 0, z: player.z - 170, vx: 0, heading: 0, phase: 'enter', t: 0, wait: 1.2, turn: 0, act: null,
      parts: s.parts.map(q => ({ ...q, part: true, kind: 'part', hp: q.hp * diff.hp, max: q.hp * diff.hp, ox: q.x, oy: q.y, oz: q.z, flash: 0, vx: 0, vz: 0 })),
    };
    emit('boss', { kind, name: s.name });
  }
  const zone = z => { state.zones.push({ id: ++serial, t: 0, hit: 0, ...z }); };
  function attack(boss) {
    const s = boss.spec;
    const open = boss.phase === 'open';
    const name = s.attacks[boss.turn++ % s.attacks.length];
    const p = player;
    boss.act = { name, t: 0 };
    emit('attack', { name, x: boss.x, z: boss.z });
    if (name === 'barrage') {
      const n = open ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const at = i === 0 ? [0, 0] : [between(-26, 26), between(-16, 13)];
        zone({ kind: 'circle', x: clamp(p.x + at[0] + p.vx * 0.5, -spec.limit - 6, spec.limit + 6), z: p.z + at[1] + p.vz * 0.5, r: 7.5, delay: 1.35 + i * 0.16, damage: 88 });
      }
    } else if (name === 'beam') {
      const n = open ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const to = p.x + (i === 0 ? 0 : (i === 1 ? 1 : -1) * 21);
        zone({ kind: 'lane', from: 'core', x: boss.x, z: boss.z + 8, angle: Math.atan2(to - boss.x, p.z - boss.z - 8), w: 4, len: 130, delay: 1.5 + i * 0.35, hold: 0.9, damage: 120 });
      }
    } else if (name === 'slam') {
      const legs = boss.parts.filter(q => !q.core && q.hp > 0);
      const one = legs.length ? legs[Math.floor(random() * legs.length)] : boss.parts.at(-1);
      zone({ kind: 'lane', from: one.id, slam: true, x: one.x, z: one.z, angle: Math.atan2(p.x - one.x, p.z - one.z), w: 7, len: 85, delay: 1.45, hold: 0.25, damage: 125 });
      boss.act.id = one.id;
    } else if (name === 'volley') {
      const guns = boss.parts.filter(q => !q.core && q.hp > 0);
      const from = guns.length ? guns : boss.parts.filter(q => q.core);
      for (const g of from) for (let i = -2; i <= 2; i++) if (guns.length < 3 || i % 2 === 0) shootAt(g, 'orb', 40, 40, i * 0.17, g);
    } else if (name === 'call') {
      const [kind, count] = s.call;
      if (state.foes.length < 6) for (let i = 0; i < count; i++) queue.push({ kind, at: state.time + i * 0.4, order: i });
    }
  }
  function moveBoss(dt) {
    const boss = state.boss;
    const s = boss.spec;
    const p = player;
    boss.t += dt;
    if (boss.act) { boss.act.t += dt; if (boss.act.t > 3) boss.act = null; }
    if (boss.phase === 'dying') {
      if (boss.t > 3.4) { state.over = true; state.won = true; emit('win', {}); }
    } else {
      const want = p.z - s.range;
      const speed = boss.phase === 'enter' ? 46 : s.speed + 10;
      boss.z += clamp(want - boss.z, -speed * dt, speed * dt);
      const tx = clamp(p.x * 0.5 + Math.sin(boss.t * 0.45) * 13, -24, 24);
      const nx = boss.x + clamp(tx - boss.x, -7 * dt, 7 * dt);
      boss.vx = (nx - boss.x) / dt;
      boss.x = nx;
      if (boss.phase === 'enter' && boss.t > 3.2 && Math.abs(boss.z - want) < 4) { boss.phase = 'guard'; emit('ready', {}); }
    }
    for (const q of boss.parts) { q.x = boss.x + q.ox; q.y = q.oy + (sky ? 4 : 0); q.z = boss.z + q.oz; q.vx = boss.vx; q.vz = 0; q.flash = Math.max(0, q.flash - dt); }
    if (boss.phase === 'guard' || boss.phase === 'open') {
      boss.wait -= dt;
      if (boss.wait <= 0) { attack(boss); boss.wait = s.gap[boss.phase === 'open' ? 1 : 0] * diff.gap + 0.6; }
    }
  }

  // ── 한 걸음 ────────────────────────────────────────────
  function movePlayer(input, dt) {
    const p = player;
    let ix = input.x || 0;
    let iz = input.z || 0;
    const m = Math.hypot(ix, iz);
    if (m > 1) { ix /= m; iz /= m; }
    const k = Math.min(1, dt * spec.accel);
    const quick = p.giant > 0 ? 1.15 : 1;
    p.vx += (ix * spec.speed * quick - p.vx) * k;
    p.vz += (iz * spec.speed * (sky ? 0.7 : 1) * quick - p.vz) * k;
    const ox = p.x;
    p.x = clamp(p.x + p.vx * dt, -spec.limit, spec.limit);
    if (p.x !== ox + p.vx * dt) p.vx *= 0.8;
    p.z += p.vz * dt;
    if (sky) p.z = clamp(p.z, -24, 12);
    else {
      state.front = Math.min(state.front, p.z);
      p.z = Math.min(p.z, state.front + 34);
      if (state.boss) p.z = Math.max(p.z, state.boss.z + 36);
    }
    if (sky) p.heading = 0;
    else if (Math.hypot(p.vx, p.vz) > 1.5 && m > 0.15) {
      let to = Math.atan2(p.vx, -p.vz);
      if (Math.abs(to) > 1.95) to = wrap(to + Math.PI); // 뒤로 갈 때는 앞을 본 채로 물러난다
      p.heading += clamp(wrap(to - p.heading), -spec.turn * dt, spec.turn * dt);
    }
  }
  function device(hold, dt) {
    const p = player;
    const low = !p.dead && p.giant <= 0 && p.hp < p.max * RULE.danger;
    if (low && p.spare && p.energy < 1) { p.spare = false; p.energy = 1; }
    // 한 번 열리면 쓸 때까지 닫히지 않는다. 수리 상자로 체력이 올라도 그대로다
    const open = !p.dead && p.giant <= 0 && p.energy >= 1;
    const alert = open && low;
    if (open !== p.open) { p.open = open; if (open && !alert) emit('device', {}); }
    if (alert !== p.alert) { p.alert = alert; if (alert) emit('alert', {}); }
    if (p.open && hold) {
      if (p.charge === 0) emit('charging', {});
      p.charge = Math.min(1, p.charge + dt / RULE.hold);
      if (p.charge >= 1) {
        p.charge = 0;
        p.open = p.alert = false;
        p.energy = 0;
        p.giant = RULE.giant;
        p.mercy = RULE.grow + 0.8;
        p.hp = Math.min(p.max, p.hp + p.max * RULE.heal);
        p.cool = {};
        p.hot = false;
        p.heat = 0;
        state.used++;
        state.bullets.length = 0;
        emit('transform', { x: p.x, y: p.y, z: p.z });
      }
    } else if (p.charge > 0) { p.charge = Math.max(0, p.charge - dt * 1.6); if (p.charge === 0) emit('release', {}); }
    if (p.giant > 0) {
      p.giant = Math.max(0, p.giant - dt);
      if (p.giant === 0) { p.mercy = Math.max(p.mercy, 1.2); emit('shrink', { x: p.x, y: p.y, z: p.z }); }
    }
    const want = p.giant > 0 ? spec.big : 1;
    p.size += clamp(want - p.size, -dt * (spec.big - 1) / 0.8, dt * (spec.big - 1) / RULE.grow);
    p.y = spec.y * p.size;
  }
  function stepShots(dt) {
    for (const s of state.shots) {
      s.t += dt;
      if (s.t < 0) { s.x = player.x + (s.slot % 2 ? 1.5 : -1.5) * player.size; s.z = player.z; continue; }
      if (!alive(s.target)) s.target = s.kind === 'missile' ? choose(targets()) : null;
      const t = s.target;
      if (s.kind === 'missile') {
        const steer = clamp((s.t - 0.28) * 9, 0, 13);
        let dx = 0;
        let dy = 0;
        let dz = -1;
        if (t) { dx = t.x - s.x; dy = t.y - s.y; dz = t.z - s.z; }
        const d = Math.hypot(dx, dy, dz) || 1;
        const speed = s.speed * clamp(0.5 + s.t, 0.5, 1.4);
        const k = Math.min(1, steer * dt);
        s.vx += (dx / d * speed - s.vx) * k;
        s.vy += (dy / d * speed - s.vy) * k;
        s.vz += (dz / d * speed - s.vz) * k;
      } else if (t) { // 포탄은 아주 조금 휘어 맞는다
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dz = t.z - s.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const k = Math.min(1, dt * 7);
        s.vx += (dx / d * s.speed - s.vx) * k;
        s.vy += (dy / d * s.speed - s.vy) * k;
        s.vz += (dz / d * s.speed - s.vz) * k;
      }
      const step = Math.hypot(s.vx, s.vy, s.vz) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      let hit = null;
      for (const q of targets()) {
        const d = Math.hypot(q.x - s.x, (q.y - s.y) * 0.8, q.z - s.z);
        if (d < q.r + step * 0.6 + 0.6) { hit = q; break; }
      }
      const ground = !sky && s.y < 0.2 && s.t > 0.2;
      if (hit || ground || s.t > s.life) {
        s.gone = true;
        if (hit || ground || s.kind === 'missile') {
          emit('hit', { kind: s.kind, big: s.big, x: s.x, y: Math.max(s.y, sky ? -99 : 0.3), z: s.z, on: hit ? hit.kind : 'ground' });
          if (hit) strike(hit, s.damage);
          burst(s.x, s.y, s.z, s.splash, s.damage, hit);
        }
      }
    }
    state.shots = state.shots.filter(s => !s.gone);
  }
  function stepBullets(dt) {
    const p = player;
    for (const b of state.bullets) {
      b.t += dt;
      if (b.kind === 'torpedo' || b.kind === 'rocket') {
        const to = Math.atan2(p.x - b.x, p.z - b.z);
        const now = Math.atan2(b.vx, b.vz);
        const next = now + clamp(wrap(to - now), -0.55 * dt, 0.55 * dt);
        b.vx = Math.sin(next) * b.speed;
        b.vz = Math.cos(next) * b.speed;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.kind === 'torpedo') b.y = 0.2;
      const near = Math.hypot(b.x - p.x, b.z - p.z) < radius() + b.r;
      if (near && Math.abs(b.y - p.y) < 6 * p.size) { b.gone = true; emit('bullethit', { kind: b.kind, x: b.x, y: b.y, z: b.z }); hurt(b.damage, b.x, b.z, b.kind === 'torpedo'); } else if (b.t > b.life || (!sky && b.y < -0.4)) { b.gone = true; emit('bulletend', { kind: b.kind, x: b.x, y: Math.max(0.2, b.y), z: b.z }); }
    }
    state.bullets = state.bullets.filter(b => !b.gone);
  }
  function stepZones(dt) {
    const p = player;
    for (const z of state.zones) {
      z.t += dt;
      if (z.t < z.delay) continue;
      if (z.kind === 'circle') {
        z.gone = true;
        emit('boom', { x: z.x, z: z.z, r: z.r });
        if (Math.hypot(p.x - z.x, p.z - z.z) < z.r + radius() * 0.5) hurt(z.damage, z.x, z.z, true);
      } else {
        if (!z.lit) { z.lit = true; emit(z.slam ? 'slam' : 'beam', { x: z.x, z: z.z, angle: z.angle, len: z.len, from: z.from }); }
        const dx = p.x - z.x;
        const dz = p.z - z.z;
        const along = dx * Math.sin(z.angle) + dz * Math.cos(z.angle);
        const off = Math.abs(dx * Math.cos(z.angle) - dz * Math.sin(z.angle));
        if (!z.hit && along > 0 && along < z.len && off < z.w + radius() * 0.5) { z.hit = 1; hurt(z.damage, p.x, p.z, true); }
        if (z.t > z.delay + z.hold) z.gone = true;
      }
    }
    state.zones = state.zones.filter(z => !z.gone);
  }
  function stepWaves(dt) {
    while (queue.length && queue[0].at <= state.time && state.foes.length < 12) { const q = queue.shift(); spawn(q.kind, q.order); }
    if (state.phase === 'rest') {
      state.rest -= dt;
      if (state.rest > 0) return;
      state.wave++;
      if (state.wave >= field.waves.length) { state.phase = 'boss'; callBoss(); return; }
      state.phase = 'fight';
      for (const [kind, count, at, every] of field.waves[state.wave]) for (let i = 0; i < count; i++) queue.push({ kind, at: state.time + at + i * every, order: i });
      queue.sort((a, b) => a.at - b.at);
      emit('wave', { wave: state.wave + 1, waves: field.waves.length });
    } else if (state.phase === 'fight' && !queue.length && state.foes.length === 0) {
      state.phase = 'rest';
      state.rest = state.wave === field.waves.length - 1 ? 3.2 : RULE.rest;
      emit('clear', { wave: state.wave + 1 });
    }
  }
  function step(input = {}, dt = DT) {
    if (state.over) return;
    const p = player;
    state.time += dt;
    p.mercy = Math.max(0, p.mercy - dt);
    p.hurt = Math.max(0, p.hurt - dt);
    movePlayer(input, dt);
    device(!!input.hold, dt);
    stepWaves(dt);
    for (const f of state.foes) moveFoe(f, dt);
    state.foes = state.foes.filter(f => f.hp > 0 && (f.spec.speed || f.z < p.z + 20));
    if (state.boss) moveBoss(dt);

    p.target = choose(targets());
    const want = p.target ? Math.atan2(p.target.x - p.x, -(p.target.z - p.z)) : 0;
    p.aim += wrap(want - p.aim) * Math.min(1, dt * (sky ? 12 : 9));
    const guns = arms();
    const ready = !p.dead && p.size < 1.02 + (p.giant > 0 ? 9 : 0) && !(p.charge > 0 && p.open);
    for (const name of Object.keys(guns)) {
      const gun = guns[name];
      const pressed = ready && (!!(input.fire && input.fire[name]) || (name === 'cannon' && diff.auto && !!p.target));
      if (name === 'laser') { laser(gun, dt, pressed); continue; }
      p.cool[name] = Math.max(0, (p.cool[name] || 0) - dt);
      if (pressed && p.cool[name] <= 0) { p.cool[name] = gun.gap; shoot(name, gun); }
    }
    stepShots(dt);
    stepBullets(dt);
    stepZones(dt);
    for (const kit of state.kits) {
      kit.t += dt;
      const d = Math.hypot(kit.x - p.x, kit.z - p.z);
      if (kit.t > 0.6) { const pull = d < 30 ? 34 : 15; kit.x += (p.x - kit.x) / (d || 1) * pull * dt; kit.z += (p.z - kit.z) / (d || 1) * pull * dt; }
      if (d < radius() + 2.5) { kit.gone = true; p.hp = Math.min(p.max, p.hp + p.max * 0.12); emit('kit', { x: kit.x, y: p.y, z: kit.z }); }
    }
    state.kits = state.kits.filter(k => !k.gone);
  }
  const drain = () => { const out = events; events = []; return out; };
  return { craft, level, spec, field, diff, state, player, step, drain, targets, arms, hurt, strike, callBoss, queue, radius };
}
