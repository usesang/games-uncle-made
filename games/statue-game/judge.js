// 판정 규칙. 화면과 카메라를 모르므로 노드에서도 돌아간다.

// body는 몸 전체, limb는 팔이나 다리 하나가 움직인 거리다. 단위는 어깨에서 엉덩이까지의 길이.
// 흔들림 값(score)은 이 기준에 대한 비율이라 1이 넘으면 움직인 것이다.
export const LEVELS = {
  easy: { label: "느슨하게", body: 0.18, limb: 0.45 },
  normal: { label: "보통", body: 0.11, limb: 0.3 },
  hard: { label: "엄격하게", body: 0.075, limb: 0.2 },
};

const CORE = [0, 11, 12, 23, 24, 25, 26];
const LIMBS = [[13, 15], [14, 16], [25, 27], [26, 28]];
const SEEN = 0.5;

/* ---------- 이름 ---------- */

// 받침이 있으면 "이"를 붙인다: 주안 → 주안이, 서아 → 서아, 주안이 → 주안이
export function callName(name) {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? `${name}이` : name;
}

export const callNames = (names) => names.map(callName).join(", ");

/* ---------- 움직임 ---------- */

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// 어깨에서 엉덩이까지의 길이. 가까이 와서 엉덩이가 안 보이면 어깨너비로 어림한다.
export function bodyScale(pts) {
  const [ls, rs, lh, rh] = [pts[11], pts[12], pts[23], pts[24]];
  const shoulder = ls[2] > SEEN && rs[2] > SEEN ? dist(ls, rs) * 1.2 : 0;
  const torso = ls[2] > SEEN && rs[2] > SEEN && lh[2] > SEEN && rh[2] > SEEN ? dist(mid(ls, rs), mid(lh, rh)) : 0;
  return Math.max(shoulder, torso);
}

const average = (samples) => samples[0].map((_, j) => {
  let x = 0, y = 0, v = 0;
  for (const s of samples) { x += s[j][0]; y += s[j][1]; v += s[j][2]; }
  return [x / samples.length, y / samples.length, v / samples.length];
});

// 두 자세의 차이를 잰다. 잴 만큼 보이지 않으면 null.
export function movement(from, to, scale) {
  if (!scale) return null;
  const moved = (j) => dist(from[j], to[j]) / scale;
  const visible = (j, min = SEEN) => from[j][2] > min && to[j][2] > min;
  const core = CORE.filter((j) => visible(j));
  if (core.length < 3) return null;
  let limb = 0;
  for (const [a, b] of LIMBS) if (visible(a, 0.6) && visible(b, 0.6)) limb = Math.max(limb, Math.min(moved(a), moved(b)));
  return { body: median(core.map(moved)), limb };
}

// 한 바퀴 보는 데 걸리는 시간에 맞춰 몇 장을 평균 낼지 정한다.
// 느린 기기에서 석 장을 기다리면 움직임을 잡기 전에 지켜보는 시간이 끝난다.
export const framesFor = (ms) => (ms < 220 ? 3 : ms < 450 ? 2 : 1);

// 아빠가 돌아본 동안 한 사람을 지켜본다.
// 처음 몇 장을 기준으로 잡고, 뒤의 몇 장을 평균 내어 기준에서 얼마나 벗어났는지 본다.
export class Watcher {
  constructor(level, n = 3) {
    this.level = level;
    this.n = n;
    this.reset();
    this.max = { score: 0, body: 0, limb: 0 };
  }

  reset() {
    this.base = null;
    this.first = [];
    this.recent = [];
    this.strikes = 0;
    this.score = 0;
    this.moved = false;
  }

  add(pts) {
    if (!this.base) {
      this.first.push(pts);
      if (this.first.length >= this.n) {
        this.base = average(this.first);
        this.scale = bodyScale(this.base);
      }
      return this;
    }
    this.recent.push(pts);
    while (this.recent.length > this.n) this.recent.shift();
    if (this.recent.length < this.n) return this;
    const m = movement(this.base, average(this.recent), this.scale);
    if (!m) return this;
    this.score = Math.max(m.body / this.level.body, m.limb / this.level.limb);
    if (this.score > this.max.score) this.max = { score: this.score, ...m };
    // 한 번 튄 값으로 탈락시키지 않는다
    this.strikes = this.score >= 1 ? this.strikes + 1 : 0;
    if (this.strikes >= 2) this.moved = true;
    return this;
  }
}

/* ---------- 기기 흔들림 ---------- */

// 사람을 뺀 배경이 통째로 밀렸는지 본다. gray는 밝기 배열, mask가 1인 곳은 사람이라 뺀다.
// 밀린 칸 수를 돌려준다. 알 수 없으면 0.
export function sceneShift(ref, cur, mask, w, h, reach = 3) {
  const sad = (dx, dy) => {
    let sum = 0, n = 0;
    for (let y = reach; y < h - reach; y += 1) for (let x = reach; x < w - reach; x += 1) {
      const i = y * w + x, k = (y + dy) * w + x + dx;
      if (mask[i] || mask[k]) continue;
      sum += Math.abs(ref[i] - cur[k]);
      n += 1;
    }
    return n > w * h * 0.15 ? sum / n : null;
  };
  const still = sad(0, 0);
  if (still === null || still < 1.5) return 0;
  let best = still, shift = 0;
  for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) {
    const s = sad(dx, dy);
    if (s !== null && s < best) { best = s; shift = Math.hypot(dx, dy); }
  }
  return best < still * 0.7 ? shift : 0;
}

