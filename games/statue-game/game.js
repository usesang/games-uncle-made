import { LEVELS, Watcher, assign, callName, callNames, follow, framesFor, histDiff, lookDiff, sceneShift, toucher } from "./judge.js";
import { Camera, SCENE_H, SCENE_W, clothes, face, findPeople, grayScene, loadVision, look, peopleMask, pose, zoom } from "./vision.js";
import { hasVoice, hush, say, sound, wakeSound } from "./voice.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const COLORS = ["#1f8f86", "#2f6fd0", "#d0662b", "#8d4bb8"];
const MOST = 4;
const GRACE = 700; // 아빠가 돌아본 뒤 멈출 틈
const WATCH = 3000; // 지켜보는 시간
const WATCH_MOST = 6500; // 느린 기기에서 늘릴 수 있는 한도

const camera = new Camera($("video"));
// 사람 = { name, color, photo(얼굴 그림), first(뒤 카메라로 본 모습), look(앞 카메라로 본 모습), track, out }
let people = [];
let screen = "intro";
let phase = "idle"; // back: 등을 보임, watch: 돌아봄, idle: 그 밖
let phaseAt = 0;
let run = 0; // 바뀌면 돌고 있던 차례가 스스로 멈춘다
let round = 0;
let record = [];
let speed = { find: 0, pose: 0, cycle: 0 };
let level = localStorage.getItem("statue-level") || "normal";
let numbers = localStorage.getItem("statue-numbers") !== "off";
if (!LEVELS[level]) level = "normal";

/* ---------- 화면 ---------- */

function show(name) {
  screen = name;
  for (const id of ["intro", "register", "lineup", "play", "result"]) $(id).hidden = id !== name;
  document.body.className = name;
  $("video").classList.toggle("mirror", camera.side === "front");
  $("pause").hidden = name !== "play" && name !== "lineup";
  paintEdge();
}

// 아이폰 홈 화면에서 막 열리면 화면이 상태 표시줄만큼 짧아 맨 아래에 그릴 수 없는 띠가 잠깐 남는다 (style.css의 뿌리 높이 참고).
// 띠의 높이를 재어 아래 여백을 겹쳐 두지 않게 한다.
function measureBand() {
  const gap = window.screen.height - innerHeight;
  const short = navigator.standalone && upright() && Math.abs(window.screen.width - innerWidth) < 2 && gap > 0 && gap <= 100 && parseFloat(getComputedStyle($("intro")).paddingTop) > 12;
  document.documentElement.style.setProperty("--band", `${short ? gap : 0}px`);
}
addEventListener("resize", measureBand);

// 띠를 바로 위와 같은 색으로 맞춘다.
function paintEdge() {
  const color = screen === "play" ? ($("play").classList.contains("turned") ? "#d8392b" : "#2fa866") : screen === "register" && upright() ? "#f3dfb5" : "#173d43";
  document.documentElement.style.background = color;
  document.querySelector("meta[name=theme-color]").content = color;
}

// 세로로도 가로로도 놀 수 있다. 도중에 돌리면 카메라 화면의 자리가 모두 바뀌니 다시 찾는다.
const upright = () => matchMedia("(orientation: portrait)").matches;
let turning = 0;
matchMedia("(orientation: portrait)").addEventListener("change", () => {
  paintEdge();
  clearTimeout(turning);
  turning = setTimeout(() => {
    if (screen === "play" && $("menu").hidden) pause(true);
    if (screen === "lineup" && $("menu").hidden && $("place").hidden) openLineup(false).catch(fail);
  }, 400);
});

// 그림만 돌려 놓고 판정과 터치는 쉬게 할 때는 idle에 turned를 따로 준다
function setPhase(next, turned = next === "watch") {
  phase = next;
  phaseAt = performance.now();
  $("play").classList.toggle("turned", turned);
  $("backArt").hidden = turned;
  $("turnArt").hidden = !turned;
  paintEdge();
}

const line = (text) => { $("line").textContent = text; };

// 말과 같은 글을 화면에도 크게 보여 준다
const tell = (text, options) => { line(text); return say(text, options); };

