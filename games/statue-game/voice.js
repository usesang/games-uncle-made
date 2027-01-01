// 한국어 음성과 효과음. 음성은 기기에 있는 것을 쓰고, 없으면 효과음과 글자로만 알린다.
const synth = window.speechSynthesis;
let voice = null;
let current = null;
let context = null;

const pick = () => {
  const korean = (synth?.getVoices() ?? []).filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ko"));
  voice = korean.find((v) => v.localService && /yuna|유나|heami|google/i.test(v.name)) ?? korean.find((v) => v.localService) ?? korean[0] ?? null;
};
pick();
synth?.addEventListener?.("voiceschanged", pick);

export const hasVoice = () => Boolean(voice);

// 아이폰은 손가락으로 누른 순간에 한 번 소리를 내야 그 뒤로 소리가 난다
export function wakeSound() {
  // 소리를 못 내는 기기에서도 글자만으로 놀 수 있어야 한다
  try {
    context ||= new (window.AudioContext || window.webkitAudioContext)();
    context.resume?.()?.catch?.(() => {});
    if (synth && !synth.speaking) { const u = new SpeechSynthesisUtterance(" "); u.lang = "ko-KR"; u.volume = 0; synth.speak(u); }
  } catch (e) { console.warn("소리 없이 진행", e); }
  pick();
}

export function hush() {
  synth?.cancel();
  current?.();
  current = null;
}

const guess = (text, rate) => 500 + (text.replace(/[\s,!?.]/g, "").length * 190) / rate;

// 말이 끝나면 풀린다. 끝났다는 신호를 주지 않는 기기가 있어 어림한 시간이 지나도 풀린다.
export function say(text, { rate = 1, pitch = 1 } = {}) {
  hush();
  return new Promise((resolve) => {
    let timer = 0;
    let started = false;
    const done = () => { clearTimeout(timer); if (current === done) current = null; resolve(); };
    current = done;
    if (!synth || !voice) { timer = setTimeout(done, guess(text, rate)); return; }
    const u = new SpeechSynthesisUtterance(text);
    Object.assign(u, { lang: "ko-KR", rate, pitch, volume: 1 });
    try { u.voice = voice; } catch { /* 목소리를 못 고르면 한국어 기본 음성으로 말한다 */ }
    u.onstart = () => { started = true; clearTimeout(timer); timer = setTimeout(done, guess(text, rate) * 2.2); };
    u.onend = done;
    u.onerror = () => { if (!started) { clearTimeout(timer); timer = setTimeout(done, guess(text, rate)); } else done(); };
    say.keep = u; // 말하는 동안 지워지면 끝났다는 신호가 오지 않는다
    timer = setTimeout(done, guess(text, rate) + 1500);
    // 바로 앞의 cancel과 붙으면 말을 건너뛰는 기기가 있다
    setTimeout(() => { if (current === done) synth.speak(u); }, 40);
  });
}

function note(freq, at, length, type = "triangle", gain = 0.35, to = freq) {
  if (!context) return;
  const t = context.currentTime + at, o = context.createOscillator(), g = context.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(context.destination);
  o.start(t);
  o.stop(t + length + 0.02);
}

export const sound = {
  turn() { note(330, 0, 0.12, "square", 0.3, 660); note(880, 0.11, 0.4, "square", 0.32); },
  back() { note(523, 0, 0.16, "sine", 0.3); note(392, 0.13, 0.25, "sine", 0.3); },
  out() { note(300, 0, 0.5, "sawtooth", 0.28, 90); },
  tick() { note(740, 0, 0.09, "sine", 0.3); },
  snap() { note(1500, 0, 0.05, "square", 0.15); note(900, 0.07, 0.06, "square", 0.15); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => note(f, i * 0.13, 0.3, "triangle", 0.4)); },
  lose() { [440, 392, 330, 262].forEach((f, i) => note(f, i * 0.2, 0.35, "triangle", 0.35)); },
};
