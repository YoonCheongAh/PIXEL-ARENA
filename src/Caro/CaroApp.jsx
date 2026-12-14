import { useState, useEffect, useRef } from "react";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import {
    createCaroRoom, joinCaroRoom, startCaroGame, makeMove,
    requestCaroRematch, setCaroPlayerOnline, requestUndo, respondUndo, timeoutCaroTurn,
    flatToGrid, cellIdx, BOARD_SIZE, MODE_FREE, MODE_BLOCK, TURN_SECONDS,
} from "./CaroService";
import { listenRoom } from "../roomService";
import { ref, onValue, onDisconnect, update } from "firebase/database";
import { db, serverNow } from "../firebase";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";
import { loadFonts, useGameStyles, isSubmitEnter, seeded } from "../shared/gameUi";

loadFonts("https://fonts.googleapis.com/css2?family=Orbitron:wght@400;500;600;700;800;900&family=Space+Mono:wght@400;700&display=swap");

/* Người đang tới lượt không tự xử lý hết giờ (rớt mạng / tab treo) → đối thủ xử lý thay */
const TIMEOUT_BACKUP_MS = 3000;

/* ─── STYLES ─────────────────────────────────────────────────────────────── */
const STYLES = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#0e0e12;--surface:#161620;--surface2:#1c1c28;--border:#2a2a3a;
  --text:#f0eeff;--muted:#9090aa;--dim:#b4b4cc;
  --x:#e8503a;--x-dim:#3d1a16;--x-mid:#8c2a1c;
  --o:#4a9eff;--o-dim:#0f2a4d;--o-mid:#1e5080;
  --green:#3ecf6e;--green-dim:#0e3320;
  --gold:#f0c040;--gold-dim:#3d2e00;
  --red:#f04040;--red-dim:#3d0f0f;
  --radius:14px;--radius-sm:8px;
}
body{font-family:'Orbitron',sans-serif;background:var(--bg);color:var(--text);min-height:100vh;}
.caro-app{width:100%;max-width:720px;margin:0 auto;padding:20px 16px 80px;}

.c-logo{text-align:center;padding:36px 0 8px;}
.c-logo-text{font-size:56px;font-weight:800;letter-spacing:-2px;line-height:1;}
.c-logo-x{color:var(--x);}
.c-logo-sub{font-family:'Space Mono',monospace;font-size:13px;color:var(--dim);letter-spacing:1px;text-align:center;margin-bottom:36px;}

.c-card{background:linear-gradient(180deg,var(--surface),#13131c);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-bottom:12px;box-shadow:0 8px 24px rgba(0,0,0,.25);}
.c-field-label{display:block;font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);margin:0 0 6px 2px;}
.c-card-title{font-size:12px;font-weight:600;color:var(--dim);letter-spacing:2px;text-transform:uppercase;margin-bottom:16px;}

.c-inp{width:100%;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);
  color:var(--text);font-family:'Orbitron',sans-serif;font-size:14px;padding:11px 14px;min-height:46px;
  outline:none;transition:border-color .15s;margin-bottom:10px;display:block;}
.c-inp:focus{border-color:var(--x);}
.c-inp::placeholder{color:var(--muted);}
  .c-inp-mono{font-family:'Space Mono',monospace;letter-spacing:3px;font-size:13px;}
  .c-inp-locked{opacity:.5;cursor:not-allowed;color:var(--muted);background:var(--surface2);}

.mode-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;}
.mode-card{background:var(--bg);border:2px solid var(--border);border-radius:var(--radius-sm);
  padding:14px 12px;cursor:pointer;transition:border-color .2s,background .2s;text-align:left;
  display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;
  color:var(--text);font:inherit;width:100%;position:relative;}
.mode-card[aria-checked="true"]::after{content:'';position:absolute;top:10px;right:10px;width:10px;height:10px;
  border-radius:50%;background:currentColor;box-shadow:0 0 0 3px rgba(255,255,255,.12);}
.mode-card.sel-free::after{color:var(--x);} .mode-card.sel-block::after{color:var(--o);}
.mode-card:hover{border-color:var(--dim);}
.mode-card.sel-free{border-color:var(--x);background:var(--x-dim);}
.mode-card.sel-block{border-color:var(--o);background:var(--o-dim);}
.mode-card-title{font-size:14px;font-weight:700;margin-bottom:4px;}
.mode-card-desc{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);line-height:1.6;}
.mode-tag{display:inline-block;font-family:'Space Mono',monospace;font-size:11px;
  padding:2px 8px;border-radius:20px;margin-bottom:6px;letter-spacing:.5px;}
.mode-tag-free{background:var(--x-dim);color:var(--x);border:1px solid var(--x-mid);}
.mode-tag-block{background:var(--o-dim);color:var(--o);border:1px solid var(--o-mid);}

.c-btn{display:block;width:100%;padding:13px 16px;min-height:46px;border-radius:var(--radius-sm);border:none;
  cursor:pointer;font-family:'Orbitron',sans-serif;font-size:14px;font-weight:700;
  transition:opacity .15s,transform .1s;text-align:center;}
