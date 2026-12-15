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
import { useGameStyles, isSubmitEnter, seeded } from "../shared/gameUi";

/* Người đang tới lượt không tự xử lý hết giờ (rớt mạng / tab treo) → đối thủ xử lý thay */
const TIMEOUT_BACKUP_MS = 3000;

/* ─── STYLES ─────────────────────────────────────────────────────────────── */
const STYLES = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#0d0e1a;--surface:#181a2c;--surface2:#20233b;--border:#353a5c;
  --text:#f4f2ff;--muted:#8f96b8;--dim:#b9bfdc;
  --x:#ff7a5c;--x-dim:#3a1a1c;--x-mid:#8c3a2e;
  --o:#5bb8ff;--o-dim:#12294a;--o-mid:#2a5f96;
  --green:#56e08a;--green-dim:#0f3524;
  --gold:#ffc83d;--gold-dim:#3d3010;
  --red:#ff7088;--red-dim:#4a1626;
  --ink:#07070f;
}
body{font-family:'VT323',ui-monospace,monospace;background:var(--bg);color:var(--text);min-height:100vh;}
.caro-app{width:100%;max-width:720px;margin:0 auto;padding:20px 19px 80px;font-size:20px;line-height:1.2;letter-spacing:0;}
.caro-app button,.caro-app input{font-family:inherit;letter-spacing:0;}

/* Khung khuyết góc kiểu pixel: 4 bóng đặc, không có bóng ở góc */
.c-card,.c-inp,.mode-card,.c-btn,.turn-bar,.score-player,.notice,.undo-bar,.undo-btn,.undo-waiting,
.caro-board,.go-card,.lb-row,.mode-badge,.toast,.dissolved-box{
  --fc:var(--border);--glow:0 0 0 transparent;border:0;border-radius:0;
  box-shadow:0 -3px 0 var(--fc),0 3px 0 var(--fc),-3px 0 0 var(--fc),3px 0 0 var(--fc),var(--glow);
}

