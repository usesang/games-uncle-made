// 게임 규칙과 물리. 화면과 소리를 모르므로 노드에서도 그대로 돌려 시험할 수 있다.
// 좌표는 월드 단위다. 세로는 540으로 고정하고 가로(width)는 화면 비율에 따라 달라진다.
((root, factory) => {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EggCatchSim = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const FLOOR = 456;            // 발이 닿는 땅
  const HAND_Y = FLOOR - 84;    // 담요를 잡은 손
  const HEAD_Y = FLOOR - 146;   // 머리 꼭대기
  const BODY = 46;              // 손에서 몸 중심까지
  const MIN_GAP = 112;          // 가장 가까울 때 손과 손 사이
  const MAX_GAP = 304;          // 가장 멀 때 손과 손 사이
  const LOOSE_GAP = 172;        // 기본 간격. 알을 살포시 받는다
  const SNAP_GAP = 238;         // 이보다 벌어지면 담긴 알이 튀어 오른다
  const TAUT_GAP = 214;         // 이보다 벌어져 있으면 떨어지는 알이 담기지 않고 튄다
  const EGG_R = 23;
  const NEST_Y = 232;           // 둥지 테두리
  const NEST_HALF = 60;
  const NEST_INSET = 86;        // 화면 끝에서 둥지까지
  const DAD_HAND_Y = FLOOR - 214;
  const TOSS_G = 1000;
  const RUN = 660;              // 아이들 달리기 속도
  const DAD_RUN = 900;
  const DAD_CHARGES = 2;

  const STAGES = [
    {
      name: '햇살 초원', goal: 12, hearts: 5,
      // 구한 알의 비율에 따라 처음 값에서 끝 값으로 바뀐다
      gap: [3.1, 1.9], fall: [0.8, 1.12], pair: 4, trio: 9,
    },
  ];
  const COLORS = ['orange', 'blue', 'purple', 'green'];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // 위로 던진 알이 둥지 테두리 높이로 다시 내려올 때까지 걸리는 시간
  function timeToNest(y, vy, g) {
    const inside = vy * vy + 2 * g * (NEST_Y - y);
    return inside <= 0 ? null : (-vy + Math.sqrt(inside)) / g;
  }

  function create({ width = 960, insetLeft = 0, insetRight = 0, stage = 0, mode = 'duo', random = Math.random, score = 0 } = {}) {
    const def = STAGES[stage];
    const state = {
      stage, def, mode, status: 'playing', t: 0, score, hearts: def.hearts, rescued: 0, missed: 0,
      width, left: insetLeft, right: width - insetRight,
      juan: { x: 0, v: 0, walk: 0, target: null, axis: 0, oops: 0 },
      sian: { x: 0, v: 0, walk: 0, target: null, axis: 0, oops: 0 },
      pair: { target: null, axis: 0, gap: LOOSE_GAP, snap: 0 },
      sag: 0, spread: 0, eggs: [], nests: [{ x: 0, side: 'left', eggs: [] }, { x: 0, side: 'right', eggs: [] }],
      dad: null, dadCharges: DAD_CHARGES, spawnIn: 1.1, lastLanding: null, nextId: 1, ease: 1, events: [],
    };
    const emit = (type, data = {}) => state.events.push({ type, ...data });

    const minX = () => state.left + BODY + 44;
    const maxX = () => state.right - BODY - 44;
    const gap = () => state.sian.x - state.juan.x;
    const center = () => (state.juan.x + state.sian.x) / 2;
    const reach = () => (state.mode === 'easy' ? 290 : 250);

    function placeNests() {
      state.nests[0].x = state.left + NEST_INSET;
      state.nests[1].x = state.right - NEST_INSET;
    }
    // 화면을 돌리거나 창 크기를 바꾸면 비율을 지켜 옮긴다
    function resize(next) {
      const before = { left: state.left, span: state.right - state.left };
      state.width = next.width;
      state.left = next.insetLeft ?? 0;
      state.right = next.width - (next.insetRight ?? 0);
      const move = x => state.left + ((x - before.left) / before.span) * (state.right - state.left);
      const middle = move(center());
      const half = gap() / 2;
      state.juan.x = middle - half;
      state.sian.x = middle + half;
      state.juan.target = state.sian.target = state.pair.target = null;
      for (const egg of state.eggs) { egg.x = move(egg.x); if (egg.landing != null) egg.landing = move(egg.landing); if (egg.fromX != null) egg.fromX = move(egg.fromX); }
      if (state.dad) state.dad.x = move(state.dad.x);
      placeNests();
      constrain();
    }

    // 담요 길이보다 멀어지지 못하고 서로 지나치지 못한다. 잡지 않은 아이가 끌려온다.
    function constrain() {
      const { juan, sian } = state;
      const holdJ = juan.target != null || juan.axis !== 0;
      const holdS = sian.target != null || sian.axis !== 0;
      const fix = limit => {
        const extra = gap() - limit;
        if (holdJ && !holdS) sian.x -= extra;
        else if (holdS && !holdJ) juan.x += extra;
        else { juan.x += extra / 2; sian.x -= extra / 2; }
      };
      if (gap() > MAX_GAP) fix(MAX_GAP);
      if (gap() < MIN_GAP) fix(MIN_GAP);
      if (juan.x < minX()) { juan.x = minX(); if (gap() < MIN_GAP) sian.x = juan.x + MIN_GAP; }
      if (sian.x > maxX()) { sian.x = maxX(); if (gap() < MIN_GAP) juan.x = sian.x - MIN_GAP; }
    }

    // 손을 뗀 아이는 담요가 느슨해지는 곳까지 다가온다. 홱 끌면 미처 못 따라와 담요가 팽팽해진다.
    function relax(dt) {
      const { juan, sian } = state;
      if (state.pair.snap > 0 || gap() <= LOOSE_GAP) return;
      const holdJ = juan.target != null || juan.axis !== 0;
      const holdS = sian.target != null || sian.axis !== 0;
      if (holdJ && holdS) return;
      const extra = gap() - LOOSE_GAP;
      const step = Math.min(extra, (holdJ || holdS ? 320 : 240) * dt);
      if (holdJ) sian.x -= step;
      else if (holdS) juan.x += step;
      else { juan.x += step / 2; sian.x -= step / 2; }
    }

    // u는 담요 위의 위치 (0은 주안이 손, 1은 시안이 손)
    const surfaceY = u => HAND_Y + 4 * state.sag * clamp(u, 0, 1) * (1 - clamp(u, 0, 1));
    const held = () => state.eggs.filter(egg => egg.state === 'held');
    const inPlay = () => state.eggs.filter(egg => egg.state !== 'hatch' && egg.state !== 'nested');

    function nearestNest(x, limit = Infinity) {
      let best = null;
      for (const nest of state.nests) {
        const distance = Math.abs(nest.x - x);
        if (distance <= limit && (!best || distance < Math.abs(best.x - x))) best = nest;
      }
      return best;
    }

    function spawn() {
      const progress = state.rescued / def.goal;
      const active = inPlay().length;
      const low = state.left + NEST_INSET + 112;
      const high = state.right - NEST_INSET - 112;
      // 앞의 알과 너무 붙거나 너무 멀지 않게 떨어진다
      const from = state.lastLanding ?? center();
      const far = active ? 250 : 420;
      let x = from;
      for (let i = 0; i < 24; i++) {
        x = lerp(low, high, random());
        const distance = Math.abs(x - from);
        if (distance > 90 && distance < far) break;
      }
      if (state.nextId === 1) x = clamp(center() + 70, low, high); // 첫 알은 바로 옆으로
      state.lastLanding = x;
      const golden = state.rescued + active === def.goal - 1;
      const egg = {
        id: state.nextId++, state: 'fly', t: 0, duration: 1.55, landing: x, x: state.width / 2, y: 0, vx: 0, vy: 0, fromX: null, fromY: null,
        depth: 0, spin: 0, spinV: (random() - 0.5) * 3, squash: 0, golden, color: golden ? 'gold' : COLORS[(state.nextId + stage) % COLORS.length],
        fall: lerp(def.fall[0], def.fall[1], progress) * state.ease * (state.mode === 'easy' ? 0.86 : 1), g: 0, vmax: 0, bounces: 0, heldFor: 0, tossed: false, slot: 0,
      };
      state.eggs.push(egg);
      emit('erupt', { egg });
    }

    // 화산에서 앞으로 날아오는 길. 멀리서 작게 솟아 크게 떨어진다.
    const crater = { x: state.width / 2, y: 190 };
    function fly(egg, dt) {
      egg.fromX ??= crater.x;
      egg.fromY ??= crater.y;
      egg.t += dt;
      const T = egg.duration;
      const t = Math.min(egg.t, T);
      const end = 92;
      const exit = 165 * egg.fall;
      const g = (2 * (exit - (end - egg.fromY) / T)) / T;
      const v0 = exit - g * T;
      egg.y = egg.fromY + v0 * t + 0.5 * g * t * t;
      const p = t / T;
      egg.x = lerp(egg.fromX, egg.landing, p * p * (3 - 2 * p));
      egg.depth = p;
      egg.spin += egg.spinV * dt;
      if (egg.t >= T) {
        Object.assign(egg, { state: 'air', depth: 1, vx: 0, vy: exit, g: 210 * egg.fall, vmax: 245 * egg.fall });
      }
    }

    function launch(egg, vx, vy, how) {
      Object.assign(egg, { state: 'air', vx, vy, g: TOSS_G, vmax: 520, tossed: true, landing: null, spinV: clamp(vx / 90, -4, 4) || (random() - 0.5) * 3, squash: 0.5 });
      emit(how, { egg, x: egg.x, y: egg.y, power: -vy });
    }

    // 담요에 담긴 알을 한꺼번에 튕긴다
    function tossHeld() {
      const list = held();
      if (!list.length) return;
      const nest = nearestNest(center(), reach());
      const sidestep = (state.juan.walk + state.sian.walk) / 2;
      const speed = Math.max(0, state.spread);
      list.forEach((egg, i) => {
        egg.batch = list.length;
        const vy = nest ? -(770 + i * 34) : -clamp(540 + speed * 0.32, 560, 730) - i * 30;
        if (nest) {
          const time = timeToNest(egg.y, vy, TOSS_G);
          egg.aim = nest.side;
          launch(egg, (nest.x + (i - (list.length - 1) / 2) * 20 - egg.x) / time, vy, 'toss');
        } else {
          egg.aim = null;
          launch(egg, clamp(sidestep * 0.35, -150, 150) + (i - (list.length - 1) / 2) * 34, vy, 'toss');
        }
      });
      state.pair.snap = state.mode === 'easy' ? 0.34 : state.pair.snap;
    }

    // 팽팽한 담요에 부딪혀 튄다. 오른쪽에 맞으면 오른쪽으로 간다.
    function bounce(egg, u) {
      egg.bounces++;
      const tension = clamp((gap() - TAUT_GAP) / (MAX_GAP - TAUT_GAP), 0, 1);
      const vy = -lerp(610, 770, tension);
      let vx = (u - 0.5) * 330 + (state.juan.walk + state.sian.walk) * 0.12;
      const time = timeToNest(egg.y, vy, TOSS_G);
      const nest = time && nearestNest(egg.x, 330);
      egg.aim = null;
      if (nest) {
        const need = (nest.x - egg.x) / time;
        if (Math.abs(need - vx) < 130) { vx = need; egg.aim = nest.side; }
      }
      egg.batch = 1;
      launch(egg, vx, vy, 'bounce');
    }

    function rescue(egg, nest) {
      egg.state = 'nested';
      nest.eggs.push({ color: egg.color, golden: egg.golden, at: state.t });
      state.rescued++;
      const extra = egg.bounces && !egg.heldFor ? 50 : 0;
      const points = (egg.golden ? 300 : 100) + extra + ((egg.batch ?? 1) - 1) * 50;
      state.score += points;
      state.ease = Math.min(1, state.ease + 0.05);
      emit('rescue', { egg, nest, points, direct: extra > 0, batch: egg.batch ?? 1, count: state.rescued });
      if (state.rescued >= def.goal && state.status === 'playing') { state.status = 'clear'; emit('clear'); }
    }

    function miss(egg) {
      egg.state = 'hatch';
      egg.t = 0;
      egg.y = FLOOR;
      egg.run = egg.x < state.width / 2 ? -1 : 1;
      state.missed++;
      state.hearts--;
      state.ease = Math.max(0.72, state.ease - 0.1); // 놓치면 다음 알이 조금 천천히 온다
      for (const kid of [state.juan, state.sian]) kid.oops = 1;
      emit('miss', { egg, x: egg.x });
      if (state.hearts <= 0 && state.status === 'playing') { state.status = 'over'; emit('over'); }
    }

    function air(egg, dt) {
      const before = egg.y;
      egg.vy = Math.min(egg.vmax, egg.vy + egg.g * dt);
      egg.x += egg.vx * dt;
      egg.y += egg.vy * dt;
      egg.spin += egg.spinV * dt;
      const wallL = state.left + 26;
      const wallR = state.right - 26;
      if (egg.x < wallL || egg.x > wallR) { egg.x = clamp(egg.x, wallL, wallR); egg.vx *= -0.6; }
      if (egg.vy <= 0) return;

      for (const nest of state.nests) {
        if (before <= NEST_Y && egg.y >= NEST_Y && Math.abs(egg.x - nest.x) < NEST_HALF) return rescue(egg, nest);
      }
      const { juan, sian } = state;
      const slack = 16;
      if (egg.x > juan.x - slack && egg.x < sian.x + slack) {
        const u = clamp((egg.x - juan.x) / gap(), 0.06, 0.94);
        const top = surfaceY(u);
        if (egg.y + EGG_R * 0.75 >= top && before + EGG_R * 0.75 <= top + 34) {
          egg.x = juan.x + u * gap();
          egg.y = top - EGG_R * 0.75;
          egg.squash = 1;
          if (gap() >= TAUT_GAP) return bounce(egg, u);
          Object.assign(egg, { state: 'held', heldFor: 0, vx: 0, vy: 0 });
          emit('catch', { egg, x: egg.x, y: egg.y, u });
          return;
        }
      }
      // 머리에 맞으면 담요 쪽으로 통통 튄다
      for (const [name, side] of [['juan', -1], ['sian', 1]]) {
        const kid = state[name];
        const head = kid.x + side * BODY;
        if (Math.abs(egg.x - head) < 40 && egg.y + EGG_R >= HEAD_Y && before + EGG_R <= HEAD_Y + 16) {
          const time = 0.98;
          Object.assign(egg, { landing: null, vy: -330, g: 760, vmax: 460, vx: clamp((center() - egg.x) / time, -190, 190), spinV: -side * 4, squash: 0.8 });
          kid.oops = 0.6;
          emit('bonk', { egg, kid: name, x: egg.x, y: HEAD_Y });
          return;
        }
      }
      if (egg.y >= FLOOR - EGG_R * 0.9) miss(egg);
    }

    function callDad() {
      if (state.status !== 'playing' || state.dad || state.dadCharges <= 0) return false;
      state.dadCharges--;
      const target = dadTarget();
      const x = target ? target.landing ?? target.x : center();
      const side = x < state.width / 2 ? -1 : 1;
      state.dad = { state: 'run', x: side < 0 ? -80 : state.width + 80, face: -side, t: 0, wait: 0, egg: null };
      emit('dad');
      return true;
    }
    // 가장 먼저 땅에 닿을 알을 고른다
    function dadTarget() {
      let best = null;
      let soonest = Infinity;
      for (const egg of state.eggs) {
        let time;
        if (egg.state === 'fly') time = egg.duration - egg.t + 1.4;
        else if (egg.state === 'air' && !egg.aim && (egg.y < DAD_HAND_Y || egg.vy < 0)) time = (FLOOR - egg.y - Math.min(0, egg.vy)) / 260;
        else continue;
        if (time < soonest) { soonest = time; best = egg; }
      }
      return best;
    }
    function updateDad(dt) {
      const dad = state.dad;
      dad.t += dt;
      if (dad.state === 'run') {
        const egg = dadTarget();
        if (!egg) {
          dad.wait += dt;
          dad.moving = false;
          if (dad.wait > 4) { dad.state = 'exit'; dad.t = 0; }
          if (dad.x > 40 && dad.x < state.width - 40) return;
        }
        // 위에서 내려오는 알이면 옆으로 밀리는 만큼 앞서 간다
        const x = egg ? clamp(egg.landing != null && !egg.tossed ? egg.landing : egg.x + egg.vx * 0.12, state.left + 60, state.right - 60) : center();
        const dx = x - dad.x;
        const step = Math.min(Math.abs(dx), DAD_RUN * dt);
        dad.moving = Math.abs(dx) > 5;
        if (dad.moving) dad.face = Math.sign(dx);
        dad.x += Math.sign(dx) * step;
        for (const falling of state.eggs) {
          if (falling.state !== 'air' || falling.vy <= 0 || falling.aim) continue;
          if (Math.abs(falling.x - dad.x) < 58 && falling.y >= DAD_HAND_Y - 6 && falling.y < DAD_HAND_Y + 70) {
            Object.assign(falling, { state: 'dad', vx: 0, vy: 0, squash: 0.8 });
            Object.assign(dad, { state: 'catch', t: 0, egg: falling, moving: false });
            emit('dadCatch', { egg: falling, x: dad.x, y: DAD_HAND_Y });
            return;
          }
        }
      } else if (dad.state === 'catch') {
        dad.egg.x += (dad.x - dad.egg.x) * Math.min(1, dt * 18);
        dad.egg.y += (DAD_HAND_Y - 20 - dad.egg.y) * Math.min(1, dt * 18);
        if (dad.t > 0.55) {
          const nest = nearestNest(dad.x);
          const egg = dad.egg;
          const vy = -620;
          egg.aim = nest.side;
          egg.batch = 1;
          dad.face = Math.sign(nest.x - dad.x) || 1;
          launch(egg, (nest.x - egg.x) / timeToNest(egg.y, vy, TOSS_G), vy, 'dadToss');
          Object.assign(dad, { state: 'throw', t: 0, egg: null });
        }
      } else if (dad.state === 'throw') {
        if (dad.t > 0.7) { dad.state = 'exit'; dad.t = 0; }
      } else {
        const out = dad.x < state.width / 2 ? -1 : 1;
        dad.face = out;
        dad.moving = true;
        dad.x += out * 430 * dt;
        if (dad.x < -100 || dad.x > state.width + 100) state.dad = null;
      }
    }

    function moveKid(kid, dt) {
      if (kid.target != null) {
        const want = clamp((kid.target - kid.x) * 16, -RUN, RUN);
        kid.v += (want - kid.v) * Math.min(1, dt * 26);
      } else {
        const want = kid.axis * 440;
        kid.v += (want - kid.v) * Math.min(1, dt * (kid.axis ? 14 : 20));
      }
      kid.x += kid.v * dt;
    }

    function update(dt) {
      state.t += dt;
      const { juan, sian, pair } = state;
      const gapBefore = gap();
      juan.oops = Math.max(0, juan.oops - dt);
      sian.oops = Math.max(0, sian.oops - dt);

      pair.snap = Math.max(0, pair.snap - dt);
      const beforeJ = juan.x;
      const beforeS = sian.x;
      if (state.mode === 'easy') {
        // 한 손가락으로 둘을 함께 움직인다. 간격은 저절로 맞춰진다.
        const wanted = pair.snap > 0 ? 286 : LOOSE_GAP;
        pair.gap += (wanted - pair.gap) * Math.min(1, dt * (pair.snap > 0 ? 20 : 9));
        const half = pair.gap / 2;
        const middle = pair.target != null
          ? center() + clamp((pair.target - center()) * Math.min(1, dt * 15), -RUN * dt, RUN * dt)
          : center() + pair.axis * 460 * dt;
        const c = clamp(middle, minX() + half, maxX() - half);
        juan.x = c - half;
        sian.x = c + half;
      } else {
        if (pair.snap > 0) {
          // 스페이스 키: 둘이 함께 벌린다
          const push = Math.min(420 * dt, Math.max(0, (290 - gap()) / 2));
          juan.x -= push;
          sian.x += push;
        }
        moveKid(juan, dt);
        moveKid(sian, dt);
        relax(dt);
        constrain();
      }
      if (dt > 0) {
        juan.walk = (juan.x - beforeJ) / dt;
        sian.walk = (sian.x - beforeS) / dt;
        const rate = (gap() - gapBefore) / dt;
        state.spread = Math.max(rate, state.spread - 2600 * dt);
      }

      const tension = clamp((gap() - MIN_GAP) / (MAX_GAP - MIN_GAP), 0, 1);
      state.sag = lerp(54, 7, tension * tension * (3 - 2 * tension)) + Math.min(12, held().length * 5) * (1 - tension);

      // 담긴 알은 가운데로 모인다
      const carried = held();
      carried.forEach((egg, i) => {
        const wanted = center() + (i - (carried.length - 1) / 2) * 34;
        egg.x += (wanted - egg.x) * Math.min(1, dt * 11);
        egg.x = clamp(egg.x, juan.x + 14, sian.x - 14);
        egg.y = surfaceY((egg.x - juan.x) / gap()) - EGG_R * 0.75;
        egg.spin += -egg.spin * Math.min(1, dt * 9);
        egg.heldFor += dt;
      });
      if (state.status === 'playing' && carried.length) {
        const settled = carried.every(egg => egg.heldFor > 0.12);
        if (state.mode === 'easy') {
          if (pair.snap <= 0 && carried.every(egg => egg.heldFor > 0.4) && nearestNest(center(), reach())) tossHeld();
        } else if (settled && gap() > SNAP_GAP) tossHeld();
      }

      for (const egg of state.eggs) {
        egg.squash = Math.max(0, egg.squash - dt * 3.4);
        if (egg.state === 'fly') fly(egg, dt);
        else if (egg.state === 'air') air(egg, dt);
        else if (egg.state === 'hatch') {
          egg.t += dt;
          if (egg.t > 0.85) egg.x += egg.run * 230 * dt;
        }
      }
      if (state.dad) updateDad(dt);
      state.eggs = state.eggs.filter(egg => egg.state !== 'nested' && !(egg.state === 'hatch' && (egg.x < -60 || egg.x > state.width + 60)));

      if (state.status === 'playing') {
        const active = inPlay();
        const falling = active.filter(egg => egg.state !== 'held').length;
        const limit = state.rescued >= def.trio ? 3 : state.rescued >= def.pair ? 2 : 1;
        state.spawnIn -= dt;
        if (!falling && state.spawnIn > 0.7) state.spawnIn = 0.7;
        if (state.spawnIn <= 0 && falling < limit && active.length < 3 && state.rescued + active.length < def.goal) {
          spawn();
          state.spawnIn = lerp(def.gap[0], def.gap[1], state.rescued / def.goal) / Math.max(0.85, state.ease);
        }
      }
    }

    // 스페이스 키나 쉬운 모드의 톡 누르기
    function snap() {
      if (state.status !== 'playing' || state.pair.snap > 0) return;
      if (state.mode === 'easy') { if (held().length) tossHeld(); } else state.pair.snap = 0.3;
    }

    const stars = () => (state.hearts >= def.hearts ? 3 : state.hearts >= 3 ? 2 : 1);

    placeNests();
    state.juan.x = (state.left + state.right - LOOSE_GAP) / 2;
    state.sian.x = state.juan.x + LOOSE_GAP;
    state.sag = 40;

    return {
      state, update, resize, callDad, snap, surfaceY, center, gap, reach, stars, held, nearestNest,
      setCrater(x, y) { crater.x = x; crater.y = y; },
      drain() { const list = state.events; state.events = []; return list; },
    };
  }

  return { create, STAGES, timeToNest, C: { FLOOR, HAND_Y, HEAD_Y, BODY, MIN_GAP, MAX_GAP, LOOSE_GAP, SNAP_GAP, TAUT_GAP, EGG_R, NEST_Y, NEST_HALF, NEST_INSET, DAD_HAND_Y, TOSS_G, DAD_CHARGES } };
});
