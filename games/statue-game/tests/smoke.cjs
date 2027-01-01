// 카메라 없이 판정 규칙을 시험한다: node games/statue-game/tests/smoke.cjs
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const jitter = (s) => (rand() + rand() + rand() - 1.5) * s;

// 어깨에서 엉덩이까지 100화소인 사람
const STAND = Array.from({ length: 33 }, () => [0, 0, 0.9]);
Object.assign(STAND, {
  0: [0, -45, 0.99], 11: [35, 0, 0.99], 12: [-35, 0, 0.99], 13: [45, 50, 0.9], 14: [-45, 50, 0.9], 15: [48, 95, 0.9], 16: [-48, 95, 0.9],
  23: [20, 100, 0.99], 24: [-20, 100, 0.99], 25: [22, 170, 0.95], 26: [-22, 170, 0.95], 27: [22, 240, 0.9], 28: [-22, 240, 0.9],
});
const person = (noise = 2, change = () => [0, 0]) => STAND.map(([x, y, v], j) => { const [dx, dy] = change(j); return [x + dx + jitter(noise), y + dy + jitter(noise), v]; });

(async () => {
  const J = await import(pathToFileURL(path.join(__dirname, "../judge.js")));
  const run = (level, change, { frames = 20, noise = 2 } = {}) => {
    const w = new J.Watcher(J.LEVELS[level]);
    for (let i = 0; i < 4; i += 1) w.add(person(noise));
    for (let i = 0; i < frames && !w.moved; i += 1) w.add(person(noise, (j) => change(j, i)));
    return w;
  };
  const still = () => [0, 0];
  const step = (d) => () => [d, 0];
  const arm = (d) => (j) => (j === 13 ? [0, -d * 0.6] : j === 15 ? [0, -d] : [0, 0]);

  // 이름
  assert.equal(J.callName("주안"), "주안이");
  assert.equal(J.callName("주안이"), "주안이");
  assert.equal(J.callName("서아"), "서아");
  assert.equal(J.callName("아빠"), "아빠");
  assert.equal(J.callName("Tom"), "Tom");
  assert.equal(J.callNames(["주안", "시안"]), "주안이, 시안이");

  // 가만히 있으면 어떤 기준에서도 탈락하지 않는다
  for (const level of ["easy", "normal", "hard"]) for (let i = 0; i < 200; i += 1) assert.equal(run(level, still).moved, false, `${level} 가만히`);
  // 걸음을 옮기거나 팔을 흔들면 탈락한다
  for (let i = 0; i < 50; i += 1) {
    assert.equal(run("normal", step(18)).moved, true, "옆으로 움직임");
    assert.equal(run("easy", step(30)).moved, true, "크게 움직임");
    assert.equal(run("normal", arm(70)).moved, true, "팔을 들어 올림");
    assert.equal(run("hard", step(12)).moved, true, "엄격하게");
    assert.equal(run("easy", step(8)).moved, false, "느슨하게는 조금 흔들려도 된다");
  }
  // 느린 기기에서는 적은 장으로 판정한다. 그래도 가만히 있는 사람은 탈락하지 않는다
  assert.deepEqual([60, 300, 800].map(J.framesFor), [3, 2, 1]);
  for (const n of [1, 2]) for (let i = 0; i < 200; i += 1) {
    const quiet = new J.Watcher(J.LEVELS.normal, n), busy = new J.Watcher(J.LEVELS.normal, n);
    for (let k = 0; k < n; k += 1) busy.add(person(2));
    for (let k = 0; k < 9; k += 1) quiet.add(person(2));
    for (let k = 0; k < n + 1; k += 1) busy.add(person(2, step(18)));
    assert.equal(quiet.moved, false, `${n}장으로 가만히`);
    assert.equal(busy.moved, true, `${n}장으로 움직임`);
  }
  // 한 장만 튄 값으로는 탈락하지 않는다
  for (let i = 0; i < 50; i += 1) assert.equal(run("normal", (j, k) => (k === 8 ? [28, 0] : [0, 0])).moved, false, "한 장 튐");
  // 멀리 있어 작게 보여도 같은 기준이 적용된다
  const far = (pts) => pts.map(([x, y, v]) => [x * 0.4, y * 0.4, v]);
  const w = new J.Watcher(J.LEVELS.normal);
  for (let i = 0; i < 4; i += 1) w.add(far(person(2)));
  for (let i = 0; i < 8; i += 1) w.add(far(person(2, step(18))));
  assert.equal(w.moved, true, "멀리서 움직임");
  // 몸이 거의 안 보이면 판정하지 않는다
  const hidden = person(0).map(([x, y]) => [x, y, 0.1]);
  assert.equal(J.movement(hidden, hidden, 100), null);

  // 기기 흔들림
  const W = 96, H = 54, world = Float32Array.from({ length: (W + 10) * (H + 10) }, () => rand() * 200), none = new Uint8Array(W * H);
  const shot = (dx, dy) => Float32Array.from({ length: W * H }, (_, i) => world[(Math.floor(i / W) + 5 + dy) * (W + 10) + (i % W) + 5 + dx] + jitter(4));
  assert.equal(J.sceneShift(shot(0, 0), shot(0, 0), none, W, H), 0);
  assert.ok(J.sceneShift(shot(0, 0), shot(2, 1), none, W, H) > 2);
  assert.equal(J.sceneShift(shot(0, 0), shot(2, 1), none.map(() => 1), W, H), 0, "배경이 안 보이면 모른다");

  // 옷 색으로 이름 맞추기 (다른 카메라처럼 밝기와 색이 조금 다르게)
  const cloth = (r, g, b, warm = 1) => { const d = []; for (let i = 0; i < 400; i += 1) { const l = 0.75 + rand() * 0.3; d.push(r * l * warm, g * l, b * l / warm, 255); } return J.colorHist(d); };
  const looks = [[200, 40, 40, 40, 60, 140], [40, 90, 200, 60, 60, 60], [235, 235, 230, 90, 120, 70], [240, 200, 50, 30, 30, 35]];
  const make = (l, warm) => ({ face: null, build: null, top: cloth(...l.slice(0, 3), warm), bottom: cloth(...l.slice(3), warm) });
  const photos = looks.map((l) => make(l, 1)), seen = [2, 0, 3, 1].map((i) => make(looks[i], 1.08));
  const named = J.assign(photos.map((p) => seen.map((s) => J.lookDiff(p, s))));
  assert.deepEqual(named.pick, [1, 3, 0, 2]);
  assert.ok(Math.min(...named.margin) > 0.12);
  // 사람이 덜 보이면 억지로 짝짓지 않는다
  assert.equal(J.assign([[0.2, 1.9], [1.8, 1.9]]).pick[1], -1);

  // 따라가기: 서로 엇갈려 지나가도 옷이 다르면 이름이 바뀌지 않는다
  const box = (x) => ({ x, y: 200, w: 120, h: 340 });
  const walk = (a, b) => {
    const people = [{ look: make(a), track: null }, { look: make(b), track: null }];
    people[0].track = { box: box(200), at: 0, sure: true }; people[1].track = { box: box(700), at: 0, sure: true };
    for (let i = 1; i <= 10; i += 1) J.follow(people, [{ box: box(200 + i * 50), look: make(a, 1.02) }, { box: box(700 - i * 50), look: make(b, 1.02) }], i * 350);
    return people;
  };
  const [p, q] = walk(looks[0], looks[1]);
  assert.equal(p.track.box.x, 700); assert.equal(q.track.box.x, 200); assert.ok(p.track.sure && q.track.sure);
  // 옷이 똑같은 두 사람이 겹치면 확실하지 않다고 본다
  const twins = [{ look: make(looks[0]), track: { box: box(400), at: 0, sure: true } }, { look: make(looks[0]), track: { box: box(440), at: 0, sure: true } }];
  J.follow(twins, [{ box: box(415), look: make(looks[0]) }, { box: box(425), look: make(looks[0]) }], 350);
  assert.equal(twins[0].track.sure, false);

  // 등을 터치한 사람
  const at = (w, h, sure = true) => ({ track: { box: { x: 0, y: 0, w, h }, at: 1000, sure } });
  const big = at(500, 700), little = at(120, 300);
  assert.equal(J.toucher([little, big], 1500), big);
  assert.equal(J.toucher([big, at(480, 690)], 1500), null, "둘 다 가까우면 묻는다");
  assert.equal(J.toucher([big], 9000), null, "한참 안 보였으면 묻는다");

  // 인식 프로그램(MediaPipe)은 사용 통계를 구글로 보내려 한다. 페이지가 다른 주소로 나가는 길을 막고 있는지 본다.
  const html = require("node:fs").readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /connect-src 'self' blob: data:;/);
  assert.doesNotMatch(policy, /https?:|\*/, "다른 주소를 허락하면 안 된다");
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"), "프로그램보다 먼저 막아야 한다");

  // 아이폰 홈 화면에서는 100vh가 실제로 보이는 높이보다 커서, 화면 높이로 쓰면 아래 버튼이 잘린다
  const css = require("node:fs").readFileSync(path.join(__dirname, "../style.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace("html, body { height: 100vh; }", "뿌리");
  assert.match(css, /display-mode: fullscreen\) \{ 뿌리 \}/, "뿌리가 100vh라야 아이폰이 화면을 끝까지 늘린다");
  assert.doesNotMatch(css, /height:\s*100vh/, "안쪽 요소의 높이를 100vh로 두면 안 된다");

  console.log("판정 규칙 시험 통과");
})().catch((e) => { console.error(e); process.exit(1); });
