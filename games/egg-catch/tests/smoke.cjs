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
function play({ stage = 0, dodge = true, notice = 1, mode = 'duo', width = 960, seed = 1, delay = 0.25, style = 'soft', limit = 240, dad = false, wobble = 0 } = {}) {
  const random = seeded(seed);
  const sim = create({ stage, mode, width, random });
  const { state } = sim;
  const events = [];
  let seen = [];
  let threats = [];
  let king = null;
  const memory = [];
  const inset = C.NEST_INSET + 60;
  while (state.status === 'playing' && state.t < limit) {
    memory.push([state.eggs.map(egg => ({ ...egg })), state.things.map(thing => ({ ...thing })), state.king && { ...state.king }]);
    if (memory.length > delay / STEP) [seen, threats, king] = memory.shift();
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
    if (king) { middle = king.landing ?? king.x; half = C.LOOSE_GAP / 2; }
    if (dodge) {
      // 곧 떨어질 것이 담요 위로 오면 가까운 쪽으로 비켜선다
      for (const thing of threats) {
        // notice가 1보다 작으면 몇 개는 못 보고 지나친다
        if (thing.kind === 'star' || thing.landing == null || (thing.id * 0.618034 + seed * 0.37) % 1 > notice) continue;
        const time = thing.state === 'hang' ? C.HANG + 0.4 - thing.t : thing.state === 'fly' ? thing.duration - thing.t + 1.2 : (C.HAND_Y + 60 - thing.y) / Math.max(200, thing.vmax);
        const room = half + 42;
        if (time > 0.95 || time < -0.1 || Math.abs(thing.landing - middle) > room) continue;
        const left = thing.landing - room;
        const right = thing.landing + room;
        middle = (Math.abs(left - middle) < Math.abs(right - middle) && left > inset + half) || right > width - inset - half ? left : right;
      }
    }
    if (mode === 'easy') state.pair.target = middle;
    else { state.juan.target = middle - half; state.sian.target = middle + half; }
    if (dad && state.hearts <= 3) sim.callDad();
    sim.update(STEP);
    for (const kid of [state.juan, state.sian]) assert.ok(Number.isFinite(kid.x));
    assert.ok(sim.gap() >= C.MIN_GAP - 0.01 && sim.gap() <= C.MAX_GAP + 0.01, `담요 길이 ${sim.gap()}`);
    assert.ok(state.juan.x - C.BODY > 0 && state.sian.x + C.BODY < state.width, '아이가 화면 밖으로 나감');
    for (const egg of state.eggs) assert.ok(Number.isFinite(egg.x) && Number.isFinite(egg.y), '알 위치 오류');
    for (const thing of state.things) assert.ok(Number.isFinite(thing.x) && Number.isFinite(thing.y), '받으면 안 되는 것 위치 오류');
    if (state.ptero) assert.ok(Number.isFinite(state.ptero.x) && Number.isFinite(state.ptero.y), '익룡 위치 오류');
    events.push(...sim.drain());
  }
  return { sim, state, events };
}
module.exports = { play, count, seeded };
if (require.main !== module) return;

