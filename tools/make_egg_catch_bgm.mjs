// 「받아라! 공룡알」 배경 음악을 만든다. 외부 음원 없이 노드와 FFmpeg만 쓴다.
//
//   node tools/make_egg_catch_bgm.mjs --ffmpeg C:/path/to/ffmpeg.exe
//
// 결과: games/egg-catch/assets/audio/ 아래 다섯 곡 (끝과 처음이 이어지는 16마디)
// 하나만 다시 만들려면 --only 03-canyon 처럼 이름을 적는다.
// 다섯 곡은 같은 가락의 변주다. 빠르기, 조, 악기, 북이 아래 VARIATIONS에 있다.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const VARIATIONS = {
  '01-meadow': { title: '햇살 초원', bpm: 116, key: 0, minor: false, lead: 'whistle', drums: 'soft', strum: 1, swing: 0.045, room: 1 },
  '02-mushroom': { title: '버섯 숲', bpm: 104, key: -3, minor: false, lead: 'clarinet', drums: 'wood', strum: 0.45, swing: 0.13, room: 1.5 },
  '03-canyon': { title: '화산 계곡', bpm: 128, key: -1, minor: true, lead: 'ocarina', drums: 'toms', strum: 0.9, swing: 0.02, room: 1.1 },
  '04-cave': { title: '수정 동굴', bpm: 96, key: 2, minor: true, lead: 'bell', drums: 'none', strum: 0.3, swing: 0, room: 3.2 },
  '05-moon': { title: '달빛 둥지', bpm: 138, key: 0, minor: true, bright: true, lead: 'whistle', drums: 'drive', strum: 0.8, swing: 0.02, room: 1.6 },
};
const only = process.argv.indexOf('--only') > 0 ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (!only) {
  for (const name of Object.keys(VARIATIONS)) {
    const done = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--only', name], { stdio: 'inherit' });
    if (done.status !== 0) process.exit(done.status ?? 1);
  }
  process.exit(0);
}
const V = VARIATIONS[only];
if (!V) throw new Error(`모르는 곡: ${only}`);
const BPM = V.bpm;
const BEAT = 60 / BPM;
const BARS = 16;
const LENGTH = Math.round(BARS * 4 * BEAT * RATE);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'games', 'egg-catch', 'assets', 'audio', `${only}.mp3`);

const flag = process.argv.indexOf('--ffmpeg');
const ffmpeg = flag > 0 ? process.argv[flag + 1] : 'ffmpeg';

let seed = 20261231;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
// 단조 변주에서는 라, 레, 미를 반음 내린다. 도 화음의 미는 그대로 두어 다음으로 이끈다.
let bright = !V.minor;
let leading = false;
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function hz(name) {
  const [, letter, accidental, octave] = /^([A-G])(b|#)?(\d)$/.exec(name);
  const flat = !bright && !accidental && (letter === 'A' || letter === 'D' || (letter === 'E' && !leading)) ? -1 : 0;
  const midi = 12 * (Number(octave) + 1) + NAMES[letter] + (accidental === 'b' ? -1 : accidental === '#' ? 1 : flat) + V.key;
  return 440 * 2 ** ((midi - 69) / 12);
}

const left = new Float32Array(LENGTH);
const right = new Float32Array(LENGTH);
// 소리의 꼬리를 앞쪽으로 돌려 넣어 반복할 때 끊기지 않게 한다.
function mix(startBeat, samples, level, pan = 0) {
  const offset = Math.round(startBeat * BEAT * RATE);
  const l = level * Math.sqrt((1 - pan) / 2);
  const r = level * Math.sqrt((1 + pan) / 2);
  for (let i = 0; i < samples.length; i++) {
    const at = (offset + i + LENGTH) % LENGTH;
    left[at] += samples[i] * l;
    right[at] += samples[i] * r;
  }
}
function make(seconds, fn) {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE, i);
  return out;
}

