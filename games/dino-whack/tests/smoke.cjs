// 자동으로 치는 손으로 다섯 단계의 규칙과 난이도를 시험한다: node games/dino-whack/tests/smoke.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
require(path.join(root, 'sim.js'));
const { create, C, KINDS, DINOS, FLYERS, STAGES, BOSS_ROUNDS } = globalThis.DinoWhackSim;
globalThis.window = {};
require(path.join(root, 'atlas.js'));
const { frames, images } = globalThis.window.DINO_WHACK_ATLAS;

const DT = 1 / 60;
const GOOD = [...DINOS, 'crystal'];
const run = (sim, seconds) => { for (let t = 0; t < seconds; t += DT) sim.step(DT); };
// 조건에 맞는 것이 나올 때까지 돌린다
function find(stage, test, options = {}) {
  for (let seed = 1; seed < 60; seed++) {
    const sim = create({ stage, seed, ...options });
    for (let t = 0; t < 58 && !sim.state.over; t += DT) { sim.step(DT); const a = sim.state.actors.find(one => sim.open(one) && test(one, sim)); if (a) return { sim, a }; }
  }
  throw new Error('나오지 않음');
}

// 자동으로 치는 손. react 알아보는 시간, pace 다음까지 걸리는 시간, slip 잘못 칠 확률
const HANDS = { slow: { react: 1, pace: 1, slip: 0.14 }, normal: { react: 0.7, pace: 0.66, slip: 0.07 }, fast: { react: 0.45, pace: 0.4, slip: 0.03 } };
function play(stage, duo, hand, seed) {
  const sim = create({ stage, duo, seed });
  const { state } = sim;
  const seen = new Map();
  const judged = new Set();
  const free = duo ? [0, 0] : [0];
  let roll = (seed * 7919) % 233280;
  const chance = () => (roll = (roll * 9301 + 49297) % 233280) / 233280;
  let t = 0;
  let most = 0;
  while (!state.over && t < 200) {
    sim.step(DT);
    t += DT;
    most = Math.max(most, state.actors.length);
    assert(state.eggs >= 0 && state.gauge >= 0 && state.gauge <= 1);
    const taken = state.actors.filter(a => a.phase !== 'fly' && a.phase !== 'tumble').map(a => a.hole);
    assert.equal(new Set(taken).size, taken.length, '한 구멍에는 하나만 있다');
    for (const a of state.actors) if (!seen.has(a.id) && sim.open(a)) seen.set(a.id, t);
    free.forEach((until, i) => {
      if (t < until) return;
      const boss = state.boss;
      if (boss?.phase === 'stun' && boss.t > 0.5) { sim.hitHead(); free[i] = t + hand.pace * 0.6; return; }
      if (boss?.phase === 'guard' && boss.t > hand.react) { const paw = duo ? i : boss.paws[0] > 0 ? 1 : 0; if (boss.paws[paw] <= 0.1) { sim.hitPaw(paw); free[i] = t + hand.pace; return; } }
      const target = state.actors.find(a => {
        if (!sim.open(a) || t - seen.get(a.id) < hand.react) return false;
        const x = a.phase === 'fly' ? a.x : a.hole % 3;
        if (duo && (i ? x < 1 : x > 1)) return false;
        if (GOOD.includes(a.kind)) return true;
        if (judged.has(a.id)) return false;
        judged.add(a.id);
        return chance() < hand.slip * 2;
      });
      if (target) { sim.hit(target.id); free[i] = t + hand.pace; }
      else if (state.gauge >= 1 && state.actors.some(a => sim.open(a) && GOOD.includes(a.kind))) { sim.slam(); free[i] = t + 0.8; }
    });
    sim.takeEvents();
  }
  return { sim, t, most };
}

