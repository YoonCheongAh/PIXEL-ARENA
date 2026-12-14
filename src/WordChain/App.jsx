import { useState, useEffect, useRef } from "react";
import { loadFonts, useGameStyles, isSubmitEnter, seeded } from "../shared/gameUi";
import { ref, onValue, update, onDisconnect } from "firebase/database";
import { db, serverNow } from "../firebase";
import { createRoom, joinRoom, listenRoom, setPlayerOnline } from "../roomService";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import { startGame, submitWord, rejectWord, checkWord, timeoutTurn, requestRematch, TURN_SECONDS } from "./gameService";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";

/* ─── CSS ─────────────────────────────────────────────────── */
const STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Syne', sans-serif;
    background:
      radial-gradient(900px 600px at 12% -8%, rgba(29,158,117,.20), transparent 60%),
      radial-gradient(800px 500px at 100% 0%, rgba(55,138,221,.16), transparent 55%),
      radial-gradient(700px 600px at 50% 120%, rgba(160,55,221,.16), transparent 55%),
      #07070c;
    color: #f0ede8;
    min-height: 100vh;
    display: flex;
    align-items: safe center;
    justify-content: center;
    overflow-x: hidden;
  }

  /* floating ambient blobs */
  .bg-orbs { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
  .orb { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .35; animation: float 14s ease-in-out infinite; }
  .orb-1 { width: 320px; height: 320px; background: #1D9E75; top: -80px; left: -60px; }
  .orb-2 { width: 280px; height: 280px; background: #378ADD; bottom: -60px; right: -40px; animation-delay: -4s; }
  .orb-3 { width: 220px; height: 220px; background: #A037DD; top: 40%; left: 60%; animation-delay: -8s; }
  @keyframes float {
    0%,100% { transform: translate(0,0) scale(1); }
    33% { transform: translate(30px,-40px) scale(1.08); }
    66% { transform: translate(-25px,25px) scale(0.95); }
  }

  .app { position: relative; z-index: 1; width: 100%; max-width: 540px; padding: 24px 16px; text-align: center; animation: appIn .4s ease; }
  @keyframes appIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }

  .lobby-title {
    font-size: 58px; font-weight: 800; line-height: .95;
    letter-spacing: -2px; margin-bottom: 8px; text-align: center;
  }
  .lobby-title span {
    background: linear-gradient(120deg, #1D9E75, #2fd6a0 40%, #378ADD);
    -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    animation: hueShift 6s linear infinite;
  }
  @keyframes hueShift { 0%,100% { filter: hue-rotate(0deg); } 50% { filter: hue-rotate(18deg); } }
  .lobby-sub { font-size: 13px; color: #9a9aaa; margin-bottom: 32px; font-family: 'DM Mono', monospace; text-align: center; }

  .card {
    position: relative;
    background: linear-gradient(180deg, rgba(25,25,34,.9), rgba(16,16,22,.9));
    border: 1px solid rgba(255,255,255,.06);
    border-radius: 18px; padding: 24px; margin-bottom: 14px;
    backdrop-filter: blur(12px);
    box-shadow: 0 12px 40px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.04);
    transition: transform .2s, border-color .2s, box-shadow .2s;
  }
  .card-label {
    font-size: 11px; font-weight: 700; color: #1D9E75;
    letter-spacing: 1.6px; text-transform: uppercase; margin-bottom: 14px;
  }

  .input {
    width: 100%; background: rgba(7,7,12,.7); border: 1px solid #2a2a35;
    border-radius: 12px; color: #f0ede8; font-family: 'DM Mono', monospace;
    font-size: 15px; padding: 13px 14px; outline: none; min-height: 46px;
    transition: border-color .15s, box-shadow .15s; margin-bottom: 10px;
  }
  .input:focus { border-color: #1D9E75; box-shadow: 0 0 0 3px rgba(29,158,117,.18); }
  .input::placeholder { color: #6b6b7a; }
  .field-label {
    display: block; text-align: left; font-family: 'DM Mono', monospace;
    font-size: 12px; color: #a0a0b0; margin: 0 0 6px 2px;
  }
  .input-locked {
    opacity: .5; cursor: not-allowed; color: #9aa;
    background: rgba(30,30,40,.35);
  }

  .btn {
    width: 100%; padding: 14px; border-radius: 12px; border: none;
    font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 700;
    cursor: pointer; transition: filter .15s, transform .1s, box-shadow .15s;
  }
  .btn:active { transform: scale(0.97); }
  .btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .btn-primary {
    background: linear-gradient(120deg, #1D9E75, #25c089);
    color: #fff; box-shadow: 0 8px 24px rgba(29,158,117,.35);
  }
  .btn-primary:hover:not(:disabled) { filter: brightness(1.08); box-shadow: 0 10px 30px rgba(29,158,117,.5); }
  .btn-outline { background: rgba(255,255,255,.03); color: #f0ede8; border: 1px solid #2a2a35; }
  .btn-outline:hover:not(:disabled) { border-color: #378ADD; background: rgba(55,138,221,.08); }

  .err { color: #ff8a8a; font-size: 13px; font-family: 'DM Mono', monospace; margin-top: 8px; animation: fadeIn .25s; }

  .room-code {
    display: block; width: 100%; border: none; background: none; cursor: pointer;
    border-radius: 12px;
    font-family: 'DM Mono', monospace; font-size: 44px; font-weight: 500;
    letter-spacing: 10px; text-align: center; padding: 18px 0 4px;
    background: linear-gradient(120deg, #1D9E75, #378ADD);
    -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    transition: transform .15s;
  }
  .room-code:hover { transform: scale(1.03); }
  .room-code-hint { text-align: center; font-size: 12px; color: #9a9aaa; margin-bottom: 8px; font-family: 'DM Mono', monospace; }

  .player-row {
    display: flex; align-items: center; gap: 12px;
    padding: 12px 0; border-bottom: 1px solid rgba(255,255,255,.05);
    animation: rowIn .3s ease backwards;
  }
  .player-row:nth-child(2){animation-delay:.04s}.player-row:nth-child(3){animation-delay:.08s}
  .player-row:nth-child(4){animation-delay:.12s}.player-row:nth-child(5){animation-delay:.16s}
  @keyframes rowIn { from{opacity:0;transform:translateX(-10px)} to{opacity:1;transform:translateX(0)} }
  .player-row:last-child { border-bottom: none; }
  .player-avatar {
    width: 40px; height: 40px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; font-weight: 800; flex-shrink: 0;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.08);
  }
  .av-1 { background: linear-gradient(135deg,#0f3d2e,#155c45); color: #5DCAA5; }
  .av-2 { background: #16161e; color: #8a8a9a; }
  .av-2.filled { background: linear-gradient(135deg,#0c2d4a,#16466e); color: #85B7EB; }
  .av-3 { background: #16161e; color: #8a8a9a; }
  .av-3.filled { background: linear-gradient(135deg,#3d1f0e,#5c3018); color: #EBA085; }
  .av-4 { background: #16161e; color: #8a8a9a; }
  .av-4.filled { background: linear-gradient(135deg,#2a0e3d,#461a5c); color: #C385EB; }
  .player-name { font-size: 14px; font-weight: 600; text-align: left; min-width: 0; }
  .player-name.empty { color: #8a8a9a; font-weight: 400; }
  .player-badge {
    margin-left: auto; font-size: 11px; font-family: 'DM Mono', monospace;
    padding: 4px 9px; border-radius: 20px; font-weight: 500;
  }
  .badge-host { background: rgba(29,158,117,.16); color: #2fd6a0; }
  .badge-wait { background: #16161e; color: #9a9aaa; }
  .badge-joined { background: rgba(55,138,221,.16); color: #85B7EB; }
  .badge-you { background: rgba(255,255,255,.06); color: #b0b0bc; font-size: 10px; margin-left: 6px; padding: 2px 7px; border-radius: 10px; }

  .pulse { animation: pulse 1.5s infinite; }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }

  .game-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .game-room { font-family: 'DM Mono', monospace; font-size: 12px; color: #8a8a9a; }
  .game-logo { font-size: 20px; font-weight: 800; letter-spacing: -0.5px; }
  .game-logo span {
    background: linear-gradient(120deg,#1D9E75,#378ADD);
    -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  }

  .players-bar { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px; }
  .player-card {
    background: linear-gradient(180deg, rgba(25,25,34,.9), rgba(16,16,22,.9));
    border: 1px solid rgba(255,255,255,.06);
    border-radius: 14px; padding: 11px 13px; transition: all .25s;
    position: relative; overflow: hidden;
  }
  .player-card.dead { opacity: 0.35; filter: grayscale(.6); }
  .player-card.p1-active { border-color: #1D9E75; box-shadow: 0 0 0 1px #1D9E75, 0 0 22px rgba(29,158,117,.35); animation: cardPulse 1.6s infinite; }
  .player-card.p2-active { border-color: #378ADD; box-shadow: 0 0 0 1px #378ADD, 0 0 22px rgba(55,138,221,.35); animation: cardPulse 1.6s infinite; }
  .player-card.p3-active { border-color: #DD7537; box-shadow: 0 0 0 1px #DD7537, 0 0 22px rgba(221,117,55,.35); animation: cardPulse 1.6s infinite; }
  .player-card.p4-active { border-color: #A037DD; box-shadow: 0 0 0 1px #A037DD, 0 0 22px rgba(160,55,221,.35); animation: cardPulse 1.6s infinite; }
  @keyframes cardPulse { 0%,100%{ filter: brightness(1); } 50%{ filter: brightness(1.15); } }
  .pc-name { font-size: 12px; font-weight: 700; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pc-lives { display: flex; gap: 3px; color: #ff5c7a; }
  .heart { display: inline-flex; transition: opacity .35s, transform .35s, filter .35s; transform-origin: center; }
  .heart.lost { opacity: 0.15; filter: grayscale(1); transform: scale(.8); }
  .heart.beat { animation: heartBeat 1.4s infinite; }
  @keyframes heartBeat { 0%,100%{transform:scale(1)} 15%{transform:scale(1.25)} 30%{transform:scale(1)} }
  .active-dot {
    position: absolute; top: 9px; right: 9px;
    width: 8px; height: 8px; border-radius: 50%;
    animation: blink 1s infinite;
  }
  .dot-p1 { background: #1D9E75; box-shadow: 0 0 8px #1D9E75; }
  .dot-p2 { background: #378ADD; box-shadow: 0 0 8px #378ADD; }
  .dot-p3 { background: #DD7537; box-shadow: 0 0 8px #DD7537; }
  .dot-p4 { background: #A037DD; box-shadow: 0 0 8px #A037DD; }
  @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.3} }

  .timer-wrap { position: relative; margin-bottom: 4px; height: 8px; width: 100%; background: #16161e; border-radius: 999px; overflow: hidden; box-shadow: inset 0 1px 2px rgba(0,0,0,.5); }
  .timer-bar { height: 100%; width: 100%; border-radius: 999px; transform-origin: left center; transition: transform .25s linear, background-color 0.5s; position: relative; overflow: hidden; }
  .timer-bar::after { content:''; position:absolute; inset:0; background: linear-gradient(90deg, transparent, rgba(255,255,255,.4), transparent); animation: shimmer 1.6s infinite; }
  @keyframes shimmer { from{ transform: translateX(-100%);} to{ transform: translateX(100%);} }
  .timer-bar.danger { animation: dangerFlash .6s infinite; }
  @keyframes dangerFlash { 0%,100%{ filter: brightness(1);} 50%{ filter: brightness(1.5);} }
  .timer-label { font-family: 'DM Mono', monospace; font-size: 12px; color: #9a9aaa; text-align: right; margin-top: 5px; margin-bottom: 12px; }

  .chain-box {
    background: rgba(16,16,22,.7); border: 1px solid rgba(255,255,255,.06); border-radius: 14px;
    padding: 12px; min-height: 70px; max-height: 124px;
    overflow-y: auto; display: flex; flex-wrap: wrap;
    gap: 6px; align-content: flex-start; margin-bottom: 12px;
  }
  .chain-box::-webkit-scrollbar { width: 4px; }
  .chain-box::-webkit-scrollbar-thumb { background: #2a2a35; border-radius: 2px; }
  .chain-empty { color: #8a8a9a; font-size: 12px; font-family: 'DM Mono', monospace; }
  .word-chip {
    font-family: 'DM Mono', monospace; font-size: 12px; font-weight: 500;
    padding: 5px 10px; border-radius: 20px; animation: chipPop 0.32s cubic-bezier(.34,1.56,.64,1);
  }
  @keyframes chipPop { 0%{transform:scale(0.4) translateY(8px);opacity:0} 60%{transform:scale(1.12)} 100%{transform:scale(1) translateY(0);opacity:1} }
  .chip-p1 { background: rgba(29,158,117,.14); color: #5DCAA5; border: 1px solid rgba(29,158,117,.4); }
  .chip-p2 { background: rgba(55,138,221,.14); color: #85B7EB; border: 1px solid rgba(55,138,221,.4); }
  .chip-p3 { background: rgba(221,117,55,.14); color: #EBA085; border: 1px solid rgba(221,117,55,.4); }
  .chip-p4 { background: rgba(160,55,221,.14); color: #C385EB; border: 1px solid rgba(160,55,221,.4); }

  .hint-box {
    background: linear-gradient(135deg, rgba(29,158,117,.1), rgba(55,138,221,.06));
    border: 1px solid rgba(29,158,117,.25); border-radius: 14px;
    padding: 12px 14px; display: flex; align-items: center; gap: 12px; margin-bottom: 12px;
  }
  .hint-letter {
    font-family: 'DM Mono', monospace; font-size: 40px; font-weight: 500; line-height: 1; min-width: 40px;
    background: linear-gradient(120deg,#1D9E75,#2fd6a0); -webkit-background-clip: text; background-clip: text;
    -webkit-text-fill-color: transparent; animation: letterBob 2s ease-in-out infinite;
  }
  @keyframes letterBob { 0%,100%{ transform: translateY(0) rotate(-2deg);} 50%{ transform: translateY(-4px) rotate(2deg);} }
  .hint-meta { flex: 1; text-align: left; }
  .hint-title { font-size: 12px; color: #9a9aaa; margin-bottom: 2px; }
  .hint-last { font-family: 'DM Mono', monospace; font-size: 13px; color: #9a9aaa; }
  .hint-last strong { color: #f0ede8; }
  .turn-label { font-size: 12px; font-family: 'DM Mono', monospace; padding: 6px 11px; border-radius: 20px; white-space: nowrap; }
  .turn-you { background: rgba(29,158,117,.18); color: #2fd6a0; animation: pulse 1.4s infinite; }
  .turn-wait { background: #16161e; color: #9a9aaa; }

  .input-row { display: flex; gap: 8px; margin-bottom: 8px; }
  .word-input {
    flex: 1; background: rgba(7,7,12,.7); border: 1.5px solid #2a2a35;
    border-radius: 12px; color: #f0ede8; font-family: 'DM Mono', monospace;
    font-size: 16px; font-weight: 500; padding: 12px 14px; outline: none; min-height: 48px; min-width: 0;
    transition: border-color .15s, box-shadow .15s; text-transform: lowercase;
  }
  .word-input:focus { border-color: #1D9E75; box-shadow: 0 0 0 3px rgba(29,158,117,.18); }
  .word-input.error { border-color: #ff7676; animation: shake 0.35s; }
  @keyframes shake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-7px)} 40%{transform:translateX(7px)} 60%{transform:translateX(-5px)} 80%{transform:translateX(5px)} }
  .word-input:disabled { opacity: 0.45; cursor: not-allowed; }
  .word-input::placeholder { color: #6b6b7a; text-transform: none; }

  .send-btn {
    padding: 12px 18px; min-height: 48px; background: linear-gradient(120deg,#1D9E75,#25c089); border: none; border-radius: 12px;
    color: #fff; font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 700;
    cursor: pointer; transition: filter .15s, transform .1s; white-space: nowrap;
    box-shadow: 0 6px 18px rgba(29,158,117,.3);
  }
  .send-btn:hover:not(:disabled) { filter: brightness(1.1); }
  .send-btn:active:not(:disabled) { transform: scale(0.96); }
  .send-btn:disabled { opacity: 0.3; cursor: not-allowed; box-shadow: none; }

  .timeout-notice {
    font-family: 'DM Mono', monospace; font-size: 13px;
    color: #EF9F27; text-align: center; margin-bottom: 6px;
    animation: fadeIn 0.3s;
  }
  @keyframes fadeIn { from{opacity:0} to{opacity:1} }

  .gameover {
    position: relative; text-align: center; padding: 32px 24px;
    background: linear-gradient(180deg, rgba(25,25,34,.95), rgba(16,16,22,.95));
    border: 1px solid rgba(255,255,255,.08); border-radius: 20px; overflow: hidden;
    box-shadow: 0 20px 60px rgba(0,0,0,.5);
    animation: overIn .45s cubic-bezier(.34,1.56,.64,1);
  }
  @keyframes overIn { from{opacity:0; transform: scale(.9);} to{opacity:1; transform: scale(1);} }
  .gameover-emoji { margin-bottom: 10px; display: inline-flex; animation: trophyPop .6s cubic-bezier(.34,1.56,.64,1); }
  @keyframes trophyPop { 0%{transform:scale(0) rotate(-20deg)} 60%{transform:scale(1.25) rotate(8deg)} 100%{transform:scale(1) rotate(0)} }
  .gameover-title {
    font-size: 30px; font-weight: 800; margin-bottom: 6px;
    background: linear-gradient(120deg,#1D9E75,#378ADD); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent;
  }
  .gameover-title.lose { background: linear-gradient(120deg,#e05c5c,#DD7537); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; }
  .gameover-sub { font-size: 13px; color: #9a9aaa; font-family: 'DM Mono', monospace; margin-bottom: 22px; }
  .rematch-status { font-size: 12px; color: #EF9F27; font-family: 'DM Mono', monospace; margin-top: 10px; }

  /* confetti */
  .confetti { position: absolute; top: -10px; width: 9px; height: 14px; opacity: .9; animation: confFall linear forwards; }
  @keyframes confFall { to { transform: translateY(360px) rotate(540deg); opacity: 0; } }

  .waiting-host { text-align: center; color: #9a9aaa; font-size: 13px; font-family: 'DM Mono', monospace; }
  .btn + .btn { margin-top: 8px; }
  .divider { border: none; border-top: 1px solid rgba(255,255,255,.06); margin: 16px 0; }

  .copied-toast {
    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
    background: linear-gradient(120deg,#1D9E75,#25c089); color: #fff; font-family: 'DM Mono', monospace;
    font-size: 12px; padding: 9px 18px; border-radius: 20px;
    animation: toastIn 0.25s ease; z-index: 999; box-shadow: 0 8px 24px rgba(29,158,117,.4);
  }
  @keyframes toastIn { from{opacity:0;transform:translateX(-50%) translateY(10px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }

  .offline-badge {
    font-size: 10px; font-family: 'DM Mono', monospace;
    background: rgba(224,92,92,.16); color: #ff7676; padding: 2px 6px;
    border-radius: 6px; margin-left: 6px; vertical-align: middle;
  }
`;

loadFonts("https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Mono:wght@400;500&display=swap");

const TIMER_MAX = TURN_SECONDS;
/* Người đang tới lượt không xử lý hết giờ (rớt mạng / tab treo) → client khác làm thay sau ngần này */
const TIMEOUT_BACKUP_MS = 3000;
const PLAYER_COLORS = {
  player1: { dot: "dot-p1", chipClass: "chip-p1", activeClass: "p1-active" },
  player2: { dot: "dot-p2", chipClass: "chip-p2", activeClass: "p2-active" },
  player3: { dot: "dot-p3", chipClass: "chip-p3", activeClass: "p3-active" },
  player4: { dot: "dot-p4", chipClass: "chip-p4", activeClass: "p4-active" },
};
const PLAYER_SLOTS = ["player1", "player2", "player3", "player4"];
const NAME_MAX = 40; // khớp database.rules.json
const CONF_COLORS = ["#1D9E75", "#378ADD", "#DD7537", "#A037DD", "#EF9F27"];

/* Khai báo ở module (trước đây nằm trong App → bị tạo lại mỗi 250ms theo
   đồng hồ, React gỡ/gắn lại DOM nên nền và tim cứ chạy lại animation từ đầu). */
function Orbs() {
  return (
    <div className="bg-orbs" aria-hidden="true">
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="orb orb-3" />
    </div>
  );
}

function HeartIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.8 4.5 6.6 4.1c2.1-.2 3.9.9 5.4 2.8 1.5-1.9 3.3-3 5.4-2.8 3.8.4 5.7 4.3 4.2 7.7C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

function Hearts({ lives, active }) {
  return (
    <div className="pc-lives" aria-hidden="true">
      {[1, 2, 3].map(i => (
        <span key={i} className={`heart${i > lives ? " lost" : active && i === lives ? " beat" : ""}`}><HeartIcon /></span>
      ))}
    </div>
  );
}

function ResultIcon({ win }) {
  return win ? (
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#EF9F27" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  ) : (
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#e05c5c" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.8 4.5 6.6 4.1c2.1-.2 3.9.9 5.4 2.8 1.5-1.9 3.3-3 5.4-2.8 3.8.4 5.7 4.3 4.2 7.7C19.5 16.4 12 21 12 21z" />
      <path d="m12 7-1.5 4 3 2-1.5 4" />
    </svg>
  );
}

function Confetti() {
  return Array.from({ length: 28 }).map((_, i) => (
    <span key={i} className="confetti" aria-hidden="true" style={{
      left: `${seeded(i, 1) * 100}%`,
      background: CONF_COLORS[i % CONF_COLORS.length],
      animationDuration: `${1.6 + seeded(i, 2) * 1.4}s`,
      animationDelay: `${seeded(i, 3) * 0.6}s`,
      borderRadius: i % 2 ? "50%" : "2px",
    }} />
  ));
}

export default function App() {
  const { displayName, avatar, isGoogle } = useAuth();
  const [screen, setScreen] = useState("lobby");
  const [name, setName] = useState("");
  const [inputRoomId, setInputRoomId] = useState(readInviteRoom);
  const [roomId, setRoomId] = useState("");
  useRoomUrlSync(roomId);
  const [myRole, setMyRole] = useState("");
  const [roomData, setRoomData] = useState(null);
  const [wordInput, setWordInput] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [timeLeft, setTimeLeft] = useState(TIMER_MAX);
  const [timeoutMsg, setTimeoutMsg] = useState("");
  const [copiedToast, setCopiedToast] = useState(false);
  const timerRef = useRef(null);
  const inputRef = useRef(null);
  const handlingTimeoutRef = useRef(false);
  const chainRef = useRef(null);
  const chainLen = roomData?.game?.chain?.length ?? 0;

  /* Chuỗi từ dài hơn khung → tự cuộn tới từ mới nhất */
  useEffect(() => {
    const el = chainRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chainLen]);

  /* Display name is driven by auth: Google users are locked to their account
     name; anonymous users can still type their own. */
  const fieldName = name || displayName;
  const game = roomData?.game;
  const players = roomData?.players;
  const playerCount = Object.keys(players || {}).length;
  const myTurn = game?.turn === myRole;
  const lastWord = game?.chain?.[game.chain.length - 1] ?? "";
  const nextLetter = game?.currentLetter?.toUpperCase() ?? "—";
  const activePlayers = PLAYER_SLOTS.filter(s => players?.[s]);

  useGameStyles("wc-styles", STYLES);

  /* ── Presence: reconnect tự động ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    const connectedRef = ref(db, ".info/connected");
    const unsub = onValue(connectedRef, snap => {
      if (snap.val() === true) {
        update(ref(db, `rooms/${roomId}/players/${myRole}`), { online: true });
        onDisconnect(ref(db, `rooms/${roomId}/players/${myRole}/online`)).set(false);
      }
    });
    return () => unsub();
  }, [roomId, myRole]);

  /* ── Cleanup khi đóng tab (chủ động) ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    const handleUnload = () => setPlayerOnline(roomId, myRole, false);
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [roomId, myRole]);

  /* ── Listen room ── */
  useEffect(() => {
    if (!roomId) return;
    const unsub = listenRoom(roomId, data => setRoomData(data));
    return () => unsub();
  }, [roomId]);

  /* ── Xử lý status transition ── */
  useEffect(() => {
    if (!roomData) return;
    const s = roomData.status;
    if (s === "playing" && screen !== "game") {
      setScreen("game");
    } else if (s === "dissolved") {
      resetToLobby();
    }
    if ((s === "waiting" || s === "ready") && screen === "lobby" && roomId) {
      setScreen("room");
    }
  }, [roomData?.status]);

  /* ── Timer: tính từ turnStartedAt theo giờ SERVER, nên mọi client thấy cùng
   *    một đồng hồ (trước đây mỗi máy tự đếm từ 15 khi thấy đổi lượt). ── */
  const turnKey = game?.turnStartedAt;
  const isPlaying = screen === "game" && roomData?.status === "playing";
  useEffect(() => {
    if (!isPlaying || !turnKey) return;
    clearInterval(timerRef.current);
    setTimeoutMsg("");
    handlingTimeoutRef.current = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil(TIMER_MAX - (serverNow() - turnKey) / 1000));
      setTimeLeft(Math.min(TIMER_MAX, left));
      if (left <= 0) clearInterval(timerRef.current);
    };
    tick();
    timerRef.current = setInterval(tick, 250);
    return () => clearInterval(timerRef.current);
  }, [turnKey, isPlaying]);

  /* ── Xử lý hết giờ: người đang tới lượt xử lý ngay, người khác dự phòng.
   *    Thử lại định kỳ cho tới khi lượt đổi (lỗi mạng / bị từ chối vì lệch giờ);
   *    transaction + turnKey đảm bảo chỉ trừ máu MỘT lần dù gọi nhiều lần. ── */
  useEffect(() => {
    if (timeLeft !== 0 || !isPlaying || !game?.turn || !turnKey) return;
    const role = game.turn;
    const key = turnKey;
    if (myTurn) setTimeoutMsg("Hết giờ! Bạn mất 1 mạng — đổi sang chữ cái mới.");
    const fire = () => timeoutTurn(roomId, role, key);
    const first = setTimeout(fire, myTurn ? 0 : TIMEOUT_BACKUP_MS);
    const retry = setInterval(fire, 4000);
    return () => { clearTimeout(first); clearInterval(retry); };
  }, [timeLeft, isPlaying, turnKey]);

  /* ── Focus input khi đến lượt ── */
  useEffect(() => {
    if (myTurn) inputRef.current?.focus();
  }, [myTurn]);

  /* ── HELPERS ── */
  function resetToLobby() {
    clearInterval(timerRef.current);
    setScreen("lobby");
    setRoomId("");
    setMyRole("");
    setRoomData(null);
    setWordInput("");
    setError("");
    setTimeLeft(TIMER_MAX);
    setTimeoutMsg("");
    setCopiedToast(false);
  }

  /* ── HANDLERS ── */
  async function handleCreate() {
    if (!fieldName.trim()) return setError("Hãy nhập tên của bạn trước khi tạo phòng.");
    setError("");
    const id = await createRoom(fieldName.trim(), { avatar });
    setRoomId(id);
    setMyRole("player1");
    setScreen("room");
  }

  async function handleJoin() {
    if (!fieldName.trim()) return setError("Hãy nhập tên của bạn trước khi vào phòng.");
    if (!inputRoomId.trim()) return setError("Hãy nhập mã phòng 6 ký tự mà bạn bè gửi cho bạn.");
    setError("");
    try {
      const slot = await joinRoom(inputRoomId.toUpperCase(), fieldName.trim(), { avatar, maxPlayers: 4 });
      setRoomId(inputRoomId.toUpperCase());
      setMyRole(slot);
      setScreen("room");
    } catch (e) {
      setError(e.message);
    }
  }

  async function handleStart() {
    if (playerCount < 2) return;
    await startGame(roomId);
  }

  async function handleSubmit() {
    const word = wordInput.trim().toLowerCase();
    if (!word || checking || !myTurn) return;
    setError("");
    const key = turnKey; // từ chỉ hợp lệ cho đúng lượt này

    if (!/^[a-z]+$/.test(word)) {
      setError("Chỉ dùng chữ cái a–z, không dấu cách hay dấu tiếng Việt.");
      return;
    }
    if (word[0] !== game.currentLetter) {
      setError(`Từ phải bắt đầu bằng "${nextLetter}"!`);
      inputRef.current?.classList.add("error");
      setTimeout(() => inputRef.current?.classList.remove("error"), 400);
      return;
    }
    if (game.usedWords?.[word]) {
      setError(`"${word}" đã dùng rồi!`);
      return;
    }

    setChecking(true);
    const result = await checkWord(word);

    if (result === "error") {
      // Lỗi mạng / API → không phạt, cho thử lại
      setChecking(false);
      setError("Không kiểm tra được từ (mạng chậm?) — thử lại!");
      return;
    }
    setWordInput(""); // xoá trước khi bật lại ô nhập → Enter lần nữa không bị phạt 2 lần
    if (result === "invalid") {
      setChecking(false);
      setError(`"${word}" không có trong từ điển tiếng Anh — bạn mất 1 mạng.`);
      inputRef.current?.classList.add("error");
      setTimeout(() => inputRef.current?.classList.remove("error"), 400);
      await rejectWord(roomId, myRole, key);
      return;
    }

    const ok = await submitWord(roomId, myRole, word, key);
    setChecking(false);
    if (!ok) setError("Chậm mất rồi — lượt đã hết giờ!");
  }

  async function handleRematch() {
    await requestRematch(roomId, myRole);
  }

  async function handleExit() {
    await setPlayerOnline(roomId, myRole, false);
    resetToLobby();
  }

  function handleCopyCode() {
    copyInviteLink(roomId);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 1800);
  }

  function chipClassForIndex(i) {
    // màu theo người đã nói từ đó (trước đây chia theo index → sai sau khi có người bị loại / hết giờ)
    const role = game?.chainBy?.[i];
    return PLAYER_COLORS[role]?.chipClass ?? "chip-p1";
  }

  /* ════════════════════════════════════════
     SCREENS
  ════════════════════════════════════════ */

  /* ── LOBBY ── */
  if (screen === "lobby") return (
    <div className="app">
      <Orbs />
      <h1 className="lobby-title">Word<br /><span>Chain</span></h1>
      <p className="lobby-sub">// nối từ tiếng anh · 2–4 người · online</p>

      <section className="card" aria-labelledby="wc-create-title">
        <h2 className="card-label" id="wc-create-title">Tạo phòng mới</h2>
        <label className="field-label" htmlFor="wc-name-create">Tên của bạn</label>
        <input id="wc-name-create" className={`input${isGoogle ? " input-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
          disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
          onChange={e => { setName(e.target.value); setError(""); }}
          onKeyDown={e => isSubmitEnter(e) && handleCreate()} />
        <button className="btn btn-primary" onClick={handleCreate}>Tạo phòng →</button>
      </section>

      <section className="card" aria-labelledby="wc-join-title">
        <h2 className="card-label" id="wc-join-title">Vào phòng của bạn bè</h2>
        <label className="field-label" htmlFor="wc-name-join">Tên của bạn</label>
        <input id="wc-name-join" className={`input${isGoogle ? " input-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
          disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
          onChange={e => { setName(e.target.value); setError(""); }} />
        <label className="field-label" htmlFor="wc-room-join">Mã phòng</label>
        <input id="wc-room-join" className="input" placeholder="vd: ABC123"
          value={inputRoomId} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          onChange={e => { setInputRoomId(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase()); setError(""); }}
          onKeyDown={e => isSubmitEnter(e) && handleJoin()}
          style={{ fontFamily: "'DM Mono',monospace", letterSpacing: 3 }} />
        <button className="btn btn-outline" onClick={handleJoin}>Vào phòng →</button>
      </section>

      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );

  /* ── WAITING ROOM ── */
  if (screen === "room") return (
    <div className="app">
      <Orbs />
      <div className="card">
        <h2 className="card-label">Mã phòng — gửi cho bạn bè</h2>

        <button type="button" className="room-code" onClick={handleCopyCode}
          title="Bấm để copy link mời" aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để copy link mời`}>
          {roomId}
        </button>
        <div className="room-code-hint">bấm vào mã để copy link mời · {playerCount}/4 người</div>

        <hr className="divider" />

        {PLAYER_SLOTS.map((slot, idx) => {
          const p = players?.[slot];
          const avBase = `av-${idx + 1}`;
          const avClass = p ? `${avBase} filled` : avBase;
          return (
            <div className="player-row" key={slot}>
              <UserAvatar name={p?.name} avatar={p?.avatar} className={`player-avatar ${avClass}`} fallback={idx + 1} />
              <div className={`player-name${p ? "" : " empty"}`}>
                {p?.name ?? "Chờ người chơi..."}
                {slot === myRole && <span className="badge-you">bạn</span>}
                {p && !p.online && <span className="offline-badge">offline</span>}
              </div>
              <span className={`player-badge ${
                idx === 0 ? "badge-host" :
                p ? "badge-joined" : "badge-wait pulse"
              }`}>
                {idx === 0 ? "host" : p ? "joined" : "waiting"}
              </span>
            </div>
          );
        })}

        <hr className="divider" />

        {myRole === "player1" ? (
          <button className="btn btn-primary" onClick={handleStart}
            disabled={playerCount < 2}>
            {playerCount < 2
              ? `Chờ thêm người... (${playerCount}/4)`
              : `▶ Bắt đầu (${playerCount} người)`}
          </button>
        ) : (
          <p className="waiting-host">Chờ host bắt đầu...</p>
        )}
        <button className="btn btn-outline" onClick={handleExit} style={{ marginTop: 10 }}>Thoát phòng</button>
      </div>

      {copiedToast && <div className="copied-toast" role="status">✓ Đã copy link mời!</div>}
    </div>
  );

  /* ── GAME OVER ── */
  if (roomData?.status === "finished") {
    const winner = players?.[game?.winner];
    const isWinner = game?.winner === myRole;
    const myRematch = players?.[myRole]?.rematch;
    const rematchCount = Object.values(players || {}).filter(p => p.rematch).length;
    const totalCount = Object.values(players || {}).filter(p => p?.online !== false).length;

    return (
      <div className="app">
        <Orbs />
        <div className="gameover">
          {isWinner && <Confetti />}
          <div className="gameover-emoji"><ResultIcon win={isWinner} /></div>
          <h2 className={`gameover-title${isWinner ? "" : " lose"}`} role="status">{isWinner ? "Bạn thắng!" : "Thua rồi!"}</h2>
          <div className="gameover-sub">
            {winner ? `${winner.name} chiến thắng` : "Không ai sống sót"} · {game?.chain?.length ?? 0} từ
          </div>
          <button className="btn btn-primary" onClick={handleRematch}
            disabled={!!myRematch} style={{ marginBottom: 8 }}>
            {myRematch ? "Đã sẵn sàng ✓" : "Chơi lại"}
          </button>
          <button className="btn btn-outline" onClick={handleExit}>
            Thoát về trang chủ
          </button>
          {myRematch && (
            <p className="rematch-status" role="status">
              {rematchCount}/{totalCount} người sẵn sàng...
            </p>
          )}
        </div>
      </div>
    );
  }

  /* ── GAME ── */
  const timerPct = (timeLeft / TIMER_MAX) * 100;
  const timerColor = timeLeft > 10 ? "#1D9E75" : timeLeft > 5 ? "#EF9F27" : "#e05c5c";

  return (
    <div className="app">
      <Orbs />
      <div className="game-header">
        <div className="game-logo">Word<span>Chain</span></div>
        <span className="game-room">#{roomId}</span>
      </div>

      {/* Players grid */}
      <div className="players-bar">
        {activePlayers.map(role => {
          const p = players?.[role];
          const isActive = game?.turn === role;
          const col = PLAYER_COLORS[role];
          return (
            <div key={role}
              role="group"
              aria-label={`${p?.name ?? "Người chơi"}${role === myRole ? " (bạn)" : ""}: ${Math.max(0, p?.lives ?? 3)}/3 mạng${p?.lives <= 0 ? ", đã bị loại" : ""}${isActive ? ", đang tới lượt" : ""}${!p?.online ? ", offline" : ""}`}
              className={`player-card${isActive ? ` ${col.activeClass}` : ""}${p?.lives <= 0 ? " dead" : ""}`}>
              {isActive && <div className={`active-dot ${col.dot}`} aria-hidden="true" />}
              <div className="pc-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <UserAvatar
                  name={p?.name}
                  avatar={p?.avatar}
                  className="player-avatar"
                  style={{ width: 22, height: 22, fontSize: 10 }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p?.name}
                  {!p?.online && <span className="offline-badge">offline</span>}
                </span>
              </div>
              <Hearts lives={p?.lives ?? 3} active={isActive} />
            </div>
          );
        })}
      </div>

      {/* Thông báo đổi lượt cho trình đọc màn hình (chỉ đổi khi lượt đổi, không đọc từng giây) */}
      <p className="sr-only" aria-live="polite">
        {myTurn ? `Tới lượt bạn. Nhập từ bắt đầu bằng chữ ${nextLetter}.` : `Lượt của ${players?.[game?.turn]?.name ?? "người khác"}.`}
      </p>

      {/* Timer */}
      <div className="timer-wrap" aria-hidden="true">
        <div className={`timer-bar${timeLeft <= 8 ? " danger" : ""}`} style={{ transform: `scaleX(${timerPct / 100})`, background: timerColor }} />
      </div>
      <div className="timer-label" style={{ color: timeLeft <= 8 ? timerColor : undefined }}>
        {timeLeft}s {myTurn
          ? "— lượt của bạn"
          : `— ${players?.[game?.turn]?.name ?? "..."} đang nghĩ`}
      </div>

      {timeoutMsg && <p className="timeout-notice" role="status">{timeoutMsg}</p>}

      {/* Chain */}
      <div className="chain-box" ref={chainRef} role="log" aria-label="Chuỗi từ đã nối">
        {!game?.chain?.length
          ? <span className="chain-empty">Chuỗi từ sẽ hiện ở đây...</span>
          : game.chain.map((w, i) => (
              <span key={i} className={`word-chip ${chipClassForIndex(i)}`}>{w}</span>
            ))
        }
      </div>

      {/* Hint */}
      <div className="hint-box">
        <div className="hint-letter" aria-hidden="true">{nextLetter}</div>
        <div className="hint-meta">
          <div className="hint-title">từ tiếp theo bắt đầu bằng <span className="sr-only">chữ {nextLetter}</span></div>
          <div className="hint-last">từ trước: <strong>{lastWord || "—"}</strong></div>
        </div>
        <span className={`turn-label ${myTurn ? "turn-you" : "turn-wait"}`}>
          {myTurn ? "lượt bạn" : "chờ..."}
        </span>
      </div>

      {/* Input */}
      <div className="input-row">
        <input
          ref={inputRef}
          className="word-input"
          aria-label={`Từ tiếng Anh bắt đầu bằng chữ ${nextLetter}`}
          aria-describedby={error ? "wc-word-error" : undefined}
          aria-invalid={error ? true : undefined}
          placeholder={myTurn ? `nhập từ bắt đầu bằng "${nextLetter}"...` : "chờ lượt..."}
          value={wordInput}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          enterKeyHint="send"
          onChange={e => { setWordInput(e.target.value); if (error) setError(""); }}
          onKeyDown={e => isSubmitEnter(e) && handleSubmit()}
          disabled={!myTurn || checking}
        />
        <button className="send-btn" onClick={handleSubmit} disabled={!myTurn || checking} aria-busy={checking}>
          {checking ? "Đang kiểm tra…" : "Nối →"}
        </button>
      </div>

      {error && <p className="err" id="wc-word-error" role="alert">{error}</p>}
    </div>
  );
}