// 우쿨렐레: 카플러스 스트롱 방식의 뜯는 줄
function pluck(freq, seconds = 1.1, bright = 0.52) {
  const period = RATE / freq;
  const size = Math.floor(period);
  const line = new Float32Array(size + 1);
  let last = 0;
  for (let i = 0; i <= size; i++) {
    last = last * 0.45 + (random() * 2 - 1) * 0.55;
    line[i] = last;
  }
  let at = 0;
  let previous = 0;
  return make(seconds, t => {
    const next = (at + 1) % size;
    const value = line[at];
    line[at] = (line[at] * bright + line[next] * (1 - bright)) * 0.9955;
    at = next;
    previous = previous * 0.25 + value * 0.75;
    return previous * Math.min(1, (seconds - t) / 0.08);
  });
}
// 휘파람: 살짝 떨리는 사인파와 숨소리
function whistle(freq, beats) {
  const seconds = beats * BEAT * 0.94;
  let phase = 0;
  let breath = 0;
  return make(seconds + 0.08, t => {
    const vibrato = Math.min(1, Math.max(0, (t - 0.12) / 0.2)) * 0.006 * Math.sin(2 * Math.PI * 5.6 * t);
    const scoop = -0.035 * Math.exp(-t / 0.022);
    phase += (2 * Math.PI * freq * (1 + vibrato + scoop)) / RATE;
    breath = breath * 0.7 + (random() * 2 - 1) * 0.3;
    const env = Math.min(1, t / 0.025) * Math.min(1, Math.max(0, (seconds + 0.08 - t) / 0.09));
    return (Math.sin(phase) + 0.1 * Math.sin(2 * phase) + breath * 0.05) * env;
  });
}
// 클라리넷: 홀수 배음이 많은 둥근 소리
function clarinet(freq, beats) {
  const seconds = beats * BEAT * 0.8;
  return make(seconds + 0.06, t => {
    const v = 2 * Math.PI * freq * (t + 0.0004 * Math.sin(2 * Math.PI * 5 * t) * Math.min(1, t / 0.3));
    const env = Math.min(1, t / 0.03) * Math.min(1, Math.max(0, (seconds + 0.06 - t) / 0.07)) * (0.8 + 0.2 * Math.exp(-t * 8));
    return (Math.sin(v) + 0.42 * Math.sin(3 * v) * Math.exp(-t * 1.5) + 0.16 * Math.sin(5 * v) * Math.exp(-t * 3)) * env * 0.8;
  });
}
// 오카리나: 숨소리가 섞인 단단한 소리
function ocarina(freq, beats) {
  const seconds = beats * BEAT * 0.9;
  let breath = 0;
  return make(seconds + 0.07, t => {
    breath = breath * 0.6 + (random() * 2 - 1) * 0.4;
    const v = 2 * Math.PI * freq * t + 0.05 * Math.sin(2 * Math.PI * 6 * t) * Math.min(1, t / 0.25);
    const env = Math.min(1, t / 0.015) * Math.min(1, Math.max(0, (seconds + 0.07 - t) / 0.08));
    return (Math.sin(v) + 0.3 * Math.sin(2 * v) + 0.12 * Math.sin(3 * v) + breath * 0.09 * Math.exp(-t * 9)) * env;
  });
}
// 유리 종: 길게 남는 맑은 울림
const bell = freq => make(2.6, t =>
  (Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 1.9) +
    0.5 * Math.sin(2 * Math.PI * freq * 2.01 * t) * Math.exp(-t * 3) +
    0.24 * Math.sin(2 * Math.PI * freq * 3.01 * t) * Math.exp(-t * 5) +
    0.1 * Math.sin(2 * Math.PI * freq * 5.4 * t) * Math.exp(-t * 11)) * Math.min(1, t / 0.003) * Math.min(1, (2.6 - t) / 0.2));
// 여러 줄이 겹친 긴 화음
function pad(freq, beats) {
  const seconds = beats * BEAT + 0.5;
  return make(seconds, t => {
    let v = 0;
    for (const [k, detune] of [[1, 0.997], [1, 1.003], [2, 1.001]]) v += Math.sin(2 * Math.PI * freq * k * detune * t) / k;
    return v * 0.4 * Math.min(1, t / 0.5) * Math.min(1, (seconds - t) / 0.5);
  });
}
const tom = freq => make(0.42, t => Math.sin(2 * Math.PI * (freq * t + 1.4 * (1 - Math.exp(-t * 20)))) * Math.exp(-t * 9));
const LEADS = { whistle, clarinet, ocarina, bell };
const LEAD_LEVEL = { whistle: 0.115, clarinet: 0.1, ocarina: 0.11, bell: 0.13 }[V.lead];
// 마림바: 나무 막대의 짧은 울림
const marimba = freq => make(0.75, t =>
  (Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 6.5) +
    0.34 * Math.sin(2 * Math.PI * freq * 3.93 * t) * Math.exp(-t * 20) +
    0.12 * Math.sin(2 * Math.PI * freq * 9.1 * t) * Math.exp(-t * 55)) * Math.min(1, t / 0.002));
