import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { usePathname, gameFromPath, gamePath, navigate } from "./router";
import { useAuth } from "./auth/AuthContext";
import SettingsPanel from "./auth/SettingsPanel";
import UserAvatar from "./components/UserAvatar";
import PixelScene from "./hub/PixelScene";
import PlayCard from "./TienLen/PlayCard";
import PixelSprite from "./SkyWar/PixelSprite";

/* Mỗi game là một chunk riêng — chỉ tải khi người chơi mở game đó */
const GAME_LOADERS = {
  wordchain: () => import("./WordChain/App"),
  wordle: () => import("./Wordle/wordleapp"),
  ludo: () => import("./Ludo/LudoApp"),
  caro: () => import("./Caro/CaroApp"),
  explodingkitten: () => import("./ExplodingKitten/ExplodingKitten"),
  scribble: () => import("./Scribble/ScribbleApp"),
  neonhop: () => import("./NeonHop/NeonHopApp"),
  skywar: () => import("./SkyWar/SkyWarApp"),
  tienlen: () => import("./TienLen/TienLenApp"),
};
const App = lazy(GAME_LOADERS.wordchain);
const WordleApp = lazy(GAME_LOADERS.wordle);
const LudoApp = lazy(GAME_LOADERS.ludo);
const CaroApp = lazy(GAME_LOADERS.caro);
const ExplodingKitten = lazy(GAME_LOADERS.explodingkitten);
const ScribbleApp = lazy(GAME_LOADERS.scribble);
const NeonHopApp = lazy(GAME_LOADERS.neonhop);
const SkyWarApp = lazy(GAME_LOADERS.skywar);
const TienLenApp = lazy(GAME_LOADERS.tienlen);

/* Tải trước chunk khi hover/focus card để bấm vào gần như mở ngay */
function preloadGame(id) {
  GAME_LOADERS[id]?.().catch(() => {});
}

