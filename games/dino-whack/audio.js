// 배경 음악과 효과음. 효과음은 파일 없이 브라우저에서 바로 만든다.
window.createDinoWhackAudio = () => {
  'use strict';

  // 공룡알 받기 게임의 같은 지역 곡이다. 스테이지마다 한 곡. 모두 16마디이고 빠르기만 다르다. (tools/make_egg_catch_bgm.mjs)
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

  // 배경 음악과 같은 바장조 다섯 음. 잇달아 잡을수록 높아진다.
  const SCALE = [349.23, 392, 440, 523.25, 587.33, 698.46, 783.99, 880, 1046.5, 1174.66, 1396.91];
  // 주름이 눌렸다 펴지는 뿅 소리
  const squeak = (high = 1, level = 0.3) => {
    tone({ from: 420 * high, to: 1750 * high, length: 0.085, type: 'square', level: level * 0.5, lowpass: 3600, attack: 0.002 });
    tone({ from: 620 * high, to: 1500 * high, length: 0.1, type: 'triangle', level });
    tone({ from: 1350 * high, to: 760 * high, at: 0.1, length: 0.12, type: 'triangle', level: level * 0.6 });
    hiss({ from: 2200, to: 900, length: 0.06, level: 0.16 });
  };
  const play = {
    tap() { wood(698.46, 0, 0.22); },
    count() { wood(523.25, 0, 0.34); },
    go() { for (const [freq, at] of [[1046.5, 0], [1396.91, 0.02], [1760, 0.04]]) wood(freq, at, 0.3); },
    pop() { tone({ from: 300, to: 620, length: 0.09, level: 0.16 }); },
    launch() { tone({ from: 110, to: 46, length: 0.34, level: 0.4 }); hiss({ from: 300, to: 1900, length: 0.5, level: 0.2 }); tone({ from: 320, to: 980, length: 0.42, type: 'triangle', level: 0.11 }); },
    bonk(combo = 1) { squeak(1 + Math.min(combo, 20) * 0.012); tone({ from: 190, to: 80, length: 0.13, level: 0.34 }); wood(SCALE[Math.min(SCALE.length - 1, (combo - 1) % SCALE.length)], 0.07, 0.24); },
    tough() { squeak(0.72, 0.24); tone({ from: 740, to: 600, at: 0.02, length: 0.16, type: 'triangle', level: 0.2 }); },
    hat() { squeak(0.9, 0.24); tone({ from: 500, to: 1400, at: 0.05, length: 0.3, type: 'triangle', level: 0.16 }); },
    miss() { hiss({ from: 1300, to: 420, length: 0.13, level: 0.15 }); tone({ from: 150, to: 90, at: 0.05, length: 0.09, level: 0.2 }); },
    gold() { [1046.5, 1396.91, 1760, 2093].forEach((freq, n) => { wood(freq, 0.06 + n * 0.06, 0.24); tone({ from: freq * 2, at: 0.06 + n * 0.06, length: 0.4, level: 0.04 }); }); },
    streak() { [698.46, 880, 1046.5, 1396.91].forEach((freq, n) => wood(freq, 0.1 + n * 0.07, 0.3)); },
    cry() { squeak(0.8, 0.16); for (const at of [0.1, 0.42, 0.74]) tone({ from: 760, to: 470, at, length: 0.28, type: 'triangle', level: 0.24, wobble: 50, attack: 0.03 }); },
    puff() { hiss({ type: 'lowpass', from: 1500, to: 260, length: 0.5, level: 0.34 }); tone({ from: 210, to: 120, length: 0.2, level: 0.24 }); },
    burn() { hiss({ type: 'highpass', from: 2600, to: 4600, length: 0.8, level: 0.16 }); tone({ from: 820, to: 1400, length: 0.14, type: 'triangle', level: 0.26 }); tone({ from: 1400, to: 420, at: 0.14, length: 0.3, type: 'triangle', level: 0.24 }); },
    blocked() { hiss({ type: 'highpass', from: 3000, to: 4200, length: 0.16, level: 0.1 }); },
    light() { [1396.91, 1760, 2093, 2793.83].forEach((freq, n) => tone({ from: freq, at: n * 0.05, length: 0.7, level: 0.08 })); wood(1046.5, 0, 0.26); },
    ready() { [783.99, 1046.5, 1396.91].forEach((freq, n) => { wood(freq, n * 0.07, 0.24); tone({ from: freq * 2, at: n * 0.07, length: 0.3, level: 0.04 }); }); },
    wind() { tone({ from: 180, to: 720, length: 0.32, type: 'triangle', level: 0.2 }); hiss({ from: 400, to: 1800, length: 0.32, level: 0.12 }); },
    slam() { tone({ from: 130, to: 34, length: 0.6, level: 0.7 }); hiss({ type: 'lowpass', from: 900, to: 90, length: 0.55, level: 0.5 }); squeak(0.5, 0.34); [523.25, 698.46, 880].forEach((freq, n) => wood(freq, 0.16 + n * 0.06, 0.28)); },
    rumble() { tone({ from: 70, to: 40, length: 1.1, level: 0.6, wobble: 10 }); hiss({ type: 'lowpass', from: 260, to: 120, length: 1.1, level: 0.4 }); },
    roar() { tone({ from: 130, to: 210, length: 0.25, type: 'sawtooth', level: 0.2, lowpass: 900, wobble: 20 }); tone({ from: 210, to: 84, at: 0.24, length: 0.75, type: 'sawtooth', level: 0.24, lowpass: 800, wobble: 26 }); hiss({ type: 'lowpass', from: 900, to: 240, length: 0.9, level: 0.2 }); },
    paw() { squeak(0.62, 0.3); tone({ from: 260, to: 110, length: 0.2, level: 0.3 }); },
    dizzy() { for (let n = 0; n < 5; n++) tone({ from: 980 - n * 90, to: 1240 - n * 90, at: 0.12 + n * 0.11, length: 0.12, type: 'triangle', level: 0.14 }); tone({ from: 110, to: 50, length: 0.35, level: 0.5 }); },
    head(n = 1) { squeak(0.6 + n * 0.07, 0.32); tone({ from: 150, to: 64, length: 0.2, level: 0.46 }); },
    hurry() { wood(1046.5, 0, 0.2); },
    clear() {
      const melody = [[698.46, 0], [880, 0.14], [1046.5, 0.28], [1396.91, 0.42], [1174.66, 0.7], [1396.91, 0.84], [1760, 0.98]];
      melody.forEach(([freq, at], n) => {
        wood(freq, at, 0.36);
        tone({ from: freq, at, length: n === 6 ? 1.1 : 0.22, type: 'triangle', level: 0.16, attack: 0.012 });
      });
      for (const freq of [349.23, 440, 523.25]) tone({ from: freq, at: 0.98, length: 1.4, type: 'triangle', level: 0.12, attack: 0.03 });
    },
    star(n) { wood([1046.5, 1318.5, 1760][n], 0, 0.36); tone({ from: 2637, at: 0.03, length: 0.4, level: 0.05 }); },
    over() { [[523.25, 0], [466.16, 0.2], [440, 0.4], [349.23, 0.62]].forEach(([freq, at]) => wood(freq, at, 0.3)); },
  };

  return { play, start, stop, pause, resume, setMuted, unlock, preload: index => { const track = TRACKS[index]; if (track) void fetchMusic(track).catch(() => { track.bytes = null; }); }, get muted() { return muted; } };
};