.c-btn:active{transform:scale(.98);}
.c-btn:disabled{opacity:.3;cursor:not-allowed;}
.c-btn-x{background:var(--x);color:#fff;}
.c-btn-x:hover:not(:disabled){opacity:.85;}
.c-btn-sec{background:transparent;color:var(--text);border:1px solid var(--border);}
.c-btn-sec:hover:not(:disabled){background:var(--surface);}
.c-btn-danger{background:transparent;color:var(--red);border:1px solid var(--red-dim);margin-top:8px;}
.c-btn-danger:hover:not(:disabled){background:var(--red-dim);}
.c-err{color:#ff7070;font-size:13px;font-family:'Space Mono',monospace;margin-top:8px;text-align:center;}

.room-code-wrap{text-align:center;padding:6px 0 2px;}
.room-code{background:none;border:none;border-radius:10px;padding:2px 8px;
  font-family:'Space Mono',monospace;font-size:44px;font-weight:700;
  letter-spacing:10px;color:var(--x);cursor:pointer;transition:opacity .15s,text-shadow .2s;
  text-shadow:0 0 24px rgba(232,80,58,.45);}
.room-code:hover{opacity:.85;text-shadow:0 0 32px rgba(232,80,58,.7);}
.room-hint{text-align:center;font-size:12px;color:var(--dim);font-family:'Space Mono',monospace;margin-bottom:14px;}
.divider{border:none;border-top:1px solid var(--border);margin:14px 0;}

.mode-badge{display:flex;align-items:center;gap:6px;font-family:'Space Mono',monospace;
  font-size:11px;padding:5px 12px;border-radius:20px;margin:0 auto 14px;width:fit-content;}
.mode-badge-free{background:var(--x-dim);color:var(--x);border:1px solid var(--x-mid);}
.mode-badge-block{background:var(--o-dim);color:var(--o);border:1px solid var(--o-mid);}

.player-row{display:flex;align-items:center;gap:12px;padding:12px 10px;border-radius:var(--radius-sm);
  border-bottom:1px solid var(--surface2);transition:background .15s;}
.player-row:hover{background:rgba(255,255,255,0.02);}
.player-row:last-child{border-bottom:none;}
.av{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  font-size:14px;font-weight:800;flex-shrink:0;box-shadow:0 2px 10px rgba(0,0,0,.3);}
.av-x{background:var(--x-dim);color:var(--x);}
.av-o{background:var(--o-dim);color:var(--o);}
.av-empty{background:var(--surface2);color:var(--muted);}
.p-name{font-size:15px;font-weight:600;flex:1;}
.p-name-empty{color:var(--muted);font-weight:400;}
.p-tag{font-size:11px;font-family:'Space Mono',monospace;padding:3px 9px;border-radius:20px;}
.tag-host{background:var(--x-dim);color:var(--x);}
.tag-join{background:var(--o-dim);color:var(--o);}
.tag-wait{background:var(--surface2);color:var(--dim);}
.tag-you{background:var(--surface2);color:var(--dim);font-size:11px;margin-left:4px;padding:2px 6px;}
.sym-badge{font-family:'Space Mono',monospace;font-size:13px;margin-left:6px;font-weight:700;}
.sym-x{color:var(--x);}
.sym-o{color:var(--o);}
.pulse{animation:cpulse 1.8s ease-in-out infinite;}
@keyframes cpulse{0%,100%{opacity:1}50%{opacity:.3}}

.g-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;}
.g-logo{font-size:20px;font-weight:800;letter-spacing:-1px;}
.g-room{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);}

/* ── Turn bar ── */
.turn-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;
  background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);
  padding:10px 16px;margin-bottom:12px;gap:10px;}
.turn-indicator{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;flex:1;min-width:0;}
.turn-sym{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;
  justify-content:center;font-size:13px;font-weight:800;flex-shrink:0;}
.turn-sym-x{background:var(--x-dim);color:var(--x);}
.turn-sym-o{background:var(--o-dim);color:var(--o);}
.turn-mine{color:var(--green);}
.turn-others{color:var(--dim);}
.move-count{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);white-space:nowrap;}

/* ── Timer ring ── */
.timer-ring{position:relative;width:44px;height:44px;flex-shrink:0;}
.timer-ring svg{width:100%;height:100%;}
.timer-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  font-family:'Space Mono',monospace;font-size:11px;font-weight:700;color:var(--dim);}
.timer-mine .timer-num{color:var(--green);}
.timer-danger .timer-num{color:var(--red);}
.timer-danger-pulse{animation:timerPanic .45s ease-in-out infinite alternate;}
@keyframes timerPanic{0%{opacity:.5}100%{opacity:1}}
.timer-bar-bg{transition:none;}
.timer-bar-fg{transition:stroke-dasharray .95s linear,stroke .3s;}

.score-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;margin-bottom:14px;}
.score-player{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 14px;}
.score-player.my-turn{border-color:var(--green);box-shadow:0 0 0 1px var(--green),0 0 18px rgba(62,207,110,.2);}
.score-p-name{font-size:12px;color:var(--dim);font-family:'Space Mono',monospace;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.score-p-val{font-size:20px;font-weight:800;line-height:1;}
.score-p-val.val-x{color:var(--x);}
.score-p-val.val-o{color:var(--o);}
.score-vs{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);text-align:center;}
.score-wins{font-family:'Space Mono',monospace;font-size:12px;font-weight:600;}

.notice{text-align:center;font-family:'Space Mono',monospace;font-size:13px;
  padding:10px 14px;border-radius:var(--radius-sm);}
