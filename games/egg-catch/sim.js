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

  const SHROOM_TOP = FLOOR - 46; // 통통 버섯의 갓
  const SHROOM_HALF = 54;
  const HANG = 0.8;             // 고드름이 흔들리다 떨어지기까지
  const KING_R = 54;
  const KING_HITS = 3;          // 왕알은 세 번 튕겨야 깨어난다

  // gap, fall, every는 구한 알의 비율에 따라 처음 값에서 끝 값으로 바뀐다.
  // pair, trio는 알이 두 개, 세 개씩 나오기 시작하는 때다.
  // hazard는 받으면 안 되는 것, every는 그 사이의 시간, twin은 둘씩 나오기 시작하는 때, aim은 아이들에게서 떨어지는 거리다.
  const STAGES = [
    { id: 'meadow', name: '햇살 초원', goal: 10, hearts: 5, gap: [3.1, 2.0], fall: [0.8, 1.06], pair: 4, trio: 9 },
    { id: 'mushroom', name: '버섯 숲', goal: 10, hearts: 5, gap: [3.0, 2.0], fall: [0.86, 1.1], pair: 4, trio: 8, hazard: 'burr', every: [4.4, 3.0], twin: 0.7, aim: 320, shrooms: [0.29, 0.71] },
    { id: 'canyon', name: '화산 계곡', goal: 11, hearts: 5, gap: [2.8, 1.85], fall: [0.92, 1.18], pair: 3, trio: 8, hazard: 'rock', every: [3.8, 2.6], twin: 0.6, aim: 300, wind: 72 },
    { id: 'cave', name: '수정 동굴', goal: 12, hearts: 5, gap: [2.4, 1.55], fall: [1.05, 1.38], pair: 2, trio: 6, hazard: 'icicle', every: [2.7, 1.5], twin: 0.25, aim: 150, heavy: 2 },
    { id: 'moon', name: '달빛 둥지', goal: 12, hearts: 5, gap: [2.4, 1.55], fall: [1.08, 1.42], pair: 2, trio: 6, hazard: 'trick', every: [2.9, 1.8], twin: 0.3, aim: 240, ptero: [6, 8], king: true },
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
      sag: 0, spread: 0, eggs: [], things: [], shrooms: (def.shrooms ?? []).map(at => ({ at, x: 0, squash: 0 })),
      hazardIn: 3.2, starIn: 9, starsLeft: 2, stun: 0, frozen: false, safe: 0, scorch: 0, smoke: 0,
      wind: def.wind ? { v: 0, dir: 0, t: 0, next: 5 } : null, ptero: null, pteroIn: def.ptero ? def.ptero[0] : Infinity, king: null, nests: [{ x: 0, side: 'left', eggs: [] }, { x: 0, side: 'right', eggs: [] }],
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
      for (const shroom of state.shrooms) shroom.x = lerp(state.left, state.right, shroom.at);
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
      for (const thing of [...state.things, state.king, state.ptero]) {
        if (!thing) continue;
        thing.x = move(thing.x);
        for (const key of ['landing', 'fromX', 'goal']) if (thing[key] != null) thing[key] = move(thing[key]);
      }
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

    const progressNow = () => state.rescued / def.goal;
    // 담요 높이까지 내려오는 데 남은 시간
    function eta(one) {
      if (one.state === 'hang') return HANG + 0.4 - one.t;
      if (one.state === 'fly') return one.duration - one.t + 1.25 / one.fall;
      return Math.max(0, HAND_Y - one.y) / Math.max(120, one.vmax * 0.92);
    }
    // 알과 받으면 안 되는 것이 같은 때 같은 곳에 떨어지지 않게 한다
    function clash(x, time, others, room, apart) {
      return others.some(one => (one.state === 'fly' || one.state === 'hang' || (one.state === 'air' && one.landing != null))
        && Math.abs(one.landing - x) < room && Math.abs(eta(one) - time) < apart);
    }

    function spawn() {
      const progress = progressNow();
      const active = inPlay().length;
      const low = state.left + NEST_INSET + 112;
      const high = state.right - NEST_INSET - 112;
      // 앞의 알과 너무 붙거나 너무 멀지 않게 떨어진다
      const from = state.lastLanding ?? center();
      const far = active ? 250 : 420;
      const time = 1.55 + 1.25 / (lerp(def.fall[0], def.fall[1], progress) * state.ease * (state.mode === 'easy' ? 0.86 : 1));
      let x = from;
      for (let i = 0; i < 60; i++) {
        x = lerp(low, high, random());
        const distance = Math.abs(x - from);
        // 자리가 안 나면 거리는 양보해도 받으면 안 되는 것과는 겹치지 않는다
        if ((i > 24 || (distance > 90 && distance < far)) && !clash(x, time, state.things.filter(one => one.kind !== 'star'), 190, 0.9)) break;
      }
      if (state.nextId === 1) x = clamp(center() + 70, low, high); // 첫 알은 바로 옆으로
      state.lastLanding = x;
      const golden = !def.king && state.rescued + active === def.goal - 1;
      const heavy = !!def.heavy && !golden && state.nextId % def.heavy === 0;
      const egg = {
        id: state.nextId++, state: 'fly', t: 0, duration: 1.55, landing: x, x: state.width / 2, y: 0, vx: 0, vy: 0, fromX: null, fromY: null,
        depth: 0, spin: 0, spinV: (random() - 0.5) * 3, squash: 0, golden, heavy, color: golden ? 'gold' : heavy ? 'crystal' : COLORS[(state.nextId + stage) % COLORS.length],
        fall: lerp(def.fall[0], def.fall[1], progress) * state.ease * (state.mode === 'easy' ? 0.86 : 1) * (heavy ? 1.14 : 1), g: 0, vmax: 0, bounces: 0, heldFor: 0, tossed: false, slot: 0,
      };
      state.eggs.push(egg);
      emit('erupt', { egg });
    }

    // 화산에서 앞으로 날아오는 길. 멀리서 작게 솟아 크게 떨어진다.
    const crater = { x: state.width / 2, y: 190 };
    let ceiling = 0; // 고드름이 매달리는 곳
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

    // ── 받으면 안 되는 것과 별똥별 ──
    function spawnThing(kind) {
      const low = state.left + NEST_INSET + 80;
      const high = state.right - NEST_INSET - 80;
      const fall = lerp(def.fall[0], def.fall[1], progressNow()) * state.ease * (state.mode === 'easy' ? 0.86 : 1) * (kind === 'rock' ? 1.12 : 1);
      const hang = kind === 'icicle';
      const time = hang ? HANG + 0.4 : 1.55 + 1.25 / fall;
      let x = null;
      for (let i = 0; i < 40 && x === null; i++) {
        const pick = lerp(low, high, random());
        // 아이들이 있는 곳 가까이로 와야 피하는 재미가 있다
        if (kind !== 'star' && Math.abs(pick - center()) > def.aim + i * 3) continue;
        if (clash(pick, time, state.eggs, kind === 'star' ? 0 : 190, 0.9) || clash(pick, time, state.things, 170, 1)) continue;
        if (state.shrooms.some(shroom => Math.abs(shroom.x - pick) < SHROOM_HALF + 26)) continue;
        x = pick;
      }
      if (x === null) return false;
      const thing = {
        id: state.nextThing = (state.nextThing ?? 0) + 1, kind, state: hang ? 'hang' : 'fly', t: 0, duration: 1.55, landing: x, x: hang ? x : state.width / 2, y: hang ? ceiling + 44 : 0,
        vx: 0, vy: 0, fromX: null, fromY: null, depth: hang ? 1 : 0, spin: 0, spinV: kind === 'burr' || kind === 'rock' ? (random() - 0.5) * 6 : 0, squash: 0, fall, g: 0, vmax: 0, color: 'purple',
        r: hang ? 48 : EGG_R * 0.75,
      };
      state.things.push(thing);
      emit(hang ? 'crack' : 'throw', { thing, x });
      return true;
    }
    // 담요로 받아 버렸다
    function hurt(thing) {
      thing.state = 'gone';
      state.hearts--;
      state.caught = (state.caught ?? 0) + 1;
      state.safe = 1.6;
      state.ease = Math.max(0.72, state.ease - 0.08);
      for (const kid of [state.juan, state.sian]) kid.oops = 1;
      if (thing.kind === 'icicle') { state.stun = 0.95; state.frozen = true; } else {
        state.stun = thing.kind === 'burr' ? 0.4 : 0.22;
        // 놀라서 담겨 있던 알을 놓친다. 살짝 떠오르니 다시 받을 수 있다.
        held().forEach((egg, i, all) => {
          egg.aim = null;
          egg.batch = 1;
          launch(egg, (i - (all.length - 1) / 2) * 60, -600 - i * 40, 'startle');
        });
      }
      if (thing.kind === 'rock') state.scorch = Math.min(3, state.scorch + 1);
      if (thing.kind === 'trick') state.smoke = 1.7;
      emit('hurt', { thing, kind: thing.kind, x: thing.x, y: thing.y });
      if (state.hearts <= 0 && state.status === 'playing') { state.status = 'over'; emit('over'); }
    }
    // 팽팽한 담요나 머리에 맞고 멀리 튀어 나간다
    function shoo(thing, dir, power = 760) {
      Object.assign(thing, { state: 'away', landing: null, vx: dir * 330, vy: -power, g: 980, vmax: 700, spinV: dir * 9, squash: 0.8 });
    }
    function wish(thing) {
      thing.state = 'gone';
      const healed = state.hearts < def.hearts;
      if (healed) state.hearts++; else state.score += 300;
      emit('wish', { thing, x: thing.x, y: thing.y, healed });
    }
    function updateThing(thing, dt) {
      thing.squash = Math.max(0, thing.squash - dt * 3.4);
      if (thing.state === 'fly') {
        fly(thing, dt);
        if (thing.state === 'air' && thing.kind === 'trick') emit('reveal', { thing, x: thing.x, y: thing.y });
        return;
      }
      if (thing.state === 'hang') {
        thing.t += dt;
        if (thing.t > HANG) { Object.assign(thing, { state: 'air', vy: 90, g: 1150, vmax: 780 * thing.fall }); emit('drop', { thing, x: thing.x, y: thing.y }); }
        return;
      }
      if (thing.state === 'landed') { thing.t += dt; if (thing.t > 0.6) thing.state = 'gone'; return; }
      const before = thing.y;
      thing.vy = Math.min(thing.vmax, thing.vy + thing.g * dt);
      thing.x += thing.vx * dt;
      thing.y += thing.vy * dt;
      thing.spin += thing.spinV * dt;
      if (thing.state === 'away') {
        const { ptero } = state;
        if (ptero && ptero.state !== 'dizzy' && Math.hypot(ptero.x - thing.x, ptero.y - thing.y) < 74) dizzy(ptero);
        if (thing.x < -80 || thing.x > state.width + 80 || thing.y > FLOOR + 140) thing.state = 'gone';
        return;
      }
      if (state.status !== 'playing') { if (thing.y >= FLOOR - 18) thing.state = 'gone'; return; }
      const { juan, sian } = state;
      if (thing.x > juan.x - 12 && thing.x < sian.x + 12) {
        const u = clamp((thing.x - juan.x) / gap(), 0.06, 0.94);
        const top = surfaceY(u);
        if (thing.y + thing.r >= top && before + thing.r <= top + 34) {
          if (thing.kind === 'star') return wish(thing);
          if (gap() >= TAUT_GAP) {
            state.score += 50;
            state.shooed = (state.shooed ?? 0) + 1;
            shoo(thing, u < 0.5 ? -1 : 1);
            emit('shoo', { thing, x: thing.x, y: thing.y, u });
            return;
          }
          if (state.safe > 0) return shoo(thing, u < 0.5 ? -1 : 1, 560);
          return hurt(thing);
        }
      }
      for (const [name, side] of [['juan', -1], ['sian', 1]]) {
        const kid = state[name];
        const head = kid.x + side * BODY;
        if (Math.abs(thing.x - head) < 36 && thing.y + thing.r >= HEAD_Y && before + thing.r <= HEAD_Y + 20) {
          if (thing.kind === 'star') return wish(thing);
          kid.oops = 0.8;
          shoo(thing, side, 420);
          emit('bonk', { thing, kid: name, x: thing.x, y: HEAD_Y });
          return;
        }
      }
      if (thing.y >= FLOOR - thing.r) {
        Object.assign(thing, { state: 'landed', t: 0, y: FLOOR - thing.r, landing: null });
        emit('thud', { thing, kind: thing.kind, x: thing.x });
      }
    }

    // ── 계곡 바람: 떨어지는 것이 땅의 고리와 함께 옆으로 밀린다 ──
    function updateWind(dt) {
      const { wind } = state;
      wind.t += dt;
      if (!wind.dir) {
        if (wind.t > wind.next) { wind.dir = random() < 0.5 ? -1 : 1; wind.t = 0; emit('wind', { dir: wind.dir }); }
      } else if (wind.t > 2.9) { wind.dir = 0; wind.t = 0; wind.next = 3 + random() * 1.8; }
      wind.v += ((wind.t > 0.45 ? wind.dir : 0) - wind.v) * Math.min(1, dt * 3);
      const push = wind.v * def.wind * (state.mode === 'easy' ? 0.8 : 1) * dt;
      const low = state.left + NEST_INSET + 70;
      const high = state.right - NEST_INSET - 70;
      for (const one of [...state.eggs, ...state.things]) {
        if (one.landing == null || (one.state !== 'air' && one.state !== 'fly')) continue;
        const next = clamp(one.landing + push * (one.state === 'fly' ? 0.5 : 1), Math.min(low, one.landing), Math.max(high, one.landing));
        if (one.state === 'air') one.x += next - one.landing;
        one.landing = next;
      }
    }

    // ── 장난꾸러기 익룡: 떨어지는 알을 낚아채 다른 곳에 떨어뜨린다 ──
    function callPtero() {
      const egg = state.eggs.find(one => one.state === 'fly' && one.t < 0.6 && one.landing != null);
      if (!egg) return false;
      const dir = egg.landing < (state.left + state.right) / 2 ? -1 : 1; // 알이 있는 쪽 바깥에서 날아온다
      const x = dir < 0 ? -90 : state.width + 90;
      const time = egg.duration - egg.t + 0.42;
      state.ptero = { state: 'come', x, y: 118, dir: -dir, v: Math.abs(egg.landing - x) / time, t: 0, egg, goal: null };
      emit('ptero', { x: egg.landing });
      return true;
    }
    function letGo(ptero) {
      const { egg } = ptero;
      ptero.egg = null;
      if (!egg || egg.state !== 'stolen') return;
      Object.assign(egg, { state: 'air', landing: egg.x, tossed: false, aim: null, vx: 0, vy: 40, g: 210 * egg.fall, vmax: 245 * egg.fall });
      emit('drop', { egg, x: egg.x, y: egg.y });
    }
    function dizzy(ptero) {
      letGo(ptero);
      Object.assign(ptero, { state: 'dizzy', t: 0 });
      state.score += 200;
      emit('dizzy', { x: ptero.x, y: ptero.y });
    }
    function updatePtero(dt) {
      const { ptero } = state;
      ptero.t += dt;
      if (ptero.state === 'dizzy') {
        ptero.x += ptero.dir * 60 * dt;
        ptero.y += (90 + ptero.t * 420) * dt;
        if (ptero.y > FLOOR + 160) state.ptero = null;
        return;
      }
      ptero.x += ptero.dir * ptero.v * dt;
      if (ptero.state === 'come') {
        const { egg } = ptero;
        const loose = egg.state === 'fly' || (egg.state === 'air' && !egg.tossed && egg.landing != null);
        const want = egg.state === 'air' ? egg.y - 46 : 118;
        ptero.y += (want - ptero.y) * Math.min(1, dt * 9);
        if (egg.state === 'air' && loose && Math.abs(egg.x - ptero.x) < 34 && egg.y < 250) {
          egg.state = 'stolen';
          egg.landing = null;
          const low = state.left + NEST_INSET + 120;
          const high = state.right - NEST_INSET - 120;
          let goal = clamp(ptero.x + ptero.dir * (190 + random() * 170), low, high);
          if ((goal - ptero.x) * ptero.dir < 90) { ptero.dir *= -1; goal = clamp(ptero.x + ptero.dir * 240, low, high); }
          Object.assign(ptero, { state: 'carry', t: 0, goal, v: 210 });
          emit('steal', { egg, x: egg.x, y: egg.y });
        } else if (!loose || (egg.x - ptero.x) * ptero.dir < -60) Object.assign(ptero, { state: 'leave', egg: null, v: Math.max(260, ptero.v) });
      } else if (ptero.state === 'carry') {
        const { egg } = ptero;
        ptero.y += (112 - ptero.y) * Math.min(1, dt * 4);
        egg.x = ptero.x;
        egg.y = ptero.y + 48;
        if ((ptero.goal - ptero.x) * ptero.dir <= 0) { letGo(ptero); Object.assign(ptero, { state: 'leave', v: 330 }); }
      } else {
        ptero.y -= 46 * dt;
        if (ptero.x < -120 || ptero.x > state.width + 120) state.ptero = null;
      }
      // 던진 알에 맞으면 어질어질해서 알을 놓친다
      if (state.ptero && state.eggs.some(egg => egg.state === 'air' && egg.tossed && Math.hypot(egg.x - ptero.x, egg.y - ptero.y) < 62)) dizzy(ptero);
    }

    // ── 왕알: 담요로 세 번 튕기면 아기 티라노가 깨어난다 ──
    function callKing() {
      const x = clamp(center(), state.left + 260, state.right - 260);
      state.king = { state: 'fly', t: 0, duration: 2.1, landing: x, x: state.width / 2, y: 0, vx: 0, vy: 0, fromX: null, fromY: null, depth: 0, spin: 0, spinV: 0, squash: 0, fall: 0.8, g: 0, vmax: 0, hits: 0 };
      emit('king', { x });
    }
    function throwKing(vy) {
      const { king } = state;
      const low = state.left + NEST_INSET + 130;
      const high = state.right - NEST_INSET - 130;
      const g = 560;
      const time = (-vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, HAND_Y - KING_R - king.y))) / g;
      let to = king.x;
      for (let i = 0; i < 20; i++) { to = lerp(low, high, random()); if (Math.abs(to - king.x) > 130 && Math.abs(to - king.x) < (state.mode === 'easy' ? 250 : 300)) break; }
      if (king.hits >= KING_HITS) to = clamp(king.x, low, high);
      Object.assign(king, { state: 'air', landing: to, vx: (to - king.x) / time, vy, g, vmax: 460, spinV: (to - king.x) / 260, squash: 1 });
    }
    function hitKing(by) {
      const { king } = state;
      king.hits++;
      king.y = Math.min(king.y, HAND_Y - KING_R * 0.4);
      state.score += 200;
      throwKing(king.hits >= KING_HITS ? -560 : -690);
      emit('kingHit', { x: king.x, y: king.y, hits: king.hits, by });
    }
    function updateKing(dt) {
      const { king } = state;
      king.squash = Math.max(0, king.squash - dt * 2.4);
      if (king.state === 'fly') { fly(king, dt); return; }
      if (king.state === 'open') return;
      const before = king.y;
      king.vy = Math.min(king.vmax, king.vy + king.g * dt);
      king.x += king.vx * dt;
      king.y += king.vy * dt;
      king.spin += king.spinV * dt;
      if (king.hits >= KING_HITS && king.vy > -60) {
        king.state = 'open';
        state.rescued++;
        state.score += 1000;
        state.status = 'clear';
        emit('kingOpen', { x: king.x, y: king.y });
        emit('clear');
        return;
      }
      if (king.vy <= 0 || state.status !== 'playing') return;
      const { juan, sian } = state;
      if (king.x > juan.x - 44 && king.x < sian.x + 44) {
        const top = surfaceY(clamp((king.x - juan.x) / gap(), 0.1, 0.9));
        if (king.y + KING_R * 0.8 >= top && before + KING_R * 0.8 <= top + 40) return hitKing('blanket');
      }
      const { dad } = state;
      if (dad?.state === 'run' && Math.abs(dad.x - king.x) < 80 && king.y + KING_R * 0.6 >= DAD_HAND_Y) {
        Object.assign(dad, { state: 'throw', t: 0 });
        return hitKing('dad');
      }
      if (king.y >= FLOOR - KING_R) {
        king.y = FLOOR - KING_R;
        state.hearts--;
        state.missed++;
        for (const kid of [juan, sian]) kid.oops = 1;
        emit('kingMiss', { x: king.x });
        if (state.hearts <= 0) { state.status = 'over'; king.vy = king.vx = king.g = 0; emit('over'); return; }
        throwKing(-760);
      }
    }

    // 통통 버섯에 떨어진 알은 깨지지 않고 한 번 더 기회를 준다
    function springs(egg, before) {
      for (const shroom of state.shrooms) {
        if (Math.abs(egg.x - shroom.x) > SHROOM_HALF || egg.y + EGG_R < SHROOM_TOP || before + EGG_R > SHROOM_TOP + 14) continue;
        egg.sprung = (egg.sprung ?? 0) + 1;
        const low = state.left + NEST_INSET + 112;
        const high = state.right - NEST_INSET - 112;
        const dir = shroom.x < (state.left + state.right) / 2 ? 1 : -1;
        const to = clamp(egg.x + dir * (110 + random() * 110), low, high);
        const vy = -590;
        const g = 600;
        const time = (-vy + Math.sqrt(vy * vy + 2 * g * (HAND_Y - egg.y))) / g || 1.8;
        Object.assign(egg, { landing: to, tossed: false, aim: null, vx: (to - egg.x) / time, vy, g, vmax: 330, spinV: dir * 3, squash: 1 });
        shroom.squash = 1;
        emit('spring', { egg, shroom, x: shroom.x, y: SHROOM_TOP });
        return true;
      }
      return false;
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
      const points = (egg.golden ? 300 : egg.heavy ? 200 : 100) + extra + ((egg.batch ?? 1) - 1) * 50;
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
      if (state.shrooms.length && (egg.sprung ?? 0) < 3 && springs(egg, before)) return;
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
      if (state.king?.state === 'air' && state.king.vy > -300 && state.king.hits < KING_HITS) return state.king;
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

    // 무거운 수정 알을 담고 있으면 걸음이 느려진다
    const load = () => (state.eggs.some(egg => egg.heavy && egg.state === 'held') ? 0.62 : 1);
    function moveKid(kid, dt) {
      if (state.stun > 0) kid.v = 0;
      else if (kid.target != null) {
        const top = RUN * load();
        const want = clamp((kid.target - kid.x) * 16, -top, top);
        kid.v += (want - kid.v) * Math.min(1, dt * 26);
      } else {
        const want = kid.axis * 440 * load();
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
      state.safe = Math.max(0, state.safe - dt);
      state.smoke = Math.max(0, state.smoke - dt);
      if (state.stun > 0) {
        state.stun = Math.max(0, state.stun - dt);
        if (!state.stun && state.frozen) { state.frozen = false; emit('thaw'); }
      }
      const beforeJ = juan.x;
      const beforeS = sian.x;
      if (state.mode === 'easy') {
        // 한 손가락으로 둘을 함께 움직인다. 간격은 저절로 맞춰진다.
        const wanted = pair.snap > 0 ? 286 : LOOSE_GAP;
        pair.gap += (wanted - pair.gap) * Math.min(1, dt * (pair.snap > 0 ? 20 : 9));
        const half = pair.gap / 2;
        const top = RUN * load();
        const middle = state.stun > 0 ? center() : pair.target != null
          ? center() + clamp((pair.target - center()) * Math.min(1, dt * 15), -top * dt, top * dt)
          : center() + pair.axis * 460 * load() * dt;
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
      state.sag = lerp(54, 7, tension * tension * (3 - 2 * tension)) + (Math.min(12, held().length * 5) + (load() < 1 ? 12 : 0)) * (1 - tension);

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
      for (const thing of state.things) updateThing(thing, dt);
      state.things = state.things.filter(thing => thing.state !== 'gone');
      for (const shroom of state.shrooms) shroom.squash = Math.max(0, shroom.squash - dt * 2.2);
      if (state.wind && state.status === 'playing') updateWind(dt);
      if (state.ptero) updatePtero(dt);
      if (state.king) updateKing(dt);
      if (state.dad) updateDad(dt);
      state.eggs = state.eggs.filter(egg => egg.state !== 'nested' && !(egg.state === 'hatch' && (egg.x < -60 || egg.x > state.width + 60)));

      if (state.status === 'playing') {
        const active = inPlay();
        const falling = active.filter(egg => egg.state !== 'held').length;
        const limit = state.rescued >= def.trio ? 3 : state.rescued >= def.pair ? 2 : 1;
        state.spawnIn -= dt;
        if (!falling && state.spawnIn > 0.7) state.spawnIn = 0.7;
        const normal = def.goal - (def.king ? 1 : 0);
        if (def.king && state.rescued === normal && !state.king && !state.things.length && !state.ptero) callKing();
        // 받으면 안 되는 것은 알이 한 번 들어온 다음부터 나온다
        if (def.hazard && state.rescued >= 1 && state.rescued < normal) {
          state.hazardIn -= dt;
          const flying = state.things.filter(thing => thing.kind !== 'star' && thing.state !== 'away' && thing.state !== 'landed').length;
          if (state.hazardIn <= 0 && flying < (progressNow() >= def.twin ? 2 : 1)) {
            state.hazardIn = spawnThing(def.hazard) ? lerp(def.every[0], def.every[1], progressNow()) / Math.max(0.85, state.ease) * (state.mode === 'easy' ? 1.15 : 1) : 0.4;
          }
          // 하트가 줄었을 때만 별똥별이 찾아온다
          if (state.hearts <= def.hearts - 2 && state.starsLeft > 0) {
            state.starIn -= dt;
            if (state.starIn <= 0) { if (spawnThing('star')) { state.starsLeft--; state.starIn = 12; } else state.starIn = 0.5; }
          }
          if (def.ptero && !state.ptero) {
            state.pteroIn -= dt;
            if (state.pteroIn <= 0 && callPtero()) state.pteroIn = lerp(def.ptero[0], def.ptero[1], random());
          }
        }
        if (state.spawnIn <= 0 && falling < limit && active.length < 3 && state.rescued + active.length < normal) {
          spawn();
          state.spawnIn = lerp(def.gap[0], def.gap[1], state.rescued / def.goal) / Math.max(0.85, state.ease);
        }
      }
    }

    // 스페이스 키나 쉬운 모드의 톡 누르기
    function snap() {
      if (state.status !== 'playing' || state.pair.snap > 0) return;
      if (state.mode === 'easy') { if (held().length) tossHeld(); else state.pair.snap = 0.42; } else state.pair.snap = 0.3;
    }

    const stars = () => (state.hearts >= def.hearts ? 3 : state.hearts >= 3 ? 2 : 1);

    placeNests();
    state.juan.x = (state.left + state.right - LOOSE_GAP) / 2;
    state.sian.x = state.juan.x + LOOSE_GAP;
    state.sag = 40;

    return {
      state, update, resize, callDad, snap, surfaceY, center, gap, reach, stars, held, nearestNest,
      setCrater(x, y) { crater.x = x; crater.y = y; },
      setCeiling(y) { ceiling = y; },
      spawnThing, callPtero, callKing,
      drain() { const list = state.events; state.events = []; return list; },
    };
  }

  return { create, STAGES, timeToNest, C: { FLOOR, HAND_Y, HEAD_Y, BODY, MIN_GAP, MAX_GAP, LOOSE_GAP, SNAP_GAP, TAUT_GAP, EGG_R, NEST_Y, NEST_HALF, NEST_INSET, DAD_HAND_Y, TOSS_G, DAD_CHARGES, SHROOM_TOP, HANG, KING_R, KING_HITS } };
});
