// 배경 음악과 효과음. 효과음은 파일 없이 브라우저에서 바로 만든다.
window.createEggCatchAudio = () => {
  'use strict';

  // 스테이지마다 한 곡. 모두 16마디이고 빠르기만 다르다. (tools/make_egg_catch_bgm.mjs)
  const TRACKS = [['01-meadow', 116], ['02-mushroom', 104], ['03-canyon', 128], ['04-cave', 96], ['05-moon', 138]]
    .map(([file, bpm]) => ({ url: `assets/audio/${file}.mp3`, seconds: (16 * 4 * 60) / bpm, bytes: null, buffer: null }));
  const MUSIC_LEVEL = 0.3;
  let context = null;
  let master;
  let sfx;
  let musicBus;
  let noiseBuffer;
  let playing = null; // { track, source, gain }
  let muted = false;
  let wanted = null;

  function ready() {
    if (context) return context;
    context = new (window.AudioContext || window.webkitAudioContext)();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(context.destination);
    sfx = context.createGain();
    sfx.gain.value = 0.62;
    sfx.connect(master);
    musicBus = context.createGain();
    musicBus.gain.value = MUSIC_LEVEL;
    musicBus.connect(master);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return context;
  }
  // 파일은 미리 받아 두고, 소리 장치는 사용자가 시작을 누른 뒤에 켠다
  const fetchMusic = track => (track.bytes ||= fetch(track.url).then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.arrayBuffer();
  }));
  function loadMusic(track) {
    track.buffer ||= fetchMusic(track).then(bytes => ready().decodeAudioData(bytes)).catch(error => {
      console.warn('배경 음악 없이 계속합니다.', error);
      track.buffer = track.bytes = null;
      return null;
    });
    return track.buffer;
  }
  const fade = (param, value, seconds) => {
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + seconds);
  };

  function start(index = 0) {
    const track = TRACKS[index] ?? TRACKS[0];
    wanted = track;
    ready();
    void context.resume().catch(() => {});
    if (playing && playing.track !== track) hush();
    void loadMusic(track).then(buffer => {
      if (!buffer || wanted !== track || playing) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      // MP3 앞에 붙는 짧은 빈 소리를 지우지 않는 브라우저에서는 그만큼 건너뛴다
      const padded = buffer.duration > track.seconds + 0.02;
      source.loopStart = padded ? 0.0251 : 0;
      source.loopEnd = Math.min(buffer.duration, source.loopStart + track.seconds);
      gain.gain.value = 0;
      source.connect(gain).connect(musicBus);
      source.start(0, source.loopStart);
      playing = { track, source, gain };
      fade(gain.gain, 1, 0.6);
    });
  }
  function hush() {
    const old = playing;
    playing = null;
    if (!old) return;
    fade(old.gain.gain, 0, 0.5);
    old.source.stop(context.currentTime + 0.55);
  }
  function stop() {
    wanted = null;
    hush();
  }
  // 그림을 기다리는 동안 소리 장치가 잠기지 않도록 누른 순간에 켜 둔다
  function unlock() {
    ready();
    void context.resume().catch(() => {});
  }
  const pause = () => { if (context) void context.suspend().catch(() => {}); };
  const resume = () => { if (context) void context.resume().catch(() => {}); };
  function setMuted(value) {
    muted = value;
    if (context) fade(master.gain, muted ? 0 : 1, 0.08);
  }

  // 한 음. to를 주면 그 높이까지 미끄러진다.
  function tone({ from, to = from, at = 0, length = 0.2, type = 'sine', level = 0.3, attack = 0.005, wobble = 0, lowpass = 0 }) {
    if (!context || muted || context.state !== 'running') return;
    const start = context.currentTime + at;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + length * 0.8);
    if (wobble) {
      const lfo = context.createOscillator();
      const depth = context.createGain();
      lfo.frequency.value = 17;
      depth.gain.setValueAtTime(wobble, start);
      depth.gain.linearRampToValueAtTime(0, start + length);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + length);
    }
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    let out = osc;
    if (lowpass) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      out = osc.connect(filter);
    }
    out.connect(gain).connect(sfx);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }
  function hiss({ at = 0, length = 0.2, level = 0.2, from = 800, to = from, q = 0.8, type = 'bandpass' }) {
    if (!context || muted || context.state !== 'running') return;
    const start = context.currentTime + at;
    const node = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    node.buffer = noiseBuffer;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(level, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    node.connect(filter).connect(gain).connect(sfx);
    node.start(start, Math.random() * 0.5);
    node.stop(start + length + 0.02);
  }
  const wood = (freq, at = 0, level = 0.34) => {
    tone({ from: freq, at, length: 0.42, level });
    tone({ from: freq * 3.93, at, length: 0.12, level: level * 0.3 });
  };

  // 배경 음악과 같은 바장조 다섯 음. 알을 구할수록 높아진다.
  const SCALE = [349.23, 392, 440, 523.25, 587.33, 698.46, 783.99, 880, 1046.5, 1174.66, 1396.91, 1567.98, 1760];
  const play = {
    tap() { wood(698.46, 0, 0.22); },
    erupt() {
      tone({ from: 120, to: 46, length: 0.4, level: 0.5 });
      hiss({ from: 260, to: 1500, length: 0.45, level: 0.2 });
      tone({ from: 300, to: 760, at: 0.06, length: 0.32, level: 0.1 });
    },
    catch() {
      hiss({ type: 'lowpass', from: 900, to: 180, length: 0.18, level: 0.42 });
      tone({ from: 250, to: 150, length: 0.2, level: 0.34 });
      wood(523.25, 0.05, 0.2);
      wood(659.25, 0.11, 0.16);
    },
    toss(power = 1) {
      tone({ from: 170, to: 560 + 160 * power, length: 0.36, type: 'triangle', level: 0.42, wobble: 34 });
      hiss({ from: 500, to: 2600, length: 0.26, level: 0.14 });
    },
    bounce(power = 1) {
      tone({ from: 210, to: 430 + 160 * power, length: 0.24, type: 'triangle', level: 0.36, wobble: 26 });
      tone({ from: 110, to: 70, length: 0.12, level: 0.32 });
    },
    rescue(count, batch) {
      const base = Math.min(SCALE.length - 5, count - 1);
      wood(SCALE[base], 0, 0.32);
      wood(SCALE[base + 2], 0.085, 0.32);
      wood(SCALE[base + 4], 0.17, 0.3);
      if (batch > 1) wood(SCALE[Math.min(SCALE.length - 1, base + 5)], 0.25, 0.26);
      tone({ from: 2093, to: 2637, at: 0.17, length: 0.5, level: 0.045 });
    },
    golden() {
      [698.46, 880, 1046.5, 1396.91, 1760, 2093].forEach((freq, i) => {
        wood(freq, i * 0.075, 0.28);
        tone({ from: freq * 2, at: i * 0.075, length: 0.5, level: 0.05 });
      });
    },
    bonk() {
      tone({ from: 920, to: 540, length: 0.09, type: 'square', level: 0.13, lowpass: 2400 });
      tone({ from: 480, to: 780, at: 0.07, length: 0.2, level: 0.18 });
    },
    miss() {
      hiss({ type: 'highpass', from: 1800, to: 3400, length: 0.07, level: 0.3 });
      hiss({ type: 'highpass', from: 1400, to: 2800, at: 0.07, length: 0.09, level: 0.26 });
      tone({ from: 392, to: 233, at: 0.05, length: 0.4, type: 'triangle', level: 0.2 });
      for (const at of [0.62, 0.8]) tone({ from: 900, to: 1650, at, length: 0.13, level: 0.17 });
    },
    dad() {
      [[523.25, 0, 0.13], [523.25, 0.14, 0.1], [698.46, 0.25, 0.34]].forEach(([freq, at, length]) => {
        tone({ from: freq, at, length, type: 'sawtooth', level: 0.17, lowpass: 2100, attack: 0.02 });
        tone({ from: freq * 1.26, at, length, type: 'sawtooth', level: 0.1, lowpass: 1900, attack: 0.02 });
      });
    },
    clear() {
      const melody = [[698.46, 0], [880, 0.14], [1046.5, 0.28], [1396.91, 0.42], [1174.66, 0.7], [1396.91, 0.84], [1760, 0.98]];
      melody.forEach(([freq, at], i) => {
        wood(freq, at, 0.36);
        tone({ from: freq, at, length: i === 6 ? 1.1 : 0.22, type: 'triangle', level: 0.16, attack: 0.012 });
      });
      for (const freq of [349.23, 440, 523.25]) tone({ from: freq, at: 0.98, length: 1.4, type: 'triangle', level: 0.12, attack: 0.03 });
    },
    star(i) { wood([1046.5, 1318.5, 1760][i], 0, 0.36); tone({ from: 2637, at: 0.03, length: 0.4, level: 0.05 }); },
    over() { [[523.25, 0], [466.16, 0.2], [440, 0.4], [349.23, 0.62]].forEach(([freq, at]) => wood(freq, at, 0.3)); },
    hit() { hiss({ from: 700, to: 320, length: 0.08, level: 0.12 }); },
    // 받으면 안 되는 것
    hurt(kind) {
      if (kind === 'icicle') {
        for (const [freq, at] of [[2093, 0], [2637, 0.05], [3136, 0.1], [3951, 0.16]]) tone({ from: freq, at, length: 0.5, level: 0.08 });
        hiss({ type: 'highpass', from: 5200, to: 2600, length: 0.4, level: 0.16 });
        tone({ from: 300, to: 150, length: 0.3, type: 'triangle', level: 0.3 });
        return;
      }
      if (kind === 'trick') {
        for (let i = 0; i < 6; i++) tone({ from: 620 + (i % 2) * 260, to: 500 + (i % 2) * 200, at: i * 0.075, length: 0.1, type: 'square', level: 0.1, lowpass: 2200 });
        hiss({ from: 900, to: 200, length: 0.6, level: 0.2 });
        return;
      }
      tone({ from: 720, to: 1250, length: 0.12, type: 'triangle', level: 0.3 });
      tone({ from: 1250, to: 330, at: 0.12, length: 0.32, type: 'triangle', level: 0.28 });
      if (kind === 'rock') hiss({ from: 2400, to: 700, length: 0.7, level: 0.24 });
      else hiss({ type: 'highpass', from: 3000, to: 5000, length: 0.06, level: 0.2 });
    },
    shoo() { tone({ from: 500, to: 1500, length: 0.4, type: 'triangle', level: 0.16 }); wood(1046.5, 0.05, 0.22); wood(1396.91, 0.13, 0.22); },
    thud() { tone({ from: 130, to: 44, length: 0.34, level: 0.55 }); hiss({ type: 'lowpass', from: 700, to: 120, length: 0.3, level: 0.34 }); },
    crack() { for (const at of [0, 0.1, 0.17]) hiss({ type: 'highpass', from: 2600, to: 4200, at, length: 0.05, level: 0.2 }); tone({ from: 1760, to: 1500, length: 0.12, level: 0.06 }); },
    shatter() { for (const [freq, at] of [[3136, 0], [2349, 0.04], [3951, 0.07], [2793, 0.12]]) tone({ from: freq, at, length: 0.22, level: 0.06 }); hiss({ type: 'highpass', from: 3600, to: 5600, length: 0.18, level: 0.2 }); },
    thaw() { play.shatter(); wood(1174.66, 0.06, 0.3); wood(1567.98, 0.14, 0.3); },
    whoosh() { hiss({ from: 500, to: 1900, length: 0.3, level: 0.16 }); },
    giggle() { for (let i = 0; i < 4; i++) tone({ from: 880 + i * 60, to: 700 + i * 60, at: i * 0.08, length: 0.08, type: 'square', level: 0.075, lowpass: 2600 }); },
    spring() { tone({ from: 160, to: 760, length: 0.34, type: 'triangle', level: 0.4, wobble: 60 }); tone({ from: 96, to: 70, length: 0.14, level: 0.4 }); },
    wind() { hiss({ from: 340, to: 900, length: 0.9, level: 0.2, q: 2.2 }); hiss({ from: 900, to: 380, at: 0.7, length: 1.5, level: 0.16, q: 2.2 }); },
    screech() { tone({ from: 1250, to: 1900, length: 0.12, type: 'sawtooth', level: 0.09, lowpass: 3400 }); tone({ from: 1900, to: 900, at: 0.11, length: 0.34, type: 'sawtooth', level: 0.1, lowpass: 3000, wobble: 90 }); },
    // 왕알과 엄마
    king() { tone({ from: 90, to: 38, length: 1, level: 0.6 }); hiss({ from: 180, to: 1300, length: 0.9, level: 0.26 }); [523.25, 698.46, 1046.5].forEach((freq, i) => tone({ from: freq, at: 0.35 + i * 0.16, length: i === 2 ? 0.7 : 0.18, type: 'sawtooth', level: 0.13, lowpass: 2200, attack: 0.02 })); },
    kingHit(n) { tone({ from: 120, to: 60, length: 0.3, level: 0.55 }); tone({ from: 150, to: 420 + n * 130, length: 0.5, type: 'triangle', level: 0.4, wobble: 40 }); [0, 2, 4].forEach((step, i) => wood(SCALE[n * 2 + step], 0.05 + i * 0.07, 0.3)); },
    mama() { tone({ from: 150, to: 230, length: 0.4, type: 'triangle', level: 0.36, wobble: 14 }); tone({ from: 230, to: 170, at: 0.38, length: 0.7, type: 'triangle', level: 0.32, wobble: 12 }); [698.46, 880, 1046.5, 1396.91].forEach((freq, i) => wood(freq, 0.7 + i * 0.14, 0.24)); },
  };

  return { play, start, stop, pause, resume, setMuted, unlock, preload: index => { const track = TRACKS[index]; if (track) void fetchMusic(track).catch(() => { track.bytes = null; }); }, get muted() { return muted; } };
};
