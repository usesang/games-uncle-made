// 「받아라! 공룡알」 배경 음악을 만든다. 외부 음원 없이 노드와 FFmpeg만 쓴다.
//
//   node tools/make_egg_catch_bgm.mjs --ffmpeg C:/path/to/ffmpeg.exe
//
// 결과: games/egg-catch/assets/audio/01-meadow.mp3 (끝과 처음이 이어지는 16마디)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const BPM = 116;
const BEAT = 60 / BPM;
const BARS = 16;
const LENGTH = Math.round(BARS * 4 * BEAT * RATE);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'games', 'egg-catch', 'assets', 'audio', '01-meadow.mp3');

const flag = process.argv.indexOf('--ffmpeg');
const ffmpeg = flag > 0 ? process.argv[flag + 1] : 'ffmpeg';

let seed = 20261231;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function hz(name) {
  const [, letter, accidental, octave] = /^([A-G])(b|#)?(\d)$/.exec(name);
  const midi = 12 * (Number(octave) + 1) + NAMES[letter] + (accidental === 'b' ? -1 : accidental === '#' ? 1 : 0);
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
  mix(at, bass(hz(chord.bass[0]), 1.4), 0.34);
  mix(at + 2, bass(hz(chord.bass[1]), 1.2), 0.29);
  if (bar % 4 === 3) mix(at + 3.5, bass(hz(chord.bass[1]), 0.45), 0.2);
  // 아래, 위 섞인 스트로크. 뒷박을 살짝 늦춰 통통거리게 한다.
  for (const [beat, up, level] of [[0, 0, .75], [1, 0, 1], [1.5, 1, .55], [2.5, 1, .6], [3, 0, 1], [3.5, 1, .5]]) {
    const strings = up ? [...chord.strum].reverse() : chord.strum;
    strings.forEach((name, i) => {
      const swing = beat % 1 ? 0.045 : 0;
      mix(at + beat + swing + i * (up ? 0.014 : 0.019), pluck(hz(name), beat % 1 ? 0.42 : 0.7), 0.098 * level, -0.35 + i * 0.07);
    });
  }
  for (const [beat, name, length] of MELODY[bar]) {
    const swing = beat % 1 ? 0.045 : 0;
    mix(at + beat + swing, whistle(hz(name), length), 0.115, 0.12);
    if (!bridge) mix(at + beat + swing, marimba(hz(name) / 2), 0.1, 0.32);
  }
  if (bridge) [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((beat, i) => mix(at + beat, marimba(hz(chord.strum[[1, 2, 0, 2][i % 4]])), 0.1, i % 2 ? 0.45 : 0.2));
  for (const [beat, name] of ANSWERS[bar] ?? []) mix(at + beat, marimba(hz(name)), 0.17, 0.4);
  mix(at, kick(), 0.42);
  mix(at + 2, kick(), 0.36);
  if (bar % 2) mix(at + 2.5, kick(), 0.2);
  mix(at + 1, clap(), 0.2, -0.1);
  mix(at + 3, clap(), 0.22, 0.1);
  for (let i = 0; i < 8; i++) mix(at + i / 2 + (i % 2 ? 0.045 : 0), noise(0.06, i % 2 ? 48 : 75, 0.32), i % 2 ? 0.05 : 0.03, 0.5);
}

// 짧은 방 울림도 원형으로 섞는다.
const dryL = left.slice();
const dryR = right.slice();
for (const [seconds, gain] of [[0.031, .1], [0.047, .085], [0.083, .07], [0.127, .05], [0.191, .035]]) {
  const delay = Math.round(seconds * RATE);
  for (let i = 0; i < LENGTH; i++) {
    const from = (i - delay + LENGTH) % LENGTH;
    left[i] += dryR[from] * gain;
    right[i] += dryL[from] * gain;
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
  '-metadata', 'title=받아라! 공룡알 - 햇살 초원', '-metadata', 'artist=usesang', OUT], { stdio: 'inherit' });
fs.rmSync(path.dirname(wav), { recursive: true });
if (result.status !== 0) throw new Error('FFmpeg로 MP3를 만들지 못했습니다. --ffmpeg 경로를 확인하세요.');
console.log(`${(LENGTH / RATE).toFixed(3)}s, peak ${peak.toFixed(2)}, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KiB`);
