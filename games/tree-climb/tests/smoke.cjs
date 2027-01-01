// 화면 없이 규칙과 난이도를 시험한다: node games/tree-climb/tests/smoke.cjs
const assert = require('node:assert/strict');
const { C, STAGES, LEVELS, buildTree, create, moverX } = require('../sim.js');
const STEP = 1 / 120;
const run = (game, seconds, until = () => false) => { for (let t = 0; t < seconds && !until(); t += STEP) game.step(STEP); };
const open = (row, lane) => !row.blocked.includes(lane);
const each = fn => STAGES.forEach((def, stage) => fn(stage, def));

// 나무: 어떤 나무든 막힌 줄이 없고, 미끄럼틀은 같은 쪽끼리 겹치지 않고 안전한 곳으로 나온다
each((stage, def) => {
  let middle = 0;
  let all = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const { rows, slides, ice, movers } = buildTree(seed, stage);
    const where = `${def.name} ${seed}`;
    if (seed < 50) assert.deepEqual(buildTree(seed, stage).rows, rows, '같은 씨앗은 같은 나무');
    assert.ok(slides.length >= 2, `${where}: 미끄럼틀이 ${slides.length}개뿐`);
    all += slides.length;
    middle += slides.filter(s => s.lane === 1).length;
    rows.forEach((row, i) => {
      assert.ok([0, 1, 2].some(lane => open(row, lane)), `${where}: ${row.h}m에서 세 길이 모두 막힘`);
      assert.equal(new Set(row.blocked).size, row.blocked.length);
      assert.ok(row.h < def.goal - 3 && row.h > 5);
      for (const item of row.items) assert.ok(def.kinds.includes(item.kind));
      // 부딪쳐 미끄러져도 아랫줄에 닿지 않고, 옆으로 옮길 틈이 있다
      if (i) assert.ok(row.h - rows[i - 1].h > C.SLIP + C.HIT_UP && row.h - rows[i - 1].h > C.HIT_UP + C.HIT_SIDE, `${where}: 줄 사이가 좁음`);
      // 옆으로 다니는 것이 있어도 기다리면 지나갈 틈이 생긴다
      if (row.mover) {
        assert.ok(!row.slide);
        const way = [0, 1, 2].filter(lane => open(row, lane)).some(lane => {
          let gap = 0;
          for (let t = 0; t < row.mover.turn * 2; t += 0.05) { gap = Math.abs(moverX(row.mover, t) - lane) > C.HIT_X + 0.15 ? gap + 0.05 : 0; if (gap > 0.9) return true; }
          return false;
        });
        assert.ok(way, `${where}: ${row.h}m에서 지나갈 틈이 없음`);
      }
    });
    for (const s of slides) {
      assert.ok([0, 2].includes(s.side) && (s.lane === 1 || s.lane === s.side), where);
      assert.ok(s.top - s.end > 6 && s.end > 3);
      for (const row of rows) if (!open(row, s.side)) assert.ok(row.h === s.top || Math.abs(row.h - s.end) > C.HIT_UP, `${where}: 나오자마자 부딪침`);
      for (const other of slides) if (other !== s && other.side === s.side) assert.ok(other.top < s.end || other.end > s.top, `${where}: 미끄럼틀이 겹침`);
    }
    assert.equal(movers.length > 0 && !def.mover, false);
    assert.equal(ice.length, def.ice || 0);
    for (const band of ice) assert.ok(band.to < def.goal - 5 && band.from > 5);
  }
  assert.ok(middle / all > 0.35 && middle / all < 0.65, `${def.name}: 가운데 입구 ${middle}/${all}`);
});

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
// 미끄럼틀: 가운데든 옆이든 정해진 아래 지점까지 내려가 바깥쪽 길로 나온다. 게이지는 그대로다
each(stage => {
  for (const center of [true, false]) {
    let seed = 1;
    let g = create({ seed, stage });
    // 바로 옆길이 비어 있는 미끄럼틀로 시험한다
    const beside = s => (center ? 2 - s.side : 1);
    const fits = s => (s.lane === 1) === center && open(g.tree.rows.find(row => row.slide === s), beside(s));
    while (!g.tree.slides.some(fits)) g = create({ seed: ++seed, stage });
    const [a] = g.state.players;
    const s = g.tree.slides.find(fits);
    a.nextFall = Infinity;
    a.h = s.top; a.gauge = 0.5;
    a.lane = a.x = beside(s);
    g.side(0, s.lane - a.lane);
    run(g, 0.4, () => a.mode === 'slide');
    assert.equal(a.mode, 'slide');
    assert.equal(a.lane, s.lane);
    g.up(0, true); g.side(0, 1);
    run(g, 4, () => a.mode !== 'slide');
    assert.equal(a.mode, 'climb'); assert.ok(Math.abs(a.h - s.end) < 0.1); assert.equal(a.lane, s.side); assert.equal(a.x, s.side); assert.equal(a.gauge, 0.5);
  }
});
// 얼음: 손을 떼면 미끄러지고, 아랫줄 장애물은 뚫지 않는다
{
  const stage = STAGES.findIndex(def => def.ice);
  const g = create({ seed: 4, stage });
  const [a] = g.state.players;
  a.nextFall = Infinity;
  const band = g.tree.ice[1];
  a.h = band.to - 0.5;
  a.lane = a.x = 1;
  const from = a.h;
  run(g, 1);
  assert.ok(a.h < from - 0.3 && a.icy, '얼음에서 미끄러짐');
  run(g, 30);
  assert.ok(a.h >= 0 && a.mode === 'climb' && !a.icy && a.bumps === 0, '미끄러지다 멈춘다');
  g.up(0, true); const low = a.h; run(g, 0.5); assert.ok(a.h > low);
}
// 떨어지는 것: 먼저 느낌표로 알리고, 그동안 옆으로 비키면 맞지 않는다
for (const dodge of [true, false]) {
  const stage = STAGES.findIndex(def => def.fall);
  let hits = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = create({ seed, stage });
    const [a, b] = g.state.players;
    b.nextFall = Infinity;
    // 장애물에서 먼 자리에 가만히 둔다
    const at = g.tree.rows.findIndex((row, i) => row.h > 30 && g.tree.rows[i + 1].h - row.h > 3.4);
    a.h = b.h = (g.tree.rows[at].h + g.tree.rows[at + 1].h) / 2; a.lane = a.x = 1; a.nextFall = 0;
    run(g, 0.1);
    assert.equal(g.state.falls.length, 1); assert.equal(g.state.falls[0].lane, 1);
    a.nextFall = Infinity;
    run(g, 0.7);
    if (dodge) g.side(0, 1);
    run(g, 4);
    hits += a.bumps + b.bumps;
    assert.equal(g.state.falls.length, 0, '지나간 것은 사라진다');
  }
  assert.equal(hits, dodge ? 0 : 40);
}
// 부스터: 게이지가 차야 쓸 수 있고, 나는 동안 아무것에도 걸리지 않고, 막힌 곳에 내리지 않는다
each((stage, def) => {
  for (let seed = 1; seed <= 150; seed++) {
    const g = create({ seed, stage });
    const [a] = g.state.players;
    assert.equal(g.boost(0), false);
    a.h = 20 + (seed % (def.goal - 60)); a.lane = a.x = seed % 3; a.gauge = 1;
    const from = a.h;
    assert.equal(g.boost(0), true); assert.equal(a.gauge, 0);
    run(g, 8, () => a.mode !== 'fly');
    assert.equal(a.mode, 'climb'); assert.equal(a.bumps + a.slides, 0);
    assert.ok(a.h - from > 14 && a.h - from < 36, `${def.name} ${seed}: ${(a.h - from).toFixed(1)}m 날았다`);
    for (const row of g.tree.rows) if (!open(row, a.lane)) assert.ok(Math.abs(row.h - a.h) > C.HIT_SIDE, `${seed}: 장애물 위에 내림`);
    assert.equal(g.boost(0), false);
  }
});
// 꼭대기: 먼저 닿은 쪽이 이기고 그 뒤로는 움직이지 않는다
each((stage, def) => {
  const g = create({ seed: 2, stage });
  g.state.players[1].h = def.goal - 1; g.state.players[0].h = def.goal - 2;
  g.up(0, true); g.up(1, true); run(g, 5);
  assert.equal(g.state.winner, 1); assert.ok(g.state.players[0].h < def.goal);
  assert.equal(g.drain().filter(e => e.type === 'win').length, 1);
});
// 컴퓨터: 늘 끝까지 오르고, 실력이 좋을수록 빠르다. 단계가 올라갈수록 오래 걸리고 많이 부딪친다
const median = {};
each((stage, def) => {
  const line = (median[def.name] = {});
  for (const level of Object.keys(LEVELS)) {
    const times = [];
    let bumps = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = create({ seed, stage, brains: [level, null] });
      run(g, 300, () => g.state.winner !== null);
      assert.equal(g.state.winner, 0, `${def.name} ${level} ${seed}: 꼭대기에 못 닿음`);
      times.push(g.state.time);
      bumps += g.state.players[0].bumps;
    }
    line[level] = times.sort((a, b) => a - b)[30];
    line[`${level}Bumps`] = bumps / 60;
  }
  assert.ok(line.hard < line.normal - 4 && line.normal < line.easy - 4, `${def.name} ${JSON.stringify(line)}`);
  assert.ok(line.hard > 35 && line.easy < 130, `${def.name} ${JSON.stringify(line)}`);
});
const lines = Object.values(median);
for (let i = 1; i < lines.length; i++) for (const level of Object.keys(LEVELS)) assert.ok(lines[i][level] > lines[i - 1][level], `${i + 1}단계가 앞 단계보다 짧음 (${level})`);
assert.ok(lines[4].normalBumps > lines[0].normalBumps * 2, '마지막 나무가 첫 나무보다 훨씬 어렵다');
// 아이폰 홈 화면에서는 100vh가 보이는 높이보다 커서 아래 단추가 잘린다. 크기는 var(--vh)로 잰다
const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/--(vh|free): \d+vh;/g, '').replace('html, body { height: 100vh; }', '뿌리');
assert.match(css, /display-mode: fullscreen\) \{ 뿌리 \}/, '뿌리가 100vh라야 아이폰이 화면을 끝까지 늘린다');
assert.doesNotMatch(css, /\dvh/, '화면 높이를 vh로 재면 안 된다');
console.log('나무 오르기 시험 통과. 컴퓨터가 꼭대기에 닿는 시간(초):');
for (const [name, line] of Object.entries(median)) console.log(`  ${name}: ${Object.keys(LEVELS).map(k => `${k} ${line[k].toFixed(0)}`).join(', ')}`);
