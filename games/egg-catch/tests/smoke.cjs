// 규칙 시험. 실행: node games/egg-catch/tests/smoke.cjs
const assert = require('node:assert/strict');
const { create, C, timeToNest, STAGES } = require('../sim.js');

const STEP = 1 / 120;
function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}
const count = (events, type) => events.filter(event => event.type === type).length;

// 사람처럼 늦게 반응하는 자동 손. delay는 눈으로 보고 움직이기까지의 시간이다.
function play({ mode = 'duo', width = 960, seed = 1, delay = 0.25, style = 'soft', limit = 240, dad = false, wobble = 0 } = {}) {
  const random = seeded(seed);
  const sim = create({ mode, width, random });
  const { state } = sim;
  const events = [];
  let seen = [];
  const memory = [];
  while (state.status === 'playing' && state.t < limit) {
    memory.push(state.eggs.map(egg => ({ ...egg })));
    if (memory.length > delay / STEP) seen = memory.shift();
    const falling = seen.filter(egg => (egg.state === 'air' && !egg.aim) || egg.state === 'fly')
      .sort((a, b) => (b.state === 'air') - (a.state === 'air') || b.y - a.y || b.t - a.t)[0];
    const eta = falling ? (falling.state === 'fly' ? falling.duration - falling.t + 1.5 : (C.HAND_Y - falling.y) / 230) : 99;
    let middle = sim.center();
    let half = C.LOOSE_GAP / 2;
    const carrying = sim.held().length > 0;
    if (carrying && eta > 0.9) {
      const nest = sim.nearestNest(sim.center());
      const side = nest.side === 'left' ? 1 : -1;
      middle = nest.x + side * Math.min(200, Math.abs(nest.x - sim.center()));
      if (Math.abs(nest.x - sim.center()) < 235) half = 145;
    } else if (falling) {
      middle = (falling.landing ?? falling.x) + (falling.tossed ? falling.vx * 0.2 : 0) + Math.sin(state.t * 1.7) * wobble;
      if (style === 'taut') half = 142;
    }
    if (mode === 'easy') state.pair.target = middle;
    else { state.juan.target = middle - half; state.sian.target = middle + half; }
    if (dad && state.hearts <= 3) sim.callDad();
    sim.update(STEP);
    for (const kid of [state.juan, state.sian]) assert.ok(Number.isFinite(kid.x));
    assert.ok(sim.gap() >= C.MIN_GAP - 0.01 && sim.gap() <= C.MAX_GAP + 0.01, `담요 길이 ${sim.gap()}`);
    assert.ok(state.juan.x - C.BODY > 0 && state.sian.x + C.BODY < state.width, '아이가 화면 밖으로 나감');
    for (const egg of state.eggs) assert.ok(Number.isFinite(egg.x) && Number.isFinite(egg.y), '알 위치 오류');
    events.push(...sim.drain());
  }
  return { sim, state, events };
}
module.exports = { play, count, seeded };
if (require.main !== module) return;

// 1. 잘하는 손이면 여러 화면 폭과 방식에서 모두 깬다
for (const mode of ['duo', 'easy']) {
  for (const width of [860, 960, 1170, 1280]) {
    let cleared = 0;
    let time = 0;
    let missed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { state, events } = play({ mode, width, seed });
      if (state.status === 'clear') cleared++;
      time += state.t;
      missed += state.missed;
      assert.equal(count(events, 'rescue'), state.rescued);
      assert.ok(state.rescued <= STAGES[0].goal);
      assert.equal(state.nests[0].eggs.length + state.nests[1].eggs.length, state.rescued);
    }
    console.log(`${mode} 폭 ${width}: ${cleared}/20 통과, 평균 ${(time / 20).toFixed(0)}초, 놓친 알 평균 ${(missed / 20).toFixed(1)}`);
    assert.ok(cleared >= 19, `${mode} ${width} 통과율`);
  }
}

// 1-1. 반응이 늦고 흔들리는 손으로도 대체로 깰 만하다
for (const mode of ['duo', 'easy']) {
  let cleared = 0;
  let missed = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const { state } = play({ mode, width: 1170, seed, delay: 0.7, wobble: 70, dad: true });
    if (state.status === 'clear') cleared++;
    missed += state.missed;
  }
  console.log(`서툰 손 ${mode}: ${cleared}/30 통과, 놓친 알 평균 ${(missed / 30).toFixed(1)}`);
  assert.ok(cleared >= 20, `서툰 손 ${mode} 통과율`);
}

// 2. 알을 피해 다니면 하트가 다해 끝난다
{
  const sim = create({ random: seeded(7) });
  const events = [];
  while (sim.state.status === 'playing' && sim.state.t < 240) {
    const egg = sim.state.eggs.find(one => one.landing != null && one.state !== 'hatch');
    const away = egg && egg.landing < 480 ? 760 : 200;
    sim.state.juan.target = away - 86;
    sim.state.sian.target = away + 86;
    sim.update(STEP);
    events.push(...sim.drain());
  }
  assert.equal(sim.state.status, 'over');
  assert.equal(sim.state.hearts, 0);
  assert.equal(count(events, 'miss'), 5);
}

