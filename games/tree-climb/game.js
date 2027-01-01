// 화면, 조작, 소리를 맡는다. 규칙은 sim.js에 있다.
(() => {
  'use strict';

  const { create, C, STAGES, LEVELS, moverX } = window.TreeClimbSim;
  const { frames, images: sheetSources } = window.TREE_CLIMB_ATLAS;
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
  // 스테이지마다 다른 풍경. air는 떠다니는 것, cloud는 구름의 색이다
  const SCENES = [
    { ground: '#7cb83f', root: '#a8703f', tufts: ['#9fd24a', '#5b9a30'], blooms: ['#fff', '#ffd15c', '#ff9db0'], branches: ['branch0', 'branch1'], cloud: '255,255,255', air: { colors: ['#ffc4d4', '#fff'], fall: 0.05, shape: 'petal' }, leaf: ['#7cb342', '#9ccc4f', '#558b2f'], tip: '오르기를 꾹 누르고 장애물을 피해요' },
    { ground: '#6fa83c', root: '#8f7a48', tufts: ['#8cc63f', '#4f8a2b'], blooms: ['#fff', '#ff8a75', '#ffd15c'], branches: ['branch2', 'branch0'], cloud: '255,255,255', air: { colors: ['#fff6b8', '#e8ffd0'], fall: -0.03, shape: 'glow' }, leaf: ['#7cb342', '#c2d96a', '#558b2f'], tip: '달팽이가 옆으로 기어 다녀요' },
    { ground: '#9a4a30', root: '#7c3526', tufts: ['#c96a3a', '#6f2f22'], blooms: ['#ffb732', '#ff7a3d', '#ffd15c'], branches: ['branch3'], cloud: '92,48,62', air: { colors: ['#ffb14a', '#ff6a2d'], fall: -0.1, shape: 'glow' }, leaf: ['#e8862d', '#c9412b', '#ffb732'], tip: '느낌표가 뜬 길로 불돌이 떨어져요' },
    { ground: '#4b5aa0', root: '#7480b8', tufts: ['#7fe0f0', '#6a62c4'], blooms: ['#c9a5ff', '#8ff0ff', '#fff'], branches: ['branch4'], cloud: null, air: { colors: ['#bff6ff', '#d9c8ff'], fall: 0.02, shape: 'glow' }, leaf: ['#8fd8f0', '#b5a2f0', '#fff'], tip: '얼음에서 손을 떼면 미끄러져요' },
    { ground: '#23594f', root: '#55463f', tufts: ['#3f8f78', '#1b463f'], blooms: ['#fff3b0', '#c9dcff', '#fff'], branches: ['branch5'], cloud: '176,196,236', air: { colors: ['#fff3a0', '#d8ff9a'], fall: -0.02, shape: 'glow' }, leaf: ['#2f8f7f', '#7fc4a8', '#fff3b0'], tip: '익룡이 휙 지나가고 밤송이가 떨어져요' },
  ];
  // 버섯 숲의 꼭대기는 초원과 같은 그림이다
  const fileOf = (part, index) => `assets/${part}-${STAGES[part === 'crown' && index === 1 ? 0 : index].id}.webp`;
  // 둘째 시트는 2단계부터 쓴다
  const loadStage = index => Promise.all([load(sheetSources[0]), ...(index ? [load(sheetSources[1])] : []), ...['sky', 'bark', 'crown'].map(part => load(fileOf(part, index)))]);
  let stage = 0;
  let scene = SCENES[0];
  let sky = null;
  let bark = null;
  let crown = null;
  function setScene(index) {
    stage = index;
    scene = SCENES[index];
    [sky, bark, crown] = ['sky', 'bark', 'crown'].map(part => art[fileOf(part, index)]);
  }

  // ── 놀이 상태 ────────────────────────────────────────────
  let screen = 'title'; // title 첫 화면, map 지도, play 놀이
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
    // 아이폰 홈 화면에서 막 열려 화면이 아직 짧으면 그만큼 아래에 띠가 있다
    const gap = window.screen.height - window.innerHeight;
    const short = navigator.standalone && h > w && Math.abs(window.screen.width - w) < 2 && parseFloat(safe.paddingTop) > 0 && gap > 0 && gap <= 100;
    document.documentElement.style.setProperty('--band', `${short ? gap : 0}px`);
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
      return { ...v, h, U, trunk, lane: trunk / 3, cx: v.x + v.inL + room / 2 - shift, at: h * (split ? 0.53 : 0.61), chute: Math.min(0.86 * U, (margin - shift) * 0.86), robot: mode === 'cpu' && v.who !== hero };
    });
    for (const view of views) { view.bark = bakeTrunk(view); view.paths = new Map(); }

    const pause = $('pauseButton');
    const size = Math.max(44, 48 * k);
    shell.style.setProperty('--k', k);
    shell.style.setProperty('--vh', `${h / 100}px`);
    shell.style.setProperty('--free', `${h - inset('Top') - inset('Bottom')}px`);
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
    if (!bark) return null;
    const r = screenSize.ratio;
    const w = Math.max(2, Math.round(view.trunk * r));
    const tile = w;
    const sheet = document.createElement('canvas');
    sheet.width = w;
    sheet.height = tile * 2;
    const c = sheet.getContext('2d');
    c.drawImage(bark, 0, 0, w, tile);
    c.save();
    c.translate(0, tile * 2);
    c.scale(1, -1);
    c.drawImage(bark, 0, 0, w, tile);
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
  const metre = x => (x - 1) * (4.3 / 3); // 길 → 나무 가운데에서 몇 m

  // ── 미끄럼틀 길. 입구에서 나무 바깥으로 나갔다가 아래에서 다시 들어온다 ─────
  // 입구가 가운데 길이면 나무속을 지나 바깥으로 나온다
  function chuteX(view, slide, h) {
    const way = slide.side - 1;
    const upper = h > (slide.top + slide.end) / 2;
    const out = upper ? ease(clamp((slide.top - h) / 2.1, 0, 1)) : ease(clamp((h - slide.end) / 2.1, 0, 1));
    return lerp(upper ? (slide.lane - 1) * view.lane : way * view.lane, way * (view.trunk / 2 + view.chute * 0.52), out) + way * Math.sin((slide.top - h) * 0.85) * view.chute * 0.1 * out;
  }

  // ── 시작과 끝 ────────────────────────────────────────────
  // 아이폰 홈 화면에서 막 열리면 맨 아래에 그릴 수 없는 띠가 잠깐 남는다 (style.css의 뿌리 높이 참고). 띠를 바로 위와 비슷한 색으로 맞춘다
  function paintEdge() {
    let color = !$('turn').hidden ? '#1d6a70' : screen === 'title' ? (screenSize.split ? '#988947' : '#728046') : screen === 'map' ? '#d9f3d2' : scene.ground;
    // 카드가 떠 있으면 화면처럼 어둡게
    if (!$('card').hidden || !$('setup').hidden) color = '#' + [0x12, 0x34, 0x3b].map((veil, i) => Math.round(veil * 0.65 + parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) * 0.35).toString(16).padStart(2, '0')).join('');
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
    if (!request) return;
    Promise.resolve(request.call(root)).then(() => (mode === 'duo' ? window.screen.orientation?.lock?.('landscape') : window.screen.orientation?.unlock?.())).catch(() => {});
  }
  let asked = 0;
  async function enter(index) {
    audio.unlock();
    audio.play('tap');
    if (coarse) enterFullscreen();
    const ask = ++asked;
    const slow = setTimeout(() => { $('wait').textContent = '그림 불러오는 중…'; $('wait').hidden = false; }, 250);
    try { await loadStage(index); } catch {
      if (ask === asked) { $('wait').textContent = '그림을 불러오지 못했어요. 다시 눌러 주세요.'; $('wait').hidden = false; }
      return;
    } finally { clearTimeout(slow); }
    if (ask !== asked) return;
    $('wait').hidden = true;
    setScene(index);
    begin();
    // 다음 스테이지의 그림을 미리 받는다
    setTimeout(() => { if (STAGES[index + 1]) loadStage(index + 1).catch(() => {}); }, 2500);
  }
  function begin() {
    dropInputs();
    sim = create({ stage, seed: Math.floor(Math.random() * 2 ** 31), brains: [0, 1].map(who => (mode === 'cpu' && who !== hero ? level : null)) });
    looks = [0, 1].map(() => ({ hand: 0, feather: 0, skid: 0 }));
    bits = [];
    words = [];
    phase = 'count';
    clock = -INTRO;
    counted = 0;
    $('introTitle').textContent = `${stage + 1}단계 ${sim.def.name}`;
    $('introTip').textContent = scene.tip;
    $('intro').hidden = false;
    shell.classList.remove('over');
    $('card').hidden = true;
    paused = false;
    show('play');
    layout();
    checkTurn();
  }
  const INTRO = 1.5; // 단계 이름을 보여 주는 시간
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
  function openCard({ title, text = '', main, action, pausing = false, art: pose = null, stars = 0, again = true }) {
    $('cardTitle').textContent = title;
    $('cardText').textContent = text;
    $('cardMain').textContent = main;
    mainAction = action;
    $('settings').hidden = !pausing;
    $('cardRestart').hidden = !again;
    $('cardMapButton').hidden = action === openMap;
    $('stars').hidden = !stars;
    $('stars').innerHTML = stars ? [1, 2, 3].map(n => star(n <= stars)).join('') : '';
    $('stars').setAttribute('aria-label', stars ? `별 ${stars}개` : '');
    $('cardArt').hidden = !pose;
    $('card').firstElementChild.classList.toggle('win', Boolean(pose));
    if (pose) portrait($('cardArt'), pose, 1.06);
    $('card').hidden = false;
    paintEdge();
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
    const last = stage === STAGES.length - 1;
    const stars = mode === 'cpu' && human ? RANK[level] : 0;
    if (human) keep(stars, winner);
    const tally = `${nameOf(0)} ${wins[0]} : ${wins[1]} ${nameOf(1)}`;
    openCard({
      title: human ? `${KIDS[winner].name} 승리!` : '컴퓨터가 이겼어요',
      text: human ? `${last ? '다섯 나무를 모두 올랐어요!' : `${spent} 만에 보물을 찾았어요!`}\n${tally}` : `${Math.max(1, Math.ceil(sim.tree.goal - other.h))}m 남았어요. 다시 해 볼까요?\n${tally}`,
      main: !human ? '다시 도전' : last ? '지도 보기' : '다음 스테이지',
      action: !human ? () => enter(stage) : last ? openMap : () => enter(stage + 1),
      art: human ? `${KIDS[winner].id}-cheer` : `${KIDS[hero].id}-sit`,
      stars,
      again: human,
    });
  }
  function leave() {
    asked += 1;
    paused = false;
    sim = null;
    phase = 'idle';
    dropInputs();
    for (const id of ['card', 'setup', 'turn', 'wait', 'intro']) $(id).hidden = true;
    audio.resume();
  }
  function toTitle() {
    leave();
    wins[0] = wins[1] = 0;
    show('title');
  }

  // ── 지도 ─────────────────────────────────────────────────
  // 컴퓨터를 이기면 실력만큼 별을 받고, 둘이서 하면 이긴 아이의 얼굴이 남는다. 이 기기에 저장한다
  const RANK = { easy: 1, normal: 2, hard: 3 };
  const listOf = key => { try { const list = JSON.parse(store.get(key)); return Array.isArray(list) ? list : []; } catch { return []; } };
  const cleared = index => Boolean(listOf('stars')[index]) || listOf('duo')[index] > 0;
  const opened = () => { let n = 0; while (n < STAGES.length - 1 && cleared(n)) n += 1; return n; };
  function keep(stars, winner) {
    const key = mode === 'cpu' ? 'stars' : 'duo';
    const list = listOf(key);
    list[stage] = mode === 'cpu' ? Math.max(list[stage] || 0, stars) : winner + 1;
    store.set(key, JSON.stringify(Array.from(list, value => value || 0)));
  }
  const star = on => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${on ? 'on' : ''}"><path d="M12 2l3 6.500 7 .9-5.200 4.900L18.200 21.500 12 18l-6.200 3.500 1.400-7.200L2 9.400l7-.9z"/></svg>`;
  const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true" class="lock"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.500A1.500 1.500 0 0 1 20 11.500v8a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19.500v-8A1.500 1.500 0 0 1 5.500 10zm2.500 0h5V7a2.500 2.500 0 0 0-5 0z"/></svg>';
  function openMap() {
    leave();
    const last = opened();
    const stars = listOf('stars');
    const duo = listOf('duo');
    $('mapTitle').textContent = mode === 'duo' ? '어느 나무에서 겨룰까요?' : '어느 나무에 오를까요?';
    $('mapList').replaceChildren(...STAGES.map((def, i) => {
      const tile = document.createElement('button');
      const locked = i > last;
      const face = duo[i] ? KIDS[duo[i] - 1] : null;
      tile.type = 'button';
      tile.className = 'map-tile' + (locked ? ' locked' : i === last && !cleared(i) ? ' next' : '');
      tile.disabled = locked;
      tile.style.setProperty('--at', i);
      const record = locked ? '아직 잠겨 있어요' : mode === 'cpu' ? `별 ${stars[i] || 0}개` : face ? `지난번 ${face.name} 승리` : '아직 안 겨뤘어요';
      tile.setAttribute('aria-label', `${i + 1}단계 ${def.name}, ${def.goal}미터, ${record}`);
      tile.innerHTML = `<span class="map-picture"></span><b>${i + 1}</b><span class="map-text"><strong>${def.name}</strong><span class="map-stars">${locked ? LOCK : mode === 'cpu' ? [1, 2, 3].map(n => star(n <= (stars[i] || 0))).join('') : face ? `<canvas width="72" height="72"></canvas><i>${face.name} 승리</i>` : `<i>${def.goal}m</i>`}</span></span>`;
      const canvas = tile.querySelector('canvas');
      if (canvas) drawFace(canvas.getContext('2d'), duo[i] - 1, 36, 36, 33);
      tile.addEventListener('click', () => enter(i));
      return tile;
    }));
    show('map');
    loadStage(last).catch(() => {});
  }
  // 둘이서 할 때 세로로 서 있으면 가로로 돌려 달라고 한다. 돌리면 이어진다
  function checkTurn() {
    const wrong = screen === 'play' && mode === 'duo' && !screenSize.split && phase !== 'end';
    $('turn').hidden = !wrong;
    paintEdge();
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
    if (type === 'side') { audio.play('side', sound); burst('leaf', x, h - 0.6, 3, { colors: scene.leaf, speed: 2, size: 0.14 }); }
    else if (type === 'bump') {
      audio.play('bump', sound);
      if (!p.brain) navigator.vibrate?.(40);
      burst('star', x, h + 0.7, 7, { speed: 4.2, size: 0.2, colors: ['#ffe27a', '#fff'] });
      say({ burr: '따끔!', hive: '윙윙!', snake: '물컹!', thorn: '콕!', toadstool: '뽀용!', snail: '미끌!', ember: '앗 뜨거!', fireflower: '화끈!', rock: '앗 뜨거!', crystal: '콩!', bat: '깜짝!', icicle: '차가워!', owl: '부엉!', moonflower: '콕!', ptero: '푸드덕!' }[event.item.kind], who, '#fff');
    } else if (type === 'slide') { audio.play('slide', { ...sound, value: p.slideTime }); say('미끄러진다!', who); }
    else if (type === 'landed') { audio.play('landed', sound); burst('leaf', x, h - 0.5, 6, { colors: scene.leaf, speed: 3 }); }
    else if (type === 'ready') audio.play('ready', sound);
    else if (type === 'warn') audio.play('warn', sound);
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
      if (clock >= 0) $('intro').hidden = true;
      const n = clock < 0 ? -1 : Math.floor(clock / 0.8);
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
      if (passed(0.85)) { audio.play('chest'); burst('star', 0, sim.tree.goal + 3.4, 22, { speed: 6, size: 0.26, life: 1.3, g: 5, colors: ['#ffe27a', '#fff', '#ffd15c'] }); }
      for (const at of [0.9, 1.4, 1.9]) if (passed(at)) burst('paper', rand(-1.5, 1.5), sim.tree.goal + 5, 26, { speed: 5, up: 1, life: 2, g: 4, size: 0.2, colors: PARTY, wide: 1.2 });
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
      look.skid -= dt;
      if (p.icy && look.skid <= 0) { look.skid = 0.45; audio.play('skid', voice(p.index)); burst('leaf', metre(p.x), p.h + 0.6, 3, { colors: ['#fff', '#c8f6ff'], speed: 1.4, size: 0.1 }); }
    }
    for (const b of bits) { b.life -= dt; b.vh -= b.g * dt; b.x += b.vx * dt; b.h += b.vh * dt; b.turn += b.spin * dt; if (b.type !== 'star') { b.vx *= 1 - 1.6 * dt; b.vh *= 1 - 1.6 * dt; } }
    bits = bits.filter(b => b.life > 0);
    for (const word of words) word.life -= dt;
    words = words.filter(word => word.life > 0);
    updatePads();
  }

  // ── 그리기 ───────────────────────────────────────────────
  const sheetOf = f => art[sheetSources[f.sheet || 0]];
  // name 그림을 기준점이 (x, y)에 오게 그린다. U는 1m의 크기다
  function draw(name, x, y, U, { turn = 0, flip = 1, sx = 1, sy = 1 } = {}) {
    const f = frames[name];
    const s = U / f.ppm;
    ctx.save();
    ctx.translate(x, y);
    if (turn) ctx.rotate(turn);
    ctx.scale(s * flip * sx, s * sy);
    ctx.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, -f.ax, -f.ay, f.w, f.h);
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
  const crownHigh = () => (CROWN.wide * crown.naturalHeight) / crown.naturalWidth;
  const trunkTop = () => sim.tree.goal + 1.9;
  const floorAt = () => trunkTop() + (CROWN.trunkTop - CROWN.floor) * crownHigh();
  const GROUND = -1.72;

  function drawView(view) {
    const { x, w, h, U, cx, trunk, lane } = view;
    const players = sim.state.players;
    const self = players[view.who];
    let cam = self.h;
    if (phase === 'end') {
      const k = ease(clamp((clock - (self.index === sim.state.winner ? 0 : 0.5)) / 1, 0, 1));
      cam = lerp(self.h, sim.tree.goal + 2.1, k); // 마지막에는 둘 다 꼭대기를 본다
    }
    const Y = m => view.at - (m - cam) * U;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, w, h);
    ctx.clip();

    // 하늘은 땅에서 꼭대기까지 한 장이다
    const fit = Math.max(w / sky.naturalWidth, (h * 1.55) / sky.naturalHeight);
    const skyW = sky.naturalWidth * fit;
    const skyH = sky.naturalHeight * fit;
    ctx.drawImage(sky, x + w / 2 - skyW / 2, -(skyH - h) * (1 - clamp(cam / sim.tree.goal, 0, 1)), skyW, skyH);

    // 구름은 나무보다 천천히 내려간다
    if (scene.cloud) for (let i = 0; i < 20; i++) {
      const at = 24 + i * 7.6;
      const y = view.at - (at - cam) * U * 0.5;
      if (y < -U * 2 || y > h + U * 2) continue;
      const size = U * (0.9 + hash(i) * 0.9);
      const px = cx + (i % 2 ? 1 : -1) * (trunk * 0.5 + U * (0.1 + hash(i + 9) * 1.4)) + Math.sin(time * 0.25 + i) * U * 0.25;
      ctx.fillStyle = `rgba(${scene.cloud},${(stage === 4 ? 0.2 : 0.5) + hash(i + 3) * 0.2})`;
      ctx.beginPath();
      for (const [dx, dy, r] of [[-1, 0.1, 0.5], [-0.35, -0.2, 0.66], [0.4, -0.08, 0.58], [1, 0.14, 0.42]]) { ctx.moveTo(px + dx * size + r * size, y + dy * size); ctx.arc(px + dx * size, y + dy * size, r * size, 0, TAU); }
      ctx.fill();
    }

    // 꽃잎, 반딧불, 불티처럼 떠다니는 것
    for (let i = 0; i < 16; i++) {
      const { colors, fall, shape } = scene.air;
      const px = x + ((hash(i + 200) + Math.sin(time * 0.3 + i) * 0.03) % 1) * w;
      const py = (((hash(i + 220) + time * fall * (0.6 + hash(i)) + (cam * U * 0.35) / h) % 1) + 1) % 1 * (h + 20) - 10;
      const r = U * (0.04 + hash(i + 240) * 0.05);
      ctx.fillStyle = colors[i % colors.length];
      if (shape === 'glow') {
        const shine = 0.55 + 0.45 * Math.sin(time * (1.5 + hash(i)) + i * 2);
        ctx.globalAlpha = 0.22 * shine;
        ctx.beginPath();
        ctx.arc(px, py, r * 2.6, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.9 * shine;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.7, r * 0.9, time * 0.8 + i, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const top = Y(trunkTop());
    const ground = Y(GROUND);
    const crownW = CROWN.wide * U;
    const crownH = crownHigh() * U;
    const crownY = top - CROWN.trunkTop * crownH;
    const nearTop = crownY + crownH > 0;
    if (nearTop) ctx.drawImage(crown, cx - crownW / 2, crownY, crownW, crownH);

    // 옆 나뭇가지. 미끄럼틀이 지나는 쪽은 비운다
    for (let i = Math.max(0, Math.floor((cam - 9) / 3.4)); i < (cam + 11) / 3.4; i++) {
      const at = 2.5 + i * 3.4 + hash(i) * 1.2;
      const way = hash(i + 40) < 0.5 ? -1 : 1;
      if (at > sim.tree.goal - 3 || sim.tree.slides.some(s => s.side - 1 === way && at < s.top + 1.6 && at > s.end - 1.6)) continue;
      draw(scene.branches[Math.floor(hash(i + 7) * scene.branches.length)], cx + way * (trunk / 2 - 0.12 * U), Y(at), U, { flip: way, turn: way * (-0.16 + Math.sin(time * 1.1 + i) * 0.025) });
    }

    // 땅과 뿌리
    if (ground < h + U) {
      ctx.fillStyle = scene.ground;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, ground + U * 2.3, Math.max(w, trunk * 1.9), U * 2.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = scene.root;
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
        ctx.fillStyle = scene.tufts[i % 2];
        ctx.beginPath();
        for (const lean of [-0.5, 0, 0.5]) { ctx.moveTo(px + lean * tall * 0.5 - tall * 0.13, py); ctx.quadraticCurveTo(px + lean * tall * 0.6, py - tall * 0.6, px + lean * tall * 1.5, py - tall * (1.1 - Math.abs(lean) * 0.4)); ctx.quadraticCurveTo(px + lean * tall, py - tall * 0.4, px + lean * tall * 0.5 + tall * 0.13, py); }
        ctx.fill();
        if (i % 3 === 0) { ctx.fillStyle = scene.blooms[i % 9 / 3]; for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(px + Math.cos((j * TAU) / 5) * tall * 0.2, py + tall * 0.35 + Math.sin((j * TAU) / 5) * tall * 0.2, tall * 0.15, 0, TAU); ctx.fill(); } }
      }
    }

    for (const band of sim.tree.ice) if (Y(band.to) < h && Y(band.from) > -U) drawIce(view, band, Y);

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

    for (const m of sim.tree.movers) {
      const y = Y(m.h);
      if (y < -U * 2 || y > h + U * 2) continue;
      const at = moverX(m, sim.state.time);
      const right = moverX(m, sim.state.time + 0.05) > at;
      if (m.kind === 'ptero') draw(`ptero${Math.floor(time * 5) % 2}`, cx + (at - 1) * lane, y + Math.sin(time * 5) * 0.1 * U, U, { flip: right ? -1 : 1 });
      else draw(m.kind, cx + (at - 1) * lane, y, U, { flip: right ? 1 : -1, sx: 1 + Math.sin(time * 7) * 0.05 });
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
      ctx.drawImage(crown, 0, 0, crown.naturalWidth, crown.naturalHeight * cut, cx - crownW / 2, crownY, crownW, crownH * cut);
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
    for (const f of sim.state.falls) drawFall(view, f, Y, self);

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
    const y = Y(slide.top);
    ctx.save();
    if (slide.lane === 1) hideInTrunk(view, y);
    ctx.translate(cx, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, wide] of [[INK, chute], [`#ef7f2c`, chute - 6], ['#ffb732', chute * 0.66], ['#ffd15c', chute * 0.42]]) { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.stroke(path.line); }
    ctx.strokeStyle = 'rgba(190,84,20,.55)';
    ctx.lineWidth = Math.max(2, U * 0.05);
    ctx.stroke(path.ribs);
    ctx.restore();
    // 입구는 길을 거의 다 차지하는 둥근 구멍이다
    const ex = cx + (slide.lane - 1) * view.lane;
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

  // 가운데 입구로 들어간 미끄럼틀은 나무속을 지나므로 줄기에 가려진다
  function hideInTrunk(view, y) {
    const { x, w, h, cx, trunk, U } = view;
    ctx.beginPath();
    ctx.rect(x, -U, cx - trunk / 2 - x + 1.5, h + U * 2);
    ctx.rect(cx + trunk / 2 - 1.5, -U, x + w - cx - trunk / 2 + 1.5, h + U * 2);
    ctx.rect(x, y + U * 3.2, w, h + U * 2);
    ctx.clip();
  }
  function drawIce(view, band, Y) {
    const { cx, trunk, U } = view;
    const top = Y(band.to);
    const bottom = Y(band.from);
    const left = cx - trunk / 2 + 1.5;
    const wide = trunk - 3;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, top);
    for (let i = 0; i < 6; i++) ctx.quadraticCurveTo(left + ((i + 0.5) / 6) * wide, top - U * (0.2 + hash(i + 300) * 0.25), left + ((i + 1) / 6) * wide, top);
    ctx.lineTo(left + wide, bottom);
    // 아래 끝은 고드름처럼 흘러내린다
    for (let i = 9; i > 0; i--) { ctx.lineTo(left + ((i - 0.5) / 9) * wide, bottom + U * (0.3 + hash(i + 310) * 0.6)); ctx.lineTo(left + ((i - 1) / 9) * wide, bottom + U * 0.05); }
    ctx.closePath();
    const glaze = ctx.createLinearGradient(left, 0, left + wide, 0);
    for (const [at, color] of [[0, 'rgba(96,190,226,.86)'], [0.25, 'rgba(206,248,255,.8)'], [0.5, 'rgba(164,230,248,.74)'], [0.75, 'rgba(214,250,255,.8)'], [1, 'rgba(88,176,218,.88)']]) glaze.addColorStop(at, color);
    ctx.fillStyle = glaze;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#3f86ad';
    ctx.stroke();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, U * 0.07);
    ctx.beginPath();
    for (let i = 0; i < (band.to - band.from) * 1.6; i++) { const px = left + (0.06 + hash(i + 320) * 0.8) * wide; const py = top + (i / 1.6 + 0.3) * U; ctx.moveTo(px, py + U * 0.4); ctx.lineTo(px + U * 0.28, py); }
    ctx.stroke();
    ctx.restore();
  }
  // 위에서 떨어지는 것. 화면에 들어오기 전에는 그 길 위쪽에 느낌표를 띄운다
  function drawFall(view, f, Y, self) {
    const { U, cx, lane, h } = view;
    const x = cx + (f.lane - 1) * lane;
    const y = Y(f.h);
    if (y < -U * 0.6 || f.warn > 0) {
      if (f.h - self.h > 15 || f.h < self.h) return;
      const blink = 0.5 + 0.5 * Math.sin(time * 16);
      const r = U * (0.5 + blink * 0.06);
      const my = Math.max(U * 0.85, 46);
      const beam = ctx.createLinearGradient(0, 0, 0, h * 0.55);
      beam.addColorStop(0, `rgba(255,70,50,${0.34 + blink * 0.2})`);
      beam.addColorStop(1, 'rgba(255,70,50,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(x - lane * 0.46, 0, lane * 0.92, h * 0.55);
      ctx.beginPath();
      ctx.arc(x, my, r, 0, TAU);
      ctx.fillStyle = blink > 0.5 ? '#ff5340' : '#ffd15c';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      label('!', x, my + r * 0.06, r * 1.35);
      return;
    }
    if (y > h + U) return;
    // 꼬리
    const tail = ctx.createLinearGradient(0, y - U * 2.2, 0, y);
    const tint = { rock: '255,140,40', icicle: '190,240,255', burr: '255,236,170' }[f.kind];
    tail.addColorStop(0, `rgba(${tint},0)`);
    tail.addColorStop(1, `rgba(${tint},.75)`);
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(x - U * 0.08, y - U * 2.2);
    ctx.lineTo(x + U * 0.08, y - U * 2.2);
    ctx.lineTo(x + U * 0.42, y);
    ctx.lineTo(x - U * 0.42, y);
    ctx.fill();
    draw(f.kind, x, y, U, { turn: f.kind === 'icicle' ? 0 : Math.sin(time * 9 + f.id) * 0.3 });
  }

  function drawPlayer(view, p, Y, other) {
    const { U, cx, lane } = view;
    const kid = KIDS[p.index].id;
    let x = cx + (p.x - 1) * lane;
    let y = Y(p.h);
    let pose = `${kid}-climb${Math.floor(p.climbed / 0.62) % 2}`;
    const opt = {};
    let inside = false;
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
      // 가운데 입구로는 쏙 빨려 들어갔다가 나무 바깥에서 나타난다
      if (p.slide.lane === 1) {
        const gone = clamp((p.slide.top - p.h) / 0.5, 0, 1);
        if (gone < 1) { x = cx; y = lerp(y, Y(p.slide.top), gone); opt.sx = opt.sy = 1 - gone * 0.75; } else inside = true;
      }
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
    if (inside) { ctx.save(); hideInTrunk(view, Y(p.slide.top)); }
    draw(pose, x, y, U, opt);
    if (inside) { ctx.restore(); if (Math.abs(x - cx) < view.trunk / 2 && p.slide.top - p.h < 3) return; }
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

  function drawFace(c, who, x, y, r) {
    const f = frames[`${KIDS[who].id}-climb0`];
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = KIDS[who].color;
    c.fill();
    c.clip();
    const s = (r * 2) / (0.98 * f.ppm);
    c.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, x - (f.ax + 0.04 * f.ppm) * s, y - (f.ay - 0.37 * f.ppm) * s, f.w * s, f.h * s);
    c.restore();
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.lineWidth = Math.max(2.5, r * 0.12);
    c.strokeStyle = KIDS[who].color;
    c.stroke();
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
    const at = p => bottom - clamp(p.h / sim.tree.goal, 0, 1) * (bottom - top - r);
    for (const p of [...sim.state.players].sort((a, b) => a.h - b.h)) {
      const px = x + (views[0].who === p.index ? -1 : 1) * r * 0.5;
      const py = at(p);
      drawFace(ctx, p.index, px, py, r);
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
    c.drawImage(sheetOf(f), f.x, f.y, f.w, f.h, (target.width - f.w * s) / 2, (target.height - f.h * s) / 2, f.w * s, f.h * s);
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
  $('cardRestart').addEventListener('click', () => enter(stage));
  $('cardMapButton').addEventListener('click', openMap);
  $('mapBack').addEventListener('click', toTitle);
  $('turnBack').addEventListener('click', openMap);
  $('turnSolo').addEventListener('click', () => { toTitle(); openSetup(); });
  $('duoButton').addEventListener('click', () => { mode = 'duo'; audio.unlock(); audio.play('tap'); openMap(); });
  $('cpuButton').addEventListener('click', openSetup);
  $('setupBack').addEventListener('click', () => { $('setup').hidden = true; paintEdge(); });
  $('setupGo').addEventListener('click', () => { mode = 'cpu'; audio.play('tap'); openMap(); });
  function openSetup() {
    audio.unlock();
    audio.play('tap');
    $('setup').hidden = false;
    paintEdge();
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
    paintEdge();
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

  Promise.all([loadStage(0), document.fonts?.load('32px "Jua"', '나무').catch(() => {})])
    .then(() => {
      setScene(0);
      document.querySelectorAll('[data-hero] canvas').forEach((target, i) => portrait(target, `${KIDS[i].id}-climb0`));
      relayout();
      $('loading').hidden = true;
      $('modeButtons').hidden = false;
    })
    .catch(() => { $('loading').textContent = '그림을 불러오지 못했어요. 새로고침해 주세요.'; });
  requestAnimationFrame(frame);

  // 자동 시험에서 지금 상태를 읽는다
  window.treeClimb = { get sim() { return sim; }, get phase() { return phase; }, get views() { return views; }, get paused() { return paused; }, get stage() { return stage; }, enter(index, how = 'duo') { mode = how; return enter(index); }, C };
})();