function drawLevels(box) {
  box.replaceChildren("판정", ...Object.entries(LEVELS).map(([key, l]) => {
    const b = document.createElement("button");
    b.textContent = l.label;
    b.setAttribute("aria-pressed", String(key === level));
    b.onclick = () => { level = key; localStorage.setItem("statue-level", key); drawLevels($("levels")); drawLevels($("menuLevels")); };
    return b;
  }));
}

function avatar(p) {
  const c = document.createElement("canvas");
  c.width = c.height = 84;
  c.getContext("2d").drawImage(p.photo, 0, 0, 84, 84);
  return c;
}

function drawCards() {
  $("cards").replaceChildren(...people.filter((p) => p.playing).map((p) => {
    const b = document.createElement("button");
    b.className = `card${p.out ? " out" : p.lost ? " lost" : ""}`;
    b.append(avatar(p), p.out ? "탈락" : p.name);
    b.setAttribute("aria-label", p.out ? `${p.name} 탈락. 누르면 되살리기` : p.name);
    b.onclick = () => revive(p);
    return b;
  }));
}

async function choose(title, options) {
  $("askTitle").textContent = title;
  return new Promise((resolve) => {
    $("askButtons").replaceChildren(...options.map(([label, value]) => {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = label;
      b.onclick = () => { $("ask").hidden = true; resolve(value); };
      return b;
    }));
    $("ask").hidden = false;
  });
}

let lock = null;
async function stayAwake() {
  try { lock = await navigator.wakeLock?.request("screen"); } catch { lock = null; }
}

/* ---------- 시작 ---------- */

function fail(e) {
  console.error(e);
  const why = e?.name === "NotAllowedError" ? "카메라를 쓸 수 있게 허락해 주세요. 막아 두었다면 브라우저 설정에서 이 사이트의 카메라를 켜야 해요."
    : e?.name === "NotFoundError" ? "카메라를 찾지 못했어요."
      : e?.name === "NotReadableError" ? "다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 해 주세요."
        : `문제가 생겼어요. 인터넷 연결을 확인하고 다시 해 주세요. (${e?.message ?? e})`;
  run += 1;
  hush();
  camera.close();
  $("error").textContent = why;
  $("error").hidden = false;
  $("begin").disabled = false;
  $("loading").hidden = true;
  show("intro");
}

$("begin").onclick = async () => {
  wakeSound();
  $("begin").disabled = true;
  $("error").hidden = true;
  $("loading").hidden = false;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("이 브라우저에서는 카메라를 쓸 수 없음");
    await camera.open("back");
    await loadVision((p, text) => { $("progress").style.width = `${Math.round(p * 100)}%`; $("loadingText").textContent = `${text} (${Math.round(p * 100)}%)`; });
    $("loading").hidden = true;
    $("begin").disabled = false;
    await openRegister();
  } catch (e) { fail(e); }
};

/* ---------- 사람 등록 ---------- */

const hint = (text) => { $("registerHint").textContent = text; };

async function openRegister() {
  run += 1;
  people = [];
  record = [];
  drawPeople();
  await camera.open("back");
  show("register");
  hint("머리부터 발까지 보이게 한 명씩 찍어요");
  stayAwake();
}

function drawPeople() {
  $("people").replaceChildren(...people.map((p) => {
    const d = document.createElement("div"), s = document.createElement("span"), b = document.createElement("button");
    d.className = "person";
    s.textContent = p.name;
    b.textContent = "✕";
    b.setAttribute("aria-label", `${p.name} 지우기`);
    b.onclick = () => { people = people.filter((o) => o !== p); drawPeople(); };
    d.append(avatar(p), s, b);
    return d;
  }));
  $("registered").disabled = !people.length;
  $("snap").disabled = people.length >= MOST;
}

$("name").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) $("name").blur(); });