/* ─────────────────────────────────────────────
   STYLES
───────────────────────────────────────────── */
const HUB_STYLES = `
  /* Font được tải trong index.html (preconnect + display=swap) */
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --ink: #0a0a10;
    --surface: #10101a;
    --card-bg: #13131f;
    --border: rgba(255,255,255,0.06);
    --border-hover: rgba(255,255,255,0.12);
    --text: #f2f0ec;
    --muted: #8a8aa2; /* ≥4.5:1 trên cả --ink và --card-bg */
    --dim: #a0a0b4;
    --g1: #00e5a0;
    --g2: #64d96a;
    --g3: #ff5a5a;
  }

  body {
    font-family: 'Orbitron', sans-serif;
    background: var(--ink);
    color: var(--text);
    min-height: 100vh;
  }

  /* ── Hub root ── */
  .gh-root {
    width: 100%;
    min-height: 100vh;
    min-height: 100dvh;
    background: var(--ink);
    position: relative;
    overflow: hidden;
  }

  /* ═══ Phong cách "arcade đêm": nền tối và ánh sáng màu, hình và chữ pixel.
     Chỉ áp cho trang chủ, thanh trên và màn tải. Biến ở :root và font của body
     bên trên vẫn để nguyên vì các game đang dùng. ═══ */
  .gh-hub, .gh-back-bar, .gh-loading {
    --px-ink: #07070f; --px-bg: #0d0e1a; --px-panel: #181a2c; --px-panel2: #20233b; --px-line: #353a5c; --px-dim: #b9bfdc; --px-acc: #ffc83d;
    font-family: 'VT323', ui-monospace, monospace; font-size: 20px; line-height: 1.2; letter-spacing: 0;
  }
  /* Khung khuyết góc kiểu pixel: 4 bóng đặc, không có bóng ở góc */
  .gh-hero, .gh-card, .gh-user-chip, .gh-play-pill, .gh-loading-bar {
    --f: 3px; --fc: var(--px-line); --glow: 0 0 0 transparent;
    box-shadow: 0 calc(-1 * var(--f)) 0 var(--fc), 0 var(--f) 0 var(--fc), calc(-1 * var(--f)) 0 0 var(--fc), var(--f) 0 0 var(--fc), var(--glow);
  }
  .gh-hub {
    color: #fff;
    background:
      radial-gradient(900px 520px at 50% 0, rgba(122,72,255,.2), transparent 70%),
      var(--px-bg) conic-gradient(#10111f 25%, transparent 0 50%, #10111f 0 75%, transparent 0) 0 0/32px 32px;
  }
  .gh-hub button, .gh-back-bar button { font: inherit; }

  /* Vạch quét mờ phủ lên các game */
  .gh-root:not(.gh-hub)::before {
    content: '';
    position: fixed;
    inset: 0;
    background: repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(0,0,0,0.12) 3px, rgba(0,0,0,0.12) 4px);
    pointer-events: none;
    z-index: 100;
    opacity: 0.45;
  }

  /* ── Đang tải game ── */
  .gh-loading { min-height: 60vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; }
  .gh-loading-bar { width: 240px; height: 16px; background: var(--px-ink); overflow: hidden; }
  .gh-loading-fill { width: 40%; height: 100%; animation: ghLoad 1s steps(10) infinite; }
  .gh-loading-text { font-size: 24px; color: var(--px-dim); }
  @keyframes ghLoad { from { transform: translateX(-100%); } to { transform: translateX(250%); } }

  .gh-content { max-width: 1100px; margin: 0 auto; padding: 24px 28px 0; }

  /* ── Đầu trang ── */
  .gh-hero { --fc: #5b3fa8; --glow: 0 0 36px rgba(140,84,255,.35); position: relative; height: 260px; overflow: hidden; background: #141033; }
  .gh-hero-art { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); height: 100%; min-width: 100%; object-fit: cover; object-position: bottom; image-rendering: pixelated; }
  .gh-hero-plane { position: absolute !important; rotate: var(--r); filter: drop-shadow(0 0 10px rgba(91,208,248,.45)); animation: gh-fly 1.8s steps(3) infinite alternate; }
  .gh-hero-text { position: absolute; left: 0; right: 0; top: 40px; display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 0 12px; text-align: center; }
  .gh-logo {
    --s: 4px; font-family: 'Press Start 2P', 'VT323', monospace; font-weight: 400; font-size: clamp(22px, 5vw, 46px); line-height: 1.1; color: #fff;
    text-shadow: var(--s) 0 0 var(--px-ink), calc(-1 * var(--s)) 0 0 var(--px-ink), 0 var(--s) 0 var(--px-ink), 0 calc(-1 * var(--s)) 0 var(--px-ink), 0 calc(2 * var(--s)) 0 #ff4fa3;
    filter: drop-shadow(0 0 14px rgba(255,79,163,.6));
  }
  .gh-tagline { background: rgba(7,7,15,.85); padding: 2px 12px; color: #e6e8f7; }
  @keyframes gh-fly { from { translate: 0 0; } to { translate: 0 -6px; } }

  /* ── Tiêu đề mục + nút tài khoản ── */
  .gh-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin: 24px 0 18px; }
  .gh-section-label { font-size: 32px; font-weight: 400; line-height: 1; color: var(--px-acc); }
  .gh-user-chip { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 12px 4px 4px; color: #fff; cursor: pointer; background: var(--px-panel); border: 0; }
  .gh-user-chip:hover { --fc: var(--px-acc); background: var(--px-panel2); }
  .gh-user-avatar { width: 36px; height: 36px; flex: none; display: grid; place-items: center; background: var(--px-acc); color: var(--px-ink); font-size: 24px; overflow: hidden; }
  .gh-user-name { font-size: 22px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gh-user-cog { display: inline-flex; color: var(--px-dim); }

  /* ── Lưới game ── */
  .gh-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 22px; }
  .gh-grid > [role="listitem"] { display: flex; min-width: 0; }
  .gh-card {
    --fc: color-mix(in srgb, var(--card-accent) 38%, #1c1f35);
    flex: 1; min-width: 0; display: flex; flex-direction: column; cursor: pointer; color: #fff; background: var(--px-panel);
    transition: transform .12s steps(3), box-shadow .15s;
  }
  .gh-thumb { position: relative; aspect-ratio: 2 / 1; overflow: hidden; border-bottom: 3px solid var(--fc); }
  .gh-thumb-art { display: block; width: 100%; height: 100%; object-fit: cover; image-rendering: pixelated; }
  .gh-play-pill {
    --fc: var(--px-ink); position: absolute; right: 9px; bottom: 9px; padding: 0 10px 2px; font-size: 22px; color: var(--px-ink);
    background: var(--card-accent); opacity: 0; transform: translateY(8px); transition: opacity .12s, transform .12s steps(3);
  }
  .gh-card:hover, .gh-card:focus-visible { --fc: var(--card-accent); --glow: 0 0 26px color-mix(in srgb, var(--card-accent) 45%, transparent); background: var(--px-panel2); transform: translateY(-4px); }
  .gh-card:hover .gh-play-pill, .gh-card:focus-visible .gh-play-pill { opacity: 1; transform: none; }
  .gh-card:active { transform: translateY(2px); }
  .gh-card-body { flex: 1; padding: 10px 14px 14px; }
  .gh-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .gh-card-title { font-size: 28px; font-weight: 400; line-height: 1.05; }
  .gh-players { flex: none; font-size: 20px; color: var(--card-accent); white-space: nowrap; }
  .gh-card-desc { margin-top: 4px; font-size: 20px; line-height: 1.1; color: var(--px-dim); }

  /* ── Sky War thumb ── */
  .swt-thumb { position: relative; z-index: 1; width: 100%; height: 100%; overflow: hidden; background: linear-gradient(#1b1a4a 40%, #33307a 40% 72%, #5a4aa0 72%); }
  .swt-isle { position: absolute; display: grid; grid-template-columns: repeat(4, 32px); line-height: 0; filter: brightness(.62) saturate(1.1) hue-rotate(12deg); }
  .swt-plane { position: absolute !important; rotate: var(--r); filter: drop-shadow(0 0 8px rgba(255,255,255,.35)); animation: swt-fly 1.8s steps(3) infinite alternate; }
  .swt-shot { position: absolute; width: 14px; height: 6px; background: #ffbd20; box-shadow: 0 0 10px #ffbd20; rotate: var(--r); }
  @keyframes swt-fly { from { translate: 0 0; } to { translate: 0 -6px; } }

  /* ── Tiến Lên thumb ── */
  .tlt-thumb { height: 100%; display: flex; justify-content: center; align-items: center; background: #10382b conic-gradient(#14432f 25%, transparent 0 50%, #14432f 0 75%, transparent 0) 0 0/16px 16px; }
  .tlt-card { width: 63px; margin: 0 -13px; transform: translateY(calc(6px + var(--i) * var(--i) * 4px)) rotate(calc(var(--i) * 10deg)); }

  /* ── Bìa cũ: Cờ Cá Ngựa, Neon Hop, và ảnh của Exploding Kitten, Scribble It ── */
  .gh-thumb-img { display: block; width: 100%; height: 100%; object-fit: cover; opacity: .9; }
  .gh-thumb-dark { height: 100%; display: grid; place-items: center; background:
    linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px) 0 0/24px 24px,
    linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px) 0 0/24px 24px,
    radial-gradient(ellipse at 40% 50%, #ff5a5a10, transparent 70%), #13131f; }
  .ld-thumb {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    position: relative;
    z-index: 1;
  }

  .ld-row { display: flex; gap: 12px; }

  .ld-piece {
    width: 34px; 
    height: 40px; 
    object-fit: contain;
    animation: pieceRock 2.8s ease-in-out infinite;
    position: relative;
  }

  @keyframes pieceRock {
    0%, 100% { transform: rotate(-4deg); }
    50%       { transform: rotate(4deg) translateY(-3px); }
  }

  .ld-piece:nth-child(2) { animation-delay: 0.7s; }

  .nhp-thumb { position: relative; z-index: 1; width: 100%; height: 100%; overflow: hidden;
    background: linear-gradient(#07061a, #2a0f4a 70%, #5a1a6a); }
  .nhp-sun { position: absolute; right: 14%; bottom: 18%; width: 70px; height: 35px; border-radius: 70px 70px 0 0;
    background: repeating-linear-gradient(#ffe27a 0 6px, #ff5ad8 6px 7px, #ffe27a 7px 12px); opacity: 0.8; }
  .nhp-gate { position: absolute; left: 40%; width: 26px; background: #22104a; border: 2px solid #ff5ad8;
    box-shadow: 0 0 10px #ff5ad8; }
  .nhp-gate-a { top: 0; border-top: none; }
  .nhp-gate-b { bottom: 18%; border-bottom: none; }
  .nhp-orb { position: absolute; left: 20%; top: 44%; width: 20px; height: 20px; border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #fff, #7df9ff 40%, #1a8fd8); box-shadow: 0 0 16px #7df9ff, -14px 4px 14px rgba(125,249,255,0.35);
    animation: nhp-bob 1.4s ease-in-out infinite; }
  @keyframes nhp-bob { 50% { transform: translateY(-10px); } }
  .nhp-ground { position: absolute; left: 0; right: 0; bottom: 0; height: 18%; background:
    repeating-linear-gradient(90deg, transparent 0 18px, rgba(255,90,216,0.5) 18px 19px), #14082a; border-top: 2px solid #ff5ad8; box-shadow: 0 0 10px #ff5ad8; }

  .gh-footer { padding: 28px 0; color: #8f96b8; }

  /* ── Thanh trên khi đang chơi ── */
  .gh-back-bar {
    position: fixed; top: 0; left: 0; right: 0; height: 50px; z-index: 200;
    display: flex; align-items: center; gap: 12px; padding: 0 12px 0 0;
    background: var(--px-panel); color: #fff; border-bottom: 3px solid var(--px-line);
  }
  .gh-back-btn { display: flex; align-items: center; gap: 8px; align-self: stretch; min-width: 88px; padding: 0 16px; color: #fff; background: transparent; border: 0; border-right: 3px solid var(--px-line); cursor: pointer; }
  .gh-back-bar .gh-back-btn { font-size: 22px; }
  .gh-back-btn:hover { background: var(--px-panel2); }
  .gh-back-name { font-size: 24px; }
  .gh-back-dot { width: 12px; height: 12px; }

  .gh-game-body {
    padding-top: 50px;
    min-height: calc(100svh - 50px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
  }

  .gh-root :focus-visible { outline: 2px solid var(--g1); outline-offset: 3px; }
  .gh-hub :focus-visible { outline: 3px solid #fff; outline-offset: 5px; }
  .gh-back-btn:focus-visible { outline: 4px solid #fff; outline-offset: -4px; }

  /* Cảm ứng không có hover: luôn hiện nút "Chơi" để biết thẻ bấm được */
  @media (hover: none) {
    .gh-play-pill { opacity: 1; transform: none; }
    .gh-card:hover { transform: none; background: var(--px-panel); }
  }
  @media (prefers-reduced-motion: reduce) {
    .gh-root *, .gh-root *::before, .gh-root *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
    .gh-card:hover, .gh-card:focus-visible, .gh-card:active { transform: none; }
  }
  @media (max-width: 640px) {
    .gh-content { padding: 12px 12px 0; }
    .gh-hero { height: 188px; }
    .gh-hero-text { top: 26px; gap: 12px; }
    .gh-logo { --s: 3px; }
    .gh-hero-plane { display: none !important; }
    .gh-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .gh-card-body { padding: 8px 10px 10px; }
    .gh-card-head { flex-direction: column; gap: 0; }
    .gh-card-title { font-size: 24px; }
    .gh-card-desc { font-size: 18px; }
    .tlt-card { width: 42px; margin: 0 -8px; }
    .gh-play-pill { font-size: 19px; padding: 0 6px 1px; }
  }
`;

