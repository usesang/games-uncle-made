// 자동으로 조종하는 손으로 규칙과 난이도를 시험한다: node games/mega-sortie/tests/smoke.mjs [탈것] [--table]
// 탈것(tank, ship, jet)을 적으면 그것만 시험한다. 셋을 나란히 돌리면 빨리 끝난다
import assert from 'node:assert/strict';
import { create, CRAFT, FIELDS, BOSSES, LEVELS, RULE, DT } from '../sim.js';

// react 위험을 알아채는 거리, slip 딴청 부리는 비율, late 장치를 누르기까지 걸리는 시간
const HANDS = { slow: { dodge: 0.25, slip: 0.45, late: 2.6 }, normal: { dodge: 0.6, slip: 0.2, late: 1.2 }, fast: { dodge: 0.95, slip: 0.05, late: 0.5 } };
export function play(craft, level, hand, seed) {
  const sim = create({ craft, level, seed });
  const { state, player: p } = sim;
  const skill = HANDS[hand];
  let roll = (seed * 7919 + 13) % 233280;
  const chance = () => (roll = (roll * 9301 + 49297) % 233280) / 233280;
  const input = { x: 0, z: 0, fire: {}, hold: false };
  let think = 0;
  let waited = 0;
  let most = 0;
  let bossAt = 0;
  const marks = [];
  while (!state.over && state.time < 600) {
    think -= DT;
    if (think <= 0) {
      think = 0.3;
      const names = Object.keys(sim.arms());
      const idle = chance() < skill.slip;
      // 오른손 엄지는 하나뿐이다. 준비된 무기 가운데 하나만 누른다
      const ready = names.filter(n => n === 'laser' ? !p.hot : (p.cool[n] || 0) < 0.3);
      const pick = ready.includes('missile') ? 'missile' : ready.includes('laser') ? 'laser' : 'cannon';
      input.fire = idle ? {} : { [pick]: true };
      input.x = chance() * 2 - 1;
      input.z = (chance() * 2 - 1.2) * 0.7;
      if (chance() < skill.dodge) {
        let near = null;
        for (const b of state.bullets) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < 32 && (!near || d < near.d)) near = { d, x: b.x - p.x, vx: b.vx }; }
        for (const z of state.zones) { const d = Math.hypot(z.x - p.x, z.z - p.z); if (z.kind === 'circle' && d < 13) near = { d, x: z.x - p.x }; if (z.kind === 'lane') near = { d: 1, x: 0.1 }; }
        if (near) { input.x = near.x > 0 ? -1 : 1; if (Math.abs(p.x) > sim.spec.limit * 0.9) input.x = -Math.sign(p.x); }
      }
    }
    waited = p.open ? waited + DT : 0;
    input.hold = p.open && waited > skill.late;
    sim.step(input);
    for (const e of sim.drain()) { if (e.type === 'boss') bossAt = state.time; if (e.type === 'wave') marks.push(Math.round(state.time)); }
    most = Math.max(most, state.foes.length);
  }
  return { won: state.won, time: state.time, used: state.used, kills: state.kills, hp: p.hp / p.max, most, bossAt, marks, wave: state.wave };
}
const only = process.argv.slice(2).filter(a => CRAFT[a]);
const kinds = only.length ? only : Object.keys(CRAFT);
const mid = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

if (process.argv.includes('--table')) {
  const runs = 24;
  for (const craft of kinds) for (const level of Object.keys(LEVELS)) {
    const row = Object.keys(HANDS).map(hand => {
      const all = Array.from({ length: runs }, (_, i) => play(craft, level, hand, i + 1));
      const won = all.filter(r => r.won);
      return `${hand} 이김 ${Math.round(won.length / runs * 100)}% ${Math.round(mid((won.length ? won : all).map(r => r.time)))}초 변신 ${(all.reduce((s, r) => s + r.used, 0) / runs).toFixed(1)} 대장 ${Math.round(mid(all.map(r => r.bossAt)))}초`;
    });
    console.log(craft, LEVELS[level].name, '|', row.join(' | '));
  }
  process.exit(0);
}