/* ── Quân cờ vẽ trên lưới 7×7 ── */
.mark{display:block;flex:none;width:14px;height:14px;background:center/100% 100% no-repeat;}
.mark-x{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 7 7' shape-rendering='crispEdges'%3E%3Cpath fill='%23ff7a5c' d='M0 0h2v1h1v1h1v-1h1v-1h2v2h-1v1h-1v1h1v1h1v2h-2v-1h-1v-1h-1v1h-1v1h-2v-2h1v-1h1v-1h-1v-1h-1z'/%3E%3Cpath fill='%23d1452c' d='M0 6h2v1h-2zM5 6h2v1h-2z'/%3E%3C/svg%3E");}
.mark-o{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 7 7' shape-rendering='crispEdges'%3E%3Cpath fill='%235bb8ff' fill-rule='evenodd' d='M1 0h5v1h1v5h-1v1h-5v-1h-1v-5h1zM2 2v3h3v-3z'/%3E%3Cpath fill='%232b7cc4' d='M1 6h5v1h-5z'/%3E%3C/svg%3E");}

.c-logo{display:flex;justify-content:center;padding:28px 0 18px;}
.c-logo-text{font-family:'Press Start 2P','VT323',monospace;font-weight:400;font-size:clamp(34px,10vw,52px);line-height:1;
  text-shadow:0 6px 0 var(--border);}
.c-logo-x{color:var(--x);text-shadow:0 6px 0 var(--x-mid),0 0 26px rgba(255,122,92,.6);}
.c-logo-o{color:var(--o);text-shadow:0 6px 0 var(--o-mid),0 0 26px rgba(91,184,255,.6);}
.c-logo-sub{font-size:22px;color:var(--dim);text-align:center;margin-bottom:28px;}

.c-card{background:var(--surface);padding:18px 20px 20px;margin-bottom:20px;}
.c-field-label{display:block;font-size:20px;color:var(--dim);margin:0 0 6px;}
.c-card-title{font-size:26px;font-weight:400;line-height:1;color:var(--gold);margin-bottom:14px;}

.c-inp{width:100%;background:var(--bg);color:var(--text);font-size:22px;padding:8px 12px;min-height:46px;
  outline:none;margin-bottom:16px;display:block;}
.c-inp:focus{--fc:var(--x);--glow:0 0 18px rgba(255,122,92,.35);}
.c-inp::placeholder{color:var(--muted);opacity:1;}
.c-inp-locked{cursor:not-allowed;color:var(--dim);background:var(--surface2);}
.caro-app .c-inp-mono{letter-spacing:4px;}

.mode-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:3px 3px 4px;}
.mode-card{background:var(--bg);padding:14px;cursor:pointer;text-align:left;color:var(--text);width:100%;
  display:flex;flex-direction:column;align-items:flex-start;}
.mode-card:hover{--fc:var(--dim);}
.mode-card.sel-free{--fc:var(--x);--glow:0 0 22px rgba(255,122,92,.35);background:var(--x-dim);}
.mode-card.sel-block{--fc:var(--o);--glow:0 0 22px rgba(91,184,255,.35);background:var(--o-dim);}
.mode-line{display:flex;gap:2px;width:100%;margin-bottom:10px;}
.mode-line .mark{flex:0 1 14px;min-width:0;width:auto;height:auto;aspect-ratio:1;}
.mode-card-title{font-size:24px;line-height:1.05;margin-bottom:4px;}
.sel-free .mode-card-title{color:var(--x);} .sel-block .mode-card-title{color:var(--o);}
.mode-card-desc{font-size:19px;line-height:1.1;color:var(--dim);}

.c-btn{display:block;width:100%;padding:8px 16px;min-height:46px;cursor:pointer;font-size:24px;line-height:1.1;text-align:center;}
.c-btn:active:not(:disabled){transform:translateY(3px);}
.c-btn:disabled{--fc:var(--border);background:var(--surface2);color:var(--dim);cursor:not-allowed;}
.c-btn-x:not(:disabled){--fc:#a8412b;background:var(--x);color:var(--ink);}
.c-btn-x:hover:not(:disabled){--glow:0 0 24px rgba(255,122,92,.5);background:#ff967e;}
.c-btn-sec{background:var(--surface2);color:var(--text);}
.c-btn-sec:hover:not(:disabled){--fc:var(--o);--glow:0 0 22px rgba(91,184,255,.35);}
.c-btn-danger{--fc:#7a2a40;background:transparent;color:var(--red);margin-top:16px;}
.c-btn-danger:hover:not(:disabled){background:var(--red-dim);}
.c-err{color:var(--red);font-size:22px;margin-top:8px;text-align:center;}

.room-code-wrap{text-align:center;padding:6px 0;}
.caro-app .room-code{background:none;border:none;padding:6px 0 6px 10px;font-family:'Press Start 2P','VT323',monospace;
  font-size:clamp(26px,8vw,38px);letter-spacing:8px;color:var(--x);cursor:pointer;text-shadow:0 4px 0 var(--x-mid),0 0 26px rgba(255,122,92,.55);}
.room-code:hover{color:#ff967e;}
.room-hint{text-align:center;color:var(--dim);margin-bottom:16px;}
.divider{border:none;border-top:3px solid var(--surface2);margin:16px 0;}
.mode-badge{padding:2px 12px;margin:0 auto 14px;width:fit-content;max-width:100%;text-align:center;}
.mode-badge-free{--fc:var(--x-mid);background:var(--x-dim);color:var(--x);}
.mode-badge-block{--fc:var(--o-mid);background:var(--o-dim);color:var(--o);}

.player-row{display:flex;align-items:center;gap:12px;padding:8px 0;}
.av{width:42px;height:42px;display:flex;align-items:center;justify-content:center;font-size:26px;flex-shrink:0;overflow:hidden;}
.av-x{background:var(--x-dim);color:var(--x);}
.av-o{background:var(--o-dim);color:var(--o);}
.av-empty{background:var(--surface2);color:var(--dim);}
.p-name{display:flex;align-items:center;flex-wrap:wrap;gap:2px 8px;font-size:24px;flex:1;min-width:0;overflow-wrap:anywhere;}
.p-name-empty{color:var(--muted);}
.p-tag{font-size:19px;line-height:1;padding:3px 8px 4px;}
.tag-host{background:var(--x-dim);color:var(--x);}
.tag-join{background:var(--o-dim);color:var(--o);}
.tag-wait,.tag-you{background:var(--surface2);color:var(--dim);}
.wait-host{text-align:center;color:var(--dim);font-size:22px;}
.pulse{animation:cpulse 1.6s steps(4) infinite alternate;}
@keyframes cpulse{from{opacity:1}to{opacity:.5}}

.g-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:16px;}
.g-logo{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 12px;font-weight:400;}
.g-logo .c-logo-text{font-size:22px;text-shadow:none;} .g-logo .c-logo-x,.g-logo .c-logo-o{text-shadow:none;}
.g-mode,.g-room{font-size:21px;color:var(--dim);}

/* ── Thanh lượt đi ── */
.turn-bar{display:flex;align-items:center;justify-content:space-between;background:var(--surface);
  padding:8px 14px;margin-bottom:14px;gap:12px;}
.turn-indicator{display:flex;align-items:center;gap:10px;font-size:24px;line-height:1.05;flex:1;min-width:0;}
.turn-sym{width:32px;height:32px;display:grid;place-items:center;flex-shrink:0;}
.turn-sym-x{background:var(--x-dim);} .turn-sym-o{background:var(--o-dim);}
.turn-mine{color:var(--green);} .turn-others{color:var(--dim);min-width:0;overflow-wrap:anywhere;}
.move-count{color:var(--dim);white-space:nowrap;}

/* ── Đồng hồ vuông ── */
.timer-ring{position:relative;width:46px;height:46px;flex-shrink:0;}
.timer-ring svg{display:block;width:100%;height:100%;}
.timer-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:26px;color:var(--dim);}
.timer-mine .timer-num{color:var(--green);}
.timer-danger .timer-num{color:var(--red);}
.timer-danger-pulse{animation:timerPanic .5s steps(2) infinite alternate;}
@keyframes timerPanic{0%{opacity:.5}100%{opacity:1}}
.timer-bar-fg{transition:stroke-dasharray .95s linear;}

.score-bar{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;margin-bottom:18px;}
.score-player{background:var(--surface);padding:8px 12px 10px;}
.score-player.my-turn{--fc:var(--green);--glow:0 0 22px rgba(86,224,138,.35);}
.score-p-name{display:flex;align-items:center;gap:8px;color:var(--dim);margin-bottom:6px;white-space:nowrap;}
.score-p-name>span:last-child{overflow:hidden;text-overflow:ellipsis;min-width:0;}
.score-p-val{display:flex;align-items:center;gap:8px;font-size:24px;line-height:1;white-space:nowrap;}
.score-p-val .mark{width:21px;height:21px;}
.val-x,.lb-score-x{color:var(--x);} .val-o,.lb-score-o{color:var(--o);}
.score-p-val .mark{flex:none;}
@media(max-width:360px){.score-p-val{font-size:20px;}}
.score-vs{font-family:'Press Start 2P','VT323',monospace;font-size:14px;color:var(--dim);}

.notice{text-align:center;font-size:22px;padding:6px 14px;}
.notice-win{--fc:#2a7a4c;background:var(--green-dim);color:var(--green);}
.notice-lose{--fc:#7a2a40;background:var(--red-dim);color:#ff9aab;}
.notice-draw{--fc:#8a6a1c;background:var(--gold-dim);color:var(--gold);}

/* Slot giữ chiều cao cố định cho các thông báo / xin đi lại
   → bàn cờ bên dưới không bị đẩy lên/xuống khi chúng hiện ẩn */
.caro-status-slot{min-height:56px;display:flex;align-items:center;justify-content:center;margin:0 3px 12px;}

/* ── Xin đi lại ── */
.undo-bar{--fc:var(--gold);display:flex;align-items:center;justify-content:space-between;
  background:var(--gold-dim);padding:6px 12px;gap:12px;width:100%;animation:undoPop .2s steps(4) both;}
@keyframes undoPop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}
.undo-bar-text{color:var(--gold);flex:1;min-width:0;line-height:1.05;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;}
.undo-btns{display:flex;gap:14px;flex-shrink:0;}
.undo-btn{padding:4px 12px;white-space:nowrap;min-height:44px;cursor:pointer;font-size:22px;}
.undo-btn:active{transform:translateY(3px);}
.undo-btn-yes{--fc:#2a7a4c;background:var(--green);color:var(--ink);}
.undo-btn-yes:hover{background:#83eeab;}
.undo-btn-no{--fc:#7a2a40;background:var(--red-dim);color:#ff9aab;}
.undo-btn-no:hover{background:#66203a;}
.undo-waiting{--fc:#8a6a1c;text-align:center;color:var(--gold);padding:6px 14px;background:var(--gold-dim);max-width:100%;}
.c-btn-undo{background:var(--surface);color:var(--dim);font-size:22px;min-height:44px;width:auto;}
.c-btn-undo:hover:not(:disabled){--fc:var(--gold);color:var(--text);}

/* ── Bàn cờ ── */
.board-wrap{overflow-x:auto;margin-bottom:16px;padding:3px 0 24px;text-align:center;}
.caro-board{
  --csz:32px;--msz:21px;--fc:#5b3fa8;--glow:0 0 34px rgba(140,84,255,.3);
  display:inline-grid;vertical-align:top;margin:0 3px;
  grid-template-columns:repeat(19,var(--csz));grid-template-rows:repeat(19,var(--csz));
  gap:1px;background:#2c3050;user-select:none;
}
@media(max-width:700px){.caro-board{--csz:24px;--msz:14px;}}
/* Điện thoại: ô co vừa khít bề ngang (19 ô + 18 khe + lề) */
@media(max-width:530px){.caro-board{--csz:calc((100vw - 64px) / 19);--msz:min(14px,80%);}}

.cc{
  width:var(--csz);height:var(--csz);background:#15172a;display:flex;align-items:center;justify-content:center;
  cursor:pointer;border:none;padding:0;color:inherit;border-radius:0;position:relative;
}
.cc:nth-child(odd){background:#191c33;}
.cc .mark{width:var(--msz);height:auto;aspect-ratio:1;}
.cc:hover{background:#2a2e50;}
.cc.cx,.cc.co{cursor:default;}
.cc.clast{background:#3a3560;box-shadow:inset 0 0 0 2px rgba(255,200,61,.6);}
.cc.cnodrop{cursor:not-allowed;}
.cc:focus-visible{outline:3px solid var(--gold);outline-offset:-3px;z-index:3;}
/* Ô đang chọn (màn cảm ứng: chạm lần 1 để chọn, chạm lần 2 để đặt) */
.cc.cpending{background:var(--green-dim);box-shadow:inset 0 0 0 2px var(--green);z-index:2;}
.cc.cpending .mark{opacity:.55;}
.board-hint{color:var(--dim);text-align:center;margin:-16px 0 12px;}
@keyframes cplace{0%{transform:scale(1.8);opacity:0}100%{transform:scale(1);opacity:1}}
.cc.canx .mark,.cc.cano .mark{animation:cplace .16s steps(4) both;}

.cc.cwin{background:#5a4510;z-index:2;animation:cwinPop .2s steps(3) both,cwinPulse .5s steps(2) infinite alternate .3s;}
@keyframes cwinPop{0%{transform:scale(.4);opacity:.3}100%{transform:scale(1);opacity:1}}
@keyframes cwinPulse{
  from{box-shadow:inset 0 0 0 2px var(--gold),0 0 10px rgba(255,200,61,.4);}
  to{box-shadow:inset 0 0 0 2px #fff,0 0 22px rgba(255,200,61,.9);}
}
.cc.cwin-1{animation-delay:.08s,.3s;}
.cc.cwin-2{animation-delay:.16s,.3s;}
.cc.cwin-3{animation-delay:.24s,.3s;}
.cc.cwin-4{animation-delay:.32s,.3s;}
.cc.cwin-5{animation-delay:.40s,.3s;}
.cc.cwin-6{animation-delay:.48s,.3s;}

.gameover-wrap{padding-top:28px;}
.go-card{--fc:#5b3fa8;--glow:0 0 34px rgba(140,84,255,.3);background:var(--surface);padding:28px 24px;}
.go-icon{display:flex;justify-content:center;margin-bottom:14px;}
.go-title{font-size:44px;font-weight:400;line-height:1;text-align:center;margin-bottom:6px;overflow-wrap:anywhere;}
.go-sub{color:var(--dim);text-align:center;margin-bottom:22px;}
.lb{margin:0 3px 24px;list-style:none;}
.lb-row{--fc:var(--surface2);display:flex;align-items:center;gap:12px;padding:8px 12px;background:var(--bg);margin-bottom:14px;}
.lb-row.lbme{--fc:#2a7a4c;}
.lb-rank{width:16px;text-align:center;font-size:26px;color:var(--dim);flex-shrink:0;}
.lb-rank.r1{color:var(--gold);}
.lb-name{display:flex;align-items:center;gap:8px;flex:1;min-width:0;font-size:24px;line-height:1.05;overflow-wrap:anywhere;}
.lb-you{white-space:nowrap;font-size:19px;color:var(--dim);}
.lb-score{font-size:22px;white-space:nowrap;}
.rematch-hint{color:var(--gold);text-align:center;margin-top:14px;}

@media(max-width:480px){.go-card{padding:24px 16px;}.lb-row{gap:10px;}}

.toast{--fc:#2a7a4c;position:fixed;bottom:24px;left:50%;transform:translateX(-50%);
  background:var(--green);color:var(--ink);font-size:22px;padding:6px 18px;z-index:999;pointer-events:none;white-space:nowrap;}

.dissolved-overlay{position:fixed;inset:0;background:rgba(7,7,15,.92);padding:16px;
  display:flex;align-items:center;justify-content:center;z-index:100;}
.dissolved-box{--fc:#7a2a40;text-align:center;padding:28px 32px;background:var(--surface);max-width:320px;}
.dissolved-box h2{font-size:32px;font-weight:400;line-height:1;margin-bottom:8px;}
.dissolved-box p{color:var(--dim);margin-bottom:20px;}
.loading-wrap{padding-top:60px;text-align:center;color:var(--dim);font-size:24px;}

.caro-confetti{position:fixed;inset:0;pointer-events:none;z-index:300;overflow:hidden;}
.caro-confetti i{position:absolute;top:-12px;width:9px;height:9px;animation:confFall steps(40) forwards;}
@keyframes confFall{from{transform:translateY(-20px);}to{transform:translateY(105vh);}}
`;

const NAME_MAX = 40; // khớp database.rules.json
const CONFETTI_COLORS = ["#ff7a5c", "#5bb8ff", "#56e08a", "#ffc83d", "#e08bff"];
const IS_COARSE = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/* Các component dưới đây từng nằm TRONG CaroApp → bị tạo lại mỗi 500ms theo
   đồng hồ, React gỡ/gắn lại DOM: pháo giấy nhảy chỗ liên tục, vòng giờ mất transition. */
function Mark({ sym }) {
    return sym ? <span className={`mark mark-${sym.toLowerCase()}`} aria-hidden="true" /> : "?";
}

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
    const stroke = danger ? "var(--red)" : isMine ? "var(--green)" : "var(--dim)";

    return (
        <div className={`timer-ring${isMine ? " timer-mine" : ""}${danger ? " timer-danger" : ""}`}
            role="timer" aria-label={`Còn ${timeLeft} giây`}>
            <svg viewBox="0 0 46 46" aria-hidden="true">
                <rect x="2" y="2" width="42" height="42" fill="var(--bg)" stroke="var(--border)" strokeWidth="4" />
                <rect className={`timer-bar-fg${danger ? " timer-danger-pulse" : ""}`}
                    x="2" y="2" width="42" height="42" fill="none" stroke={stroke} strokeWidth="4"
                    pathLength="100" strokeDasharray={`${pct} 100`} />
            </svg>
            <span className="timer-num" aria-hidden="true">{timeLeft}</span>
        </div>
    );
}

/* Biểu tượng kết quả, vẽ theo lưới điểm ảnh */
const RESULT_ART = {
    win: ["..yyyyyyyy..", "yyywyyyyyoyy", "y.ywyyyyyo.y", "y.ywyyyyyo.y", "yyywyyyyyoyy", "...yyyyyo...", "....yyyo....", ".....yo.....", ".....yo.....", "...yyyyoo...", "...yyyyoo..."],
    draw: ["rr..rr..bbbb", "rrrrrr.bbbbbb", ".rrrr..bb..bb", ".rrrr..bb..bb", "rrrrrr.bbbbbb", "rr..rr..bbbb"],
    lose: ["..pppppppp..", ".pppppppppp.", "pppppppppppp", "ppkkppppkkpp", "ppkkppppkkpp", "pppppppppppp", "pppppppppppp", "pppkkkkkkppp", "ppkppppppkpp", ".pppppppppp.", "..pppppppp.."],
};
const RESULT_COLORS = { y: "var(--gold)", w: "#fff0b8", o: "#c98a12", r: "var(--x)", b: "var(--o)", p: "var(--red)", k: "var(--ink)" };

function ResultIcon({ kind }) {
    const art = RESULT_ART[kind];
    const w = Math.max(...art.map(r => r.length));
    return (
        <svg width={w * 6} height={art.length * 6} viewBox={`0 0 ${w} ${art.length}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            {art.flatMap((row, y) => [...row].map((ch, x) => ch !== "." && <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={RESULT_COLORS[ch]} />))}
        </svg>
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
            setNotice({ text: isTimeout ? "Bạn thắng! Đối thủ hết giờ." : "Bạn thắng! Đã nối được 5 quân.", type: "win" });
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
                <span className="c-logo-text"><span className="c-logo-x">C</span>AR<span className="c-logo-o">O</span></span>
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
                        <div className="mode-line">{[..."XXXXX"].map((m, i) => <Mark key={i} sym={m} />)}</div>
                        <div className="mode-card-title">Caro Tự Do</div>
                        <div className="mode-card-desc">5 quân liên tiếp là thắng, kể cả khi bị chặn 2 đầu.</div>
                    </button>
                    <button type="button" role="radio" id={`caro-mode-${MODE_BLOCK}`} aria-checked={mode === MODE_BLOCK}
                        tabIndex={mode === MODE_BLOCK ? 0 : -1}
                        className={`mode-card ${mode === MODE_BLOCK ? "sel-block" : ""}`} onClick={() => setMode(MODE_BLOCK)}>
                        <div className="mode-line">{[..."OXXXXXO"].map((m, i) => <Mark key={i} sym={m} />)}</div>
                        <div className="mode-card-title">Caro Chặn 2 Đầu</div>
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
                                {p && <Mark sym={sym} />}
                                {isMe && <span className="p-tag tag-you">bạn</span>}
                            </div>
                            <span className={`p-tag ${idx === 0 ? "tag-host" : p ? "tag-join" : "tag-wait"} ${!p ? "pulse" : ""}`}>
                                {idx === 0 ? "chủ phòng" : p ? "đã vào" : "đang chờ"}
                            </span>
                        </div>
                    );
                })}

                <hr className="divider" />
                {myRole === "player1"
                    ? <button className="c-btn c-btn-x" onClick={handleStart} disabled={playerCount < 2}>
                        {playerCount < 2 ? `Chờ đối thủ... (${playerCount}/2)` : "Bắt đầu"}
                    </button>
                    : <p className="wait-host">
                        Chờ chủ phòng bắt đầu...
                    </p>
                }
                <button className="c-btn c-btn-danger" onClick={handleLeave}>Thoát phòng</button>
            </div>
            {copiedToast && <div className="toast" role="status">Đã copy link mời!</div>}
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
                                    <UserAvatar name={p.name} avatar={p?.avatar} className="av av-x" style={{ width: 32, height: 32 }} />
                                    <span className="lb-name">
                                        {p.sym && <Mark sym={p.sym} />}
                                        <span>{p.name}{p.role === myRole && <span className="lb-you"> (bạn)</span>}</span>
                                    </span>
                                    <span className={`lb-score lb-score-${(p.sym || "x").toLowerCase()}`}>{p.score} thắng</span>
                                </li>
                            ))}
                        </ol>
                        <button className="c-btn c-btn-x" onClick={handleRematch} disabled={!!myRematch}>
                            {myRematch ? "Đã sẵn sàng" : "Chơi lại"}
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
                    <span className="c-logo-text"><span className="c-logo-x">C</span>AR<span className="c-logo-o">O</span></span>
                    <span className="g-mode">{modeLabel}</span>
                </h1>
                <div className="g-room">#{roomId}</div>
            </div>

            {/* Scores */}
            <div className="score-bar">
                <div className={`score-player ${myRole === turnRole ? "my-turn" : ""}`}>
                    <div className="score-p-name">
                        <UserAvatar name={players?.[myRole]?.name} avatar={players?.[myRole]?.avatar} className="av av-x" style={{ width: 24, height: 24, fontSize: 20 }} />
                        <span>{players?.[myRole]?.name} (bạn)</span>
                    </div>
                    <div className={`score-p-val val-${(mySym || "x").toLowerCase()}`}>
                        <Mark sym={mySym} />
                        <span>{players?.[myRole]?.score ?? 0} thắng</span>
                    </div>
                </div>
                <div className="score-vs">VS</div>
                <div className={`score-player ${opponentRole === turnRole ? "my-turn" : ""}`}>
                    <div className="score-p-name">
                        <UserAvatar name={players?.[opponentRole]?.name} avatar={players?.[opponentRole]?.avatar} className="av av-o" style={{ width: 24, height: 24, fontSize: 20 }} />
                        <span>{players?.[opponentRole]?.name ?? "..."}</span>
                    </div>
                    <div className={`score-p-val val-${(opponentSym || "o").toLowerCase()}`}>
                        <Mark sym={opponentSym} />
                        <span>{players?.[opponentRole]?.score ?? 0} thắng</span>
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
                    <div className={`turn-sym turn-sym-${(turnSym || "x").toLowerCase()}`} aria-hidden="true"><Mark sym={turnSym} /></div>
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
                            {players?.[undoRequest]?.name} xin đi lại nước vừa rồi
                        </span>
                        <div className="undo-btns">
                            <button className="undo-btn undo-btn-yes" onClick={() => handleRespondUndo(true)}>Đồng ý</button>
                            <button className="undo-btn undo-btn-no"  onClick={() => handleRespondUndo(false)}>Từ chối</button>
                        </div>
                    </div>
                )}

                {/* Mình đang chờ đối thủ phản hồi */}
                {iAmRequesting && (
                    <div className="undo-waiting pulse" role="status">Đang chờ đối thủ chấp nhận đi lại...</div>
                )}

                {/* Nút xin đi lại */}
                {canRequestUndo && (
                    <button className="c-btn c-btn-undo" onClick={handleRequestUndo}>
                        Xin đi lại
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
                                    {isX || isO ? <Mark sym={val} /> : isPending ? <Mark sym={mySym || "X"} /> : null}
                                </button>
                            );
                        })
                    )}
                </div>
            </div>

            {IS_COARSE && isMeTurn && !caro.roundOver && (
                <p className="board-hint">Chạm 1 lần để chọn ô, chạm lại ô đó để đặt quân.</p>
            )}

            {copiedToast && <div className="toast" role="status">Đã copy!</div>}
        </div>
    );
}