.notice-win{background:var(--green-dim);color:var(--green);border:1px solid #1e5c30;}
.notice-lose{background:var(--red-dim);color:var(--red);border:1px solid #5a1a1a;}
.notice-draw{background:var(--gold-dim);color:var(--gold);border:1px solid #5a4500;}

/* Slot giữ chiều cao cố định cho các thông báo / xin đi lại
   → bàn cờ bên dưới không bị đẩy lên/xuống khi chúng hiện ẩn */
.caro-status-slot{min-height:46px;display:flex;align-items:center;justify-content:center;margin-bottom:4px;}

/* ── Undo bar ── */
.undo-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;
  background:var(--gold-dim);border:1px solid var(--gold);border-radius:var(--radius-sm);
  padding:8px 14px;gap:10px;width:100%;
  animation:undoPop .2s cubic-bezier(.2,.8,.3,1) both;}
@keyframes undoPop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}
.undo-bar-text{font-family:'Space Mono',monospace;font-size:12px;color:var(--gold);flex:1;}
.undo-btns{display:flex;gap:8px;flex-shrink:0;}
.undo-btn{padding:6px 16px;min-height:40px;border-radius:8px;border:none;cursor:pointer;
  font-family:'Orbitron',sans-serif;font-size:12px;font-weight:700;transition:opacity .15s;}
.undo-btn:active{transform:scale(.96);}
.undo-btn-yes{background:var(--green);color:#04210f;}
.undo-btn-yes:hover{opacity:.85;}
.undo-btn-no{background:transparent;color:var(--red);border:1px solid var(--red-dim);}
.undo-btn-no:hover{background:var(--red-dim);}

.undo-waiting{text-align:center;font-family:'Space Mono',monospace;font-size:12px;
  color:var(--gold);padding:8px 14px;border-radius:var(--radius-sm);
  background:var(--gold-dim);border:1px solid rgba(240,192,64,.3);max-width:100%;}

.c-btn-undo{background:transparent;color:var(--dim);border:1px solid var(--border);
  font-size:12px;padding:8px 16px;min-height:40px;width:auto;}
.c-btn-undo:hover:not(:disabled){background:var(--surface);color:var(--text);border-color:var(--gold);}

/* ── Board ── */
.board-wrap{overflow-x:auto;margin-bottom:16px;}
.caro-board{
  display:inline-grid;
  grid-template-columns:repeat(19,var(--csz));
  grid-template-rows:repeat(19,var(--csz));
  --csz:32px;gap:1px;
  background:var(--border);border:1px solid var(--border);
  border-radius:var(--radius-sm);overflow:hidden;user-select:none;
}
@media(max-width:680px){.caro-board{--csz:24px;}}
/* Điện thoại: ô co vừa khít bề ngang (19 ô + 18 khe + lề) */
@media(max-width:480px){.caro-board{--csz:calc((100vw - 52px) / 19);}}

.cc{
  width:var(--csz);height:var(--csz);background:var(--surface);
  display:flex;align-items:center;justify-content:center;
  cursor:pointer;border:none;padding:0;color:inherit;border-radius:0;
  font-size:calc(var(--csz) * .52);font-weight:800;
  font-family:'Space Mono',monospace;
  position:relative;
}
.cc:hover{background:var(--surface2);}
.cc.cx{color:var(--x);cursor:default;}
.cc.co{color:var(--o);cursor:default;}
.cc.cx:hover,.cc.co:hover{background:var(--surface);}
.cc.clast{background:#23233a;box-shadow:inset 0 0 0 1px rgba(240,192,64,.35);}
.cc.cnodrop{cursor:not-allowed;}
.cc:focus-visible{outline:2px solid var(--gold);outline-offset:-2px;z-index:3;}
/* Ô đang chọn (màn cảm ứng: chạm lần 1 để chọn, chạm lần 2 để đặt) */
.cc.cpending{background:var(--green-dim);box-shadow:inset 0 0 0 2px var(--green);z-index:2;}
.cc.cpending .mark{opacity:.55;}
.board-hint{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);text-align:center;margin:-8px 0 12px;}
@keyframes cplaceX{0%{transform:scale(.2);opacity:0}70%{transform:scale(1.25)}100%{transform:scale(1);opacity:1}}
@keyframes cplaceO{0%{transform:scale(.2);opacity:0}70%{transform:scale(1.2)}100%{transform:scale(1);opacity:1}}
.cc.canx{animation:cplaceX .2s cubic-bezier(.2,.8,.3,1) both;}
.cc.cano{animation:cplaceO .2s cubic-bezier(.2,.8,.3,1) both;}

.cc.cwin{
  background:var(--gold-dim);z-index:2;
  box-shadow:inset 0 0 0 2px var(--gold),0 0 16px rgba(240,192,64,.55);
  animation:cwinPulse 1s ease-in-out infinite;
}
.cc.cwin .mark-x{filter:drop-shadow(0 0 6px var(--gold));}
.cc.cwin .mark-o{box-shadow:0 0 10px var(--gold),inset 0 0 6px rgba(240,192,64,.4);}
@keyframes cwinPulse{
  0%,100%{box-shadow:inset 0 0 0 2px var(--gold),0 0 10px rgba(240,192,64,.4);transform:scale(1);}
  50%{box-shadow:inset 0 0 0 2px var(--gold),0 0 22px rgba(240,192,64,.85);transform:scale(1.08);}
}
@keyframes cwinPop{0%{transform:scale(.4);opacity:.3}100%{transform:scale(1);opacity:1}}
.cc.cwin{animation:cwinPop .28s cubic-bezier(.2,.8,.3,1) both,cwinPulse 1s ease-in-out infinite .28s;}
.cc.cwin-0{animation-delay:0s,.28s;}
.cc.cwin-1{animation-delay:.08s,.36s;}
.cc.cwin-2{animation-delay:.16s,.44s;}
.cc.cwin-3{animation-delay:.24s,.52s;}
.cc.cwin-4{animation-delay:.32s,.60s;}
.cc.cwin-5{animation-delay:.40s,.68s;}
.cc.cwin-6{animation-delay:.48s,.76s;}

.mark{position:relative;display:block;width:62%;height:62%;}
.mark-x::before,.mark-x::after{content:'';position:absolute;top:50%;left:0;width:100%;height:14%;
  min-height:2px;border-radius:4px;background:var(--x);box-shadow:0 0 8px rgba(232,80,58,.45);}
.mark-x::before{transform:translateY(-50%) rotate(45deg);}
.mark-x::after{transform:translateY(-50%) rotate(-45deg);}
.mark-o{border:3px solid var(--o);border-radius:50%;
  box-shadow:0 0 8px rgba(74,158,255,.4),inset 0 0 4px rgba(74,158,255,.25);}

.gameover-wrap{padding-top:28px;}
.go-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:28px 24px;}
.go-icon{display:flex;justify-content:center;margin-bottom:12px;}
.go-title{font-size:30px;font-weight:800;text-align:center;margin-bottom:4px;letter-spacing:-1px;}
.go-sub{font-family:'Space Mono',monospace;font-size:12px;color:var(--dim);text-align:center;margin-bottom:24px;}
.lb{margin-bottom:20px;}
.lb-row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:var(--radius-sm);
  background:var(--bg);margin-bottom:6px;border:1px solid transparent;}
.lb-row.lbme{border-color:var(--green-dim);}
.lb-rank{width:30px;height:30px;border-radius:50%;flex-shrink:0;display:grid;place-items:center;
  font-family:'Space Mono',monospace;font-size:13px;font-weight:700;background:var(--surface2);color:var(--dim);}
.lb-rank.r1{background:var(--gold-dim);color:var(--gold);}
.lb-name{flex:1;font-size:15px;font-weight:700;}
.lb-score{font-family:'Space Mono',monospace;font-size:14px;font-weight:600;}
.lb-score-x{color:var(--x);}
.lb-score-o{color:var(--o);}
.rematch-hint{font-size:12px;font-family:'Space Mono',monospace;color:var(--gold);text-align:center;margin-top:10px;}

.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);
  background:var(--green);color:#fff;font-family:'Space Mono',monospace;
  font-size:13px;padding:8px 18px;border-radius:20px;z-index:999;pointer-events:none;}

.dissolved-overlay{position:fixed;inset:0;background:rgba(14,14,18,.96);
  display:flex;align-items:center;justify-content:center;z-index:100;}
.dissolved-box{text-align:center;padding:40px 32px;background:var(--surface);
  border:1px solid var(--red-dim);border-radius:var(--radius);max-width:300px;}
.dissolved-box h2{font-size:22px;font-weight:800;margin:12px 0 6px;}
.dissolved-box p{font-size:12px;color:var(--dim);font-family:'Space Mono',monospace;margin-bottom:20px;}
.loading-wrap{padding-top:60px;text-align:center;color:var(--dim);
  font-family:'Space Mono',monospace;font-size:14px;}

.caro-confetti{position:fixed;inset:0;pointer-events:none;z-index:300;overflow:hidden;}
.caro-confetti i{position:absolute;top:-12px;width:9px;height:14px;border-radius:2px;
  opacity:.9;animation:confFall linear forwards;}
