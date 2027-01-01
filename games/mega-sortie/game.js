// 초거대 출격: 불러오기, 화면 넘기기, 조작, 메뉴.
import * as T from './vendor/three.min.js';
import { create, CRAFT, FIELDS, LEVELS, RULE } from './sim.js?v=71dc7f12';
import { makeStage } from './stage.js?v=71dc7f12';
import { makeFx, F } from './fx.js?v=71dc7f12';
import { makeWorld } from './world.js?v=71dc7f12';
import { makeMaterials } from './kit.js?v=71dc7f12';
import { makeCraft } from './craft.js?v=71dc7f12';
import { makeBattle } from './view.js?v=71dc7f12';
import { makeAudio } from './audio.js?v=71dc7f12';

const $ = id => document.getElementById(id);
const shell = $('shell');
const canvas = $('game');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KINDS = ['tank', 'ship', 'jet'];
// 고르는 화면에 적는 특징. 막대는 힘, 튼튼함, 빠르기
const ABOUT = {
  tank: { line: '가장 튼튼해요. 대포 한 발이 가장 세요!', place: '무너진 도시', up: '포신 셋에 미사일까지!', stats: [0.95, 1, 0.45], size: 1 },
  ship: { line: '대포와 미사일로 여러 적을 한꺼번에!', place: '폭풍 치는 바다', up: '미사일이 비처럼 쏟아져요!', stats: [0.8, 0.8, 0.55], size: 0.5 },
  jet: { line: '가장 빨라요. 무기가 셋! 대신 약해요.', place: '구름 위 하늘', up: '레이저가 엄청 굵어져요!', stats: [0.7, 0.5, 1], size: 0.86 },
};
const ORDER = ['첫', '두', '세', '네'];
const ARM = { cannon: '대포', missile: '미사일', laser: '레이저' };
const SAVE = 'mega-sortie';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })();
const store = { level: 'normal', size: 100, ink: 82, mute: false, grown: false, medals: {}, best: {}, ...saved };
if (!LEVELS[store.level]) store.level = 'normal';
const keep = () => { try { localStorage.setItem(SAVE, JSON.stringify(store)); } catch { /* 저장할 수 없으면 그냥 논다 */ } };

const audio = makeAudio();
audio.mute(store.mute);
let stage;
let fx;
let tex;
let hangar;
const crafts = {};
const worlds = {};
let screen = 'title';
let battle = null;
let sim = null;
let paused = false;
let ended = 0;
let slow = 0;
let chosen = null;
let busy = false;
let turned = false;
const view = { w: 0, h: 0 };