$("snap").onclick = async () => {
  const name = $("name").value.trim();
  if (!name) { hint("이름을 먼저 써 주세요"); $("name").focus(); return; }
  if (people.some((p) => p.name === name)) { hint("같은 이름이 있어요. 다르게 써 주세요"); return; }
  wakeSound();
  $("name").blur();
  $("snap").disabled = true;
  try {
    // 눈을 감거나 흔들린 장이 있을 수 있어 석 장까지 본다
    let best = null;
    for (let i = 0; i < 3; i += 1) {
      const frame = camera.grab(), box = frame && findPeople(frame)[0];
      if (box) {
        const l = await look(frame, box);
        if (!best || (l.face && !best.face)) best = { ...l, photo: portrait(frame, box, l.faceBox) };
        if (l.face && i > 0) break;
      }
      await wait(150);
    }
    if (!best) { hint("사람이 안 보여요. 머리부터 발까지 보이게 다시 찍어 주세요"); return; }
    sound.snap();
    const free = COLORS.find((c) => !people.some((p) => p.color === c));
    people.push({ name, color: free, photo: best.photo, first: best, look: null, track: null, out: false });
    $("name").value = "";
    hint(best.face ? `${callName(name)} 찍었어요!` : `${callName(name)} 찍었어요. 얼굴이 작거나 어두워서 옷 색으로 알아볼게요`);
    await wait(250);
    say(`${callName(name)}!`);
  } catch (e) { fail(e); } finally { drawPeople(); $("people").scrollTop = $("people").scrollHeight; }
};

function portrait(frame, box, f) {
  const c = document.createElement("canvas");
  c.width = c.height = 84;
  const s = f ? f.w * 1.7 : Math.min(box.w, box.h * 0.3);
  const x = f ? f.x + f.w / 2 - s / 2 : box.x + box.w / 2 - s / 2, y = f ? f.y + f.h / 2 - s / 2 : box.y;
  c.getContext("2d").drawImage(frame, x, y, s, s, 0, 0, 84, 84);
  return c;
}

$("registered").onclick = () => { wakeSound(); openLineup(true).catch(fail); };

/* ---------- 출발선에서 이름 확인 ---------- */

async function openLineup(ask) {
  const me = ++run;
  hush();
  setPhase("idle");
  people.forEach((p) => Object.assign(p, { out: false, lost: false, track: null, look: null, seen: null, playing: true }));
  await camera.open("front");
  show("lineup");
  $("tags").replaceChildren();
  $("go").hidden = true;
  $("place").hidden = !ask;
  $("lineupText").hidden = ask;
  if (!ask) recognize(me).catch(fail);
}

$("placed").onclick = () => {
  wakeSound();
  $("place").hidden = true;
  $("lineupText").hidden = false;
  recognize(run).catch(fail);
};

let hurry = false;
$("go").onclick = () => { hurry = true; };

function find(frame) {
  const t = performance.now(), boxes = findPeople(frame);
  speed.find = speed.find ? speed.find * 0.8 + (performance.now() - t) * 0.2 : performance.now() - t;
  return boxes;
}

// 뒤 카메라로 찍은 모습과 견주어 이름을 붙인다. 세 번 이어서 같으면 정해진 것으로 본다.
async function recognize(me) {
  let same = 0, last = "";
  $("lineupText").textContent = "출발선에 나란히 서 주세요. 누구인지 보고 있어요";
  say("출발선에 나란히 서 주세요");
  while (me === run) {
    const frame = camera.grab();
    if (!frame) { await wait(200); continue; }
    const boxes = find(frame), looks = [];
    for (const b of boxes) { looks.push(await look(frame, b)); if (me !== run) return; }
    if (boxes.length) {
      const { pick } = assign(people.map((p) => looks.map((l) => lookDiff(p.first, l))), 2.2);
      people.forEach((p, i) => {
        const k = pick[i];
        p.track = k < 0 ? null : { box: boxes[k], at: performance.now(), sure: true };
        if (k >= 0) p.seen = looks[k];
      });
      const order = people.filter((p) => p.track).sort((a, b) => a.track.box.x - b.track.box.x).map((p) => p.name).join();
      same = order === last ? same + 1 : 0;
      last = order;
    } else { people.forEach((p) => { p.track = null; }); same = 0; }
    drawTags(frame, me);
    const missing = people.filter((p) => !p.track);
    $("lineupText").textContent = missing.length ? `${callNames(missing.map((p) => p.name))} 안 보여요${upright() && people.length > 1 ? ". 더 붙어 서거나 휴대폰을 가로로 눕혀 주세요" : ""}` : "누구인지 보고 있어요";
    $("go").hidden = missing.length === people.length;
    if (same >= 2 && !missing.length) break;
    if (hurry && missing.length < people.length) { people.forEach((p) => { p.playing = Boolean(p.track); }); break; }
    await wait(120);
  }
  if (me === run) await countdown(me);
}