/* Chèn CSS ngay khi module được nạp — trước lần render đầu tiên,
   nên trang không bao giờ hiện ra ở trạng thái chưa có style. */
if (typeof document !== "undefined" && !document.getElementById("gh-styles-v2")) {
  const el = document.createElement("style");
  el.id = "gh-styles-v2";
  el.textContent = HUB_STYLES;
  document.head.appendChild(el);
}

/* ─────────────────────────────────────────────
   DATA
───────────────────────────────────────────── */
const GAMES = [
  {
    id: "wordchain",
    title: "Word Chain",
    desc: "Nối từ tiếng Anh · ai hết máu thua",
    players: "2–4",
    accent: "#b6e04a",
  },
  {
    id: "wordle",
    title: "Wordle",
    desc: "Đoán từ 5 chữ · 6 lần thử",
    players: "2–4",
    accent: "#5fd6a0",
  },
  {
    id: "ludo",
    title: "Cờ Cá Ngựa",
    desc: "Đua ngựa về nhà · bắt quân đối thủ",
    players: "2–4",
    accent: "#ff8270",
  },
  {
    id: "caro",
    title: "Cờ Caro",
    desc: "Caro 19×19 · thắng 5 quân liên tiếp",
    players: "2",
    accent: "#8fb4ff",
  },
  {
    id: "explodingkitten",
    title: "Exploding Kitten",
    desc: "Rút bài · tránh mèo nổ · dùng thẻ chiến lược",
    players: "2–5",
    accent: "#ff9d4a",
  },
  {
    id: "scribble",
    title: "Scribble It",
    desc: "Vẽ & đoán từ · ai nhanh ai giỏi",
    players: "2–6",
    accent: "#ffd045",
  },
  {
    id: "neonhop",
    title: "Neon Hop",
    desc: "Chạm để bay qua cổng neon · đua top BXH",
    players: "1",
    accent: "#e08bff",
  },
  {
    id: "skywar",
    title: "Sky War",
    desc: "Không chiến 2–4 người · xoay 360° · thắng 5 ván",
    players: "2–4",
    accent: "#5bd0f8",
  },
  {
    id: "tienlen",
    title: "Tiến Lên",
    desc: "Luật miền Nam hoặc miền Bắc · tính điểm theo lá",
    players: "2–4",
    accent: "#ff6f91",
  },
];