// 3. 느슨하면 담기고, 둥지 가까이서 벌리면 들어간다
{
  const sim = create({ random: seeded(3) });
  const { state } = sim;
  state.spawnIn = 99;
  state.juan.x = 250; state.sian.x = 250 + C.LOOSE_GAP;
  state.eggs.push({ id: 90, state: 'air', x: 330, y: 200, vx: 0, vy: 150, g: 200, vmax: 240, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0 });
  for (let i = 0; i < 240; i++) { state.spawnIn = 99; sim.update(STEP); }
  assert.equal(sim.held().length, 1, '살포시 받기');
  state.juan.target = 190; state.sian.target = 480;
  for (let i = 0; i < 240; i++) { state.spawnIn = 99; sim.update(STEP); }
  assert.equal(state.rescued, 1, '벌려서 둥지에 넣기');
  assert.equal(state.nests[0].eggs.length, 1);
}

// 4. 팽팽하면 담기지 않고 튄다
{
  const sim = create({ random: seeded(3) });
  const { state } = sim;
  state.juan.x = state.juan.target = 340;
  state.sian.x = state.sian.target = 620;
  state.eggs.push({ id: 91, state: 'air', x: 480, y: 250, vx: 0, vy: 150, g: 200, vmax: 240, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0 });
  const events = [];
  for (let i = 0; i < 100; i++) { state.spawnIn = 99; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(count(events, 'bounce'), 1);
  assert.equal(count(events, 'catch'), 0);
}

// 5. 머리에 맞은 알은 담요로 튄다
{
  const sim = create({ random: seeded(3) });
  const { state } = sim;
  const events = [];
  state.eggs.push({ id: 92, state: 'air', x: state.juan.x - C.BODY, y: 200, vx: 0, vy: 150, g: 200, vmax: 240, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0 });
  for (let i = 0; i < 400; i++) { state.spawnIn = 99; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(count(events, 'bonk'), 1);
  assert.equal(count(events, 'catch'), 1, '머리에 맞은 알이 담요에 담김');
}

// 6. 한 손가락으로 끌면 다른 아이가 따라온다
{
  const sim = create();
  sim.state.juan.target = 200;
  for (let i = 0; i < 200; i++) { sim.state.spawnIn = 99; sim.update(STEP); }
  assert.ok(Math.abs(sim.state.juan.x - 200) < 2);
  assert.ok(Math.abs(sim.gap() - C.LOOSE_GAP) < 2, '느슨해지는 곳까지 따라옴');
}

// 6-1. 한 손가락으로 홱 끌면 담긴 알이 튀어 오른다. 천천히 끌면 그대로 담겨 있다.
for (const [pull, tossed] of [[600, true], [120, false]]) {
  const sim = create();
  const { state } = sim;
  state.eggs.push({ id: 94, state: 'held', x: 480, y: 400, vx: 0, vy: 0, g: 0, vmax: 0, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 1 });
  const events = [];
  let x = state.sian.x;
  for (let i = 0; i < 60; i++) { state.spawnIn = 99; x += pull * STEP; state.sian.target = x; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(count(events, 'toss') > 0, tossed, `끄는 빠르기 ${pull}`);
}

// 7. 아빠는 떨어지는 알을 받아 둥지에 넣고 두 번만 온다
for (const width of [860, 1280]) {
  for (let seed = 1; seed <= 25; seed++) {
    const sim = create({ width, random: seeded(seed) });
    const { state } = sim;
    state.juan.x = width / 2 - 86; state.sian.x = width / 2 + 86;
    const x = 200 + (seed / 25) * (width - 400);
    state.eggs.push({ id: 93, state: 'fly', t: 0, duration: 1.55, landing: x, x: width / 2, y: 0, vx: 0, vy: 0, fall: 1.1, depth: 0, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0, fromX: null, fromY: null });
    for (let i = 0; i < 60; i++) { state.spawnIn = 99; sim.update(STEP); }
    assert.ok(sim.callDad());
    assert.ok(!sim.callDad(), '한 번에 한 명');
    for (let i = 0; i < 900 && (state.dad || state.eggs.length); i++) { state.spawnIn = 99; sim.update(STEP); }
    assert.equal(state.rescued + sim.held().length, 1, `아빠가 받음 (폭 ${width}, 씨앗 ${seed})`);
    assert.equal(state.dad, null, '아빠가 돌아감');
  }
}

// 8. 화면을 돌려도 자리가 맞는다
{
  const sim = create({ width: 1170, insetLeft: 60, insetRight: 60 });
  sim.resize({ width: 900, insetLeft: 0, insetRight: 0 });
  assert.equal(sim.state.nests[1].x, 900 - C.NEST_INSET);
  assert.ok(sim.gap() >= C.MIN_GAP && sim.gap() <= C.MAX_GAP);
}
assert.ok(timeToNest(400, -770, C.TOSS_G) > 1);
assert.equal(timeToNest(400, -300, C.TOSS_G), null);
console.log('모두 통과');