const tests = {
  '나올 수 있는 모든 것에 그림이 있다'() {
    for (const kind of Object.keys(KINDS)) if (kind !== 'rock') assert(frames[kind], kind);
    for (const kind of DINOS) { assert(frames[`${kind}-bonk`], kind); assert(frames[kind].eyes, `${kind} 눈`); }
    for (const kind of FLYERS) if (kind !== 'rock') assert(frames[`${kind}-fly`], `${kind} 날기`);
    for (const kind of FLYERS) if (DINOS.includes(kind)) assert(frames[`${kind}-ball`], `${kind} 구르기`);
    for (const kid of ['juan', 'sian']) for (const pose of ['ready', 'raise', 'smash', 'oops', 'hot', 'cheer']) assert(frames[`${kid}-${pose}`], `${kid} ${pose}`);
    STAGES.forEach((stage, i) => { assert(frames[`hole${i}`].mouth); for (const file of [`bg-${stage.id}.webp`]) assert(fs.existsSync(path.join(root, 'assets', file)), file); });
    for (const file of images) assert(fs.existsSync(path.join(root, file)), file);
    for (let stage = 0; stage < STAGES.length; stage++) for (let seed = 1; seed <= 20; seed++) {
      const sim = create({ stage, seed, duo: seed % 2 === 0 });
      while (!sim.state.over) { sim.step(DT); for (const a of sim.state.actors) if (a.launch) assert(FLYERS.includes(a.kind), `${a.kind}은 날 수 없다`); }
    }
  },
  '공룡을 치면 알을 되찾고 왼쪽은 주안이, 오른쪽은 시안이가 친다'() {
    for (const [col, who] of [[0, 0], [2, 1]]) {
      const { sim, a } = find(0, one => one.kind === 'rex' && one.hole % 3 === col);
      assert.deepEqual(sim.hit(a.id), { who, result: 'catch' });
      assert.equal(sim.state.eggs, 1);
      assert.equal(sim.state.kids[who].score, 1);
      assert.equal(sim.hit(a.id), null, '같은 공룡을 두 번 잡을 수 없다');
    }
  },
  '트리케라톱스와 버섯 모자는 두 번 쳐야 한다'() {
    const trike = find(0, one => one.kind === 'trike');
    assert.equal(trike.sim.hit(trike.a.id).result, 'tough');
    assert.equal(trike.sim.hit(trike.a.id).result, 'catch');
    const hat = find(1, one => one.hat);
    assert.equal(hat.sim.hit(hat.a.id).result, 'hat');
    run(hat.sim, 0.9);
    assert.equal(hat.sim.hit(hat.a.id).result, 'catch', '모자가 날아간 뒤 칠 틈이 있다');
  },
  '아기 공룡을 치면 알을 하나 잃지만 0보다 줄지 않는다'() {
    const { sim, a } = find(0, one => one.kind === 'baby');
    sim.state.eggs = 5;
    assert.equal(sim.hit(a.id).result, 'cry');
    assert.equal(sim.state.eggs, 4);
    const none = find(0, one => one.kind === 'baby');
    none.sim.hit(none.a.id);
    assert.equal(none.sim.state.eggs, 0);
  },
  '불돌을 치면 그 아이만 잠깐 못 친다'() {
    const { sim, a } = find(2, one => one.kind === 'rock' && one.x < 0.7);
    assert.deepEqual(sim.hit(a.id), { who: 0, result: 'burn' });
    assert.equal(sim.miss(0).result, 'blocked');
    assert.equal(sim.miss(2).result, 'miss');
    assert.equal(sim.miss(1).who, 1, '가운데는 다른 아이가 친다');
    run(sim, C.hot + 0.1);
    assert.equal(sim.miss(0).result, 'miss');
  },
  '쏘아 올린 공룡은 떠 있는 동안 잡힌다'() {
    const { sim, a } = find(2, one => one.phase === 'fly' && one.kind === 'raptor' && one.z > 0.8);
    assert.equal(sim.hit(a.id).result, 'catch');
    assert.equal(a.phase, 'tumble');
  },
  '동굴은 어둡고 수정을 치면 환해진다'() {
    const { sim, a } = find(3, one => one.kind === 'crystal');
    assert(sim.dark());
    assert.equal(sim.hit(a.id).result, 'light');
    assert(!sim.dark());
    run(sim, C.light + 0.2);
    assert(sim.dark());
  },
  '왕뿅망치는 게이지가 찼을 때만 되고 아기 공룡은 다치지 않는다'() {
    const { sim, a } = find(0, (one, s) => one.kind === 'baby' && s.state.actors.some(b => b !== one && s.open(b) && DINOS.includes(b.kind)));
    assert.equal(sim.slam(), false);
    sim.state.gauge = 1;
    assert.equal(sim.slam(), true);
    assert(sim.state.eggs >= 1);
    assert.equal(sim.state.gauge, 0);
    assert(a.phase !== 'hit');
  },
  '대왕은 두 손을 함께 쳐야 머리를 숙이고 세 번이면 진다'() {
    const sim = create({ stage: 4, seed: 3 });
    const until = phase => { for (let t = 0; t < 60 && sim.state.boss?.phase !== phase; t += DT) sim.step(DT); assert.equal(sim.state.boss?.phase, phase); };
    until('guard');
    assert.equal(sim.hitHead(), null, '고개를 들고 있으면 머리를 못 친다');
    sim.hitPaw(0);
    run(sim, sim.state.boss.window + 0.1);
    sim.hitPaw(1);
    assert.equal(sim.state.boss.phase, 'guard', '따로 치면 소용없다');
    for (let round = 1; round <= BOSS_ROUNDS; round++) {
      until('guard');
      sim.hitPaw(0);
      sim.hitPaw(1);
      assert.equal(sim.state.boss.phase, 'stun');
      while (sim.state.boss.phase === 'stun') sim.hitHead();
      assert.equal(sim.state.boss.round, round);
    }
    assert(sim.state.over && sim.state.won && sim.stars() >= 1);
  },
  '화면 높이를 vh로 재지 않는다'() {
    // 아이폰 홈 화면에서는 100vh가 보이는 높이보다 커서 아래 단추가 잘린다
    const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/--(vh|free): \d+vh;/g, '').replace('html, body { height: 100vh; }', '뿌리');
    assert.match(css, /display-mode: fullscreen\) \{ 뿌리 \}/, '뿌리가 100vh라야 아이폰이 화면을 끝까지 늘린다');
    assert.doesNotMatch(css, /\dvh/, 'var(--vh)를 쓴다');
  },
  '가만히 있으면 통과하지 못한다'() {
    STAGES.forEach((_, stage) => { const sim = create({ stage, seed: 5 }); run(sim, 130); assert(sim.state.over && !sim.state.won && sim.stars() === 0); });
  },
  '느린 손도 통과하고 빠를수록 별이 는다'() {
    STAGES.forEach((stage, i) => {
      for (const duo of [false, true]) {
        const line = [];
        const stars = Object.values(HANDS).map(hand => {
          const games = Array.from({ length: 12 }, (_, seed) => play(i, duo, hand, seed + 1));
          assert(games.every(g => g.t < 110), '한 판이 너무 길다');
          assert(games.filter(g => g.sim.state.won).length >= 11, `${stage.name} 통과`);
          const eggs = games.map(g => g.sim.state.eggs).sort((a, b) => a - b);
          const mean = games.reduce((sum, g) => sum + g.sim.stars(), 0) / games.length;
          line.push(`알 ${eggs[6]} 별 ${mean.toFixed(1)}`);
          return mean;
        });
        assert(stars[0] < stars[2] && stars[0] <= 2.3 && stars[2] >= 2.5, `${stage.name} ${stars}`);
        console.log(`  ${stage.name} ${duo ? '둘이서' : '혼자서'}: 느림 ${line[0]} | 보통 ${line[1]} | 빠름 ${line[2]}`);
      }
    });
  },
};
let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try { test(); console.log(`통과  ${name}`); } catch (error) { failed++; console.error(`실패  ${name}\n      ${error.message}`); }
}
process.exitCode = failed ? 1 : 0;
console.log(failed ? `${failed}개 실패` : `모두 통과 (${Object.keys(tests).length}개)`);
