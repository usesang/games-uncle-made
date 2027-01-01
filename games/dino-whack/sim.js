// 놀이 규칙. 화면을 모르므로 노드에서도 돌아간다.
// 자리는 칸 번호로만 말한다. x는 열(0~2), z는 구멍에서 떠오른 높이(0 땅, 1 가장 높은 곳)다.
(root => {
  'use strict';

  const C = {
    hint: 0.3,      // 나오기 전에 흙이 들썩이는 시간
    rumble: 0.75,   // 쏘아 올리기 전에 구멍이 달아오르는 시간
    rise: 0.15,
    sink: 0.2,
    late: 0.13,     // 막 숨기 시작한 공룡도 이만큼은 맞은 것으로 친다
    bonk: 0.6,
    flight: 1.75,   // 떠 있는 시간
    hot: 1.6,       // 불돌을 친 아이가 못 치는 시간
    light: 5,       // 수정을 치면 환해지는 시간
    gauge: 13,      // 왕뿅망치 게이지를 채우는 마릿수
    streak: 10,     // 이만큼 잇달아 맞히면 알을 하나 더 받는다
  };

  // 공룡마다 다른 것. hp는 쳐야 하는 번수, stay는 나와 있는 시간의 배율
  const KINDS = {
    raptor: { hp: 1, eggs: 1, stay: 0.82 },
    rex: { hp: 1, eggs: 1, stay: 1.1 },
    trike: { hp: 2, eggs: 2, stay: 1.35 },
    gold: { hp: 1, eggs: 3, stay: 0.78 },
    baby: { stay: 1.15 },
    shroom: { stay: 1.2 },
    crystal: { stay: 2.2 },
    rock: {},
  };
  const DINOS = ['raptor', 'rex', 'trike', 'gold'];
  const FLYERS = ['raptor', 'rex', 'gold', 'baby', 'rock']; // 쏘아 올릴 수 있는 것

  // gap 나오는 사이, stay 나와 있는 시간, most 한꺼번에 나오는 수. 둘째 값은 끝날 때의 값이다.
  // mix는 나오는 비율, hat은 버섯 모자를 쓸 확률, launch는 하늘로 쏘아 올릴 확률
  // goals는 별 하나, 둘, 셋을 받는 알의 수 [혼자서, 둘이서]
  const STAGES = [
    { id: 'meadow', name: '햇살 초원', rows: 2, seconds: 60, gap: [1.1, 0.66], stay: [1.9, 1.4], most: [2, 4],
      mix: { raptor: 5, rex: 5, trike: 2, gold: 0.5, baby: 2.2 }, from: { baby: 18, trike: 32, gold: 24 }, goals: [[35, 58, 76], [60, 100, 124]] },
    { id: 'mushroom', name: '버섯 숲', rows: 3, seconds: 60, gap: [1.05, 0.64], stay: [2, 1.5], most: [2, 4],
      mix: { raptor: 4, rex: 5, trike: 1.2, gold: 0.5, baby: 1.6, shroom: 3 }, from: { shroom: 9, trike: 30, gold: 20 }, hat: 0.5, goals: [[22, 42, 58], [45, 78, 104]] },
    { id: 'canyon', name: '화산 계곡', rows: 3, seconds: 60, gap: [1.05, 0.64], stay: [1.75, 1.25], most: [3, 5],
      mix: { raptor: 5, rex: 5, trike: 1, gold: 0.6, baby: 1.4, rock: 2.4 }, from: { rock: 12, trike: 26, gold: 20 }, launch: 0.6, goals: [[32, 55, 78], [60, 98, 132]] },
    { id: 'cave', name: '수정 동굴', rows: 3, seconds: 60, gap: [0.98, 0.58], stay: [1.95, 1.4], most: [3, 5],
      mix: { raptor: 5, rex: 5, trike: 1.6, gold: 0.7, baby: 3, crystal: 1.1 }, from: { baby: 10, crystal: 6, trike: 24, gold: 16 }, dark: [[3, 999]], goals: [[34, 60, 84], [65, 110, 146]] },
    { id: 'moon', name: '달빛 둥지', rows: 3, seconds: 36, gap: [0.94, 0.56], stay: [1.75, 1.25], most: [3, 5],
      mix: { raptor: 5, rex: 5, trike: 1.6, gold: 0.7, baby: 1.8, shroom: 1, rock: 0.8 }, from: { baby: 5, rock: 20 }, hat: 0.22, launch: 0.22, dark: [[17, 25]],
      boss: { seconds: 60, window: [1.25, 0.9], need: [[4, 5, 6], [7, 9, 11]], stun: [3.6, 3.2] }, goals: [[1, 42, 60], [1, 72, 94]] },
  ];
  const BOSS_ROUNDS = 3;
  const PAWS = [3, 5];            // 대왕 티라노가 손으로 짚는 구멍
  const BOSS_FREE = [0, 2, 6, 8]; // 그동안 졸개가 나오는 구멍

  const lerp = (a, b, t) => a + (b - a) * t;
  function dice(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function create({ stage = 0, duo = false, seed = Math.random() * 4294967296 } = {}) {
    const rule = STAGES[stage];
    const way = duo ? 1 : 0;
    const random = dice(seed);
    const goals = rule.goals[way];
    const state = {
      time: 0, left: rule.seconds, total: rule.seconds, eggs: 0, combo: 0, best: 0, gauge: 0, light: 0, over: false, won: false,
      actors: [], boss: null,
      kids: [0, 1].map(() => ({ score: 0, hot: 0, last: -9 })),
    };
    const holes = Array.from({ length: rule.rows * 3 }, (_, id) => ({ id, col: id % 3, row: Math.floor(id / 3), rest: 0 }));
    const met = new Set();   // 이미 만난 것. 처음 만나는 것은 조금 오래 머물고 설명을 띄운다
    let events = [];
    let next = 0.5;
    let crystalIn = 0;
    let serial = 0;
    const emit = (type, more) => events.push({ type, ...more });

    const dark = () => !state.boss && state.light <= 0 && (rule.dark || []).some(([from, to]) => state.time >= from && state.time < to);
    const open = a => a.phase === 'rise' || a.phase === 'up' || a.phase === 'fly' || (a.phase === 'sink' && a.t < C.late);
    const colOf = a => (a.phase === 'fly' || a.phase === 'tumble' ? a.x : holes[a.hole].col);
    const busy = () => state.actors.filter(a => a.phase !== 'hit' && a.phase !== 'tumble' && a.kind !== 'crystal').length;
    const isFree = hole => hole.rest <= 0 && !state.actors.some(a => a.hole === hole.id && a.phase !== 'fly' && a.phase !== 'tumble');

    function pick(weights) {
      let sum = 0;
      for (const key in weights) sum += weights[key];
      let at = random() * sum;
      for (const key in weights) { at -= weights[key]; if (at < 0) return key; }
      return Object.keys(weights)[0];
    }

    function spawn(kind, hole, { launch = false, hat = false, stay = 1.5 } = {}) {
      const spec = KINDS[kind];
      const key = launch && kind !== 'rock' ? 'launch' : hat ? 'hat' : kind;
      const first = !met.has(key);
      met.add(key);
      const a = { id: ++serial, kind, hole: hole.id, phase: 'hint', t: 0, wait: launch ? C.rumble : C.hint, hp: spec.hp || 1, hat, first: first ? key : null, launch, stay: stay * (spec.stay || 1) * (first ? 1.45 : 1), x: hole.col, z: 0 };
      if (launch) {
        // 떴다가 같은 줄의 제자리나 옆 구멍으로 떨어진다
        a.to = Math.max(0, Math.min(2, hole.col + Math.floor(random() * 3) - 1));
        a.span = C.flight * (0.92 + random() * 0.2) * (first ? 1.2 : 1);
        a.spin = (random() - 0.5) * 2;
      }
      state.actors.push(a);
      emit('hint', { a });
      return a;
    }

    function spawnNext(p) {
      const free = holes.filter(h => isFree(h) && (!state.boss || BOSS_FREE.includes(h.id)));
      if (!free.length) return;
      const hole = free[Math.floor(random() * free.length)];
      const weights = {};
      for (const key in rule.mix) if (key !== 'crystal' && state.time >= (rule.from?.[key] ?? 0)) weights[key] = rule.mix[key];
      if (state.boss) { delete weights.rock; delete weights.shroom; }
      // 막으면 안 되는 것이 잇달아 나오지 않게 한다
      if (state.actors.some(a => a.kind === 'baby' && a.phase !== 'hit')) delete weights.baby;
      if (state.actors.filter(a => a.kind === 'shroom').length > 1) delete weights.shroom;
      const kind = state.time < 1 ? 'rex' : pick(weights);
      const stay = lerp(rule.stay[0], rule.stay[1], p) * (duo ? 0.94 : 1);
      const launch = !state.boss && (kind === 'rock' || (rule.launch && FLYERS.includes(kind) && random() < rule.launch));
      const hat = !launch && !state.boss && Boolean(rule.hat) && (kind === 'rex' || kind === 'raptor') && random() < rule.hat;
      spawn(kind, hole, { launch, hat, stay });
      // 화산은 가끔 둘을 함께 쏘아 올린다
      if (launch && rule.launch > 0.5 && state.time > 15 && random() < 0.4) {
        const other = free.filter(h => h !== hole);
        if (other.length) spawn(random() < 0.7 ? 'raptor' : 'rex', other[Math.floor(random() * other.length)], { launch: true });
      }
    }

    // 왼쪽 열은 주안이(0), 오른쪽 열은 시안이(1), 가운데는 쉬고 있던 아이가 친다
    function kidFor(x) {
      if (x < 0.75) return 0;
      if (x > 1.25) return 1;
      const [a, b] = state.kids;
      if ((a.hot > 0) !== (b.hot > 0)) return a.hot > 0 ? 1 : 0;
      return a.last <= b.last ? 0 : 1;
    }

    function addEggs(n) { state.eggs = Math.max(0, state.eggs + n); }
    function caught(a, who, quiet) {
      const gain = KINDS[a.kind].eggs;
      addEggs(gain);
      state.kids[who].score++;
      state.combo++;
      state.best = Math.max(state.best, state.combo);
      if (!quiet) state.gauge = Math.min(1, state.gauge + 1 / C.gauge);
      a.x = colOf(a);
      a.phase = a.phase === 'fly' ? 'tumble' : 'hit';
      a.t = 0;
      a.by = who;
      emit('catch', { a, who, gain, combo: state.combo });
      if (state.combo % C.streak === 0) { addEggs(1); emit('streak', { a, who, combo: state.combo }); }
    }
    function slip(n) { state.combo = 0; state.gauge = Math.max(0, state.gauge - n / C.gauge); }

    // 나와 있는 것을 친다. 누가 쳤고 어떻게 되었는지 돌려준다.
    function hit(id) {
      const a = state.actors.find(one => one.id === id);
      if (state.over || !a || !open(a)) return null;
      const who = kidFor(colOf(a));
      const kid = state.kids[who];
      if (kid.hot > 0) { emit('blocked', { who }); return { who, result: 'blocked' }; }
      kid.last = state.time;
      if (a.kind === 'baby') {
        addEggs(-1);
        slip(3);
        a.phase = a.phase === 'fly' ? 'tumble' : 'hit';
        a.t = 0;
        emit('cry', { a, who });
        return { who, result: 'cry' };
      }
      if (a.kind === 'shroom') { slip(2); a.phase = 'hit'; a.t = 0; emit('puff', { a, who }); return { who, result: 'puff' }; }
      if (a.kind === 'rock') { slip(2); kid.hot = C.hot; a.phase = 'tumble'; a.t = 0; emit('burn', { a, who }); return { who, result: 'burn' }; }
      if (a.kind === 'crystal') { state.light = C.light; a.phase = 'hit'; a.t = 0; emit('light', { a, who }); return { who, result: 'light' }; }
      if (a.hat || a.hp > 1) {
        // 모자가 날아가거나 한 번 버틴다. 다시 칠 틈을 준다
        const hat = a.hat;
        if (hat) a.hat = false; else a.hp--;
        a.phase = 'up';
        a.t = Math.min(a.t, Math.max(0, a.stay - 1.05));
        a.jolt = state.time;
        emit(hat ? 'hat' : 'tough', { a, who });
        return { who, result: hat ? 'hat' : 'tough' };
      }
      caught(a, who);
      return { who, result: 'catch' };
    }

    // 빈 구멍을 치면 헛칠 뿐 벌은 없다
    function miss(x) {
      if (state.over) return null;
      const who = kidFor(x);
      const kid = state.kids[who];
      if (kid.hot > 0) { emit('blocked', { who }); return { who, result: 'blocked' }; }
      kid.last = state.time;
      emit('miss', { who });
      return { who, result: 'miss' };
    }

    // ── 대왕 티라노 ──────────────────────────────────────────
    function bossPhase(phase) { state.boss.phase = phase; state.boss.t = 0; emit('boss', { phase }); }
    function startBoss() {
      const b = rule.boss;
      state.boss = { phase: 'rise', t: 0, round: 0, hits: 0, needs: b.need[way], need: b.need[way][0], window: b.window[way], stun: b.stun[way], paws: [0, 0] };
      state.left = state.total = b.seconds;
      for (const a of state.actors) if (a.phase === 'up' || a.phase === 'rise' || a.phase === 'hint') { a.phase = 'sink'; a.t = C.late; }
      emit('boss', { phase: 'rise' });
    }
    function stun() { state.boss.paws = [0, 0]; bossPhase('stun'); }
    function hitPaw(i) {
      const b = state.boss;
      if (state.over || !b || b.phase !== 'guard') return null;
      const who = i; // 왼손은 주안이, 오른손은 시안이
      if (state.kids[who].hot > 0) { emit('blocked', { who }); return { who, result: 'blocked' }; }
      state.kids[who].last = state.time;
      b.paws[i] = b.window;
      emit('paw', { i, who });
      if (b.paws[1 - i] > 0) stun();
      return { who, result: 'paw' };
    }
    function hitHead(x = 1) {
      const b = state.boss;
      if (state.over || !b || b.phase !== 'stun') return null;
      const who = kidFor(x);
      state.kids[who].last = state.time;
      b.hits++;
      b.jolt = state.time;
      emit('head', { who, hits: b.hits, need: b.need });
      if (b.hits >= b.need) {
        b.hits = 0;
        b.round++;
        addEggs(3);
        if (b.round >= BOSS_ROUNDS) {
          addEggs(3);
          state.won = true;
          state.over = true;
          bossPhase('beaten');
          emit('end', {});
        } else { b.need = b.needs[b.round]; bossPhase('ouch'); }
      }
      return { who, result: 'head' };
    }

    // ── 왕뿅망치 ─────────────────────────────────────────────
    function slam() {
      if (state.over || state.gauge < 1) return false;
      state.gauge = 0;
      emit('slam', {});
      // 땅속에 숨어 있던 공룡 둘이 깜짝 놀라 튀어나온다
      const free = holes.filter(h => isFree(h) && (!state.boss || BOSS_FREE.includes(h.id)));
      for (let i = 0; i < 2 && free.length; i++) {
        const [hole] = free.splice(Math.floor(random() * free.length), 1);
        const a = spawn(random() < 0.5 ? 'raptor' : 'rex', hole);
        a.phase = 'up';
      }
      for (const a of [...state.actors]) {
        if (!open(a) || a.kind === 'baby' || a.kind === 'shroom' || a.kind === 'crystal') continue;
        if (a.kind === 'rock') { a.phase = 'tumble'; a.t = 0; continue; }
        a.hat = false;
        const x = colOf(a);
        caught(a, x < 0.75 ? 0 : x > 1.25 ? 1 : a.id % 2, true);
      }
      if (rule.dark) state.light = C.light;
      if (state.boss?.phase === 'guard') stun();
      return true;
    }

    function step(dt) {
      if (state.over) { advance(dt); return; }
      state.time += dt;
      state.left = Math.max(0, state.left - dt);
      state.light = Math.max(0, state.light - dt);
      for (const kid of state.kids) kid.hot = Math.max(0, kid.hot - dt);
      for (const hole of holes) hole.rest = Math.max(0, hole.rest - dt);
      advance(dt);

      const p = state.boss ? 0.55 : Math.min(1, 1 - state.left / state.total);
      next -= dt;
      const calm = state.boss && state.boss.phase !== 'guard'; // 머리를 칠 때는 졸개가 나오지 않는다
      const ending = state.left < (rule.boss && !state.boss ? 2.2 : 0.9);
      if (next <= 0 && !calm && !ending) {
        const most = Math.round(lerp(rule.most[0], rule.most[1], p)) + (duo ? 2 : 0) - (state.boss ? 2 : 0);
        if (busy() < most) spawnNext(p);
        next = lerp(rule.gap[0], rule.gap[1], p) * (duo ? 0.62 : 1) * (state.boss ? 1.9 : 1) * (0.8 + random() * 0.4);
      }
      // 어두운 동굴에는 수정이 꾸준히 솟는다
      if (rule.mix.crystal && state.light <= 0 && state.time > rule.from.crystal && !ending) {
        crystalIn -= dt;
        if (crystalIn <= 0 && !state.actors.some(a => a.kind === 'crystal')) {
          const free = holes.filter(isFree);
          if (free.length) spawn('crystal', free[Math.floor(random() * free.length)], { stay: 1.7 });
          crystalIn = 6.5;
        }
      }
      if (state.boss) stepBoss(dt);
      if (state.left <= 0 && !state.over) {
        if (rule.boss && !state.boss) startBoss();
        else {
          state.over = true;
          state.won = !rule.boss && state.eggs >= goals[0];
          emit('end', {});
        }
      }
    }

    function stepBoss(dt) {
      const b = state.boss;
      b.t += dt;
      b.paws = b.paws.map(v => Math.max(0, v - dt));
      if (b.phase === 'rise' && b.t > 1.3) bossPhase('guard');
      else if (b.phase === 'ouch' && b.t > 1.5) bossPhase('guard');
      else if (b.phase === 'stun' && b.t > b.stun) bossPhase('guard');
    }

    function advance(dt) {
      for (const a of state.actors) {
        a.t += dt;
        if (a.phase === 'hint' && a.t >= a.wait) { a.phase = a.launch ? 'fly' : 'rise'; a.t = 0; emit(a.launch ? 'launch' : 'pop', { a }); }
        else if (a.phase === 'rise' && a.t >= C.rise) { a.phase = 'up'; a.t = 0; }
        else if (a.phase === 'up' && a.t >= a.stay) { a.phase = 'sink'; a.t = 0; }
        if (a.phase === 'fly') {
          const k = a.t / a.span;
          a.x = lerp(holes[a.hole].col, a.to, k);
          a.z = 4 * k * (1 - k);
          if (k >= 1) a.gone = true;
        }
        if (a.phase === 'sink' && a.t >= C.sink) a.gone = true;
        if (a.phase === 'hit' && a.t >= (a.kind === 'baby' ? 1.1 : C.bonk)) a.gone = true;
        if (a.phase === 'tumble' && a.t >= 0.8) a.gone = true;
      }
      for (const a of state.actors) if (a.gone && !a.launch) holes[a.hole].rest = 0.35;
      state.actors = state.actors.filter(a => !a.gone);
    }

    const stars = () => (state.won ? Math.max(1, goals.filter(g => state.eggs >= g).length) : 0);
    return { state, holes, rule, goals, step, hit, miss, hitPaw, hitHead, slam, dark, open, stars, takeEvents() { const list = events; events = []; return list; } };
  }

  root.DinoWhackSim = { create, C, KINDS, DINOS, FLYERS, STAGES, BOSS_ROUNDS, PAWS };
})(typeof window === 'undefined' ? globalThis : window);