// 1. 잘하는 손이면 모든 스테이지를 여러 화면 폭과 방식에서 깬다.
//    서툰 손(반응이 늦고 흔들린다)도 깰 만하되 뒤로 갈수록 하트를 더 잃는다.
const CLUMSY = { delay: 0.5, wobble: 45, dad: true };
STAGES.forEach((def, stage) => {
  for (const mode of ['duo', 'easy']) {
    const row = [];
    for (const width of [860, 960, 1170, 1280]) {
      let cleared = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const { state, events } = play({ stage, mode, width, seed, dad: true });
        if (state.status === 'clear') cleared++;
        const nested = state.nests[0].eggs.length + state.nests[1].eggs.length;
        assert.equal(count(events, 'rescue'), nested);
        assert.equal(state.rescued, nested + count(events, 'kingOpen'));
        assert.ok(state.rescued <= def.goal);
        assert.equal(count(events, 'hurt') > 0, (state.caught ?? 0) > 0);
        if (def.king && state.status === 'clear') assert.equal(count(events, 'kingHit'), C.KING_HITS);
      }
      row.push(cleared);
      assert.ok(cleared >= 17, `${def.name} ${mode} 폭 ${width} 통과율 ${cleared}/20`);
    }
    const total = { cleared: 0, missed: 0, caught: 0, time: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = play({ stage, mode, width: 1170, seed, ...CLUMSY });
      if (state.status === 'clear') total.cleared++;
      total.missed += state.missed / 40;
      total.caught += (state.caught ?? 0) / 40;
      total.time += state.t / 40;
    }
    console.log(`${stage + 1} ${def.name} ${mode}: 잘하는 손 ${row.join(' ')} /20 · 서툰 손 ${total.cleared}/40, ${total.time.toFixed(0)}초, 놓친 알 ${total.missed.toFixed(1)}, 잘못 받음 ${total.caught.toFixed(1)}`);
    assert.ok(total.cleared >= 20, `${def.name} ${mode} 서툰 손 통과율`);
  }
});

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

// 9. 받으면 안 되는 것: 느슨한 담요로 받으면 하트가 줄고, 팽팽하면 튕겨 내고, 비키면 아무 일도 없다
const at = kind => STAGES.findIndex(def => def.hazard === kind);
for (const kind of ['burr', 'rock', 'icicle', 'trick']) {
  for (const [how, half] of [['caught', 86], ['shoo', 140], ['away', 86]]) {
    const sim = create({ stage: at(kind), width: 1100, random: seeded(5) });
    const { state } = sim;
    state.hazardIn = state.pteroIn = 99;
    if (state.wind) state.wind.next = 99;
    assert.ok(sim.spawnThing(kind));
    const [thing] = state.things;
    const events = [];
    if (how === 'caught') state.eggs.push({ id: 95, state: 'held', x: 480, y: 400, vx: 0, vy: 0, g: 0, vmax: 0, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 1 });
    for (let i = 0; i < 600 && state.things.length; i++) {
      state.spawnIn = 99;
      const middle = how === 'away' ? (thing.landing ?? thing.x) + (thing.x < 550 ? 260 : -260) : thing.landing ?? sim.center();
      state.juan.target = middle - half;
      state.sian.target = middle + half;
      sim.update(STEP);
      events.push(...sim.drain());
    }
    assert.equal(state.hearts, how === 'caught' ? 4 : 5, `${kind} ${how}`);
    assert.equal(count(events, 'hurt'), how === 'caught' ? 1 : 0);
    assert.equal(count(events, 'shoo'), how === 'shoo' ? 1 : 0);
    assert.equal(count(events, 'thud'), how === 'away' ? 1 : 0);
    if (how === 'caught' && kind === 'icicle') assert.equal(count(events, 'startle'), 0, '얼어도 알은 담겨 있음');
    else if (how === 'caught') assert.equal(count(events, 'startle'), 1, '놀라서 알이 튀어 오름');
  }
}