// ── 자리 ─────────────────────────────────────────────────
function layout() {
  const box = shell.getBoundingClientRect();
  if (!box.width || !box.height) return;
  Object.assign(view, { w: box.width, h: box.height });
  const root = document.documentElement.style;
  const safe = getComputedStyle($('safeArea'));
  // 아이폰 홈 화면에서 막 열려 아직 짧으면 그만큼 아래에 띠가 남는다
  const gap = window.screen.height - window.innerHeight;
  const short = navigator.standalone && view.h > view.w && Math.abs(window.screen.width - view.w) < 2 && parseFloat(safe.paddingTop) > 0 && gap > 0 && gap <= 100;
  root.setProperty('--band', `${short ? gap : 0}px`);
  root.setProperty('--vh', `${view.h / 100}px`);
  root.setProperty('--k', clamp(Math.min(view.h / 390, view.w / 800), 0.78, 1.5) * store.size / 100);
  root.setProperty('--ink', store.ink / 100);
  // 알림 글은 막대와 단추 사이의 빈 곳 가운데에 둔다
  const from = $('stick').getBoundingClientRect().right;
  const to = $('device').getBoundingClientRect().right - $('device').offsetWidth / 88 * 94 * 1.12 - $('device').offsetWidth / 88 * 72;
  root.setProperty('--mid', `${(from + to) / 2}px`);
  $('prompt').classList.toggle('tight', to - from < clamp(view.h * 0.056, 18, 28) * 13.6 + 76);
  stage?.resize(view.w, view.h, window.devicePixelRatio || 1);
  const was = turned;
  turned = getComputedStyle($('turn')).display !== 'none';
  if (turned && !was && screen === 'play' && !paused && !ended) pause();
  if (turned !== was) paintEdge();
  if (!paused || turned) redraw();
}
function redraw() { if (!stage) return; if (screen === 'play' && battle) stage.draw(battle.world.scene); }
function paintEdge() {
  const color = !turned && screen === 'play' && battle ? battle.world.look.edge : '#0a1216';
  document.documentElement.style.background = color;
  document.querySelector('meta[name=theme-color]').content = color;
}
function show(next) {
  screen = next;
  shell.dataset.screen = next;
  $('titleScreen').inert = next !== 'title';
  $('selectScreen').inert = next !== 'select';
  paintEdge();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function veil(on, dark = false) { $('veil').classList.toggle('dark', dark); $('veil').classList.toggle('on', on); await sleep(430); }
let shoutTimer = 0;
function shout(big, small = '', bad = false) {
  const el = $('shout');
  $('shoutBig').textContent = big;
  $('shoutSmall').textContent = small;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.toggle('bad', bad);
  el.classList.toggle('under', !!sim?.state.boss);
  el.classList.add('show');
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(() => el.classList.remove('show'), 2050);
}
function enterFullscreen() {
  if (document.fullscreenElement || navigator.standalone || !matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (request) Promise.resolve(request.call(root)).then(() => window.screen.orientation?.lock?.('landscape')).catch(() => {});
}

// ── 격납고 ───────────────────────────────────────────────
const SPOT = { tank: -23, ship: 0, jet: 23 };
function buildHangar() {
  const world = makeWorld('hangar', tex, stage);
  const g = world.group;
  const back = new T.Mesh(new T.PlaneGeometry(190, 107), new T.MeshBasicMaterial({ map: tex.hangar, fog: false }));
  back.material.color.setScalar(1.15);
  back.position.set(0, 18, -74);
  g.add(back);
  const floor = new T.Mesh(new T.PlaneGeometry(260, 150).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#1a2429', roughness: 0.34, metalness: 0.5, transparent: true, opacity: 0.8 }));
  floor.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = position.z;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(-66.0, -16.0, vDeep);'); };
  floor.material.normalMap = tex.plateN;
  tex.plateN.repeat.set(1, 1);
  floor.material.normalScale.set(0.25, 0.25);
  const uv = floor.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 16, uv.getY(i) * 9);
  floor.position.y = 0;
  floor.receiveShadow = true;
  floor.renderOrder = 1;
  g.add(floor);
  const spots = {};
  for (const k of KINDS) {
    const holder = new T.Group();
    holder.position.set(SPOT[k], 0, 0);
    g.add(holder);
    const ring = new T.Mesh(new T.RingGeometry(9.1, 9.4, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(3.2, 1.3, 0.3), transparent: true, opacity: 0.9, toneMapped: false }));
    ring.position.y = 0.05;
    ring.renderOrder = 2;
    holder.add(ring);
    spots[k] = { holder, ring, turn: 0.6 + KINDS.indexOf(k) * 0.12, spin: 0, near: 0 };
  }
  return { world, spots, cam: new T.Vector3(0, 9, 52), look: new T.Vector3(0, 4, 0), t: 0, go: 0 };
}
const LIFT = { tank: 0, ship: 1.7, jet: 3.6 };
function park(k) { // 탈것을 격납고의 제자리에 세운다. 바닥에 비치는 모습은 뒤집은 사본이다
  const c = crafts[k];
  const s = hangar.spots[k];
  c.root.scale.setScalar(ABOUT[k].size);
  c.root.position.set(0, LIFT[k], 0);
  c.root.rotation.set(0, 0, 0);
  c.body.rotation.set(0, 0, 0);
  c.extra.visible = false;
  c.pose({ dt: 1, aim: 0, heading: 0, speed: 0, spin: 0, time: 0, grown: 0 });
  s.holder.add(c.root);
  if (!s.mirror) { s.mirror = c.root.clone(true); s.mirror.traverse(o => { o.castShadow = false; }); s.mirror.scale.y *= -1; s.mirror.position.y *= -1; s.holder.add(s.mirror); }
}
function drawHangar(dt) {
  const h = hangar;
  h.t += dt;
  const at = new T.Vector3();
  const look = new T.Vector3();
  const wide = clamp(2.1 / stage.camera.aspect, 0.9, 1.7);
  if (chosen) { const x = SPOT[chosen]; at.set(x, 7.2, 27 * wide ** 0.7); look.set(x, 1.6, 0); } else { at.set(0, 9.5, 47 * wide); look.set(0, 3.2, 0); }
  if (h.go) { h.go = Math.min(1, h.go + dt * 0.8); const x = SPOT[chosen]; at.set(x - 7, 3.4, 20 - h.go * 9); look.set(x, 4, -h.go * 30); }
  const k = h.first ? 1 - Math.exp(-dt * 4.2) : 1;
  h.first = true;
  h.cam.lerp(at, k);
  h.look.lerp(look, k);
  stage.camera.position.copy(h.cam);
  stage.camera.up.set(0, 1, 0);
  stage.camera.lookAt(h.look);
  stage.camera.fov = 42;
  stage.camera.updateProjectionMatrix();
  for (const name of KINDS) {
    const s = h.spots[name];
    const mine = name === chosen;
    s.near += ((mine ? 1 : 0) - s.near) * Math.min(1, dt * 4);
    if (!drag || drag.kind !== name) s.turn += (mine ? 0.45 : 0.14) * dt + s.spin * dt;
    s.spin *= Math.max(0, 1 - dt * 3);
    if (h.go && mine) { s.turn += Math.atan2(Math.sin(-s.turn), Math.cos(-s.turn)) * Math.min(1, dt * 7); s.holder.position.z = -(h.go ** 2.6) * 80; } else s.holder.position.z = s.near * 3.5;
    s.holder.rotation.y = s.turn;
    s.ring.material.opacity = 0.25 + s.near * 0.75;
    const c = crafts[name];
    const bob = name === 'jet' ? Math.sin(h.t * 1.4) * 0.25 : name === 'ship' ? Math.sin(h.t) * 0.08 : 0;
    c.root.position.y = LIFT[name] + bob;
    s.mirror.position.y = -LIFT[name] - bob;
    if (name === 'jet') { c.root.updateWorldMatrix(true, true); const v = new T.Vector3(); for (const e of c.exhaust.slice(0, 2)) { e.getWorldPosition(v); const d = new T.Vector3(0, 0, 1).applyAxisAngle(new T.Vector3(0, 1, 0), s.turn); fx.draw({ x: v.x + d.x * 0.9, y: v.y, z: v.z + d.z * 0.9, mode: 1, ax: d.x, ay: 0, az: d.z, size: 0.8, stretch: h.go && mine ? 9 : 3, frame: F.streak, color: '#6fdcff', gain: 3 }); } }
    if (h.go && mine && Math.random() < 0.8) { const z = s.holder.position.z + 6; fx.put({ x: SPOT[name] + fx.R(-3, 3), y: 0.8, z, vx: fx.R(-7, 7), vy: fx.R(1, 4), vz: 9, life: 1.1, size: 3, grow: 6, frame: F.smoke + Math.floor(fx.R(0, 4)), color: '#8fa4ad', alpha: 0.4 }); }
  }
  if (Math.random() < dt * 6) fx.put({ x: fx.R(-34, 34), y: fx.R(0, 15), z: fx.R(-26, 22), vx: fx.R(-0.4, 0.4), vy: 0.3, life: 5, size: fx.R(0.08, 0.16), frame: F.glow, color: '#bfe6f4', gain: 1.5, alpha: 0.6, add: 1, ease: 0.4 });
  h.world.update(dt, { x: 0, z: 10 }, fx, 0.4, null, {});
  fx.update(dt);
  fx.flush();
  stage.draw(h.world.scene);
}
function applyLook(look) {
  const g = stage.grade;
  g.bloom.value = look.bloom; g.exposure.value = look.exposure; g.sat.value = look.sat;
  g.lift.value.setRGB(...look.lift); g.shade.value.setRGB(...look.shade);
  fx.uniforms.fog.value.set(look.fog); fx.uniforms.density.value = look.density; fx.uniforms.sun.value.set(look.puff).multiplyScalar(1.25);
}
function toSelect(from) {
  if (battle) { battle.close(); battle = null; sim = null; }
  for (const k of KINDS) park(k);
  hangar.go = 0;
  hangar.first = false;
  hangar.world.scene.add(fx.mesh);
  applyLook(hangar.world.look);
  $('card').hidden = true;
  paused = false;
  ended = 0;
  choose(from ?? null, true);
  show('select');
  audio.layer(0);
  void audio.music('hangar');
}
function choose(kind, quiet) {
  chosen = kind;
  $('selectScreen').classList.toggle('chosen', !!kind);
  $('selectTitle').textContent = kind ? '한 번 더 누르면 출격!' : '무엇을 타고 출격할까?';
  $('selectBack').textContent = kind ? '← 다른 탈것' : '← 뒤로';
  for (const b of $('picks').children) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  if (!kind) return;
  const a = ABOUT[kind];
  $('sheetName').textContent = CRAFT[kind].name;
  $('sheetLine').textContent = a.line;
  $('sheetUp').textContent = `장치를 꾹 누르면 초거대 변신! ${a.up}`;
  $('sheetArms').innerHTML = Object.keys(CRAFT[kind].arms).map(n => `<div>${document.querySelector(`.arm[data-arm="${n}"] .icon`).outerHTML}${ARM[n]}</div>`).join('');
  const bars = ['힘', '튼튼함', '빠르기'].map((n, i) => `<span>${n}</span><i style="--v:0%" data-v="${a.stats[i] * 100}%"></i>`).join('');
  $('sheetStats').innerHTML = bars;
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const i of $('sheetStats').querySelectorAll('i')) i.style.setProperty('--v', i.dataset.v); }));
  if (!quiet) audio.play.pick();
  audio.preload(CRAFT[kind].field);
}
function levelButtons() {
  $('levels').innerHTML = Object.entries(LEVELS).map(([id, l]) => `<button type="button" role="radio" data-level="${id}" aria-checked="${id === store.level}">${l.name}</button>`).join('');
}
function pickLabels() {
  for (const b of $('picks').children) { const n = store.medals[b.dataset.kind] || 0; b.querySelector('em').textContent = n ? `${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${LEVELS[Object.keys(LEVELS)[n - 1]].name} 승리` : ABOUT[b.dataset.kind].place; }
}