const bass = (freq, beats) => make(beats * BEAT, t => {
  const env = Math.min(1, t / 0.008) * Math.exp(-t * 3.4) * Math.min(1, (beats * BEAT - t) / 0.03);
  return (Math.sin(2 * Math.PI * freq * t) + 0.42 * Math.sin(4 * Math.PI * freq * t) * Math.exp(-t * 7) + 0.16 * Math.sin(6 * Math.PI * freq * t) * Math.exp(-t * 12)) * env;
});
const kick = () => make(0.24, t => Math.sin(2 * Math.PI * (52 * t + 2.6 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 15));
function noise(seconds, decay, smooth) {
  let low = 0;
  return make(seconds, t => {
    const n = random() * 2 - 1;
    low += (n - low) * smooth;
    return (n - low) * Math.exp(-t * decay);
  });
}
function clap() {
  let band = 0;
  let low = 0;
  return make(0.17, t => {
    const n = random() * 2 - 1;
    band += (n - band) * 0.35;
    low += (band - low) * 0.09;
    const flutter = t < 0.026 ? 0.45 + 0.55 * Math.abs(Math.sin((t / 0.026) * Math.PI * 3)) : Math.exp(-(t - 0.026) * 32);
    return (band - low) * flutter * 1.5;
  });
}

const CHORDS = {
  F: { strum: ['A4', 'C4', 'F4', 'C5'], bass: ['F2', 'C3'] },
  Bb: { strum: ['Bb4', 'D4', 'F4', 'Bb4'], bass: ['Bb2', 'F2'] },
  C: { strum: ['G4', 'C4', 'E4', 'C5'], bass: ['C3', 'G2'] },
  Dm: { strum: ['A4', 'D4', 'F4', 'A4'], bass: ['D3', 'A2'] },
  Am: { strum: ['A4', 'C4', 'E4', 'C5'], bass: ['A2', 'E3'] },
};
const PROGRESSION = ['F', 'Bb', 'C', 'F', 'F', 'Dm', 'C', 'F', 'Dm', 'Am', 'Bb', 'C', 'F', 'Bb', 'C', 'F'];
// 통통 튀어 오르는 모양의 가락. [박, 음, 길이]
const MELODY = [
  [[0, 'C5', .5], [.5, 'F5', .5], [1, 'A5', 1], [2.5, 'G5', .5], [3, 'F5', .5], [3.5, 'C5', .5]],
  [[0, 'D5', .5], [.5, 'F5', .5], [1, 'Bb5', 1], [2.5, 'A5', .5], [3, 'G5', .5], [3.5, 'F5', .5]],
  [[0, 'E5', .5], [.5, 'G5', .5], [1, 'C6', 1], [2.5, 'Bb5', .5], [3, 'G5', 1]],
  [[0, 'A5', 1], [1, 'F5', 1]],
  [[0, 'C5', .5], [.5, 'F5', .5], [1, 'A5', 1], [2.5, 'C6', .5], [3, 'A5', .5], [3.5, 'F5', .5]],
  [[0, 'D5', .5], [.5, 'F5', .5], [1, 'A5', 1], [2.5, 'G5', .5], [3, 'F5', .5], [3.5, 'D5', .5]],
  [[0, 'E5', .5], [.5, 'G5', .5], [1, 'Bb5', 1], [2, 'A5', .5], [2.5, 'G5', .5], [3, 'E5', 1]],
  [[0, 'F5', 1.5]],
  [[0, 'A5', 1.5], [1.5, 'F5', .5], [2, 'D5', 1], [3, 'F5', 1]],
  [[0, 'C6', 1.5], [1.5, 'A5', .5], [2, 'E5', 1], [3, 'A5', 1]],
  [[0, 'Bb5', 1], [1, 'A5', 1], [2, 'G5', 1], [3, 'F5', 1]],
  [[0, 'G5', 1.5], [2, 'C6', 1]],
  [[0, 'C5', .5], [.5, 'F5', .5], [1, 'A5', 1], [2.5, 'G5', .5], [3, 'F5', .5], [3.5, 'C5', .5]],
  [[0, 'D5', .5], [.5, 'F5', .5], [1, 'Bb5', 1], [2.5, 'A5', .5], [3, 'G5', .5], [3.5, 'F5', .5]],
  [[0, 'E5', .5], [.5, 'G5', .5], [1, 'C6', .5], [1.5, 'Bb5', .5], [2, 'A5', .5], [2.5, 'G5', .5], [3, 'E5', 1]],
  [[0, 'F5', 1]],
];
// 가락이 쉬는 자리에서 마림바가 대답한다.
const ANSWERS = {
  3: [[2, 'C5'], [2.5, 'F5'], [3, 'A5'], [3.5, 'F5']],
  7: [[2, 'F5'], [2.5, 'A5'], [3, 'C6'], [3.5, 'A5']],
  11: [[3, 'E5'], [3.25, 'G5'], [3.5, 'Bb5'], [3.75, 'C6']],
  15: [[1.5, 'C5'], [2, 'F5'], [2.5, 'A5'], [3, 'C6'], [3.5, 'Bb5']],
};

for (let bar = 0; bar < BARS; bar++) {
  const at = bar * 4;
  const chord = CHORDS[PROGRESSION[bar]];
  const bridge = bar >= 8 && bar < 12;
  // 달빛 둥지는 가운데 네 마디에서 환한 장조로 열린다
  bright = !V.minor || (V.bright && (bridge || bar >= 14));
  leading = PROGRESSION[bar] === 'C';
  mix(at, bass(hz(chord.bass[0]), 1.4), 0.34);
  mix(at + 2, bass(hz(chord.bass[1]), 1.2), 0.29);
  if (bar % 4 === 3) mix(at + 3.5, bass(hz(chord.bass[1]), 0.45), 0.2);
  // 아래, 위 섞인 스트로크. 뒷박을 살짝 늦춰 통통거리게 한다.
  for (const [beat, up, level] of [[0, 0, .75], [1, 0, 1], [1.5, 1, .55], [2.5, 1, .6], [3, 0, 1], [3.5, 1, .5]]) {
    const strings = up ? [...chord.strum].reverse() : chord.strum;
    strings.forEach((name, i) => {
      const swing = beat % 1 ? V.swing : 0;
      mix(at + beat + swing + i * (up ? 0.014 : 0.019), pluck(hz(name), beat % 1 ? 0.42 : 0.7), 0.098 * level * V.strum, -0.35 + i * 0.07);
    });
  }
  for (const [beat, name, length] of MELODY[bar]) {
    const swing = beat % 1 ? V.swing : 0;
    const drop = V.lead === 'clarinet' || V.lead === 'ocarina' ? 0.5 : 1; // 낮은 악기는 한 옥타브 아래
    mix(at + beat + swing, LEADS[V.lead](hz(name) * drop, length), LEAD_LEVEL, 0.12);
    if (!bridge && V.lead !== 'bell') mix(at + beat + swing, marimba(hz(name) / 2), 0.1, 0.32);
  }
  if (bridge) [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((beat, i) => mix(at + beat, marimba(hz(chord.strum[[1, 2, 0, 2][i % 4]])), 0.1, i % 2 ? 0.45 : 0.2));
  for (const [beat, name] of ANSWERS[bar] ?? []) mix(at + beat, marimba(hz(name)), 0.17, 0.4);
  if (V.drums === 'none' || V.drums === 'wood' || V.bright) for (const name of chord.strum.slice(0, 3)) mix(at, pad(hz(name) / 2, 4), V.drums === 'none' ? 0.06 : 0.034, 0);
  if (V.drums === 'none') {
    // 물방울처럼 흩어지는 아르페지오
    [0, 0.75, 1.5, 2.25, 3, 3.5].forEach((beat, i) => mix(at + beat, bell(hz(chord.strum[[1, 2, 3, 0, 2, 3][i]]) * 2), 0.026, i % 2 ? 0.7 : -0.7));
    mix(at, kick(), 0.2);
    continue;
  }
  if (V.drums === 'wood') {
    mix(at, kick(), 0.34);
    mix(at + 2.5 + V.swing, kick(), 0.22);
    for (const [beat, freq, level] of [[1, 780, .16], [1.5, 620, .09], [3, 780, .16], [3.5, 980, .1]]) mix(at + beat + (beat % 1 ? V.swing : 0), marimba(freq), level, beat < 2 ? -0.5 : 0.5);
    for (let i = 0; i < 8; i++) mix(at + i / 2 + (i % 2 ? V.swing : 0), noise(0.05, 70, 0.3), i % 2 ? 0.045 : 0.02, 0.5);
    continue;
  }
  if (V.drums === 'toms') {
    for (const [beat, freq, level] of [[0, 82, .5], [0.75, 82, .28], [1.5, 110, .34], [2, 82, .44], [2.75, 98, .28], [3, 130, .36], [3.5, 110, .3]]) mix(at + beat, tom(freq), level, (freq - 100) / 90);
    if (bar % 4 === 3) [3, 3.25, 3.5, 3.75].forEach((beat, i) => mix(at + beat, tom(150 - i * 18), 0.3, 0.4 - i * 0.25));
  }
  if (V.drums === 'drive') {
    for (const beat of [0, 1, 2, 3]) mix(at + beat, kick(), beat % 2 ? 0.26 : 0.4);
    for (let i = 0; i < 8; i++) mix(at + i / 2, bass(hz(chord.bass[0]) * (i % 2 ? 2 : 1), 0.42), 0.15);
    [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((beat, i) => mix(at + beat + 0.25, pluck(hz(chord.strum[i % 4]) * 2, 0.25), 0.05, i % 2 ? 0.6 : -0.6));
  }
  if (V.drums === 'soft') {
    mix(at, kick(), 0.42);
    mix(at + 2, kick(), 0.36);
    if (bar % 2) mix(at + 2.5, kick(), 0.2);
  }
  mix(at + 1, clap(), 0.2, -0.1);
  mix(at + 3, clap(), 0.22, 0.1);
  for (let i = 0; i < 8; i++) mix(at + i / 2 + (i % 2 ? V.swing : 0), noise(0.06, i % 2 ? 48 : 75, 0.32), i % 2 ? 0.05 : 0.03, 0.5);
}

// 짧은 방 울림도 원형으로 섞는다.
const dryL = left.slice();
const dryR = right.slice();
for (const [seconds, gain] of [[0.031, .1], [0.047, .085], [0.083, .07], [0.127, .05], [0.191, .035], ...(V.room > 2 ? [[0.31, .12], [0.62, .07], [0.94, .04]] : [])]) {
  const delay = Math.round(seconds * RATE);
  for (let i = 0; i < LENGTH; i++) {
    const from = (i - delay + LENGTH) % LENGTH;
    left[i] += dryR[from] * gain * Math.min(2.2, V.room);
    right[i] += dryL[from] * gain * Math.min(2.2, V.room);
  }
}
let square = 0;
for (let i = 0; i < LENGTH; i++) square += left[i] ** 2 + right[i] ** 2;
const gain = 0.13 / Math.sqrt(square / (LENGTH * 2));
let peak = 0;
const pcm = Buffer.alloc(LENGTH * 4);
for (let i = 0; i < LENGTH; i++) {
  const l = Math.tanh(left[i] * gain * 1.1) / 1.1;
  const r = Math.tanh(right[i] * gain * 1.1) / 1.1;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
  pcm.writeInt16LE(Math.round(l * 32000), i * 4);
  pcm.writeInt16LE(Math.round(r * 32000), i * 4 + 2);
}
const header = Buffer.alloc(44);
header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34);
header.write('data', 36); header.writeUInt32LE(pcm.length, 40);

const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'egg-catch-bgm-')), 'music.wav');
fs.writeFileSync(wav, Buffer.concat([header, pcm]));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '112k',
  '-metadata', `title=받아라! 공룡알 - ${V.title}`, '-metadata', 'artist=usesang', OUT], { stdio: 'inherit' });
fs.rmSync(path.dirname(wav), { recursive: true });
if (result.status !== 0) throw new Error('FFmpeg로 MP3를 만들지 못했습니다. --ffmpeg 경로를 확인하세요.');
console.log(`${only} ${(LENGTH / RATE).toFixed(3)}s, peak ${peak.toFixed(2)}, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KiB`);