// 10. 고드름에 얼면 잠깐 못 움직이고 저절로 풀린다
{
  const sim = create({ stage: at('icicle'), width: 1100, random: seeded(5) });
  const { state } = sim;
  state.hazardIn = 99;
  sim.spawnThing('icicle');
  const events = [];
  for (let i = 0; i < 400 && !state.frozen; i++) { state.spawnIn = 99; const x = state.things[0]?.landing ?? sim.center(); state.juan.target = x - 86; state.sian.target = x + 86; sim.update(STEP); events.push(...sim.drain()); }
  assert.ok(state.frozen);
  const x = state.juan.x;
  state.juan.target = 200; state.sian.target = 372;
  for (let i = 0; i < 60; i++) { state.spawnIn = 99; sim.update(STEP); }
  assert.ok(Math.abs(state.juan.x - x) < 1, '얼음 동안 멈춤');
  for (let i = 0; i < 240; i++) { state.spawnIn = 99; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(count(events, 'thaw'), 1);
  assert.ok(Math.abs(state.juan.x - 200) < 3, '땡 하면 다시 움직임');
}

// 11. 통통 버섯은 놓친 알을 다시 띄운다
{
  const sim = create({ stage: 1, width: 1100, random: seeded(5) });
  const { state } = sim;
  state.juan.x = 520; state.sian.x = 692;
  state.eggs.push({ id: 96, state: 'air', x: state.shrooms[0].x, y: 250, vx: 0, vy: 150, g: 200, vmax: 240, fall: 1, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0, landing: state.shrooms[0].x });
  const events = [];
  for (let i = 0; i < 130; i++) { state.spawnIn = 99; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(count(events, 'spring'), 1);
  assert.equal(state.hearts, 5);
}

// 12. 바람은 떨어지는 알과 고리를 함께 민다
{
  const sim = create({ stage: 2, width: 1100, random: seeded(5) });
  const { state } = sim;
  Object.assign(state.wind, { dir: 1, t: 0.5, v: 1 });
  const egg = { id: 97, state: 'air', x: 500, y: 100, vx: 0, vy: 150, g: 200, vmax: 240, fall: 1, color: 'blue', spin: 0, spinV: 0, squash: 0, bounces: 0, heldFor: 0, landing: 500 };
  state.eggs.push(egg);
  for (let i = 0; i < 100; i++) { state.spawnIn = 99; sim.update(STEP); }
  assert.ok(egg.x > 540, '바람에 밀림');
  assert.ok(Math.abs(egg.x - egg.landing) < 0.01, '고리도 함께 감');
}

// 13. 익룡은 알을 다른 곳에 떨어뜨릴 뿐 없애지 않는다
for (let seed = 1; seed <= 30; seed++) {
  const sim = create({ stage: 4, width: 860 + seed * 14, random: seeded(seed) });
  const { state } = sim;
  const events = [];
  state.hazardIn = 99; state.spawnIn = 0;
  sim.update(STEP);
  assert.ok(sim.callPtero());
  for (let i = 0; i < 1400 && (state.ptero || state.eggs.some(egg => egg.state !== 'hatch')); i++) { state.spawnIn = 99; state.hazardIn = 99; state.pteroIn = 99; state.juan.target = 200; state.sian.target = 372; sim.update(STEP); events.push(...sim.drain()); }
  assert.equal(state.ptero, null, '익룡이 돌아감');
  assert.equal(count(events, 'steal'), count(events, 'drop'), `채 간 알은 떨어뜨림 (씨앗 ${seed})`);
}

// 14. 별똥별은 하트를 채우고, 왕알은 놓쳐도 다시 튀어 오른다
{
  const sim = create({ stage: 2, width: 1100, random: seeded(5) });
  const { state } = sim;
  state.hearts = 3; state.hazardIn = 99;
  sim.spawnThing('star');
  for (let i = 0; i < 600 && state.things.length; i++) { state.spawnIn = 99; const x = state.things[0].landing; state.juan.target = x - 86; state.sian.target = x + 86; sim.update(STEP); }
  assert.equal(state.hearts, 4);
}
{
  const sim = create({ stage: 4, width: 1100, random: seeded(5) });
  const { state } = sim;
  state.rescued = 11;
  const events = [];
  let missOnce = true;
  while (state.status === 'playing' && state.t < 60) {
    sim.update(STEP);
    events.push(...sim.drain());
    if (count(events, 'kingMiss')) missOnce = false;
    const x = state.king ? state.king.landing : 550;
    const to = missOnce ? (x < 550 ? 900 : 200) : x;
    state.juan.target = to - 86; state.sian.target = to + 86;
  }
  assert.equal(state.status, 'clear');
  assert.equal(count(events, 'kingMiss'), 1);
  assert.equal(count(events, 'kingHit'), C.KING_HITS);
  assert.equal(state.hearts, 4);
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
