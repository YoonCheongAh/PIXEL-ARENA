import { useState, useEffect, useRef, useCallback } from "react";
import { animate, stagger } from "animejs";
import { createRoom, joinRoom, listenRoom, setPlayerOnline } from "../roomService";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import { startWordleGame, submitGuess, checkGuess, isGuessValid, requestWordleRematch, handleWordTimeout, advanceAfterReveal, WORD_TIME_MS, WORD_REVEAL_DELAY_MS, MAX_SCORE_PER_WORD, MAX_GUESSES } from "./wordleService";
import { ref, onValue, onDisconnect, update } from "firebase/database";
import { db, serverNow } from "../firebase";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";
import { playSfx, toggleMute, isMuted } from "./WordleSound";
import { loadFonts, useGameStyles, isSubmitEnter, prefersReducedMotion } from "../shared/gameUi";

loadFonts("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap");

/* ─── STYLES ─────────────────────────────────────────── */
const STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --c-bg: #0d1117;
    --c-surface: #161b22;
    --c-surface2: #1c2128;
    --c-border: #30363d;
    --c-text: #e6edf3;
    --c-muted: #7d8590;
    --c-green: #3fb950;
    --c-green-dim: #1a3d24;
    --c-yellow: #d29922;
    --c-yellow-dim: #3a2f00;
    --c-absent: #21262d;
    --c-absent-text: #8b949e; /* trước #484f58 ≈ 2:1 trên nền ô — gần như không đọc được */
    --c-red: #f85149;
    --c-red-dim: #3d1a1a;
    --c-blue: #58a6ff;
    --c-blue-dim: #0d2340;
    --c-purple: #bc8cff;
    --c-cell-border: #3d444d;
  }

  body {
    font-family: 'Space Grotesk', sans-serif;
    background: var(--c-bg);
    color: var(--c-text);
    min-height: 100vh;
    display: flex;
    align-items: flex-start;
    justify-content: center;
  }

  .app { width: 100%; max-width: 600px; padding: 24px 16px 80px; }
  .wld-mute {
    /* top 62px: nằm dưới thanh "← Hub" (cao 50px, z-index 200) thay vì bị nó che */
    position: fixed; top: 62px; right: 14px; z-index: 50;
    width: 44px; height: 44px; border: 1px solid var(--c-border);
    border-radius: 50%; background: rgba(22, 27, 34, 0.92); color: var(--c-text);
    cursor: pointer; display: grid; place-items: center;
    transition: border-color 0.15s, opacity 0.15s, transform 0.1s;
  }
  .wld-mute:hover { border-color: var(--c-green); }
  .wld-mute:active { transform: scale(0.92); }

  /* ── LOBBY ── */
  .lobby-wrap { padding-top: 48px; }
  .logo { text-align: center; margin-bottom: 6px; }
  .logo-text {
    font-size: 64px; font-weight: 700; letter-spacing: -3px; line-height: 1;
    color: var(--c-text);
  }
  .logo-text em { color: var(--c-green); font-style: normal; }
  .logo-sub { text-align: center; font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #9198a1; margin-bottom: 40px; letter-spacing: 0.5px; }

  .card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 12px; padding: 20px; margin-bottom: 12px; }
  .field-label { display: block; font-size: 12px; color: #9198a1; margin: 0 0 6px 2px; font-family: 'JetBrains Mono', monospace; }
  .card-title { font-size: 12px; font-weight: 600; color: var(--c-muted); letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 14px; }

  .inp {
    width: 100%; background: var(--c-bg); border: 1px solid var(--c-border);
    border-radius: 8px; color: var(--c-text);
    font-family: 'Space Grotesk', sans-serif; font-size: 15px;
    padding: 11px 14px; outline: none; transition: border-color 0.15s;
    margin-bottom: 10px; display: block; min-height: 46px;
  }
  .inp:focus { border-color: var(--c-green); }
  .inp::placeholder { color: var(--c-muted); }
  .inp-mono { font-family: 'JetBrains Mono', monospace; letter-spacing: 3px; font-size: 14px; }
  .inp-locked { opacity: .5; cursor: not-allowed; color: var(--c-muted); background: var(--c-surface2); }

  .btn {
    display: block; width: 100%; padding: 13px 16px; min-height: 46px;
    border-radius: 8px; border: none; cursor: pointer;
    font-family: 'Space Grotesk', sans-serif; font-size: 14px; font-weight: 600;
    transition: opacity 0.15s, transform 0.1s; text-align: center;
  }
  .btn:active { transform: scale(0.98); }
  .btn:disabled { opacity: 0.3; cursor: not-allowed; }
  .btn-primary { background: var(--c-green); color: #fff; }
  .btn-primary:hover:not(:disabled) { opacity: 0.85; }
  .btn-secondary { background: transparent; color: var(--c-text); border: 1px solid var(--c-border); }
  .btn-secondary:hover:not(:disabled) { border-color: #555; background: var(--c-surface); }
  .btn-danger { background: transparent; color: var(--c-red); border: 1px solid var(--c-red-dim); margin-top: 8px; }
  .btn-danger:hover:not(:disabled) { background: var(--c-red-dim); }

  .err { color: #ff7b72; font-size: 13px; font-family: 'JetBrains Mono', monospace; margin-top: 8px; text-align: center; }

  /* ── ROOM ── */
  .room-code-wrap { text-align: center; padding: 8px 0 4px; }
  .room-code {
    display: inline-block; background: none; border: none; border-radius: 10px; padding: 2px 8px;
    font-family: 'JetBrains Mono', monospace; font-size: 44px; font-weight: 600;
    letter-spacing: 10px; color: var(--c-green); cursor: pointer;
    transition: opacity 0.15s;
  }
  .room-code:hover { opacity: 0.75; }
  .room-hint { text-align: center; font-size: 12px; color: var(--c-muted); font-family: 'JetBrains Mono', monospace; margin-bottom: 16px; }
  .divider { border: none; border-top: 1px solid var(--c-border); margin: 14px 0; }

  .player-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--c-surface2); }
  .player-row:last-child { border-bottom: none; }
  .av { width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; flex-shrink: 0; }
  .av-host { background: var(--c-green-dim); color: var(--c-green); }
  .av-p2   { background: var(--c-blue-dim);   color: var(--c-blue); }
  .av-p3   { background: #2d1a3d;             color: var(--c-purple); }
  .av-p4   { background: var(--c-yellow-dim); color: var(--c-yellow); }
  /* ── NEW: player 5 & 6 ── */
  .av-p5   { background: #1a2d3d;             color: #56d4f5; }
  .av-p6   { background: #2d1a2d;             color: #e879f9; }
  .av-empty { background: var(--c-surface2); color: var(--c-muted); }

  .p-name { font-size: 14px; font-weight: 600; flex: 1; }
  .p-name-empty { color: var(--c-muted); font-weight: 400; }
  .p-tag { font-size: 11px; font-family: 'JetBrains Mono', monospace; padding: 3px 8px; border-radius: 20px; }
  .tag-host  { background: var(--c-green-dim); color: var(--c-green); }
  .tag-join  { background: var(--c-blue-dim);  color: var(--c-blue); }
  .tag-wait  { background: var(--c-surface2);  color: var(--c-muted); }
  .tag-you   { background: var(--c-surface2); color: #9198a1; font-size: 10px; margin-left: 4px; padding: 2px 6px; }
  .pulse { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 0%,100%{opacity:1}50%{opacity:0.35} }

  /* ── GAME HEADER ── */
  .g-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
  .g-logo { font-size: 18px; font-weight: 700; letter-spacing: -0.5px; }
  .g-logo em { color: var(--c-green); font-style: normal; }
  .g-room { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--c-muted); }

  /* ── WORD NAV ── */
  .word-nav { display: flex; gap: 6px; margin-bottom: 12px; }
  .word-pip {
    flex: 1; height: 6px; border-radius: 3px; background: var(--c-surface2);
    transition: background 0.3s;
  }
  .word-pip.active { background: var(--c-green); }
  .word-pip.done   { background: #2a4a2e; }

  /* ── TIMER ── */
  .timer-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .timer-label { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--c-muted); }
  .timer-secs  { font-family: 'JetBrains Mono', monospace; font-size: 13px; font-weight: 600; }
  .timer-bar-wrap { height: 5px; background: var(--c-surface2); border-radius: 999px; overflow: hidden; margin-bottom: 14px; }
  .timer-bar { height: 100%; border-radius: 999px; transition: width 0.5s linear, background 0.5s; }

  /* ── SCORE ROW ── */
  .score-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .my-score { font-size: 15px; font-weight: 700; }
  .my-score span { color: var(--c-green); }
  .word-label { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--c-muted); }

  /* ── SIDEBAR OTHERS (fixed left) ── */
  .sidebar-others {
    position: fixed;
    left: 12px;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    gap: 10px;
    z-index: 10;
  }
  .sidebar-player {
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: 10px;
    padding: 8px 10px;
    min-width: 82px;
    max-width: 82px;
  }
  .sidebar-player-name {
    font-size: 11px;
    font-family: 'JetBrains Mono', monospace;
    color: var(--c-muted);
    margin-bottom: 6px;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sidebar-mini-grid {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .sidebar-score {
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    color: var(--c-green);
    text-align: center;
    margin-top: 5px;
  }
  .sidebar-status {
    font-size: 11px;
    text-align: center;
    margin-top: 2px;
  }
  .sidebar-status.done { color: var(--c-green); }
  .sidebar-status.waiting { color: var(--c-muted); font-size: 11px; font-family: 'JetBrains Mono', monospace; }

  /* Màn hẹp: khung cố định bên trái từng đè lên lưới chữ → chuyển thành dải ngang phía trên */
  @media (max-width: 920px) {
    .sidebar-others {
      position: static; transform: none; flex-direction: row; gap: 8px;
      overflow-x: auto; justify-content: flex-start; margin: 0 0 12px; padding-bottom: 4px;
    }
    .sidebar-player { min-width: 78px; max-width: 78px; flex-shrink: 0; }
    .sidebar-mini-grid .mini-cell { width: 9px; height: 9px; }
  }

  /* ── MINI GRID (shared) ── */
  .mini-grid { display: flex; flex-direction: column; gap: 3px; }
  .mini-row { display: flex; gap: 3px; }
  .mini-cell { width: 12px; height: 12px; border-radius: 2px; background: var(--c-surface2); }
  .mini-cell.correct { background: #3fb950; }
  .mini-cell.present { background: #d29922; }
  .mini-cell.absent  { background: #3d444d; }

  /* ── GRID ── */
  .grid-wrap { margin-bottom: 16px; }
  .grid { display: flex; flex-direction: column; gap: 7px; perspective: 900px; }
  .g-row { display: flex; gap: 7px; justify-content: center; }

  .cell {
    /* co theo màn hình: 5 ô + 4 khe vừa khít bề ngang trên điện thoại 360px */
    width: min(62px, calc((100vw - 60px) / 5)); height: min(62px, calc((100vw - 60px) / 5));
    border: 2px solid var(--c-cell-border);
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    font-size: min(26px, 7vw); font-weight: 700; text-transform: uppercase;
    color: var(--c-text);
    transition: border-color 0.1s;
    position: relative;
    backface-visibility: hidden;
    transform-style: preserve-3d;
  }
  .cell.filled { border-color: #6e7681; }
  .cell.active-row { border-color: #6e7681; }
  .cell.correct { background: #1a4d28; border-color: #3fb950; color: #3fb950; }
  /* Viền nét đứt: phân biệt "có nhưng sai chỗ" với "đúng chỗ" không chỉ bằng màu (mù màu đỏ-lục) */
  .cell.present { background: #3a2800; border-color: #d29922; color: #d29922; border-style: dashed; }
  .cell.absent  { background: var(--c-absent); border-color: #3d444d; color: var(--c-absent-text); }

  /* ── NOTICE ── */
  .notice-bar {
    text-align: center; font-family: 'JetBrains Mono', monospace; font-size: 13px;
    padding: 10px 14px; border-radius: 8px; margin-bottom: 12px;
    animation: fadeIn 0.2s ease;
  }
  @keyframes fadeIn { from{opacity:0;transform:translateY(-4px)} to{opacity:1;transform:translateY(0)} }
  .notice-solved { background: var(--c-green-dim); color: var(--c-green); border: 1px solid #2a5a30; }
  .notice-failed { background: var(--c-red-dim);   color: var(--c-red);   border: 1px solid #5a2a2a; }
  .notice-info   { background: var(--c-surface);   color: var(--c-muted); border: 1px solid var(--c-border); }
  .notice-timeout { background: var(--c-yellow-dim); color: var(--c-yellow); border: 1px solid #5a4500; }

  /* ── KEYBOARD ── */
  .kb { display: flex; flex-direction: column; gap: 7px; }
  .kb-row { display: flex; justify-content: center; gap: 6px; }
  .key {
    height: 58px; min-width: 0; padding: 0 4px;
    border: none; border-radius: 8px; cursor: pointer;
    font-family: 'Space Grotesk', sans-serif; font-size: 13px; font-weight: 600;
    background: var(--c-surface2); color: var(--c-text);
    transition: background 0.15s, transform 0.1s; flex: 1; max-width: 44px;
  }
  .key:active { transform: scale(0.92); }
  .key.wide { max-width: 64px; font-size: 11px; }
  .key.correct { background: #1a4d28; color: #3fb950; }
  .key.present { background: #3a2800; color: #d29922; }
  .key.absent  { background: #161b22; color: #7d8590; text-decoration: line-through; }
  .key svg { display: block; margin: 0 auto; }
  @media (max-width: 420px) {
    .kb-row { gap: 4px; }
    .key { height: 52px; font-size: 14px; }
    .key.wide { font-size: 11px; }
  }

  /* ── GAME OVER ── */
  .gameover-wrap { padding-top: 32px; min-height: 520px; }
  .go-card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 16px; padding: 28px 24px; }
  .go-icon { display: flex; justify-content: center; margin-bottom: 12px; color: var(--c-yellow); }
  .go-title { font-size: 28px; font-weight: 700; text-align: center; margin-bottom: 4px; }
  .go-sub { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--c-muted); text-align: center; margin-bottom: 24px; }
  .confetti-bit { position: fixed; z-index: 99; pointer-events: none; will-change: transform, opacity; }

  .lb { margin-bottom: 20px; }
  .lb-row { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 10px; background: var(--c-bg); margin-bottom: 6px; border: 1px solid transparent; }
  .lb-row.me { border-color: var(--c-green-dim); }
  .lb-rank {
    width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0; display: grid; place-items: center;
    font-family: 'JetBrains Mono', monospace; font-size: 13px; font-weight: 700;
    background: var(--c-surface2); color: var(--c-muted);
  }
  .lb-rank.r1 { background: #4a3a00; color: #ffd33d; }
  .lb-rank.r2 { background: #2d333b; color: #d1d9e0; }
  .lb-rank.r3 { background: #3d2412; color: #e0955a; }
  .lb-name { flex: 1; font-size: 15px; font-weight: 600; }
  .lb-score { font-family: 'JetBrains Mono', monospace; font-size: 15px; color: var(--c-green); font-weight: 600; }
  .lb-me-tag { font-size: 11px; color: var(--c-muted); font-family: 'JetBrains Mono', monospace; }

  .rematch-hint { font-size: 12px; font-family: 'JetBrains Mono', monospace; color: var(--c-yellow); text-align: center; margin-top: 10px; }

  /* ── TOAST ── */
  .toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: var(--c-green); color: #fff; font-family: 'JetBrains Mono', monospace; font-size: 12px; padding: 8px 16px; border-radius: 20px; z-index: 999; animation: toastIn 0.2s ease; pointer-events: none; }
  @keyframes toastIn { from{opacity:0;transform:translateX(-50%) translateY(8px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }

  /* ── DISSOLVED ── */
  .dissolved-overlay { position: fixed; inset: 0; background: rgba(13,17,23,0.93); display: flex; align-items: center; justify-content: center; z-index: 100; }
  .dissolved-box { text-align: center; padding: 36px 28px; background: var(--c-surface); border: 1px solid var(--c-red-dim); border-radius: 16px; max-width: 300px; }
  .dissolved-box h2 { font-size: 20px; font-weight: 700; margin: 12px 0 6px; }
  .dissolved-box p { font-size: 13px; color: var(--c-muted); font-family: 'JetBrains Mono', monospace; margin-bottom: 20px; }

  /* Loading */
  .loading-wrap { padding-top: 60px; text-align: center; color: var(--c-muted); font-family: 'JetBrains Mono', monospace; font-size: 13px; }
`;

// ── CHANGED: 4 → 6 slots ──────────────────────────────────
const PLAYER_SLOTS = ["player1","player2","player3","player4","player5","player6"];

const STATE_TEXT = { correct: "đúng vị trí", present: "có trong từ nhưng sai vị trí", absent: "không có trong từ" };
const NAME_MAX = 40; // khớp database.rules.json

function SpeakerIcon({ muted }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      {muted ? <path d="m22 9-6 6M16 9l6 6" /> : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" /></>}
    </svg>
  );
}

function BackspaceIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 5H8l-6 7 6 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" /><path d="m17 9-5 6M12 9l5 6" />
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  );
}

const KEYBOARD_ROWS = [
  ["Q","W","E","R","T","Y","U","I","O","P"],
  ["A","S","D","F","G","H","J","K","L"],
  ["ENTER","Z","X","C","V","B","N","M","⌫"],
];


// ── CHANGED: added av-p5, av-p6 ───────────────────────────
const AV_CLASSES = ["av-host","av-p2","av-p3","av-p4","av-p5","av-p6"];

const CONFETTI_COLORS = ["#3fb950", "#d29922", "#58a6ff", "#bc8cff", "#f85149", "#e6edf3"];
const EMPTY_GUESSES = [];

function MuteButton() {
  const [muted, setMutedState] = useState(isMuted());

  function handleToggle() {
    const nextMuted = toggleMute();
    setMutedState(nextMuted);
    if (!nextMuted) playSfx("key");
  }

  return (
    <button
      type="button"
      className="wld-mute"
      onClick={handleToggle}
      onKeyDown={event => event.stopPropagation()}
      title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
      aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
      aria-pressed={muted}
    >
      <SpeakerIcon muted={muted} />
    </button>
  );
}

function spawnWordleConfetti(host, count = 52) {
  if (!host || prefersReducedMotion()) return;
  const rect = host.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + Math.min(rect.height * 0.42, 240);

  for (let i = 0; i < count; i++) {
    const particle = document.createElement("span");
    const size = 5 + Math.random() * 7;
    particle.className = "confetti-bit";
    particle.style.cssText = `left:${centerX}px;top:${centerY}px;width:${size}px;height:${size * (i % 3 === 0 ? 1.8 : 1)}px;background:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]};border-radius:${i % 3 === 0 ? "2px" : "50%"};`;
    host.appendChild(particle);

    const angle = Math.random() * Math.PI * 2;
    const distance = 0.24 + Math.random() * 0.36;
    animate(particle, {
      translateX: [0, Math.cos(angle) * distance * window.innerWidth],
      translateY: [0, Math.sin(angle) * distance * window.innerHeight + 180],
      rotate: [0, Math.random() * 720 - 360],
      scale: [1, 0.25],
      opacity: [1, 0],
      duration: 1000 + Math.random() * 900,
      delay: Math.random() * 280,
      ease: "outQuart",
      onComplete: () => particle.remove(),
    });
  }
}

function DissolvedOverlay({ onLeave }) {
  return (
    <div className="dissolved-overlay">
      <div className="dissolved-box" role="alertdialog" aria-modal="true" aria-labelledby="wld-dissolved-title" aria-describedby="wld-dissolved-desc">
        <h2 id="wld-dissolved-title">Phòng đã đóng</h2>
        <p id="wld-dissolved-desc">Một người chơi đã thoát khỏi phòng.</p>
        <button className="btn btn-primary" onClick={onLeave} autoFocus>Về trang chủ</button>
      </div>
    </div>
  );
}

function OthersPanel({ myRole, players, wordle }) {
  const others = PLAYER_SLOTS.filter(role => role !== myRole && players?.[role]);
  if (!others.length) return null;
  return (
    <div className="sidebar-others" role="list" aria-label="Tiến độ của người chơi khác">
      {others.map(role => {
        const playerData = wordle?.playerData?.[role];
        const guesses = playerData?.guesses ?? EMPTY_GUESSES;
        const score = playerData?.score ?? 0;
        const wordDone = playerData?.wordDone;
        return (
          <div className="sidebar-player" key={role} role="listitem"
            aria-label={`${players[role]?.name}: ${score} điểm, ${wordDone ? "đã xong từ này" : `đã đoán ${guesses.length}/${MAX_GUESSES} lần`}`}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 4 }}>
              <UserAvatar
                name={players[role]?.name}
                avatar={players[role]?.avatar}
                className="av av-host"
                style={{ width: 30, height: 30, fontSize: 12 }}
              />
            </div>
            <div className="sidebar-player-name" aria-hidden="true">{players[role]?.name}</div>
            <div className="sidebar-mini-grid" aria-hidden="true">
              {Array(MAX_GUESSES).fill(null).map((_, rowIndex) => {
                const guess = guesses[rowIndex];
                return (
                  <div className="mini-row" key={rowIndex}>
                    {Array(5).fill(null).map((_, cellIndex) => (
                      <div key={cellIndex} className={`mini-cell ${guess?.result?.[cellIndex] ?? ""}`} />
                    ))}
                  </div>
                );
              })}
            </div>
            <div className="sidebar-score" aria-hidden="true">{score}đ</div>
            <div className={`sidebar-status ${wordDone ? "done" : "waiting"}`} aria-hidden="true">
              {wordDone ? "✓" : "..."}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function WordleApp() {
  const { displayName, avatar, isGoogle } = useAuth();
  const [screen, setScreen]           = useState("lobby");
  const [name, setName]               = useState("");
  const [inputRoomId, setInputRoomId] = useState(readInviteRoom);
  const [roomId, setRoomId]           = useState("");
  useRoomUrlSync(roomId);
  const [myRole, setMyRole]           = useState("");
  const [roomData, setRoomData]       = useState(null);
  const [currentInput, setCurrentInput] = useState("");
  const [error, setError]             = useState("");
  const [notice, setNotice]           = useState(null);
  const [timeLeft, setTimeLeft]       = useState(WORD_TIME_MS / 1000);
  const [copiedToast, setCopiedToast] = useState(false);
  const [dissolved, setDissolved]     = useState(false);
  const [isValidating, setIsValidating] = useState(false);

  /* ── Display name is driven by auth: Google users are locked to their
     account name; anonymous users can still type their own. ── */
  const fieldName = name || displayName;

  const appRef = useRef(null);
  const gridRef = useRef(null);
  const timerBarRef = useRef(null);
  const gameoverRef = useRef(null);
  const timerRef = useRef(null);
  const timeoutRetryRef = useRef(null);
  const timeoutFiredRef = useRef(false);
  const lastWordStartedAtRef = useRef(null);
  const lastGuessAnimationRef = useRef({ wordIdx: null, count: 0 });
  const soundStateRef = useRef({ playerCount: null, finished: false });
  const validatingRef = useRef(false);
  const mountedRef = useRef(false);
  const submitContextRef = useRef(null);

  const wordle      = roomData?.wordle;
  const players     = roomData?.players;
  const playerCount = Object.keys(players || {}).length;
  const myData      = wordle?.playerData?.[myRole];
  const wordIdx     = wordle?.currentWordIdx ?? 0;
  const currentGuesses  = myData?.guesses ?? EMPTY_GUESSES;
  const myScore         = myData?.score ?? 0;
  const myWordDone      = myData?.wordDone ?? false;
  const currentAnswer   = wordle?.words?.[wordIdx] ?? "";
  const guessCount      = currentGuesses.length;
  const latestGuessResultKey = currentGuesses[guessCount - 1]?.result?.join(",") || "";

  const keyColors = {};
  currentGuesses.forEach(g => {
    g.result.forEach((r, i) => {
      const ch = g.word[i].toUpperCase();
      const prev = keyColors[ch];
      if (r === "correct") keyColors[ch] = "correct";
      else if (r === "present" && prev !== "correct") keyColors[ch] = "present";
      else if (!prev) keyColors[ch] = "absent";
    });
  });

  useGameStyles("wld-styles", STYLES);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const logo = appRef.current?.querySelector(".logo-text");
    const cards = appRef.current?.querySelectorAll(".card");
    const animations = [];
    if (logo) {
      animations.push(animate(logo, {
        translateY: [28, 0],
        scale: [0.82, 1],
        opacity: [0, 1],
        duration: 650,
        ease: "outBack",
      }));
    }
    if (cards?.length) {
      animations.push(animate(cards, {
        translateY: [22, 0],
        opacity: [0, 1],
        duration: 500,
        delay: stagger(90, { start: 120 }),
        ease: "outQuart",
      }));
    }
    return () => animations.forEach(animation => animation.revert());
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    submitContextRef.current = {
      roomId: roomId || null,
      myRole: myRole || null,
      wordStartedAt: wordle?.wordStartedAt ?? null,
      wordDone: myWordDone,
    };
  }, [myRole, myWordDone, roomId, wordle?.wordStartedAt]);

  useEffect(() => {
    if (screen !== "game" || currentInput.length !== 5 || myWordDone || wordle?.roundOver) return;
    void isGuessValid(currentInput);
  }, [currentInput, myWordDone, screen, wordle?.roundOver]);

  /* ── Presence ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    const connRef = ref(db, ".info/connected");
    const unsub = onValue(connRef, snap => {
      if (snap.val()) {
        update(ref(db, `rooms/${roomId}/players/${myRole}`), { online: true });
        onDisconnect(ref(db, `rooms/${roomId}/players/${myRole}/online`)).set(false);
      }
    });
    return () => unsub();
  }, [roomId, myRole]);

  /* ── Listen room ── */
  useEffect(() => {
    if (!roomId) return;
    const unsub = listenRoom(roomId, data => setRoomData(data));
    return () => unsub();
  }, [roomId]);

  useEffect(() => {
    if (!roomData) return;
    const status = roomData.status;
    let nextScreen = null;
    if (status === "playing" && screen !== "game") nextScreen = "game";
    if ((status === "waiting" || status === "ready") && screen === "lobby" && roomId) nextScreen = "room";
    const shouldDissolve = status === "dissolved" && !dissolved;
    if (!nextScreen && !shouldDissolve) return;

    const timer = setTimeout(() => {
      if (nextScreen) setScreen(nextScreen);
      if (shouldDissolve) setDissolved(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [roomData, roomId, screen, dissolved]);

  useEffect(() => {
    if (!roomData) return;
    const previousCount = soundStateRef.current.playerCount;
    if (previousCount !== null && playerCount > previousCount && (screen === "room" || screen === "game")) {
      playSfx("join");
      const rows = appRef.current?.querySelectorAll(".player-row");
      if (rows?.length && !prefersReducedMotion()) {
        animate(rows, {
          translateX: [-12, 0],
          opacity: [0.4, 1],
          duration: 360,
          ease: "outQuart",
        });
      }
    }
    soundStateRef.current.playerCount = playerCount;
  }, [playerCount, roomData, screen]);

  useEffect(() => {
    const startedAt = wordle?.wordStartedAt;
    if (screen !== "game" || !startedAt || lastWordStartedAtRef.current === startedAt) return;
    const animations = [];
    const frame = requestAnimationFrame(() => {
      if (lastWordStartedAtRef.current === startedAt) return;
      const firstRound = lastWordStartedAtRef.current === null;
      lastWordStartedAtRef.current = startedAt;
      playSfx(firstRound ? "start" : "round");
      if (prefersReducedMotion()) return;

      const header = appRef.current?.querySelector(".g-top");
      const pips = appRef.current?.querySelectorAll(".word-pip");
      if (header) {
        animations.push(animate(header, {
          translateY: [-12, 0],
          opacity: [0, 1],
          duration: 420,
          ease: "outQuart",
        }));
      }
      if (pips?.length) {
        animations.push(animate(pips, {
          scaleX: [0.2, 1],
          opacity: [0.35, 1],
          duration: 420,
          delay: stagger(65),
          ease: "outBack",
        }));
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      animations.forEach(animation => animation.revert());
    };
  }, [screen, wordle?.wordStartedAt]);

  /* ── Reset on new word ── */
  const prevWordIdx = useRef(0);
  useEffect(() => {
    if (!wordle) return;
    if (wordIdx !== prevWordIdx.current) {
      prevWordIdx.current = wordIdx;
      timeoutFiredRef.current = false;
      lastGuessAnimationRef.current = { wordIdx, count: 0 };
      setCurrentInput("");
      setNotice({ text: `Từ ${wordIdx + 1}/5 bắt đầu!`, type: "info" });
    }
  }, [wordle, wordIdx]);

  /* ── Timer ── */
  useEffect(() => {
    if (screen !== "game" || !wordle?.wordStartedAt || wordle.roundOver) return;
    clearInterval(timerRef.current);
    timeoutFiredRef.current = false;
    let lastTick = -1;

    timerRef.current = setInterval(() => {
      const elapsed = serverNow() - wordle.wordStartedAt; // giờ server: mọi máy cùng một đồng hồ
      const left = Math.max(0, Math.round((WORD_TIME_MS - elapsed) / 1000));
      setTimeLeft(left);

      if (left > 0 && left <= 5 && left !== lastTick) {
        lastTick = left;
        playSfx("tick");
        if (left <= 3 && timerBarRef.current && !prefersReducedMotion()) {
          animate(timerBarRef.current, {
            scaleY: [1, 1.8, 1],
            opacity: [1, 0.45, 1],
            duration: 240,
            ease: "outQuad",
          });
        }
      }

      if (left === 0 && !timeoutFiredRef.current) {
        timeoutFiredRef.current = true;
        clearInterval(timerRef.current);
        playSfx("timeout");
        const activeRow = gridRef.current?.querySelector(".g-row.is-active");
        if (activeRow && !prefersReducedMotion()) {
          animate(activeRow, {
            translateX: [0, -9, 9, -5, 5, 0],
            duration: 420,
            ease: "outQuad",
          });
        }
        setNotice({ text: `Hết giờ! Đáp án: "${currentAnswer.toUpperCase()}"`, type: "timeout" });
        // Mọi client đều xử lý hết giờ (host ngay, người khác dự phòng sau 2s) —
        // trước đây chỉ player1, host thoát là cả phòng kẹt. Transaction chống trùng.
        const key = wordle.wordStartedAt;
        const fire = () => handleWordTimeout(roomId, key);
        timeoutRetryRef.current = setTimeout(function again() {
          fire();
          timeoutRetryRef.current = setTimeout(again, 4000);
        }, myRole === "player1" ? 0 : 2000);
      }
    }, 250);

    return () => { clearInterval(timerRef.current); clearTimeout(timeoutRetryRef.current); };
  }, [wordle?.wordStartedAt, wordle?.roundOver, screen, currentAnswer, myRole, roomId]);

  /* ── Sang từ mới sau khi hết giờ (đã cho xem đáp án) hoặc khi người còn lại
   *    đã xong hết (ai đó vừa thoát). Mọi client cùng hẹn giờ + thử lại; trước
   *    đây chỉ người xử lý hết giờ làm, họ rời trang trong 4s chờ là kẹt. ── */
  const revealKey = wordle?.wordStartedAt;
  const timedOutAt = wordle?.timedOutAt;
  const onlineNotDone = Object.entries(wordle?.playerData || {})
    .filter(([r, pd]) => players?.[r]?.online !== false && !pd?.wordDone).length;
  const shouldAdvance = screen === "game" && !!wordle && !wordle.roundOver && !!revealKey
    && (!!timedOutAt || onlineNotDone === 0);
  useEffect(() => {
    if (!shouldAdvance) return;
    const wait = timedOutAt ? Math.max(0, timedOutAt + WORD_REVEAL_DELAY_MS - serverNow()) : 1500;
    const backup = myRole === "player1" ? 0 : 2000;
    let t = setTimeout(function again() {
      advanceAfterReveal(roomId, revealKey);
      t = setTimeout(again, 4000);
    }, wait + backup);
    return () => clearTimeout(t);
  }, [shouldAdvance, revealKey, timedOutAt, myRole, roomId]);

  /* ── Notice auto-clear ── */
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2800);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const activeRow = gridRef.current?.querySelector(".g-row.is-active");
    const filledCells = activeRow?.querySelectorAll(".cell.filled");
    const cell = filledCells?.[filledCells.length - 1];
    if (!cell || prefersReducedMotion()) return;
    const animation = animate(cell, {
      scale: [0.72, 1.14, 1],
      duration: 190,
      ease: "outBack",
    });
    return () => animation.revert();
  }, [currentInput, myWordDone]);

  useEffect(() => {
    if (screen !== "game") return;
    const previous = lastGuessAnimationRef.current;
    if (wordIdx !== previous.wordIdx) {
      lastGuessAnimationRef.current = { wordIdx, count: guessCount };
      return;
    }
    if (guessCount <= previous.count || !latestGuessResultKey) return;

    const row = gridRef.current?.querySelectorAll(".g-row")[guessCount - 1];
    const cells = row?.querySelectorAll(".cell");
    const latestResults = latestGuessResultKey.split(",");
    if (!cells?.length || latestResults.length !== 5) return;

    lastGuessAnimationRef.current = { wordIdx, count: guessCount };
    if (prefersReducedMotion()) {
      latestResults.forEach((result, index) => playSfx(result, 0.12 + index * 0.1));
      if (latestResults.every(result => result === "correct")) playSfx("solved", 0.62);
      return;
    }
    const flip = animate(cells, {
      rotateX: [0, 90, 90, 0],
      duration: 580,
      delay: stagger(95),
      ease: "inOutQuad",
    });
    latestResults.forEach((result, index) => playSfx(result, 0.12 + index * 0.1));

    let solvedBounce = null;
    const isSolved = latestResults.every(result => result === "correct");
    if (isSolved) {
      solvedBounce = animate(cells, {
        translateY: [0, -10, 0],
        scale: [1, 1.14, 1],
        duration: 520,
        delay: stagger(75, { start: 500 }),
        ease: "outBack",
      });
      playSfx("solved", 0.62);
    }

    return () => {
      if (!row?.isConnected) {
        flip.revert();
        solvedBounce?.revert();
      }
    };
  }, [screen, wordIdx, guessCount, latestGuessResultKey]);

  /* ── Keyboard handler ── */
  const showValidationError = useCallback((message) => {
    setError(message);
    playSfx("invalid");
    const activeRow = gridRef.current?.querySelector(".g-row.is-active");
    if (activeRow && !prefersReducedMotion()) {
      animate(activeRow, {
        translateX: [0, -9, 9, -5, 5, 0],
        duration: 380,
        ease: "outQuad",
      });
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (isValidating || validatingRef.current) return;
    if (currentInput.length !== 5) {
      showValidationError("Từ phải đủ 5 chữ cái.");
      return;
    }

    const guess = currentInput.toLowerCase();
    const submitContext = submitContextRef.current;
    if (!submitContext) return;

    validatingRef.current = true;
    setIsValidating(true);
    const valid = await isGuessValid(guess);
    const currentContext = submitContextRef.current;
    const contextMatches = mountedRef.current && currentContext &&
      currentContext.roomId === submitContext.roomId &&
      currentContext.myRole === submitContext.myRole &&
      currentContext.wordStartedAt === submitContext.wordStartedAt &&
      !currentContext.wordDone;
    if (!contextMatches) {
      validatingRef.current = false;
      setIsValidating(false);
      return;
    }

    if (!valid) {
      validatingRef.current = false;
      setIsValidating(false);
      showValidationError(`"${guess.toUpperCase()}" không có trong từ điển — thử từ khác (không mất lượt).`);
      return;
    }

    setError("");
    const result = checkGuess(guess, currentAnswer);
    const isSolved = result.every(r => r === "correct");
    const rowIdx = guessCount;

    setCurrentInput("");
    const accepted = await submitGuess(roomId, myRole, guess, submitContext.wordStartedAt).finally(() => {
      validatingRef.current = false;
      setIsValidating(false);
    });
    if (!accepted) return;

    const latestContext = submitContextRef.current;
    if (!mountedRef.current || !latestContext ||
      latestContext.roomId !== submitContext.roomId ||
      latestContext.myRole !== submitContext.myRole ||
      latestContext.wordStartedAt !== submitContext.wordStartedAt) return;

    if (isSolved) {
      setNotice({ text: `✓ Chính xác! "${currentAnswer.toUpperCase()}"`, type: "solved" });
    } else if (rowIdx + 1 >= MAX_GUESSES) {
      setNotice({ text: `✗ Đáp án là "${currentAnswer.toUpperCase()}"`, type: "failed" });
    }
  }, [currentAnswer, currentInput, guessCount, isValidating, myRole, roomId, showValidationError]);

  const handleKey = useCallback((key) => {
    if (myWordDone || !wordle || wordle.roundOver) return;
    if (key === "⌫" || key === "BACKSPACE") {
      setCurrentInput(prev => prev.slice(0, -1));
      playSfx("backspace");
    } else if (key === "ENTER") {
      playSfx("click");
      handleSubmit();
    } else if (/^[A-Z]$/.test(key) && currentInput.length < 5) {
      setCurrentInput(prev => prev + key);
      playSfx("key");
    }
  }, [currentInput.length, handleSubmit, myWordDone, wordle]);

  useEffect(() => {
    const fn = e => {
      // Ctrl+R / Ctrl+C… không phải gõ chữ; đang gõ trong ô nhập (sảnh) thì để ô nhập xử lý
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const k = e.key.toUpperCase();
      if (k === "ENTER") {
        if (e.repeat) return;
        // Enter khi một nút đang focus sẽ "bấm" nút đó → vừa gửi vừa gõ thêm chữ. Chặn click mặc định.
        if (e.target?.classList?.contains("key")) e.preventDefault();
      }
      if (k === "BACKSPACE") handleKey("⌫");
      else if (k === "ENTER") handleKey("ENTER");
      else if (/^[A-Z]$/.test(k)) handleKey(k);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [handleKey]);

  /* ── Lobby actions ── */
  async function handleCreate() {
    if (!fieldName.trim()) {
      showValidationError("Hãy nhập tên của bạn trước khi tạo phòng.");
      return;
    }
    setError("");
    playSfx("click");
    const id = await createRoom(fieldName.trim(), { avatar });
    setRoomId(id); setMyRole("player1"); setScreen("room");
  }

  async function handleJoin() {
    if (!fieldName.trim()) {
      showValidationError("Hãy nhập tên của bạn trước khi vào phòng.");
      return;
    }
    if (!inputRoomId.trim()) {
      showValidationError("Hãy nhập mã phòng 6 ký tự mà bạn bè gửi cho bạn.");
      return;
    }
    setError("");
    playSfx("click");
    try {
      const slot = await joinRoom(inputRoomId.toUpperCase(), fieldName.trim(), { avatar });
      setRoomId(inputRoomId.toUpperCase()); setMyRole(slot); setScreen("room");
    } catch (e) {
      showValidationError(e.message);
    }
  }

  async function handleStart() {
    if (playerCount < 2) return;
    playSfx("click");
    await startWordleGame(roomId);
  }

  async function handleRematch() {
    playSfx("click");
    await requestWordleRematch(roomId, myRole);
  }

  function handleLeave() {
    playSfx("click");
    setPlayerOnline(roomId, myRole, false);
    setRoomId(""); setMyRole(""); setRoomData(null);
    setScreen("lobby"); setDissolved(false);
    setCurrentInput(""); setError(""); setNotice(null);
    lastWordStartedAtRef.current = null;
    lastGuessAnimationRef.current = { wordIdx: null, count: 0 };
    soundStateRef.current = { playerCount: null, finished: false };
  }

  function handleCopy() {
    playSfx("copy");
    copyInviteLink(roomId);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 1800);
  }

  /* ── Build grid rows ── */
  function buildRows() {
    const rows = [];
    for (let i = 0; i < currentGuesses.length; i++) {
      const g = currentGuesses[i];
      rows.push({
        cells: g.word.split("").map((ch, j) => ({
          ch: ch.toUpperCase(),
          state: g.result[j],
        })),
        isActive: false,
      });
    }
    if (rows.length < MAX_GUESSES && !myWordDone) {
      const cells = Array(5).fill(null).map((_, j) => ({
        ch: currentInput[j]?.toUpperCase() ?? "",
        state: currentInput[j] ? "filled" : "active-row",
      }));
      rows.push({ cells, isActive: true });
    }
    while (rows.length < MAX_GUESSES) {
      rows.push({
        cells: Array(5).fill({ ch: "", state: "" }),
        isActive: false,
      });
    }
    return rows;
  }

  useEffect(() => {
    if (!wordle?.roundOver) {
      soundStateRef.current.finished = false;
      return;
    }
    if (soundStateRef.current.finished) return;

    const host = gameoverRef.current;
    const animations = [];
    const frame = requestAnimationFrame(() => {
      if (soundStateRef.current.finished) return;
      soundStateRef.current.finished = true;

      const scores = Object.values(wordle.playerData || {}).map(player => player.score ?? 0);
      const topScore = Math.max(0, ...scores);
      const isWinner = (wordle.playerData?.[myRole]?.score ?? 0) === topScore;
      playSfx(isWinner ? "win" : "complete");

      spawnWordleConfetti(host, isWinner ? 56 : 18);
      if (!host || prefersReducedMotion()) return;

      const icon = host.querySelector(".go-icon");
      const title = host.querySelector(".go-title");
      const leaderboardRows = host.querySelectorAll(".lb-row");
      if (icon) {
        animations.push(animate(icon, {
          scale: [0, 1.2, 1],
          rotate: [-14, 8, 0],
          duration: 820,
          delay: 100,
          ease: "outBack",
        }));
      }
      if (title) {
        animations.push(animate(title, {
          translateY: [24, 0],
          opacity: [0, 1],
          duration: 520,
          delay: 220,
          ease: "outQuart",
        }));
      }
      if (leaderboardRows.length) {
        animations.push(animate(leaderboardRows, {
          translateX: [-28, 0],
          opacity: [0, 1],
          duration: 420,
          delay: stagger(75, { start: 300 }),
          ease: "outQuart",
        }));
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      if (!host?.isConnected) animations.forEach(animation => animation.revert());
    };
  }, [wordle, myRole]);

  /* ═══════════════ RENDER ═══════════════ */

  /* LOBBY */
  if (screen === "lobby") return (
    <div className="app" ref={appRef}>
      <MuteButton />
      {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
      <div className="lobby-wrap">
        <h1 className="logo"><span className="logo-text" style={{ display: "block" }}>Wor<em>dle</em></span></h1>
        {/* CHANGED: 4 → 6 */}
        <p className="logo-sub">// đoán từ 5 chữ · 2–6 người · realtime</p>
        <section className="card" aria-labelledby="wld-create-title">
          <h2 className="card-title" id="wld-create-title">Tạo phòng mới</h2>
          <label className="field-label" htmlFor="wld-name-create">Tên của bạn</label>
          <input id="wld-name-create" className={`inp${isGoogle ? " inp-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
            disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
            onChange={e => { setName(e.target.value); setError(""); }}
            onKeyDown={e => isSubmitEnter(e) && handleCreate()} />
          <button className="btn btn-primary" onClick={handleCreate}>Tạo phòng →</button>
        </section>
        <section className="card" aria-labelledby="wld-join-title">
          <h2 className="card-title" id="wld-join-title">Tham gia phòng</h2>
          <label className="field-label" htmlFor="wld-name-join">Tên của bạn</label>
          <input id="wld-name-join" className={`inp${isGoogle ? " inp-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
            disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
            onChange={e => { setName(e.target.value); setError(""); }} />
          <label className="field-label" htmlFor="wld-room-join">Mã phòng</label>
          <input id="wld-room-join" className="inp inp-mono" placeholder="vd: ABC123" value={inputRoomId}
            maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            onChange={e => { setInputRoomId(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase()); setError(""); }}
            onKeyDown={e => isSubmitEnter(e) && handleJoin()} />
          <button className="btn btn-secondary" onClick={handleJoin}>Tham gia →</button>
        </section>
        {error && <p className="err" role="alert">{error}</p>}
      </div>
    </div>
  );

  /* ROOM LOBBY */
  if (screen === "room") return (
    <div className="app" ref={appRef}>
      <MuteButton />
      {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
      <div className="card" style={{ marginTop: 32 }}>
        <h2 className="card-title">Mã phòng</h2>
        <div className="room-code-wrap">
          <button type="button" className="room-code" onClick={handleCopy}
            aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để copy link mời`}>{roomId}</button>
        </div>
        {/* CHANGED: /4 → /6 */}
        <div className="room-hint">nhấn để copy link mời · {playerCount}/6 người</div>
        <hr className="divider" />
        {PLAYER_SLOTS.map((slot, idx) => {
          const p    = players?.[slot];
          const isMe = slot === myRole;
          return (
            <div className="player-row" key={slot}>
              <UserAvatar name={p?.name} avatar={p?.avatar} className={`av ${p ? AV_CLASSES[idx] : "av-empty"}`} fallback={idx + 1} />
              <div className={`p-name${!p ? " p-name-empty" : ""}`}>
                {p?.name ?? "Chờ..."}
                {isMe && <span className="p-tag tag-you">bạn</span>}
              </div>
              <span className={`p-tag ${idx === 0 ? "tag-host" : p ? "tag-join" : "tag-wait"}${!p ? " pulse" : ""}`}>
                {idx === 0 ? "host" : p ? "joined" : "waiting"}
              </span>
            </div>
          );
        })}
        <hr className="divider" />
        {myRole === "player1"
          ? <button className="btn btn-primary" onClick={handleStart} disabled={playerCount < 2}>
              {/* CHANGED: /4 → /6 */}
              {playerCount < 2 ? `Chờ người... (${playerCount}/6)` : `▶ Bắt đầu — ${playerCount} người`}
            </button>
          : <p style={{ textAlign:"center", color:"var(--c-muted)", fontSize:13, fontFamily:"'JetBrains Mono',monospace" }}>Chờ host bắt đầu...</p>
        }
        <button className="btn btn-danger" onClick={handleLeave}>Thoát phòng</button>
      </div>
      {copiedToast && <div className="toast" role="status">✓ Đã copy link mời!</div>}
    </div>
  );

  /* GAME OVER */
  if (wordle?.roundOver) {
    const pd = wordle.playerData || {};
    const sorted = Object.entries(pd)
      .map(([role, d]) => ({ role, name: players?.[role]?.name ?? role, score: d.score ?? 0 }))
      .sort((a, b) => b.score - a.score);
    const myRematch    = wordle.rematch?.[myRole];
    const rematchCount = Object.keys(wordle.rematch || {}).length;

    return (
      <div className="app" ref={appRef}>
        <MuteButton />
        {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
        <div className="gameover-wrap" ref={gameoverRef}>
          <div className="go-card">
            <div className="go-icon"><TrophyIcon /></div>
            <h2 className="go-title">Kết quả</h2>
            <div className="go-sub">5 từ · {WORD_TIME_MS / 60000} phút/từ · tối đa {MAX_SCORE_PER_WORD}đ/từ</div>
            <ol className="lb" aria-label="Bảng xếp hạng ván này">
              {sorted.map((p, i) => (
                <li key={p.role} className={`lb-row${p.role === myRole ? " me" : ""}`}
                  aria-label={`Hạng ${i + 1}: ${p.name}${p.role === myRole ? " (bạn)" : ""}, ${p.score} điểm`}>
                  <span className={`lb-rank${i < 3 ? ` r${i + 1}` : ""}`} aria-hidden="true">{i + 1}</span>
                  <UserAvatar
                    name={p.name}
                    avatar={players?.[p.role]?.avatar}
                    className="av av-host"
                    style={{ width: 30, height: 30, fontSize: 12 }}
                  />
                  <span className="lb-name">
                    {p.name}
                    {p.role === myRole && <span className="lb-me-tag"> (bạn)</span>}
                  </span>
                  <span className="lb-score">{p.score}đ</span>
                </li>
              ))}
            </ol>
            <button className="btn btn-primary" onClick={handleRematch} disabled={!!myRematch} style={{ marginBottom: 8 }}>
              {myRematch ? "Đã sẵn sàng ✓" : "Chơi lại"}
            </button>
            <button className="btn btn-danger" onClick={handleLeave}>Về trang chủ</button>
            {myRematch && <p className="rematch-hint" role="status">{rematchCount}/{playerCount} người sẵn sàng...</p>}
          </div>
        </div>
      </div>
    );
  }

  /* LOADING */
  if (screen !== "game" || !wordle) return (
    <div className="app" ref={appRef}>
      <MuteButton />
      <div className="loading-wrap" role="status">Đang tải...</div>
    </div>
  );

  /* GAME */
  const rows = buildRows();
  const rowLabel = (row, ri) => {
    const word = row.cells.map(c => c.ch).join("");
    if (row.isActive) return `Lượt ${ri + 1}, đang nhập: ${word || "trống"}`;
    if (!word) return `Lượt ${ri + 1}: trống`;
    return `Lượt ${ri + 1}: ${word} — ` + row.cells.map(c => `${c.ch} ${STATE_TEXT[c.state] ?? ""}`).join(", ");
  };
  const lastGuess = currentGuesses[guessCount - 1];
  const lastGuessSummary = lastGuess
    ? `Lượt ${guessCount}: ${lastGuess.word.toUpperCase()}. ` +
      lastGuess.result.map((r, i) => `${lastGuess.word[i].toUpperCase()} ${STATE_TEXT[r]}`).join(", ")
    : "";
  const timerPct   = (timeLeft / (WORD_TIME_MS / 1000)) * 100;
  const timerColor = timerPct > 50 ? "#3fb950" : timerPct > 20 ? "#d29922" : "#f85149";

  const waitingForOthers = myWordDone && !wordle.roundOver &&
    PLAYER_SLOTS.some(r => r !== myRole && players?.[r] && players[r].online !== false
      && wordle.playerData?.[r] && !wordle.playerData[r].wordDone);

  return (
    <div className="app" ref={appRef}>
      <MuteButton />
      {dissolved && <DissolvedOverlay onLeave={handleLeave} />}

      <OthersPanel myRole={myRole} players={players} wordle={wordle} />

      {/* Header */}
      <div className="g-top">
        <h1 className="g-logo">Wor<em>dle</em></h1>
        <div className="g-room">#{roomId}</div>
      </div>

      {/* Word progress pips */}
      <div className="word-nav" aria-hidden="true">
        {Array(5).fill(null).map((_, i) => (
          <div key={i} className={`word-pip ${i < wordIdx ? "done" : i === wordIdx ? "active" : ""}`} />
        ))}
      </div>

      <div className="score-row">
        <div className="my-score">Score <span>{myScore}đ</span></div>
        <div className="word-label">từ {wordIdx + 1}/5</div>
      </div>
      <div className="timer-row">
        <div className="timer-label">Thời gian</div>
        <div className="timer-secs" style={{ color: timerColor }}>{timeLeft}s</div>
      </div>
      <div className="timer-bar-wrap" aria-hidden="true">
        <div ref={timerBarRef} className="timer-bar" style={{ width: `${timerPct}%`, background: timerColor }} />
      </div>

      <div role="status" aria-live="polite">
        {notice && (
          <div className={`notice-bar notice-${notice.type}`}>{notice.text}</div>
        )}
        {waitingForOthers && (
          <div className="notice-bar notice-info pulse">Chờ người khác hoàn thành...</div>
        )}
      </div>

      {/* Đọc kết quả lượt đoán mới nhất cho trình đọc màn hình */}
      <p className="sr-only" aria-live="polite">{lastGuessSummary}</p>

      <div className="grid-wrap">
        <div className="grid" ref={gridRef} role="group" aria-label={`Bảng đoán: đã đoán ${guessCount}/${MAX_GUESSES} lần`}>
          {rows.map((row, ri) => (
            <div key={ri} className={`g-row${row.isActive ? " is-active" : ""}`}
              role="img" aria-label={rowLabel(row, ri)}>
              {row.cells.map((cell, ci) => (
                <div key={ci} className={`cell ${cell.state}`} aria-hidden="true">{cell.ch}</div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {error && <p className="err" role="alert" style={{ marginBottom: 10 }}>{error}</p>}

      {!myWordDone && (
        <div className="kb" role="group" aria-label="Bàn phím">
          {KEYBOARD_ROWS.map((row, ri) => (
            <div key={ri} className="kb-row">
              {row.map(key => (
                <button key={key}
                  type="button"
                  className={`key${key.length > 1 ? " wide" : ""} ${keyColors[key] ?? ""}`}
                  disabled={isValidating && key === "ENTER"}
                  aria-label={key === "⌫" ? "Xoá chữ" : key === "ENTER" ? "Gửi lượt đoán"
                    : `${key}${keyColors[key] ? `, ${STATE_TEXT[keyColors[key]]}` : ""}`}
                  /* không giữ focus sau khi bấm bằng chuột/chạm — tránh Enter bàn phím thật bấm lại nút này */
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleKey(key)}>
                  {key === "⌫" ? <BackspaceIcon /> : key === "ENTER" && isValidating ? "…" : key}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {copiedToast && <div className="toast" role="status">✓ Đã copy!</div>}
    </div>
  );
}