// 정해진 모습을 앞 카메라 기준으로 기억하고, 셋을 세는 동안 계속 따라간다
async function countdown(me) {
  hurry = false;
  const playing = people.filter((p) => p.playing);
  playing.forEach((p) => { p.look = { face: p.seen?.face ?? p.first.face, top: p.seen.top, bottom: p.seen.bottom, build: null }; });
  $("go").hidden = false;
  say(`${callNames(playing.map((p) => p.name))}! 이름이 틀리면 화면을 눌러 주세요. 곧 시작해요.`);
  let left = 10, tick = performance.now();
  while (me === run && left > 0) {
    const frame = camera.grab();
    if (frame) { track(frame); drawTags(frame, me); }
    const missing = playing.filter((p) => performance.now() - p.track.at > 1500);
    if (hurry) { left = Math.min(left, 3); hurry = false; }
    if (missing.length) { $("lineupText").textContent = `${callNames(missing.map((p) => p.name))} 안 보여요. 기다릴게요`; tick = performance.now(); } else {
      if (performance.now() - tick >= 1000) { left -= 1; tick = performance.now(); if (left <= 3 && left > 0) sound.tick(); }
      $("lineupText").textContent = `${Math.max(1, left)}초 뒤에 시작해요. 이름이 틀리면 눌러 주세요`;
    }
    await wait(80);
  }
  if (me === run) startPlay(true).catch(fail);
}

// 비친 화면은 거울처럼 뒤집혀 있어 자리도 뒤집는다
function drawTags(frame, me) {
  const k = Math.min(innerWidth / frame.width, innerHeight / frame.height), ox = (innerWidth - frame.width * k) / 2, oy = (innerHeight - frame.height * k) / 2;
  const box = $("tags");
  for (const p of people) {
    let t = [...box.children].find((c) => c.person === p);
    if (!p.track) { t?.remove(); continue; }
    if (!t) {
      t = document.createElement("button");
      t.person = p;
      t.className = "tag";
      t.style.setProperty("--c", p.color);
      t.append(Object.assign(document.createElement("b"), { textContent: p.name }));
      t.onclick = () => rename(p, me);
      box.append(t);
    }
    const b = p.track.box;
    Object.assign(t.style, { left: `${ox + (frame.width - b.x - b.w) * k}px`, top: `${oy + b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px` });
  }
}

async function rename(p, me) {
  if (me !== run || people.length < 2) return;
  const mine = ++run;
  hush();
  const other = await choose("이 사람은 누구인가요?", people.map((o) => [o.name, o]));
  if (mine !== run) return;
  if (other !== p) {
    [p.track, other.track] = [other.track, p.track];
    [p.seen, other.seen] = [other.seen, p.seen];
  }
  people.forEach((o) => { o.playing = Boolean(o.track && o.seen); });
  $("tags").replaceChildren();
  countdown(mine).catch(fail);
}

/* ---------- 놀이 ---------- */

const active = () => people.filter((p) => p.playing && !p.out);

// 탈락한 사람도 계속 따라가야 남은 사람과 헷갈리지 않는다
function track(frame) {
  const boxes = find(frame), dets = boxes.map((box) => ({ box, look: clothes(frame, box) }));
  const group = people.filter((p) => p.playing);
  const pick = follow(group, dets, performance.now());
  return { boxes, seen: new Set(group.filter((_, i) => pick[i] >= 0)) };
}