const run = (sim, seconds, input) => { for (let t = 0; t < seconds; t += DT) sim.step(input); };
// 1. 방향 조절: 앞, 뒤, 왼쪽, 오른쪽
for (const craft of kinds) {
  for (const [x, z] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
    const sim = create({ craft, seed: 1 });
    run(sim, 0.9, { x, z });
    if (x) assert.ok(sim.player.x * x > 3, `${craft} 좌우`);
    if (z) assert.ok(sim.player.z * z > 3, `${craft} 앞뒤`);
  }
  const sim = create({ craft, seed: 1 });
  run(sim, 9, { x: 1, z: 0 });
  assert.ok(sim.player.x <= sim.spec.limit, '옆으로 나가지 않는다');
}
// 2. 무기의 가짓수: 탱크 1, 배 2, 전투기 3. 거대한 탱크에는 미사일이 생긴다
assert.deepEqual(Object.keys(CRAFT.tank.arms), ['cannon']);
assert.deepEqual(Object.keys(CRAFT.ship.arms), ['cannon', 'missile']);
assert.deepEqual(Object.keys(CRAFT.jet.arms), ['laser', 'cannon', 'missile']);
assert.ok(CRAFT.tank.giant.missile);
// 3. 업그레이드 장치: 위험할 때만 열리고, 꾹 눌러야 하고, 떼면 풀리고, 에너지가 있어야 다시 열린다
for (const craft of kinds) {
  const sim = create({ craft, seed: 3 });
  const p = sim.player;
  run(sim, 1.7, { hold: true });
  assert.equal(p.charge, 0, '멀쩡할 때는 눌러도 아무 일이 없다');
  p.mercy = 0;
  sim.hurt(p.max * 9);
  assert.ok(p.hp >= p.max * RULE.floor - 1, '장치가 열리는 순간에는 한 방에 지지 않는다');
  run(sim, 0.1, {});
  assert.ok(p.open, '위험하면 열린다');
  run(sim, RULE.hold * 0.6, { hold: true });
  assert.ok(p.charge > 0.5 && p.giant === 0);
  p.mercy = 0;
  const before = p.hp;
  sim.hurt(500);
  assert.equal(p.hp, before, '누르는 동안은 방어막');
  run(sim, 1, {});
  assert.equal(p.charge, 0, '떼면 풀린다');
  run(sim, RULE.hold + 0.1, { hold: true });
  assert.ok(p.giant > 0 && p.hp > before, '거대해지고 체력이 찬다');
  run(sim, 1.3, {});
  assert.ok(Math.abs(p.size - sim.spec.big) < 0.01, '다 커졌다');
  assert.ok(Object.keys(sim.arms()).length >= Object.keys(sim.spec.arms).length);
  run(sim, RULE.giant, {});
  assert.ok(p.giant === 0 && p.size < 1.3, '시간이 지나면 돌아온다');
  p.energy = 0; p.hp = p.max * 0.2;
  run(sim, 0.1, { hold: true });
  assert.ok(!p.open, '에너지가 없으면 열리지 않는다');
}
// 4. 대장: 부품을 부숴야 심장이 열리고, 심장을 부수면 이긴다
for (const craft of kinds) {
  const sim = create({ craft, seed: 5 });
  sim.state.phase = 'boss';
  sim.callBoss();
  sim.player.max = sim.player.hp = 1e9;
  run(sim, 7, {});
  const boss = sim.state.boss;
  assert.equal(boss.phase, 'guard');
  assert.ok(sim.targets().filter(t => t.part).every(t => !t.core), '심장은 아직 닫혀 있다');
  for (const q of boss.parts.filter(one => !one.core)) sim.strike(q, 1e9);
  assert.equal(boss.phase, 'open');
  assert.ok(sim.targets().some(t => t.core));
  sim.strike(boss.parts.find(q => q.core), 1e9);
  run(sim, 5, {});
  assert.ok(sim.state.won && sim.state.over);
}
// 5. 자료: 나오는 적과 대장이 모두 있다
for (const f of Object.values(FIELDS)) assert.ok(BOSSES[f.boss] && f.waves.length === 4);
// 6. 난이도: 쉬움은 느린 손도 이기고, 어려움은 쉬움보다 많이 진다
const rate = (craft, level, hand, n = 14) => Array.from({ length: n }, (_, i) => play(craft, level, hand, i + 1));
for (const craft of kinds) {
  const easy = rate(craft, 'easy', 'slow');
  const normal = rate(craft, 'normal', 'normal');
  const hard = rate(craft, 'hard', 'slow');
  const wins = list => list.filter(r => r.won).length / list.length;
  assert.ok(wins(easy) >= 0.85, `${craft} 쉬움 느린 손 ${wins(easy)}`);
  assert.ok(wins(normal) >= 0.6, `${craft} 보통 보통 손 ${wins(normal)}`);
  assert.ok(wins(hard) < wins(easy), `${craft} 어려움 ${wins(hard)}`);
  assert.ok(normal.reduce((s, r) => s + r.used, 0) / normal.length >= 0.8, `${craft} 변신을 거의 못 본다`);
  const long = mid(normal.map(r => r.time));
  assert.ok(long > 125 && long < 260, `${craft} 한 판 ${long}초`);
  assert.ok(Math.max(...normal.map(r => r.most)) <= 12);
}
console.log('시험을 모두 통과했습니다.');