// ── 전투 ─────────────────────────────────────────────────
const input = { x: 0, z: 0, fire: {}, hold: false };
const arms = [...document.querySelectorAll('.arm')];
async function launch(kind = chosen) {
  if (busy || !kind) return;
  busy = true;
  audio.unlock();
  enterFullscreen();
  if (screen === 'select') { audio.play.launch(); hangar.go = 0.001; $('selectScreen').classList.remove('chosen'); await sleep(880); }
  await veil(true);
  start(kind);
  await veil(false);
  busy = false;
}
function start(kind) {
  if (battle) battle.close();
  const field = CRAFT[kind].field;
  chosen = kind;
  const world = (worlds[field] ||= makeWorld(field, tex, stage));
  sim = create({ craft: kind, level: store.level });
  world.scene.add(fx.mesh);
  applyLook(world.look);
  const b = makeBattle({ stage, world, fx, craft: crafts[kind], name: kind, audio, shock });
  battle = { ...b, world, kind, shown: {} };
  const kinds = [...new Set(FIELDS[field].waves.flat().map(w => w[0]))];
  b.warm(kinds, FIELDS[field].boss);
  paused = false; ended = 0; slow = 0; ring.on = 0;
  releaseAll();
  $('card').hidden = true;
  $('hud').classList.remove('off');
  $('craftName').textContent = CRAFT[kind].name;
  $('bossBox').hidden = true;
  $('waveBox').hidden = false;
  $('wavePips').innerHTML = '<i></i>'.repeat(sim.state.waves) + '<i class="last"></i>';
  $('waveText').textContent = '출격!';
  $('prompt').hidden = true;
  Object.assign(note, { until: 0, since: 0, held: false });
  show('play');
  audio.layer(0);
  void audio.music(field);
  shout('출격!', FIELDS[field].name);
  tick(1 / 60);
}
const ring = { on: 0, at: new T.Vector3(), gain: 1 };
// 업그레이드 장치 안내. 위험하면 계속, 준비되면 잠깐 보인다. 아직 변신해 본 적이 없으면 쓸 때까지 보인다
const PRESS = matchMedia('(hover: hover) and (pointer: fine)').matches ? '장치나 스페이스 키를 꾹 눌러!' : '업그레이드 장치를 꾹 눌러!';
const NOTE = { ready: ['준비 끝!', PRESS], alert: ['위험!', PRESS], press: ['좋아!', '떼지 말고 그대로 꾹!'] };
const note = { tip: '', until: 0, since: 0, held: false };
function watchHold() {
  if (input.hold === note.held) return;
  note.held = input.hold;
  const p = sim.player;
  const tip = text => { note.tip = text; note.until = sim.state.time + 2; };
  if (note.held) note.until = 0;
  if (sim.state.over || p.giant > 0) return;
  if (!note.held) { if (p.open && p.charge > 0) tip('손을 떼지 말고 계속 꾹!'); } else if (!p.open) { tip(`지금 ${Math.floor(p.energy * 100)}%! 적을 부수면 차요`); audio.play.ui(); }
}
function paintNote() {
  const p = sim.player;
  const now = sim.state.time;
  if (!p.open) note.since = now;
  const mode = sim.state.over ? '' : now < note.until ? 'tip' : !p.open ? '' : p.charge > 0 ? 'press' : p.alert ? 'alert' : !store.grown || now - note.since < 6 ? 'ready' : '';
  const box = $('prompt');
  const key = mode === 'tip' ? note.tip : mode;
  if (battle.shown.note === key) return;
  battle.shown.note = key;
  box.hidden = !mode;
  box.classList.toggle('alert', mode === 'alert');
  if (mode) [$('promptHead').textContent, $('promptText').textContent] = mode === 'tip' ? ['', note.tip] : NOTE[mode];
}
function shock(x, y, z, gain) { ring.on = 0.001; ring.at.set(x, y, z); ring.gain = gain; }
function events() {
  for (const e of sim.drain()) {
    battle.on(e, sim);
    if (e.type === 'wave') { const last = e.wave === e.waves; const title = `${ORDER[e.wave - 1]} 번째 무리`; $('waveText').textContent = title; [...$('wavePips').children].forEach((p, i) => p.classList.toggle('on', i < e.wave)); shout(last ? '마지막 무리다!' : title, e.wave === 1 ? '적을 부수면 업그레이드가 차요!' : last ? '곧 대장이 나타나요' : '더 많이 몰려온다!'); audio.play.wave(); } else if (e.type === 'clear') shout('싹 쓸었다!', e.wave < sim.state.waves ? '다음 무리를 준비해요' : '땅이 울린다…'); else if (e.type === 'boss') { shout(e.name, '경고! 대장 등장', true); $('wavePips').lastChild.classList.add('on'); $('waveBox').hidden = true; $('bossBox').hidden = false; $('bossName').textContent = e.name; $('bossHint').textContent = '둘레의 무기부터 부수자!'; } else if (e.type === 'open') { shout('심장이 열렸다!', '지금이야, 집중 공격!'); $('bossHint').textContent = '빛나는 심장을 공격!'; } else if (e.type === 'transform') { slow = 1; if (!store.grown) { store.grown = true; keep(); } shout('초거대 변신!', `${RULE.giant}초 동안 모든 무기가 세져요`); } else if (e.type === 'shrink') shout('원래대로!', '적을 부숴 업그레이드를 다시 채우자'); else if (e.type === 'bossdown') { slow = 0.8; $('bossHint').textContent = ''; } else if (e.type === 'win') ended = 0.001; else if (e.type === 'dead') { ended = 0.001; slow = 1; }
  }
}
const put = (el, name, value) => { const s = String(value); if (battle.shown[el.id + name] !== s) { battle.shown[el.id + name] = s; el.style.setProperty(name, s); } };
function paintHud() {
  const p = sim.player;
  const hp = Math.max(0, p.hp / p.max);
  put($('hpFill'), '--v', hp.toFixed(3));
  put($('hpGhost'), '--v', hp.toFixed(3));
  const label = `${Math.ceil(hp * 100)}`;
  if ($('hpText').textContent !== label) $('hpText').textContent = label;
  $('hpBox').classList.toggle('low', hp < RULE.danger && p.giant <= 0);
  $('hpBox').classList.toggle('giant', p.giant > 0);
  const guns = sim.arms();
  for (const b of arms) {
    const n = b.dataset.arm;
    const gun = guns[n];
    if (b.hidden === !!gun) { b.hidden = !gun; if (gun && sim.state.time > 1) { b.classList.remove('new'); void b.offsetWidth; b.classList.add('new'); } }
    if (!gun) continue;
    const r = n === 'laser' ? 1 - p.heat : 1 - (p.cool[n] || 0) / gun.gap;
    b.id ||= `arm-${n}`;
    put(b, '--v', gun.gap < 0.2 ? 1 : clamp(r, 0, 1).toFixed(2));
    b.classList.toggle('wait', n !== 'laser' && gun.gap > 1 && r < 1);
    b.classList.toggle('hot', n === 'laser' && p.hot);
    b.classList.toggle('down', !!input.fire[n]);
  }
  const d = $('device');
  d.classList.toggle('open', p.open);
  d.classList.toggle('alert', p.alert);
  d.classList.toggle('press', p.open && p.charge > 0);
  d.classList.toggle('giant', p.giant > 0);
  put(d, '--v', (p.giant > 0 ? p.giant / RULE.giant : p.energy).toFixed(3));
  put(d, '--p', p.charge.toFixed(3));
  const word = p.giant > 0 ? `${Math.ceil(p.giant)}초` : p.open ? '꾹!' : '업그레이드';
  if ($('deviceText').textContent !== word) $('deviceText').textContent = word;
  paintNote();
  const b = sim.state.boss;
  if (b) { const sum = k => b.parts.reduce((s, q) => s + q[k], 0); put($('bossFill'), '--v', (sum('hp') / sum('max')).toFixed(3)); }
}
function tick(real) {
  slow = Math.max(0, slow - real / 1.15);
  const pace = slow > 0 ? 1 - 0.78 * Math.min(1, slow * 1.9) : 1;
  const dt = real * pace;
  readKeys();
  watchHold();
  for (let left = dt; left > 1e-5;) { const s = Math.min(left, 1 / 50); sim.step(input, s); left -= s; }
  events();
  battle.update(sim, dt, real, input);
  const g = stage.grade;
  g.time.value = (g.time.value + real) % 10;
  if (ring.on > 0) { ring.on += real * 1.1; const v = ring.at.clone().project(stage.camera); g.ring.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, ring.on * 1.3, ring.gain * Math.max(0, 1 - ring.on)); if (ring.on > 1) { ring.on = 0; g.ring.value.w = 0; } }
  const p = sim.player;
  audio.engine(p.dead ? null : battle.kind, Math.min(1, Math.hypot(p.vx, p.vz) / sim.spec.speed), p.size);
  stage.draw(battle.world.scene);
  paintHud();
  if (ended) { ended += real; if (ended > (sim.state.won ? 2.1 : 1.9) && $('card').hidden) finish(); }
}
function card({ kicker = '', title, text = '', facts = null, main, action, settings = false, restart = true, select = true }) {
  $('cardKicker').textContent = kicker;
  $('cardTitle').textContent = title;
  $('cardText').textContent = text;
  $('cardText').hidden = !text;
  $('cardFacts').hidden = !facts;
  if (facts) $('cardFacts').innerHTML = facts.map(([k, v]) => `<div><strong>${v}</strong>${k}</div>`).join('');
  $('cardSettings').hidden = !settings;
  $('cardRestart').hidden = !restart;
  $('cardSelect').hidden = !select;
  $('cardMain').textContent = main;
  $('cardMain').onclick = () => { audio.play.ui(); action(); };
  $('card').hidden = false;
  $('hud').classList.add('off');
  $('cardMain').focus({ preventScroll: true });
}
function pause() {
  if (screen !== 'play' || paused || ended || !sim) return;
  paused = true;
  releaseAll();
  audio.pause();
  card({ title: '잠깐 멈춤', text: '', main: '이어서 싸우기', action: resume, settings: true });
}
function resume() {
  if (turned) return;
  $('card').hidden = true;
  $('hud').classList.remove('off');
  paused = false;
  audio.resume();
}
function finish() {
  const { state } = sim;
  const kind = battle.kind;
  const time = Math.round(state.time);
  const rank = Object.keys(LEVELS).indexOf(store.level) + 1;
  const facts = [['부순 적', state.kills], ['걸린 시간', `${Math.floor(time / 60)}분 ${time % 60}초`], ['변신', `${state.used}번`]];
  releaseAll();
  audio.engine(null);
  audio.layer(0);
  if (state.won) {
    const key = `${kind}-${store.level}`;
    const fresh = !store.best[key] || time < store.best[key];
    if (fresh) store.best[key] = time;
    const more = rank > (store.medals[kind] || 0);
    store.medals[kind] = Math.max(store.medals[kind] || 0, rank);
    keep();
    pickLabels();
    audio.play.win();
    card({ kicker: `${'★'.repeat(rank)} ${LEVELS[store.level].name}`, title: '대승리!', text: !state.used ? '다음에는 장치가 빛날 때 꾹 눌러 봐요. 초거대로 변신해요!' : more && rank < 3 ? `${sim.state.boss.name}을 물리쳤어요. 이제 ${LEVELS[Object.keys(LEVELS)[rank]].name}에 도전!` : `${sim.state.boss.name}을 물리쳤어요.${fresh ? ' 가장 빠른 기록!' : ''}`, facts, main: '다른 탈것 고르기', action: () => void leave(), select: false });
  } else {
    audio.play.lose();
    const where = state.boss ? '대장까지 갔어요. 조금만 더!' : `${ORDER[Math.max(0, state.wave)]} 번째 무리까지 싸웠어요.`;
    card({ kicker: LEVELS[store.level].name, title: '다시 출격하자!', text: `${where} 빨간 표시가 보이면 피하고, 장치가 빛나면 꾹 눌러요.`, facts, main: '다시 출격', action: () => void launch(battle.kind), restart: false });
  }
}
async function leave() {
  if (busy) return;
  busy = true;
  audio.resume();
  audio.play.laser(false);
  audio.engine(null);
  await veil(true, true);
  toSelect();
  await veil(false, true);
  busy = false;
}