const GAME_COMPONENTS = { wordchain: App, wordle: WordleApp, ludo: LudoApp, caro: CaroApp, explodingkitten: ExplodingKitten, scribble: ScribbleApp, neonhop: NeonHopApp, skywar: SkyWarApp, tienlen: TienLenApp };
const GAME_NAMES = { wordchain: "Word Chain", wordle: "Wordle", ludo: "Cờ Cá Ngựa", caro: "Cờ Caro", explodingkitten: "Exploding Kitten", scribble: "Scribble It", neonhop: "Neon Hop", skywar: "Sky War", tienlen: "Tiến Lên" };

/* ── Resume game đang mở sau khi F5 ── */
const ACTIVE_GAME_KEY = "gh_active_game";

function loadActiveGame() {
  try {
    const id = localStorage.getItem(ACTIVE_GAME_KEY);
    return GAME_COMPONENTS[id] ? id : null;
  } catch {
    return null;
  }
}

function saveActiveGame(id) {
  try {
    if (id) localStorage.setItem(ACTIVE_GAME_KEY, id);
    else localStorage.removeItem(ACTIVE_GAME_KEY);
  } catch {
    /* ignore */
  }
}

function clearGameSessionsFromHub() {
  try {
    localStorage.removeItem("ludo_session_v1");
    localStorage.removeItem("ek_session_v1");
    localStorage.removeItem("scribble_session_v1");
  } catch {
    /* ignore */
  }
}

