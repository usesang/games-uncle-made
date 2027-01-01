// 화면, 조작, 소리를 맡는다. 규칙은 sim.js에 있다.
(() => {
  'use strict';

  const { create, C, LEVELS } = window.TreeClimbSim;
  const { frames, image: atlasSource } = window.TREE_CLIMB_ATLAS;
  const audio = window.createTreeClimbAudio();
  const $ = id => document.getElementById(id);
  const shell = $('shell');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const INK = '#4a2a1a';
  const FONT = '"Jua","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  const TAU = Math.PI * 2;
  const STEP = 1 / 120;
  const KIDS = [{ id: 'juan', name: '주안이', color: '#1f8f86' }, { id: 'sian', name: '시안이', color: '#2f6fd0' }];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const rand = (a, b) => a + Math.random() * (b - a);
  const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  // 조금 오래된 아이폰에는 둥근 네모를 그리는 명령이 없다
  CanvasRenderingContext2D.prototype.roundRect ||= function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };

  const store = {
    get(key) { try { return localStorage.getItem('tree-climb-' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('tree-climb-' + key, value); } catch { /* 저장이 막힌 브라우저 */ } },
  };

  // ── 그림 ─────────────────────────────────────────────────
  const art = {};
  function load(name, source) {
    const image = new Image();
    image.src = source;
    return image.decode().then(() => { art[name] = image; });
  }

  // ── 놀이 상태 ────────────────────────────────────────────
  let screen = 'title'; // title 첫 화면, play 놀이
  let mode = 'duo';     // duo 둘이서, cpu 컴퓨터와
  let hero = store.get('hero') === '1' ? 1 : 0;
  let level = LEVELS[store.get('level')] ? store.get('level') : 'easy';
  let sim = null;
  let phase = 'idle';   // count 세는 중, run 노는 중, end 끝남
  let clock = 0;        // 지금 단계에 들어온 뒤 지난 시간
  let time = 0;
  let paused = false;
  let counted = 0;
  const wins = [0, 0];
  let views = [];
  let looks = [];

  // ── 화면 나누기 ──────────────────────────────────────────
  const screenSize = { w: 0, h: 0, ratio: 1, k: 1, split: true, strip: 0 };
  let meter = null;
  const settings = { size: clamp(Number(store.get('pad-size')) || 100, 80, 140), shade: clamp(Number(store.get('pad-shade')) || 88, 40, 100) };

  function layout() {
    const box = shell.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const { width: w, height: h } = box;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5, 2600 / Math.max(w, h));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const split = w > h;
    const k = split ? clamp(Math.min(h / 390, w / 844), 0.84, 1.8) : clamp(w / 390, 0.84, 1.7);
    const safe = getComputedStyle($('safeArea'));
    const inset = side => parseFloat(safe[`padding${side}`]) || 0;
    const strip = split ? Math.round(54 * k) : 0;
    Object.assign(screenSize, { w, h, ratio, k, split, strip });
    const first = mode === 'cpu' ? hero : 0;
    const half = (w - strip) / 2;
    const list = split
      ? [{ who: first, x: 0, w: half, inL: inset('Left'), inR: 0 }, { who: 1 - first, x: half + strip, w: half, inL: 0, inR: inset('Right') }]
      : [{ who: first, x: 0, w, inL: inset('Left'), inR: inset('Right') }];
    views = list.map(v => {
      const room = v.w - v.inL - v.inR;
      const U = Math.min(h / 7.8, (room * 0.64) / 4.3); // 1m의 크기
      const trunk = U * 4.3;
      // 부스터 버튼이 오른쪽 길의 아이를 가리지 않게 나무를 조금 왼쪽에 둔다
      const margin = (room - trunk) / 2;
      const shift = clamp((84 * k * settings.size) / 100 - margin, 0, margin * 0.25);
      return { ...v, h, U, trunk, lane: trunk / 3, cx: v.x + v.inL + room / 2 - shift, at: h * (split ? 0.53 : 0.56), chute: Math.min(0.86 * U, (margin - shift) * 0.86), robot: mode === 'cpu' && v.who !== hero };
    });
    for (const view of views) { view.bark = bakeTrunk(view); view.paths = new Map(); }

    const pause = $('pauseButton');
    const size = Math.max(44, 48 * k);
    shell.style.setProperty('--k', k);
    if (split) {
      const top = Math.max(8, inset('Top'));
      pause.style.left = `${w / 2 - size / 2}px`;
      pause.style.top = `${top}px`;
      meter = { x: w / 2, top: top + size + 34 * k, bottom: h - Math.max(14, inset('Bottom')) - 14 * k, r: 13 * k };
    } else {
      const top = Math.max(12, inset('Top') + 4);
      pause.style.left = `${w - Math.max(12, inset('Right')) - size}px`;
      pause.style.top = `${top}px`;
      meter = { x: w - Math.max(12, inset('Right')) - size / 2, top: top + size + 34 * k, bottom: top + size + Math.min(330 * k, h * 0.42), r: 13 * k };
    }
    buildPads(inset('Bottom'));
  }

  // 나무껍질은 화면 크기가 바뀔 때 한 번만 그려 둔다. 위아래를 뒤집어 이어 붙여 이음매가 없다.
  function bakeTrunk(view) {
    if (!art.bark) return null;
    const r = screenSize.ratio;
    const w = Math.max(2, Math.round(view.trunk * r));
    const tile = w;
    const sheet = document.createElement('canvas');
    sheet.width = w;
    sheet.height = tile * 2;
    const c = sheet.getContext('2d');
    c.drawImage(art.bark, 0, 0, w, tile);
    c.save();
    c.translate(0, tile * 2);
    c.scale(1, -1);
    c.drawImage(art.bark, 0, 0, w, tile);
    c.restore();
    const shade = c.createLinearGradient(0, 0, w, 0);
    for (const [at, color] of [[0, 'rgba(66,30,12,.62)'], [0.14, 'rgba(66,30,12,.2)'], [0.34, 'rgba(255,236,196,.16)'], [0.58, 'rgba(255,236,196,.06)'], [0.85, 'rgba(66,30,12,.24)'], [1, 'rgba(66,30,12,.68)']]) shade.addColorStop(at, color);
    c.fillStyle = shade;
    c.fillRect(0, 0, w, tile * 2);
    // 세 길의 경계를 옅은 점선으로
    c.fillStyle = 'rgba(255,244,214,.34)';
    const dash = (tile * 2) / 18;
    for (let i = 0; i < 18; i++) for (const x of [w / 3, (w * 2) / 3]) { c.beginPath(); c.roundRect(x - 1.5 * r, i * dash, 3 * r, dash * 0.42, 1.5 * r); c.fill(); }
    c.fillStyle = INK;
    c.fillRect(0, 0, 3 * r, tile * 2);
    c.fillRect(w - 3 * r, 0, 3 * r, tile * 2);
    return { sheet, tall: (tile * 2) / r };
  }

  // ── 조작 버튼 ────────────────────────────────────────────
  const ICON = {
    left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5v14L6 12z"/></svg>',
    right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l10-7z"/></svg>',
    up: '<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="45"/><circle class="fill" cx="50" cy="50" r="45" pathLength="100"/></svg><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l9 10h-5v9H8v-9H3z"/></svg>오르기',
    boost: '<svg viewBox="0 0 48 26" aria-hidden="true"><path d="M22.5 21C21 9 13 3 2 3c.5 4 2 6.500 4.500 7.500C6.500 14 8 16 11 16.500c0 3 2 5 5 5 2.500 0 5 0 6.500-.5zM25.500 21C27 9 35 3 46 3c-.5 4-2 6.500-4.500 7.500C41.500 14 40 16 37 16.500c0 3-2 5-5 5-2.500 0-5 0-6.500-.5z"/></svg>부스터',
  };
  const pads = [null, null];
  const held = new Map(); // 누르고 있는 손가락 → { who, button }
  const keys = new Set();

  function buildPads(bottom) {
    const { k, h } = screenSize;
    const size = k * (settings.size / 100);
    for (const view of views) {
      let pad = pads[view.who];
      if (!pad) {
        pad = pads[view.who] = document.createElement('div');
        const name = KIDS[view.who].name;
        pad.innerHTML = `<button type="button" class="left" aria-label="${name} 왼쪽으로">${ICON.left}</button><button type="button" class="right" aria-label="${name} 오른쪽으로">${ICON.right}</button><button type="button" class="up" aria-label="${name} 오르기">${ICON.up}</button><button type="button" class="boost" aria-label="${name} 부스터">${ICON.boost}</button><span class="tip move off" aria-hidden="true">옆으로</span><span class="tip go off" aria-hidden="true">꾹 누르기</span>`;
        for (const kind of ['left', 'right', 'up', 'boost']) wire(pad.querySelector('.' + kind), view.who, kind);
        pad.fill = pad.querySelector('.fill');
        pad.boost = pad.querySelector('.boost');
        pad.tips = [...pad.querySelectorAll('.tip')];
      }
      pad.className = 'pad' + (view.robot ? ' robot' : '');
      pad.style.cssText = `left:${view.x}px;width:${view.w}px;--k:${size};--low:${Math.max(12, Math.min(bottom, h * 0.06) + 2)}px;--in-l:${view.inL + 10}px;--in-r:${view.inR + 10}px;--shade:${settings.shade / 100}`;
      if (!pad.isConnected) $('pads').append(pad);
    }
    pads.forEach((pad, who) => { if (pad && !views.some(view => view.who === who)) pad.remove(); });
  }
  const playing = () => screen === 'play' && !paused && sim && phase === 'run';
  function wire(button, who, kind) {
    button.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      button.classList.add('down');
      held.set(event.pointerId, { who, kind, button });
      try { button.setPointerCapture(event.pointerId); } catch { /* 시험용 손가락 */ }
      act(who, kind);
    });
    const lift = event => {
      const finger = held.get(event.pointerId);
      if (!finger || finger.button !== button) return;
      held.delete(event.pointerId);
      button.classList.remove('down');
      steer(who);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, lift);
    // 키보드로 버튼을 고른 경우
    button.addEventListener('click', event => { if (event.detail === 0 && kind !== 'up') act(who, kind); });
  }
  function act(who, kind) {
    if (kind === 'up') steer(who);
    else if (!playing()) return;
    else if (kind === 'boost') sim.boost(who);
    else sim.side(who, kind === 'left' ? -1 : 1);
  }
  // 오르기는 누르고 있는 동안만 켜진다. 세는 동안 미리 누르고 있어도 된다
  function steer(who) {
    if (!sim || sim.state.players[who].brain) return;
    const finger = [...held.values()].some(f => f.who === who && f.kind === 'up');
    const solo = mode === 'cpu';
    sim.up(who, finger || ((solo || who === 0) && keys.has('KeyW')) || ((solo || who === 1) && keys.has('ArrowUp')));
  }
  function dropInputs() {
    for (const { button } of held.values()) button.classList.remove('down');
    held.clear();
    keys.clear();
    if (sim) for (const p of sim.state.players) if (!p.brain) p.up = false;
  }
  const KEYS = { KeyA: [0, 'left'], KeyD: [0, 'right'], KeyW: [0, 'up'], KeyS: [0, 'boost'], ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'], ArrowUp: [1, 'up'], ArrowDown: [1, 'boost'] };
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || screen !== 'play') return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (event.repeat || phase === 'end') return;
      if (paused) resume(); else pause();
      return;
    }
    const key = KEYS[event.code];
    if (!key || paused) return;
    event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    act(mode === 'cpu' ? hero : key[0], key[1]);
  });
  window.addEventListener('keyup', event => {
    if (!keys.delete(event.code)) return;
    steer(0);
    steer(1);
  });

  function updatePads() {
    for (const view of views) {
      const pad = pads[view.who];
      const p = sim?.state.players[view.who];
      if (!pad || !p) continue;
      pad.fill.style.strokeDashoffset = 100 - p.gauge * 100;
      pad.boost.classList.toggle('on', p.gauge >= 1 && phase === 'run');
      const novice = phase === 'count' || (phase === 'run' && p.climbed < 2.5);
      pad.tips[1].classList.toggle('off', !novice);
      pad.tips[0].classList.toggle('off', !(phase === 'run' && p.climbed > 1 && p.x === p.index * 2 && p.h < 7));
    }
  }

  // ── 알갱이와 떠오르는 글자. 자리는 나무 가운데에서 몇 m인지로 적는다 ───────
  let bits = [];
  let words = [];
  function burst(type, x, h, count, { speed = 3, up = 0, life = 0.7, size = 0.16, g = 9, colors = ['#ffd15c'], wide = 0.3 } = {}) {
    for (let i = 0; i < count && bits.length < 260; i++) {
      const a = rand(0, TAU);
      const v = speed * rand(0.35, 1);
      const span = life * rand(0.6, 1.25);
      bits.push({ type, x: x + rand(-wide, wide), h: h + rand(-wide, wide), vx: Math.cos(a) * v, vh: Math.sin(a) * v + up, g, life: span, span, size: size * rand(0.6, 1.25), color: colors[i % colors.length], turn: rand(0, TAU), spin: rand(-7, 7) });
    }
  }
  // 글자는 그 아이의 머리 위를 따라다닌다
  const say = (text, who, color = '#ffd15c', size = 0.56) => { words = words.filter(word => word.who !== who); words.push({ text, who, color, size, life: 1 }); };
  const PARTY = ['#ffd15c', '#ee6f61', '#58b7e8', '#8cc63f', '#b884dd', '#ffffff'];
  const LEAF = ['#7cb342', '#9ccc4f', '#558b2f'];
  const metre = x => (x - 1) * (4.3 / 3); // 길 → 나무 가운데에서 몇 m

  // ── 미끄럼틀 길. 입구에서 나무 바깥으로 나갔다가 아래에서 다시 들어온다 ─────
  function chuteX(view, slide, h) {
    const way = slide.lane - 1;
    const out = ease(clamp((slide.top - h) / 2.1, 0, 1)) * ease(clamp((h - slide.end) / 2.1, 0, 1));
    return lerp(way * view.lane, way * (view.trunk / 2 + view.chute * 0.52), out) + way * Math.sin((slide.top - h) * 0.85) * view.chute * 0.1 * out;
  }

  // ── 시작과 끝 ────────────────────────────────────────────
  function show(next) {
    screen = next;
    shell.dataset.screen = next;
    $('titleScreen').inert = next !== 'title';
  }
  function enterFullscreen() {
    if (document.fullscreenElement || window.navigator.standalone) return;
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!request) return;
    Promise.resolve(request.call(root)).then(() => (mode === 'duo' ? window.screen.orientation?.lock?.('landscape') : window.screen.orientation?.unlock?.())).catch(() => {});
  }
  function begin() {
    audio.unlock();
    audio.play('tap');
    if (coarse) enterFullscreen();
    dropInputs();
    sim = create({ seed: Math.floor(Math.random() * 2 ** 31), brains: [0, 1].map(who => (mode === 'cpu' && who !== hero ? level : null)) });
    looks = [0, 1].map(() => ({ cam: 0, hand: 0, squash: 0, feather: 0 }));
    bits = [];
    words = [];
    phase = 'count';
    clock = 0;
    counted = 0;
    shell.classList.remove('over');
    $('setup').hidden = true;
    $('card').hidden = true;
    paused = false;
    show('play');
    layout();
    checkTurn();
  }
  function announce(text) {
    const el = $('announcement');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  const nameOf = who => (mode === 'cpu' && who !== hero ? '컴퓨터' : KIDS[who].name);

  // ── 일시정지와 결과 카드 ──────────────────────────────────
  let mainAction = () => {};
  function openCard({ title, text = '', main, action, pausing = false, art: pose = null }) {
    $('cardTitle').textContent = title;
    $('cardText').textContent = text;
    $('cardMain').textContent = main;
    mainAction = action;
    $('settings').hidden = !pausing;
    $('cardRestart').hidden = !pausing;
    $('cardArt').hidden = !pose;
    $('card').firstElementChild.classList.toggle('win', Boolean(pose));
    if (pose) portrait($('cardArt'), pose, 1.06);
    $('card').hidden = false;
    $('cardMain').focus({ preventScroll: true });
  }
  function pause() {
    if (screen !== 'play' || paused || phase === 'end' || !$('turn').hidden) return;
    paused = true;
    dropInputs();
    audio.pause();
    openCard({ title: '잠깐 쉬어요', main: '이어서 하기', action: resume, pausing: true });
  }
  function resume() {
    $('card').hidden = true;
    paused = false;
    audio.resume();
    checkTurn();
  }
  function finish() {
    const winner = sim.state.winner;
    const human = mode === 'duo' || winner === hero;
    const seconds = Math.round(sim.state.time);
    const spent = `${seconds >= 60 ? `${Math.floor(seconds / 60)}분 ` : ''}${seconds % 60}초`;
    const other = sim.state.players[1 - winner];
    openCard({
      title: human ? `${KIDS[winner].name} 승리!` : '컴퓨터가 이겼어요',
      text: `${human ? `${spent} 만에 보물을 찾았어요!` : `${Math.max(1, Math.ceil(C.GOAL - other.h))}m 남았어요. 다시 해 볼까요?`}\n${nameOf(0)} ${wins[0]} : ${wins[1]} ${nameOf(1)}`,
      main: '한 판 더',
      action: begin,
      art: human ? `${KIDS[winner].id}-cheer` : `${KIDS[hero].id}-sit`,
    });
  }
  function toTitle() {
    paused = false;
    sim = null;
    phase = 'idle';
    wins[0] = wins[1] = 0;
    dropInputs();
    for (const id of ['card', 'setup', 'turn']) $(id).hidden = true;
    audio.resume();
    show('title');
  }
  // 둘이서 할 때 세로로 서 있으면 가로로 돌려 달라고 한다. 돌리면 이어진다
  function checkTurn() {
    const wrong = screen === 'play' && mode === 'duo' && !screenSize.split && phase !== 'end';
    $('turn').hidden = !wrong;
    if (wrong) dropInputs();
  }

  // ── 소리와 효과 ──────────────────────────────────────────
  const voice = who => {
    const at = views.findIndex(view => view.who === who);
    return { side: screenSize.split ? (at === 0 ? -1 : 1) : 0, level: mode === 'cpu' && who !== hero ? 0.35 : 1 };
  };
  function react(event) {
    const { type, who, h } = event;
    const x = metre(event.x);
    const p = sim.state.players[who];
    const sound = voice(who);
    if (type === 'side') { audio.play('side', sound); burst('leaf', x, h - 0.6, 3, { colors: LEAF, speed: 2, size: 0.14 }); }
    else if (type === 'bump') {
      audio.play('bump', sound);
      if (!p.brain) navigator.vibrate?.(40);
      burst('star', metre(event.item.lane), (event.item.h + h) / 2 + 0.3, 7, { speed: 4.2, size: 0.2, colors: ['#ffe27a', '#fff'] });
      say({ burr: '따끔!', hive: '윙윙!', snake: '물컹!', thorn: '콕!' }[event.item.kind], who, '#fff');
    } else if (type === 'slide') { audio.play('slide', { ...sound, value: p.slideTime }); say('미끄러진다!', who); }
    else if (type === 'landed') { audio.play('landed', sound); burst('leaf', x, h - 0.5, 6, { colors: LEAF, speed: 3 }); }
    else if (type === 'ready') audio.play('ready', sound);
    else if (type === 'fly') { audio.play('fly', sound); say('슈웅!', who, '#fff', 0.66); burst('feather', x, h, 12, { speed: 4, g: 1.6, life: 1.3, size: 0.24, colors: ['#fff', '#f3ecff'] }); }
    else if (type === 'win') {
      wins[who] += 1;
      phase = 'end';
      clock = 0;
      dropInputs();
      shell.classList.add('over');
      audio.play(mode === 'duo' || who === hero ? 'win' : 'lose', { level: 1 });
      updatePads();
    }
  }

  function update(dt) {
    time += dt;
    if (phase === 'count') {
      clock += dt;
      const n = Math.floor(clock / 0.8);
      if (n >= counted && counted < 4) {
        announce(['3', '2', '1', '출발!'][counted]);
        audio.play(counted < 3 ? 'count' : 'go');
        counted += 1;
        if (counted === 4) { phase = 'run'; clock = 0; steer(0); steer(1); }
      }
    } else if (phase === 'run') {
      clock += dt;
      for (let left = dt; left > 1e-9; left -= STEP) sim.step(Math.min(STEP, left));
      for (const event of sim.drain()) react(event);
    } else if (phase === 'end') {
      const before = clock;
      clock += dt;
      const passed = at => before < at && clock >= at;
      if (passed(0.85)) { audio.play('chest'); burst('star', 0, C.GOAL + 3.4, 22, { speed: 6, size: 0.26, life: 1.3, g: 5, colors: ['#ffe27a', '#fff', '#ffd15c'] }); }
      for (const at of [0.9, 1.4, 1.9]) if (passed(at)) burst('paper', rand(-1.5, 1.5), C.GOAL + 5, 26, { speed: 5, up: 1, life: 2, g: 4, size: 0.2, colors: PARTY, wide: 1.2 });
      if (passed(3)) finish();
    }
    for (const p of sim.state.players) {
      const look = looks[p.index];
      const hand = Math.floor(p.climbed / 0.62);
      if (p.mode === 'climb' && hand !== look.hand && phase === 'run') audio.play('grab', { ...voice(p.index), value: hand % 2 });
      look.hand = hand;
      if (p.mode === 'fly') {
        look.feather -= dt;
        if (look.feather <= 0) { look.feather = 0.09; burst('feather', metre(p.x), p.h - 0.9, 1, { speed: 1.2, g: 2, life: 1, size: 0.2, colors: ['#fff'], wide: 0.7 }); }
      }
      look.cam = p.h;
    }
    for (const b of bits) { b.life -= dt; b.vh -= b.g * dt; b.x += b.vx * dt; b.h += b.vh * dt; b.turn += b.spin * dt; if (b.type !== 'star') { b.vx *= 1 - 1.6 * dt; b.vh *= 1 - 1.6 * dt; } }
    bits = bits.filter(b => b.life > 0);
    for (const word of words) word.life -= dt;
    words = words.filter(word => word.life > 0);
    updatePads();
  }

  // ── 그리기 ───────────────────────────────────────────────
  // name 그림을 기준점이 (x, y)에 오게 그린다. U는 1m의 크기다
  function draw(name, x, y, U, { turn = 0, flip = 1, sx = 1, sy = 1 } = {}) {
    const f = frames[name];
    const s = U / f.ppm;
    ctx.save();
    ctx.translate(x, y);
    if (turn) ctx.rotate(turn);
    ctx.scale(s * flip * sx, s * sy);
    ctx.drawImage(art.atlas, f.x, f.y, f.w, f.h, -f.ax, -f.ay, f.w, f.h);
    ctx.restore();
  }
  const footOf = name => (frames[name].h - frames[name].ay) / frames[name].ppm; // 기준점에서 발까지 (m)
  function label(text, x, y, size, color = '#fff', alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = 'center';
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

  const CROWN = { wide: 8.3, trunkTop: 0.54, floor: 0.47, front: 0.68 }; // 꼭대기 그림 속 자리 (높이에 대한 비율)
  const crownHigh = () => (CROWN.wide * art.crown.naturalHeight) / art.crown.naturalWidth;
  const TRUNK_TOP = C.GOAL + 1.9;
  const floorAt = () => TRUNK_TOP + (CROWN.trunkTop - CROWN.floor) * crownHigh();
  const GROUND = -1.72;

  function drawView(view) {
    const { x, w, h, U, cx, trunk, lane } = view;
    const players = sim.state.players;
    const self = players[view.who];
    let cam = self.h;
    if (phase === 'end') {
      const k = ease(clamp((clock - (self.index === sim.state.winner ? 0 : 0.5)) / 1, 0, 1));
      cam = lerp(self.h, C.GOAL + 2.1, k); // 마지막에는 둘 다 꼭대기를 본다
    }
    const Y = m => view.at - (m - cam) * U;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, w, h);
    ctx.clip();

    // 하늘. 숲에서 구름을 지나 별하늘까지 한 장이다
    const sky = art.sky;
    const fit = Math.max(w / sky.naturalWidth, (h * 1.55) / sky.naturalHeight);
    const skyW = sky.naturalWidth * fit;
    const skyH = sky.naturalHeight * fit;
    ctx.drawImage(sky, x + w / 2 - skyW / 2, -(skyH - h) * (1 - clamp(cam / C.GOAL, 0, 1)), skyW, skyH);

    // 구름은 나무보다 천천히 내려간다
    for (let i = 0; i < 16; i++) {
      const at = 24 + i * 7.6;
      const y = view.at - (at - cam) * U * 0.5;
      if (y < -U * 2 || y > h + U * 2) continue;
      const size = U * (0.9 + hash(i) * 0.9);
      const px = cx + (i % 2 ? 1 : -1) * (trunk * 0.5 + U * (0.1 + hash(i + 9) * 1.4)) + Math.sin(time * 0.25 + i) * U * 0.25;
      ctx.fillStyle = `rgba(255,255,255,${0.5 + hash(i + 3) * 0.25})`;
      ctx.beginPath();
      for (const [dx, dy, r] of [[-1, 0.1, 0.5], [-0.35, -0.2, 0.66], [0.4, -0.08, 0.58], [1, 0.14, 0.42]]) { ctx.moveTo(px + dx * size + r * size, y + dy * size); ctx.arc(px + dx * size, y + dy * size, r * size, 0, TAU); }
      ctx.fill();
    }

    const top = Y(TRUNK_TOP);
    const ground = Y(GROUND);
    const crownW = CROWN.wide * U;
    const crownH = crownHigh() * U;
    const crownY = top - CROWN.trunkTop * crownH;
    const nearTop = crownY + crownH > 0;
    if (nearTop) ctx.drawImage(art.crown, cx - crownW / 2, crownY, crownW, crownH);

    // 옆 나뭇가지. 미끄럼틀이 지나는 쪽은 비운다
    for (let i = Math.max(0, Math.floor((cam - 9) / 3.4)); i < (cam + 11) / 3.4; i++) {
      const at = 2.5 + i * 3.4 + hash(i) * 1.2;
      const way = hash(i + 40) < 0.5 ? -1 : 1;
      if (at > C.GOAL - 3 || sim.tree.slides.some(s => s.lane - 1 === way && at < s.top + 1.6 && at > s.end - 1.6)) continue;
      draw(hash(i + 7) < 0.55 ? 'branch0' : 'branch1', cx + way * (trunk / 2 - 0.12 * U), Y(at), U, { flip: way, turn: way * (-0.16 + Math.sin(time * 1.1 + i) * 0.025) });
    }

    // 땅과 뿌리
    if (ground < h + U) {
      ctx.fillStyle = '#6fa83c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, ground + U * 2.3, Math.max(w, trunk * 1.9), U * 2.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a8703f';
      ctx.beginPath();
      ctx.moveTo(cx - trunk / 2 + 1.5, ground - U * 0.9);
      ctx.quadraticCurveTo(cx - trunk / 2, ground + U * 0.1, cx - trunk / 2 - U * 0.75, ground + U * 0.4);
      ctx.quadraticCurveTo(cx, ground + U * 0.75, cx + trunk / 2 + U * 0.75, ground + U * 0.4);
      ctx.quadraticCurveTo(cx + trunk / 2, ground + U * 0.1, cx + trunk / 2 - 1.5, ground - U * 0.9);
      ctx.fill();
      ctx.stroke();
    }

    // 나무 줄기
    const from = Math.max(0, top);
    const to = Math.min(h, ground + U * 0.42);
    if (view.bark && to > from) {
      const { sheet, tall } = view.bark;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - trunk / 2, from, trunk, to - from);
      ctx.clip();
      for (let y = Y(0) - Math.ceil((Y(0) - from) / tall) * tall; y < to; y += tall) ctx.drawImage(sheet, cx - trunk / 2, y, trunk, tall + 0.5);
      ctx.restore();
    }

    if (ground < h + U) {
      // 뿌리 앞의 풀과 꽃
      for (let i = 0; i < 16; i++) {
        const px = cx + (i / 15 - 0.5) * Math.max(w * 1.1, trunk * 1.7);
        const py = ground + U * (0.35 + hash(i + 80) * 0.5);
        const tall = U * (0.22 + hash(i + 90) * 0.2);
        ctx.fillStyle = i % 2 ? '#8cc63f' : '#4f8a2b';
        ctx.beginPath();
        for (const lean of [-0.5, 0, 0.5]) { ctx.moveTo(px + lean * tall * 0.5 - tall * 0.13, py); ctx.quadraticCurveTo(px + lean * tall * 0.6, py - tall * 0.6, px + lean * tall * 1.5, py - tall * (1.1 - Math.abs(lean) * 0.4)); ctx.quadraticCurveTo(px + lean * tall, py - tall * 0.4, px + lean * tall * 0.5 + tall * 0.13, py); }
        ctx.fill();
        if (i % 3 === 0) { ctx.fillStyle = ['#fff', '#ffd15c', '#ff9db0'][i % 9 / 3]; for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(px + Math.cos((j * TAU) / 5) * tall * 0.2, py + tall * 0.35 + Math.sin((j * TAU) / 5) * tall * 0.2, tall * 0.15, 0, TAU); ctx.fill(); } }
      }
    }

    for (const slide of sim.tree.slides) if (Y(slide.top) < h + U && Y(slide.end) > -U) drawChute(view, slide, Y);

    for (const row of sim.tree.rows) {
      const y = Y(row.h);
      if (y < -U || y > h + U) continue;
      for (const item of row.items) {
        const sway = Math.sin(time * 2.2 + item.id);
        const hit = players.some(p => p.mode === 'bump' && p.t < 0.3 && Math.abs(p.slipFrom - item.h) < 1.3 && Math.abs(p.x - item.lane) < 0.9);
        draw(item.kind, cx + (item.lane - 1) * lane, y, U, { turn: sway * 0.05, sx: 1 + sway * 0.015 + (hit ? 0.14 : 0), sy: 1 - sway * 0.015 - (hit ? 0.1 : 0) });
      }
    }

    // 꼭대기. 마루의 앞쪽은 줄기 끝을 가린다
    if (nearTop) {
      const cut = CROWN.front;
      // 마루 밑 그늘
      const shade = ctx.createLinearGradient(0, crownY + crownH * (cut - 0.06), 0, crownY + crownH * (cut + 0.16));
      shade.addColorStop(0, 'rgba(40,18,6,.75)');
      shade.addColorStop(1, 'rgba(40,18,6,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(cx - trunk / 2, crownY + crownH * (cut - 0.06), trunk, crownH * 0.22);
      ctx.drawImage(art.crown, 0, 0, art.crown.naturalWidth, art.crown.naturalHeight * cut, cx - crownW / 2, crownY, crownW, crownH * cut);
      const floor = Y(floorAt());
      const open = phase === 'end' && clock > 0.85;
      if (open) {
        ctx.save();
        ctx.translate(cx, floor - U * 0.9);
        ctx.rotate(time * 0.35);
        ctx.fillStyle = 'rgba(255,236,150,.34)';
        for (let i = 0; i < 10; i++) { ctx.rotate(TAU / 10); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-U * 0.5, -U * 3.4); ctx.lineTo(U * 0.5, -U * 3.4); ctx.fill(); }
        ctx.restore();
      }
      const pop = open ? 1 + Math.max(0, 0.2 - (clock - 0.85)) : 1 + Math.sin(time * 4) * 0.012;
      draw(open ? 'chestOpen' : 'chest', cx, floor, U, { sy: pop, sx: 2 - pop });
    }

    // 상대를 먼저, 나를 나중에 그린다
    for (const p of [players[1 - view.who], self]) drawPlayer(view, p, Y, p !== self);

    for (const b of bits) {
      const px = cx + b.x * U;
      const py = Y(b.h);
      if (py < -20 || py > h + 20) continue;
      const r = b.size * U;
      ctx.globalAlpha = clamp((b.life / b.span) * 2, 0, 1);
      ctx.fillStyle = b.color;
      if (b.type === 'star') { starPath(px, py, r, b.turn); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.stroke(); }
      else if (b.type === 'paper') { ctx.save(); ctx.translate(px, py); ctx.rotate(b.turn); ctx.fillRect(-r / 2, -r * 0.3 * Math.abs(Math.cos(b.turn * 2)), r, r * 0.6 * Math.abs(Math.cos(b.turn * 2)) + 1); ctx.restore(); }
      else { ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.42, b.turn * (b.type === 'feather' ? 0.3 : 1), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    for (const word of words) {
      const p = players[word.who];
      if (p.mode === 'top') continue;
      const size = Math.max(17, word.size * U) * (1 + Math.max(0, word.life - 0.85) * 2);
      label(word.text, clamp(cx + (p.x - 1) * lane, x + view.inL + size * 2, x + w - view.inR - size * 2), Y(p.h + (p === self ? 1.5 : 1.85)) - (1 - word.life) * 0.3 * U, size, word.color, clamp(word.life * 3, 0, 1));
    }

    // 날 때 스치는 바람
    if (self.mode === 'fly') {
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = Math.max(2, U * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 9; i++) { const px = x + w * hash(i + 60); const y = ((time * (2.2 + hash(i)) + hash(i + 20)) % 1.3) * h - U; ctx.moveTo(px, y); ctx.lineTo(px, y + U * (0.8 + hash(i + 5))); }
      ctx.stroke();
    }
    if (view.robot) label('컴퓨터', cx, h - 30 * screenSize.k, 24 * screenSize.k);
    ctx.restore();
  }

  function drawChute(view, slide, Y) {
    const { U, cx, chute } = view;
    const key = slide.id;
    let path = view.paths.get(key);
    if (!path) {
      path = { line: new Path2D(), ribs: new Path2D() };
      for (let h = slide.top; h >= slide.end; h -= 0.1) path.line.lineTo(chuteX(view, slide, h), (slide.top - h) * U);
      for (let h = slide.top - 1.3; h > slide.end + 1; h -= 1.1) { const px = chuteX(view, slide, h); const y = (slide.top - h) * U; path.ribs.moveTo(px - chute * 0.42, y); path.ribs.quadraticCurveTo(px, y + chute * 0.22, px + chute * 0.42, y); }
      view.paths.set(key, path);
    }
    const way = slide.lane - 1;
    const y = Y(slide.top);
    ctx.save();
    ctx.translate(cx, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, wide] of [[INK, chute], [`#ef7f2c`, chute - 6], ['#ffb732', chute * 0.66], ['#ffd15c', chute * 0.42]]) { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.stroke(path.line); }
    ctx.strokeStyle = 'rgba(190,84,20,.55)';
    ctx.lineWidth = Math.max(2, U * 0.05);
    ctx.stroke(path.ribs);
    ctx.restore();
    // 입구는 길을 거의 다 차지하는 둥근 구멍이다
    const ex = cx + way * view.lane;
    const rx = Math.min(view.lane * 0.47, U * 0.68);
    const ry = U * 0.56;
    for (const [color, d] of [[INK, 0], ['#ef7f2c', 3], ['#ffb732', U * 0.1], [INK, U * 0.17], ['#7a3f16', U * 0.2]]) { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(ex, y, rx - d, ry - d, 0, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#ffd15c';
    ctx.lineWidth = Math.max(3, U * 0.1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const slip = ((time * 1.6) % 1) * 0.16;
    for (const dy of [-0.2, 0.06]) { ctx.beginPath(); ctx.moveTo(ex - U * 0.19, y + (dy + slip - 0.08) * U); ctx.lineTo(ex, y + (dy + slip + 0.08) * U); ctx.lineTo(ex + U * 0.19, y + (dy + slip - 0.08) * U); ctx.stroke(); }
  }

  function drawPlayer(view, p, Y, other) {
    const { U, cx, lane } = view;
    const kid = KIDS[p.index].id;
    let x = cx + (p.x - 1) * lane;
    let y = Y(p.h);
    let pose = `${kid}-climb${Math.floor(p.climbed / 0.62) % 2}`;
    const opt = {};
    if (p.mode === 'climb') {
      const k = (p.climbed / 0.62) % 1;
      if (p.moving) { y += Math.sin(k * Math.PI) * 0.05 * U; opt.turn = (Math.floor(p.climbed / 0.62) % 2 ? 1 : -1) * 0.035 * Math.sin(k * Math.PI); }
      else y += Math.sin(time * 2.6 + p.index) * 0.02 * U;
      opt.turn = (opt.turn || 0) + clamp(p.lane - p.x, -1, 1) * 0.16;
    } else if (p.mode === 'bump') {
      pose = `${kid}-ouch`;
      x += Math.sin(p.t * 46) * 0.07 * U * Math.max(0, 1 - p.t / 0.45);
    } else if (p.mode === 'slide') {
      pose = `${kid}-slide`;
      x = cx + chuteX(view, p.slide, clamp(p.h, p.slide.end, p.slide.top));
      const below = chuteX(view, p.slide, clamp(p.h - 0.4, p.slide.end, p.slide.top));
      opt.turn = clamp((cx + below - x) / U, -0.6, 0.6) * -0.5 + Math.sin(time * 16) * 0.03;
      y -= 0.35 * U;
    } else if (p.mode === 'fly') {
      pose = `${kid}-fly${Math.floor(p.t * 7) % 2}`;
      y += Math.sin(p.t * 22) * 0.05 * U;
      opt.turn = clamp(p.lane - p.x, -1, 1) * 0.22;
    } else if (p.mode === 'top') {
      // 마루로 폴짝 뛰어올라 상자 옆에 선다
      pose = `${kid}-cheer`;
      const k = clamp(clock / 0.6, 0, 1);
      const side = p.lane === 2 ? 1 : -1;
      x = cx + lerp((p.x - 1) * lane, side * 1.62 * U, ease(k));
      const stand = Y(floorAt() - 0.28) - footOf(pose) * U;
      y = lerp(y, stand, k) - Math.sin(k * Math.PI) * 1.1 * U;
      if (k < 1) pose = `${kid}-fly0`.replace('fly0', 'climb0');
      else if (clock > 0.85) y -= Math.abs(Math.sin((clock - 0.85) * 5.2)) * 0.34 * U;
    }
    if (other && p.mode !== 'top') {
      // 같은 길에서 스칠 때는 상대를 조금 비켜 그린다
      const self = sim.state.players[view.who];
      const close = clamp(1.5 - Math.abs(p.h - self.h) / 1.6, 0, 1) * clamp(1.4 - Math.abs(p.x - self.x) * 1.6, 0, 1);
      x += (self.x > 1.2 ? -1 : self.x < 0.8 ? 1 : p.index ? 1 : -1) * close * 0.42 * lane;
    }
    if (y < -U * 2 || y > view.h + U * 2) return;
    if (p.safe > 0 && Math.floor(p.safe * 12) % 2) ctx.globalAlpha = 0.6;
    draw(pose, x, y, U, opt);
    ctx.globalAlpha = 1;
    if (p.mode === 'bump') for (let i = 0; i < 3; i++) { const a = time * 7 + (i * TAU) / 3; starPath(x + Math.cos(a) * 0.62 * U, y - 0.92 * U + Math.sin(a) * 0.16 * U, 0.15 * U, a); ctx.fillStyle = '#ffe27a'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.stroke(); }
    if (other && p.mode !== 'top') {
      const text = nameOf(p.index);
      const size = clamp(0.3 * U, 13, 26);
      ctx.font = `${size}px ${FONT}`;
      const wide = ctx.measureText(text).width + size;
      const ny = y - 1.22 * U;
      ctx.fillStyle = KIDS[p.index].color;
      ctx.beginPath();
      ctx.roundRect(x - wide / 2, ny - size * 0.75, wide, size * 1.5, size * 0.75);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, ny + size * 0.06);
    }
  }

  // 가운데 막대. 둘이 지금 어디쯤인지 보여 준다
  function drawMeter() {
    const { x, top, bottom, r } = meter;
    if (screenSize.split) { ctx.fillStyle = '#173d43'; ctx.fillRect((screenSize.w - screenSize.strip) / 2, 0, screenSize.strip, screenSize.h); }
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#fff8e7';
    ctx.beginPath();
    ctx.roundRect(x - r * 0.5, top, r, bottom - top + r * 0.5, r * 0.5);
    ctx.fill();
    ctx.stroke();
    draw('chest', x, top + r * 0.4, r * 1.3);
    const at = p => bottom - clamp(p.h / C.GOAL, 0, 1) * (bottom - top - r);
    for (const p of [...sim.state.players].sort((a, b) => a.h - b.h)) {
      const px = x + (views[0].who === p.index ? -1 : 1) * r * 0.5;
      const py = at(p);
      const f = frames[`${KIDS[p.index].id}-climb0`];
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fillStyle = KIDS[p.index].color;
      ctx.fill();
      ctx.clip();
      const s = (r * 2) / (0.98 * f.ppm);
      ctx.drawImage(art.atlas, f.x, f.y, f.w, f.h, px - (f.ax + 0.04 * f.ppm) * s, py - (f.ay - 0.37 * f.ppm) * s, f.w * s, f.h * s);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = KIDS[p.index].color;
      ctx.stroke();
    }
  }
  function render() {
    const { ratio, w, h } = screenSize;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const view of views) drawView(view);
    drawMeter();
  }
  // 카드에 넣는 그림
  function portrait(target, name, fill = 0.96) {
    const c = target.getContext('2d');
    const f = frames[name];
    const s = Math.min((target.width * fill) / f.w, (target.height * 0.96) / f.h);
    c.clearRect(0, 0, target.width, target.height);
    c.drawImage(art.atlas, f.x, f.y, f.w, f.h, (target.width - f.w * s) / 2, (target.height - f.h * s) / 2, f.w * s, f.h * s);
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (screen !== 'play' || !sim) return;
    if (!paused && $('turn').hidden) update(dt);
    render();
  }

  // ── 단추 ─────────────────────────────────────────────────
  $('pauseButton').addEventListener('click', pause);
  $('cardMain').addEventListener('click', () => mainAction());
  $('cardRestart').addEventListener('click', begin);
  $('cardTitleButton').addEventListener('click', toTitle);
  $('turnBack').addEventListener('click', toTitle);
  $('turnSolo').addEventListener('click', () => { toTitle(); openSetup(); });
  $('duoButton').addEventListener('click', () => { mode = 'duo'; begin(); });
  $('cpuButton').addEventListener('click', openSetup);
  $('setupBack').addEventListener('click', () => { $('setup').hidden = true; });
  $('setupGo').addEventListener('click', () => { mode = 'cpu'; begin(); });
  function openSetup() {
    audio.unlock();
    audio.play('tap');
    $('setup').hidden = false;
    choose();
  }
  function choose() {
    for (const button of document.querySelectorAll('[data-hero]')) button.setAttribute('aria-checked', Number(button.dataset.hero) === hero);
    for (const button of document.querySelectorAll('[data-level]')) button.setAttribute('aria-checked', button.dataset.level === level);
  }
  for (const button of document.querySelectorAll('[data-hero]')) button.addEventListener('click', () => { hero = Number(button.dataset.hero); store.set('hero', hero); audio.play('tap'); choose(); });
  for (const button of document.querySelectorAll('[data-level]')) button.addEventListener('click', () => { level = button.dataset.level; store.set('level', level); audio.play('tap'); choose(); });

  function applyMute(value) {
    audio.setMuted(value);
    store.set('muted', value ? '1' : '');
    for (const button of document.querySelectorAll('[data-sound]')) button.textContent = value ? '소리 켜기' : '소리 끄기';
  }
  for (const button of document.querySelectorAll('[data-sound]')) button.addEventListener('click', () => applyMute(!audio.muted));
  applyMute(store.get('muted') === '1');
  for (const [id, key, saved] of [['padSize', 'size', 'pad-size'], ['padShade', 'shade', 'pad-shade']]) {
    $(id).value = settings[key];
    $(id).addEventListener('input', event => { settings[key] = Number(event.target.value); store.set(saved, settings[key]); layout(); render(); });
  }

  // 여러 손가락 놀이가 확대나 스크롤로 새지 않게 한다
  for (const type of ['touchmove', 'gesturestart', 'gesturechange']) shell.addEventListener(type, event => { if (!event.target.closest('.card') && event.cancelable) event.preventDefault(); }, { passive: false });
  $('pads').addEventListener('touchstart', event => { if (event.cancelable) event.preventDefault(); }, { passive: false });
  shell.addEventListener('contextmenu', event => event.preventDefault());

  // 노는 중에 화면을 돌리면 멈추고 새 모양에 맞춘다
  let wasSplit = null;
  function relayout() {
    layout();
    const turned = wasSplit !== null && wasSplit !== screenSize.split;
    wasSplit = screenSize.split;
    if (screen !== 'play') return;
    if (turned) dropInputs();
    if (turned && phase === 'run') pause();
    checkTurn();
    render();
  }
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', () => setTimeout(relayout, 150));
  window.addEventListener('blur', dropInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'play' && phase !== 'end') pause(); else audio.pause(); } else if (!paused) audio.resume(); });

  Promise.all([load('atlas', atlasSource), load('bark', 'assets/bark.webp'), load('sky', 'assets/sky.webp'), load('crown', 'assets/crown.webp'), document.fonts?.load('32px "Jua"', '나무').catch(() => {})])
    .then(() => {
      document.querySelectorAll('[data-hero] canvas').forEach((target, i) => portrait(target, `${KIDS[i].id}-climb0`));
      relayout();
      $('loading').hidden = true;
      $('modeButtons').hidden = false;
    })
    .catch(() => { $('loading').textContent = '그림을 불러오지 못했어요. 새로고침해 주세요.'; });
  requestAnimationFrame(frame);

  // 자동 시험에서 지금 상태를 읽는다
  window.treeClimb = { get sim() { return sim; }, get phase() { return phase; }, get views() { return views; }, get paused() { return paused; }, C };
})();