// ── 조작 ─────────────────────────────────────────────────
const keys = new Set();
const touch = { stick: null, arms: new Map(), device: null, tap: false, x: 0, z: 0 };
function readKeys() {
  const k = n => (keys.has(n) ? 1 : 0);
  const x = Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft'));
  const z = Math.max(k('KeyS'), k('ArrowDown')) - Math.max(k('KeyW'), k('ArrowUp'));
  input.x = x || touch.x;
  input.z = z || touch.z;
  const held = new Set(touch.arms.values());
  for (const [code, name] of [['KeyJ', 'cannon'], ['KeyK', 'missile'], ['KeyL', 'laser']]) if (keys.has(code)) held.add(name);
  for (const n of ['cannon', 'missile', 'laser']) input.fire[n] = held.has(n);
  input.hold = touch.device !== null || touch.tap || keys.has('Space');
  touch.tap = false; // 한 장면보다 짧게 톡 눌러도 알아챈다
}
function knob(dx, dy) { const s = $('stick'); s.style.setProperty('--x', `${dx}px`); s.style.setProperty('--y', `${dy}px`); }
function releaseAll() { keys.clear(); touch.arms.clear(); Object.assign(touch, { stick: null, device: null, tap: false, x: 0, z: 0 }); knob(0, 0); Object.assign(input, { x: 0, z: 0, hold: false, fire: {} }); }
const center = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; };
// 손가락에서 가장 가까운 단추. 단추보다 넓게 눌린다. 업그레이드 장치는 device로 답한다
function buttonAt(x, y) {
  let best = null;
  let low = 1.55;
  const far = el => { const c = center(el); return Math.hypot(x - c.x, y - c.y) / c.r; };
  for (const b of arms) { if (b.hidden) continue; const d = far(b); if (d < low) { low = d; best = b.dataset.arm; } }
  const d = far($('device'));
  return d < (sim.player.open ? 1.3 : 1) && d < low ? 'device' : best;
}
function steer(e) {
  const c = center($('stick'));
  let dx = e.clientX - c.x;
  let dy = e.clientY - c.y;
  const d = Math.hypot(dx, dy);
  const max = c.r * 0.62;
  const k = d > max ? max / d : 1;
  knob(dx * k, dy * k);
  const force = clamp((d - c.r * 0.1) / (c.r * 0.5), 0, 1);
  touch.x = d ? dx / d * force : 0;
  touch.z = d ? dy / d * force : 0;
}
shell.addEventListener('pointerdown', e => {
  if (screen !== 'play' || paused || ended || e.target.closest('#pauseButton, .card-screen')) return;
  e.preventDefault();
  const on = buttonAt(e.clientX, e.clientY);
  if (on === 'device') { touch.device = e.pointerId; touch.tap = true; return; }
  if (on) { touch.arms.set(e.pointerId, on); return; }
  if (e.clientX < view.w * 0.5 && touch.stick === null) { touch.stick = e.pointerId; steer(e); }
});
shell.addEventListener('pointermove', e => {
  if (e.pointerId === touch.stick) steer(e);
  else if (touch.arms.has(e.pointerId)) {
    const on = buttonAt(e.clientX, e.clientY);
    // 무기를 누르던 엄지를 그대로 밀어 올려도 장치가 눌린다
    if (on === 'device') { if (sim.player.open) { touch.arms.delete(e.pointerId); touch.device = e.pointerId; } } else if (on) touch.arms.set(e.pointerId, on);
  }
});
const lift = e => {
  if (e.pointerId === touch.stick) { touch.stick = null; touch.x = touch.z = 0; knob(0, 0); }
  if (e.pointerId === touch.device) touch.device = null;
  touch.arms.delete(e.pointerId);
};
for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, lift);
// 싸울 때는 아이폰이 길게 누르기를 가로채지 못하게 막는다. 쉬기 단추와 메뉴까지 막으면 click이 오지 않는다
for (const n of ['touchstart', 'touchmove']) shell.addEventListener(n, e => { if (screen === 'play' && !paused && $('card').hidden && e.cancelable && !e.target.closest('#pauseButton, .turn')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => { if (screen === 'play') e.preventDefault(); });
window.addEventListener('keydown', e => {
  if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; }
  if (screen === 'play') {
    if (e.code === 'KeyP' || e.code === 'Escape') { if (paused) resume(); else pause(); return; }
    if (!paused && !ended) { keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); }
  } else if (screen === 'select' && !busy) {
    const i = KINDS.indexOf(chosen);
    if (e.code === 'ArrowRight') choose(KINDS[(i + 1) % 3]);
    if (e.code === 'ArrowLeft') choose(KINDS[(i + 2 + (i < 0 ? 1 : 0)) % 3]);
    if (e.code === 'Escape') back();
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// 고르는 화면: 누르면 고르고, 고른 것을 한 번 더 누르면 출격한다. 옆으로 밀면 돌려 본다
let drag = null;
$('picks').innerHTML = KINDS.map(k => `<button class="pick" type="button" data-kind="${k}" aria-label="${CRAFT[k].name}"><span>${CRAFT[k].name}<em></em></span></button>`).join('');
$('picks').addEventListener('pointerdown', e => { const kind = chosen || e.target.closest('.pick')?.dataset.kind; if (kind) drag = { id: e.pointerId, kind, x: e.clientX, far: 0 }; });
window.addEventListener('pointermove', e => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.far += Math.abs(dx); const s = hangar?.spots[drag.kind]; if (s && drag.far > 8) { s.turn += dx * 0.011; s.spin = dx * 0.25; } });
window.addEventListener('pointerup', e => { if (drag?.id === e.pointerId) setTimeout(() => { drag = null; }); });
window.addEventListener('pointercancel', () => { drag = null; });
$('picks').addEventListener('click', e => {
  if (busy || (drag && drag.far > 12)) return;
  const kind = e.target.closest('.pick')?.dataset.kind;
  if (!kind) return;
  // 골랐을 때는 화면 가운데에 그 탈것 하나만 크게 있다
  if (chosen) { if (e.detail === 0 && kind !== chosen) choose(kind); else void launch(); } else { audio.unlock(); choose(kind); }
});
function back() { if (busy) return; audio.play.ui(); if (chosen) choose(null); else { show('title'); } }
$('selectBack').addEventListener('click', back);
$('launch').addEventListener('click', () => void launch());
$('levels').addEventListener('click', e => { const id = e.target.dataset.level; if (!id) return; store.level = id; keep(); levelButtons(); audio.play.ui(); });
$('startButton').addEventListener('click', () => { audio.unlock(); enterFullscreen(); audio.play.ui(); toSelect(); });
$('pauseButton').addEventListener('click', pause);
$('cardRestart').addEventListener('click', () => { audio.resume(); audio.play.ui(); void launch(battle.kind); });
$('cardSelect').addEventListener('click', () => { audio.resume(); void leave(); });
function soundLabels() { for (const b of document.querySelectorAll('[data-sound]')) { b.textContent = store.mute ? '소리 켜기' : '소리 끄기'; b.setAttribute('aria-pressed', String(!store.mute)); } }
for (const b of document.querySelectorAll('[data-sound]')) b.addEventListener('click', () => { store.mute = !store.mute; audio.mute(store.mute); keep(); soundLabels(); });
$('sizeRange').value = store.size;
$('inkRange').value = store.ink;
$('sizeRange').addEventListener('input', e => { store.size = Number(e.target.value); $('hud').classList.remove('off'); layout(); keep(); });
$('inkRange').addEventListener('input', e => { store.ink = Number(e.target.value); $('hud').classList.remove('off'); layout(); keep(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'play' && !ended) pause(); else audio.pause(); } else { if (!paused) audio.resume(); if (screen !== 'play') void freshen(); } });
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 150));