/* ─────────────────────────────────────────────
   THUMBNAILS: game không có trong COVERS thì dùng tranh pixel ở hub/hubScenes.js
───────────────────────────────────────────── */
function LudoThumb() {
  const pieces = [
    { src: "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/red-GIP3cNU5HlUNPZBNq4yH5rwIMJizh7.png", shadow: "#e74c3c66", alt: "Red knight" },
    { src: "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/green-6j3n5umXJmoXfKufezD22tZPxOmq2V.png", shadow: "#2ecc7166", alt: "Green knight" },
    { src: "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/yellow-X7VOeF8ftS4q2iVk0F2LhXvz5oL3vB.png", shadow: "#f1c40f66", alt: "Yellow knight" },
    { src: "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/blue-jHgLPPXTtNzk1wuQfkKmDPEaEYevT9.png", shadow: "#3498db66", alt: "Blue knight" },
  ];
  return (
    <div className="ld-thumb">
      <div className="ld-row">
        {pieces.slice(0, 2).map((p, i) => (
          <img
            key={i}
            className="ld-piece"
            src={p.src || "/placeholder.svg"}
            alt={p.alt}
            style={{ filter: `drop-shadow(0 5px 14px ${p.shadow})` }}
          />
        ))}
      </div>
      <div className="ld-row">
        {pieces.slice(2).map((p, i) => (
          <img
            key={i}
            className="ld-piece"
            src={p.src || "/placeholder.svg"}
            alt={p.alt}
            style={{ filter: `drop-shadow(0 5px 14px ${p.shadow})` }}
          />
        ))}
      </div>
    </div>
  );
}

