/* Âm thanh tổng hợp bằng WebAudio — không cần file asset */
const MUTE_KEY = "skywar_muted";
let ctx = null;
let muted = (() => { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } })();

/** Bộ phát âm dùng chung cho hiệu ứng và nhạc nền; null nếu trình duyệt không hỗ trợ */
export function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone({ type = "square", from, to = from, dur = 0.1, vol = 0.1, delay = 0 }) {
  if (muted) return;
  const a = audioContext();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.3, vol = 0.25, cutoff = 1200 }) {
  if (muted) return;
  const a = audioContext();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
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
  shoot: () => tone({ from: 900, to: 300, dur: 0.06, vol: 0.035 }),
  hit: () => { noise({ dur: 0.12, vol: 0.22, cutoff: 2600 }); tone({ type: "sawtooth", from: 220, to: 90, dur: 0.12, vol: 0.06 }); },
  bump: () => noise({ dur: 0.18, vol: 0.25, cutoff: 600 }),
  explode: () => { noise({ dur: 0.9, vol: 0.4, cutoff: 900 }); tone({ type: "sine", from: 160, to: 40, dur: 0.8, vol: 0.18 }); },
  pickup: () => [660, 880, 1320].forEach((f, i) => tone({ type: "triangle", from: f, dur: 0.08, vol: 0.09, delay: i * 0.06 })),
  empty: () => tone({ type: "square", from: 180, to: 140, dur: 0.04, vol: 0.05 }),
  ammo: () => [440, 440].forEach((f, i) => tone({ type: "square", from: f, to: f * 1.5, dur: 0.05, vol: 0.06, delay: i * 0.08 })),
  shieldBreak: () => { noise({ dur: 0.25, vol: 0.18, cutoff: 4000 }); [1400, 900, 600].forEach((f, i) => tone({ type: "triangle", from: f, to: f * 0.6, dur: 0.12, vol: 0.07, delay: i * 0.05 })); },
  beep: (hi) => tone({ type: "square", from: hi ? 1046 : 523, dur: hi ? 0.25 : 0.12, vol: 0.06 }),
  zone: () => [392, 311, 392, 311].forEach((f, i) => tone({ type: "square", from: f, dur: 0.16, vol: 0.07, delay: i * 0.2 })),
  missile: () => { noise({ dur: 0.5, vol: 0.16, cutoff: 1800 }); tone({ type: "sawtooth", from: 180, to: 520, dur: 0.35, vol: 0.06 }); },
  locked: () => [988, 988, 988].forEach((f, i) => tone({ type: "square", from: f, dur: 0.07, vol: 0.06, delay: i * 0.12 })),
  stealth: () => [880, 660, 440].forEach((f, i) => tone({ type: "sine", from: f, to: f * 0.7, dur: 0.14, vol: 0.09, delay: i * 0.07 })),
  emote: k => [[660, 880, 990], [520, 440, 330], [740, 620, 740]][k - 1].forEach((f, i) => tone({ type: "triangle", from: f, dur: 0.08, vol: 0.06, delay: i * 0.07 })),
  count: () => [880, 1320].forEach((f, i) => tone({ type: "square", from: f, dur: 0.06, vol: 0.045, delay: i * 0.05 })),
  restart: () => {
    tone({ type: "square", from: 880, to: 110, dur: 0.45, vol: 0.05 });
    [262, 392, 523, 784].forEach((f, i) => tone({ type: "square", from: f, dur: 0.09, vol: 0.05, delay: 0.6 + i * 0.09 }));
  },
  star: () => [784, 1175, 1568].forEach((f, i) => tone({ type: "triangle", from: f, dur: 0.14, vol: 0.1, delay: i * 0.07 })),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: "triangle", from: f, dur: 0.16, vol: 0.1, delay: i * 0.1 })),
};

export function isMuted() { return muted; }
export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* ignore */ }
}