// 헷갈리는 사람이 있으면 얼굴까지 본다
async function makeSure(frame, boxes) {
  const group = people.filter((p) => p.playing);
  if (!boxes.length || group.every((p) => p.track?.sure)) return;
  const looks = [];
  for (const b of boxes) looks.push({ ...clothes(frame, b), face: (await face(frame, b))?.vector ?? null });
  const { pick, margin } = assign(group.map((p) => looks.map((l) => lookDiff(p.look, l))), 1.5);
  group.forEach((p, i) => {
    if (pick[i] < 0) { if (p.track) p.track.sure = false; return; }
    p.track = { box: boxes[pick[i]], at: performance.now(), sure: margin[i] > 0.1, margin: margin[i] };
  });
}

async function startPlay(fresh) {
  const me = ++run;
  hush();
  if (fresh) { round = 0; record = []; people.forEach((p) => { p.out = false; p.lost = false; }); }
  show("play");
  drawNumbers();
  drawCards();
  setPhase("idle");
  line("");
  if (fresh) { await tell("아빠 등을 터치하면 이겨요. 시작!"); if (me !== run) return; }
  while (me === run) {
    round += 1;
    setPhase("back");
    sound.back();
    line("살금살금…");
    const moving = creep(me);
    await wait(500 + Math.random() * 1300);
    if (me !== run) return;
    await tell("무궁화 꽃이 피었습니다!", { rate: 0.65 + Math.random() * 0.9 });
    if (me !== run) return;
    setPhase("watch");
    await moving;
    if (me !== run) return;
    await watch(me);
    if (me !== run) return;
    if (!active().length) { finish(null); return; }
  }
}

// 아빠가 등을 보이는 동안에는 가볍게 자리만 따라간다
async function creep(me) {
  while (me === run && phase === "back") {
    const frame = camera.grab();
    if (frame) track(frame);
    await wait(Math.max(120, speed.find));
  }
}

async function watch(me) {
  const turned = phaseAt;
  sound.turn();
  line("멈춰!");
  let frame = camera.grab();
  if (!frame) return;
  let { boxes, seen } = track(frame);
  await makeSure(frame, boxes);
  await wait(Math.max(0, turned + GRACE - performance.now()));
  if (me !== run) return;

  // 멈춘 자리를 새로 잡는다
  frame = camera.grab();
  const again = track(frame);
  again.boxes.length && ({ boxes, seen } = again);
  const rows = active().map((p) => ({ p, lost: !seen.has(p), crop: p.track && zoom(p.track.box), box: p.track?.box, eye: new Watcher(LEVELS[level]), miss: 0, gone: false }));
  const ref = { gray: grayScene(frame), mask: peopleMask(frame, people.filter((p) => p.track).map((p) => p.track.box)) };
  const from = performance.now();
  let caught = 0, shakes = 0, turns = 0, spent = 0, count = 0;
  const watching = rows.filter((r) => !r.lost);
  while (me === run && watching.length) {
    const cycle = performance.now(), frames = framesFor(speed.cycle || speed.pose * watching.length);
    frame = camera.grab();
    if (sceneShift(ref.gray, grayScene(frame), ref.mask, SCENE_W, SCENE_H) >= 1) {
      shakes += 1;
      ref.gray = grayScene(frame);
      watching.forEach((r) => r.eye.reset());
      if (shakes > 12) break;
    }
    for (const r of watching) {
      if (r.eye.moved) continue;
      r.eye.n = frames;
      const t = performance.now(), pts = pose(frame, r.crop);
      spent += performance.now() - t; count += 1;
      if (pts && inside(pts, r.box)) { r.eye.add(pts); r.miss = 0; } else if ((r.miss += 1) >= 3) { r.gone = left(frame, r); r.miss = 0; if (r.gone) r.eye.moved = true; }
    }
    turns += 1;
    drawNumbers(rows);
    if (!caught && watching.some((r) => r.eye.moved)) caught = performance.now();
    const now = performance.now();
    speed.cycle = speed.cycle ? speed.cycle * 0.6 + Math.max(50, now - cycle) * 0.4 : now - cycle;
    // 막 움직인 듯한 사람이 있으면 한 번 더 보고 끝낸다
    const doubt = watching.some((r) => r.eye.strikes > 0);
    if (caught ? now - caught > 450 : now - from > WATCH_MOST || (now - from > WATCH && turns >= 7 && !doubt)) break;
    // 영상보다 빨리 돌면 같은 장을 또 보게 된다
    await wait(Math.max(5, 50 - (now - cycle)));
  }
  if (me !== run) return;
  if (count) speed.pose = spent / count;

  const moved = watching.filter((r) => r.eye.moved);
  if (moved.some((r) => !r.p.track.sure)) await makeSure(frame, find(frame));
  if (me !== run) return;
  const out = moved.filter((r) => r.p.track?.sure), unsure = moved.filter((r) => !r.p.track?.sure), lost = rows.filter((r) => r.lost);
  record.push(...rows.map((r) => ({ round, name: r.p.name, score: r.eye.max.score, note: out.includes(r) ? (r.gone ? "탈락 (자리 옮김)" : "탈락") : unsure.includes(r) ? "누구인지 몰라 봐줌" : r.lost ? "안 보임" : "통과", turns, shakes })));
  rows.forEach((r) => { r.p.lost = r.lost; });
  out.forEach((r) => { r.p.out = true; });
  drawCards();
  if (out.length) { sound.out(); await wait(250); if (me === run) await tell(`${callNames(out.map((r) => r.p.name))} 움직였다!`, { rate: 1.05 }); } else if (unsure.length) await tell("누가 움직였는데! 이번만 봐줄게!");
  if (me === run && lost.length && active().length) await tell(`${callNames(lost.map((r) => r.p.name))} 안 보여!`);
  if (me === run) await wait(350);
}