function NeonHopThumb() {
  return (
    <div className="nhp-thumb">
      <div className="nhp-sun" />
      <div className="nhp-gate nhp-gate-a" style={{ height: "34%" }} />
      <div className="nhp-gate nhp-gate-b" style={{ height: "30%" }} />
      <div className="nhp-gate nhp-gate-a" style={{ height: "22%", left: "72%" }} />
      <div className="nhp-gate nhp-gate-b" style={{ height: "42%", left: "72%" }} />
      <div className="nhp-orb" />
      <div className="nhp-ground" />
    </div>
  );
}

// Đảo ghép từ bộ ô gạch của Sky War (số thứ tự ô, 4 cột)
const SWT_ISLE = [37, 38, 38, 39, 49, 48, 50, 51, 49, 50, 60, 51, 61, 62, 62, 63];
function SkyWarThumb() {
  const isle = style => <div className="swt-isle" style={style}>{SWT_ISLE.map((i, k) => <PixelSprite key={k} i={i} scale={2} />)}</div>;
  return (
    <div className="swt-thumb" aria-hidden="true">
      {isle({ left: "-8%", top: "28%" })}
      {isle({ right: "-6%", top: "-30%" })}
      <PixelSprite sheet="ship" i={1} scale={1.5} className="swt-plane" style={{ left: "14%", top: "24%", "--r": "78deg" }} />
      <div className="swt-shot" style={{ left: "40%", top: "42%", "--r": "-8deg" }} />
      <div className="swt-shot" style={{ left: "52%", top: "39%", "--r": "-8deg" }} />
      <PixelSprite sheet="ship" i={0} scale={1.5} className="swt-plane" style={{ right: "12%", top: "10%", "--r": "-98deg", animationDelay: "-1.2s" }} />
      <PixelSprite sheet="ship" i={3} scale={1.5} className="swt-plane" style={{ left: "54%", top: "58%", "--r": "-30deg", animationDelay: "-.6s" }} />
    </div>
  );
}

// Xòe bài: 10 J Q K A cơ
function TienLenThumb() {
  return <div className="tlt-thumb">{[31, 35, 39, 43, 47].map((c, i) => <PlayCard key={c} c={c} className="tlt-card" style={{ "--i": i - 2 }} />)}</div>;
}

const COVERS = {
  ludo: <div className="gh-thumb-dark"><LudoThumb /></div>,
  explodingkitten: <img className="gh-thumb-img" src="/Resources/exploding kitten/thumbnail.webp" alt="" />,
  scribble: <img className="gh-thumb-img" src="/scribble-it/scribble-it-background.webp" alt="" />,
  neonhop: <NeonHopThumb />,
  skywar: <SkyWarThumb />,
  tienlen: <TienLenThumb />,
};

/* ─────────────────────────────────────────────
   GAME CARD
───────────────────────────────────────────── */
function GameCard({ game, onPlay }) {
  return (
    <div
      className="gh-card"
      style={{ "--card-accent": game.accent }}
      onClick={() => onPlay(game.id)}
      onMouseEnter={() => preloadGame(game.id)}
      onFocus={() => preloadGame(game.id)}
      onTouchStart={() => preloadGame(game.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPlay(game.id);
        }
      }}
      aria-label={`Chơi ${game.title} — ${game.desc}, ${game.players} người`}
    >
      <div className="gh-thumb" aria-hidden="true">
        {COVERS[game.id] ?? <PixelScene id={game.id} className="gh-thumb-art" />}
        <div className="gh-play-pill">Chơi ngay</div>
      </div>
      <div className="gh-card-body">
        <div className="gh-card-head">
          <h3 className="gh-card-title">{game.title}</h3>
          <span className="gh-players">{game.players} người</span>
        </div>
        <p className="gh-card-desc">{game.desc}</p>
      </div>
    </div>
  );
}

/** Bánh răng vẽ theo lưới điểm ảnh */
function SettingsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 11 11" fill="currentColor" fillRule="evenodd" shapeRendering="crispEdges" focusable="false">
      <path d="M4 0h3v2h1v-1h2v2h-1v1h2v3h-2v1h1v2h-2v-1h-1v2h-3v-2h-1v1h-2v-2h1v-1h-2v-3h2v-1h-1v-2h2v1h1zM4 4v3h3v-3z" />
    </svg>
  );
}