// ── 불러오기와 되풀이 ─────────────────────────────────────
async function loadTextures() {
  const loader = new T.TextureLoader();
  const aniso = Math.min(4, stage.renderer.capabilities.getMaxAnisotropy());
  const one = async (name, { srgb = true, wrap = T.MirroredRepeatWrapping } = {}) => {
    const t = await loader.loadAsync(`assets/${name}.webp`);
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.wrapS = t.wrapT = wrap;
    t.anisotropy = aniso;
    return t;
  };
  const list = { plate: ['plate'], plateN: ['plate-n', { srgb: false }], ground: ['ground'], groundN: ['ground-n', { srgb: false }], facade: ['facade', { wrap: T.RepeatWrapping }], facadeGlow: ['facade-glow', { wrap: T.RepeatWrapping }], fx: ['fx', { srgb: false, wrap: T.ClampToEdgeWrapping }], clouds: ['clouds', { wrap: T.ClampToEdgeWrapping }], hangar: ['hangar', { wrap: T.ClampToEdgeWrapping }], 'sky-city': ['sky-city', { wrap: T.ClampToEdgeWrapping }], 'sky-sea': ['sky-sea', { wrap: T.ClampToEdgeWrapping }], 'sky-cloud': ['sky-cloud', { wrap: T.ClampToEdgeWrapping }] };
  return Object.fromEntries(await Promise.all(Object.entries(list).map(async ([key, args]) => [key, await one(...args)])));
}
let before = 0;
const pace = { sum: 0, n: 0, cool: 1.6 };
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.25, (now - before) / 1000);
  before = now;
  const dt = Math.min(1 / 20, raw);
  if (document.hidden || turned || megaSortie.hold) return;
  if (screen === 'select') { drawHangar(dt); return; }
  if (screen !== 'play' || paused || !battle) return;
  tick(dt);
  // 1초 넘게 느리면 한 단계 가볍게 그린다
  const d = pace;
  d.cool -= raw;
  if (d.cool > 0) return;
  d.sum += raw; d.n++;
  if (d.sum > 1.2) { const ms = d.sum / d.n * 1000; megaSortie.ms = ms; if (ms > 21.5 && stage.lower()) { if (ms > 32) stage.lower(); fx.thin = stage.quality.fx; d.cool = 0.8; } d.sum = d.n = 0; }
}
const megaSortie = window.megaSortie = { hold: false, ms: 0, get sim() { return sim; }, get battle() { return battle; }, get stage() { return stage; }, get screen() { return screen; }, get audio() { return audio; }, get fx() { return fx; }, get crafts() { return crafts; }, get hangar() { return hangar; }, choose, launch, toSelect, start, tick, drawHangar, pause, resume, layout, store };
// 홈 화면 앱에는 새로 고침이 없어 옛 판이 계속 돌 수 있다. 싸우는 중이 아닐 때 새 판이 올라와 있으면 다시 연다
const VERSION = new URL(import.meta.url).searchParams.get('v');
async function freshen() {
  const html = await fetch('./', { cache: 'reload' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const now = html.match(/game\.js\?v=(\w+)/)?.[1];
  if (!now || now === VERSION || screen === 'play' || busy) return;
  try { if (sessionStorage.getItem(SAVE) === now) return; sessionStorage.setItem(SAVE, now); } catch { return; } // 같은 판으로 두 번 다시 열지 않는다
  location.reload();
}
async function boot() {
  void freshen();
  soundLabels();
  levelButtons();
  pickLabels();
  try {
    stage = makeStage(canvas);
    layout();
    audio.preload('hangar');
    [tex] = await Promise.all([loadTextures(), document.fonts?.load('32px "Sortie Title"', '출격').catch(() => {}), document.fonts?.load('20px "Sortie Text"', '출격').catch(() => {})]);
    makeMaterials(tex);
    fx = makeFx(tex.fx);
    for (const k of KINDS) { crafts[k] = makeCraft[k](); crafts[k].kick = 0; await sleep(0); }
    hangar = buildHangar();
    for (const k of KINDS) park(k);
    hangar.world.scene.add(fx.mesh);
    applyLook(hangar.world.look);
    stage.renderer.compile(hangar.world.scene, stage.camera);
    $('loading').hidden = true;
    $('startButton').hidden = false;
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    $('loading').textContent = stage ? '불러오지 못했어요. 다시 열어 주세요.' : '이 기기에서는 입체 화면을 열 수 없어요.';
  }
}
void boot();
