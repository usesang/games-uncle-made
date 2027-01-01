// 「초거대 출격」 배경 음악을 만든다. 외부 음원 없이 노드와 FFmpeg만 쓴다.
//
//   node tools/make_mega_sortie_bgm.mjs --ffmpeg C:/path/to/ffmpeg.exe
//
// 결과: games/mega-sortie/assets/audio/ 아래 일곱 파일 (끝과 처음이 이어진다)
//   hangar            고르는 화면
//   city, sea, sky    전장마다 한 곡
//   *-giant           거대해졌을 때 위에 겹치는 층. 본 곡과 길이와 박이 같다
// 하나만 다시 만들려면 --only city-giant 처럼 이름을 적는다.
// 북, 금관, 현, 합창 소리는 모두 아래에서 계산해 만들고 가락도 이 게임을 위해 새로 지었다.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const SONGS = {
  hangar: { bpm: 84, chords: 'Dm Bb Gm A Dm F Bb A', level: 0.1 },
  city: { bpm: 132, chords: 'Dm Dm Bb C Dm Dm Gm A Bb C Dm Dm Gm Bb A A', level: 0.145 },
  sea: { bpm: 120, chords: 'Cm Ab Fm G Cm Eb Bb G Ab Bb Cm Cm Fm Ab G G', level: 0.135 },
  sky: { bpm: 144, chords: 'Em C G D Em C Am B C D Em G Am C B B', level: 0.14 },
};
const NAMES = ['hangar', 'city', 'city-giant', 'sea', 'sea-giant', 'sky', 'sky-giant'];
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--only');
if (!only) { // 곡끼리 서로 기다릴 것이 없으니 세 곡씩 나란히 만든다
  const left = [...NAMES];
  const one = () => new Promise((ok, no) => {
    const name = left.shift();
    if (!name) { ok(); return; }
    spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--only', name], { stdio: 'inherit' }).on('close', code => (code ? no(new Error(name)) : one().then(ok, no)));
  });
  await Promise.all([one(), one(), one()]);
  process.exit(0);
}
if (!NAMES.includes(only)) throw new Error(`모르는 곡: ${only}`);
const [song, layer] = only.split('-');
const giant = layer === 'giant';
const S = SONGS[song];
const BEAT = 60 / S.bpm;
const BARS = S.chords.split(' ');
const LENGTH = Math.round(BARS.length * 4 * BEAT * RATE);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'mega-sortie', 'assets', 'audio', `${only}.mp3`);