/* ─────────────────────────────────────────────
   LOADING (khi đang tải chunk game)
───────────────────────────────────────────── */
function GameLoading({ accent }) {
  return (
    <div className="gh-loading" role="status">
      <div className="gh-loading-bar" aria-hidden="true">
        <div className="gh-loading-fill" style={{ background: accent }} />
      </div>
      <div className="gh-loading-text">Đang tải…</div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   GAME HUB
───────────────────────────────────────────── */
export default function GameHub() {
  const pathname = usePathname();
  const activeGame = gameFromPath(pathname);
  const [showSettings, setShowSettings] = useState(false);
  const { displayName, avatar, isGoogle, initializing } = useAuth();

  /* Lần đầu vào trang:
     - path lạ → về "/"
     - đang ở "/" mà trước đó đang chơi dở (F5 / mở lại tab) → vào lại game đó */
  useEffect(() => {
    if (activeGame) return;
    if (pathname !== "/") {
      navigate("/", { replace: true });
      return;
    }
    const saved = loadActiveGame();
    if (saved) navigate(gamePath(saved), { replace: true });
    // chỉ chạy một lần lúc mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Đồng bộ localStorage theo URL; rời game (nút Hub hoặc Back trình duyệt)
     thì xoá session game giống như trước */
  const prevGame = useRef(activeGame);
  useEffect(() => {
    saveActiveGame(activeGame);
    if (prevGame.current && !activeGame) clearGameSessionsFromHub();
    prevGame.current = activeGame;
  }, [activeGame]);

  const handlePlay = (id) => navigate(gamePath(id));
  const handleBackToHub = () => navigate("/");

  /* ── Active game view ── */
  if (activeGame && GAME_COMPONENTS[activeGame]) {
    const GameComponent = GAME_COMPONENTS[activeGame];
    const accent = GAMES.find(g => g.id === activeGame)?.accent ?? "#ffbd20";
    return (
      <div className="gh-root">
        <div className="gh-back-bar">
          <button className="gh-back-btn" onClick={handleBackToHub} aria-label="Về trang chọn game">
            <span aria-hidden="true">←</span> Hub
          </button>
          <div aria-hidden="true" className="gh-back-dot" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />
          <span className="gh-back-name">{GAME_NAMES[activeGame]}</span>
        </div>
        <main className="gh-game-body" aria-label={GAME_NAMES[activeGame]}>
          <Suspense fallback={<GameLoading accent={accent} />}>
            <GameComponent />
          </Suspense>
        </main>
      </div>
    );
  }

  /* ── Hub view ── */
  return (
    <div className="gh-root gh-hub">
      <main className="gh-content">
        <header className="gh-hero">
          <PixelScene id="hero" w={348} h={84} className="gh-hero-art" />
          <PixelSprite sheet="ship" i={1} scale={2} className="gh-hero-plane" style={{ left: "9%", top: "10%", "--r": "80deg" }} />
          <PixelSprite sheet="ship" i={3} scale={2} className="gh-hero-plane" style={{ right: "10%", top: "16%", "--r": "-75deg", animationDelay: "-.9s" }} />
          <div className="gh-hero-text">
            <h1 className="gh-logo">PIXEL ARENA</h1>
            <p className="gh-tagline">Chọn game · mời bạn bè · chơi thôi</p>
          </div>
        </header>

        <div className="gh-bar">
          <h2 className="gh-section-label">Chọn game</h2>
          {!initializing && (
            <button
              className="gh-user-chip"
              onClick={() => setShowSettings(true)}
              aria-haspopup="dialog"
              aria-label={`Cài đặt tài khoản: ${displayName || "Ẩn danh"}${isGoogle ? " (Google)" : " (ẩn danh)"}`}
            >
              <UserAvatar name={displayName} avatar={avatar} className="gh-user-avatar" />
              <span className="gh-user-name">{displayName || "Ẩn danh"}</span>
              <span className="gh-user-cog" aria-hidden="true"><SettingsIcon /></span>
            </button>
          )}
        </div>

        <div className="gh-grid" role="list">
          {GAMES.map(g => (
            <div role="listitem" key={g.id}><GameCard game={g} onPlay={handlePlay} /></div>
          ))}
        </div>

        <footer className="gh-footer">© 2025 MINIGAMES</footer>
      </main>

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
    </div>
  );
}
