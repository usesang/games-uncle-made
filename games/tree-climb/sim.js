// 나무 오르기의 규칙. 화면을 모르므로 노드에서도 돌아간다.
// 높이 h는 미터(0이 출발, tree.goal이 꼭대기), 길은 왼쪽부터 0, 1, 2다.
(root => {
  'use strict';

  const C = {
    CLIMB: 1.9,       // 오르기 버튼을 누르고 있을 때의 빠르기 (m/초)
    SIDE: 0.17,       // 옆길로 옮기는 시간 (초)
    HIT_UP: 1.05,     // 올라가다 머리가 닿는 거리 (m)
    HIT_SIDE: 0.6,    // 옆으로 옮기다 닿는 위아래 거리 (m). 조금 봐준다
    HIT_X: 0.55,      // 옆으로 닿는 거리 (길)
    BUMP: 0.75,       // 부딪쳐 멈추는 시간
    SLIP: 1.5,        // 부딪친 것보다 이만큼 아래로 미끄러진다
    GAUGE: 22,        // 이만큼 올라가면 게이지가 다 찬다
    FLY: 6.2,         // 날개 빠르기
    FLY_TIME: 3,
    SLIDE: 8.5,       // 미끄럼틀 빠르기
    SAFE: 0.7,        // 날개와 미끄럼틀이 끝난 뒤 봐주는 시간
    WARN: 1.1,        // 떨어지기 전에 느낌표로 알리는 시간
    FALL: 7.5,        // 떨어지는 빠르기
    FALL_FROM: 9,     // 위쪽 아이보다 이만큼 위에서 떨어진다
    ICE: 1.4,         // 얼음에서 손을 떼면 미끄러지는 빠르기
  };
  // 다섯 나무. [처음, 끝]은 나무 밑과 꼭대기의 값이다.
  // gap: 장애물 줄 사이(m), many: 한 줄에 둘일 확률, slide: 미끄럼틀 사이(m), drop: 미끄럼틀 길이(m)
  // mover: 옆으로 다니는 것, fall: 떨어지는 것이 나오는 사이(초), ice: 얼음 구간 수
  const STAGES = [
    { id: 'meadow', name: '햇살 초원', goal: 110, gap: [5.2, 4], many: [0, 0.22], slide: [22, 17], drop: [7.5, 10], kinds: ['burr', 'hive'] },
    { id: 'mushroom', name: '버섯 숲', goal: 130, gap: [4.8, 3.6], many: [0.08, 0.36], slide: [19, 15], drop: [8, 12], kinds: ['toadstool', 'snake', 'burr'], mover: { kind: 'snail', share: [0.22, 0.34], span: 1, turn: [4.4, 3.6] } },
    { id: 'canyon', name: '화산 계곡', goal: 145, gap: [4.5, 3.4], many: [0.14, 0.46], slide: [18, 13], drop: [9, 14], kinds: ['ember', 'fireflower', 'thorn'], fall: { kind: 'rock', every: [7.5, 4.8] } },
    { id: 'cave', name: '수정 동굴', goal: 160, gap: [4.3, 3.2], many: [0.2, 0.54], slide: [16, 12], drop: [10, 15], kinds: ['crystal', 'bat'], fall: { kind: 'icicle', every: [7.5, 5] }, ice: 4 },
    { id: 'moon', name: '달빛 둥지', goal: 175, gap: [4.1, 3], many: [0.26, 0.62], slide: [15, 11], drop: [10, 17], kinds: ['owl', 'moonflower', 'snake'], mover: { kind: 'ptero', share: [0.16, 0.3], span: 2, turn: [5.2, 4.4] }, fall: { kind: 'burr', every: [6.5, 4] } },
  ];
  // 컴퓨터 실력. look: 몇 m 앞부터 피할지, miss: 못 피할 확률, pace: 쉬지 않고 오르는 비율, wait: 부스터를 아끼는 시간
  const LEVELS = {
    easy: { look: 2.7, miss: 0.3, pace: 0.74, react: [0.25, 0.6], wait: [2.5, 6] },
    normal: { look: 3.2, miss: 0.18, pace: 0.85, react: [0.15, 0.4], wait: [0.8, 3] },
    hard: { look: 3.8, miss: 0.06, pace: 0.95, react: [0.08, 0.22], wait: [0.1, 0.6] },
  };

  const LANES = [0, 1, 2];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  function randomFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 옆으로 다니는 것이 지금 있는 자리 (길)
  const moverX = (m, time) => lerp(m.from, m.to, 0.5 - 0.5 * Math.cos(((time + m.phase) / m.turn) * Math.PI * 2));

  // ── 나무 만들기 ──────────────────────────────────────────
  // 줄마다 세 길 가운데 적어도 하나는 비운다. 줄 사이는 늘 옆으로 옮길 만큼 떨어져 있다.
  function buildTree(seed, stage = 0) {
    const def = STAGES[stage];
    const { goal } = def;
    const random = randomFrom(seed);
    const pick = list => list[Math.floor(random() * list.length)];
    const at = (range, p) => lerp(range[0], range[1], p);
    const rows = [];
    for (let h = 7; h < goal - 5; h += at(def.gap, h / goal) + random() * 1.1) rows.push({ id: rows.length, h, items: [], slide: null, mover: null, blocked: [] });

    const slides = [];
    const lastTop = { 0: -9, 2: -9 }; // 나무 양쪽에서 마지막 미끄럼틀의 꼭대기
    let open = 1; // 바로 앞줄에서 비어 있던 길. 같은 길로만 쭉 오르지 못하게 막는다
    let nextSlide = 15;
    let side = random() < 0.5 ? 0 : 2;
    let middle = random() < 0.5; // 입구가 가운데 길인지. 두 번 가운데 한 번쯤이다
    for (const row of rows) {
      const p = row.h / goal;
      if (row.h >= nextSlide) {
        const drop = at(def.drop, p) * (0.85 + random() * 0.4);
        // 미끄럼틀은 나무의 왼쪽이나 오른쪽 바깥으로 내려간다. 입구는 그쪽 길이나 가운데 길에 있다
        const way = [side, 2 - side].find(l => row.h - 7.5 > lastTop[l] + 1.5);
        if (way !== undefined) {
          // 나오는 곳은 두 줄의 한가운데라 나오자마자 부딪치지 않는다
          const exits = rows.slice(0, row.id).map((low, i) => (low.h + rows[i + 1].h) / 2).filter(end => row.h - end > 6.5 && end > lastTop[way] + 1.5);
          if (exits.length) {
            const end = exits.reduce((best, e) => (Math.abs(row.h - drop - e) < Math.abs(row.h - drop - best) ? e : best));
            row.slide = { id: slides.length, lane: middle ? 1 : way, side: way, top: row.h, end };
            slides.push(row.slide);
            lastTop[way] = row.h;
            row.blocked.push(row.slide.lane);
            side = 2 - way;
            middle = random() < (middle ? 0.3 : 0.7);
            nextSlide = row.h + at(def.slide, p) + random() * 4;
          }
        }
      }
      const moving = def.mover && !row.slide && row.h > 12 && random() < at(def.mover.share, p);
      if (moving) {
        // 옆으로 다니는 것은 두 길이나 나무 전체를 오간다. 지나갈 틈은 늘 생긴다
        const from = def.mover.span === 1 ? Math.floor(random() * 2) : -1.7;
        const to = def.mover.span === 1 ? from + 1 : 3.7;
        row.mover = { kind: def.mover.kind, h: row.h, from, to, turn: at(def.mover.turn, p), phase: random() * 10 };
      }
      const wantOpen = pick(LANES.filter(l => !row.blocked.includes(l) && (l !== open || random() < 0.3)).concat(LANES.filter(l => !row.blocked.includes(l)).slice(0, 1)));
      const closable = LANES.filter(l => l !== wantOpen && !row.blocked.includes(l)).map(l => ({ l, key: (l === open ? 1 : 0) + random() * 0.9 })).sort((a, b) => b.key - a.key).map(({ l }) => l);
      const many = row.h > 18 && random() < at(def.many, p);
      const count = row.slide ? Number(random() < at(def.many, p) + 0.25) : moving ? Number(random() < at(def.many, p)) : many ? 2 : 1;
      const known = Math.min(def.kinds.length, 1 + Math.floor((p + 0.25) * def.kinds.length)); // 올라갈수록 여러 가지가 나온다
      for (const lane of closable.slice(0, count)) {
        row.items.push({ id: row.id * 3 + lane, lane, h: row.h, kind: pick(def.kinds.slice(0, known)) });
        row.blocked.push(lane);
      }
      open = wantOpen;
    }
    const ice = [];
    for (let i = 0; i < (def.ice || 0); i++) {
      const from = goal * (0.16 + (i * 0.78) / def.ice) + random() * 6;
      ice.push({ from, to: from + 9 + random() * 4 });
    }
    return { seed, stage, goal, rows, slides, ice, items: rows.flatMap(row => row.items), movers: rows.flatMap(row => row.mover || []) };
  }

  // ── 놀이 ────────────────────────────────────────────────
  function create({ seed = 1, stage = 0, brains = [null, null] } = {}) {
    const def = STAGES[stage];
    const tree = buildTree(seed, stage);
    const { goal } = tree;
    const random = randomFrom(seed ^ 0x5bd1e995);
    const between = ([a, b]) => lerp(a, b, random());
    const players = [0, 1].map(index => ({
      index, h: 0, lane: index * 2, x: index * 2, from: index * 2,
      mode: 'climb', // climb 오르기, bump 부딪침, slide 미끄럼틀, fly 날개, top 꼭대기
      up: false, wish: 0, gauge: 0, t: 0, safe: 0, climbed: 0,
      slipFrom: 0, slipTo: 0, slide: null, slideTime: 0, moving: false, icy: false,
      bumps: 0, slides: 0, flights: 0, nextFall: def.fall ? def.fall.every[0] * (0.7 + random() * 0.5) : Infinity,
      brain: brains[index] ? { ...LEVELS[brains[index]], plans: new Map(), seen: new Map(), boost: null, phase: random() * 2 } : null,
    }));
    const falls = []; // 떨어지는 것: warn이 0보다 크면 아직 느낌표만 보인다
    const state = { time: 0, winner: null, players, falls };
    const events = [];
    const tell = (type, p, more) => events.push({ type, who: p.index, h: p.h, x: p.x, ...more });
    let fallId = 0;

    const nearby = (p, reach) => tree.rows.filter(row => Math.abs(row.h - p.h) < reach);
    const onIce = h => tree.ice.some(band => h > band.from && h < band.to);
    // 미끄러질 때 아랫줄 장애물을 뚫고 내려가지 않는다
    function slipTo(p, want, lane) {
      let low = want;
      for (const row of tree.rows) if (row.h < p.h - 0.3 && row.blocked.includes(lane)) low = Math.max(low, Math.min(p.h, row.h + C.HIT_SIDE + 0.1));
      return clamp(low, 0, p.h);
    }

    function side(index, dir) {
      const p = players[index];
      if (state.winner !== null) return;
      if (p.mode === 'bump') { p.wish = dir; return; } // 멈춰 있는 동안 누른 것은 풀리자마자 한다
      if (p.mode !== 'climb' && p.mode !== 'fly') return;
      const lane = clamp(p.lane + dir, 0, 2);
      if (lane === p.lane) return;
      p.from = p.lane;
      p.lane = lane;
      tell('side', p, { dir });
    }
    function up(index, held) { players[index].up = held; }
    function boost(index) {
      const p = players[index];
      if (state.winner !== null || p.gauge < 1 || (p.mode !== 'climb' && p.mode !== 'bump')) return false;
      p.mode = 'fly';
      p.t = 0;
      p.gauge = 0;
      p.wish = 0;
      p.flights += 1;
      tell('fly', p);
      return true;
    }

    function bump(p, item, { sideways = false, slip = item.h - C.SLIP } = {}) {
      p.mode = 'bump';
      p.t = 0;
      p.wish = 0;
      p.bumps += 1;
      p.slipFrom = p.h;
      // 옆에서 부딪치면 오던 길로 돌아가고, 위에서 닿으면 조금 미끄러진다
      if (sideways) { p.lane = p.from; p.slipTo = p.h; } else p.slipTo = slipTo(p, slip, p.lane);
      tell('bump', p, { item });
    }
    function touch(p) {
      if (p.safe > 0) return;
      for (const row of nearby(p, C.HIT_UP)) {
        const above = row.h - p.h;
        const hit = (p.moving && above > 0) || (p.x !== p.lane && Math.abs(above) < C.HIT_SIDE);
        for (const item of row.items) if (hit && Math.abs(p.x - item.lane) < C.HIT_X) { bump(p, item, { sideways: p.x !== p.lane && p.lane === item.lane }); return; }
        if (row.mover && (hit || Math.abs(above) < C.HIT_SIDE) && Math.abs(p.x - moverX(row.mover, state.time)) < C.HIT_X) { bump(p, row.mover); return; }
        const s = row.slide;
        if (s && Math.abs(above) < 0.6 && Math.abs(p.x - s.lane) < 0.5) {
          p.mode = 'slide';
          p.t = 0;
          p.slide = s;
          p.slideTime = clamp((s.top - s.end) / C.SLIDE, 1.1, 2.8);
          p.slipFrom = p.h;
          p.lane = s.lane;
          p.slides += 1;
          tell('slide', p, { slide: s });
          return;
        }
      }
      for (const f of falls) if (f.warn <= 0 && Math.abs(f.h - p.h) < 0.85 && Math.abs(p.x - f.lane) < 0.5) { f.hit = true; bump(p, { ...f }, { slip: p.h - C.SLIP }); return; }
    }
    const moverLanes = m => LANES.filter(l => l >= Math.round(m.from) && l <= Math.round(m.to));
    const closed = (row, lane) => row.blocked.includes(lane) || Boolean(row.mover && moverLanes(row.mover).includes(lane));
    const clear = p => tree.rows.every(row => row.h - p.h < -0.7 || row.h - p.h > C.HIT_UP + 0.5 || !closed(row, p.lane));

    function advance(p, dt) {
      p.t += dt;
      p.safe = Math.max(0, p.safe - dt);
      p.moving = false;
      p.icy = false;
      const reach = dt / C.SIDE;
      p.x = Math.abs(p.lane - p.x) <= reach ? p.lane : p.x + Math.sign(p.lane - p.x) * reach;
      if (p.mode === 'climb') {
        if (p.up) {
          const gain = C.CLIMB * dt;
          p.h += gain;
          p.climbed += gain;
          p.moving = true;
          if (p.gauge < 1) {
            p.gauge = Math.min(1, p.gauge + gain / C.GAUGE);
            if (p.gauge === 1) tell('ready', p);
          }
        } else if (onIce(p.h)) {
          // 얼음에서는 손을 떼면 미끄러진다
          const low = slipTo(p, p.h - C.ICE * dt, p.lane);
          p.icy = low < p.h;
          p.h = low;
        }
        touch(p);
      } else if (p.mode === 'bump') {
        p.h = lerp(p.slipFrom, p.slipTo, ease(clamp(p.t / (C.BUMP * 0.6), 0, 1)));
        if (p.t >= C.BUMP) {
          p.mode = 'climb';
          const wish = p.wish;
          p.wish = 0;
          if (wish) side(p.index, wish);
        }
      } else if (p.mode === 'slide') {
        const k = clamp(p.t / p.slideTime, 0, 1);
        p.h = lerp(p.slipFrom, p.slide.end, k * k * (1.8 - 0.8 * k));
        if (k > 0.4) p.lane = p.x = p.slide.side; // 가운데로 들어가도 나무 바깥을 돌아 옆길로 나온다
        if (k === 1) {
          p.mode = 'climb';
          p.slide = null;
          p.safe = C.SAFE;
          tell('landed', p);
        }
      } else if (p.mode === 'fly') {
        const rise = clamp(p.t / 0.25, 0, 1);
        const fall = clamp((C.FLY_TIME - p.t) / 0.35, 0.35, 1);
        p.h += C.FLY * rise * fall * dt;
        p.moving = true;
        if (p.t >= C.FLY_TIME && p.x === p.lane && clear(p)) {
          p.mode = 'climb';
          p.safe = C.SAFE;
          tell('landed', p);
        }
      }
    }

    // 떨어지는 것은 아이가 있는 길을 노린다. 먼저 느낌표로 알리고, 그동안 비키면 맞지 않는다
    function rain(dt) {
      if (!def.fall) return;
      for (const p of players) {
        if (p.mode !== 'climb' || p.h < 12 || p.h > goal - 9) continue;
        p.nextFall -= dt;
        if (p.nextFall > 0) continue;
        p.nextFall = lerp(def.fall.every[0], def.fall.every[1], p.h / goal) * (0.8 + random() * 0.5);
        const f = { id: fallId++, kind: def.fall.kind, lane: p.lane, for: p.index, warn: C.WARN, h: p.h + C.FALL_FROM, hit: false };
        falls.push(f);
        tell('warn', p, { lane: f.lane });
      }
      const low = Math.min(...players.map(p => p.h));
      for (const f of falls) {
        if (f.warn > 0) { f.warn -= dt; f.h = players[f.for].h + C.FALL_FROM; } else f.h -= C.FALL * dt;
      }
      for (let i = falls.length - 1; i >= 0; i--) if (falls[i].hit || falls[i].h < low - 9 || falls[i].h < -1) falls.splice(i, 1);
    }

    // ── 컴퓨터 ──────────────────────────────────────────
    function think(p, dt) {
      const b = p.brain;
      b.phase += dt;
      if (p.gauge >= 1 && b.boost === null) b.boost = state.time + between(b.wait);
      if (b.boost !== null && state.time >= b.boost && boost(p.index)) b.boost = null;
      if (p.mode === 'slide') { b.plans.clear(); return; }
      if (p.mode !== 'climb') return;
      p.up = onIce(p.h) || b.phase % 1.6 < 1.6 * b.pace;
      if (p.x !== p.lane) return;
      const free = dir => p.lane + dir >= 0 && p.lane + dir <= 2 && !nearby(p, C.HIT_SIDE + 0.1).some(r => closed(r, p.lane + dir));

      // 머리 위에서 떨어지는 것을 알아챘으면 비킨다
      const risky = new Set();
      for (const f of falls) {
        if (f.h < p.h - 0.9 || f.h > p.h + 11) continue;
        if (!b.seen.has(f.id)) b.seen.set(f.id, random() < b.miss ? Infinity : state.time + between(b.react));
        if (state.time >= b.seen.get(f.id)) risky.add(f.lane);
      }
      if (risky.has(p.lane)) {
        const dir = [1, -1].filter(d => free(d) && !risky.has(p.lane + d)).sort((x, y) => Math.abs(p.lane + x - 1) - Math.abs(p.lane + y - 1))[0];
        if (dir) { b.plans.clear(); side(p.index, dir); return; }
      }

      const row = tree.rows.find(r => r.h > p.h - 0.05);
      if (!row || row.h - p.h > b.look) return;
      let plan = b.plans.get(row.id);
      if (!plan || (plan.miss && plan.bumps !== p.bumps)) {
        const again = Boolean(plan);
        // 비어 있는 길 가운데 가까운 쪽. 옆으로 다니는 것이 안 오는 길이 있으면 그쪽이 먼저다
        const lanes = LANES.filter(l => !row.blocked.includes(l)).sort((a, c) => Number(closed(row, a)) - Number(closed(row, c)) || Math.abs(a - p.lane) - Math.abs(c - p.lane) || Math.abs(a - 1) - Math.abs(c - 1));
        const miss = !again && closed(row, p.lane) && random() < b.miss;
        plan = { lane: miss ? p.lane : lanes[0], miss, bumps: p.bumps, at: state.time + between(b.react) };
        b.plans.set(row.id, plan);
      }
      if (plan.miss) return;
      const dir = Math.sign(plan.lane - p.lane);
      // 방금 지난 장애물에 옆으로 부딪치지 않을 만큼 올라온 뒤에 옮긴다
      if (dir && state.time >= plan.at && !risky.has(p.lane + dir) && !nearby(p, C.HIT_SIDE + 0.1).some(r => r.blocked.includes(p.lane + dir))) { side(p.index, dir); return; }
      const edge = row.h - p.h < C.HIT_UP + 0.3;
      // 아직 길을 못 바꿨으면 바로 밑에서 기다린다. 너무 가까워 옆으로 못 비키면 부딪쳐 미끄러지는 편이 낫다
      if (edge && row.h - p.h > C.HIT_UP - 0.15 && row.blocked.includes(p.lane)) p.up = false;
      // 옆으로 다니는 것은 멀어질 때를 기다린다. 이미 들어섰으면 얼른 지나간다
      if (edge && row.mover && row.h - p.h > C.HIT_UP - 0.1 && [0, 0.45, 0.9].some(s => Math.abs(moverX(row.mover, state.time + s) - p.lane) < C.HIT_X + 0.15)) p.up = false;
    }

    function step(dt) {
      if (state.winner !== null) return;
      state.time += dt;
      for (const p of players) if (p.brain) think(p, dt);
      rain(dt);
      for (const p of players) advance(p, dt);
      const top = players.filter(p => p.h >= goal).sort((a, b) => b.h - a.h);
      if (top.length) {
        const p = top[0];
        state.winner = p.index;
        p.h = goal;
        p.mode = 'top';
        p.safe = 0;
        p.t = 0;
        tell('win', p);
      }
    }
    return { def, tree, state, events, side, up, boost, step, onIce, drain: () => events.splice(0) };
  }

  const api = { C, STAGES, LEVELS, buildTree, create, randomFrom, moverX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TreeClimbSim = api;
})(typeof window === 'undefined' ? globalThis : window);