let seed = 20270101 + NAMES.indexOf(only) * 977;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = name => { const [, l, s, o] = /^([A-G])(b|#)?(\d)$/.exec(name); return 12 * (Number(o) + 1) + LETTER[l] + (s === 'b' ? -1 : s ? 1 : 0); };
const hz = m => 440 * 2 ** ((m - 69) / 12);
// 화음의 밑음(0~11)과 세 음
const CHORD = BARS.map(c => { const minor = c.endsWith('m'); const root = (midi(`${minor ? c.slice(0, -1) : c}0`) - 12) % 12; return { root, notes: [0, minor ? 3 : 4, 7].map(n => root + n) }; });
const near = (pitch, base) => base + ((pitch - base) % 12 + 12) % 12;       // base에서 위로 가장 가까운 자리

// 마른 소리와 울림으로 갈 소리를 따로 쌓는다
const dry = [new Float32Array(LENGTH), new Float32Array(LENGTH)];
const wet = [new Float32Array(LENGTH), new Float32Array(LENGTH)];
function mix(beat, samples, level, { pan = 0, room = 0.25 } = {}) {
  const offset = Math.round(beat * BEAT * RATE);
  const gain = [level * Math.sqrt((1 - pan) / 2), level * Math.sqrt((1 + pan) / 2)];
  for (let i = 0; i < samples.length; i++) {
    const at = (offset + i) % LENGTH;
    for (let c = 0; c < 2; c++) { const v = samples[i] * gain[c]; dry[c][at] += v; wet[c][at] += v * room; }
  }
}
function make(seconds, fn) { const out = new Float32Array(Math.round(seconds * RATE)); for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE, i); return out; }

// 살짝 어긋난 톱니파 여러 개를 움직이는 거르개로 깎는다. 금관과 현이 모두 여기서 나온다
function voice(freq, seconds, { voices = 3, spread = 0.005, attack = 0.03, release = 0.08, cutoff = 900, peak = 2600, decay = 6, hold = 0.5, res = 0.25, vibrato = 0, growl = 0 }) {
  const ph = Array.from({ length: voices }, () => random());
  const step = ph.map((_, i) => freq * (1 + (voices > 1 ? (i / (voices - 1) - 0.5) * 2 * spread : 0)) / RATE);
  let low = 0;
  let band = 0;
  let low2 = 0;
  return make(seconds + release, t => {
    const bend = 1 + (vibrato ? vibrato * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, Math.max(0, t - 0.25) * 3) : 0) - 0.012 * Math.exp(-t * 45);
    let v = 0;
    for (let i = 0; i < voices; i++) {
      const d = step[i] * bend;
      ph[i] += d;
      if (ph[i] >= 1) ph[i] -= 1;
      const p = ph[i];
      let saw = 2 * p - 1;
      if (p < d) { const x = p / d; saw -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; saw -= x * x + x + x + 1; }
      v += saw;
    }
    v /= Math.sqrt(voices);
    const env = Math.min(1, t / attack) * (hold + (1 - hold) * Math.exp(-t * decay)) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) : 1);
    const c = Math.min(9000, cutoff + (peak - cutoff) * Math.min(1, t / (attack * 1.4)) * Math.exp(-t * decay * 0.55));
    const f = 2 * Math.sin(Math.PI * c / RATE);
    for (let k = 0; k < 2; k++) { low += f * band * 0.5; band += f * 0.5 * (v - low - (1.6 - res * 1.6) * band); }
    low2 += (low - low2) * Math.min(1, f * 1.2);
    let out = low2;
    if (growl) out = Math.tanh(out * (1 + growl)) / (1 + growl * 0.4);
    return out * env;
  });
}
const brass = (m, beats, loud = 1) => voice(hz(m), beats * BEAT * 0.92, { voices: 4, spread: 0.0042, attack: 0.045, release: 0.13, cutoff: 480 + loud * 320, peak: 1500 + loud * 1900, decay: 3.2, hold: 0.74, res: 0.2, vibrato: 0.0022, growl: 1.1 * loud });
const horn = (m, beats) => voice(hz(m), beats * BEAT * 0.97, { voices: 4, spread: 0.0035, attack: 0.07, release: 0.2, cutoff: 760, peak: 1700, decay: 2, hold: 0.85, res: 0.12, vibrato: 0.0035, growl: 0.4 });
const stab = (m, loud = 1) => voice(hz(m), 0.13, { voices: 4, spread: 0.006, attack: 0.012, release: 0.16, cutoff: 500, peak: 3600 * loud, decay: 9, hold: 0.35, res: 0.2, growl: 1.6 });
const bow = (m, beats, bite = 1) => voice(hz(m), beats * BEAT * 0.62, { voices: 3, spread: 0.0055, attack: 0.008, release: 0.07, cutoff: 650, peak: 1700 + bite * 1700, decay: 10, hold: 0.32, res: 0.1, growl: 0.5 });
const strings = (m, beats) => voice(hz(m), beats * BEAT, { voices: 5, spread: 0.0075, attack: 0.3, release: 0.45, cutoff: 1500, peak: 2100, decay: 1, hold: 0.9, res: 0.05, vibrato: 0.002 });
const bass = (m, beats) => { const s = beats * BEAT; const f = hz(m); return make(s, t => Math.tanh((Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 5)) * 1.5) * Math.min(1, t / 0.006) * (0.45 + 0.55 * Math.exp(-t * 7)) * Math.min(1, (s - t) / 0.03)); };
// 합창 '아': 톱니파를 입 모양의 세 울림으로 거른다
function choir(m, beats) {
  const raw = voice(hz(m), beats * BEAT, { voices: 6, spread: 0.009, attack: 0.16, release: 0.4, cutoff: 5200, peak: 5200, decay: 1, hold: 0.95, res: 0, vibrato: 0.005 });
  const mouth = [[680, 0.95, 9], [1120, 0.6, 11], [2600, 0.24, 14]].map(([f, g, q]) => ({ f: 2 * Math.sin(Math.PI * f / RATE), g, q: 1 / q, low: 0, band: 0 }));
  return raw.map(v => { let out = 0; for (const b of mouth) { b.low += b.f * b.band; b.band += b.f * (v - b.low - b.q * b.band); out += b.band * b.g * b.q * 3.2; } return out; });
}
// 북과 쇠
const taiko = (f = 62, hard = 1, long = 1) => { let n = 0; return make(0.95 * long, t => { n += ((random() * 2 - 1) - n) * 0.2; return Math.tanh((Math.sin(2 * Math.PI * (f * t + 2.1 * hard * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 4.6 / long) * 1.5 + 0.3 * Math.sin(2 * Math.PI * f * 2.31 * t) * Math.exp(-t * 11) + n * 1.6 * Math.exp(-t * 46) * hard)); }); };
const snare = (hard = 1) => { let low = 0; return make(0.24, t => { const n = random() * 2 - 1; low += (n - low) * 0.22; return ((n - low) * 0.85 * Math.exp(-t * 21) + Math.sin(2 * Math.PI * (188 * t + 0.5 * (1 - Math.exp(-t * 60)))) * Math.exp(-t * 26) * 0.7) * hard; }); };
const kick = () => make(0.3, t => Math.tanh(1.7 * Math.sin(2 * Math.PI * (47 * t + 2.6 * (1 - Math.exp(-t * 40))))) * Math.exp(-t * 11));
const hat = (d = 60) => { let low = 0; return make(0.1, t => { const n = random() * 2 - 1; low += (n - low) * 0.62; return (n - low) * Math.exp(-t * d); }); };
const crash = (d = 1.7) => { let low = 0; return make(2.6, t => { const n = random() * 2 - 1; low += (n - low) * 0.42; return (n - low) * Math.exp(-t * d) * Math.min(1, t / 0.002) * Math.min(1, (2.6 - t) / 0.3); }); };
const anvil = (f = 620) => make(1.3, t => [1, 1.52, 2.43, 3.17, 4.61, 6.2].reduce((s, k, i) => s + Math.sin(2 * Math.PI * f * k * t) * Math.exp(-t * (4 + i * 3.4)) / (1 + i * 0.6), 0) * 0.5 * Math.min(1, t / 0.001));
const riser = beats => { const s = beats * BEAT; let low = 0; let band = 0; return make(s, t => { const k = t / s; const f = 2 * Math.sin(Math.PI * (300 + 4200 * k * k) / RATE); low += f * band; band += f * ((random() * 2 - 1) - low - 0.5 * band); return band * k * k * 0.6 * Math.min(1, (s - t) / 0.02); }); };
const boom = () => make(2.2, t => Math.tanh(1.5 * Math.sin(2 * Math.PI * (33 * t + 2.2 * (1 - Math.exp(-t * 9))))) * Math.exp(-t * 2.1) * Math.min(1, (2.2 - t) / 0.3));

const bars = fn => CHORD.forEach((c, bar) => fn(c, bar, bar * 4));
// 가락. 마디마다 [박, 음, 길이]
const TUNE = {
  city: [
    [[0, 'D4', 1.5], [1.5, 'E4', .5], [2, 'F4', 1], [3, 'A4', 1]], [[0, 'G4', .75], [.75, 'F4', .25], [1, 'D4', 2.5]],
    [[0, 'Bb4', 1.5], [1.5, 'A4', .5], [2, 'F4', 2]], [[0, 'G4', 1], [1, 'E4', 1], [2, 'C4', 1], [3, 'E4', 1]],
    [[0, 'D4', 1.5], [1.5, 'E4', .5], [2, 'F4', 1], [3, 'A4', 1]], [[0, 'D5', 2], [2, 'C5', 1], [3, 'A4', 1]],
    [[0, 'Bb4', 1.5], [1.5, 'A4', .5], [2, 'G4', 1], [3, 'Bb4', 1]], [[0, 'A4', 3], [3.5, 'A4', .5]],
    [[0, 'D5', 1.5], [1.5, 'C5', .5], [2, 'Bb4', 1], [3, 'F4', 1]], [[0, 'C5', 1.5], [1.5, 'Bb4', .5], [2, 'G4', 1], [3, 'E4', 1]],
    [[0, 'F4', 1], [1, 'A4', 1], [2, 'D5', 2]], [[0, 'C5', .5], [.5, 'A4', .5], [1, 'F4', 1], [2, 'A4', 2]],
    [[0, 'G4', 1.5], [1.5, 'A4', .5], [2, 'Bb4', 1], [3, 'D5', 1]], [[0, 'F5', 2], [2, 'D5', 1], [3, 'Bb4', 1]],
    [[0, 'C#5', 2], [2, 'E5', 1], [3, 'C#5', 1]], [[0, 'A4', 3.5]],
  ],
  sea: [
    [[0, 'C4', 3], [3, 'D4', 1]], [[0, 'Eb4', 3], [3, 'C4', 1]], [[0, 'Ab4', 2], [2, 'G4', 1], [3, 'F4', 1]], [[0, 'G4', 4]],
    [[0, 'C5', 3], [3, 'Bb4', 1]], [[0, 'G4', 2], [2, 'Eb4', 1], [3, 'G4', 1]], [[0, 'F4', 2], [2, 'D4', 1], [3, 'F4', 1]], [[0, 'D4', 2], [2, 'B3', 2]],
    [[0, 'C5', 2], [2, 'Ab4', 1], [3, 'Eb4', 1]], [[0, 'D5', 2], [2, 'Bb4', 1], [3, 'F4', 1]], [[0, 'Eb5', 3], [3, 'D5', 1]], [[0, 'C5', 4]],
    [[0, 'Ab4', 1.5], [1.5, 'G4', .5], [2, 'F4', 2]], [[0, 'C5', 1.5], [1.5, 'Bb4', .5], [2, 'Ab4', 2]], [[0, 'B4', 2], [2, 'D5', 2]], [[0, 'G4', 4]],
  ],
  sky: [
    [[0, 'E4', 1], [1, 'B4', 3]], [[0, 'C5', .5], [.5, 'B4', .5], [1, 'G4', 3]], [[0, 'D5', 1], [1, 'B4', 2], [3, 'A4', 1]], [[0, 'A4', 3], [3, 'F#4', 1]],
    [[0, 'E4', 1], [1, 'B4', 2], [3, 'E5', 1]], [[0, 'D5', 1], [1, 'C5', 1], [2, 'G4', 2]], [[0, 'C5', 1], [1, 'E5', 2], [3, 'D5', 1]], [[0, 'D#5', 4]],
    [[0, 'E5', 3], [3, 'D5', .5], [3.5, 'C5', .5]], [[0, 'D5', 3], [3, 'A4', 1]], [[0, 'B4', 1], [1, 'E5', 1], [2, 'G5', 2]], [[0, 'F#5', 1], [1, 'D5', 3]],
    [[0, 'C5', 1], [1, 'D5', 1], [2, 'E5', 2]], [[0, 'G5', 3], [3, 'E5', 1]], [[0, 'F#5', 3], [3, 'D#5', 1]], [[0, 'B4', 4]],
  ],
};
const sing = (list, fn) => list.forEach((bar, i) => bar.forEach(([at, note, len]) => fn(i * 4 + at, midi(note), len, i)));

const PLAY = {
  hangar() { // 멀리서 쇠가 울리고 낮은 금관이 숨을 쉰다
    bars((c, bar, b) => {
      const low = near(c.root, 26);
      for (let i = 0; i < 8; i++) mix(b + i * 0.5, bow(near(c.notes[i % 4 === 3 ? 2 : 0], 38), 0.5, 0.25), 0.3 + (i % 4 === 0 ? 0.12 : 0), { pan: -0.2, room: 0.3 });
      mix(b, bass(low, 3.6), 0.32, { room: 0.1 });
      for (const [i, n] of c.notes.entries()) { mix(b, horn(near(n, 50), 3.7), 0.105, { pan: -0.35 + i * 0.35, room: 0.6 }); mix(b, strings(near(n, 62), 3.9), 0.032, { pan: 0.4 - i * 0.4, room: 0.7 }); }
      mix(b, taiko(54, 0.7), 0.46, { room: 0.5 });
      mix(b + 2.5, taiko(66, 0.5), 0.24, { pan: 0.3, room: 0.5 });
      if (bar % 2) mix(b + 3, anvil(540), 0.07, { pan: 0.5, room: 0.9 }); else mix(b + 1.5, anvil(810), 0.045, { pan: -0.6, room: 0.9 });
      for (let i = 0; i < 4; i++) mix(b + i + 0.5, hat(80), 0.045, { pan: 0.3, room: 0.2 });
    });
    mix(28, riser(4), 0.1, { room: 0.5 });
  },
  city() { // 행진하는 전쟁 북과 낮은 금관
    const pulse = [0, 0, 0, 7, 0, 0, 12, 7];
    bars((c, bar, b) => {
      const low = near(c.root, 26);
      for (let i = 0; i < 16; i++) { if (i % 4 === 1) continue; const n = low + 12 + pulse[(i >> 1) % 8] * (i % 2 ? 0 : 1); mix(b + i / 4, bow(n, 0.27, i % 4 ? 0.5 : 1), i % 4 ? 0.24 : 0.36, { pan: -0.3, room: 0.18 }); }
      for (let i = 0; i < 8; i++) mix(b + i / 2, bass(low, 0.42), 0.34, { room: 0.04 });
      mix(b, taiko(56, 1), 0.72, { room: 0.4 }); mix(b + 1.5, taiko(70, 0.8), 0.4, { pan: 0.35, room: 0.4 }); mix(b + 2, taiko(56, 1), 0.56, { room: 0.4 }); mix(b + 3, taiko(70, 0.8), 0.42, { pan: -0.35, room: 0.4 }); mix(b + 3.5, taiko(80, 0.7), 0.34, { pan: 0.45, room: 0.4 });
      mix(b + 1, snare(), 0.3, { pan: 0.08, room: 0.3 }); mix(b + 3, snare(), 0.32, { pan: 0.08, room: 0.3 });
      if (bar % 4 === 3) for (let i = 0; i < 6; i++) mix(b + 2.5 + i / 4, snare(0.4 + i * 0.1), 0.24, { pan: 0.1, room: 0.3 });
      for (let i = 0; i < 8; i++) mix(b + i / 2 + (i % 2 ? 0 : 0.25), hat(70), 0.05, { pan: 0.45, room: 0.1 });
      for (const [i, n] of c.notes.entries()) { mix(b, stab(near(n, 50), 0.8), 0.15, { pan: 0.3 * (i - 1), room: 0.4 }); if (bar % 2) mix(b + 2.5, stab(near(n, 50), 0.7), 0.12, { pan: 0.3 * (i - 1), room: 0.4 }); }
      if (bar % 8 === 0) mix(b, crash(), 0.13, { pan: -0.3, room: 0.3 });
    });
    sing(TUNE.city, (b, n, len, i) => { mix(b, brass(n - 12, len, 0.8), 0.25, { pan: -0.15, room: 0.45 }); mix(b, horn(n, len), i < 8 ? 0.13 : 0.2, { pan: 0.25, room: 0.55 }); });
  },
  sea() { // 셋잇단음으로 출렁이는 현, 파도처럼 커졌다 작아진다
    const roll = [0, 1, 2, 3, 2, 1];
    bars((c, bar, b) => {
      const low = near(c.root, 24);
      const ladder = [0, 1, 2].map(i => near(c.notes[i], 48)).sort((a, z) => a - z);
      ladder.push(ladder[0] + 12);
      for (let i = 0; i < 12; i++) mix(b + i / 3, bow(ladder[roll[i % 6]], 0.36, 0.6), 0.17 + 0.07 * Math.sin((i / 12 + bar / 2) * Math.PI), { pan: Math.sin(i / 12 * Math.PI * 2) * 0.55, room: 0.35 });
      mix(b, bass(low, 1.9), 0.42, { room: 0.06 }); mix(b + 2, bass(low + 7, 0.9), 0.3, { room: 0.06 }); mix(b + 3, bass(low, 0.9), 0.34, { room: 0.06 });
      mix(b, taiko(50, 1, 1.25), 0.78, { room: 0.5 }); mix(b + 1.667, taiko(62, 0.7), 0.34, { pan: -0.4, room: 0.5 }); mix(b + 2, taiko(56, 0.9), 0.5, { pan: 0.1, room: 0.5 }); mix(b + 3.333, taiko(70, 0.7), 0.34, { pan: 0.4, room: 0.5 }); mix(b + 3.667, taiko(70, 0.7), 0.3, { pan: 0.4, room: 0.5 });
      mix(b + 2, snare(0.9), 0.22, { room: 0.45 });
      for (let i = 0; i < 12; i++) if (i % 3) mix(b + i / 3, hat(75), 0.035, { pan: -0.4, room: 0.1 });
      for (const [i, n] of c.notes.entries()) mix(b, strings(near(n, 60), 3.9), 0.034, { pan: 0.45 * (i - 1), room: 0.6 });
      if (bar % 4 === 0) mix(b, crash(1.2), 0.1, { pan: 0.3, room: 0.5 });
    });
    sing(TUNE.sea, (b, n, len, i) => { mix(b, brass(n - 12, len, 0.65), 0.27, { pan: -0.2, room: 0.55 }); mix(b, horn(n, len), i < 8 ? 0.15 : 0.21, { pan: 0.2, room: 0.6 }); });
  },
  sky() { // 빠르게 내달리는 현과 높이 솟는 호른
    bars((c, bar, b) => {
      const low = near(c.root, 28);
      const up = [0, 2, 1, 2];
      for (let i = 0; i < 16; i++) { const n = near(c.notes[up[i % 4]], i % 8 < 4 ? 52 : 64); mix(b + i / 4, bow(n, 0.25, i % 4 ? 0.5 : 1), i % 4 ? 0.15 : 0.22, { pan: i % 2 ? 0.4 : -0.4, room: 0.28 }); }
      for (let i = 0; i < 8; i++) mix(b + i / 2, bass(low + (i % 4 === 3 ? 12 : 0), 0.4), 0.38, { room: 0.04 });
      for (const at of [0, 1.5, 2, 3.5]) mix(b + at, kick(), at % 2 ? 0.4 : 0.56, { room: 0.1 });
      mix(b + 1, snare(), 0.34, { room: 0.35 }); mix(b + 3, snare(), 0.36, { room: 0.35 });
      mix(b, taiko(58, 0.9), 0.46, { room: 0.45 }); mix(b + 2.5, taiko(74, 0.7), 0.26, { pan: 0.4, room: 0.45 }); mix(b + 2.75, taiko(74, 0.7), 0.24, { pan: -0.4, room: 0.45 });
      for (let i = 0; i < 16; i++) mix(b + i / 4, hat(i % 4 === 2 ? 34 : 85), i % 4 === 2 ? 0.07 : 0.035, { pan: 0.35, room: 0.1 });
      for (const [i, n] of c.notes.entries()) mix(b, strings(near(n, 62), 3.9), 0.042, { pan: 0.5 * (i - 1), room: 0.6 });
      if (bar % 4 === 3) for (let i = 0; i < 8; i++) mix(b + 3 + i / 8, snare(0.3 + i * 0.08), 0.2, { room: 0.3 });
      if (bar % 8 === 0) mix(b, crash(1.4), 0.15, { pan: -0.25, room: 0.4 });
    });
    sing(TUNE.sky, (b, n, len, i) => { mix(b, horn(n, len), 0.25, { pan: 0.12, room: 0.6 }); mix(b, brass(n - 12, len, 0.6), i < 8 ? 0.12 : 0.19, { pan: -0.2, room: 0.5 }); });
  },
};
// 거대해졌을 때: 합창, 쇠망치, 더 큰 북, 짧게 끊는 금관
function giantLayer() {
  const third = song === 'sea';
  bars((c, bar, b) => {
    for (const [i, n] of c.notes.entries()) { mix(b, choir(near(n, 55), 3.8), 0.3, { pan: 0.4 * (i - 1), room: 0.7 }); mix(b, choir(near(n, 67), 3.8), 0.15, { pan: -0.4 * (i - 1), room: 0.8 }); }
    const hits = third ? [0, 0.667, 1, 2, 2.667, 3, 3.333, 3.667] : [0, 0.75, 1.5, 2, 2.75, 3, 3.5];
    for (const [i, at] of hits.entries()) mix(b + at, taiko(i % 2 ? 60 : 46, 1.15, 1.1), i % 2 ? 0.36 : 0.6, { pan: i % 2 ? (i % 4 === 1 ? 0.5 : -0.5) : 0, room: 0.5 });
    for (const at of third ? [0, 1, 2, 3] : [0.5, 1.5, 2.5, 3.5]) mix(b + at, anvil(at % 2 ? 700 : 590), 0.1, { pan: 0.35, room: 0.5 });
    const cut = third ? [0, 1.333, 2, 3.333] : [0, 0.75, 2, 2.75, 3.5];
    for (const at of cut) for (const [i, n] of c.notes.entries()) mix(b + at, stab(near(n, 57), 1.1), 0.15, { pan: 0.45 * (i - 1), room: 0.35 });
    mix(b, brass(near(c.root, 33), 3.6, 1.1), 0.34, { room: 0.35 });
    if (bar % 4 === 0) { mix(b, boom(), 0.5, { room: 0.2 }); mix(b, crash(1.1), 0.17, { pan: 0.2, room: 0.5 }); }
    if (bar % 8 === 7) mix(b, riser(4), 0.16, { room: 0.4 });
  });
  sing(TUNE[song], (b, n, len) => mix(b, brass(n, len, 0.9), 0.14, { pan: 0.3, room: 0.5 }));
}
if (giant) giantLayer(); else PLAY[song]();

// 울림: 길이가 다른 빗 거르개 여덟 개. 두 바퀴를 돌려 꼬리가 처음으로 이어지게 한다
function hall(input, lengths) {
  const out = new Float32Array(LENGTH);
  const lines = lengths.map(n => ({ buf: new Float32Array(Math.round(n * RATE)), at: 0, low: 0 }));
  const passes = [0.0051, 0.0126].map(n => ({ buf: new Float32Array(Math.round(n * RATE)), at: 0 }));
  for (let i = 0; i < LENGTH * 2; i++) {
    const x = input[i % LENGTH];
    let y = 0;
    for (const l of lines) { const v = l.buf[l.at]; l.low += (v - l.low) * 0.42; l.buf[l.at] = x + l.low * 0.8; l.at = (l.at + 1) % l.buf.length; y += v; }
    for (const p of passes) { const v = p.buf[p.at]; const w = y + v * 0.5; p.buf[p.at] = w; p.at = (p.at + 1) % p.buf.length; y = v - w * 0.5; }
    if (i >= LENGTH) out[i - LENGTH] = y * 0.24;
  }
  return out;
}
const rooms = [hall(wet[0], [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617]), hall(wet[1], [0.0303, 0.0363, 0.0419, 0.0451, 0.0521, 0.0631])];
const final = dry.map((d, c) => d.map((v, i) => v + rooms[c][i]));
// 아주 낮은 웅웅거림을 덜어 낸다
for (const f of final) { let low = 0; const k = 1 - Math.exp(-2 * Math.PI * 28 / RATE); for (let i = 0; i < LENGTH * 2; i++) { const at = i % LENGTH; if (i >= LENGTH) break; low += (f[at] - low) * k; f[at] -= low; } }
// 휴대폰 스피커는 낮은 소리를 거의 내지 못한다. 중간 위쪽을 밝게 하고 아래를 조금 줄인다
for (const f of final) {
  let mid = 0;
  let deep = 0;
  const km = 1 - Math.exp(-2 * Math.PI * 700 / RATE);
  const kd = 1 - Math.exp(-2 * Math.PI * 130 / RATE);
  for (let pass = 0; pass < 2; pass++) for (let i = pass ? 0 : LENGTH - 8000; i < LENGTH; i++) { const v = f[i]; mid += (v - mid) * km; deep += (v - deep) * kd; if (pass) f[i] = v + (v - mid) * 1.25 - deep * 0.3; }
}
const power = list => Math.sqrt(list.reduce((s, f) => s + f.reduce((a, v) => a + v * v, 0) / f.length, 0) / 2);
const target = giant ? S.level * 0.72 : S.level;
const gain = target / power(final);
let peak = 0;
const pcm = Buffer.alloc(LENGTH * 4);
for (let i = 0; i < LENGTH; i++) for (let c = 0; c < 2; c++) { const v = Math.tanh(final[c][i] * gain * 1.15) * 0.94; peak = Math.max(peak, Math.abs(v)); final[c][i] = v; pcm.writeInt16LE(Math.round(v * 32767), (i * 2 + c) * 2); }
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
const temp = path.join(os.tmpdir(), `mega-sortie-${only}-${process.pid}.wav`);
fs.writeFileSync(temp, Buffer.concat([head, pcm]));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const done = spawnSync(arg('--ffmpeg') || 'ffmpeg', ['-y', '-loglevel', 'error', '-i', temp, '-c:a', 'libmp3lame', '-b:a', '112k', OUT], { stdio: 'inherit' });
fs.rmSync(temp, { force: true });
if (done.status !== 0) process.exit(done.status ?? 1);
// 이음매: 끝과 처음의 차이가 보통 이웃한 소리의 차이보다 크지 않아야 한다
const seam = Math.max(...final.map(f => Math.abs(f[0] - f[LENGTH - 1])));
const usual = Math.max(...final.map(f => { let m = 0; for (let i = 1; i < 20000; i++) m = Math.max(m, Math.abs(f[i] - f[i - 1])); return m; }));
console.log(`${only.padEnd(11)} ${(LENGTH / RATE).toFixed(2)}초  최고 ${peak.toFixed(2)}  평균 ${power(final).toFixed(3)}  이음매 ${seam.toFixed(3)} (보통 ${usual.toFixed(3)})  ${Math.round(fs.statSync(OUT).size / 1024)}KB`);