/* ---------- 누구인지 ---------- */

// 옷 색 막대: 색상 12칸 × 진하기 2칸 + 무채색 밝기 4칸. 옆 칸에도 나눠 담아 조명 차이를 견딘다.
export function colorHist(rgba) {
  const h = new Float32Array(28);
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
    const sat = max ? c / max : 0;
    total += 1;
    const gray = Math.min(1, Math.max(0, (0.3 - sat) / 0.15));
    const dark = max < 45 ? 1 : 0;
    const neutral = Math.max(gray, dark);
    if (neutral > 0) {
      const p = Math.min(2.999, (max / 256) * 3), k = Math.floor(p), f = p - k;
      h[24 + k] += neutral * (1 - f);
      h[24 + Math.min(3, k + 1)] += neutral * f;
    }
    if (neutral < 1) {
      let hue = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
      hue *= 2;
      const k = Math.floor(hue) % 12, f = hue - Math.floor(hue), s = sat > 0.55 ? 12 : 0;
      h[s + k] += (1 - neutral) * (1 - f);
      h[s + ((k + 1) % 12)] += (1 - neutral) * f;
    }
  }
  if (total) for (let i = 0; i < 28; i += 1) h[i] /= total;
  return h;
}

export function histDiff(a, b) {
  if (!a || !b) return null;
  let same = 0;
  for (let i = 0; i < a.length; i += 1) same += Math.min(a[i], b[i]);
  return 1 - same;
}

const faceDist = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
};

// 생김새가 다른 정도. 0에 가까울수록 같은 사람. look = { face, top, bottom, build }
export function lookDiff(a, b) {
  const top = histDiff(a.top, b.top), bottom = histDiff(a.bottom, b.bottom);
  const cloth = top === null ? 0.5 : bottom === null ? top : top * 0.6 + bottom * 0.4;
  let d = cloth * 0.6;
  d += a.face && b.face ? Math.min(1, faceDist(a.face, b.face)) : 0.6;
  if (a.build && b.build) d += Math.min(0.25, Math.abs(Math.log(a.build / b.build)) * 0.6);
  return d;
}

// 사람(줄)마다 찾은 자리(칸)를 하나씩 짝지어 합이 가장 작은 것을 고른다.
// margin은 그 사람이 다른 자리였을 때와의 차이. 작으면 누구인지 확실하지 않다.
export function assign(cost, skip = 1.6) {
  const rows = cost.length, cols = rows ? cost[0].length : 0;
  const found = [];
  const used = new Array(cols).fill(false), pick = new Array(rows).fill(-1);
  const walk = (r, sum) => {
    if (r === rows) { found.push([sum, [...pick]]); return; }
    for (let c = 0; c < cols; c += 1) {
      if (used[c] || cost[r][c] === null || cost[r][c] >= skip) continue;
      used[c] = true; pick[r] = c;
      walk(r + 1, sum + cost[r][c]);
      used[c] = false;
    }
    pick[r] = -1;
    walk(r + 1, sum + skip);
  };
  walk(0, 0);
  found.sort((a, b) => a[0] - b[0]);
  const [total, best] = found[0];
  const margin = best.map((c, r) => {
    const other = found.find(([, p]) => p[r] !== c);
    return other ? other[0] - total : skip;
  });
  return { pick: best, margin };
}

/* ---------- 따라가기 ---------- */

const boxMid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
export const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h + b.w * b.h - w * h) : 0;
};

const SURE = 0.12;

// people: [{ look, track }], track = { box, at, sure }. dets: [{ box, look }]
// 앞 자리와 가까운지, 옷이 같은지로 누가 어디로 갔는지 정한다.
export function follow(people, dets, now) {
  const cost = people.map((p) => dets.map((d) => {
    let c = lookDiff(p.look, d.look) - 0.6 * (p.look.face && d.look.face ? 0 : 1);
    if (p.track) {
      const age = Math.min(3, (now - p.track.at) / 1000);
      const far = dist(boxMid(p.track.box), boxMid(d.box)) / Math.max(p.track.box.w * 1.5, d.box.w * 1.5);
      c += Math.min(1.2, far / (1 + age)) + Math.min(0.3, Math.abs(Math.log(d.box.h / p.track.box.h)) * 0.4);
    }
    return c;
  }));
  const { pick, margin } = assign(cost);
  people.forEach((p, i) => {
    if (pick[i] < 0) return;
    const d = dets[pick[i]];
    const crossed = dets.some((o) => o !== d && overlap(o.box, d.box) > 0.35);
    p.track = { box: d.box, at: now, sure: margin[i] >= SURE && !(crossed && margin[i] < SURE * 2), margin: margin[i] };
  });
  return pick;
}

// 등을 터치한 사람: 바로 앞에 가장 크게 보인 사람. 비슷하게 큰 사람이 또 있으면 null.
export function toucher(people, now, within = 2500) {
  const near = people.filter((p) => p.track && now - p.track.at < within)
    .map((p) => ({ p, size: p.track.box.w * p.track.box.h })).sort((a, b) => b.size - a.size);
  if (!near.length || !near[0].p.track.sure) return null;
  return near.length > 1 && near[1].size > near[0].size * 0.65 ? null : near[0].p;
}