// 확대 창에 옆 사람이 잡힌 것은 버린다
function inside(pts, b) {
  const x = (pts[11][0] + pts[12][0]) / 2;
  return x > b.x - b.w * 0.25 && x < b.x + b.w * 1.25;
}

// 자세가 안 잡히면 자리를 옮겼는지 본다
function left(frame, r) {
  const old = r.box, mine = find(frame).map((b) => ({ b, d: histDiff(r.p.look.top, clothes(frame, b).top) })).sort((a, b) => a.d - b.d)[0];
  return Boolean(mine && mine.d < 0.5 && Math.abs(mine.b.x + mine.b.w / 2 - old.x - old.w / 2) > old.w * 0.45);
}

const HEAD = ["차례", "이름", "흔들림", "판정", "본 횟수"];
function drawNumbers(rows = []) {
  if (!numbers) { $("numbers").replaceChildren(); return; }
  const entry = (a, b, over) => { const d = document.createElement("div"); d.append(Object.assign(document.createElement("span"), { textContent: a }), Object.assign(document.createElement("span"), { textContent: b })); d.className = over ? "over" : ""; return d; };
  $("numbers").replaceChildren(
    ...rows.map((r) => entry(r.p.name, r.lost ? "안 보임" : `${Math.round(r.eye.score * 100)}${r.p.track?.sure ? "" : " ?"}`, r.eye.moved)),
    entry("찾기", `${Math.round(speed.find)}ms`), entry("자세", speed.pose ? `${Math.round(speed.pose)}ms` : "-"),
  );
}

/* ---------- 등 터치 ---------- */

$("touch").addEventListener("pointerdown", async (e) => {
  e.preventDefault();
  if (screen !== "play" || phase === "idle") return;
  const now = performance.now();
  // 판정하느라 늦게 전해진 터치는 누른 순간의 아빠를 기준으로 본다
  const safe = phase === "back" || (phase === "watch" && e.timeStamp < phaseAt);
  const names = active(), who = toucher(people.filter((p) => p.playing), now);
  // 탈락한 사람이 누른 것은 세지 않는다
  if (!names.length || who?.out) return;
  const me = ++run;
  hush();
  // 아이들은 여러 번 누르니 결과를 말하는 동안에는 터치를 받지 않는다
  setPhase("idle", !safe);
  const p = names.length === 1 ? names[0] : who ?? await choose(safe ? "누가 터치했나요?" : "아빠가 보고 있었어요! 누가 터치했나요?", names.map((o) => [o.name, o]));
  if (me !== run) return;
  record.push({ round, name: p.name, score: 0, note: safe ? "등 터치 성공" : "보고 있을 때 터치", turns: 0, shakes: 0 });
  if (safe) { finish(p); return; }
  p.out = true;
  drawCards();
  sound.out();
  await tell(`${callName(p.name)} 들켰다!`);
  if (me !== run) return;
  if (active().length) startPlay(false).catch(fail); else finish(null);
});

