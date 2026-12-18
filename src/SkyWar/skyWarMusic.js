/* ─────────────────────────────────────────────
   Sky War: nhạc nền chiptune.
   Nhạc: "5 Chiptunes (Action)" của Juhani Junkala (SubspaceAudio), giấy phép CC0,
   opengameart.org/content/5-chiptunes-action
   Chỉ tải bài đang cần; tắt nhạc thì không tải gì.
───────────────────────────────────────────── */
import titleUrl from "./assets/music/title.mp3?url";
import level1Url from "./assets/music/level1.mp3?url";
import level2Url from "./assets/music/level2.mp3?url";
import level3Url from "./assets/music/level3.mp3?url";
import { audioContext, isMuted } from "./skyWarSound";

/* loop = độ dài đúng một vòng (giây), đo từ bản WAV gốc. File mp3 chạy quá điểm lặp một đoạn
   và đoạn thừa trùng với đầu bài, nên lặp từ LOOP_FROM bất kỳ cũng liền mạch. */
const TRACKS = {
  title: { url: titleUrl, loop: 498071 / 44100 },
  level1: { url: level1Url, loop: 3274608 / 44100 },
  level2: { url: level2Url, loop: 3210313 / 44100 },
  level3: { url: level3Url, loop: 3611603 / 44100 },
};
const LOOP_FROM = 0.1;
const FADE = 0.6; // s
const TENSE_RATE = 1.12; // bo đang thu: nhạc nhanh và cao hơn

/** Các mức âm lượng, bấm nút để chuyển vòng */
export const MUSIC_LEVELS = [
  { name: "Tắt", gain: 0 },
  { name: "Nhỏ", gain: 0.05 },
  { name: "Vừa", gain: 0.1 },
  { name: "To", gain: 0.18 },
];
const LEVEL_KEY = "skywar_music";
let level = (() => {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    return v !== null && MUSIC_LEVELS[v] ? Number(v) : 2;
  } catch { return 2; }
})();

let want = null;    // { track, rate, tense, quiet } hoặc null = không có nhạc
let deck = null;    // bài đang phát: { track, src, gain }
let loading = null; // tên bài đang tải
let retryAt = 0;

const audible = () => !!want && level > 0 && !isMuted() && !document.hidden;

function stopDeck(a) {
  const { src, gain } = deck;
  deck = null;
  gain.gain.cancelScheduledValues(a.currentTime);
  gain.gain.setTargetAtTime(0, a.currentTime, FADE / 4);
  src.stop(a.currentTime + FADE * 1.5);
}

async function load(a, track) {
  loading = track;
  try {
    const res = await fetch(TRACKS[track].url);
    if (!res.ok) throw new Error(res.status);
    const buffer = await a.decodeAudioData(await res.arrayBuffer());
    if (want?.track === track && !deck) { // trong lúc tải có thể đã đổi bài
      const src = a.createBufferSource(), gain = a.createGain();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = LOOP_FROM;
      src.loopEnd = LOOP_FROM + TRACKS[track].loop;
      gain.gain.value = 0;
      src.connect(gain).connect(a.destination);
      src.start();
      deck = { track, src, gain };
    }
  } catch { retryAt = Date.now() + 5000; } // mất mạng: để lần cập nhật sau thử lại
  finally { loading = null; }
  update();
}

/** Đưa nhạc đang phát về đúng trạng thái mong muốn */
function update() {
  if (!deck && !audible()) return;
  const a = audioContext();
  if (!a) return;
  if (deck && (deck.track !== want?.track || level === 0)) stopDeck(a);
  if (!deck) {
    if (audible() && !loading && Date.now() > retryAt) load(a, want.track);
    return;
  }
  const t = a.currentTime;
  deck.gain.gain.setTargetAtTime(audible() ? MUSIC_LEVELS[level].gain * (want.quiet ? 0.45 : 1) : 0, t, FADE / 3);
  deck.src.playbackRate.setTargetAtTime((want.rate ?? 1) * (want.tense ? TENSE_RATE : 1), t, 0.5);
}

/** Đổi bài (null = dừng). Gọi lại với cùng bài thì nhạc chạy tiếp. */
export function playMusic(next) { want = next; update(); }
/** Chỉnh bài đang phát: tense = dồn dập hơn, quiet = nhỏ lại */
export function tuneMusic(patch) { if (want) { want = { ...want, ...patch }; update(); } }
/** Gọi sau khi bật/tắt toàn bộ âm thanh */
export const refreshMusic = update;

export const musicLevel = () => level;
export function nextMusicLevel() {
  level = (level + 1) % MUSIC_LEVELS.length;
  try { localStorage.setItem(LEVEL_KEY, String(level)); } catch { /* ignore */ }
  update();
  return level;
}

// trình duyệt chỉ cho phát tiếng sau khi người chơi bấm gì đó; chuyển sang tab khác thì nhạc lặng đi
const wake = () => { if (want && deck?.src.context.state !== "running") update(); };
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, wake, { passive: true });
document.addEventListener("visibilitychange", update);
