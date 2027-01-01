// 효과음. 파일 없이 브라우저에서 바로 만든다. side는 소리가 나는 쪽(-1 왼쪽, 1 오른쪽)이다.
window.createTreeClimbAudio = () => {
  'use strict';

  let context = null;
  let master;
  let noise;
  let muted = false;

  function ready() {
    if (context) return context;
    context = new (window.AudioContext || window.webkitAudioContext)();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.7;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return context;
  }
  const unlock = () => { try { ready(); void context.resume().catch(() => {}); } catch { /* 소리 없이도 놀 수 있다 */ } };
  const pause = () => { if (context) void context.suspend().catch(() => {}); };
  function setMuted(value) {
    muted = value;
    if (context) master.gain.setTargetAtTime(muted ? 0 : 0.7, context.currentTime, 0.03);
  }

  let pan = 0; // 지금 내는 소리의 자리와 크기
  let volume = 1;
  const live = () => context && !muted && context.state === 'running';
  function out(gain, start, level, length, attack = 0.005) {
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    if (pan && context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = pan * 0.7;
      gain.connect(panner).connect(master);
    } else gain.connect(master);
  }
  function tone({ from, to = from, at = 0, length = 0.2, type = 'sine', level = 0.3, attack, wobble = 0, lowpass = 0 }) {
    if (!live()) return;
    const start = context.currentTime + at;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + length * 0.85);
    if (wobble) {
      const lfo = context.createOscillator();
      const depth = context.createGain();
      lfo.frequency.value = 9;
      depth.gain.value = wobble;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + length);
    }
    let last = osc;
    if (lowpass) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      last = osc.connect(filter);
    }
    last.connect(gain);
    out(gain, start, level, length, attack);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }
  function hiss({ at = 0, length = 0.2, level = 0.2, from = 800, to = from, q = 0.8, type = 'bandpass', attack }) {
    if (!live()) return;
    const start = context.currentTime + at;
    const node = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    node.buffer = noise;
    node.loop = true;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    node.connect(filter).connect(gain);
    out(gain, start, level, length, attack);
    node.start(start, Math.random() * 0.5);
    node.stop(start + length + 0.02);
  }
  const wood = (freq, at = 0, level = 0.34) => {
    tone({ from: freq, at, length: 0.42, level });
    tone({ from: freq * 3.93, at, length: 0.12, level: level * 0.3 });
  };

  const sounds = {
    tap() { wood(698.46, 0, 0.22); },
    count() { wood(523.25, 0, 0.34); },
    go() { for (const [freq, at] of [[1046.5, 0], [1318.5, 0.02], [1568, 0.04]]) wood(freq, at, 0.3); },
    // 나무를 짚는 소리. 오른손과 왼손이 조금 다르다
    grab(hand) { hiss({ type: 'lowpass', from: hand ? 1100 : 900, to: 260, length: 0.07, level: 0.2 }); tone({ from: hand ? 236 : 210, to: 150, length: 0.08, level: 0.12 }); },
    side() { hiss({ from: 700, to: 1500, length: 0.12, level: 0.13 }); },
    bump() {
      tone({ from: 190, to: 70, length: 0.22, level: 0.5 });
      tone({ from: 920, to: 480, at: 0.02, length: 0.12, type: 'square', level: 0.09, lowpass: 2400 });
      tone({ from: 440, to: 700, at: 0.14, length: 0.26, type: 'triangle', level: 0.15, wobble: 40 });
    },
    slide(seconds) {
      tone({ from: 1250, to: 290, length: seconds, type: 'triangle', level: 0.24, attack: 0.05, wobble: 26 });
      hiss({ from: 2600, to: 700, length: seconds, level: 0.13, attack: 0.08 });
    },
    landed() { tone({ from: 150, to: 62, length: 0.18, level: 0.34 }); hiss({ type: 'lowpass', from: 900, to: 200, length: 0.16, level: 0.2 }); },
    ready() { [783.99, 1046.5, 1318.5].forEach((freq, i) => { wood(freq, i * 0.07, 0.26); tone({ from: freq * 2, at: i * 0.07, length: 0.3, level: 0.04 }); }); },
    warn() { for (const at of [0, 0.16]) tone({ from: 988, to: 880, at, length: 0.11, type: 'square', level: 0.1, lowpass: 2600 }); },
    skid() { hiss({ type: 'highpass', from: 4200, to: 2400, length: 0.26, level: 0.1, attack: 0.03 }); tone({ from: 1500, to: 900, length: 0.22, level: 0.05 }); },
    fly() {
      hiss({ from: 380, to: 2600, length: 0.6, level: 0.26, attack: 0.04 });
      tone({ from: 330, to: 990, length: 0.5, type: 'triangle', level: 0.24 });
      for (let i = 0; i < 6; i++) hiss({ from: 620, to: 300, at: 0.45 + i * 0.4, length: 0.2, level: 0.15, attack: 0.05 });
    },
    win() {
      const melody = [[523.25, 0], [659.25, 0.14], [783.99, 0.28], [1046.5, 0.42], [880, 0.7], [1046.5, 0.84], [1318.5, 0.98]];
      melody.forEach(([freq, at], i) => {
        wood(freq, at, 0.36);
        tone({ from: freq, at, length: i === 6 ? 1.1 : 0.22, type: 'triangle', level: 0.16, attack: 0.012 });
      });
      for (const freq of [261.63, 329.63, 392]) tone({ from: freq, at: 0.98, length: 1.4, type: 'triangle', level: 0.12, attack: 0.03 });
    },
    chest() { [1568, 1975.5, 2349.3, 3136].forEach((freq, i) => tone({ from: freq, at: i * 0.06, length: 0.5, level: 0.07 })); hiss({ type: 'highpass', from: 3600, to: 6000, length: 0.4, level: 0.06 }); },
    lose() { [[523.25, 0], [466.16, 0.2], [440, 0.4], [349.23, 0.62]].forEach(([freq, at]) => wood(freq, at, 0.28)); },
  };
  function play(name, { side = 0, level = 1, value } = {}) {
    if (!live()) return;
    pan = side;
    volume = level;
    sounds[name](value);
    pan = 0;
    volume = 1;
  }
  return { play, unlock, pause, resume: unlock, setMuted, get muted() { return muted; } };
};
