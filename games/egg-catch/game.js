// 화면, 조작, 소리를 맡는다. 규칙과 물리는 sim.js에 있다.
(() => {
  'use strict';

  const { create, C, STAGES, timeToNest } = window.EggCatchSim;
  const { frames, images: sheetSources } = window.EGG_CATCH_ATLAS;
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
  const decoded = image => (image.decode ? image.decode() : new Promise((done, fail) => { image.onload = done; image.onerror = fail; }));
  function fetchImage(slot, source) {
    if (slot.ready) return slot.ready;
    const image = new Image();
    image.src = source;
    slot.ready = decoded(image).then(() => { slot.image = image; }).catch(error => { slot.ready = null; throw error; });
    return slot.ready;
  }
  // 첫 시트는 처음에, 둘째 시트와 다음 배경은 노는 동안 받아 둔다
  const sheets = sheetSources.map(source => ({ source, image: null, ready: null }));
  const loadSheet = index => fetchImage(sheets[index], sheets[index].source);

  // 스테이지마다 다른 풍경. grass와 crater는 그림 속 땅과 구멍의 자리(화소)다.
  const SCENES = [
    { file: 'meadow', w: 1344, h: 756, grass: 590, crater: [672, 268], shade: '38,70,20', pillar: 'pillar', puff: ['#ffffff', '#ffe3c2'], spark: ['#ffb03b', '#ff7a3d'], glow: '255,214,110', dust: '#e9f3b4', steam: '#ffffff' },
    { file: 'mushroom', w: 1672, h: 941, grass: 720, crater: [836, 306], shade: '34,60,20', pillar: 'pillar2', puff: ['#fff3b8', '#ffd9a0'], spark: ['#fff3a0', '#ffcf5c', '#ffffff'], glow: '255,240,150', dust: '#dbe89a', steam: '#fff6cf' },
    { file: 'canyon', w: 1672, h: 941, grass: 712, crater: [839, 312], shade: '92,30,14', pillar: 'pillar3', puff: ['#6d5560', '#a9727a'], spark: ['#ffd15c', '#ff8a2d', '#ff5a2d'], glow: '255,150,60', dust: '#f3b277', steam: '#8d6a72' },
    { file: 'cave', w: 1672, h: 941, grass: 697, crater: [845, 296], shade: '14,16,48', pillar: 'pillar4', puff: ['#c8f7ff', '#ffffff'], spark: ['#8ff0ff', '#c9a5ff', '#ffffff'], glow: '120,240,255', dust: '#9fb0e8', steam: '#a8f0ff' },
    { file: 'moon', w: 1672, h: 941, grass: 706, crater: [834, 338], shade: '6,26,34', pillar: 'pillar5', puff: ['#fff0c0', '#dfe6ff'], spark: ['#ffe58a', '#ffffff', '#ffc65c'], glow: '255,226,140', dust: '#a9d8b8', steam: '#dfe6ff' },
  ];
  const loadScene = index => (SCENES[index] ? fetchImage(SCENES[index], `assets/bg-${SCENES[index].file}.webp`) : Promise.resolve());
  const loadStage = index => Promise.all([loadScene(index), loadSheet(0), index ? loadSheet(1) : null]);
  let stage = 0;
  let scene = SCENES[0];
  const shade = alpha => `rgba(${scene.shade},${alpha})`;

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
    const [craterX, craterY] = scene.crater;
    const s = Math.max((view.width / 2 + 6) / Math.min(craterX, scene.w - craterX), (grassLine + view.top) / scene.grass, (540 - grassLine) / (scene.h - scene.grass));
    view.bg = { s, x: view.width / 2 - craterX * s, y: grassLine - scene.grass * s };
    view.crater = { x: view.width / 2, y: view.bg.y + craterY * s };
    if (sim) {
      releaseAll();
      sim.resize({ width: view.width, insetLeft: view.left, insetRight: view.right });
      sim.setCrater(view.crater.x, view.crater.y);
      sim.setCeiling(-view.top);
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
  const look = { hop: { juan: 0, sian: 0, baby: 0 }, stride: { juan: 0, sian: 0 }, nest: [0, 0], lava: 0, shake: 0, zoom: 1, focus: { x: 480, y: 270 }, slow: 1, celebrate: 0, babies: 0, dadStep: 0, clock: 0, intro: 0, wind: 0, thaw: 0, rex: null, mama: 0 };
  const learned = { catch: false, toss: false, shoo: 0 };
  let carried = 0; // 이 스테이지를 시작할 때의 점수
  let finished = null; // 끝난 뒤 카드를 띄우기까지 남은 시간
  let paused = false;

  // 별과 열린 스테이지는 이 기기에 저장한다
  const starsOf = () => { try { const list = JSON.parse(store.get('stars')); return Array.isArray(list) ? list : []; } catch { return []; } };
  const opened = () => Math.min(STAGES.length - 1, starsOf().filter(Boolean).length);

  let loadingStage = false;
  function enter(index, score = 0) {
    if (loadingStage) return;
    const wait = loadStage(index);
    const known = SCENES[index].image && (!index || sheets[1].image);
    if (known) { begin(index, score); return; }
    loadingStage = true;
    $('wait').hidden = false;
    $('wait').textContent = '그림 불러오는 중…';
    audio.unlock();
    wait.then(() => { loadingStage = false; $('wait').hidden = true; begin(index, score); })
      .catch(() => { loadingStage = false; $('wait').textContent = '그림을 불러오지 못했어요. 다시 눌러 주세요.'; setTimeout(() => { $('wait').hidden = true; }, 2600); });
  }
  function begin(index = stage, score = carried) {
    stage = index;
    carried = score;
    scene = SCENES[stage];
    sim = null;
    layout();
    sim = create({ width: view.width, insetLeft: view.left, insetRight: view.right, stage, mode, score });
    sim.setCrater(view.crater.x, view.crater.y);
    sim.setCeiling(-view.top);
    const lessons = LESSONS[stage];
    // 설명 그림이 떠 있는 동안에는 움직여 보기만 한다
    if (lessons) sim.state.spawnIn = INTRO - 0.7;
    bits = [];
    words = [];
    finished = null;
    paused = false;
    Object.assign(look, { nest: [0, 0], lava: 0, shake: 0, zoom: 1, slow: 1, celebrate: 0, babies: 0, intro: lessons ? INTRO : 0, wind: 0, thaw: 0, rex: null, mama: 0 });
    cloth.y.fill(0);
    cloth.v.fill(0);
    cloth.drop = 0;
    if (!stage) learned.catch = learned.toss = false;
    learned.shoo = 0;
    releaseAll();
    buildHud();
    show('play');
    $('card').hidden = true;
    audio.resume();
    audio.start(stage);
    audio.play.tap();
    announce(`${stage + 1}단계 ${sim.state.def.name}`);
    if (coarse) enterFullscreen();
    // 다음 스테이지의 그림과 음악을 미리 받는다
    setTimeout(() => { loadSheet(1).catch(() => {}); loadScene(stage + 1).catch(() => {}); audio.preload(stage + 1); }, 2500);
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
    $('mapScreen').inert = next !== 'map';
  }

  // ── 위쪽 정보 ─────────────────────────────────────────────
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21C5 15.5 2 12 2 8a5.2 5.2 0 0 1 10-2 5.2 5.2 0 0 1 10 2c0 4-3 7.5-10 13z"/></svg>';
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7 .8-5.2 4.9 1.4 7.1L12 17.8 5.8 21.4l1.4-7.1L2 9.4l7-.8z"/></svg>';
  const ICON = { orange: 1, blue: 2, purple: 3, green: 4, gold: 5, crystal: 6, king: 7 };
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
      else if (!lost && heart.classList.contains('lost')) { heart.classList.remove('lost', 'hit'); heart.classList.add('back'); }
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

  const LOCK = '<svg class="lock" viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm3 0h4V7a2 2 0 0 0-4 0z"/></svg>';

  // 스테이지를 시작할 때 보여 주는 두 가지: 받으면 안 되는 것과 새로 나온 것
  const INTRO = 4.9;
  const PANEL = 3.6; // 스테이지 이름이 사라진 다음에 그림이 뜬다
  const LESSONS = [
    null,
    [{ art: 'burr', size: 1.35, bad: true, text: '밤송이는 피해요!' }, { art: 'shroom', size: 1.05, text: '버섯이 튕겨 줘요' }],
    [{ art: 'rock', size: 1.25, bad: true, text: '불돌은 피해요!' }, { art: 'wind', text: '바람에 밀려가요' }],
    [{ art: 'icicle', size: 0.88, bad: true, text: '고드름은 피해요!' }, { art: 'egg_crystal', size: 1.2, text: '무거운 알 200점' }],
    [{ art: 'trick', size: 1.5, bad: true, text: '메롱 알은 피해요!' }, { art: 'ptero0', size: 0.72, text: '익룡이 알을 채 가요' }],
  ];
  const TIPS = ['하얀 고리로 미리 가 있어 봐요.', '빨간 고리는 비켜 가요.', '바람이 불면 고리를 따라가요.', '고드름이 흔들리면 비켜요.', '메롱 알은 혀를 내밀어요. 잘 봐요!'];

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
    openCard({ title: '잠깐 쉬어요', text: `${stage + 1}단계 ${sim.state.def.name}`, button: '계속하기', action: unpause });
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
      const stars = starsOf();
      stars[stage] = Math.max(stars[stage] || 0, sim.stars());
      store.set('stars', JSON.stringify(Array.from(stars, value => value || 0)));
      const total = `점수 ${state.score.toLocaleString('ko-KR')}점`;
      const next = STAGES[stage + 1];
      if (next) {
        openCard({
          title: `${state.def.name} 통과!`, text: `${total}\n다음은 ${next.name}${(next.name.charCodeAt(next.name.length - 1) - 0xac00) % 28 ? '이에요' : '예요'}.`,
          button: '다음 스테이지', action: () => { $('card').hidden = true; enter(stage + 1, state.score); }, stars: sim.stars(),
        });
      } else {
        openCard({
          title: '공룡알을 모두 구했어요!', text: `아기 티라노가 엄마를 만났어요.\n${total}${record ? ', 새로운 최고 점수!' : ''}`,
          button: '지도 보기', action: openMap, stars: sim.stars(),
        });
      }
    } else {
      openCard({ title: '아깝다!', text: `공룡알 ${state.rescued}개를 구했어요.\n${TIPS[stage]}`, button: '다시 하기', action: () => begin() });
    }
  }
  function leave() {
    sim = null;
    paused = false;
    finished = null;
    $('card').hidden = true;
    audio.resume();
    audio.stop();
  }
  function toTitle() { leave(); show('title'); }

  // ── 지도 ─────────────────────────────────────────────────
  function openMap() {
    leave();
    const stars = starsOf();
    const last = opened();
    $('mapList').replaceChildren(...STAGES.map((def, i) => {
      const tile = document.createElement('button');
      const locked = i > last;
      tile.type = 'button';
      tile.className = 'map-tile' + (locked ? ' locked' : i === last && !stars[i] ? ' next' : '');
      tile.disabled = locked;
      tile.style.setProperty('--at', i);
      tile.setAttribute('aria-label', `${i + 1}단계 ${def.name}, ${locked ? '아직 잠겨 있어요' : `별 ${stars[i] || 0}개`}`);
      tile.innerHTML = `<span class="map-picture"></span><b>${i + 1}</b><strong>${def.name}</strong><span class="map-stars">${locked ? LOCK : [1, 2, 3].map(n => STAR.replace('<svg', `<svg class="${n <= (stars[i] || 0) ? 'on' : ''}"`)).join('')}</span>`;
      tile.addEventListener('click', () => { audio.unlock(); enter(i); });
      return tile;
    }));
    show('map');
    loadScene(last).catch(() => {});
    if (last) loadSheet(1).catch(() => {});
  }
  function chooseMode(next) {
    mode = next;
    // 처음 하는 아이는 바로 시작하고, 해 본 아이는 지도에서 고른다
    if (opened()) { audio.unlock(); openMap(); } else enter(0);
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
        burst('smoke', view.crater.x, view.crater.y, 9, { speed: 90, spread: 1.5, life: 1.1, size: 13, g: -30, colors: scene.puff });
        burst('spark', view.crater.x, view.crater.y, 12, { speed: 190, spread: 1.4, life: 0.6, size: 4, g: 330, colors: scene.spark });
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
          if (state.rescued === state.def.goal - 1 && !state.def.king) setTimeout(() => sim?.state.status === 'playing' && announce('마지막 하나!'), 500);
        }
        look.hop.baby = 1;
        break;
      }
      case 'miss':
        audio.play.miss();
        look.shake = 6;
        burst('shell', event.x, C.FLOOR - 12, 10, { speed: 220, spread: 2.4, size: 7, g: 700, colors: ['#fff3da', '#f6e2bd'] });
        burst('dust', event.x, C.FLOOR, 6, { speed: 110, spread: 3, size: 11, g: -20, colors: [scene.dust] });
        if (state.status === 'playing') setTimeout(() => sim && say('안녕!', event.x, C.FLOOR - 92, '#ffffff', 28), 550);
        break;
      // 받으면 안 되는 것
      case 'throw':
        audio.play.erupt();
        look.lava = 1;
        burst('smoke', view.crater.x, view.crater.y, 6, { speed: 90, spread: 1.5, life: 1, size: 12, g: -30, colors: scene.puff });
        burst('spark', view.crater.x, view.crater.y, 8, { speed: 190, spread: 1.4, life: 0.6, size: 4, g: 330, colors: event.thing.kind === 'star' ? PARTY : scene.spark });
        break;
      case 'crack': audio.play.crack(); break;
      case 'drop': if (event.thing) audio.play.whoosh(); else audio.play.tap(); break;
      case 'reveal':
        audio.play.giggle();
        event.thing.shown = look.clock;
        burst('star', event.x, event.y, 5, { speed: 150, size: 6, life: 0.5, colors: ['#d9a5ff', '#ffffff'] });
        break;
      case 'hurt':
        audio.play.hurt(event.kind);
        look.shake = 9;
        hitCloth(0.5, 420);
        navigator.vibrate?.([40, 40, 60]);
        if (event.kind === 'burr') {
          burst('star', event.x, event.y, 12, { speed: 260, size: 8, colors: ['#c98a3a', '#ffd15c', '#fff'] });
          say('앗, 따가워!', event.x, event.y - 70, '#ffffff', 38);
        } else if (event.kind === 'rock') {
          burst('spark', event.x, event.y, 26, { speed: 280, life: 0.8, size: 7, g: 260, colors: ['#ffd15c', '#ff8a2d', '#ff5a2d'] });
          burst('smoke', event.x, event.y, 8, { speed: 90, life: 1.4, size: 14, g: -60, colors: ['#5b4a48'] });
          say('앗, 뜨거워!', event.x, event.y - 70, '#ffb03b', 38);
        } else if (event.kind === 'icicle') {
          burst('shard', event.x, event.y, 14, { speed: 260, size: 9, g: 600, colors: ['#d8f6ff', '#8fdcff', '#ffffff'] });
          say('얼음!', sim.center(), C.HEAD_Y - 46, '#a8ecff', 48);
        } else {
          burst('smoke', event.x, event.y, 14, { speed: 170, life: 1.5, size: 20, g: -20, colors: ['#b07be0', '#8b5cc4', '#d9b3ff'] });
          say('메롱~!', event.x, event.y - 78, '#e6b8ff', 44);
        }
        break;
      case 'thaw':
        audio.play.thaw();
        for (const kid of [state.juan, state.sian]) burst('shard', kid.x + (kid === state.juan ? -C.BODY : C.BODY), C.HEAD_Y + 60, 12, { speed: 250, size: 9, g: 700, colors: ['#d8f6ff', '#8fdcff', '#ffffff'] });
        say('땡!', sim.center(), C.HEAD_Y - 46, '#ffffff', 44);
        break;
      case 'shoo':
        audio.play.bounce(1);
        audio.play.shoo();
        hitCloth(event.u, 430, 0.11);
        burst('star', event.x, event.y, 8, { speed: 230, size: 8 });
        say('튕겨 냈다! +50', event.x, event.y - 58, '#ffd15c', 32);
        learned.shoo = 9;
        break;
      case 'thud':
        learned.shoo++;
        if (event.kind === 'icicle') { audio.play.shatter(); burst('shard', event.x, C.FLOOR - 14, 14, { speed: 260, spread: 2.6, size: 9, g: 700, colors: ['#d8f6ff', '#8fdcff', '#ffffff'] }); }
        else if (event.kind === 'rock') { audio.play.thud(); look.shake = 4; burst('shell', event.x, C.FLOOR - 14, 9, { speed: 230, spread: 2.4, size: 8, g: 700, colors: ['#4a3f45', '#6a5a60'] }); burst('spark', event.x, C.FLOOR - 14, 12, { speed: 240, spread: 2.6, size: 5, colors: ['#ffd15c', '#ff8a2d'] }); }
        else if (event.kind === 'star') { burst('star', event.x, C.FLOOR - 14, 8, { speed: 180, spread: 2.6, size: 7 }); }
        else { audio.play.hit(); burst('dust', event.x, C.FLOOR, 5, { speed: 100, spread: 3, size: 9, g: -20, colors: [scene.dust] }); }
        break;
      case 'wish':
        audio.play.golden();
        burst('star', event.x, event.y, 16, { speed: 270, size: 10, life: 0.9, colors: PARTY });
        say(event.healed ? '하트가 채워졌어요!' : '별똥별! +300', event.x, event.y - 60, event.healed ? '#ff9a90' : '#ffd15c', 34);
        break;
      case 'startle': break;
      case 'spring':
        audio.play.spring();
        burst('star', event.x, event.y, 6, { speed: 190, spread: 2.2, size: 7, colors: ['#fff', '#ff8a7d'] });
        say('통!', event.x, event.y - 34, '#ffffff', 32);
        break;
      case 'wind':
        audio.play.wind();
        say(event.dir < 0 ? '← 바람!' : '바람! →', view.width / 2, 170, '#ffffff', 38);
        break;
      case 'ptero': audio.play.screech(); break;
      case 'steal':
        audio.play.whoosh();
        say('내 거야!', event.x, event.y - 70, '#ffffff', 32);
        break;
      case 'dizzy':
        audio.play.bonk();
        burst('star', event.x, event.y, 14, { speed: 250, size: 9 });
        say('명중! +200', event.x, event.y - 60, '#ffd15c', 38);
        break;
      // 왕알
      case 'king':
        audio.play.king();
        look.lava = 1;
        look.shake = 12;
        burst('smoke', view.crater.x, view.crater.y, 18, { speed: 170, spread: 2, life: 1.5, size: 20, g: -30, colors: scene.puff });
        burst('spark', view.crater.x, view.crater.y, 30, { speed: 300, spread: 2, life: 1, size: 6, g: 300, colors: scene.spark });
        announce('왕알이다! 세 번 튕겨요');
        break;
      case 'kingHit':
        audio.play.kingHit(event.hits);
        look.shake = 10;
        hitCloth(clamp((event.x - state.juan.x) / sim.gap(), 0.1, 0.9), 900, 0.25);
        burst('star', event.x, event.y + 40, 14, { speed: 300, spread: 2.8, size: 10 });
        say(['하나!', '둘!', '셋!'][event.hits - 1], event.x + (event.x < view.width / 2 ? 130 : -130), event.y - 60, '#ffd15c', 60);
        navigator.vibrate?.(40);
        break;
      case 'kingMiss':
        audio.play.thud();
        look.shake = 12;
        burst('dust', event.x, C.FLOOR, 12, { speed: 200, spread: 3, size: 14, g: -20, colors: [scene.dust] });
        say('쿵!', event.x, C.FLOOR - 130, '#ffffff', 46);
        break;
      case 'kingOpen':
        fillTray('king');
        look.shake = 8;
        look.rex = { x: event.x, y: event.y, from: event.x, vy: -260, t: 0, down: 0 };
        burst('shell', event.x, event.y, 30, { speed: 380, size: 13, g: 600, life: 1.3, colors: ['#fff3da', '#8cc63f', '#ffd15c'] });
        burst('star', event.x, event.y, 26, { speed: 360, size: 12, life: 1.1, colors: PARTY });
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
        finished = state.def.king ? 8.2 : 3.6;
        announce(state.def.king ? '아기 티라노다!' : '대성공!');
        releaseAll();
        if (state.def.king) {
          // 엄마 티라노가 걸어올 자리를 비켜 준다
          const aside = view.width / 2 + 210;
          state.juan.target = aside;
          state.sian.target = aside + C.LOOSE_GAP;
          state.pair.target = aside + C.LOOSE_GAP / 2;
        }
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
    const finale = state.status === 'playing' && state.king?.hits >= C.KING_HITS;
    look.slow += ((last ? 0.34 : finale ? 0.5 : 1) - look.slow) * Math.min(1, dt * 12);
    look.zoom += ((last || finale ? 1.16 : 1) - look.zoom) * Math.min(1, dt * (last || finale ? 5 : 3));
    look.intro = Math.max(0, look.intro - dt);
    if (last) {
      const nest = state.nests[last.aim === 'left' ? 0 : 1];
      look.focus.x = lerp(look.focus.x, nest.x, Math.min(1, dt * 14));
      look.focus.y = lerp(look.focus.y, C.NEST_Y, Math.min(1, dt * 14));
    } else if (finale) {
      look.focus.x = lerp(look.focus.x, state.king.x, Math.min(1, dt * 14));
      look.focus.y = lerp(look.focus.y, state.king.y, Math.min(1, dt * 14));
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
          burst('dust', x, C.FLOOR + 3, 1, { speed: 70, spread: 2.2, size: 5.5, life: 0.38, g: -30, colors: [scene.dust] });
        }
      }
    }
    for (const event of sim.drain()) react(event);
    if (state.dad?.moving) look.dadStep += dt * (state.dad.state === 'exit' ? 6.5 : 10);

    updateFinale(dt);
    for (const thing of state.things) {
      if (thing.kind === 'rock' && (thing.state === 'air' || thing.state === 'fly') && thing.y > 60 && Math.random() < dt * 26) burst('spark', thing.x, thing.y - 22, 1, { speed: 60, up: 40, size: 6, life: 0.5, g: -60, colors: ['#ffd15c', '#ff8a2d'] });
      if (thing.kind === 'star' && thing.state === 'air' && Math.random() < dt * 24) burst('star', thing.x, thing.y - 20, 1, { speed: 50, size: 5, life: 0.6, g: 60, colors: PARTY });
    }
    if (state.scorch && state.status === 'playing' && Math.random() < dt * 2.2 * state.scorch) burst('smoke', sim.center() + rand(-30, 30), C.HAND_Y + 34, 1, { speed: 18, life: 1.1, size: 7, g: -50, colors: ['#6b5b58'] });
    if (state.ptero?.state === 'dizzy' && Math.random() < dt * 14) burst('star', state.ptero.x, state.ptero.y - 30, 1, { speed: 90, size: 6, life: 0.5 });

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
    if (Math.random() < dt * 1.7) burst('smoke', view.crater.x + rand(-14, 14), view.crater.y - 4, 1, { speed: 26, spread: 0.7, life: 2.4, size: 10, g: -14, colors: [scene.steam] });
    ambient(dt);

    const danger = state.status === 'playing' && state.hearts <= 3 && state.dadCharges > 0 && !state.dad &&
      [...state.eggs, ...(state.king ? [state.king] : [])].some(egg => egg.state === 'air' && !egg.aim && egg.vy > 0 && egg.y > 150 && Math.abs(egg.x - sim.center()) > 210);
    $('dadButton').classList.toggle('call', danger);
    updateHudIfChanged();

    if (finished !== null) {
      finished -= dt;
      if (finished <= 0) { finished = null; finish(); }
    }
  }
  // 스테이지마다 떠다니는 것: 홀씨, 불티, 반짝임, 반딧불
  function ambient(dt) {
    const x = rand(0, view.width);
    if (stage === 1 && Math.random() < dt * 3.2) burst('glow', x, rand(120, 440), 1, { speed: 14, life: 4.5, size: 3.4, g: -5, colors: ['#fff6b8'] });
    if (stage === 2 && Math.random() < dt * 6) burst('glow', x, 440, 1, { speed: 46, up: 34, life: 3.2, size: 2.8, g: -8, colors: ['#ff9a3d', '#ffd15c'] });
    if (stage === 3 && Math.random() < dt * 4) burst('twinkle', x, rand(90, 420), 1, { speed: 2, life: 1.3, size: 8, g: 0, colors: ['#c8f7ff', '#e3ccff'] });
    if (stage === 4 && Math.random() < dt * 2.6) burst('glow', x, rand(250, 440), 1, { speed: 22, life: 4.2, size: 3.6, g: -2, colors: ['#ffef9a', '#d8ffa0'] });
  }

  // 왕알에서 나온 아기 티라노가 엄마를 만난다
  function updateFinale(dt) {
    const { rex } = look;
    if (!rex) return;
    rex.t += dt;
    if (!rex.down) {
      rex.vy += 620 * dt;
      rex.y += Math.min(rex.vy, 330) * dt;
      if (rex.y >= C.FLOOR) { rex.y = C.FLOOR; rex.down = 0.001; audio.play.hit(); burst('dust', rex.x, C.FLOOR, 6, { speed: 110, spread: 3, size: 10, g: -20, colors: [scene.dust] }); }
      return;
    }
    rex.down += dt;
    const goal = view.width / 2 + 20;
    if (rex.down > 0.8) rex.x += clamp(goal - rex.x, -130 * dt, 130 * dt);
    if (rex.down > 0.5) {
      const met = look.mama >= 2.4;
      look.mama += dt;
      if (!met && look.mama >= 2.4) {
        audio.play.mama();
        say('고마워!', rex.x - 120, C.FLOOR - 250, '#ffffff', 44);
        burst('heart', rex.x - 40, C.FLOOR - 110, 14, { speed: 170, spread: 2.4, size: 11, life: 1.6, g: -30, colors: ['#ff7f90', '#ffb3bd', '#ee6f61'] });
      }
      if (look.mama > 2.4 && Math.random() < dt * 3.5) burst('heart', rex.x - 40 + rand(-50, 50), C.FLOOR - 110, 1, { speed: 60, spread: 1.4, size: 9, life: 1.5, g: -40, colors: ['#ff7f90', '#ffb3bd'] });
    }
  }
  function drawFinale() {
    const { rex } = look;
    if (!rex) return;
    if (look.mama) {
      const met = look.mama >= 2.4;
      const p = ease(clamp(look.mama / 2.4, 0, 1));
      const x = lerp(-240, view.width / 2 + 20 - (met ? 176 : 205), p);
      const step = met ? Math.sin(look.clock * 3) * 2 : Math.abs(Math.sin(look.mama * 7)) * 9;
      oval(x, C.FLOOR - 6, 120, 13, shade(0.3));
      if (met) sprite('mama1', x, C.FLOOR - 6 + step * 0.3, { sy: 1 + step * 0.004 });
      else sprite('mama0', x, C.FLOOR - 6 - step, { turn: Math.sin(look.mama * 7) * 0.02 });
    }
    const hop = rex.down ? Math.abs(Math.sin(rex.down * 6.4)) * (look.mama > 2.4 ? 12 : 26) : 0;
    if (rex.down) oval(rex.x, C.FLOOR + 2, 34 - hop * 0.4, 7, shade(0.3));
    sprite(!rex.down || hop > 9 ? 'rex1' : 'rex0', rex.x, rex.y + 4 - hop, { turn: rex.down ? 0 : Math.sin(rex.t * 9) * 0.15 });
  }

  let hudKey = '';
  function updateHudIfChanged() {
    const { state } = sim;
    const key = `${state.score}/${state.hearts}/${state.dadCharges}/${!!state.dad}/${state.rescued}`;
    if (key !== hudKey) { hudKey = key; updateHud(); }
  }

  // ── 그리기 ────────────────────────────────────────────────
  const sheetOf = f => sheets[f.sheet ? 1 : 0].image;
  function sprite(name, x, y, { flip = false, turn = 0, sx = 1, sy = 1, ax = 0.5, ay = 1, alpha = 1 } = {}) {
    const f = frames[name];
    ctx.save();
    ctx.translate(x, y);
    if (turn) ctx.rotate(turn);
    ctx.scale(flip ? -sx : sx, sy);
    if (alpha < 1) ctx.globalAlpha *= alpha;
    ctx.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, -f.uw * ax, -f.uh * ay, f.uw, f.uh);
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
    ctx.drawImage(scene.image, x, y, scene.w * s, scene.h * s);
    if (look.lava > 0) {
      const glow = ctx.createRadialGradient(view.crater.x, view.crater.y, 4, view.crater.x, view.crater.y, 90);
      glow.addColorStop(0, `rgba(${scene.glow},${0.85 * look.lava})`);
      glow.addColorStop(1, `rgba(${scene.glow},0)`);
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
    ctx.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, -f.uw / 2, -f.uh / 2, f.uw, f.uh);
    ctx.restore();
  }

  function roundBox(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  // 가장자리가 부드러운 구름. 한 번만 그려 두고 다시 쓴다.
  const clouds = {};
  function cloud(x, y, r, color, alpha) {
    const art = (clouds[color] ??= (() => {
      const paper = document.createElement('canvas');
      paper.width = paper.height = 128;
      const pen = paper.getContext('2d');
      const soft = pen.createRadialGradient(64, 64, 6, 64, 64, 64);
      soft.addColorStop(0, `rgba(${color},1)`);
      soft.addColorStop(0.55, `rgba(${color},.72)`);
      soft.addColorStop(1, `rgba(${color},0)`);
      pen.fillStyle = soft;
      pen.fillRect(0, 0, 128, 128);
      return paper;
    })());
    ctx.globalAlpha = alpha;
    ctx.drawImage(art, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
  // 받지 말라는 표시
  function forbid(x, y, r) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const [width, color] of [[r * 0.34, '#ffffff'], [r * 0.2, '#e23b30']]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.moveTo(x - r * 0.7, y - r * 0.7);
      ctx.lineTo(x + r * 0.7, y + r * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawIntro() {
    const lessons = LESSONS[stage];
    if (!lessons || look.intro <= 0 || look.intro > PANEL) return;
    const pop = Math.min(clamp((PANEL - look.intro) / 0.22, 0, 1), clamp(look.intro / 0.2, 0, 1));
    const W = 262;
    const H = 176;
    ctx.save();
    ctx.translate(view.width / 2, 178);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.globalAlpha = pop;
    lessons.forEach((lesson, i) => {
      const x = (i ? 1 : -1) * (W / 2 + 8);
      roundBox(x - W / 2, -H / 2, W, H, 26);
      ctx.fillStyle = lesson.bad ? '#ffe3dc' : '#fff8e7';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      const bob = Math.sin(look.clock * 5 + i) * 4;
      if (lesson.bad) forbid(x, -18, 57);
      if (lesson.art === 'wind') {
        drawStreaks(x - 96, x + 96, -58, 32, 1, 1, 5, '#8aa3a8');
        arrow(x, -14 + bob * 0.3, 0, 1.5);
      } else sprite(lesson.art, x, -16 + (lesson.bad ? 0 : bob), { ay: 0.5, sx: lesson.size, sy: lesson.size, turn: lesson.bad ? Math.sin(look.clock * 6) * 0.06 : 0 });
      ctx.font = `29px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = lesson.bad ? '#b8291f' : INK;
      ctx.fillText(lesson.text, x, H / 2 - 24);
    });
    ctx.restore();
  }
  // 바람 줄기
  function drawStreaks(x0, x1, y0, y1, dir, alpha, count, color) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0 - 14, x1 - x0, y1 - y0 + 28);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = color;
    const span = x1 - x0 + 240;
    for (let i = 0; i < count; i++) {
      const speed = 300 + ((i * 97) % 5) * 60;
      const at = (((i * 0.618) % 1) * span + look.clock * speed) % span;
      const x = dir > 0 ? x0 - 120 + at : x1 + 120 - at;
      const y = lerp(y0, y1, ((i * 0.381966) % 1));
      ctx.globalAlpha = alpha * (0.35 + 0.45 * ((i * 0.27) % 1));
      ctx.beginPath();
      ctx.moveTo(x - dir * 62, y);
      ctx.quadraticCurveTo(x - dir * 20, y - 9, x + dir * 20, y);
      if (i % 3 === 0) ctx.arc(x + dir * 22, y - 11, 11, Math.PI / 2, dir > 0 ? -Math.PI : TAU, dir > 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShrooms() {
    for (const { x, squash } of sim.state.shrooms) {
      const wave = Math.sin(squash * 14) * squash;
      oval(x, C.FLOOR + 8, 44, 8, shade(0.3));
      sprite('shroom', x, C.FLOOR + 11, { sx: 1 + wave * 0.16, sy: 1 - wave * 0.26 });
    }
  }
  // 동굴 천장에 늘 매달려 있는 작은 고드름
  function drawCeiling() {
    if (stage !== 3) return;
    const top = -view.top;
    ctx.beginPath();
    ctx.moveTo(-10, top - 10);
    for (let x = -10, i = 0; x < view.width + 40; x += 34, i++) ctx.lineTo(x, top + 9 + ((i * 7) % 5) * 3);
    ctx.lineTo(view.width + 40, top - 10);
    ctx.closePath();
    ctx.fillStyle = '#171a44';
    ctx.fill();
    for (let i = 0, x = 16; x < view.width; i++, x += 46 + ((i * 29) % 4) * 17) {
      const size = 0.26 + ((i * 13) % 5) * 0.06;
      sprite('icicle', x, top - 4, { ay: 0, sx: size, sy: size });
    }
  }

  function drawThing(thing) {
    const { kind, state: phase } = thing;
    if (phase === 'gone' || (kind === 'icicle' && phase === 'landed') || (kind === 'rock' && phase === 'landed')) return;
    if (phase === 'hang') {
      const slide = ease(clamp(thing.t / 0.28, 0, 1));
      const shake = thing.t > 0.28 ? Math.sin(look.clock * 62) * 2.6 : 0;
      sprite('icicle', thing.x + shake, thing.y - (1 - slide) * 100, { ay: 0.5 });
      return;
    }
    const size = phase === 'fly' ? lerp(0.2, 1, thing.depth ** 1.5) : 1;
    // 메롱 알은 내려오기 전까지 진짜 알인 척한다
    if (kind === 'trick' && phase === 'fly') { eggSprite(thing, thing.x, thing.y, size, thing.spin * 0.5); return; }
    const squash = thing.squash;
    const fade = phase === 'landed' ? clamp(1 - thing.t / 0.6, 0, 1) : 1;
    let turn = phase === 'away' ? thing.spin : kind === 'burr' ? thing.spin * 0.5 : kind === 'rock' ? Math.sin(look.clock * 9 + thing.id) * 0.12 : kind === 'trick' ? Math.sin(look.clock * 13) * 0.14 : 0;
    let grow = size * (1 + squash * 0.12);
    if (kind === 'trick') grow *= 1.12 + 0.5 * clamp(1 - (look.clock - (thing.shown ?? 0)) / 0.2, 0, 1);
    if (kind === 'star') turn = -1.05 + Math.sin(look.clock * 6) * 0.08;
    sprite(kind, thing.x, thing.y, { ay: 0.5, turn, sx: grow, sy: grow * (1 - squash * 0.2), alpha: fade });
  }
  function drawPtero() {
    const { ptero } = sim.state;
    if (!ptero) return;
    const flap = Math.floor(look.clock * (ptero.state === 'carry' ? 9 : 6)) % 2;
    oval(ptero.x, C.FLOOR + 6, 46, 7, shade(0.22));
    sprite(flap ? 'ptero0' : 'ptero1', ptero.x, ptero.y + (flap ? -4 : 4), { ay: flap ? 0.62 : 0.42, flip: ptero.dir > 0, turn: ptero.state === 'dizzy' ? ptero.t * 7 : ptero.dir * (ptero.state === 'come' ? 0.1 : -0.06) });
  }
  function drawKing() {
    const { king } = sim.state;
    if (!king || king.state === 'open') return;
    const size = king.state === 'fly' ? lerp(0.16, 1, king.depth ** 1.5) : 1;
    const f = frames.king;
    const near = clamp((king.y - 40) / 320, 0, 1);
    const halo = 112 * size;
    const glow = ctx.createRadialGradient(king.x, king.y, halo * 0.2, king.x, king.y, halo);
    glow.addColorStop(0, 'rgba(255,236,150,.75)');
    glow.addColorStop(1, 'rgba(255,220,100,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(king.x - halo, king.y - halo, halo * 2, halo * 2);
    const shiver = king.hits >= 2 ? Math.sin(look.clock * 40) * 1.6 : 0;
    ctx.save();
    ctx.translate(king.x + shiver, king.y + f.uh * 0.42 * size);
    ctx.scale(size * (1 + king.squash * 0.16), size * (1 - king.squash * 0.2));
    ctx.translate(0, -f.uh * 0.42);
    sprite(king.hits >= 2 ? 'kingCrack' : 'king', 0, 0, { ay: 0.5, turn: king.state === 'fly' ? 0 : clamp(king.spin * 0.35, -0.5, 0.5) * near });
    ctx.restore();
  }
  // 얼음 땡
  function drawIce(place) {
    const kid = sim.state[place.name];
    const x = kid.x + place.side * C.BODY;
    ctx.save();
    ctx.translate(x, 0);
    ctx.beginPath();
    for (const [px, py] of [[-50, C.HEAD_Y - 6], [-24, C.HEAD_Y - 24], [28, C.HEAD_Y - 20], [54, C.HEAD_Y + 2], [60, C.FLOOR - 50], [52, C.FLOOR + 6], [-54, C.FLOOR + 6], [-60, C.FLOOR - 56]]) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(150,222,255,.5)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(235,252,255,.95)';
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-38, C.HEAD_Y + 40); ctx.lineTo(-38, C.HEAD_Y + 12); ctx.lineTo(-22, C.HEAD_Y - 6);
    ctx.moveTo(40, C.FLOOR - 26); ctx.lineTo(28, C.FLOOR - 12);
    ctx.stroke();
    ctx.restore();
  }

  // 둥지: 전체를 그리고 알을 얹은 다음 앞쪽 테두리만 한 번 더 그려 알이 안에 든 것처럼 보인다
  const RIM = [[-4, 41], [17, 44], [31.7, 51], [45, 56], [58.7, 59.5], [71, 60.5], [85.8, 59], [98, 56], [108, 52.4], [117.8, 51], [135, 43.8], [155, 32], [155, 103], [-4, 103]];
  const PILE = [[0, 1], [-25, 0], [25, 0], [-12, -9], [13, -9], [-37, -6], [37, -6], [-24, -17], [25, -17], [0, -21], [-12, -30], [13, -30]];
  function drawNest(nest, index) {
    sprite(scene.pillar, nest.x, C.FLOOR + 5, { flip: index === 1 });
    const f = frames.nest;
    const wobble = look.nest[index];
    ctx.save();
    ctx.translate(nest.x, 191 + f.uh);
    ctx.scale(1 + Math.sin(wobble * 16) * wobble * 0.07, 1 - Math.sin(wobble * 16) * wobble * 0.1);
    ctx.translate(-f.uw / 2, -f.uh);
    const paint = () => ctx.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, 0, 0, f.uw, f.uh);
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
    oval(kid.x + side * C.BODY, C.FLOOR + 2, 40 - up * 0.3, 8 - up * 0.06, shade(0.28));
    ctx.save();
    ctx.translate(left, top + f.foot);
    ctx.transform(1, 0, clamp(-kid.walk / 5200, -0.11, 0.11), 1, 0, 0);
    ctx.scale(1, breathe);
    ctx.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, 0, -f.foot, f.uw, f.uh);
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
    // 불돌에 그을린 자국
    for (let k = 0; k < sim.state.scorch; k++) {
      const [x, y] = between(far, near, [10, 6, 14][k], [0.5, 0.42, 0.6][k]);
      oval(x, y, 21, 10, 'rgba(120,62,30,.75)');
      oval(x + 2, y, 15, 7, '#4a2c20');
      oval(x, y + 1, 8, 3.6, '#241512');
    }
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

  // 받으면 안 되는 것이 떨어질 자리는 빨간 고리와 가위표로 알린다
  function warnMark(x, p) {
    const pulse = 1 + Math.sin(look.clock * 14) * 0.07;
    const rx = lerp(58, 40, p) * pulse;
    const ry = rx * 0.29;
    ctx.save();
    ctx.globalAlpha = 0.45 + p * 0.55;
    ctx.translate(x, C.FLOOR + 6);
    ctx.lineCap = 'round';
    for (const [width, color] of [[8, 'rgba(255,255,255,.9)'], [4.6, '#e23b30']]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.moveTo(-rx * 0.42, -ry * 0.46); ctx.lineTo(rx * 0.42, ry * 0.46);
      ctx.moveTo(rx * 0.42, -ry * 0.46); ctx.lineTo(-rx * 0.42, ry * 0.46);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawMarks() {
    const { king, things } = sim.state;
    for (const thing of things) {
      if (thing.landing == null || thing.kind === 'star' || (thing.kind === 'trick' && thing.state === 'fly')) continue;
      warnMark(thing.landing, thing.state === 'hang' ? clamp(thing.t / C.HANG, 0, 1) : thing.state === 'fly' ? thing.depth * 0.6 : 1);
    }
    if (king && king.landing != null && king.state !== 'open' && king.hits < C.KING_HITS) {
      const wide = 74 + Math.sin(look.clock * 8) * 5;
      ctx.save();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffd23f';
      oval(king.landing, C.FLOOR + 6, 44, 9, shade(0.5));
      ctx.beginPath();
      ctx.ellipse(king.landing, C.FLOOR + 6, wide, wide * 0.24, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (const thing of things) if (thing.kind === 'trick' && thing.state === 'fly') ringMark(thing);
    for (const egg of sim.state.eggs) ringMark(egg);
  }
  function ringMark(egg) {
    {
      if (egg.state !== 'fly' && egg.state !== 'air') return;
      if (egg.landing != null) {
        // 알이 떨어질 자리. 가까워질수록 또렷해진다.
        const p = egg.state === 'fly' ? egg.depth * 0.5 : 0.5 + 0.5 * clamp((egg.y - 92) / 290, 0, 1);
        const pulse = 1 + Math.sin(look.clock * 9) * 0.05;
        ctx.save();
        ctx.globalAlpha = 0.35 + p * 0.6;
        oval(egg.landing, C.FLOOR + 6, 13 + 13 * p, 4 + 3 * p, shade(0.55));
        ctx.lineWidth = 4;
        ctx.strokeStyle = egg.golden ? '#ffd23f' : '#ffffff';
        ctx.beginPath();
        ctx.ellipse(egg.landing, C.FLOOR + 6, lerp(62, 32, p) * pulse, lerp(17, 9, p) * pulse, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (!egg.aim) {
        oval(egg.x, C.FLOOR + 6, 20, 5, shade(0.4));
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
      oval(egg.x, C.FLOOR + 3, 26, 6, shade(0.28));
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
    oval(dad.x, C.FLOOR - 4, 48, 9, shade(0.28));
    sprite(name, dad.x, C.FLOOR - 3 - hop, { flip: dad.face < 0, ax: f.c[0] / f.uw, ay: f.foot / f.uh });
  }

  function drawBaby() {
    const { state } = sim;
    const x = state.left + C.NEST_INSET + 92;
    const egg = state.eggs.find(one => one.state === 'air' || one.state === 'fly');
    const party = state.status === 'clear' ? Math.abs(Math.sin(look.clock * 7)) * 22 : 0;
    const hop = Math.sin(Math.min(1, look.hop.baby) * Math.PI) * 24 + party;
    oval(x, C.FLOOR - 17, 23, 5, shade(0.25));
    sprite(hop > 5 ? 'baby2' : 'baby0', x, C.FLOOR - 17 - hop, { sx: 0.76, sy: 0.76 * (1 + Math.sin(look.clock * 4) * 0.015), flip: !!egg && egg.x < x });
  }

  // 손가락을 올릴 자리. 색으로 누구인지 알려 준다.
  function drawPads() {
    const { state } = sim;
    if (state.status !== 'playing' || state.frozen) return;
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
    const threat = learned.shoo < 4 && state.things.find(one => one.landing != null && one.kind !== 'star' && !(one.kind === 'trick' && one.state === 'fly') && (one.state !== 'fly' || one.depth > 0.6) && Math.abs(one.landing - middle) < sim.gap() / 2 + 34);
    if (look.intro > 0) hint = '';
    else if (state.king) hint = '';
    else if (threat) {
      const dir = threat.landing > middle ? -1 : 1;
      arrow(middle + dir * (40 + beat * 6), C.HAND_Y - 52, dir < 0 ? Math.PI : 0, 1.2, '#ff8a7d');
      hint = learned.shoo < 2 ? '비켜요!' : mode === 'duo' ? '쫙 벌리면 튕겨 내요!' : '톡 누르면 튕겨 내요!';
    } else if (holding && state.pair.snap <= 0) {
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
      const behind = bit.type === 'smoke' || bit.type === 'glow' || bit.type === 'twinkle';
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
      } else if (bit.type === 'glow') {
        const breathe = Math.sin(Math.PI * left) * (0.7 + 0.3 * Math.sin(look.clock * 5 + bit.turn));
        ctx.globalAlpha = breathe * 0.28;
        oval(0, 0, bit.size * 3, bit.size * 3, bit.color);
        ctx.globalAlpha = breathe;
        oval(0, 0, bit.size, bit.size, bit.color);
      } else if (bit.type === 'twinkle') {
        const r = bit.size * Math.sin(Math.PI * left);
        ctx.beginPath();
        for (let k = 0; k < 8; k++) ctx.lineTo(Math.sin((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r), Math.cos((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r));
        ctx.fill();
      } else if (bit.type === 'heart') {
        const s = bit.size * Math.min(1, left * 2.5);
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.bezierCurveTo(-s * 1.7, -s * 0.2, -s * 0.7, -s * 1.3, 0, -s * 0.4);
        ctx.bezierCurveTo(s * 0.7, -s * 1.3, s * 1.7, -s * 0.2, 0, s);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fill();
      } else if (bit.type === 'shard') {
        ctx.rotate(bit.turn);
        ctx.globalAlpha = Math.min(1, left * 3);
        ctx.beginPath();
        ctx.moveTo(0, -bit.size); ctx.lineTo(bit.size * 0.5, bit.size * 0.7); ctx.lineTo(-bit.size * 0.5, bit.size * 0.5);
        ctx.closePath();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(40,80,120,.7)';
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
    for (const thing of state.things) if (thing.state === 'fly' && thing.depth < 0.62) drawThing(thing);
    if (state.king?.state === 'fly' && state.king.depth < 0.62) drawKing();
    drawCeiling();
    state.nests.forEach(drawNest);
    drawBaby();
    drawShrooms();
    if (state.wind && Math.abs(state.wind.v) > 0.04) drawStreaks(0, view.width, 96, C.FLOOR - 10, Math.sign(state.wind.v), Math.abs(state.wind.v), 22, '#fff1dc');
    if (look.hint) label(look.hint, view.width / 2, 150, 33, '#ffffff', 1, 1 + Math.sin(look.clock * 7) * 0.012);
    drawMarks();
    drawDad();
    for (const egg of state.eggs) if (egg.state === 'hatch') drawHatch(egg);
    drawFinale();
    const juan = kidPlace('juan');
    const sian = kidPlace('sian');
    const points = clothPoints(juan, sian);
    oval(sim.center(), C.FLOOR + 6, sim.gap() * 0.44, 7, shade(0.2));
    drawCloth(points);
    drawHeldEggs(points);
    drawKid(juan);
    drawKid(sian);
    if (state.frozen) { drawIce(juan); drawIce(sian); }
    drawPtero();
    for (const thing of state.things) if (thing.state !== 'fly' || thing.depth >= 0.62) drawThing(thing);
    if (state.king && !(state.king.state === 'fly' && state.king.depth < 0.62)) drawKing();
    for (const egg of state.eggs) if (egg.state === 'air' || egg.state === 'stolen' || egg.state === 'dad' || (egg.state === 'fly' && egg.depth >= 0.62)) drawAirEgg(egg);
    if (state.smoke > 0) {
      // 메롱 알이 뿜은 보랏빛 연기
      const grow = 1.7 - state.smoke;
      for (let i = 0; i < 16; i++) {
        const x = sim.center() + Math.sin(i * 2.4) * (40 + i * 20) * (0.5 + Math.min(1, grow * 2)) + Math.sin(look.clock * 1.7 + i) * 16;
        const y = C.HAND_Y + 10 - (i % 6) * 38 - grow * 26;
        cloud(x, y, 74 + (i % 4) * 22, i % 2 ? '146,96,206' : '205,164,245', Math.min(1, state.smoke * 1.3) * 0.62);
      }
    }
    drawPads();
    drawGuide();
    drawBits(true);
    drawIntro();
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
  $('cardTitleButton').addEventListener('click', () => { if (opened()) openMap(); else toTitle(); });
  $('mapBack').addEventListener('click', toTitle);
  for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => chooseMode(button.dataset.mode));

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
  Promise.all([loadStage(0), decoded($('titleArt')), document.fonts?.load(`32px "Jua"`, '받아라').catch(() => {})])
    .then(() => { $('loading').hidden = true; $('modeButtons').hidden = false; })
    .catch(() => { $('loading').textContent = '그림을 불러오지 못했어요. 새로고침해 주세요.'; });
  audio.preload(0);
  layout();
  requestAnimationFrame(frame);

  // 자동 시험에서 지금 상태를 읽는다
  window.eggCatch = { get sim() { return sim; }, get view() { return view; }, get look() { return look; }, enter(index, how = 'duo') { mode = how; enter(index); } };
})();
