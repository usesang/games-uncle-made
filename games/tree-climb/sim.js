// 나무 오르기의 규칙. 화면을 모르므로 노드에서도 돌아간다.
// 높이 h는 미터(0이 출발, GOAL이 꼭대기), 길은 왼쪽부터 0, 1, 2다.
(root => {
  'use strict';

  const C = {
    GOAL: 150,        // 꼭대기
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
  };
  const KINDS = ['burr', 'hive', 'snake', 'thorn'];
  // 컴퓨터 실력. look: 몇 m 앞부터 피할지, miss: 못 피할 확률, pace: 쉬지 않고 오르는 비율, wait: 부스터를 아끼는 시간
  const LEVELS = {
    easy: { look: 2.7, miss: 0.3, pace: 0.74, react: [0.25, 0.6], wait: [2.5, 6] },
    normal: { look: 3.2, miss: 0.18, pace: 0.85, react: [0.15, 0.4], wait: [0.8, 3] },
    hard: { look: 3.8, miss: 0.06, pace: 0.95, react: [0.08, 0.22], wait: [0.1, 0.6] },
  };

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

  // ── 나무 만들기 ──────────────────────────────────────────
  // 줄마다 세 길 가운데 적어도 하나는 비운다. 줄 사이는 늘 옆으로 옮길 만큼 떨어져 있다.
  function buildTree(seed) {
    const random = randomFrom(seed);
    const pick = list => list[Math.floor(random() * list.length)];
    const rows = [];
    for (let h = 7; h < C.GOAL - 5; h += lerp(4.5, 3, h / C.GOAL) + random() * 1.1) rows.push({ id: rows.length, h, items: [], slide: null, blocked: [] });

    const slides = [];
    const lastTop = { 0: -9, 2: -9 };
    let open = 1; // 바로 앞줄에서 비어 있던 길. 같은 길로만 쭉 오르지 못하게 막는다
    let nextSlide = 17;
    let side = random() < 0.5 ? 0 : 2;
    for (const row of rows) {
      const p = row.h / C.GOAL;
      if (row.h >= nextSlide) {
        const drop = lerp(9, 17, p) * (0.8 + random() * 0.5);
        const lane = [side, 2 - side].find(l => row.h - 7.5 > lastTop[l] + 1.5);
        if (lane !== undefined) {
          // 나오는 곳은 두 줄의 한가운데라 나오자마자 부딪치지 않는다
          const exits = rows.slice(0, row.id).map((low, i) => (low.h + rows[i + 1].h) / 2).filter(end => row.h - end > 6.5 && end > lastTop[lane] + 1.5);
          if (exits.length) {
            const end = exits.reduce((best, e) => (Math.abs(row.h - drop - e) < Math.abs(row.h - drop - best) ? e : best));
            row.slide = { id: slides.length, lane, top: row.h, end };
            slides.push(row.slide);
            lastTop[lane] = row.h;
            row.blocked.push(lane);
            side = 2 - lane;
            nextSlide = row.h + lerp(17, 12, p) + random() * 5;
          }
        }
      }
      const many = row.h > 22 && random() < lerp(0.12, 0.62, p);
      const wantOpen = pick([0, 1, 2].filter(l => !row.blocked.includes(l) && (l !== open || random() < 0.3)).concat(row.blocked.length ? 1 : [])) ?? 1;
      const closable = [0, 1, 2].filter(l => l !== wantOpen && !row.blocked.includes(l));
      // 막고 싶은 길부터 막는다
      closable.sort((a, b) => Number(b === open) - Number(a === open) || random() - 0.5);
      const count = row.slide ? (random() < lerp(0.3, 0.8, p) ? 1 : 0) : many ? 2 : 1;
      for (const lane of closable.slice(0, count)) {
        row.items.push({ id: row.id * 3 + lane, lane, h: row.h, kind: pick(KINDS.slice(0, p < 0.2 ? 2 : p < 0.45 ? 3 : 4)) });
        row.blocked.push(lane);
      }
      open = wantOpen;
    }
    return { seed, rows, slides, items: rows.flatMap(row => row.items) };
  }

  // ── 놀이 ────────────────────────────────────────────────
  function create({ seed = 1, brains = [null, null] } = {}) {
    const tree = buildTree(seed);
    const random = randomFrom(seed ^ 0x5bd1e995);
    const between = ([a, b]) => lerp(a, b, random());
    const players = [0, 1].map(index => ({
      index, h: 0, lane: index * 2, x: index * 2, from: index * 2,
      mode: 'climb', // climb 오르기, bump 부딪침, slide 미끄럼틀, fly 날개, top 꼭대기
      up: false, wish: 0, gauge: 0, t: 0, safe: 0, climbed: 0,
      slipFrom: 0, slipTo: 0, slide: null, slideTime: 0, moving: false,
      bumps: 0, slides: 0, flights: 0,
      brain: brains[index] ? { ...LEVELS[brains[index]], plans: new Map(), act: 0, boost: null, phase: random() * 2 } : null,
    }));
    const state = { time: 0, winner: null, players };
    const events = [];
    const tell = (type, p, more) => events.push({ type, who: p.index, h: p.h, x: p.x, ...more });

    const nearby = (p, reach) => tree.rows.filter(row => Math.abs(row.h - p.h) < reach);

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

    function bump(p, item) {
      const sideways = p.x !== p.lane && p.lane === item.lane;
      p.mode = 'bump';
      p.t = 0;
      p.wish = 0;
      p.bumps += 1;
      p.slipFrom = p.h;
      // 옆에서 부딪치면 오던 길로 돌아가고, 아래에서 부딪치면 조금 미끄러진다
      if (sideways) { p.lane = p.from; p.slipTo = p.h; } else p.slipTo = Math.min(p.h, item.h - C.SLIP);
      tell('bump', p, { item });
    }
    function touch(p) {
      if (p.safe > 0) return;
      for (const row of nearby(p, C.HIT_UP)) {
        const above = row.h - p.h;
        const hit = (p.moving && above > 0) || (p.x !== p.lane && Math.abs(above) < C.HIT_SIDE);
        for (const item of row.items) if (hit && Math.abs(p.x - item.lane) < C.HIT_X) { bump(p, item); return; }
        const s = row.slide;
        if (s && Math.abs(p.h - s.top) < 0.6 && Math.abs(p.x - s.lane) < 0.5) {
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
    }
    const clear = p => tree.rows.every(row => row.h - p.h < -0.7 || row.h - p.h > C.HIT_UP + 0.5 || !row.blocked.includes(p.lane));

    function advance(p, dt) {
      p.t += dt;
      p.safe = Math.max(0, p.safe - dt);
      p.moving = false;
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

    // ── 컴퓨터 ──────────────────────────────────────────
    function think(p, dt) {
      const b = p.brain;
      b.phase += dt;
      if (p.gauge >= 1 && b.boost === null) b.boost = state.time + between(b.wait);
      if (b.boost !== null && state.time >= b.boost && boost(p.index)) b.boost = null;
      if (p.mode === 'slide') { b.plans.clear(); return; }
      if (p.mode !== 'climb') return;
      const row = tree.rows.find(r => r.h > p.h - 0.05);
      p.up = b.phase % 1.6 < 1.6 * b.pace;
      if (!row || row.h - p.h > b.look) return;
      let plan = b.plans.get(row.id);
      if (!plan || (plan.miss && plan.bumps !== p.bumps)) {
        const again = Boolean(plan);
        const free = [0, 1, 2].filter(l => !row.blocked.includes(l)).sort((a, c) => Math.abs(a - p.lane) - Math.abs(c - p.lane) || Math.abs(a - 1) - Math.abs(c - 1));
        const miss = !again && row.blocked.includes(p.lane) && random() < b.miss;
        plan = { lane: miss ? p.lane : free[0], miss, bumps: p.bumps, at: state.time + between(b.react) };
        b.plans.set(row.id, plan);
      }
      if (plan.miss) return;
      const dir = Math.sign(plan.lane - p.lane);
      // 방금 지난 장애물에 옆으로 부딪치지 않을 만큼 올라온 뒤에 옮긴다
      if (dir && state.time >= plan.at && p.x === p.lane && !nearby(p, C.HIT_SIDE + 0.1).some(r => r.blocked.includes(p.lane + dir))) side(p.index, dir);
      // 아직 길을 못 바꿨으면 바로 밑에서 기다린다
      if ((p.lane !== plan.lane || p.x !== p.lane) && row.blocked.includes(p.lane) && row.h - p.h < C.HIT_UP + 0.3) p.up = false;
    }

    function step(dt) {
      if (state.winner !== null) return;
      state.time += dt;
      for (const p of players) if (p.brain) think(p, dt);
      for (const p of players) advance(p, dt);
      const top = players.filter(p => p.h >= C.GOAL).sort((a, b) => b.h - a.h);
      if (top.length) {
        const p = top[0];
        state.winner = p.index;
        p.h = C.GOAL;
        p.mode = 'top';
        p.safe = 0;
        p.t = 0;
        tell('win', p);
      }
    }
    return { tree, state, events, side, up, boost, step, drain: () => events.splice(0) };
  }

  const api = { C, KINDS, LEVELS, buildTree, create, randomFrom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TreeClimbSim = api;
})(typeof window === 'undefined' ? globalThis : window);