async function revive(p) {
  if (!p.out || screen !== "play") return;
  p.out = false;
  record.push({ round, name: p.name, score: 0, note: "되살림", turns: 0, shakes: 0 });
  drawCards();
}

/* ---------- 끝 ---------- */

async function finish(winner) {
  const me = ++run;
  setPhase("idle", !winner);
  if (winner) { sound.win(); await wait(300); await tell(`${callName(winner.name)} 성공!`, { rate: 1.05, pitch: 1.15 }); } else { sound.lose(); await wait(300); await tell("아빠가 이겼다!", { rate: 1.05 }); }
  await wait(900);
  if (me !== run) return;
  $("resultTitle").textContent = winner ? `${callName(winner.name)} 성공!` : "아빠가 이겼다!";
  const table = document.createElement("table");
  const row = (cells, tag) => { const r = document.createElement("tr"); cells.forEach((c) => r.append(Object.assign(document.createElement(tag), { textContent: c }))); return r; };
  table.append(row(HEAD, "th"), ...record.map((r) => row([r.round, r.name, r.turns ? Math.round(r.score * 100) : "-", r.note + (r.shakes ? " (기기 흔들림)" : ""), r.turns || "-"], "td")));
  const note = document.createElement("p");
  note.className = "small";
  note.textContent = `판정 ${LEVELS[level].label}, 사람 찾기 ${Math.round(speed.find)}ms, 자세 ${Math.round(speed.pose)}ms, 카메라 ${camera.canvas.width}×${camera.canvas.height}, 한국어 음성 ${hasVoice() ? "있음" : "없음"}`;
  $("record").replaceChildren(table, note);
  setPhase("idle");
  show("result");
}

$("again").onclick = () => { wakeSound(); openLineup(false).catch(fail); };
$("fresh").onclick = () => { wakeSound(); openRegister().catch(fail); };

/* ---------- 멈춤 ---------- */

function pause(quiet) {
  if (screen !== "play" && screen !== "lineup") return;
  run += 1;
  hush();
  $("ask").hidden = true;
  setPhase("idle");
  line("");
  $("resume").hidden = screen !== "play";
  $("menu").hidden = false;
  if (!quiet) sound.tick();
}

$("pause").onclick = () => pause();
$("resume").onclick = async () => {
  wakeSound();
  $("menu").hidden = true;
  try {
    await camera.open("front");
    const frame = camera.grab();
    // 쉬는 동안 자리를 옮겼을 수 있어 생김새로 다시 찾는다
    people.forEach((p) => { if (p.track) p.track.sure = false; });
    if (frame) await makeSure(frame, find(frame));
    startPlay(false).catch(fail);
  } catch (e) { fail(e); }
};
$("relineup").onclick = () => { wakeSound(); $("menu").hidden = true; openLineup(false).catch(fail); };
$("menuFresh").onclick = () => { wakeSound(); $("menu").hidden = true; openRegister().catch(fail); };
$("toggleNumbers").onclick = () => { numbers = !numbers; localStorage.setItem("statue-numbers", numbers ? "on" : "off"); $("toggleNumbers").textContent = numbers ? "숫자 숨기기" : "숫자 보기"; drawNumbers(); };
$("toggleNumbers").textContent = numbers ? "숫자 숨기기" : "숫자 보기";

document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if ($("menu").hidden) pause(true); return; }
  if (lock) stayAwake();
  // 전화를 받거나 다른 앱에 다녀오면 카메라가 꺼져 있을 수 있다
  if (screen === "register" && !camera.live) { camera.side = null; camera.open("back").catch(fail); }
});
addEventListener("pagehide", () => { hush(); camera.close(); });
document.addEventListener("gesturestart", (e) => e.preventDefault());

drawLevels($("levels"));
drawLevels($("menuLevels"));
measureBand();
show("intro");
