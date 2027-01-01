// 화면, 조작, 소리를 맡는다. 규칙은 sim.js에 있다.
(() => {
  'use strict';

  const { create, C, KINDS, STAGES, BOSS_ROUNDS, PAWS } = window.DinoWhackSim;
  const { frames, images: sheetSources } = window.DINO_WHACK_ATLAS;
  const audio = window.createDinoWhackAudio();
  const $ = id => document.getElementById(id);
  const shell = $('shell');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const INK = '#4a2a1a';
  const FONT = '"Jua","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  const TAU = Math.PI * 2;
  const STEP = 1 / 120;
  // way는 바라보는 쪽, stick은 늘어나는 자루의 색이다
  const KIDS = [
    { id: 'juan', name: '주안이', way: 1, stick: '#ffe08a', rib: '#e8903a' },
    { id: 'sian', name: '시안이', way: -1, stick: '#cfe8ff', rib: '#3f86dd' },
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const back = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; // 살짝 넘쳤다 돌아온다
  const rand = (a, b) => a + Math.random() * (b - a);
  const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  // 조금 오래된 아이폰에는 둥근 네모를 그리는 명령이 없다
  CanvasRenderingContext2D.prototype.roundRect ||= function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };

  const store = {
    get(key) { try { return localStorage.getItem('dino-whack-' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('dino-whack-' + key, value); } catch { /* 저장이 막힌 브라우저 */ } },
  };

  // ── 그림 ─────────────────────────────────────────────────
  const waiting = {};
  const art = {};
  function load(source) {
    waiting[source] ||= (() => {
      const image = new Image();
      image.src = source;
      return image.decode().then(() => { art[source] = image; }).catch(error => { delete waiting[source]; throw error; });
    })();
    return waiting[source];
  }
  // dirt는 흙먼지의 색, air는 떠다니는 것이다
  // edge는 화면 맨 아래의 색. 놀 때와 카드가 떠 있을 때
  const SCENES = [
    { dirt: ['#a8703f', '#7cb83f'], edge: ['#73a83a', '#345d3b'], air: { colors: ['#fff', '#ffe27a', '#ffc4d4'], fall: 0.03 }, tip: '공룡이 나오면 톡! 쳐서 알을 되찾아요' },
    { dirt: ['#6b5a38', '#8cc63f'], edge: ['#57a188', '#2a5a56'], air: { colors: ['#fff6b8', '#e8ffd0'], fall: -0.02, glow: true }, tip: '버섯 모자 밑에 눈이 보이면 공룡! 모자부터 날려요' },
    { dirt: ['#8a3d2a', '#ffb14a'], edge: ['#cd6247', '#53443f'], air: { colors: ['#ffb14a', '#ff6a2d'], fall: -0.05, glow: true }, tip: '화산이 쏘아 올린 공룡을 공중에서 잡아요' },
    { dirt: ['#5563ad', '#8ff0ff'], edge: ['#1b234c', '#152e41'], air: { colors: ['#bff6ff', '#d9c8ff'], fall: 0.015, glow: true }, tip: '노란 눈은 공룡, 파란 눈은 친구! 수정을 치면 환해져요' },
    { dirt: ['#4d5f78', '#fff3a0'], edge: ['#198091', '#144f59'], air: { colors: ['#fff3a0', '#d8ff9a'], fall: -0.012, glow: true }, tip: '조심해요, 대왕 티라노가 와요!' },
  ];
  const LESSON = { rex: '톡!', baby: '친구예요! 치면 안 돼요', trike: '단단해요! 두 번 톡톡', gold: '황금 공룡! 알 세 개', hat: '모자부터 톡!', shroom: '진짜 버섯이에요', launch: '떠 있을 때 톡!', rock: '앗, 뜨거워요! 치지 마세요', crystal: '톡! 치면 환해져요' };
  const bgOf = index => `assets/bg-${STAGES[index].id}.webp`;
  const loadStage = index => Promise.all([load(sheetSources[0]), load(bgOf(index)), ...(index ? [load(sheetSources[1])] : []), ...(STAGES[index].boss ? [load(sheetSources[2])] : [])]);

  // ── 놀이 상태 ────────────────────────────────────────────
  let screen = 'title'; // title 첫 화면, map 지도, play 놀이
  let duo = false;
  let stage = 0;
  let sim = null;
  let phase = 'idle';   // count 세는 중, run 노는 중, end 끝남
  let clock = 0;
  let time = 0;
  let counted = 0;
  let paused = false;
  let gloom = 0;        // 어두운 정도
  let shake = 0;
  let pulse = 0;        // 알 숫자가 커졌다 작아진다
  let eggsShown = 0;
  let laugh = 0;        // 대왕이 웃는 시간
  let slamming = null;  // 왕뿅망치를 휘두르는 중
  let kids = [];
  let bits = [];
  let words = [];
  let eggs = [];        // 날아가는 알

  // ── 자리 ─────────────────────────────────────────────────
  const view = { w: 0, h: 0, ratio: 1, k: 1, wide: true };
  let holeAt = [];
  const gloomSheet = document.createElement('canvas');

  function layout() {
    const box = shell.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const { width: w, height: h } = box;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5, 2400 / Math.max(w, h));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    gloomSheet.width = Math.ceil(w / 4);
    gloomSheet.height = Math.ceil(h / 4);
    const wide = w > h;
    const k = wide ? clamp(Math.min(h / 390, w / 844), 0.84, 1.9) : clamp(w / 390, 0.84, 1.8);
    const safe = getComputedStyle($('safeArea'));
    // 아이폰 홈 화면에서 막 열려 화면이 아직 짧으면 그만큼 아래에 띠가 있다
    const gap = window.screen.height - window.innerHeight;
    const short = navigator.standalone && h > w && Math.abs(window.screen.width - w) < 2 && parseFloat(safe.paddingTop) > 0 && gap > 0 && gap <= 100;
    document.documentElement.style.setProperty('--band', `${short ? gap : 0}px`);
    const inset = side => parseFloat(safe[`padding${side}`]) || 0;
    const [inL, inR, inT, inB] = ['Left', 'Right', 'Top', 'Bottom'].map(inset);
    const rows = sim ? sim.rule.rows : 2;
    const top = Math.max(wide ? 8 : 12, inT + (wide ? 0 : 4));
    const pauseSize = Math.max(44, 48 * k);
    const hud = top + pauseSize + 4 * k; // 위쪽 정보가 끝나는 곳
    // 아이의 키. 가로에서는 양옆에, 세로에서는 아래 양쪽에 선다
    const kid = wide ? Math.min(h * 0.47, (w - inL - inR) * 0.235) : Math.min(h * 0.235, w * 0.5);
    const foot = h - Math.max(wide ? 8 : 14, inB * 0.55 + 2); // 발은 홈 표시줄 가까이 내려도 된다
    const side = wide ? Math.max(inL, 4) + kid * 0.34 : w * 0.21;
    const sideR = wide ? w - Math.max(inR, 4) - kid * 0.34 : w * 0.79;
    const left = wide ? side + kid * 0.2 : 6;
    const right = wide ? sideR - kid * 0.2 : w - 6;
    const colW = Math.min((right - left) / 3, wide ? h * 0.56 : h * 0.24);
    const cx = (left + right) / 2;
    const holeW = Math.min(colW * 0.97, wide ? h * (rows === 3 ? 0.37 : 0.44) : h * 0.2);
    const size = holeW * (wide ? 0.86 : 1.04); // 공룡의 키
    const near = wide ? foot - holeW * 0.26 : foot - kid * 1.14 - holeW * 0.2;
    // 세로에서는 뒷줄이 먼 산에 걸치지 않게 땅이 시작되는 곳보다 아래에 둔다
    const far = Math.max(hud + size * (rows === 3 ? 0.72 : 0.9) * 0.86 + (wide ? 4 : 10), wide ? 0 : h * 0.31);
    const step = Math.min((near - far) / (rows - 1), size * 1.75);
    const base = wide ? near : (near + far + step * (rows - 1)) / 2;
    holeAt = Array.from({ length: rows * 3 }, (_, i) => {
      const row = Math.floor(i / 3);
      const s = lerp(rows === 3 ? 0.84 : 0.9, 1, row / (rows - 1));
      return { x: cx + ((i % 3) - 1) * colW * lerp(0.93, 1, row / (rows - 1)), y: base - (rows - 1 - row) * step, s, w: holeW * s, size: size * s };
    });
    const slam = Math.round(clamp((wide ? 68 : 82) * k, 60, 130));
    const slamX = wide ? w - Math.max(12, inR) - slam : w / 2 - slam / 2;
    const slamY = wide ? hud + 4 * k : Math.min(foot - 6 * k, h - inB) - slam;
    Object.assign(view, { w, h, ratio, k, wide, inL, inR, inT, inB, top, hud, kid, foot, kidX: [side, sideR], colW, cx, holeW, size, step, pauseSize, slam, slamX, slamY });
    const pause = $('pauseButton');
    shell.style.setProperty('--k', k);
    shell.style.setProperty('--vh', `${h / 100}px`);
    shell.style.setProperty('--free', `${h - inT - inB}px`);
    pause.style.left = `${w - Math.max(12, inR) - pauseSize}px`;
    pause.style.top = `${top}px`;
    const button = $('slamButton');
    button.style.setProperty('--slam', `${slam}px`);
    button.style.left = `${slamX}px`;
    button.style.top = `${slamY}px`;
    for (const who of [0, 1]) if (kids[who]) { kids[who].mode = 'rest'; }
  }
  // 대왕은 가운데 큰 구멍에서 나온다
  function bossSpot() {
    const mid = holeAt[4];
    const size = Math.min(view.colW * 1.45, (mid.y - view.hud) * 1.28, view.h * 0.62);
    return { x: mid.x, y: mid.y + view.step * 0.42, size, w: size * 1.16 };
  }
  const colX = (x, row) => { const a = holeAt[row * 3]; const b = holeAt[row * 3 + 2]; return lerp(a.x, b.x, x / 2); };

  // ── 나와 있는 것의 자리와 모양 ────────────────────────────
  const SHOW = { raptor: 0.72, rex: 0.68, gold: 0.68, trike: 0.74, baby: 0.84, shroom: 0.78, crystal: 0.86 };
  function look(a) {
    const spot = holeAt[a.hole];
    const size = spot.size * (a.kind === 'baby' ? 0.96 : 1);
    if (a.phase === 'fly' || a.phase === 'tumble') {
      const row = Math.floor(a.hole / 3);
      const roof = view.hud + size * 0.62;
      let x = colX(a.x, row);
      let y = spot.y - a.z * (spot.y - roof);
      let turn = Math.sin(a.t * 3.4) * 0.3 * (a.spin || 0);
      let name = a.kind === 'rock' ? 'rock' : a.kind === 'baby' ? 'baby-fly' : `${a.kind}-fly`;
      let sx = 1;
      if (a.kind === 'rock') turn = a.t * 2.4 * (a.spin < 0 ? -1 : 1);
      if (a.phase === 'tumble') {
        const way = a.x < 1 ? -1 : 1;
        if (a.kind === 'baby') name = 'baby-cry';
        else if (a.kind !== 'rock') name = `${a.kind}-ball`;
        x += way * a.t * size * 1.3;
        y += (-2.4 * a.t + 5.2 * a.t * a.t) * size;
        turn = a.kind === 'baby' ? 0 : way * a.t * 9;
        sx = 1 - a.t * 0.35;
        if (a.kind === 'baby') return { name, x, y: y + size * 0.5, size: size * sx, turn, sx: 1, sy: 1, aim: { x, y }, mid: { x, y }, r: 0 };
      }
      const low = a.phase === 'fly' && a.z < 0.4;
      return { name, x, y, size: size * (a.kind === 'rock' ? 0.8 : 1.02) * sx, turn, sx: 1, sy: 1, clip: low ? holeAt[row * 3 + clamp(Math.round(a.x), 0, 2)] : null, aim: { x, y: y - size * 0.34 }, mid: { x, y }, r: Math.max(46, size * 0.56) };
    }
    const show = a.hat ? 0.56 : SHOW[a.kind] || 0.7;
    let out = 0;
    let sx = 1;
    let sy = 1;
    let turn = 0;
    let name = a.kind;
    if (a.phase === 'rise') { const t = clamp(a.t / C.rise, 0, 1); out = back(t); sy = 1 + Math.sin(t * Math.PI) * 0.1; }
    else if (a.phase === 'up') {
      out = 1;
      turn = a.kind === 'crystal' || a.kind === 'shroom' ? 0 : Math.sin(time * 4.2 + a.id) * 0.05;
      sy = 1 + Math.sin(time * 6 + a.id * 2) * 0.018;
      const since = sim.state.time - (a.jolt ?? -9);
      if (since < 0.28) { const q = Math.sin((since / 0.28) * Math.PI); sy -= q * 0.24; sx += q * 0.16; }
    } else if (a.phase === 'sink') out = 1 - ease(clamp(a.t / C.sink, 0, 1)) * 1.12;
    else if (a.phase === 'hit') {
      const q = a.t < 0.09 ? a.t / 0.09 : Math.max(0, 1 - (a.t - 0.09) / 0.16);
      sy = 1 - q * 0.38;
      sx = 1 + q * 0.24;
      const span = a.kind === 'baby' ? 1.1 : C.bonk;
      out = 1 - ease(clamp((a.t - span * 0.58) / (span * 0.42), 0, 1)) * 1.12;
      if (KINDS[a.kind].eggs) { name = `${a.kind}-bonk`; turn = Math.sin(a.t * 24) * 0.06; }
      else if (a.kind === 'baby') { name = 'baby-cry'; turn = Math.sin(a.t * 30) * 0.04; }
    }
    const lip = spot.y + spot.w * 0.06;
    const y = lip + (1 - show * out) * size;
    const top = lip - show * size * clamp(out, 0, 1) * sy;
    return { name, x: spot.x, y, size, turn, sx, sy, clip: spot, aim: { x: spot.x, y: top + size * 0.1 }, mid: { x: spot.x, y: lip - show * size * 0.5 }, r: Math.max(44, size * 0.55), out, top };
  }

  // ── 알갱이, 떠오르는 글자 ─────────────────────────────────
  function burst(type, x, y, count, { speed = 200, up = 0, life = 0.6, size = 8, g = 600, colors = ['#ffd15c'], wide = 6, name } = {}) {
    const unit = view.size / 130;
    for (let i = 0; i < count && bits.length < 240; i++) {
      const a = rand(0, TAU);
      const v = speed * rand(0.35, 1) * unit;
      const span = life * rand(0.65, 1.25);
      bits.push({ type, name, x: x + rand(-wide, wide) * unit, y: y + rand(-wide, wide) * unit * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up * unit, g: g * unit, life: span, span, size: size * rand(0.65, 1.25) * unit, color: colors[i % colors.length], turn: rand(0, TAU), spin: rand(-8, 8) });
    }
  }
  function say(text, x, y, { color = '#fff', size = 0.3, life = 0.8 } = {}) {
    if (words.length > 9) words.shift();
    words.push({ text, x, y, color, size: Math.max(19, view.size * size), life, span: life });
  }
  function sendEgg(x, y, kind, delay = 0) {
    const names = ['egg-green', 'egg-orange', 'egg-blue', 'egg-purple'];
    eggs.push({ name: kind === 'gold' ? 'egg-gold' : names[Math.floor(Math.random() * 4)], x, y, t: -delay, side: rand(-60, 60) });
  }
  const PARTY = ['#ffd15c', '#ee6f61', '#58b7e8', '#8cc63f', '#b884dd', '#ffffff'];
  const STARS = ['#ffe27a', '#fff', '#ffc23d'];

  // ── 아이와 망치 ───────────────────────────────────────────
  // rest 들고 있기, strike 내리치기, press 눌린 채, away 거두기
  const newKid = () => ({ mode: 'rest', t: 0, x: 0, y: 0, turn: 0, fx: 0, fy: 0, tx: 0, ty: 0, big: 1, mood: null, moodLeft: 0 });
  const poseOf = who => {
    const kid = kids[who];
    if (phase === 'end' && clock > 0.25) return sim.state.won ? 'cheer' : 'oops';
    if (slamming) return slamming.t < slamming.at ? 'raise' : 'smash';
    if (sim && sim.state.kids[who].hot > 0) return 'hot';
    if (kid.mode === 'strike' || kid.mode === 'press') return 'smash';
    if (kid.mood) return kid.mood;
    if (kid.mode === 'away') return kid.t < 0.1 ? 'raise' : 'ready';
    return 'ready';
  };
  function gripOf(who, pose = poseOf(who)) {
    const f = frames[`${KIDS[who].id}-${pose}`];
    const s = view.kid / f.unit;
    const [gx, gy] = f.grip || frames[`${KIDS[who].id}-ready`].grip;
    return { x: view.kidX[who] + (gx - f.ax) * s, y: view.foot + (gy - f.ay) * s };
  }
  function restAt(who) {
    const grip = gripOf(who);
    return { x: grip.x + KIDS[who].way * view.kid * 0.1, y: grip.y - view.kid * 0.4 + Math.sin(time * 3 + who * 2) * view.kid * 0.012 };
  }
  function swing(who, x, y) {
    const kid = kids[who];
    if (kid.mode === 'rest') Object.assign(kid, restAt(who));
    kid.mood = null;
    Object.assign(kid, { mode: 'strike', t: 0, fx: kid.x, fy: kid.y, fturn: kid.turn, tx: x, ty: y });
  }
  function moveKid(who, dt) {
    const kid = kids[who];
    const way = KIDS[who].way;
    kid.t += dt;
    if (kid.moodLeft > 0) { kid.moodLeft -= dt; if (kid.moodLeft <= 0) kid.mood = null; }
    const rest = restAt(who);
    const grip = gripOf(who);
    const restTurn = Math.atan2(rest.y - grip.y, rest.x - grip.x) - (way < 0 ? -Math.PI : 0);
    if (slamming) {
      const { t, at } = slamming;
      const ground = holeAt[view.wide && holeAt.length > 6 ? 3 : 0];
      const high = { x: grip.x + way * view.kid * 0.1, y: grip.y - view.kid * 0.62 };
      const land = { x: view.cx + (who ? 1 : -1) * view.colW * 0.62, y: ground.y - view.kid * 0.1 };
      if (t < at) { const q = ease(t / at); kid.big = lerp(1, 2.3, q); kid.x = lerp(kid.x, high.x, q); kid.y = lerp(kid.y, high.y, q); kid.turn = lerp(kid.turn, way * -1.3, q); }
      else if (t < at + 0.1) { const q = (t - at) / 0.1; kid.x = lerp(high.x, land.x, q); kid.y = lerp(high.y, land.y, q * q); kid.turn = lerp(way * -1.3, 0, q); }
      else { kid.x = land.x; kid.y = land.y; kid.turn = 0; kid.big = lerp(2.3, 1, clamp((t - at - 0.45) / 0.25, 0, 1)); }
      kid.mode = 'away'; kid.t = 0; kid.fx = kid.x; kid.fy = kid.y; kid.fturn = kid.turn;
      return;
    }
    kid.big = 1;
    if (kid.mode === 'strike') {
      const q = clamp(kid.t / 0.065, 0, 1);
      kid.x = lerp(kid.fx, kid.tx, q);
      kid.y = lerp(kid.fy, kid.ty, q * q) - Math.sin(q * Math.PI) * view.kid * 0.16;
      kid.turn = lerp(kid.fturn || 0, way * 0.14, q);
      if (q >= 1) { kid.mode = 'press'; kid.t = 0; }
    } else if (kid.mode === 'press') {
      kid.x = kid.tx; kid.y = kid.ty; kid.turn = way * 0.14;
      if (kid.t > 0.11) { kid.mode = 'away'; kid.t = 0; kid.fx = kid.x; kid.fy = kid.y; kid.fturn = kid.turn; }
    } else if (kid.mode === 'away') {
      const q = ease(clamp(kid.t / 0.2, 0, 1));
      kid.x = lerp(kid.fx, rest.x, q);
      kid.y = lerp(kid.fy, rest.y, q);
      kid.turn = lerp(kid.fturn || 0, restTurn, q);
      if (q >= 1) kid.mode = 'rest';
    } else { kid.x = rest.x; kid.y = rest.y; kid.turn = restTurn; }
  }
  const mood = (who, name, seconds) => { kids[who].mood = name; kids[who].moodLeft = seconds; };

  // ── 치기 ─────────────────────────────────────────────────
  const playing = () => screen === 'play' && phase === 'run' && !paused && !slamming;
  const hammerH = () => view.kid * 0.3;
  function strikeActor(a) {
    const at = look(a).aim;
    const done = sim.hit(a.id);
    if (done && done.result !== 'blocked') swing(done.who, at.x, at.y - hammerH() * 0.3);
    return Boolean(done);
  }
  function strikePaw(i) {
    const spot = holeAt[PAWS[i]];
    const done = sim.hitPaw(i);
    if (done && done.result !== 'blocked') swing(done.who, spot.x, spot.y - spot.w * 0.5);
    return Boolean(done);
  }
  function strikeHead(x) {
    const b = bossSpot();
    const at = clamp(x, b.x - b.size * 0.28, b.x + b.size * 0.28);
    const done = sim.hitHead(1 + (at - b.x) / view.colW);
    if (done) swing(done.who, at, b.y - b.size * 0.66);
    return Boolean(done);
  }
  function strikeGround(x, y) {
    const done = sim.miss(1 + (x - view.cx) / view.colW);
    if (!done || done.result === 'blocked') return;
    swing(done.who, x, y - hammerH() * 0.4);
    mood(done.who, 'oops', 0.6); // 헛치면 멋쩍어한다
    burst('dot', x, y, 5, { speed: 120, up: 80, size: 5, life: 0.4, colors: SCENES[stage].dirt });
  }
  // 누른 자리에서 가장 가까운 것을 친다. 손가락은 크니 조금 벗어나도 맞은 것으로 친다
  function tap(x, y) {
    if (!playing()) return;
    const boss = sim.state.boss;
    if (boss) {
      const b = bossSpot();
      if (boss.phase === 'stun' && Math.abs(x - b.x) < b.size * 0.72 && y > b.y - b.size * 1.05 && y < b.y + b.size * 0.3) { strikeHead(x); return; }
      if (boss.phase === 'guard') for (const i of [0, 1]) {
        const spot = holeAt[PAWS[i]];
        if (Math.abs(x - spot.x) < view.colW * 0.52 && Math.abs(y - (spot.y - spot.w * 0.2)) < Math.max(56, view.step * 0.62)) { strikePaw(i); return; }
      }
    }
    let best = null;
    let near = 1.3;
    for (const a of sim.state.actors) {
      if (!sim.open(a)) continue;
      const at = look(a);
      const good = KINDS[a.kind].eggs || a.kind === 'crystal';
      const d = (Math.hypot(x - at.mid.x, y - at.mid.y) / at.r) * (good ? 0.85 : 1.1);
      if (d < near) { near = d; best = a; }
    }
    if (best) { strikeActor(best); return; }
    if (y < view.hud || (!view.wide && y > view.foot - view.kid * 0.95)) return;
    if (view.wide && (x < view.kidX[0] + view.kid * 0.12 || x > view.kidX[1] - view.kid * 0.12)) return;
    strikeGround(x, y);
  }
  // 키보드로 구멍을 고른 경우
  function tapHole(i) {
    if (!playing() || i >= holeAt.length) return;
    const boss = sim.state.boss;
    if (boss?.phase === 'stun' && [1, 4, 7].includes(i)) { strikeHead(holeAt[i].x); return; }
    if (boss?.phase === 'guard' && PAWS.includes(i)) { strikePaw(PAWS.indexOf(i)); return; }
    const open = sim.state.actors.filter(a => sim.open(a));
    const a = open.find(one => one.hole === i && one.phase !== 'fly') || open.find(one => one.phase === 'fly' && Math.round(one.x) === i % 3);
    if (a) strikeActor(a); else strikeGround(holeAt[i].x, holeAt[i].y);
  }
  function startSlam() {
    if (!playing() || sim.state.gauge < 1) return;
    slamming = { t: 0, at: 0.36 };
    for (const who of [0, 1]) { const kid = kids[who]; if (kid.mode === 'rest') Object.assign(kid, restAt(who)); }
    audio.play.wind();
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const box = canvas.getBoundingClientRect();
    tap(event.clientX - box.left, event.clientY - box.top);
  });
  $('slamButton').addEventListener('pointerdown', event => { event.preventDefault(); startSlam(); });
  $('slamButton').addEventListener('click', event => { if (event.detail === 0) startSlam(); });
  const NUMPAD = { Numpad7: 0, Numpad8: 1, Numpad9: 2, Numpad4: 3, Numpad5: 4, Numpad6: 5, Numpad1: 6, Numpad2: 7, Numpad3: 8 };
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || screen !== 'play' || event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyP') { if (phase === 'end') return; if (paused) resume(); else pause(); return; }
    if (paused || phase !== 'run') return;
    if (event.code === 'Space') { event.preventDefault(); startSlam(); return; }
    const digit = /^Digit([1-9])$/.exec(event.code);
    const hole = digit ? Number(digit[1]) - 1 : NUMPAD[event.code];
    if (hole === undefined) return;
    event.preventDefault();
    tapHole(hole);
  });

  // ── 시작과 끝 ────────────────────────────────────────────
  // 아이폰 홈 화면에서 막 열리면 맨 아래에 그릴 수 없는 띠가 잠깐 남는다 (style.css의 뿌리 높이 참고). 띠를 바로 위와 같은 색으로 맞춘다
  function paintEdge() {
    const color = screen === 'title' ? (view.wide ? '#899a42' : '#678726') : screen === 'map' ? '#d9f3d2' : SCENES[stage].edge[$('card').hidden ? 0 : 1];
    document.documentElement.style.background = color;
    document.querySelector('meta[name=theme-color]').content = color;
  }
  function show(next) {
    screen = next;
    shell.dataset.screen = next;
    paintEdge();
    $('titleScreen').inert = next !== 'title';
    $('mapScreen').inert = next !== 'map';
  }
  function enterFullscreen() {
    if (document.fullscreenElement || window.navigator.standalone) return;
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (request) Promise.resolve(request.call(root)).catch(() => {});
  }
  let asked = 0;
  async function enter(index) {
    audio.unlock();
    audio.play.tap();
    if (coarse) enterFullscreen();
    const ask = ++asked;
    const slow = setTimeout(() => { $('wait').textContent = '그림 불러오는 중…'; $('wait').hidden = false; }, 250);
    try { await loadStage(index); } catch {
      if (ask === asked) { $('wait').textContent = '그림을 불러오지 못했어요. 다시 눌러 주세요.'; $('wait').hidden = false; }
      return;
    } finally { clearTimeout(slow); }
    if (ask !== asked) return;
    $('wait').hidden = true;
    stage = index;
    begin();
    // 다음 스테이지의 그림과 음악을 미리 받는다
    setTimeout(() => { if (STAGES[index + 1]) { loadStage(index + 1).catch(() => {}); audio.preload(index + 1); } }, 2500);
  }
  const INTRO = 2.2; // 단계 이름과 방법을 보여 주는 시간
  function begin(seed) {
    sim = create({ stage, duo, seed });
    kids = [newKid(), newKid()];
    bits = [];
    words = [];
    eggs = [];
    slamming = null;
    gloom = shake = pulse = eggsShown = laugh = 0;
    phase = 'count';
    clock = -INTRO;
    counted = 0;
    paused = false;
    $('introTitle').textContent = `${stage + 1}단계 ${sim.rule.name}`;
    $('introTip').textContent = SCENES[stage].tip;
    $('intro').hidden = false;
    $('card').hidden = true;
    shell.classList.remove('over');
    show('play');
    layout();
    updateButton();
    audio.start(stage);
  }
  function announce(text) {
    const el = $('announcement');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  function updateButton() {
    const ready = sim.state.gauge >= 1 && phase === 'run' && !slamming;
    const button = $('slamButton');
    button.querySelector('.fill').style.strokeDashoffset = 100 - sim.state.gauge * 100;
    if (ready !== !button.disabled) { button.disabled = !ready; button.classList.toggle('on', ready); if (ready) audio.play.ready(); }
  }

  // ── 일시정지와 결과 카드 ──────────────────────────────────
  let mainAction = () => {};
  function openCard({ title, text = '', main, action, pose = null, stars = 0, again = true }) {
    $('cardTitle').textContent = title;
    $('cardText').textContent = text;
    $('cardMain').textContent = main;
    mainAction = action;
    $('cardRestart').hidden = !again;
    $('cardMapButton').hidden = action === openMap;
    $('stars').hidden = !stars;
    $('stars').innerHTML = stars ? [1, 2, 3].map(n => star(n <= stars)).join('') : '';
    $('stars').setAttribute('aria-label', stars ? `별 ${stars}개` : '');
    $('cardArt').hidden = !pose;
    $('card').firstElementChild.classList.toggle('win', Boolean(pose));
    if (pose) portrait($('cardArt'), pose);
    $('card').hidden = false;
    paintEdge();
    $('cardMain').focus({ preventScroll: true });
  }
  function pause() {
    if (screen !== 'play' || paused || phase === 'end') return;
    paused = true;
    audio.pause();
    openCard({ title: '잠깐 쉬어요', text: SCENES[stage].tip, main: '이어서 하기', action: resume });
  }
  function resume() {
    $('card').hidden = true;
    paintEdge();
    paused = false;
    audio.resume();
  }
  function finish() {
    const { state, goals, rule } = sim;
    const stars = sim.stars();
    const last = stage === STAGES.length - 1;
    const newBest = state.won && keep(stars, state.eggs);
    const tally = `주안이 ${state.kids[0].score}마리 · 시안이 ${state.kids[1].score}마리`;
    const next = stars < 3 && state.won ? `\n알 ${goals[stars]}개를 모으면 별 ${stars + 1}개!` : '';
    if (state.won) for (let i = 0; i < stars; i++) setTimeout(() => audio.play.star(i), 250 + i * 220);
    openCard({
      title: state.won ? (last ? '대왕을 이겼어요!' : '알을 되찾았어요!') : rule.boss ? '대왕이 달아났어요' : '아깝다!',
      text: state.won
        ? `되찾은 알 ${state.eggs}개${newBest ? ' (새 기록!)' : ''}\n${tally}${last && stars === 3 ? '\n다섯 곳의 알을 모두 지켰어요!' : next}`
        : rule.boss ? `${BOSS_ROUNDS}번 가운데 ${state.boss?.round || 0}번 성공했어요. 두 손을 함께 쳐 봐요!\n${tally}` : `알이 ${goals[0] - state.eggs}개 모자라요. 다시 해 볼까요?\n${tally}`,
      main: !state.won ? '다시 도전' : last ? '지도 보기' : '다음 스테이지',
      action: !state.won ? () => enter(stage) : last ? openMap : () => enter(stage + 1),
      pose: state.won ? 'cheer' : 'oops',
      stars,
      again: state.won,
    });
  }
  function leave() {
    asked += 1;
    paused = false;
    sim = null;
    phase = 'idle';
    for (const id of ['card', 'wait', 'intro']) $(id).hidden = true;
    audio.stop();
    audio.resume();
  }
  function toTitle() { leave(); show('title'); }

  // ── 지도 ─────────────────────────────────────────────────
  // 별과 가장 많이 되찾은 알을 혼자서와 둘이서로 나눠 이 기기에 저장한다
  const listOf = key => { try { const list = JSON.parse(store.get(key)); return Array.isArray(list) ? list : []; } catch { return []; } };
  const way = () => (duo ? 'duo' : 'solo');
  const cleared = index => Boolean(listOf('stars-solo')[index] || listOf('stars-duo')[index]);
  const opened = () => { let n = 0; while (n < STAGES.length - 1 && cleared(n)) n += 1; return n; };
  function keep(stars, count) {
    let fresh = false;
    for (const [key, value] of [[`stars-${way()}`, stars], [`best-${way()}`, count]]) {
      const list = listOf(key);
      if (key.startsWith('best')) fresh = Boolean(list[stage]) && value > list[stage];
      list[stage] = Math.max(list[stage] || 0, value);
      store.set(key, JSON.stringify(Array.from(list, one => one || 0)));
    }
    return fresh;
  }
  const star = on => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${on ? 'on' : ''}"><path d="M12 2l3 6.500 7 .9-5.200 4.900L18.200 21.500 12 18l-6.200 3.500 1.400-7.200L2 9.400l7-.9z"/></svg>`;
  const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true" class="lock"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.500A1.500 1.500 0 0 1 20 11.500v8a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19.500v-8A1.500 1.500 0 0 1 5.500 10zm2.500 0h5V7a2.500 2.500 0 0 0-5 0z"/></svg>';
  function openMap() {
    leave();
    const last = opened();
    const stars = listOf(`stars-${way()}`);
    const best = listOf(`best-${way()}`);
    $('mapTitle').textContent = duo ? '둘이서 어디로 갈까요?' : '어디로 잡으러 갈까요?';
    $('mapList').replaceChildren(...STAGES.map((def, i) => {
      const tile = document.createElement('button');
      const locked = i > last;
      tile.type = 'button';
      tile.className = 'map-tile' + (locked ? ' locked' : i === last && !cleared(i) ? ' next' : '');
      tile.disabled = locked;
      tile.style.setProperty('--at', i);
      tile.setAttribute('aria-label', `${i + 1}단계 ${def.name}, ${locked ? '아직 잠겨 있어요' : `별 ${stars[i] || 0}개${best[i] ? `, 최고 알 ${best[i]}개` : ''}`}`);
      tile.innerHTML = `<span class="map-picture"></span><b>${i + 1}</b><span class="map-text"><strong>${def.name}</strong><span class="map-stars">${locked ? LOCK : [1, 2, 3].map(n => star(n <= (stars[i] || 0))).join('')}</span></span>`;
      tile.addEventListener('click', () => enter(i));
      return tile;
    }));
    show('map');
    loadStage(last).catch(() => {});
    audio.preload(last);
  }

  // ── 규칙에서 온 소식 ──────────────────────────────────────
  function react(event) {
    const { type, a, who } = event;
    const at = a && look(a);
    const dirt = SCENES[stage].dirt;
    if (type === 'pop') { audio.play.pop(); burst('dot', at.x, holeAt[a.hole].y, 6, { speed: 150, up: 130, size: 6, life: 0.45, colors: dirt }); }
    else if (type === 'launch') {
      const spot = holeAt[a.hole];
      audio.play.launch();
      burst('dot', spot.x, spot.y, 16, { speed: 210, up: 320, size: 8, life: 0.6, colors: ['#ffb14a', '#ff6a2d', '#ffe27a'] });
      burst('puff', spot.x, spot.y, 5, { speed: 70, up: 40, size: 20, g: -60, life: 0.8, colors: ['#fff3df', '#ffd9b0'] });
    } else if (type === 'catch') {
      audio.play.bonk(event.combo);
      if (a.kind === 'gold') audio.play.gold();
      if (coarse) navigator.vibrate?.(18);
      burst('star', at.aim.x, at.aim.y, a.kind === 'gold' ? 16 : 8, { speed: 330, size: 11, life: 0.55, g: 500, colors: STARS });
      bits.push({ type: 'ring', x: at.aim.x, y: at.aim.y, size: view.size * 0.3, life: 0.24, span: 0.24, color: '#fff', vx: 0, vy: 0, g: 0, turn: 0, spin: 0 });
      say(event.gain > 1 ? `뿅! +${event.gain}` : '뿅!', at.aim.x, at.aim.y - view.size * 0.16, { color: a.kind === 'gold' ? '#ffd15c' : '#fff' });
      for (let i = 0; i < event.gain; i++) sendEgg(at.mid.x, at.mid.y, a.kind, 0.1 + i * 0.09);
    } else if (type === 'streak') { audio.play.streak(); say(`${event.combo}연속! 알 하나 더`, view.cx, view.hud + view.size * 0.5, { color: '#ffd15c', size: 0.36, life: 1.3 }); sendEgg(view.cx, view.hud + view.size * 0.5, 'gold', 0.2); }
    else if (type === 'hat') { audio.play.hat(); burst('sprite', at.x, at.top, 1, { name: 'cap', speed: 90, up: 520, life: 1, g: 900, size: 130 }); say('훌렁!', at.x, at.top - view.size * 0.1); }
    else if (type === 'tough') { audio.play.tough(); burst('star', at.aim.x, at.aim.y, 4, { speed: 240, size: 9, life: 0.4, colors: ['#fff', '#bfe0ff'] }); say('한 번 더!', at.aim.x, at.aim.y - view.size * 0.12, { color: '#bfe6ff' }); }
    else if (type === 'cry') {
      audio.play.cry();
      mood(who, 'oops', 0.9);
      laugh = 1.2;
      say('앗, 친구였어!', at.x, at.mid.y - view.size * 0.5, { color: '#ffb3c4', life: 1.1 });
      pulse = -1;
    } else if (type === 'puff') { audio.play.puff(); mood(who, 'oops', 0.6); burst('puff', at.mid.x, at.mid.y, 10, { speed: 130, size: 26, g: -40, life: 0.9, colors: ['#f4e3c0', '#ffd6cf', '#fff6e0'] }); say('푸쉬익~ 버섯이었네', at.x, at.mid.y - view.size * 0.5, { life: 1 }); }
    else if (type === 'burn') { audio.play.burn(); shake = 0.2; burst('dot', at.x, at.y, 14, { speed: 260, size: 8, colors: ['#ffb14a', '#ff6a2d', '#ffe27a'] }); say('앗 뜨거!', at.x, at.y - view.size * 0.3, { color: '#ffb14a', life: 1 }); }
    else if (type === 'blocked') { audio.play.blocked(); say('호호~ 식히는 중', view.kidX[who], view.foot - view.kid * 1.08, { color: '#ffb14a', size: 0.22, life: 0.7 }); }
    else if (type === 'light') { audio.play.light(); burst('star', at.mid.x, at.mid.y, 14, { speed: 360, size: 10, life: 0.8, g: 120, colors: ['#bff6ff', '#d9c8ff', '#fff'] }); say('환해졌다!', at.x, at.mid.y - view.size * 0.5, { color: '#bff6ff', life: 1 }); }
    else if (type === 'miss') audio.play.miss();
    else if (type === 'paw') {
      const spot = holeAt[PAWS[event.i]];
      audio.play.paw();
      burst('star', spot.x, spot.y - spot.w * 0.4, 7, { speed: 280, size: 10, life: 0.5, colors: STARS });
      say('아야!', spot.x, spot.y - spot.w * 0.7, { life: 0.7 });
    } else if (type === 'head') {
      const b = bossSpot();
      audio.play.head(event.hits);
      shake = Math.max(shake, 0.14);
      burst('star', kids[who].tx || b.x, b.y - b.size * 0.5, 9, { speed: 360, size: 12, life: 0.55, colors: STARS });
      say(['콩!', '뿅!', '쿵!'][event.hits % 3], b.x + rand(-0.25, 0.25) * b.size, b.y - b.size * 0.85, { size: 0.36 });
    } else if (type === 'boss') {
      const b = bossSpot();
      if (event.phase === 'rise') {
        audio.play.rumble();
        setTimeout(() => audio.play.roar(), 700);
        announce('대왕 티라노!');
        shake = 1.1;
        burst('dot', b.x, b.y, 30, { speed: 330, up: 300, size: 11, life: 1, colors: ['#4d5f78', '#7d8da6', '#2c3b52'] });
      } else if (event.phase === 'stun') { audio.play.dizzy(); shake = 0.3; }
      else if (event.phase === 'guard' && sim.state.boss.round + sim.state.boss.hits + sim.state.time > 0 && laugh <= 0 && clock > 2) laugh = 1;
      else if (event.phase === 'ouch') { audio.play.roar(); shake = 0.4; for (let i = 0; i < 3; i++) sendEgg(b.x, b.y - b.size * 0.4, '', i * 0.12); say(`${BOSS_ROUNDS - sim.state.boss.round}번 남았어요!`, b.x, b.y - b.size * 1.02, { color: '#ffd15c', size: 0.34, life: 1.3 }); }
      else if (event.phase === 'beaten') { shake = 0.5; for (let i = 0; i < 6; i++) sendEgg(b.x, b.y - b.size * 0.4, i === 5 ? 'gold' : '', i * 0.13); }
    } else if (type === 'end') {
      phase = 'end';
      clock = 0;
      shell.classList.add('over');
      updateButton();
      if (sim.state.won) { announce(sim.rule.boss ? '대왕 항복!' : '그만! 성공!'); audio.play.clear(); } else { announce('그만!'); audio.play.over(); }
    }
  }

  function update(dt) {
    time += dt;
    if (phase === 'count') {
      clock += dt;
      if (clock >= 0) $('intro').hidden = true;
      const n = clock < 0 ? -1 : Math.floor(clock / 0.75);
      if (n >= counted && counted < 4) {
        announce(['3', '2', '1', '시작!'][counted]);
        if (counted < 3) audio.play.count(); else audio.play.go();
        counted += 1;
        if (counted === 4) { phase = 'run'; clock = 0; }
      }
    } else if (phase === 'run') {
      const before = Math.ceil(sim.state.left);
      clock += dt;
      for (let left = dt; left > 1e-9; left -= STEP) sim.step(Math.min(STEP, left));
      if (slamming) {
        const was = slamming.t;
        slamming.t += dt;
        const hit = slamming.at + 0.1;
        if (was < hit && slamming.t >= hit && !sim.state.over) {
          sim.slam();
          audio.play.slam();
          if (coarse) navigator.vibrate?.(70);
          shake = 0.7;
          say('쿠웅!', view.cx, holeAt[1].y - view.size * 0.3, { color: '#ffd15c', size: 0.6, life: 1 });
          for (const who of [0, 1]) bits.push({ type: 'ring', x: kids[who].x, y: kids[who].y + view.kid * 0.3, size: view.colW * 1.5, flat: true, life: 0.5, span: 0.5, color: '#fff', vx: 0, vy: 0, g: 0, turn: 0, spin: 0 });
          burst('dot', view.cx, holeAt[1].y, 30, { speed: 420, up: 240, size: 9, life: 0.8, wide: 150, colors: SCENES[stage].dirt });
        }
        if (slamming.t > slamming.at + 0.7) slamming = null;
      }
      for (const event of sim.takeEvents()) react(event);
      const now = Math.ceil(sim.state.left);
      if (now !== before && now <= 5 && now > 0 && !(sim.rule.boss && !sim.state.boss)) audio.play.hurry();
    } else if (phase === 'end') {
      const before = clock;
      const long = sim.rule.boss && sim.state.won ? 3.4 : 1.9;
      clock += dt;
      sim.step(dt);
      if (sim.state.boss) sim.state.boss.t += dt;
      if (sim.state.won) for (const at of [0.2, 0.7, 1.2, 1.9]) if (before < at && clock >= at) burst('paper', view.cx, view.hud, 24, { speed: 320, up: -60, life: 1.8, g: 240, size: 10, wide: view.w * 0.3, colors: PARTY });
      if (before < long && clock >= long) finish();
    }
    for (const who of [0, 1]) moveKid(who, dt);
    const dark = sim.dark() && phase !== 'end' ? 1 : 0;
    gloom += clamp(dark - gloom, -dt * 3.4, dt * 2.2);
    shake = Math.max(0, shake - dt);
    laugh = Math.max(0, laugh - dt);
    pulse += clamp(-pulse, -dt * 4, dt * 4);
    for (const b of bits) { b.life -= dt; b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.turn += b.spin * dt; if (b.type === 'paper' || b.type === 'puff') { b.vx *= 1 - 1.8 * dt; b.vy *= 1 - 1.8 * dt; } }
    bits = bits.filter(b => b.life > 0);
    for (const word of words) { word.life -= dt; word.y -= dt * view.size * 0.28; }
    words = words.filter(word => word.life > 0);
    for (const egg of eggs) { egg.t += dt; if (egg.t >= 0.55) { egg.gone = true; eggsShown += 1; pulse = 1; } }
    eggs = eggs.filter(egg => !egg.gone);
    eggsShown = Math.min(eggsShown, sim.state.eggs);
    if (!eggs.length) eggsShown = sim.state.eggs;
    updateButton();
  }

  // ── 그리기 ───────────────────────────────────────────────
  const sheetOf = f => art[sheetSources[f.sheet || 0]];
  // name 그림을 기준점이 (x, y)에 오게 그린다. size는 크기 1의 화소다
  function draw(name, x, y, size, { turn = 0, flip = 1, sx = 1, sy = 1 } = {}, c = ctx) {
    const f = frames[name];
    const s = size / f.unit;
    c.save();
    c.translate(x, y);
    if (turn) c.rotate(turn);
    c.scale(s * flip * sx, s * sy);
    c.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, -f.ax, -f.ay, f.w, f.h);
    c.restore();
  }
  function label(text, x, y, size, color = '#fff', alpha = 1, align = 'center') {
    ctx.globalAlpha = alpha;
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.28;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
  }
  function starPath(x, y, r, turn = 0) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = turn - Math.PI / 2 + (i * Math.PI) / 5; const q = i % 2 ? r * 0.46 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    ctx.closePath();
  }
  // 구멍 입구의 아래쪽 테두리 밑은 땅에 가린다
  function clipHole(x, y, rx, ry) {
    const big = view.w;
    ctx.beginPath();
    ctx.moveTo(x - big, -view.h);
    ctx.lineTo(x - big, y);
    ctx.lineTo(x - rx, y);
    ctx.ellipse(x, y, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(x + big, y);
    ctx.lineTo(x + big, -view.h);
    ctx.closePath();
    ctx.clip();
  }
  const mouthOf = (name, w) => { const f = frames[name]; return [(f.mouth[0] / f.unit) * w * 0.985, (f.mouth[1] / f.unit) * w * 0.97]; };

  function drawHole(i) {
    const spot = holeAt[i];
    const name = `hole${stage}`;
    const coming = sim.state.actors.find(a => a.hole === i && a.phase === 'hint');
    let x = spot.x;
    if (coming) x += Math.sin(time * 70) * view.size * 0.012;
    draw(name, x, spot.y, spot.w);
    if (coming?.launch) {
      // 쏘아 올리기 전에는 구멍이 달아오른다
      const q = clamp(coming.t / coming.wait, 0, 1);
      const [rx, ry] = mouthOf(name, spot.w);
      const glow = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, rx * 1.5);
      glow.addColorStop(0, `rgba(255,226,120,${0.95 * q})`);
      glow.addColorStop(0.5, `rgba(255,120,30,${0.75 * q})`);
      glow.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(spot.x, spot.y, rx * 1.5, ry * 2.2, 0, 0, TAU);
      ctx.fill();
      if (Math.random() < 0.3) burst('dot', spot.x, spot.y, 1, { speed: 60, up: 190, size: 5, life: 0.5, g: 200, wide: 40, colors: ['#ffe27a', '#ff8a2b'] });
    }
  }
  function inHole(spot, name, paint) {
    ctx.save();
    const [rx, ry] = mouthOf(name, spot.w);
    clipHole(spot.x, spot.y, rx, ry);
    paint();
    ctx.restore();
  }
  function drawActor(a, eyesOnly) {
    if (a.phase === 'hint') return;
    const at = look(a);
    const paint = () => {
      if (eyesOnly) { drawEyes(a, at); return; }
      if (a.kind === 'crystal') { const glow = ctx.createRadialGradient(at.x, at.mid.y, 0, at.x, at.mid.y, at.size * 0.9); glow.addColorStop(0, 'rgba(150,240,255,.55)'); glow.addColorStop(1, 'rgba(150,240,255,0)'); ctx.fillStyle = glow; ctx.fillRect(at.x - at.size, at.mid.y - at.size, at.size * 2, at.size * 2); }
      draw(at.name, at.x, at.y, at.size, at);
      if (a.hat) {
        const f = frames[a.kind];
        const s = at.size / f.unit;
        draw('cap', at.x, at.y + (f.eyes[1] - f.ay - 20) * s * at.sy, at.size * 0.86, { turn: at.turn, sx: at.sx, sy: at.sy });
      }
    };
    if (at.clip) inHole(at.clip, `hole${stage}`, paint); else paint();
    if (!eyesOnly && a.phase === 'hit' && KINDS[a.kind].eggs && at.out > 0.3) for (let i = 0; i < 3; i++) {
      const turn = time * 8 + (i * TAU) / 3;
      starPath(at.x + Math.cos(turn) * at.size * 0.36, at.top + Math.sin(turn) * at.size * 0.09, at.size * 0.085, turn);
      ctx.fillStyle = '#ffe27a';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }
  // 어두울 때는 눈만 보인다. 노란 눈은 공룡, 파란 눈은 아기 공룡이다
  function drawEyes(a, at) {
    const f = frames[at.name];
    if (!f.eyes || a.phase === 'hit' || a.phase === 'tumble') return;
    const s = at.size / f.unit;
    const friend = a.kind === 'baby';
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(at.turn);
    ctx.scale(s * at.sx, s * at.sy);
    const r = friend ? 25 : 22;
    const blink = (time * 0.7 + a.id * 0.37) % 1 < 0.05 ? 0.12 : 1;
    for (const i of [0, 1]) {
      const x = f.eyes[i * 2] - f.ax;
      const y = f.eyes[1] - f.ay;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
      const tint = friend ? '110,215,255' : a.kind === 'gold' ? '255,246,170' : '255,206,60';
      glow.addColorStop(0, `rgba(${tint},.75)`);
      glow.addColorStop(1, `rgba(${tint},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
      ctx.fillStyle = friend ? '#9fe6ff' : a.kind === 'gold' ? '#fff6b0' : '#ffd23d';
      ctx.beginPath();
      // 공룡의 눈은 비스듬히 올라가고 친구의 눈은 동그랗다
      ctx.ellipse(x, y, r, r * (friend ? 1.05 : 0.78) * blink, friend ? 0 : (i ? -1 : 1) * 0.32, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1b1430';
      ctx.beginPath();
      if (friend) ctx.arc(x, y, r * 0.55 * blink, 0, TAU); else ctx.ellipse(x, y, r * 0.2, r * 0.62 * blink, 0, 0, TAU);
      ctx.fill();
      if (friend && blink === 1) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - r * 0.2, y - r * 0.24, r * 0.2, 0, TAU); ctx.fill(); }
      if (a.kind === 'gold') { starPath(x, y, r * 0.5, time * 2); ctx.fillStyle = '#ff9d1f'; ctx.fill(); }
    }
    ctx.restore();
  }

  function drawBoss() {
    const boss = sim.state.boss;
    const b = bossSpot();
    draw('hole5', b.x, b.y, b.w);
    let out = 1;
    let name = laugh > 0 ? 'boss-laugh' : 'boss';
    let x = b.x;
    let sy = 1 + Math.sin(time * 3) * 0.012;
    if (boss.phase === 'rise') { out = ease(clamp((boss.t - 0.25) / 0.9, 0, 1)); x += Math.sin(time * 60) * 3 * (1 - out); }
    else if (boss.phase === 'stun') {
      name = 'boss-dizzy';
      const since = sim.state.time - (boss.jolt ?? -9);
      if (since < 0.2) sy -= Math.sin((since / 0.2) * Math.PI) * 0.2;
      x += Math.sin(time * 5) * b.size * 0.015;
    } else if (boss.phase === 'ouch') { name = boss.t < 0.5 ? 'boss-dizzy' : 'boss-sorry'; x += Math.sin(time * 40) * b.size * 0.02 * Math.max(0, 1 - boss.t); }
    else if (boss.phase === 'beaten') { name = 'boss-sorry'; sy += Math.sin(time * 8) * 0.02; }
    if (phase === 'end' && !sim.state.won) { name = 'boss-laugh'; out = 1 - ease(clamp((clock - 0.9) / 0.8, 0, 1)); }
    const [rx, ry] = mouthOf('hole5', b.w);
    ctx.save();
    clipHole(b.x, b.y, rx * 1.02, ry);
    draw(name, x, b.y + ry + (1 - out) * b.size * 1.1, b.size, { sy });
    ctx.restore();
    if (boss.phase === 'stun') {
      for (let i = 0; i < 4; i++) { const a = time * 5 + (i * TAU) / 4; starPath(b.x + Math.cos(a) * b.size * 0.4, b.y - b.size * 0.74 + Math.sin(a) * b.size * 0.08, b.size * 0.06, a); ctx.fillStyle = '#ffe27a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); }
    }
  }
  function drawPaw(i) {
    const boss = sim.state.boss;
    const spot = holeAt[PAWS[i]];
    const hurt = boss.paws[i] > 0;
    let out = 1;
    if (boss.phase === 'rise') out = clamp((boss.t - 0.7) / 0.4, 0, 1);
    else if (boss.phase !== 'guard') out = clamp(1 - boss.t / 0.25, 0, 1);
    else if (boss.t < 0.3) out = back(boss.t / 0.3);
    if (out <= 0) return;
    const size = (spot.w * 0.98) / (frames.paw.w / frames.paw.unit);
    const tapAt = Math.max(0, Math.sin(time * 5 + i * 1.4));
    const x = spot.x + (hurt ? Math.sin(time * 50) * size * 0.012 : 0);
    const y = spot.y + spot.w * 0.17;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, view.w, spot.y + spot.w * 0.18);
    ctx.clip();
    draw(hurt ? 'paw-hurt' : 'paw', x, y + (1 - out) * size * 0.8, size, { flip: i ? -1 : 1, sy: 1 - tapAt * 0.05 });
    ctx.restore();
    // 아픈 손이 나을 때까지 남은 시간
    if (hurt) {
      const r = spot.w * 0.15;
      const px = spot.x;
      const py = spot.y - spot.w * 0.78;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fillStyle = '#fff8e7';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + (TAU * boss.paws[i]) / boss.window);
      ctx.fillStyle = '#ee6f61';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }

  function drawGloom() {
    if (gloom <= 0.01) return;
    const c = gloomSheet.getContext('2d');
    const s = 0.25;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, gloomSheet.width, gloomSheet.height);
    c.fillStyle = `rgba(7,8,34,${0.93 * gloom})`;
    c.fillRect(0, 0, gloomSheet.width, gloomSheet.height);
    c.globalCompositeOperation = 'destination-out';
    const light = (x, y, r, power) => {
      const glow = c.createRadialGradient(x * s, y * s, 0, x * s, y * s, r * s);
      glow.addColorStop(0, `rgba(0,0,0,${power})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = glow;
      c.fillRect((x - r) * s, (y - r) * s, r * 2 * s, r * 2 * s);
    };
    for (const who of [0, 1]) light(view.kidX[who], view.foot - view.kid * 0.5, view.kid * 0.95, 0.8);
    for (const a of sim.state.actors) if (a.kind === 'crystal' && a.phase !== 'hint') { const at = look(a); light(at.x, at.mid.y, at.size * 1.5, 0.95); }
    for (const spot of holeAt) light(spot.x, spot.y, spot.w * 0.55, 0.16);
    for (const b of bits) if (b.type === 'star') light(b.x, b.y, 60, 0.35);
    ctx.drawImage(gloomSheet, 0, 0, view.w, view.h);
  }

  function drawStick(who) {
    const kid = kids[who];
    const pose = poseOf(who);
    if (pose === 'cheer' || pose === 'hot') return false;
    const grip = gripOf(who, pose);
    const far = Math.hypot(kid.x - grip.x, kid.y - grip.y);
    const wide = view.kid * 0.05 * Math.sqrt(kid.big);
    const cx = (grip.x + kid.x) / 2;
    const cy = Math.min(grip.y, kid.y) + Math.abs(grip.y - kid.y) * 0.35 - far * 0.1;
    // 주먹 아래로 자루 끝이 조금 나온다
    const ux = (grip.x - cx) / (Math.hypot(grip.x - cx, grip.y - cy) || 1);
    const uy = (grip.y - cy) / (Math.hypot(grip.x - cx, grip.y - cy) || 1);
    const path = new Path2D();
    path.moveTo(grip.x + ux * view.kid * 0.1, grip.y + uy * view.kid * 0.1);
    path.lineTo(grip.x, grip.y);
    path.quadraticCurveTo(cx, cy, kid.x, kid.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = wide + Math.max(4, view.kid * 0.026);
    ctx.stroke(path);
    ctx.strokeStyle = KIDS[who].stick;
    ctx.lineWidth = wide;
    ctx.stroke(path);
    // 늘어나는 주름
    ctx.lineCap = 'butt';
    ctx.strokeStyle = KIDS[who].rib;
    ctx.setLineDash([wide * 0.34, wide * 0.5 + far * 0.018]);
    ctx.stroke(path);
    ctx.setLineDash([]);
    return true;
  }
  function drawKid(who) {
    const kid = kids[who];
    const pose = poseOf(who);
    const name = `${KIDS[who].id}-${pose}`;
    let y = view.foot;
    let sy = 1 + Math.sin(time * 3 + who * 1.6) * 0.008;
    let x = view.kidX[who];
    if (pose === 'cheer') y -= Math.abs(Math.sin(time * 5 + who)) * view.kid * 0.13;
    if (pose === 'hot') x += Math.sin(time * 34) * view.kid * 0.008;
    if (pose === 'smash') sy -= kid.mode === 'press' ? 0.02 : 0;
    ctx.fillStyle = 'rgba(20,24,30,.22)';
    ctx.beginPath();
    ctx.ellipse(view.kidX[who], view.foot - view.kid * 0.01, view.kid * 0.3, view.kid * 0.045, 0, 0, TAU);
    ctx.fill();
    draw(name, x, y, view.kid, { sy });
    if (pose === 'hot') {
      // 식을 때까지 망치는 발 앞에 내려놓는다
      const hx = x + KIDS[who].way * view.kid * 0.34;
      draw(`hammer${who}`, hx, view.foot - view.kid * 0.14, hammerH() * 0.9, {});
      ctx.fillStyle = `rgba(255,90,40,${0.3 + 0.2 * Math.sin(time * 14)})`;
      ctx.beginPath();
      ctx.ellipse(hx, view.foot - view.kid * 0.14, view.kid * 0.16, view.kid * 0.17, 0, 0, TAU);
      ctx.fill();
      if (Math.random() < 0.25) burst('puff', hx, view.foot - view.kid * 0.26, 1, { speed: 20, up: 60, size: 12, g: -80, life: 0.7, colors: ['#fff', '#f0e6dc'] });
    }
  }
  function drawHammer(who) {
    if (!drawStick(who)) return;
    const kid = kids[who];
    let sy = 1;
    let sx = 1;
    if (kid.mode === 'press') { const q = Math.sin(clamp(kid.t / 0.11, 0, 1) * Math.PI); sy = 1 - q * 0.34; sx = 1 + q * 0.12; }
    if (slamming && slamming.t > slamming.at + 0.1) { const q = Math.max(0, 1 - (slamming.t - slamming.at - 0.1) / 0.3); sy = 1 - Math.abs(Math.sin(q * 7)) * 0.4 * q; sx = 1 + 0.15 * q; }
    draw(`hammer${who}`, kid.x, kid.y + (1 - sy) * hammerH() * 0.4 * kid.big, hammerH() * kid.big, { turn: kid.turn, sx, sy });
    // 주먹이 자루를 쥔 것처럼 손을 다시 덮는다
    const f = frames[`${KIDS[who].id}-${poseOf(who)}`];
    if (f.grip) {
      const s = view.kid / f.unit;
      const r = 24;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(gripOf(who).x, gripOf(who).y, r * 1.05 * s, r * 1.5 * s, 0, 0, TAU);
      ctx.clip();
      draw(`${KIDS[who].id}-${poseOf(who)}`, view.kidX[who], view.foot, view.kid, { sy: 1 });
      ctx.restore();
    }
  }

  function bubble(text, x, y, lowest = 0, under = 0) {
    const size = clamp(view.size * 0.15, 15, 30);
    ctx.font = `${size}px ${FONT}`;
    const wide = ctx.measureText(text).width + size * 1.3;
    const high = size * 1.75;
    const px = clamp(x, wide / 2 + Math.max(6, view.inL), view.w - wide / 2 - Math.max(6, view.inR));
    // 위에 자리가 없으면 얼굴을 가리지 않게 구멍 아래에 단다
    const above = y - high * 0.5 - size * 0.55;
    const flip = under && above < lowest + high / 2;
    const py = flip ? under + high * 0.5 + size * 0.5 : Math.max(above, lowest + high / 2);
    const dir = flip ? -1 : 1;
    const bob = Math.sin(time * 6) * 2;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - size * 0.4, py + bob + dir * high * 0.3);
    ctx.lineTo(x, py + bob + dir * (high * 0.5 + size * 0.5));
    ctx.lineTo(x + size * 0.4, py + bob + dir * high * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(px - wide / 2, py + bob - high / 2, wide, high, high * 0.42);
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - size * 0.4, py + bob + dir * high * 0.3);
    ctx.lineTo(x, py + bob + dir * (high * 0.5 + size * 0.5));
    ctx.lineTo(x + size * 0.4, py + bob + dir * high * 0.3);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, px, py + bob + size * 0.06);
  }

  function drawHud() {
    const { k, top, pauseSize, inL, w } = view;
    const { state, goals } = sim;
    const h = pauseSize;
    // 되찾은 알. 막대에 별 셋의 자리가 있다
    const x = Math.max(12, inL);
    const wide = clamp(w * (view.wide ? 0.25 : 0.43), 150, 300 * k);
    ctx.fillStyle = '#fff8e7ee';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, top, wide, h, 16 * Math.min(k, 1.3));
    ctx.fill();
    ctx.stroke();
    const grow = 1 + Math.max(0, pulse) * 0.22;
    draw('egg-green', x + h * 0.42, top + h * 0.5, h * 0.74 * grow, { turn: Math.sin(time * 2) * 0.08 });
    ctx.font = `${h * 0.56 * (1 + Math.max(0, pulse) * 0.12)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pulse < 0 ? '#d4402f' : INK;
    ctx.fillText(eggsShown, x + h * 1.08, top + h * 0.53);
    const from = x + h * 1.5;
    const to = x + wide - h * 0.34;
    const y = top + h * 0.56;
    const high = h * 0.2;
    const most = goals[2];
    ctx.fillStyle = '#dccba6';
    ctx.beginPath();
    ctx.roundRect(from, y - high / 2, to - from, high, high / 2);
    ctx.fill();
    const done = clamp(eggsShown / most, 0, 1) * (to - from);
    if (done > high) { ctx.fillStyle = '#4fb56a'; ctx.beginPath(); ctx.roundRect(from, y - high / 2, done, high, high / 2); ctx.fill(); }
    goals.forEach((goal, i) => {
      // 대왕 스테이지의 첫 별은 대왕을 이겨야 받는다
      const on = i === 0 && sim.rule.boss ? state.won : eggsShown >= goal;
      const sx = from + (to - from) * (i === 0 && sim.rule.boss ? 0.34 : goal / most);
      starPath(sx, y, h * (on ? 0.25 : 0.2), on ? Math.sin(time * 3 + i) * 0.12 : 0);
      ctx.fillStyle = on ? '#ffc62e' : '#fff8e7';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    });
    // 남은 시간
    const left = Math.ceil(state.left);
    const hurry = left <= 10 && phase === 'run' && (!sim.rule.boss || state.boss);
    const tw = h * 1.9;
    const tx = view.wide ? view.cx - tw / 2 : Math.min(x + wide + (w - Math.max(12, view.inR) - pauseSize - x - wide - tw) / 2, view.w);
    const beat = hurry ? 1 + Math.max(0, Math.sin(time * 8)) * 0.07 : 1;
    ctx.save();
    ctx.translate(tx + tw / 2, top + h / 2);
    ctx.scale(beat, beat);
    ctx.fillStyle = hurry ? '#ffd9cf' : '#fff8e7ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-tw / 2, -h / 2, tw, h, 16 * Math.min(k, 1.3));
    ctx.fill();
    ctx.stroke();
    const r = h * 0.28;
    ctx.beginPath();
    ctx.arc(-tw / 2 + h * 0.5, 0, r, 0, TAU);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-tw / 2 + h * 0.5, 0);
    ctx.arc(-tw / 2 + h * 0.5, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(state.left / state.total, 0, 1));
    ctx.fillStyle = hurry ? '#ee6f61' : '#58b7e8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-tw / 2 + h * 0.5, 0, r, 0, TAU);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = hurry ? '#c73a2a' : INK;
    ctx.font = `${h * 0.56}px ${FONT}`;
    ctx.fillText(left, h * 0.34, h * 0.03);
    ctx.restore();
    // 대왕에게 남은 하트
    if (state.boss) {
      const size = h * 0.25;
      for (let i = 0; i < BOSS_ROUNDS; i++) {
        const gone = i >= BOSS_ROUNDS - state.boss.round;
        const hx = view.wide ? tx + tw + h * 0.45 + i * h * 0.62 : view.cx + (i - 1) * h * 0.66;
        heart(hx, view.wide ? top + h * 0.5 : view.hud + h * 0.34, size, gone ? '#7a6c6055' : '#ee4f6a');
      }
    }
  }
  function heart(x, y, r, color) {
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.bezierCurveTo(x - r * 1.9, y - r * 0.2, x - r * 0.9, y - r * 1.5, x, y - r * 0.45);
    ctx.bezierCurveTo(x + r * 0.9, y - r * 1.5, x + r * 1.9, y - r * 0.2, x, y + r);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  function drawAir() {
    const { colors, fall, glow } = SCENES[stage].air;
    for (let i = 0; i < 14; i++) {
      const x = ((hash(i + 200) + Math.sin(time * 0.3 + i) * 0.03 + 1) % 1) * view.w;
      const y = ((((hash(i + 220) + time * fall * (0.6 + hash(i))) % 1) + 1) % 1) * (view.h + 20) - 10;
      const r = view.size * (0.014 + hash(i + 240) * 0.018);
      ctx.fillStyle = colors[i % colors.length];
      if (glow) {
        const shine = 0.55 + 0.45 * Math.sin(time * (1.5 + hash(i)) + i * 2);
        ctx.globalAlpha = 0.22 * shine;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.8, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.9 * shine;
      } else ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (glow ? 1 : 1.6), r, time * 0.8 + i, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    const { ratio, w, h } = view;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const bg = art[bgOf(stage)];
    const fit = Math.max(w / bg.naturalWidth, h / bg.naturalHeight) * 1.02;
    if (shake > 0) ctx.translate(Math.sin(time * 91) * shake * 9 * view.k, Math.cos(time * 77) * shake * 7 * view.k);
    ctx.drawImage(bg, (w - bg.naturalWidth * fit) / 2, (h - bg.naturalHeight * fit) / 2, bg.naturalWidth * fit, bg.naturalHeight * fit);

    const { actors, boss } = sim.state;
    const rows = holeAt.length / 3;
    const flying = a => a.phase === 'fly' || a.phase === 'tumble';
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < 3; col++) { const i = row * 3 + col; if (!boss || col !== 1) drawHole(i); }
      for (const a of actors) if (!flying(a) && Math.floor(a.hole / 3) === row) drawActor(a);
      if (boss && row === 1) { drawBoss(); drawPaw(0); drawPaw(1); }
    }
    for (const a of actors) if (flying(a)) drawActor(a);
    drawAir();
    drawGloom();
    if (gloom > 0.25) { ctx.globalAlpha = clamp(gloom * 1.4, 0, 1); for (const a of actors) drawActor(a, true); ctx.globalAlpha = 1; }

    for (const who of [0, 1]) drawKid(who);
    for (const who of [0, 1]) drawHammer(who);

    for (const b of bits) {
      const left = clamp((b.life / b.span) * 2, 0, 1);
      ctx.globalAlpha = left;
      ctx.fillStyle = b.color;
      if (b.type === 'star') { starPath(b.x, b.y, b.size, b.turn); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.stroke(); }
      else if (b.type === 'ring') { const q = 1 - b.life / b.span; ctx.strokeStyle = b.color; ctx.lineWidth = Math.max(1, (1 - q) * view.size * 0.1); ctx.beginPath(); ctx.ellipse(b.x, b.y, b.size * (0.4 + q), b.size * (0.4 + q) * (b.flat ? 0.34 : 1), 0, 0, TAU); ctx.stroke(); }
      else if (b.type === 'puff') { ctx.globalAlpha = left * 0.75; ctx.beginPath(); ctx.arc(b.x, b.y, b.size * (1.5 - b.life / b.span), 0, TAU); ctx.fill(); }
      else if (b.type === 'paper') { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.turn); const q = Math.abs(Math.cos(b.turn * 2)); ctx.fillRect(-b.size / 2, -b.size * 0.3 * q, b.size, b.size * 0.6 * q + 1); ctx.restore(); }
      else if (b.type === 'sprite') draw(b.name, b.x, b.y, view.size, { turn: b.turn * 0.5 });
      else { ctx.beginPath(); ctx.arc(b.x, b.y, b.size * (0.5 + 0.5 * left), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    }

    // 처음 만나는 것은 말풍선으로 알려 준다
    if (phase === 'run') {
      for (const a of actors) if (a.first && LESSON[a.first] && (a.phase === 'up' || a.phase === 'rise' || (a.phase === 'fly' && a.z > 0.3)) && !(a.first === 'rex' && stage > 0)) { const at = look(a); bubble(LESSON[a.first], at.x, a.phase === 'fly' ? at.y - at.size * 0.5 : at.top - (a.hat ? at.size * 0.36 : 0), view.hud, a.phase === 'fly' ? 0 : holeAt[a.hole].y + holeAt[a.hole].w * 0.16); }
      if (boss?.phase === 'guard' && boss.t > 0.3) { for (const i of [0, 1]) if (boss.paws[i] <= 0) { const spot = holeAt[PAWS[i]]; bubble(boss.paws[1 - i] > 0 ? '지금 여기!' : duo ? '함께 톡!' : '두 손 다 톡!', spot.x, spot.y - spot.w * 0.62, view.hud); } }
      if (boss?.phase === 'stun') {
        const b = bossSpot();
        if (boss.hits < 2 && boss.round === 0) bubble('머리를 콩콩!', b.x, b.y - b.size * 0.86, view.hud);
        // 몇 번 더 쳐야 하는지
        for (let i = 0; i < boss.need; i++) { starPath(b.x + (i - (boss.need - 1) / 2) * b.size * 0.13, b.y + b.size * 0.2, b.size * 0.055); ctx.fillStyle = i < boss.hits ? '#ffc62e' : '#fff8e7'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); }
      }
    }
    for (const word of words) { const q = word.life / word.span; const size = word.size * (1 + Math.max(0, q - 0.82) * 2.2); ctx.font = `${size}px ${FONT}`; const half = ctx.measureText(word.text).width / 2 + 8; label(word.text, clamp(word.x, half + view.inL, w - half - view.inR), Math.max(word.y, view.hud + size * 0.6), size, word.color, clamp(q * 3, 0, 1)); }
    drawHud();
    for (const egg of eggs) {
      if (egg.t < 0) continue;
      const q = ease(clamp(egg.t / 0.55, 0, 1));
      const ex = Math.max(12, view.inL) + view.pauseSize * 0.42;
      const ey = view.top + view.pauseSize * 0.5;
      draw(egg.name, lerp(egg.x, ex, q) + Math.sin(q * Math.PI) * egg.side, lerp(egg.y, ey, q) - Math.sin(q * Math.PI) * view.size * 0.5, view.size * lerp(0.42, 0.26, q), { turn: q * 5 });
    }
  }
  // 카드에 넣는 그림. 두 아이가 나란히 선다
  function portrait(target, pose) {
    const c = target.getContext('2d');
    c.clearRect(0, 0, target.width, target.height);
    const size = target.height * 0.9;
    draw(`juan-${pose}`, target.width * 0.28, target.height * 0.985, size, {}, c);
    draw(`sian-${pose}`, target.width * 0.73, target.height * 0.985, size, {}, c);
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (screen !== 'play' || !sim) return;
    if (!paused) update(dt);
    if (sim) render();
  }

  // ── 단추 ─────────────────────────────────────────────────
  $('pauseButton').addEventListener('click', pause);
  $('cardMain').addEventListener('click', () => mainAction());
  $('cardRestart').addEventListener('click', () => enter(stage));
  $('cardMapButton').addEventListener('click', openMap);
  $('mapBack').addEventListener('click', toTitle);
  for (const [id, two] of [['soloButton', false], ['duoButton', true]]) $(id).addEventListener('click', () => { duo = two; audio.unlock(); audio.play.tap(); openMap(); });
  function applyMute(value) {
    audio.setMuted(value);
    store.set('muted', value ? '1' : '');
    for (const button of document.querySelectorAll('[data-sound]')) button.textContent = value ? '소리 켜기' : '소리 끄기';
  }
  for (const button of document.querySelectorAll('[data-sound]')) button.addEventListener('click', () => applyMute(!audio.muted));
  applyMute(store.get('muted') === '1');

  // 여러 손가락 놀이가 확대나 스크롤로 새지 않게 한다
  for (const type of ['touchmove', 'gesturestart', 'gesturechange']) shell.addEventListener(type, event => { if (!event.target.closest('.card') && event.cancelable) event.preventDefault(); }, { passive: false });
  for (const target of [canvas, $('slamButton')]) target.addEventListener('touchstart', event => { if (event.cancelable) event.preventDefault(); }, { passive: false });
  shell.addEventListener('contextmenu', event => event.preventDefault());

  // 노는 중에 화면을 돌리면 멈추고 새 모양에 맞춘다
  let wasWide = null;
  function relayout() {
    layout();
    const turned = wasWide !== null && wasWide !== view.wide;
    wasWide = view.wide;
    paintEdge();
    if (screen !== 'play' || !sim) return;
    bits = [];
    words = [];
    if (turned && phase === 'run') pause();
    render();
  }
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', () => setTimeout(relayout, 150));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'play' && phase !== 'end') pause(); else audio.pause(); } else if (!paused) audio.resume(); });

  Promise.all([loadStage(0), document.fonts?.load('32px "Jua"', '공룡').catch(() => {})])
    .then(() => {
      relayout();
      $('loading').hidden = true;
      $('modeButtons').hidden = false;
    })
    .catch(() => { $('loading').textContent = '그림을 불러오지 못했어요. 새로고침해 주세요.'; });
  requestAnimationFrame(frame);

  // 자동 시험에서 지금 상태를 읽는다
  window.dinoWhack = { get sim() { return sim; }, get phase() { return phase; }, get paused() { return paused; }, get stage() { return stage; }, get view() { return view; }, get holes() { return holeAt; }, get kids() { return kids; }, look, bossSpot, tap, slam: startSlam, enter(index, two = false) { duo = two; return enter(index); } };
})();
