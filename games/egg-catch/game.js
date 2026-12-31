// 화면, 조작, 소리를 맡는다. 규칙과 물리는 sim.js에 있다.
(() => {
  'use strict';

  const { create, C, timeToNest } = window.EggCatchSim;
  const { frames, image: atlasSource } = window.EGG_CATCH_ATLAS;
  const audio = window.createEggCatchAudio();
  const $ = id => document.getElementById(id);
  const shell = $('shell');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const INK = '#4a2a1a';
  const FONT = '"Jua","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  const TAU = Math.PI * 2;
  const STEP = 1 / 120;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  const store = {
    get(key) { try { return localStorage.getItem('egg-catch-' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('egg-catch-' + key, value); } catch { /* 저장이 막힌 브라우저 */ } },
  };

  // ── 그림 불러오기 ─────────────────────────────────────────
  const atlas = new Image();
  const backdrop = new Image();
  atlas.src = atlasSource;
  backdrop.src = 'assets/bg-meadow.webp';
  const BACKDROP = { w: 1344, h: 756, grass: 590, craterX: 672, craterY: 268 };

  // ── 화면 크기 ─────────────────────────────────────────────
  const view = { scale: 1, width: 960, top: 0, height: 540, left: 0, right: 0, ratio: 1 };
  let sim = null;
  let mode = 'duo';
  let screen = 'title';

  function layout() {
    const box = shell.getBoundingClientRect();
    if (!box.width || !box.height) return;
    view.ratio = Math.min(window.devicePixelRatio || 1, 2.5, 2600 / box.width);
    canvas.width = Math.round(box.width * view.ratio);
    canvas.height = Math.round(box.height * view.ratio);
    view.scale = Math.min(box.width / 860, box.height / 540);
    view.width = box.width / view.scale;
    view.height = box.height / view.scale;
    view.top = view.height - 540; // 세로로 긴 화면은 하늘을 더 보여준다
    const safe = getComputedStyle($('safeArea'));
    const spare = Math.max(0, (view.width - 1300) / 2);
    view.left = Math.max(spare, parseFloat(safe.paddingLeft) / view.scale || 0);
    view.right = Math.max(spare, parseFloat(safe.paddingRight) / view.scale || 0);
    const grassLine = C.FLOOR - 36;
    const s = Math.max((view.width + 12) / BACKDROP.w, (grassLine + view.top) / BACKDROP.grass, (540 - grassLine) / (BACKDROP.h - BACKDROP.grass));
    view.bg = { s, x: view.width / 2 - BACKDROP.craterX * s, y: grassLine - BACKDROP.grass * s };
    view.crater = { x: view.width / 2, y: view.bg.y + BACKDROP.craterY * s };
    if (sim) {
      releaseAll();
      sim.resize({ width: view.width, insetLeft: view.left, insetRight: view.right });
      sim.setCrater(view.crater.x, view.crater.y);
    }
  }

  // ── 담요 ─────────────────────────────────────────────────
  // 손 사이를 잇는 점들이 서로 당기며 출렁인다. 알의 움직임은 sim이 정하고 여기서는 모양만 만든다.
  const NODES = 21;
  const cloth = { y: new Float32Array(NODES), v: new Float32Array(NODES), drop: 0, hands: null };
  function hitCloth(u, force, width = 0.13) {
    for (let i = 1; i < NODES - 1; i++) cloth.v[i] += force * Math.exp(-(((i / (NODES - 1) - u) / width) ** 2));
  }
  function updateCloth(dt) {
    const { state } = sim;
    const load = sim.held().map(egg => (egg.x - state.juan.x) / sim.gap());
    const sag = state.sag * (1 - cloth.drop);
    const h = dt / 2;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < NODES - 1; i++) {
        const u = i / (NODES - 1);
        let rest = 4 * sag * u * (1 - u);
        for (const at of load) rest += 5 * Math.exp(-(((u - at) / 0.1) ** 2));
        const pull = 520 * (rest - cloth.y[i]) + 5200 * ((cloth.y[i - 1] + cloth.y[i + 1]) / 2 - cloth.y[i] + 4 * sag / (NODES - 1) ** 2);
        cloth.v[i] += (pull - 13 * cloth.v[i]) * h;
      }
      for (let i = 1; i < NODES - 1; i++) cloth.y[i] += cloth.v[i] * h;
    }
  }
  function clothAt(u) {
    const p = clamp(u, 0, 1) * (NODES - 1);
    const i = Math.min(NODES - 2, Math.floor(p));
    return lerp(cloth.y[i], cloth.y[i + 1], p - i);
  }

  // ── 알갱이와 떠오르는 글자 ─────────────────────────────────
  let bits = [];
  let words = [];
  const rand = (a, b) => a + Math.random() * (b - a);
  function burst(type, x, y, count, { speed = 150, up = 0, spread = TAU, angle = -Math.PI / 2, life = 0.7, size = 7, g = 420, colors = ['#ffd15c'] } = {}) {
    for (let i = 0; i < count && bits.length < 320; i++) {
      const a = angle + rand(-spread / 2, spread / 2);
      const v = speed * rand(0.35, 1);
      const span = life * rand(0.6, 1.2);
      bits.push({ type, x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g, life: span, span, size: size * rand(0.6, 1.25), color: colors[i % colors.length], turn: rand(0, TAU), spin: rand(-7, 7) });
    }
  }
  const say = (text, x, y, color = '#ffd15c', size = 32) => words.push({ text, x: clamp(x, view.left + 80, view.width - view.right - 80), y, color, size, life: 1.15 });
  const PARTY = ['#ffd15c', '#ee6f61', '#58b7e8', '#8cc63f', '#b884dd', '#ffffff'];

  // ── 놀이 진행 ─────────────────────────────────────────────
  const look = { hop: { juan: 0, sian: 0, baby: 0 }, stride: { juan: 0, sian: 0 }, nest: [0, 0], lava: 0, shake: 0, zoom: 1, focus: { x: 480, y: 270 }, slow: 1, celebrate: 0, babies: 0, dadStep: 0, clock: 0, blink: 0 };
  const learned = { catch: false, toss: false };
  let finished = null; // 끝난 뒤 카드를 띄우기까지 남은 시간
  let paused = false;

  function begin(nextMode = mode) {
    mode = nextMode;
    layout();
    sim = create({ width: view.width, insetLeft: view.left, insetRight: view.right, mode });
    sim.setCrater(view.crater.x, view.crater.y);
    bits = [];
    words = [];
    finished = null;
    paused = false;
    Object.assign(look, { nest: [0, 0], lava: 0, shake: 0, zoom: 1, slow: 1, celebrate: 0, babies: 0 });
    cloth.y.fill(0);
    cloth.v.fill(0);
    cloth.drop = 0;
    learned.catch = learned.toss = false;
    releaseAll();
    buildHud();
    show('play');
    $('card').hidden = true;
    audio.resume();
    audio.start();
    audio.play.tap();
    announce(sim.state.def.name);
    if (coarse) enterFullscreen();
  }
  function enterFullscreen() {
    if (document.fullscreenElement || window.navigator.standalone) return;
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!request) return;
    Promise.resolve(request.call(root)).then(() => window.screen.orientation?.lock?.('landscape')).catch(() => {});
  }
  function show(next) {
    screen = next;
    shell.dataset.screen = next;
    $('titleScreen').inert = next !== 'title';
  }

  // ── 위쪽 정보 ─────────────────────────────────────────────
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21C5 15.5 2 12 2 8a5.2 5.2 0 0 1 10-2 5.2 5.2 0 0 1 10 2c0 4-3 7.5-10 13z"/></svg>';
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7 .8-5.2 4.9 1.4 7.1L12 17.8 5.8 21.4l1.4-7.1L2 9.4l7-.8z"/></svg>';
  const ICON = { orange: 1, blue: 2, purple: 3, green: 4, gold: 5 };
  let trayFilled = 0;
  function buildHud() {
    const { def } = sim.state;
    trayFilled = 0;
    $('eggTray').innerHTML = '<i></i>'.repeat(def.goal);
    $('hearts').innerHTML = HEART.repeat(def.hearts);
    updateHud();
  }
  function fillTray(color) {
    const slot = $('eggTray').children[trayFilled++];
    if (!slot) return;
    slot.style.setProperty('--egg', ICON[color]);
    slot.classList.add('pop');
  }
  function updateHud() {
    const { state } = sim;
    $('score').textContent = state.score.toLocaleString('ko-KR');
    $('eggTray').setAttribute('aria-label', `구한 공룡알 ${state.rescued}개, 목표 ${state.def.goal}개`);
    $('hearts').setAttribute('aria-label', `남은 하트 ${state.hearts}개`);
    [...$('hearts').children].forEach((heart, i) => {
      const lost = i >= state.hearts;
      if (lost && !heart.classList.contains('lost')) heart.classList.add('lost', 'hit');
    });
    $('dadCount').textContent = state.dadCharges;
    $('dadButton').disabled = state.dadCharges <= 0 || !!state.dad;
    $('dadButton').setAttribute('aria-label', `아빠 부르기, ${state.dadCharges}번 남음`);
  }
  let announcing = 0;
  function announce(text) {
    const box = $('announcement');
    box.textContent = text;
    box.classList.remove('show');
    void box.offsetWidth;
    box.classList.add('show');
    announcing = 1.4;
  }

  // ── 카드 ─────────────────────────────────────────────────
  let cardAction = () => {};
  function openCard({ title, text, button, action, stars = 0 }) {
    $('cardTitle').textContent = title;
    $('cardText').textContent = text;
    $('cardMain').textContent = button;
    cardAction = action;
    $('cardRestart').hidden = !paused;
    const row = $('stars');
    row.hidden = !stars;
    row.innerHTML = stars ? STAR.repeat(3) : '';
    row.setAttribute('aria-label', stars ? `별 ${stars}개` : '');
    $('card').hidden = false;
    $('cardMain').focus({ preventScroll: true });
    for (let i = 0; i < stars; i++) {
      setTimeout(() => {
        if (!row.children[i]) return;
        row.children[i].classList.add('on');
        audio.play.star(i);
      }, 380 + i * 330);
    }
  }
  function pause() {
    if (screen !== 'play' || paused || finished !== null || !$('card').hidden) return;
    paused = true;
    releaseAll();
    openCard({ title: '잠깐 쉬어요', text: '', button: '계속하기', action: unpause });
    audio.pause();
  }
  function unpause() {
    paused = false;
    $('card').hidden = true;
    audio.resume();
  }
  function finish() {
    const { state } = sim;
    if (state.status === 'clear') {
      const best = Math.max(Number(store.get('best')) || 0, state.score);
      const record = best === state.score && Number(store.get('best')) !== state.score;
      store.set('best', best);
      openCard({
        title: '모두 구했어요!',
        text: `점수 ${state.score.toLocaleString('ko-KR')}점\n${record ? '새로운 최고 점수예요!' : `최고 점수 ${best.toLocaleString('ko-KR')}점`}`,
        button: '한 번 더', action: () => begin(), stars: sim.stars(),
      });
    } else {
      openCard({ title: '아깝다!', text: `공룡알 ${state.rescued}개를 구했어요.\n다시 하면 더 잘할 수 있어요.`, button: '다시 하기', action: () => begin() });
    }
  }
  function toTitle() {
    sim = null;
    paused = false;
    finished = null;
    $('card').hidden = true;
    audio.resume();
    audio.stop();
    show('title');
  }

  // ── sim에서 일어난 일을 소리와 효과로 옮긴다 ────────────────
  function react(event) {
    const { state } = sim;
    const { egg } = event;
    const u = egg ? (egg.x - state.juan.x) / sim.gap() : 0;
    switch (event.type) {
      case 'erupt':
        audio.play.erupt();
        look.lava = 1;
        look.shake = 5;
        burst('smoke', view.crater.x, view.crater.y, 9, { speed: 90, spread: 1.5, life: 1.1, size: 13, g: -30, colors: ['#ffffff', '#ffe3c2'] });
        burst('spark', view.crater.x, view.crater.y, 12, { speed: 190, spread: 1.4, life: 0.6, size: 4, g: 330, colors: ['#ffb03b', '#ff7a3d'] });
        if (egg.golden) announce('황금 알이다!');
        break;
      case 'catch':
        audio.play.catch();
        hitCloth(event.u, 330);
        burst('star', event.x, event.y + 14, 5, { speed: 150, spread: 2.4, size: 6, colors: ['#fff', '#ffd15c'] });
        learned.catch = true;
        navigator.vibrate?.(12);
        break;
      case 'toss':
        audio.play.toss((event.power - 560) / 200);
        hitCloth(u, -520, 0.2);
        burst('spark', event.x, event.y + 16, 8, { speed: 210, spread: 1.5, life: 0.4, size: 4, colors: ['#fff', '#ffd9d2'] });
        if (egg.aim) learned.toss = true;
        navigator.vibrate?.(18);
        break;
      case 'bounce':
        audio.play.bounce((event.power - 600) / 170);
        hitCloth(u, 430, 0.11);
        burst('spark', event.x, event.y + 16, 7, { speed: 200, spread: 1.8, life: 0.4, size: 4, colors: ['#fff', '#ffd9d2'] });
        break;
      case 'bonk':
        audio.play.bonk();
        look.shake = 3;
        burst('star', event.x, event.y, 6, { speed: 170, spread: 2.6, size: 8 });
        say('콩!', event.x, event.y - 24, '#ffffff', 30);
        break;
      case 'rescue': {
        const side = event.nest === state.nests[0] ? 0 : 1;
        if (egg.golden) audio.play.golden(); else audio.play.rescue(event.count, event.batch);
        look.nest[side] = 1;
        fillTray(egg.color);
        burst('star', egg.x, C.NEST_Y - 8, egg.golden ? 22 : 10, { speed: egg.golden ? 290 : 200, spread: 2.8, size: egg.golden ? 11 : 9, life: 0.9, colors: egg.golden ? ['#ffd15c', '#fff3b8'] : ['#ffd15c', '#fff', '#8cc63f'] });
        say(`+${event.points}`, egg.x, C.NEST_Y - 52, '#ffd15c', egg.golden ? 44 : 34);
        if (event.batch > 1) say('한꺼번에!', egg.x, C.NEST_Y - 92, '#ffffff', 28);
        else if (event.direct) say('한 번에 쏙!', egg.x, C.NEST_Y - 92, '#ffffff', 28);
        if (state.status === 'playing') {
          look.hop.juan = look.hop.sian = 1;
          if (state.rescued === state.def.goal - 1) setTimeout(() => sim?.state.status === 'playing' && announce('마지막 하나!'), 500);
        }
        look.hop.baby = 1;
        break;
      }
      case 'miss':
        audio.play.miss();
        look.shake = 6;
        burst('shell', event.x, C.FLOOR - 12, 10, { speed: 220, spread: 2.4, size: 7, g: 700, colors: ['#fff3da', '#f6e2bd'] });
        burst('dust', event.x, C.FLOOR, 6, { speed: 110, spread: 3, size: 11, g: -20, colors: ['#e8f2b5'] });
        if (state.status === 'playing') setTimeout(() => sim && say('안녕!', event.x, C.FLOOR - 92, '#ffffff', 28), 550);
        break;
      case 'dad':
        audio.play.dad();
        announce('아빠가 간다!');
        break;
      case 'dadCatch':
        audio.play.catch();
        burst('star', event.x, event.y, 8, { speed: 190, spread: 3, size: 8 });
        say('잡았다!', event.x + 104, event.y + 6, '#ffffff', 30);
        break;
      case 'dadToss':
        audio.play.toss(0.6);
        break;
      case 'clear':
        audio.stop();
        setTimeout(() => audio.play.clear(), 380);
        look.celebrate = 0.001;
        finished = 3.6;
        announce('대성공!');
        releaseAll();
        break;
      case 'over':
        audio.stop();
        setTimeout(() => audio.play.over(), 500);
        finished = 2;
        releaseAll();
        break;
      default:
    }
  }

  // ── 매 순간 ───────────────────────────────────────────────
  function advance(dt) {
    look.clock += dt;
    announcing = Math.max(0, announcing - dt);
    const { state } = sim;
    // 마지막 알이 둥지에 들어가는 순간은 느리게 보여준다
    const last = state.status === 'playing' && state.rescued === state.def.goal - 1 && state.eggs.find(egg => egg.state === 'air' && egg.aim && egg.vy > -140);
    look.slow += ((last ? 0.34 : 1) - look.slow) * Math.min(1, dt * 12);
    look.zoom += ((last ? 1.16 : 1) - look.zoom) * Math.min(1, dt * (last ? 5 : 3));
    if (last) {
      const nest = state.nests[last.aim === 'left' ? 0 : 1];
      look.focus.x = lerp(look.focus.x, nest.x, Math.min(1, dt * 14));
      look.focus.y = lerp(look.focus.y, C.NEST_Y, Math.min(1, dt * 14));
    } else if (look.zoom < 1.01) { look.focus.x = view.width / 2; look.focus.y = 300; }

    carry += dt * look.slow;
    while (carry >= STEP) {
      carry -= STEP;
      sim.update(STEP);
      updateCloth(STEP);
      for (const name of ['juan', 'sian']) {
        const kid = state[name];
        const before = Math.floor(look.stride[name]);
        look.stride[name] += Math.abs(kid.walk) * STEP / 32;
        if (Math.floor(look.stride[name]) !== before && Math.abs(kid.walk) > 260) {
          const x = kid.x + (name === 'juan' ? -C.BODY : C.BODY);
          burst('dust', x, C.FLOOR + 3, 1, { speed: 70, spread: 2.2, size: 5.5, life: 0.38, g: -30, colors: ['#e9f3b4'] });
        }
      }
    }
    for (const event of sim.drain()) react(event);
    if (state.dad?.moving) look.dadStep += dt * (state.dad.state === 'exit' ? 6.5 : 10);

    for (const key of ['juan', 'sian', 'baby']) look.hop[key] = Math.max(0, look.hop[key] - dt * 2.4);
    look.nest = look.nest.map(value => Math.max(0, value - dt * 1.9));
    look.lava = Math.max(0, look.lava - dt * 1.1);
    look.shake = Math.max(0, look.shake - dt * 22);
    if (look.celebrate) {
      look.celebrate += dt;
      cloth.drop = Math.min(1, cloth.drop + dt * 3.2);
      if (look.celebrate > 0.9 && !look.babies) {
        look.babies = 0.001;
        for (const nest of state.nests) if (nest.eggs.length) burst('shell', nest.x, C.NEST_Y - 14, 16, { speed: 300, spread: 2.2, size: 7, g: 700, life: 1, colors: ['#fff3da', '#f3b27a', '#a9d98c', '#9ccbea'] });
        audio.play.hit();
      }
      if (look.babies) look.babies += dt;
      if (look.celebrate < 3 && Math.random() < dt * 34) burst('confetti', rand(0, view.width), -view.top - 10, 2, { speed: 60, angle: Math.PI / 2, spread: 2, size: 8, life: 3.4, g: 70, colors: PARTY.sort(() => Math.random() - 0.5) });
    }
    for (const bit of bits) {
      bit.life -= dt;
      bit.vy += bit.g * dt;
      if (bit.type === 'confetti') { bit.vx += Math.sin(look.clock * 4 + bit.turn) * 40 * dt; bit.vy = Math.min(bit.vy, 130); }
      if (bit.type === 'smoke' || bit.type === 'dust') { bit.vx *= 1 - 2.2 * dt; bit.vy *= 1 - 1.6 * dt; }
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      bit.turn += bit.spin * dt;
      if (bit.type === 'shell' && bit.y > C.FLOOR && bit.vy > 0) { bit.vy *= -0.35; bit.vx *= 0.6; bit.y = C.FLOOR; }
    }
    bits = bits.filter(bit => bit.life > 0);
    for (const word of words) { word.life -= dt; word.y -= 34 * dt; }
    words = words.filter(word => word.life > 0);
    if (Math.random() < dt * 1.7) burst('smoke', view.crater.x + rand(-14, 14), view.crater.y - 4, 1, { speed: 26, spread: 0.7, life: 2.4, size: 10, g: -14, colors: ['#ffffff'] });

    const danger = state.status === 'playing' && state.hearts <= 3 && state.dadCharges > 0 && !state.dad &&
      state.eggs.some(egg => egg.state === 'air' && !egg.aim && egg.vy > 0 && egg.y > 150 && Math.abs(egg.x - sim.center()) > 210);
    $('dadButton').classList.toggle('call', danger);
    updateHudIfChanged();

    if (finished !== null) {
      finished -= dt;
      if (finished <= 0) { finished = null; finish(); }
    }
  }
  let hudKey = '';
  function updateHudIfChanged() {
    const { state } = sim;
    const key = `${state.score}/${state.hearts}/${state.dadCharges}/${!!state.dad}/${state.rescued}`;
    if (key !== hudKey) { hudKey = key; updateHud(); }
  }

  // ── 그리기 ────────────────────────────────────────────────
  function sprite(name, x, y, { flip = false, turn = 0, sx = 1, sy = 1, ax = 0.5, ay = 1, alpha = 1 } = {}) {
    const f = frames[name];
    ctx.save();
    ctx.translate(x, y);
    if (turn) ctx.rotate(turn);
    ctx.scale(flip ? -sx : sx, sy);
    if (alpha < 1) ctx.globalAlpha *= alpha;
    ctx.drawImage(atlas, f.x, f.y, f.w, f.h, -f.uw * ax, -f.uh * ay, f.uw, f.uh);
    ctx.restore();
  }
  function oval(x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
  function starPath(size) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? size * 0.46 : size;
      ctx.lineTo(Math.sin((i * Math.PI) / 5) * r, -Math.cos((i * Math.PI) / 5) * r);
    }
    ctx.closePath();
  }
  function label(text, x, y, size, color, alpha = 1, scale = 1) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.26;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  function arrow(x, y, turn, size, color = '#ffd15c', alpha = 1) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(size, size);
    ctx.beginPath();
    for (const [px, py] of [[-20, -8], [0, -8], [0, -19], [22, 0], [0, 19], [0, 8], [-20, 8]]) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6 / size;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawBackdrop() {
    const { s, x, y } = view.bg;
    ctx.drawImage(backdrop, x, y, BACKDROP.w * s, BACKDROP.h * s);
    if (look.lava > 0) {
      const glow = ctx.createRadialGradient(view.crater.x, view.crater.y, 4, view.crater.x, view.crater.y, 90);
      glow.addColorStop(0, `rgba(255,214,110,${0.85 * look.lava})`);
      glow.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(view.crater.x - 90, view.crater.y - 90, 180, 180);
    }
  }

  function eggSprite(egg, x, y, size, turn, squash = 0) {
    const f = frames['egg_' + egg.color];
    ctx.save();
    ctx.translate(x, y + f.uh * 0.42 * size);
    ctx.scale(size * (1 + squash * 0.16), size * (1 - squash * 0.2));
    ctx.translate(0, -f.uh * 0.42);
    if (egg.golden) {
      const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 58);
      glow.addColorStop(0, 'rgba(255,240,160,.85)');
      glow.addColorStop(1, 'rgba(255,220,100,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-58, -58, 116, 116);
    }
    ctx.rotate(turn);
    ctx.drawImage(atlas, f.x, f.y, f.w, f.h, -f.uw / 2, -f.uh / 2, f.uw, f.uh);
    ctx.restore();
  }

  // 둥지: 전체를 그리고 알을 얹은 다음 앞쪽 테두리만 한 번 더 그려 알이 안에 든 것처럼 보인다
  const RIM = [[-4, 41], [17, 44], [31.7, 51], [45, 56], [58.7, 59.5], [71, 60.5], [85.8, 59], [98, 56], [108, 52.4], [117.8, 51], [135, 43.8], [155, 32], [155, 103], [-4, 103]];
  const PILE = [[0, 1], [-25, 0], [25, 0], [-12, -9], [13, -9], [-37, -6], [37, -6], [-24, -17], [25, -17], [0, -21], [-12, -30], [13, -30]];
  function drawNest(nest, index) {
    sprite('pillar', nest.x, C.FLOOR + 5, { flip: index === 1 });
    const f = frames.nest;
    const wobble = look.nest[index];
    ctx.save();
    ctx.translate(nest.x, 191 + f.uh);
    ctx.scale(1 + Math.sin(wobble * 16) * wobble * 0.07, 1 - Math.sin(wobble * 16) * wobble * 0.1);
    ctx.translate(-f.uw / 2, -f.uh);
    const paint = () => ctx.drawImage(atlas, f.x, f.y, f.w, f.h, 0, 0, f.uw, f.uh);
    paint();
    if (look.babies && nest.eggs.length) {
      const rise = Math.min(1, look.babies * 3.2);
      const count = Math.min(3, nest.eggs.length);
      for (let i = 0; i < count; i++) {
        const x = f.uw / 2 + (i - (count - 1) / 2) * 38;
        const jump = Math.abs(Math.sin(look.clock * 6 + i * 1.3)) * 9;
        sprite('baby0', x, 80 - rise * 14 - jump, { sx: 0.8 * rise, sy: 0.8 * rise, flip: i === 0 });
      }
    } else {
      nest.eggs.map((egg, i) => ({ egg, at: PILE[i % PILE.length] })).sort((a, b) => a.at[1] - b.at[1]).forEach(({ egg, at }) => {
        eggSprite(egg, f.uw / 2 + at[0], 37 + at[1], 0.62, at[0] * 0.007);
      });
    }
    ctx.beginPath();
    for (const [x, y] of RIM) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
    paint();
    ctx.restore();
  }

  function kidPose(name) {
    const { state } = sim;
    const kid = state[name];
    if (state.status === 'clear' && look.celebrate > 0.12) return 4;
    if (kid.oops > 0 || state.status === 'over') return 5;
    if (sim.gap() > C.SNAP_GAP - 14) return 3;
    if (Math.abs(kid.walk) > 45) return 1 + (Math.floor(look.stride[name]) % 2);
    return 0;
  }
  // 아이의 그림을 어디에 놓을지와 담요를 쥔 두 손의 자리
  function kidPlace(name) {
    const { state } = sim;
    const kid = state[name];
    const side = name === 'juan' ? -1 : 1;
    const pose = kidPose(name);
    const f = frames[name + pose];
    let up = Math.sin(Math.min(1, look.hop[name]) * Math.PI) * 13;
    if (pose === 1 || pose === 2) up += Math.abs(Math.sin(look.stride[name] * Math.PI)) * 3;
    if (pose === 4) up = Math.abs(Math.sin(look.celebrate * 6.2 + (side > 0 ? 0.9 : 0))) * 34;
    const breathe = pose === 0 ? 1 + Math.sin(look.clock * 3.4 + side) * 0.008 : 1;
    const shiver = pose === 3 && sim.gap() > C.MAX_GAP - 12 ? Math.sin(look.clock * 50) * 0.8 : 0;
    const grip = f.near ? (f.near[0] + f.far[0]) / 2 : f.uw / 2;
    const left = (f.near ? kid.x : kid.x + side * C.BODY) - grip + shiver;
    const top = C.FLOOR + 3 - f.foot - up;
    const hands = f.near && {
      near: { x: left + f.near[0], y: top + f.foot - (f.foot - f.near[1]) * breathe },
      far: { x: left + f.far[0], y: top + f.foot - (f.foot - f.far[1]) * breathe },
    };
    return { name, pose, f, left, top, breathe, hands, up, side };
  }
  function drawKid({ f, left, top, breathe, up, side, name }) {
    const kid = sim.state[name];
    oval(kid.x + side * C.BODY, C.FLOOR + 2, 40 - up * 0.3, 8 - up * 0.06, 'rgba(38,70,20,.28)');
    ctx.save();
    ctx.translate(left, top + f.foot);
    ctx.transform(1, 0, clamp(-kid.walk / 5200, -0.11, 0.11), 1, 0, 0);
    ctx.scale(1, breathe);
    ctx.drawImage(atlas, f.x, f.y, f.w, f.h, 0, -f.foot, f.uw, f.uh);
    ctx.restore();
  }

  const GINGHAM = ['#fff4e0', '#f7a89c', '#e9604f'];
  const GINGHAM_DARK = ['#efd9bd', '#dd8579', '#c4483a'];
  function clothPoints(juan, sian) {
    // 기쁠 때는 담요를 내려놓는다
    const ground = C.FLOOR + 6;
    const previous = cloth.hands;
    const fallback = previous ?? { jn: { x: 0, y: 0 }, jf: { x: 0, y: 0 }, sn: { x: 0, y: 0 }, sf: { x: 0, y: 0 } };
    const next = {
      jn: juan.hands?.near ?? fallback.jn, jf: juan.hands?.far ?? fallback.jf,
      sn: sian.hands?.near ?? fallback.sn, sf: sian.hands?.far ?? fallback.sf,
    };
    cloth.hands = next;
    const d = ease(cloth.drop);
    const far = [];
    const near = [];
    const hem = [];
    for (let i = 0; i < NODES; i++) {
      const u = i / (NODES - 1);
      const belly = Math.sin(Math.PI * u);
      const y = cloth.y[i];
      const fx = lerp(next.jf.x, next.sf.x, u);
      const nx = lerp(next.jn.x, next.sn.x, u);
      const fy = lerp(next.jf.y, next.sf.y, u) + y - 4 * belly;
      const ny = lerp(next.jn.y, next.sn.y, u) + y * 1.03 + 15 * Math.sqrt(belly);
      far.push([fx, lerp(fy, ground - 13, d)]);
      near.push([nx, lerp(ny, ground + 9, d)]);
      hem.push([nx, lerp(ny + 9 * Math.sqrt(belly) + 1.6 * Math.sin(u * 34) * belly, ground + 12, d)]);
    }
    return { far, near, hem };
  }
  function trace(points, reverse = false) {
    const list = reverse ? [...points].reverse() : points;
    for (const [x, y] of list) ctx.lineTo(x, y);
  }
  function drawCloth({ far, near, hem }) {
    const between = (a, b, i, t) => [lerp(a[i][0], b[i][0], t), lerp(a[i][1], b[i][1], t)];
    ctx.save();
    ctx.lineJoin = 'round';
    // 담요 아래로 지는 그늘
    ctx.beginPath();
    trace(far); trace(hem, true);
    ctx.closePath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.clip();
    const ROWS = 3;
    for (let i = 0; i < NODES - 1; i++) {
      for (let r = 0; r <= ROWS; r++) {
        const isHem = r === ROWS;
        const [a, b, t0, t1] = isHem ? [near, hem, 0, 1.2] : [far, near, r / ROWS, (r + 1) / ROWS];
        const palette = isHem ? GINGHAM_DARK : GINGHAM;
        ctx.fillStyle = palette[(i % 2) + ((isHem ? 1 : r) % 2)];
        ctx.beginPath();
        for (const [x, y] of [between(a, b, i, t0), between(a, b, i + 1, t0), between(a, b, i + 1, t1), between(a, b, i, t1)]) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = ctx.fillStyle; // 조각 사이의 틈을 메운다
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    // 처진 가운데는 어둡고 손 가까이는 밝다
    const mid = (NODES - 1) / 2;
    const depth = clamp((cloth.y[mid] - 6) / 55, 0, 1) * (1 - cloth.drop);
    const shade = ctx.createLinearGradient(far[0][0], 0, far[NODES - 1][0], 0);
    shade.addColorStop(0, 'rgba(110,30,20,0)');
    shade.addColorStop(0.5, `rgba(110,30,20,${0.24 * depth})`);
    shade.addColorStop(1, 'rgba(110,30,20,0)');
    ctx.fillStyle = shade;
    ctx.beginPath(); trace(far); trace(near, true); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(120,40,28,.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); trace(near); ctx.stroke();
    // 손에서 퍼지는 주름
    ctx.strokeStyle = 'rgba(120,40,28,.32)';
    ctx.lineWidth = 2;
    for (const [from, dir] of [[0, 1], [NODES - 1, -1]]) {
      for (const [t, reach] of [[0.3, 4], [0.68, 3]]) {
        ctx.beginPath();
        for (let k = 0; k <= reach; k++) ctx.lineTo(...between(far, near, from + dir * k, lerp(0.5, t, k / reach)));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawHeldEggs(points) {
    const { state } = sim;
    for (const egg of state.eggs) {
      if (egg.state !== 'held') continue;
      const u = clamp((egg.x - state.juan.x) / sim.gap(), 0, 1);
      const p = u * (NODES - 1);
      const i = Math.min(NODES - 2, Math.floor(p));
      const surface = lerp(lerp(points.far[i][1], points.far[i + 1][1], p - i), lerp(points.near[i][1], points.near[i + 1][1], p - i), 0.62);
      oval(egg.x, surface + 1, 19, 5, 'rgba(110,30,20,.35)');
      eggSprite(egg, egg.x, surface - 23, 1, egg.spin * 0.4 + Math.sin(look.clock * 5 + egg.id) * 0.03, egg.squash);
    }
  }

  function drawMarks() {
    for (const egg of sim.state.eggs) {
      if (egg.state !== 'fly' && egg.state !== 'air') continue;
      if (egg.landing != null) {
        // 알이 떨어질 자리. 가까워질수록 또렷해진다.
        const p = egg.state === 'fly' ? egg.depth * 0.5 : 0.5 + 0.5 * clamp((egg.y - 92) / 290, 0, 1);
        const pulse = 1 + Math.sin(look.clock * 9) * 0.05;
        ctx.save();
        ctx.globalAlpha = 0.35 + p * 0.6;
        oval(egg.landing, C.FLOOR + 6, 13 + 13 * p, 4 + 3 * p, 'rgba(38,70,20,.55)');
        ctx.lineWidth = 4;
        ctx.strokeStyle = egg.golden ? '#ffd23f' : '#ffffff';
        ctx.beginPath();
        ctx.ellipse(egg.landing, C.FLOOR + 6, lerp(62, 32, p) * pulse, lerp(17, 9, p) * pulse, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (!egg.aim) {
        oval(egg.x, C.FLOOR + 6, 20, 5, 'rgba(38,70,20,.4)');
      }
    }
  }

  function drawAirEgg(egg) {
    if (egg.state === 'fly') {
      const size = lerp(0.2, 1, egg.depth ** 1.5);
      eggSprite(egg, egg.x, egg.y, size, egg.spin * 0.5);
    } else {
      eggSprite(egg, egg.x, egg.y, 1, egg.state === 'dad' ? 0 : egg.tossed ? egg.spin : egg.spin * 0.5, egg.squash);
    }
  }
  function drawHatch(egg) {
    const { t } = egg;
    if (egg.born == null) egg.born = egg.x;
    const fade = clamp(1.9 - t, 0, 1);
    if (t < 0.22) {
      eggSprite(egg, egg.x + Math.sin(t * 90) * 2, C.FLOOR - 20, 1, 0, 0.7);
      return;
    }
    const shell = () => fade > 0 && sprite('egg_shell', egg.born, C.FLOOR + 5, { alpha: fade, turn: t > 0.85 ? egg.run * -0.25 : 0 });
    if (t < 0.85) {
      const rise = clamp((t - 0.22) / 0.16, 0, 1);
      sprite('baby0', egg.x, C.FLOOR - 8 - Math.sin(rise * Math.PI) * 18, { sx: 0.9 * rise, sy: 0.9 * rise, flip: egg.run < 0 });
      shell();
    } else {
      shell();
      const step = Math.floor(t * 9) % 2;
      oval(egg.x, C.FLOOR + 3, 26, 6, 'rgba(38,70,20,.28)');
      sprite(step ? 'baby1' : 'baby3', egg.x, C.FLOOR + 2 - step * 5, { sx: 0.95, sy: 0.95, flip: egg.run < 0 });
    }
  }

  function drawDad() {
    const { dad, eggs } = sim.state;
    if (!dad) return;
    const falling = dad.state === 'run' && eggs.some(egg => egg.state === 'air' && egg.vy > 0 && Math.abs(egg.x - dad.x) < 130);
    let name = 'dadRun' + (Math.floor(look.dadStep) % 2);
    let hop = Math.abs(Math.sin(look.dadStep * Math.PI)) * 6;
    if (dad.state === 'catch') { name = 'dadCatch'; hop = Math.sin(Math.min(1, dad.t * 4) * Math.PI) * 12; }
    else if (dad.state === 'throw') { name = 'dadThrow'; hop = Math.sin(Math.min(1, dad.t * 3) * Math.PI) * 14; }
    else if (dad.state === 'run' && !dad.moving) { name = 'dadCatch'; hop = 0; }
    else if (falling) name = 'dadReach';
    const f = frames[name];
    oval(dad.x, C.FLOOR - 4, 48, 9, 'rgba(38,70,20,.28)');
    sprite(name, dad.x, C.FLOOR - 3 - hop, { flip: dad.face < 0, ax: f.c[0] / f.uw, ay: f.foot / f.uh });
  }

  function drawBaby() {
    const { state } = sim;
    const x = state.left + C.NEST_INSET + 92;
    const egg = state.eggs.find(one => one.state === 'air' || one.state === 'fly');
    const party = state.status === 'clear' ? Math.abs(Math.sin(look.clock * 7)) * 22 : 0;
    const hop = Math.sin(Math.min(1, look.hop.baby) * Math.PI) * 24 + party;
    oval(x, C.FLOOR - 17, 23, 5, 'rgba(38,70,20,.25)');
    sprite(hop > 5 ? 'baby2' : 'baby0', x, C.FLOOR - 17 - hop, { sx: 0.76, sy: 0.76 * (1 + Math.sin(look.clock * 4) * 0.015), flip: !!egg && egg.x < x });
  }

  // 손가락을 올릴 자리. 색으로 누구인지 알려 준다.
  function drawPads() {
    const { state } = sim;
    if (state.status !== 'playing') return;
    const pads = mode === 'easy'
      ? [{ x: sim.center(), color: '#ffd15c', held: state.pair.target != null }]
      : [{ x: state.juan.x - C.BODY, color: '#2fb3a6', held: state.juan.target != null }, { x: state.sian.x + C.BODY, color: '#4a8df0', held: state.sian.target != null }];
    const idle = pads.every(pad => !pad.held);
    for (const { x, color, held } of pads) {
      const grow = held ? 1.12 : 1 + (idle ? Math.sin(look.clock * 5) * 0.05 : 0);
      ctx.save();
      ctx.translate(x, 503);
      ctx.scale(grow, grow);
      ctx.globalAlpha = held ? 0.95 : 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, 42, 21, 0, 0, TAU);
      ctx.lineWidth = 7;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 29, 0);
        ctx.lineTo(dir * 14, -9);
        ctx.lineTo(dir * 14, 9);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawGuide() {
    const { state } = sim;
    look.hint = '';
    if (state.status !== 'playing') return;
    const middle = sim.center();
    const holding = sim.held().length > 0;
    const beat = Math.sin(look.clock * 7);
    let hint = '';
    if (holding && state.pair.snap <= 0) {
      const nest = sim.nearestNest(middle);
      const near = Math.abs(nest.x - middle) <= sim.reach();
      const dir = Math.sign(nest.x - middle) || 1;
      if (near) {
        // 둥지까지 날아갈 길
        const y0 = C.HAND_Y + 30;
        const vy = -770;
        const total = timeToNest(y0, vy, C.TOSS_G);
        const vx = (nest.x - middle) / total;
        for (let i = 1; i < 13; i++) {
          const t = ((i + (look.clock * 2.4) % 1) / 13) * total;
          const size = lerp(5.5, 3.2, i / 13);
          const x = middle + vx * t;
          const y = y0 + vy * t + 0.5 * C.TOSS_G * t * t;
          oval(x, y, size + 2, size + 2, 'rgba(74,42,26,.75)');
          oval(x, y, size, size, '#fff');
        }
        if (mode === 'duo') {
          const push = 6 + beat * 6;
          arrow(state.juan.x - C.BODY - 62 - push, C.HAND_Y + 4, Math.PI, 0.95);
          arrow(state.sian.x + C.BODY + 62 + push, C.HAND_Y + 4, 0, 0.95);
          hint = '둘이 쫙 벌려요!';
        }
      } else {
        arrow(middle + dir * (26 + beat * 6), C.HAND_Y - 62, 0 + (dir < 0 ? Math.PI : 0), 1.15);
        hint = '둥지 가까이 가요';
      }
      if (learned.toss) hint = '';
    } else if (!learned.catch) {
      const egg = state.eggs.find(one => one.landing != null);
      if (egg && Math.abs(egg.landing - middle) > 46) {
        const dir = Math.sign(egg.landing - middle);
        arrow(middle + dir * (26 + beat * 6), C.HAND_Y - 40, dir < 0 ? Math.PI : 0, 1.15);
      }
      hint = coarse ? '동그라미를 끌어서 알을 받아요' : mode === 'duo' ? '주안이 A D · 시안이 ← →' : '← → 로 움직여 알을 받아요';
    }
    look.hint = announcing <= 0 && !state.dad ? hint : '';
  }

  function drawBits(front) {
    for (const bit of bits) {
      const behind = bit.type === 'smoke';
      if (behind === front) continue;
      const left = bit.life / bit.span;
      ctx.save();
      ctx.translate(bit.x, bit.y);
      ctx.fillStyle = bit.color;
      if (bit.type === 'star') {
        ctx.rotate(bit.turn);
        starPath(bit.size * Math.min(1, left * 2.2));
        ctx.lineWidth = 2.6;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fill();
      } else if (bit.type === 'smoke' || bit.type === 'dust') {
        ctx.globalAlpha = Math.min(0.8, left);
        oval(0, 0, bit.size * (1.7 - left * 0.8), bit.size * (1.7 - left * 0.8), bit.color);
      } else if (bit.type === 'confetti') {
        ctx.rotate(bit.turn);
        ctx.scale(1, Math.cos(bit.turn * 2.3));
        ctx.globalAlpha = Math.min(1, left * 3);
        ctx.fillRect(-bit.size / 2, -bit.size / 3, bit.size, bit.size / 1.5);
      } else if (bit.type === 'shell') {
        ctx.rotate(bit.turn);
        ctx.globalAlpha = Math.min(1, left * 3);
        ctx.beginPath();
        ctx.moveTo(-bit.size, 0); ctx.lineTo(0, -bit.size * 0.9); ctx.lineTo(bit.size * 0.9, bit.size * 0.6);
        ctx.closePath();
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fill();
      } else {
        ctx.globalAlpha = Math.min(1, left * 2);
        oval(0, 0, bit.size * left, bit.size * left, bit.color);
      }
      ctx.restore();
    }
  }

  function draw() {
    const { state } = sim;
    const unit = view.scale * view.ratio;
    const shakeX = Math.sin(look.clock * 71) * look.shake * 0.5;
    const shakeY = Math.cos(look.clock * 83) * look.shake * 0.5;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.setTransform(unit * look.zoom, 0, 0, unit * look.zoom,
      unit * (look.focus.x * (1 - look.zoom) + shakeX), unit * (view.top + look.focus.y * (1 - look.zoom) + shakeY));
    ctx.imageSmoothingQuality = 'high';
    drawBackdrop();
    drawBits(false);
    for (const egg of state.eggs) if (egg.state === 'fly' && egg.depth < 0.62) drawAirEgg(egg);
    state.nests.forEach(drawNest);
    drawBaby();
    if (look.hint) label(look.hint, view.width / 2, 150, 33, '#ffffff', 1, 1 + Math.sin(look.clock * 7) * 0.012);
    drawMarks();
    drawDad();
    for (const egg of state.eggs) if (egg.state === 'hatch') drawHatch(egg);
    const juan = kidPlace('juan');
    const sian = kidPlace('sian');
    const points = clothPoints(juan, sian);
    oval(sim.center(), C.FLOOR + 6, sim.gap() * 0.44, 7, 'rgba(38,70,20,.2)');
    drawCloth(points);
    drawHeldEggs(points);
    drawKid(juan);
    drawKid(sian);
    for (const egg of state.eggs) if (egg.state === 'air' || egg.state === 'dad' || (egg.state === 'fly' && egg.depth >= 0.62)) drawAirEgg(egg);
    drawPads();
    drawGuide();
    drawBits(true);
    for (const word of words) label(word.text, word.x, word.y, word.size, word.color, Math.min(1, word.life * 3), 1 + 0.35 * clamp((word.life - 1) / 0.15, 0, 1));
  }

  let carry = 0;
  let before = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - before) / 1000 || 0);
    before = now;
    if (sim && screen === 'play' && !paused) {
      advance(dt);
      if (sim) draw();
    }
    requestAnimationFrame(frame);
  }

  // ── 조작 ─────────────────────────────────────────────────
  const fingers = new Map();
  const keys = new Set();
  function releaseAll() {
    fingers.clear();
    keys.clear();
    if (!sim) return;
    for (const kid of [sim.state.juan, sim.state.sian]) { kid.target = null; kid.axis = 0; }
    sim.state.pair.target = null;
    sim.state.pair.axis = 0;
  }
  const worldX = event => (event.clientX - canvas.getBoundingClientRect().left) / view.scale;
  function aim(finger, x) {
    if (finger.who === 'pair') sim.state.pair.target = x;
    // 손가락이 아이 몸 한가운데에 오게 한다
    else sim.state[finger.who].target = x + (finger.who === 'juan' ? C.BODY : -C.BODY);
  }
  canvas.addEventListener('pointerdown', event => {
    if (!sim || paused || sim.state.status !== 'playing' || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    const x = worldX(event);
    const taken = [...fingers.values()].map(finger => finger.who);
    let who;
    if (mode === 'easy') who = taken.length ? null : 'pair';
    else if (taken.length >= 2) who = null;
    else if (taken.length === 1) who = taken[0] === 'juan' ? 'sian' : 'juan';
    else who = x < sim.center() ? 'juan' : 'sian';
    if (!who) return;
    const finger = { who, startX: event.clientX, startY: event.clientY, at: performance.now(), moved: false };
    fingers.set(event.pointerId, finger);
    canvas.setPointerCapture?.(event.pointerId);
    aim(finger, x);
  });
  canvas.addEventListener('pointermove', event => {
    const finger = fingers.get(event.pointerId);
    if (!finger || !sim) return;
    if (Math.hypot(event.clientX - finger.startX, event.clientY - finger.startY) > 12) finger.moved = true;
    aim(finger, worldX(event));
  });
  function lift(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    fingers.delete(event.pointerId);
    if (!sim) return;
    if (finger.who === 'pair') {
      sim.state.pair.target = null;
      if (!finger.moved && event.type === 'pointerup' && performance.now() - finger.at < 260) sim.snap();
    } else sim.state[finger.who].target = null;
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, lift);

  function steer() {
    if (!sim) return;
    const left = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const ad = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    sim.state.juan.axis = ad;
    sim.state.sian.axis = left;
    sim.state.pair.axis = clamp(ad + left, -1, 1);
  }
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || screen !== 'play') return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (event.repeat) return;
      if (paused) unpause(); else pause();
      return;
    }
    if (!sim || paused || !$('card').hidden) return;
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(event.code)) { event.preventDefault(); if (sim.state.status === 'playing') { keys.add(event.code); steer(); } }
    else if (event.code === 'Space') { event.preventDefault(); if (!event.repeat) sim.snap(); }
    else if (event.code === 'KeyV' && !event.repeat) callDad();
  });
  window.addEventListener('keyup', event => { if (keys.delete(event.code)) steer(); });

  function callDad() {
    if (sim && !paused && sim.callDad()) updateHud();
  }
  $('dadButton').addEventListener('click', callDad);
  $('pauseButton').addEventListener('click', pause);
  $('cardMain').addEventListener('click', () => cardAction());
  $('cardRestart').addEventListener('click', () => begin());
  $('cardTitleButton').addEventListener('click', toTitle);
  for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => begin(button.dataset.mode));

  function applyMute(value) {
    audio.setMuted(value);
    store.set('muted', value ? '1' : '');
    for (const button of document.querySelectorAll('[data-sound]')) button.textContent = value ? '소리 켜기' : '소리 끄기';
  }
  for (const button of document.querySelectorAll('[data-sound]')) button.addEventListener('click', () => applyMute(!audio.muted));
  applyMute(store.get('muted') === '1');

  // 두 손가락 놀이가 확대나 스크롤로 새지 않게 한다
  for (const type of ['touchmove', 'gesturestart', 'gesturechange']) {
    shell.addEventListener(type, event => { if (!event.target.closest('.card') && event.cancelable) event.preventDefault(); }, { passive: false });
  }
  shell.addEventListener('contextmenu', event => event.preventDefault());

  const portrait = window.matchMedia('(orientation: portrait)');
  const awkward = () => portrait.matches && (coarse || window.innerWidth <= 820);
  function relayout() { layout(); if (awkward()) pause(); }
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', () => setTimeout(relayout, 120));
  window.addEventListener('blur', () => { releaseAll(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (screen === 'play' && finished === null) pause(); else audio.pause();
  });
  window.addEventListener('focus', () => { if (screen === 'play' && !paused) audio.resume(); });

  // ── 준비 ─────────────────────────────────────────────────
  const decoded = image => (image.decode ? image.decode() : new Promise((done, fail) => { image.onload = done; image.onerror = fail; }));
  Promise.all([decoded(atlas), decoded(backdrop), decoded($('titleArt')), document.fonts?.load(`32px "Jua"`, '받아라').catch(() => {})])
    .then(() => { $('loading').hidden = true; $('modeButtons').hidden = false; })
    .catch(() => { $('loading').textContent = '그림을 불러오지 못했어요. 새로고침해 주세요.'; });
  audio.preload();
  layout();
  requestAnimationFrame(frame);

  // 자동 시험에서 지금 상태를 읽는다
  window.eggCatch = { get sim() { return sim; }, get view() { return view; } };
})();
