/* Âm thanh tổng hợp bằng WebAudio — không cần file asset */
const MUTE_KEY = "neonhop_muted";

let ctx = null;
let muted = (() => {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
})();

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone({ type = "sine", from, to = from, dur = 0.12, vol = 0.18, delay = 0 }) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.25, vol = 0.25, cutoff = 1800 }) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cutoff;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export const sfx = {
  flap: () => tone({ type: "triangle", from: 380, to: 720, dur: 0.09, vol: 0.14 }),
  point: () => {
    tone({ type: "square", from: 880, dur: 0.07, vol: 0.07 });
    tone({ type: "square", from: 1320, dur: 0.1, vol: 0.07, delay: 0.07 });
  },
  milestone: () => [523, 659, 784, 1047].forEach((f, i) =>
    tone({ type: "square", from: f, dur: 0.09, vol: 0.06, delay: i * 0.07 })),
  hit: () => { noise({ dur: 0.22, vol: 0.3, cutoff: 2400 }); tone({ type: "sawtooth", from: 180, to: 60, dur: 0.2, vol: 0.12 }); },
  die: () => tone({ type: "sine", from: 600, to: 90, dur: 0.55, vol: 0.14, delay: 0.15 }),
  record: () => [659, 784, 988, 1319].forEach((f, i) =>
    tone({ type: "triangle", from: f, dur: 0.16, vol: 0.12, delay: i * 0.1 })),
};

export function isMuted() { return muted; }
export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* ignore */ }
}
