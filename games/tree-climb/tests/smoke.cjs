// 화면 없이 규칙과 난이도를 시험한다: node games/tree-climb/tests/smoke.cjs
const assert = require('node:assert/strict');
const { C, LEVELS, buildTree, create } = require('../sim.js');
const STEP = 1 / 120;
const run = (game, seconds, until = () => false) => { for (let t = 0; t < seconds && !until(); t += STEP) game.step(STEP); };
const open = (row, lane) => !row.blocked.includes(lane);

// 나무: 어떤 나무든 막힌 줄이 없고, 미끄럼틀은 서로 겹치지 않고 안전한 곳으로 나온다
for (let seed = 1; seed <= 3000; seed++) {
  const { rows, slides } = buildTree(seed);
  assert.deepEqual(buildTree(seed).rows, rows, '같은 씨앗은 같은 나무');
  assert.ok(slides.length >= 4, `${seed}: 미끄럼틀이 ${slides.length}개뿐`);
  rows.forEach((row, i) => {
    assert.ok([0, 1, 2].some(lane => open(row, lane)), `${seed}: ${row.h}m에서 세 길이 모두 막힘`);
    assert.equal(new Set(row.blocked).size, row.blocked.length);
    assert.ok(row.h < C.GOAL - 3 && row.h > 5);
    // 부딪쳐 미끄러져도 아랫줄에 닿지 않고, 옆으로 옮길 틈이 있다
    if (i) assert.ok(row.h - rows[i - 1].h > C.SLIP + C.HIT_UP && row.h - rows[i - 1].h > C.HIT_UP + C.HIT_SIDE, `${seed}: 줄 사이가 좁음`);
  });
  for (const s of slides) {
    assert.ok(s.lane !== 1 && s.top - s.end > 6 && s.end > 3);
    for (const row of rows) if (!open(row, s.lane)) assert.ok(row.h === s.top || Math.abs(row.h - s.end) > C.HIT_UP, `${seed}: 나오자마자 부딪침`);
    for (const other of slides) if (other !== s && other.lane === s.lane) assert.ok(other.top < s.end || other.end > s.top, `${seed}: 미끄럼틀이 겹침`);
  }
}

// 오르기: 누르는 동안만 올라간다
{
  const g = create({ seed: 3 });
  const [a, b] = g.state.players;
  assert.deepEqual([a.lane, b.lane, a.h, b.h], [0, 2, 0, 0]);
  g.up(0, true); run(g, 2); g.up(0, false);
  const h = a.h;
  assert.ok(Math.abs(h - 2 * C.CLIMB) < 0.05);
  run(g, 1);
  assert.equal(a.h, h); assert.equal(b.h, 0);
  g.side(0, -1); assert.equal(a.lane, 0, '나무 밖으로 나가지 않는다');
  g.side(0, 1); run(g, 0.3); assert.equal(a.x, 1);
}
// 장애물: 아래에서 닿으면 미끄러지고, 옆에서 닿으면 오던 길로 돌아간다. 서로에게는 부딪치지 않는다
{
  const g = create({ seed: 8 });
  const [a, b] = g.state.players;
  const item = g.tree.items[0];
  a.h = b.h = item.h - 2; a.lane = a.x = b.lane = b.x = item.lane;
  g.up(0, true); g.up(1, true);
  run(g, 3, () => a.mode === 'bump');
  assert.equal(a.mode, 'bump'); assert.equal(b.mode, 'bump');
  g.up(0, false);
  run(g, C.BUMP + 0.1);
  assert.equal(a.mode, 'climb'); assert.ok(Math.abs(a.h - (item.h - C.SLIP)) < 0.1);
  const beside = item.lane === 1 ? 0 : 1;
  a.h = item.h; a.lane = a.x = beside;
  g.side(0, item.lane - beside);
  run(g, 0.3, () => a.mode === 'bump');
  assert.equal(a.mode, 'bump'); assert.equal(a.lane, beside);
  run(g, 1); assert.equal(a.x, beside); assert.equal(a.h, item.h);
}
// 미끄럼틀: 정해진 아래 지점까지 내려가고 게이지는 그대로다
{
  const g = create({ seed: 11 });
  const [a] = g.state.players;
  const s = g.tree.slides[1];
  a.h = s.top; a.lane = a.x = 1; a.gauge = 0.5;
  g.side(0, s.lane - 1);
  run(g, 0.3, () => a.mode === 'slide');
  assert.equal(a.mode, 'slide');
  g.up(0, true); g.side(0, 1);
  run(g, 4, () => a.mode !== 'slide');
  assert.equal(a.mode, 'climb'); assert.ok(Math.abs(a.h - s.end) < 0.1); assert.equal(a.lane, s.lane); assert.equal(a.gauge, 0.5);
}
// 부스터: 게이지가 차야 쓸 수 있고, 나는 동안 아무것에도 걸리지 않고, 막힌 곳에 내리지 않는다
for (let seed = 1; seed <= 400; seed++) {
  const g = create({ seed });
  const [a] = g.state.players;
  assert.equal(g.boost(0), false);
  a.h = 20 + (seed % 100); a.lane = a.x = seed % 3; a.gauge = 1;
  const from = a.h;
  assert.equal(g.boost(0), true); assert.equal(a.gauge, 0);
  run(g, 8, () => a.mode !== 'fly');
  assert.equal(a.mode, 'climb'); assert.equal(a.bumps + a.slides, 0);
  assert.ok(a.h - from > 14 && a.h - from < 32, `${seed}: ${(a.h - from).toFixed(1)}m 날았다`);
  for (const row of g.tree.rows) if (!open(row, a.lane)) assert.ok(Math.abs(row.h - a.h) > C.HIT_SIDE, `${seed}: 장애물 위에 내림`);
  assert.equal(g.boost(0), false);
}
// 꼭대기: 먼저 닿은 쪽이 이기고 그 뒤로는 움직이지 않는다
{
  const g = create({ seed: 2 });
  g.state.players[1].h = C.GOAL - 1; g.state.players[0].h = C.GOAL - 2;
  g.up(0, true); g.up(1, true); run(g, 5);
  assert.equal(g.state.winner, 1); assert.ok(g.state.players[0].h < C.GOAL);
  assert.equal(g.drain().filter(e => e.type === 'win').length, 1);
}
// 컴퓨터: 늘 끝까지 오르고, 어려울수록 빠르다. 한 판은 1분에서 1분 30초쯤이다
const median = {};
for (const level of Object.keys(LEVELS)) {
  const times = [];
  for (let seed = 1; seed <= 120; seed++) {
    const g = create({ seed, brains: [level, null] });
    run(g, 200, () => g.state.winner !== null);
    assert.equal(g.state.winner, 0, `${level} ${seed}: 꼭대기에 못 닿음`);
    times.push(g.state.time);
  }
  median[level] = times.sort((a, b) => a - b)[60];
}
assert.ok(median.hard < median.normal - 5 && median.normal < median.easy - 5, JSON.stringify(median));
assert.ok(median.hard > 55 && median.easy < 100, JSON.stringify(median));
console.log('나무 오르기 시험 통과. 컴퓨터가 꼭대기에 닿는 시간:', Object.entries(median).map(([k, v]) => `${k} ${v.toFixed(0)}초`).join(', '));
