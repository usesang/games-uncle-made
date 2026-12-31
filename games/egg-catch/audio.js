// 배경 음악과 효과음. 효과음은 파일 없이 브라우저에서 바로 만든다.
window.createEggCatchAudio = () => {
  'use strict';

  const MUSIC = 'assets/audio/01-meadow.mp3';
  const LOOP_SECONDS = (16 * 4 * 60) / 116;
  const MUSIC_LEVEL = 0.3;
  let context = null;
  let master;
  let sfx;
  let musicBus;
  let noiseBuffer;
  let source = null;
  let bufferPromise = null;
  let bytesPromise = null;
  let muted = false;
  let wanted = false;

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
    musicBus.gain.value = 0;
    musicBus.connect(master);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return context;
  }
  // 파일은 미리 받아 두고, 소리 장치는 사용자가 시작을 누른 뒤에 켠다
  const fetchMusic = () => (bytesPromise ||= fetch(MUSIC).then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.arrayBuffer();
  }));
  function loadMusic() {
    bufferPromise ||= fetchMusic().then(bytes => ready().decodeAudioData(bytes)).catch(error => {
      console.warn('배경 음악 없이 계속합니다.', error);
      bufferPromise = bytesPromise = null;
      return null;
    });
    return bufferPromise;
  }
  const fade = (param, value, seconds) => {
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + seconds);
  };

  function start() {
    wanted = true;
    ready();
    void context.resume().catch(() => {});
    void loadMusic().then(buffer => {
      if (!buffer || !wanted) return;
      if (!source) {
        source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        // MP3 앞에 붙는 짧은 빈 소리를 지우지 않는 브라우저에서는 그만큼 건너뛴다
        const padded = buffer.duration > LOOP_SECONDS + 0.02;
        source.loopStart = padded ? 0.0251 : 0;
        source.loopEnd = Math.min(buffer.duration, source.loopStart + LOOP_SECONDS);
        source.connect(musicBus);
        source.start(0, source.loopStart);
      }
      fade(musicBus.gain, MUSIC_LEVEL, 0.6);
    });
  }
  function stop() {
    wanted = false;
    if (!source) return;
    const old = source;
    source = null;
    fade(musicBus.gain, 0, 0.5);
    old.stop(context.currentTime + 0.55);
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
  };

  return { play, start, stop, pause, resume, setMuted, preload: () => void fetchMusic().catch(() => { bytesPromise = null; }), get muted() { return muted; } };
};