@keyframes confFall{
  0%{transform:translateY(-20px) rotate(0deg);opacity:1;}
  100%{transform:translateY(105vh) rotate(720deg);opacity:.9;}
}
`;

const SYM = { X: "✕", O: "○" };
const NAME_MAX = 40; // khớp database.rules.json
const CONFETTI_COLORS = ["#e8503a", "#4a9eff", "#3ecf6e", "#f0c040", "#ff5a5a"];
const IS_COARSE = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/* Các component dưới đây từng nằm TRONG CaroApp → bị tạo lại mỗi 500ms theo
   đồng hồ, React gỡ/gắn lại DOM: pháo giấy nhảy chỗ liên tục, vòng giờ mất transition. */
function DissolvedOverlay({ onLeave }) {
    return (
        <div className="dissolved-overlay">
            <div className="dissolved-box" role="alertdialog" aria-modal="true"
                aria-labelledby="caro-dissolved-title" aria-describedby="caro-dissolved-desc">
                <h2 id="caro-dissolved-title">Phòng đã đóng</h2>
                <p id="caro-dissolved-desc">Người chơi kia đã thoát.</p>
                <button className="c-btn c-btn-x" onClick={onLeave} autoFocus>Về trang chủ</button>
            </div>
        </div>
    );
}

function Confetti() {
    return (
        <div className="caro-confetti" aria-hidden="true">
            {Array.from({ length: 70 }).map((_, i) => (
                <i key={i} style={{
                    left: `${seeded(i, 1) * 100}%`,
                    background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                    animationDuration: `${1.8 + seeded(i, 2) * 1.8}s`,
                    animationDelay: `${seeded(i, 3) * 0.6}s`,
                }} />
            ))}
        </div>
    );
}

function TimerRing({ timeLeft, isMine }) {
    const danger = timeLeft <= 10;
    const pct = (timeLeft / TURN_SECONDS) * 100;
    const C = 100;
    const dash = (pct / 100) * C;
    const stroke = danger ? "var(--red)" : isMine ? "var(--green)" : "var(--dim)";

    return (
        <div className={`timer-ring${isMine ? " timer-mine" : ""}${danger ? " timer-danger" : ""}`}
            role="timer" aria-label={`Còn ${timeLeft} giây`}>
            <svg viewBox="0 0 36 36" style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
                <circle className="timer-bar-bg" cx="18" cy="18" r="15.9"
                    fill="none" stroke="var(--border)" strokeWidth="3" />
                <circle className={`timer-bar-fg${danger ? " timer-danger-pulse" : ""}`}
                    cx="18" cy="18" r="15.9"
                    fill="none"
                    stroke={stroke}
                    strokeWidth="3"
                    strokeDasharray={`${dash} ${C}`}
                    strokeDashoffset="0"
                    strokeLinecap="round"
                />
            </svg>
            <span className="timer-num" aria-hidden="true">{timeLeft}</span>
        </div>
    );
}

function ResultIcon({ kind }) {
    const common = { width: 60, height: 60, viewBox: "0 0 24 24", fill: "none", strokeWidth: 1.8,
        strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false };
    if (kind === "win") return (
        <svg {...common} stroke="var(--gold)"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>
    );
    if (kind === "draw") return (
        <svg {...common} stroke="var(--gold)"><path d="M4 9h16M4 15h16" /></svg>
    );
    return (
        <svg {...common} stroke="var(--red)"><circle cx="12" cy="12" r="9" /><path d="M8.5 16c1-1.3 2.2-2 3.5-2s2.5.7 3.5 2M9 9.5h.01M15 9.5h.01" /></svg>
    );
}

const cellLabel = (r, c, val, extra = "") =>
    `Hàng ${r + 1}, cột ${c + 1}: ${val === "X" ? "X" : val === "O" ? "O" : "trống"}${extra}`;

function isCellEmpty(val) {
    return val === null || val === undefined || val === 0 || val === false || val === "";
}

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
function findWinLine(grid, sym, last) {
    if (!sym || !last) return [];
    const inB = (r, c) => r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
    const at = (r, c) => (inB(r, c) && grid[r][c] === sym);
    const { row, col } = last;
    for (const [dr, dc] of DIRS) {
        const line = [{ row, col }];
        let r = row + dr, c = col + dc;
        while (at(r, c)) { line.push({ row: r, col: c }); r += dr; c += dc; }
        r = row - dr; c = col - dc;
        while (at(r, c)) { line.unshift({ row: r, col: c }); r -= dr; c -= dc; }
        if (line.length >= 5) return line;
    }
    for (let rr = 0; rr < BOARD_SIZE; rr++) {
        for (let cc = 0; cc < BOARD_SIZE; cc++) {
            if (grid[rr][cc] !== sym) continue;
            for (const [dr, dc] of DIRS) {
                const line = [];
                let r = rr, c = cc;
                while (at(r, c)) { line.push({ row: r, col: c }); r += dr; c += dc; }
                if (line.length >= 5) return line;
            }
        }
    }
    return [];
}

export default function CaroApp() {
    const { displayName, avatar, isGoogle } = useAuth();
    const [screen, setScreen] = useState("lobby");
    const [name, setName] = useState("");
    const [inputRoom, setInputRoom] = useState(readInviteRoom);
    const [roomId, setRoomId] = useState("");
    useRoomUrlSync(roomId);
    const [myRole, setMyRole] = useState("");
    const [roomData, setRoomData] = useState(null);
    const [mode, setMode] = useState(MODE_FREE);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState(null);
    const [copiedToast, setCopiedToast] = useState(false);
    const [dissolved, setDissolved] = useState(false);
    const [animCell, setAnimCell] = useState(null);
    const [showConfetti, setShowConfetti] = useState(false);
    const [showResult, setShowResult] = useState(false);
    const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
    const timerRef = useRef(null);
    const boardRef = useRef(null);
    /* Ô có tabIndex=0 trên bàn cờ (roving tabindex) — mũi tên để di chuyển */
    const [cursor, setCursor] = useState(() => Math.floor(19 * 19 / 2));
    /* Màn cảm ứng: ô đã chọn ở lần chạm thứ nhất (chỉ có hiệu lực trong đúng lượt đó) */
    const [pending, setPending] = useState(null);

    /* ── Display name is driven by auth: Google users are locked to their
        account name; anonymous users can still type their own. ── */
    const fieldName = name || displayName;

    useGameStyles("caro-v3-styles", STYLES);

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
        return listenRoom(roomId, data => setRoomData(data));
    }, [roomId]);

    useEffect(() => {
        if (!roomData) return;
        const s = roomData.status;
        if (s === "playing" && screen !== "game") setScreen("game");
        if (s === "dissolved") setDissolved(true);
        if ((s === "waiting" || s === "ready") && screen === "lobby" && roomId) setScreen("room");
    }, [roomData?.status]);

    const caro = roomData?.caro;
    const players = roomData?.players;
    const isMeTurn = caro?.currentTurn === myRole;
    const mySym = caro?.symbols?.[myRole];
    const opponentRole = caro?.symbols ? Object.keys(caro.symbols).find(r => r !== myRole) ?? "" : "";
    const opponentSym = caro?.symbols?.[opponentRole];

    // Undo state
    const undoRequest = caro?.undoRequest ?? null;
    const iAmRequesting = undoRequest === myRole;
    const opponentRequesting = undoRequest && undoRequest !== myRole;
    // Chỉ cho phép xin đi lại khi: không phải lượt mình, chưa có request nào, đã có ít nhất 1 nước đi của mình
    const myMoves = (caro?.moveHistory ?? []).filter(m => m.role === myRole);
    const canRequestUndo = !isMeTurn && !undoRequest && !caro?.roundOver && myMoves.length > 0;

    /* ── Timer: theo turnStartedAt + giờ SERVER (cả 2 máy thấy cùng đồng hồ).
     *    Hết giờ: người đang tới lượt xử lý ngay, đối thủ dự phòng sau 3s và
     *    thử lại định kỳ — trước đây chỉ người hết giờ tự xử, họ thoát là game đứng. ── */
    const turnKey = caro?.turnStartedAt;
    const turnActive = !!caro && !caro.roundOver && screen === "game" && !!turnKey;
    useEffect(() => {
        clearInterval(timerRef.current);
        if (!turnActive) { setTimeLeft(TURN_SECONDS); return; }
        const role = caro.currentTurn;
        const mine = role === myRole;
        let fired = false;
        let retry = null;
        const tick = () => {
            const rem = Math.max(0, TURN_SECONDS - Math.floor((serverNow() - turnKey) / 1000));
            setTimeLeft(Math.min(TURN_SECONDS, rem));
            if (rem <= 0 && !fired) {
                fired = true;
                const fire = () => timeoutCaroTurn(roomId, role, turnKey);
                retry = setTimeout(function again() {
                    fire();
                    retry = setTimeout(again, 4000);
                }, mine ? 0 : TIMEOUT_BACKUP_MS);
            }
        };
        tick();
        timerRef.current = setInterval(tick, 500);
        return () => { clearInterval(timerRef.current); clearTimeout(retry); };
    }, [turnKey, turnActive, caro?.currentTurn, myRole, roomId]);

    /* ── Win notice + confetti ── */
    useEffect(() => {
        if (!caro?.roundOver) {
            setNotice(null);
            setShowConfetti(false);
            setShowResult(false);
            return;
        }
        const timers = [];
        const isDraw = caro.winner === "draw";
        const isTimeout = !!caro.timeoutLoser;
        const RESULT_DELAY = isDraw ? 700 : 1700;

        if (isDraw) {
            setNotice({ text: "Hòa! Không ai thắng.", type: "draw" });
        } else if (caro.winnerRole === myRole) {
            const reason = isTimeout && caro.timeoutLoser !== myRole ? " (đối thủ hết giờ)" : "";
            setNotice({ text: `Bạn thắng!${reason} ${SYM[mySym]} nối được 5 quân!`, type: "win" });
            setShowConfetti(true);
            timers.push(setTimeout(() => setShowConfetti(false), 4000));
        } else {
            const wname = players?.[caro.winnerRole]?.name ?? "Đối thủ";
            const reason = isTimeout && caro.timeoutLoser === myRole ? " (bạn hết giờ)" : "";
            setNotice({ text: `${wname} thắng!${reason}`, type: "lose" });
        }
        timers.push(setTimeout(() => setShowResult(true), RESULT_DELAY));
        return () => timers.forEach(clearTimeout);
    }, [caro?.roundOver]);

    /* ── Cell click ── */
    async function handleCellClick(row, col) {
        if (!caro || caro.roundOver || !isMeTurn) return;
        const idx = cellIdx(row, col);
        const board = caro.board ?? [];
        if (!isCellEmpty(board[idx])) return;
        setCursor(idx);
        /* Ô cờ trên điện thoại chỉ ~17px — chạm lần 1 để chọn, chạm lại đúng ô đó mới đặt quân,
           tránh đặt nhầm do ngón tay to hơn ô */
        if (IS_COARSE && !(pending?.idx === idx && pending?.turnKey === turnKey)) {
            setPending({ idx, turnKey });
            return;
        }
        setPending(null);
        setAnimCell({ idx, sym: mySym });
        setTimeout(() => setAnimCell(null), 280);
        await makeMove(roomId, myRole, row, col);
    }

    function handleBoardKey(e) {
        const moves = { ArrowUp: -BOARD_SIZE, ArrowDown: BOARD_SIZE, ArrowLeft: -1, ArrowRight: 1 };
        let next;
        if (e.key in moves) {
            const c = cursor % BOARD_SIZE;
            if (e.key === "ArrowLeft" && c === 0) return;
            if (e.key === "ArrowRight" && c === BOARD_SIZE - 1) return;
            next = cursor + moves[e.key];
            if (next < 0 || next >= BOARD_SIZE * BOARD_SIZE) return;
        } else if (e.key === "Home") next = cursor - (cursor % BOARD_SIZE);
        else if (e.key === "End") next = cursor - (cursor % BOARD_SIZE) + BOARD_SIZE - 1;
        else return;
        e.preventDefault();
        setCursor(next);
        boardRef.current?.querySelector(`[data-idx="${next}"]`)?.focus();
    }

    /* ── Undo handlers ── */
    async function handleRequestUndo() {
        if (!canRequestUndo) return;
        await requestUndo(roomId, myRole);
    }

    async function handleRespondUndo(accept) {
        await respondUndo(roomId, myRole, accept);
    }

    /* ── Lobby actions ── */
    async function handleCreate() {
        if (!fieldName.trim()) return setError("Hãy nhập tên của bạn trước khi tạo phòng.");
        setError("");
        const id = await createCaroRoom(fieldName.trim(), mode, { avatar });
        setRoomId(id); setMyRole("player1"); setScreen("room");
    }

    async function handleJoin() {
        if (!fieldName.trim()) return setError("Hãy nhập tên của bạn trước khi vào phòng.");
        if (!inputRoom.trim()) return setError("Hãy nhập mã phòng 6 ký tự mà bạn bè gửi cho bạn.");
        setError("");
        try {
            const slot = await joinCaroRoom(inputRoom.toUpperCase(), fieldName.trim(), { avatar });
            setRoomId(inputRoom.toUpperCase()); setMyRole(slot); setScreen("room");
        } catch (e) { setError(e.message); }
    }

    async function handleStart() {
        const cnt = Object.keys(players || {}).length;
        if (cnt < 2) return;
        await startCaroGame(roomId);
    }

    async function handleRematch() {
        await requestCaroRematch(roomId, myRole);
    }

    function handleLeave() {
        clearInterval(timerRef.current);
        setCaroPlayerOnline(roomId, myRole, false);
        setRoomId(""); setMyRole(""); setRoomData(null);
        setScreen("lobby"); setDissolved(false); setNotice(null); setError("");
        setShowConfetti(false); setShowResult(false); setTimeLeft(TURN_SECONDS);
    }

    function handleCopy() {
        copyInviteLink(roomId);
        setCopiedToast(true);
        setTimeout(() => setCopiedToast(false), 1800);
    }

    /* ════════════ LOBBY ════════════ */
    if (screen === "lobby") return (
        <div className="caro-app">
            {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
            <h1 className="c-logo">
                <span className="c-logo-text" style={{ display: "block" }}><span className="c-logo-x">C</span>ARO</span>
            </h1>
            <p className="c-logo-sub">19×19 · thắng 5 · 2 người chơi · {TURN_SECONDS}s/lượt</p>

            <div className="c-card">
                <h2 className="c-card-title" id="caro-mode-title">Chọn chế độ chơi</h2>
                <div className="mode-grid" role="radiogroup" aria-labelledby="caro-mode-title"
                    onKeyDown={e => {
                        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                            e.preventDefault();
                            const next = mode === MODE_FREE ? MODE_BLOCK : MODE_FREE;
                            setMode(next);
                            document.getElementById(`caro-mode-${next}`)?.focus();
                        }
                    }}>
                    <button type="button" role="radio" id={`caro-mode-${MODE_FREE}`} aria-checked={mode === MODE_FREE}
                        tabIndex={mode === MODE_FREE ? 0 : -1}
                        className={`mode-card ${mode === MODE_FREE ? "sel-free" : ""}`} onClick={() => setMode(MODE_FREE)}>
                        <div><span className="mode-tag mode-tag-free">TỰ DO</span></div>
                        <div className="mode-card-title" style={{ color: mode === MODE_FREE ? "var(--x)" : "var(--text)" }}>Caro Tự Do</div>
                        <div className="mode-card-desc">5 quân liên tiếp là thắng, kể cả khi bị chặn 2 đầu.</div>
                    </button>
                    <button type="button" role="radio" id={`caro-mode-${MODE_BLOCK}`} aria-checked={mode === MODE_BLOCK}
                        tabIndex={mode === MODE_BLOCK ? 0 : -1}
                        className={`mode-card ${mode === MODE_BLOCK ? "sel-block" : ""}`} onClick={() => setMode(MODE_BLOCK)}>
                        <div><span className="mode-tag mode-tag-block">CHẶN 2 ĐẦU</span></div>
                        <div className="mode-card-title" style={{ color: mode === MODE_BLOCK ? "var(--o)" : "var(--text)" }}>Caro Chặn 2 Đầu</div>
                        <div className="mode-card-desc">Bị chặn cả 2 đầu thì không tính thắng.</div>
                    </button>
                </div>
            </div>

            <div className="c-card">
                <h2 className="c-card-title">Tạo phòng mới</h2>
                <label className="c-field-label" htmlFor="caro-name-create">Tên của bạn</label>
                <input id="caro-name-create" className={`c-inp${isGoogle ? " c-inp-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
                    disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
                    onChange={e => { setName(e.target.value); setError(""); }} onKeyDown={e => isSubmitEnter(e) && handleCreate()} />
                <button className="c-btn c-btn-x" onClick={handleCreate}>
                    Tạo phòng · {mode === MODE_FREE ? "Tự Do" : "Chặn 2 Đầu"} →
                </button>
            </div>

            <div className="c-card">
                <h2 className="c-card-title">Tham gia phòng</h2>
                <label className="c-field-label" htmlFor="caro-name-join">Tên của bạn</label>
                <input id="caro-name-join" className={`c-inp${isGoogle ? " c-inp-locked" : ""}`} placeholder="vd: Minh" value={fieldName}
                    disabled={isGoogle} maxLength={NAME_MAX} autoComplete="nickname"
                    onChange={e => { setName(e.target.value); setError(""); }} />
                <label className="c-field-label" htmlFor="caro-room-join">Mã phòng</label>
                <input id="caro-room-join" className="c-inp c-inp-mono" placeholder="vd: ABC123" value={inputRoom}
                    maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                    onChange={e => { setInputRoom(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase()); setError(""); }}
                    onKeyDown={e => isSubmitEnter(e) && handleJoin()} />
                <button className="c-btn c-btn-sec" onClick={handleJoin}>Tham gia →</button>
            </div>

            {error && <p className="c-err" role="alert">{error}</p>}
        </div>
    );

    /* ════════════ ROOM ════════════ */
    const playerCount = Object.keys(players || {}).length;
    const roomMode = roomData?.caro?.mode ?? mode;

    if (screen === "room") return (
        <div className="caro-app">
            {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
            <div className="c-card" style={{ marginTop: 28 }}>
                <h2 className="c-card-title">Mã phòng</h2>
                <div className="room-code-wrap">
                    <button type="button" className="room-code" onClick={handleCopy}
                        aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để copy link mời`}>{roomId}</button>
                </div>
                <div className="room-hint">nhấn để copy link mời · {playerCount}/2 người</div>

                <div className={`mode-badge ${roomMode === MODE_BLOCK ? "mode-badge-block" : "mode-badge-free"}`}>
                    {roomMode === MODE_BLOCK ? "Chặn 2 Đầu" : "Tự Do"} · thắng 5 liên tiếp · {TURN_SECONDS}s/lượt
                </div>

                <hr className="divider" />

                {["player1", "player2"].map((slot, idx) => {
                    const p = players?.[slot];
                    const isMe = slot === myRole;
                    const sym = idx === 0 ? "X" : "O";
                    return (
                        <div className="player-row" key={slot}>
                            <UserAvatar name={p?.name} avatar={p?.avatar} className={`av ${p ? (idx === 0 ? "av-x" : "av-o") : "av-empty"}`} fallback={idx + 1} />
                            <div className={`p-name${!p ? " p-name-empty" : ""}`}>
                                {p?.name ?? "Chờ..."}
                                {p && <span className={`sym-badge sym-${sym.toLowerCase()}`}>{SYM[sym]}</span>}
                                {isMe && <span className="p-tag tag-you">bạn</span>}
                            </div>
                            <span className={`p-tag ${idx === 0 ? "tag-host" : p ? "tag-join" : "tag-wait"} ${!p ? "pulse" : ""}`}>
                                {idx === 0 ? "host" : p ? "joined" : "waiting"}
                            </span>
                        </div>
                    );
                })}

                <hr className="divider" />
                {myRole === "player1"
                    ? <button className="c-btn c-btn-x" onClick={handleStart} disabled={playerCount < 2}>
                        {playerCount < 2 ? `Chờ đối thủ... (${playerCount}/2)` : "▶ Bắt đầu"}
                    </button>
                    : <p style={{ textAlign: "center", color: "var(--dim)", fontSize: 14, fontFamily: "'Space Mono',monospace" }}>
                        Chờ host bắt đầu...
                    </p>
                }
                <button className="c-btn c-btn-danger" onClick={handleLeave}>Thoát phòng</button>
            </div>
            {copiedToast && <div className="toast" role="status">✓ Đã copy link mời!</div>}
        </div>
    );

    /* ════════════ GAME OVER ════════════ */
    if (caro?.roundOver && showResult) {
        const syms = caro.symbols || {};
        const sorted = Object.entries(players || {})
            .map(([role, p]) => ({ role, name: p.name, avatar: p.avatar, score: p.score ?? 0, sym: syms[role] }))
            .sort((a, b) => b.score - a.score);
        const myRematch = caro.rematch?.[myRole];
        const rematchCount = Object.keys(caro.rematch || {}).length;

        return (
            <div className="caro-app">
                {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
                {showConfetti && <Confetti />}
                <div className="gameover-wrap">
                    <div className="go-card">
                        <div className="go-icon">
                            <ResultIcon kind={caro.winner === "draw" ? "draw" : caro.winnerRole === myRole ? "win" : "lose"} />
                        </div>
                        <h2 className="go-title" role="status">
                            {caro.winner === "draw" ? "Hòa!" : caro.winnerRole === myRole ? "Bạn thắng!" : `${players?.[caro.winnerRole]?.name} thắng!`}
                        </h2>
                        <div className="go-sub">
                            {roomMode === MODE_BLOCK ? "Chặn 2 Đầu" : "Tự Do"} · {caro.moveCount ?? 0} nước đi
                            {caro.timeoutLoser ? " · thắng do hết giờ" : ""}
                        </div>
                        <ol className="lb" aria-label="Tỉ số">
                            {sorted.map((p, i) => (
                                <li key={p.role} className={`lb-row ${p.role === myRole ? "lbme" : ""}`}
                                    aria-label={`${p.name}${p.role === myRole ? " (bạn)" : ""}, quân ${p.sym ?? "?"}: ${p.score} ván thắng`}>
                                    <span className={`lb-rank${i === 0 ? " r1" : ""}`} aria-hidden="true">{i + 1}</span>
                                    <UserAvatar name={p.name} avatar={p?.avatar} className="av av-x" style={{ width: 30, height: 30, fontSize: 12 }} />
                                    <span className="lb-name">
                                        {p.sym && <span style={{ color: p.sym === "X" ? "var(--x)" : "var(--o)", marginRight: 6, fontSize: 16 }}>{SYM[p.sym]}</span>}
                                        {p.name}
                                        {p.role === myRole && <span style={{ fontSize: 11, color: "var(--dim)", fontFamily: "'Space Mono',monospace", marginLeft: 4 }}>(bạn)</span>}
                                    </span>
                                    <span className={`lb-score lb-score-${(p.sym || "x").toLowerCase()}`}>{p.score} thắng</span>
                                </li>
                            ))}
                        </ol>
                        <button className="c-btn c-btn-x" onClick={handleRematch} disabled={!!myRematch} style={{ marginBottom: 8 }}>
                            {myRematch ? "Đã sẵn sàng ✓" : "Chơi lại"}
                        </button>
                        <button className="c-btn c-btn-danger" onClick={handleLeave}>Về trang chủ</button>
                        {myRematch && <p className="rematch-hint" role="status">{rematchCount}/{playerCount} người sẵn sàng...</p>}
                    </div>
                </div>
            </div>
        );
    }

    /* ════════════ GAME ════════════ */
    if (screen !== "game" || !caro) return (
        <div className="caro-app"><div className="loading-wrap" role="status">Đang tải...</div></div>
    );

    const syms = caro.symbols || {};
    const turnRole = caro.currentTurn;
    const turnName = players?.[turnRole]?.name ?? turnRole;
    const turnSym = syms[turnRole];
    const modeLabel = roomMode === MODE_BLOCK ? "Chặn 2 Đầu" : "Tự Do";

    const rawFlat = caro.board ?? [];
    const flat = Array(BOARD_SIZE * BOARD_SIZE).fill(0).map((_, i) => rawFlat[i] ?? 0);
    const grid = flatToGrid(flat);
    const last = caro.lastMove;

    const winnerSym = caro.roundOver && caro.winner !== "draw" ? syms[caro.winnerRole] : null;
    // thắng do đối thủ hết giờ → không có đường 5 để tô (tránh tô nhầm một hàng 5 bị chặn)
    const winLine = winnerSym && !caro?.timeoutLoser ? findWinLine(grid, winnerSym, last) : [];
    const winSet = new Set(winLine.map(p => cellIdx(p.row, p.col)));
    const winOrder = {};
    winLine.forEach((p, i) => { winOrder[cellIdx(p.row, p.col)] = i; });

    return (
        <div className="caro-app">
            {dissolved && <DissolvedOverlay onLeave={handleLeave} />}
            {showConfetti && <Confetti />}

            <div className="g-head">
                <h1 className="g-logo">
                    <span className="c-logo-x">C</span>ARO
                    <span style={{ fontSize: 12, color: "var(--dim)", fontFamily: "'Space Mono',monospace", fontWeight: 400, marginLeft: 8 }}>{modeLabel}</span>
                </h1>
                <div className="g-room">#{roomId}</div>
            </div>

            {/* Scores */}
            <div className="score-bar">
                <div className={`score-player ${myRole === turnRole ? "my-turn" : ""}`}>
                    <div className="score-p-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <UserAvatar name={players?.[myRole]?.name} avatar={players?.[myRole]?.avatar} className="av av-x" style={{ width: 20, height: 20, fontSize: 10 }} />
                        {players?.[myRole]?.name} (bạn)
                    </div>
                    <div className={`score-p-val val-${(mySym || "x").toLowerCase()}`}>
                        {SYM[mySym] ?? "?"}
                        <span className="score-wins" style={{ color: mySym === "X" ? "var(--x)" : "var(--o)", marginLeft: 6 }}>
                            {players?.[myRole]?.score ?? 0}W
                        </span>
                    </div>
                </div>
                <div className="score-vs">VS</div>
                <div className={`score-player ${opponentRole === turnRole ? "my-turn" : ""}`}>
                    <div className="score-p-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <UserAvatar name={players?.[opponentRole]?.name} avatar={players?.[opponentRole]?.avatar} className="av av-o" style={{ width: 20, height: 20, fontSize: 10 }} />
                        {players?.[opponentRole]?.name ?? "..."}
                    </div>
                    <div className={`score-p-val val-${(opponentSym || "o").toLowerCase()}`}>
                        {SYM[opponentSym] ?? "?"}
                        <span className="score-wins" style={{ color: opponentSym === "X" ? "var(--x)" : "var(--o)", marginLeft: 6 }}>
                            {players?.[opponentRole]?.score ?? 0}W
                        </span>
                    </div>
                </div>
            </div>

            {/* Thông báo cho trình đọc màn hình: đổi lượt + nước đối thủ vừa đi */}
            <p className="sr-only" aria-live="polite">
                {caro.roundOver ? "" : isMeTurn
                    ? `Lượt của bạn.${last ? ` ${players?.[opponentRole]?.name ?? "Đối thủ"} vừa đi hàng ${last.row + 1}, cột ${last.col + 1}.` : ""}`
                    : `Lượt của ${turnName}.`}
            </p>

            {/* Turn bar */}
            <div className="turn-bar">
                <div className="turn-indicator">
                    <div className={`turn-sym turn-sym-${(turnSym || "x").toLowerCase()}`} aria-hidden="true">{SYM[turnSym] ?? "?"}</div>
                    <span className={isMeTurn ? "turn-mine" : "turn-others"}>
                        {isMeTurn ? "Lượt của bạn" : `${turnName} đang đi...`}
                    </span>
                </div>
                <TimerRing timeLeft={timeLeft} isMine={isMeTurn} />
                <div className="move-count">{caro.moveCount ?? 0} nước</div>
            </div>

            {/* Status slot: luôn giữ chiều cao cố định để bàn cờ không bị giật lên/xuống
                khi các thông báo / xin đi lại hiện ẩn */}
            <div className="caro-status-slot">
                {notice && <div className={`notice notice-${notice.type}`} role="status">{notice.text}</div>}

                {/* Đối thủ xin đi lại → mình phán xét */}
                {opponentRequesting && (
                    <div className="undo-bar" role="group" aria-label="Yêu cầu đi lại">
                        <span className="undo-bar-text">
                            ↩ {players?.[undoRequest]?.name} xin đi lại nước vừa rồi
                        </span>
                        <div className="undo-btns">
                            <button className="undo-btn undo-btn-yes" onClick={() => handleRespondUndo(true)}>Đồng ý</button>
                            <button className="undo-btn undo-btn-no"  onClick={() => handleRespondUndo(false)}>Từ chối</button>
                        </div>
                    </div>
                )}

                {/* Mình đang chờ đối thủ phản hồi */}
                {iAmRequesting && (
                    <div className="undo-waiting pulse" role="status">↩ Đang chờ đối thủ chấp nhận đi lại...</div>
                )}

                {/* Nút xin đi lại */}
                {canRequestUndo && (
                    <button className="c-btn c-btn-undo" onClick={handleRequestUndo}>
                        ↩ Xin đi lại
                    </button>
                )}
            </div>

            {/* Board 19×19 */}
            <div className="board-wrap">
                <div className="caro-board" ref={boardRef} role="group" onKeyDown={handleBoardKey}
                    aria-label={`Bàn cờ ${BOARD_SIZE}×${BOARD_SIZE}. Dùng phím mũi tên để di chuyển, Enter để đặt quân.`}>
                    {grid.map((row, ri) =>
                        row.map((val, ci) => {
                            const idx = cellIdx(ri, ci);
                            const isEmpty = isCellEmpty(val);
                            const isX = val === "X";
                            const isO = val === "O";
                            const isLast = last?.row === ri && last?.col === ci;
                            const isAnim = animCell?.idx === idx;
                            const animCls = isAnim ? (animCell.sym === "X" ? "canx" : "cano") : "";
                            const canClick = !caro.roundOver && isMeTurn && isEmpty;
                            const isWin = winSet.has(idx);
                            const winCls = isWin ? `cwin cwin-${Math.min(winOrder[idx] ?? 0, 6)}` : "";
                            const isPending = canClick && pending?.idx === idx && pending?.turnKey === turnKey;
                            return (
                                <button
                                    type="button"
                                    key={idx}
                                    data-idx={idx}
                                    tabIndex={idx === cursor ? 0 : -1}
                                    aria-label={cellLabel(ri, ci, val,
                                        `${isLast ? ", nước vừa đi" : ""}${isWin ? ", nằm trên đường thắng" : ""}${isPending ? ", đã chọn — chạm lần nữa để đặt" : ""}`)}
                                    aria-disabled={!canClick}
                                    className={[
                                        "cc",
                                        isX ? "cx" : isO ? "co" : "",
                                        isLast && !isWin ? "clast" : "",
                                        winCls,
                                        animCls,
                                        (!canClick && isEmpty) ? "cnodrop" : "",
                                        isPending ? "cpending" : "",
                                    ].join(" ")}
                                    onClick={() => handleCellClick(ri, ci)}
                                >
                                    {isX ? <span className="mark mark-x" aria-hidden="true" />
                                        : isO ? <span className="mark mark-o" aria-hidden="true" />
                                        : isPending ? <span className={`mark mark-${(mySym || "x").toLowerCase()}`} aria-hidden="true" />
                                        : ""}
                                </button>
                            );
                        })
                    )}
                </div>
            </div>

            {IS_COARSE && isMeTurn && !caro.roundOver && (
                <p className="board-hint">Chạm 1 lần để chọn ô, chạm lại ô đó để đặt quân.</p>
            )}

            {copiedToast && <div className="toast" role="status">✓ Đã copy!</div>}
        </div>
    );
}