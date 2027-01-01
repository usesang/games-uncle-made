// 배경 음악과 효과음. 효과음은 파일 없이 브라우저에서 만든다.
// 음악은 곡마다 두 겹이다. 거대해지면 둘째 겹(북과 금관)이 더해진다. (tools/make_mega_sortie_bgm.mjs)
export function makeAudio() {
  const TRACKS = { hangar: [84, 8], city: [132, 16], sea: [120, 16], sky: [144, 16] }; // 빠르기, 마디 수
  const MUSIC = 0.5;
  let context = null;
  let master;
  let sfx;
  let echo;
  let bus;
  let noise;
  let playing = null;
  let wanted = null;
  let muted = false;
  let power = 0;
  const store = {};

  function ready() {
    if (context) return context;
    context = new (window.AudioContext || window.webkitAudioContext)();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -9; limit.ratio.value = 9; limit.attack.value = 0.002; limit.release.value = 0.16;
    master.connect(limit).connect(context.destination);
    sfx = context.createGain();
    sfx.gain.value = 0.7;
    sfx.connect(master);
    bus = context.createGain();
    bus.gain.value = MUSIC;
    bus.connect(master);
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 넓은 전장의 울림
    const len = Math.floor(context.sampleRate * 1.9);
    const room = context.createBuffer(2, len, context.sampleRate);
    for (let c = 0; c < 2; c++) { const r = room.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { const t = i / len; low += ((Math.random() * 2 - 1) - low) * (0.5 - t * 0.42); r[i] = low * (1 - t) ** 3.2 * (i < 900 ? i / 900 : 1); } }
    echo = context.createConvolver();
    echo.buffer = room;
    const wet = context.createGain();
    wet.gain.value = 0.55;
    echo.connect(wet).connect(sfx);
    return context;
  }
  const on = () => context && !muted && context.state === 'running';
  const fade = (param, value, seconds) => { const now = context.currentTime; param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); param.linearRampToValueAtTime(value, now + seconds); };

  // ── 음악 ────────────────────────────────────────────────
  const fetchOne = file => (store[file] ||= { bytes: fetch(`assets/audio/${file}.mp3`).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }) });
  const load = file => { const s = fetchOne(file); s.buffer ||= s.bytes.then(b => ready().decodeAudioData(b)).catch(error => { console.warn('배경 음악 없이 계속합니다.', error); delete store[file]; return null; }); return s.buffer; };
  const preload = name => { void fetchOne(name).bytes.catch(() => {}); if (name !== 'hangar') void fetchOne(`${name}-giant`).bytes.catch(() => {}); };
  async function music(name) {
    wanted = name;
    ready();
    void context.resume().catch(() => {});
    if (playing && playing.name !== name) hush();
    if (!name || playing) return;
    const list = await Promise.all([load(name), name === 'hangar' ? null : load(`${name}-giant`)]);
    if (wanted !== name || playing || !list[0]) return;
    const [bpm, bars] = TRACKS[name];
    const seconds = bars * 240 / bpm;
    const at = context.currentTime + 0.06;
    const out = context.createGain();
    out.gain.value = 0;
    out.connect(bus);
    const layers = list.filter(Boolean).map((buffer, i) => {
      const s = context.createBufferSource();
      const g = context.createGain();
      s.buffer = buffer;
      s.loop = true;
      const lead = buffer.duration > seconds + 0.02 ? 0.0251 : 0; // MP3 앞의 빈 소리를 지우지 않는 브라우저가 있다
      s.loopStart = lead;
      s.loopEnd = Math.min(buffer.duration, lead + seconds);
      g.gain.value = i ? power : 1;
      s.connect(g).connect(out);
      s.start(at, lead);
      return { s, g };
    });
    playing = { name, out, layers };
    fade(out.gain, 1, 0.7);
  }
  function hush(time = 0.6) {
    const old = playing;
    playing = null;
    if (!old) return;
    fade(old.out.gain, 0, time);
    for (const l of old.layers) l.s.stop(context.currentTime + time + 0.05);
  }
  function layer(value) { power = value; if (playing?.layers[1]) fade(playing.layers[1].g.gain, value, value ? 0.25 : 1.4); }
  const duck = (level, time) => { if (!context) return; fade(bus.gain, MUSIC * level, 0.08); setTimeout(() => context && fade(bus.gain, MUSIC, 0.9), time * 1000); };

  // ── 효과음 ──────────────────────────────────────────────
  function out(level, pan = 0, wet = 0.3) {
    const g = context.createGain();
    g.gain.value = level;
    let node = g;
    if (pan && context.createStereoPanner) { const p = context.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); node = p; }
    node.connect(sfx);
    if (wet) { const w = context.createGain(); w.gain.value = wet; node.connect(w).connect(echo); }
    return g;
  }
  function tone(to, { from, end = from, at = 0, length = 0.2, type = 'sine', level = 0.3, attack = 0.004 }) {
    const t = context.currentTime + at;
    const o = context.createOscillator();
    const g = context.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (end !== from) o.frequency.exponentialRampToValueAtTime(Math.max(18, end), t + length * 0.85);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, t + length);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + length + 0.03);
  }
  function hiss(to, { from, end = from, at = 0, length = 0.3, type = 'lowpass', q = 0.8, level = 0.4, attack = 0.003 }) {
    const t = context.currentTime + at;
    const s = context.createBufferSource();
    const f = context.createBiquadFilter();
    const g = context.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    if (end !== from) f.frequency.exponentialRampToValueAtTime(Math.max(30, end), t + length * 0.9);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, t + length);
    s.connect(f).connect(g).connect(to);
    s.start(t, Math.random());
    s.stop(t + length + 0.03);
  }
  const last = {};
  // 같은 소리가 한꺼번에 겹치면 시끄러우니 사이를 둔다
  const gate = (name, gap) => { if (!on()) return false; const now = context.currentTime; if (now - (last[name] ?? -9) < gap) return false; last[name] = now; return true; };
  const r = (a, b) => a + Math.random() * (b - a);
  let beam = null;
  let rise = null;
  let hum = null;
  const play = {
    ui() { if (!gate('ui', 0.04)) return; const o = out(0.5, 0, 0.1); tone(o, { from: 620, end: 980, length: 0.09, type: 'triangle', level: 0.3 }); hiss(o, { from: 3200, length: 0.04, type: 'highpass', level: 0.14 }); },
    pick() { if (!gate('pick', 0.1)) return; const o = out(0.8, 0, 0.7); hiss(o, { from: 900, end: 120, length: 0.5, level: 0.5 }); tone(o, { from: 74, end: 42, length: 0.7, level: 0.7 }); tone(o, { from: 220, length: 0.5, type: 'sawtooth', level: 0.07, at: 0.02 }); tone(o, { from: 330, length: 0.5, type: 'sawtooth', level: 0.06, at: 0.02 }); hiss(o, { from: 5200, end: 2400, length: 0.16, type: 'bandpass', q: 3, level: 0.3, at: 0.05 }); },
    launch() { if (!on()) return; const o = out(0.9, 0, 0.8); hiss(o, { from: 120, end: 2600, length: 1.5, level: 0.5, attack: 0.9 }); tone(o, { from: 46, end: 130, length: 1.5, type: 'sawtooth', level: 0.3, attack: 0.8 }); tone(o, { from: 440, length: 0.3, type: 'square', level: 0.08 }); tone(o, { from: 440, length: 0.3, type: 'square', level: 0.08, at: 0.4 }); },
    cannon(big, kind) {
      if (kind === 'jet') { if (!gate('gun', 0.07)) return; const o = out(big ? 0.5 : 0.34, 0, 0.16); hiss(o, { from: 2600, end: 420, length: 0.1, level: 0.8 }); tone(o, { from: big ? 150 : 210, end: 60, length: 0.1, type: 'square', level: 0.3 }); return; }
      if (!gate('cannon', 0.05)) return;
      const o = out(big ? 1.15 : kind === 'ship' ? 0.75 : 0.95, 0, 0.75);
      hiss(o, { from: big ? 5200 : 4200, end: 160, length: big ? 0.75 : 0.5, level: 1 });
      tone(o, { from: big ? 105 : 130, end: 28, length: big ? 0.95 : 0.6, level: 1.1 });
      tone(o, { from: 62, end: 24, length: big ? 1.3 : 0.8, type: 'triangle', level: 0.7 });
      hiss(o, { from: 1800, end: 900, length: 0.05, type: 'bandpass', q: 1, level: 1.3 });
      if (kind === 'tank') { hiss(o, { from: 3600, length: 0.05, type: 'bandpass', q: 9, level: 0.5, at: 0.34 }); tone(o, { from: 1250, end: 900, length: 0.1, type: 'square', level: 0.05, at: 0.34 }); }
    },
    missile(big, n) { if (!gate('missile', 0.1)) return; const o = out(0.62, 0, 0.5); for (let i = 0; i < Math.min(6, n); i++) { const at = i * 0.055; hiss(o, { from: r(500, 800), end: r(2600, 4200), length: 0.75, type: 'bandpass', q: 1.1, level: 0.42, at, attack: 0.05 }); hiss(o, { from: 1500, end: 300, length: 0.16, level: 0.35, at }); } if (big) tone(o, { from: 70, end: 34, length: 0.8, level: 0.8 }); },
    laser(active, big) {
      if (!active || !on()) { if (beam) { const b = beam; beam = null; fade(b.g.gain, 0, 0.1); for (const s of b.list) s.stop(context.currentTime + 0.14); } return; }
      if (beam) return;
      const g = out(0, 0, 0.35);
      const f = context.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = big ? 3400 : 2600; f.Q.value = 3;
      f.connect(g);
      const list = (big ? [55, 82.5, 110.6, 221, 441] : [110, 220.8, 331, 663]).map((hz, i) => { const s = context.createOscillator(); const v = context.createGain(); s.type = 'sawtooth'; s.frequency.value = hz; v.gain.value = 0.22 / (1 + i * 0.4); s.connect(v).connect(f); s.start(); return s; });
      const wob = context.createOscillator(); const amt = context.createGain(); wob.frequency.value = big ? 23 : 31; amt.gain.value = 900; wob.connect(amt).connect(f.frequency); wob.start(); list.push(wob);
      fade(g.gain, big ? 0.55 : 0.34, 0.05);
      hiss(out(0.5), { from: 6000, end: 1200, length: 0.2, type: 'bandpass', q: 2, level: 0.6 });
      beam = { g, list };
    },
    boom(size, pan = 0, far = 0) {
      if (!gate(size > 6 ? 'bigboom' : 'boom', size > 6 ? 0.12 : 0.05)) return;
      const k = Math.min(1.25, 0.42 + size * 0.09) * (1 - far * 0.45);
      const o = out(k, pan, 0.7);
      hiss(o, { from: 2600 - far * 1400, end: 90, length: 0.45 + size * 0.09, level: 1 });
      tone(o, { from: 120 - Math.min(50, size * 5), end: 26, length: 0.45 + size * 0.08, level: 1 });
      hiss(o, { from: 420, end: 140, length: 0.7 + size * 0.1, level: 0.5, at: 0.06, attack: 0.05 });
      for (let i = 0; i < 2 + size * 0.4; i++) hiss(o, { from: r(1800, 4200), length: r(0.03, 0.09), type: 'bandpass', q: 6, level: 0.22, at: r(0.1, 0.5 + size * 0.05) });
    },
    clang(pan = 0) { if (!gate('clang', 0.06)) return; const o = out(0.3, pan, 0.4); for (const hz of [r(700, 900), r(1500, 1900), r(2600, 3100)]) tone(o, { from: hz, length: 0.16, type: 'triangle', level: 0.3 }); hiss(o, { from: 4200, length: 0.05, type: 'highpass', level: 0.3 }); },
    hurt(heavy) { if (!gate('hurt', 0.09)) return; const o = out(heavy ? 1 : 0.62, 0, 0.3); hiss(o, { from: 1500, end: 120, length: heavy ? 0.5 : 0.26, level: 0.9 }); tone(o, { from: heavy ? 95 : 150, end: 34, length: heavy ? 0.5 : 0.25, type: 'square', level: 0.34 }); tone(o, { from: r(380, 460), end: 300, length: 0.2, type: 'triangle', level: 0.3 }); },
    guard() { if (!gate('guard', 0.12)) return; const o = out(0.4, 0, 0.5); tone(o, { from: 1400, end: 600, length: 0.25, level: 0.3 }); tone(o, { from: 2100, end: 900, length: 0.2, level: 0.18 }); },
    foe(kind, pan, far) { if (!gate('foe', 0.07)) return; const o = out(0.24 * (1 - far * 0.5), pan, 0.5); if (kind === 'bolt' || kind === 'orb') { tone(o, { from: 1100, end: 260, length: 0.16, type: 'square', level: 0.34 }); } else { hiss(o, { from: 1600, end: 180, length: 0.3, level: 0.9 }); tone(o, { from: 130, end: 46, length: 0.25, level: 0.8 }); } },
    alarm() { if (!on()) return; const o = out(0.34, 0, 0.4); for (let i = 0; i < 4; i++) { tone(o, { from: 760, end: 560, length: 0.3, type: 'square', level: 0.24, at: i * 0.36 }); tone(o, { from: 380, end: 280, length: 0.3, type: 'sawtooth', level: 0.2, at: i * 0.36 }); } },
    warn() { if (!on()) return; const o = out(0.5, 0, 0.8); for (let i = 0; i < 3; i++) { tone(o, { from: 196, length: 0.55, type: 'sawtooth', level: 0.24, at: i * 0.75, attack: 0.06 }); tone(o, { from: 207.6, length: 0.55, type: 'sawtooth', level: 0.24, at: i * 0.75, attack: 0.06 }); tone(o, { from: 49, length: 0.7, level: 0.8, at: i * 0.75 }); } },
    zone() { if (!gate('zone', 0.3)) return; const o = out(0.26, 0, 0.3); for (let i = 0; i < 3; i++) tone(o, { from: 980, length: 0.08, type: 'square', level: 0.24, at: i * 0.15 }); },
    bossBeam() { if (!on()) return; const o = out(0.8, 0, 0.6); hiss(o, { from: 5200, end: 700, length: 0.95, type: 'bandpass', q: 0.8, level: 0.8 }); for (const hz of [58, 87, 174.6]) tone(o, { from: hz, end: hz * 0.8, length: 1, type: 'sawtooth', level: 0.3 }); },
    charge(active) {
      if (!active || !on()) { if (rise) { const b = rise; rise = null; fade(b.g.gain, 0, 0.12); for (const s of b.list) s.stop(context.currentTime + 0.16); } return; }
      if (rise) return;
      const g = out(0, 0, 0.5);
      const now = context.currentTime;
      const list = [60, 90, 180.6, 361].map((hz, i) => { const s = context.createOscillator(); const v = context.createGain(); s.type = i < 2 ? 'sawtooth' : 'triangle'; v.gain.value = 0.2; s.frequency.setValueAtTime(hz, now); s.frequency.exponentialRampToValueAtTime(hz * 4.5, now + 1.6); s.connect(v).connect(g); s.start(); return s; });
      fade(g.gain, 0.75, 1.3);
      rise = { g, list };
    },
    transform() {
      if (!on()) return;
      duck(0.25, 1.1);
      const o = out(1.3, 0, 1);
      tone(o, { from: 160, end: 22, length: 2.4, level: 1.2 });
      hiss(o, { from: 7000, end: 70, length: 1.9, level: 1 });
      for (const hz of [73.4, 110, 146.8, 220, 293.7]) { tone(o, { from: hz, length: 2.2, type: 'sawtooth', level: 0.17, attack: 0.03, at: 0.1 }); tone(o, { from: hz * 1.006, length: 2.2, type: 'sawtooth', level: 0.14, attack: 0.03, at: 0.1 }); }
      for (let i = 0; i < 7; i++) { hiss(o, { from: r(1200, 3400), length: 0.09, type: 'bandpass', q: 7, level: 0.7, at: 0.25 + i * 0.12 }); tone(o, { from: r(90, 170), end: 50, length: 0.16, type: 'square', level: 0.24, at: 0.25 + i * 0.12 }); }
    },
    shrink() { if (!on()) return; const o = out(0.6, 0, 0.6); tone(o, { from: 420, end: 70, length: 0.9, type: 'sawtooth', level: 0.2 }); hiss(o, { from: 2400, end: 200, length: 0.9, level: 0.5 }); },
    thunder() { if (!gate('thunder', 1.4)) return; const o = out(0.5, r(-0.5, 0.5), 0.9); const at = r(0.25, 0.8); hiss(o, { from: 1900, end: 60, length: 2.4, level: 0.8, at, attack: 0.03 }); hiss(o, { from: 300, end: 50, length: 3, level: 0.8, at: at + 0.25, attack: 0.2 }); },
    crunch() { if (!gate('crunch', 0.08)) return; const o = out(0.5, 0, 0.25); for (let i = 0; i < 5; i++) hiss(o, { from: r(700, 2600), length: r(0.05, 0.12), type: 'bandpass', q: 3, level: 0.9, at: i * 0.035 }); tone(o, { from: 110, end: 45, length: 0.2, type: 'square', level: 0.3 }); },
    splash(pan = 0) { if (!gate('splash', 0.1)) return; const o = out(0.5, pan, 0.4); hiss(o, { from: 900, end: 3200, length: 0.5, type: 'bandpass', q: 0.6, level: 0.7, attack: 0.05 }); hiss(o, { from: 500, end: 120, length: 0.7, level: 0.6 }); },
    step() { if (!gate('step', 0.15)) return; const o = out(0.85, 0, 0.6); tone(o, { from: 72, end: 24, length: 0.5, level: 1.1 }); hiss(o, { from: 600, end: 90, length: 0.4, level: 0.6 }); },
    kit() { if (!on()) return; const o = out(0.5, 0, 0.4); [523, 659, 784, 1047].forEach((hz, i) => tone(o, { from: hz, length: 0.22, type: 'triangle', level: 0.34, at: i * 0.06 })); },
    energy() { if (!on()) return; const o = out(0.42, 0, 0.5); [392, 587, 784].forEach((hz, i) => tone(o, { from: hz, length: 0.3, type: 'sawtooth', level: 0.14, at: i * 0.08 })); },
    overheat() { if (!on()) return; const o = out(0.42, 0, 0.2); hiss(o, { from: 5200, end: 1600, length: 0.8, type: 'highpass', level: 0.5 }); tone(o, { from: 220, end: 140, length: 0.3, type: 'square', level: 0.3 }); },
    wave() { if (!on()) return; const o = out(0.55, 0, 0.9); for (const hz of [146.8, 220, 293.7]) { tone(o, { from: hz, length: 0.9, type: 'sawtooth', level: 0.15, attack: 0.03 }); } tone(o, { from: 73, end: 36, length: 0.7, level: 1 }); },
    win() { if (!on()) return; duck(0.15, 3.6); const o = out(0.75, 0, 0.9); [[0, 293.7], [0.18, 293.7], [0.36, 293.7], [0.54, 440], [0.9, 392], [1.1, 440], [1.3, 587.3]].forEach(([at, hz], i, l) => { const length = i === l.length - 1 ? 2.2 : 0.34; for (const m of [0.5, 1, 1.5, 2.004]) tone(o, { from: hz * m, length, type: 'sawtooth', level: 0.13, at, attack: 0.015 }); }); for (const at of [0, 0.18, 0.36, 0.54, 1.3]) tone(o, { from: 95, end: 32, length: 0.6, level: 1, at }); },
    lose() { if (!on()) return; duck(0.2, 3); const o = out(0.7, 0, 0.9); [[0, 220], [0.5, 207.6], [1, 174.6], [1.6, 146.8]].forEach(([at, hz]) => { for (const m of [0.5, 1, 1.503]) tone(o, { from: hz * m, length: 1.1, type: 'sawtooth', level: 0.14, at, attack: 0.05 }); }); },
  };
  // 낮게 깔리는 엔진 소리
  function engine(kind, load = 0, size = 1) {
    if (!kind || !on()) { if (hum) { const h = hum; hum = null; fade(h.g.gain, 0, 0.3); for (const s of h.list) s.stop(context.currentTime + 0.35); } return; }
    if (!hum) {
      const g = out(0, 0, 0);
      const f = context.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 240; f.connect(g);
      const s = context.createBufferSource(); s.buffer = noise; s.loop = true;
      const v = context.createGain(); v.gain.value = kind === 'jet' ? 0.9 : 0.5; s.connect(v).connect(f); s.start();
      const list = [s, ...[38, 57.4].map(hz => { const o = context.createOscillator(); const q = context.createGain(); o.type = 'sawtooth'; o.frequency.value = hz; q.gain.value = kind === 'jet' ? 0.1 : 0.32; o.connect(q).connect(f); o.start(); return o; })];
      hum = { g, f, list };
      fade(g.gain, 0.16, 0.5);
    }
    hum.f.frequency.setTargetAtTime((kind === 'jet' ? 520 : 170) + load * (kind === 'jet' ? 700 : 190), context.currentTime, 0.12);
    hum.list.slice(1).forEach((o, i) => o.frequency.setTargetAtTime([38, 57.4][i] * (1 + load * 0.45) / size ** 0.35, context.currentTime, 0.15));
  }
  return {
    play, music, hush, layer, preload, engine,
    unlock() { ready(); void context.resume().catch(() => {}); },
    pause() { play.laser(false); play.charge(false); engine(null); if (context) void context.suspend().catch(() => {}); },
    resume() { if (context) void context.resume().catch(() => {}); },
    mute(value) { muted = value; if (context) fade(master.gain, muted ? 0 : 1, 0.08); },
    get muted() { return muted; },
    get state() { return { name: playing?.name ?? null, power, context: context?.state ?? null }; },
  };
}
