import { useEffect, useRef, useState } from "react";
import { ref, onValue, onDisconnect, update } from "firebase/database";
import { db } from "../firebase";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import { useGameStyles, isSubmitEnter } from "../shared/gameUi";
import { SLOTS, COLORS, ITEM_TYPES } from "./skyWarEngine";
import { DEFAULT_CFG, loadSavedCfg, saveCfgLocal } from "./skyWarConfig";
import SkyWarSettings from "./SkyWarSettings";
import {
  createSkyRoom, joinSkyRoom, listenSkyMeta, onlineRoles, startMatch, leaveSkyRoom,
  setCfgField, setCfgAll, MAX_PLAYERS,
} from "./skyWarService";
import SkyWarGame from "./SkyWarGame";

const NAME_MAX = 40;
const NO_KEYBOARD = typeof window !== "undefined" && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;

const STYLES = `
.sw-root{--bg:#0b1324;--panel:#111c33;--panel2:#16233f;--line:#25365c;--text:#e8f0ff;--dim:#9fb0cf;--acc:#38bdf8;
  min-height:100%;background:radial-gradient(1200px 600px at 50% -10%,#1b3260 0%,var(--bg) 60%);color:var(--text);
  font-family:'Space Mono',ui-monospace,monospace;padding:24px 16px 40px;box-sizing:border-box;}
.sw-root *{box-sizing:border-box;}
.sw-title{font-family:'Orbitron',system-ui,sans-serif;font-weight:900;letter-spacing:.06em;text-align:center;
  font-size:clamp(28px,5vw,44px);margin:8px 0 4px;color:#fff;text-shadow:0 0 24px rgba(56,189,248,.45);}
.sw-sub{text-align:center;color:var(--dim);font-size:13px;margin:0 0 24px;}
.sw-wrap{max-width:860px;margin:0 auto;}
.sw-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;}
.sw-card-box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px;}
.sw-card-box h2{font-family:'Orbitron',sans-serif;font-size:16px;margin:0 0 14px;color:#fff;}
.sw-label{display:block;font-size:12px;color:var(--dim);margin:0 0 6px;}
.sw-input{width:100%;min-height:44px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);
  background:#0a1222;color:var(--text);font:inherit;font-size:15px;margin-bottom:12px;}
.sw-input:focus{border-color:var(--acc);outline:none;box-shadow:0 0 0 3px rgba(56,189,248,.3);}
.sw-input.code{text-transform:uppercase;letter-spacing:.3em;font-weight:700;}
.sw-btn{min-height:44px;padding:10px 18px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);
  color:var(--text);font:inherit;font-weight:700;font-size:14px;cursor:pointer;transition:background .15s,border-color .15s,transform .1s;}
.sw-btn:hover:not(:disabled){border-color:var(--acc);}
.sw-btn:active:not(:disabled){transform:translateY(1px);}
.sw-btn:disabled{opacity:.5;cursor:not-allowed;}
.sw-btn-primary{background:var(--acc);border-color:var(--acc);color:#04121f;}
.sw-btn-primary:hover:not(:disabled){background:#7dd3fc;}
.sw-btn-ghost{background:transparent;}
.sw-btn-block{width:100%;}
.sw-error{margin:16px auto 0;max-width:860px;padding:10px 14px;border-radius:10px;background:rgba(239,71,111,.12);
  border:1px solid rgba(239,71,111,.5);color:#ffb3c4;font-size:13px;}
.sw-note{margin:16px auto 0;max-width:860px;padding:10px 14px;border-radius:10px;background:rgba(255,190,11,.1);
  border:1px solid rgba(255,190,11,.4);color:#ffe08a;font-size:13px;}
.sw-rules{margin-top:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;font-size:13px;color:var(--dim);}
.sw-rules div{background:rgba(17,28,51,.6);border:1px solid var(--line);border-radius:10px;padding:10px 12px;}
.sw-rules b{color:var(--text);}
kbd{display:inline-block;min-width:22px;padding:1px 6px;margin:0 1px;border-radius:5px;border:1px solid #3a4f7d;
  border-bottom-width:2px;background:#16233f;color:#fff;font:700 11px 'Space Mono',monospace;text-align:center;}

/* Phòng chờ */
.sw-roomhead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;}
.sw-code{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 14px;border-radius:10px;
  border:1px dashed var(--acc);background:rgba(56,189,248,.08);color:var(--text);font:inherit;cursor:pointer;}
.sw-code strong{font-family:'Orbitron',sans-serif;font-size:20px;letter-spacing:.2em;color:#fff;}
.sw-code span{font-size:12px;color:var(--dim);}
.sw-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;list-style:none;padding:0;margin:0;}
.sw-slot{display:flex;align-items:center;gap:12px;padding:14px;border-radius:12px;background:var(--panel);
  border:1px solid var(--line);border-left:4px solid var(--pc);min-height:72px;}
.sw-slot.empty{opacity:.55;border-left-style:dashed;}
.sw-slot-av{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--pc);
  color:#04121f;font-weight:900;flex:none;}
.sw-slot-name{font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sw-slot-meta{font-size:11px;color:var(--dim);}
.sw-badge{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:6px;font-size:10px;background:rgba(56,189,248,.18);color:#bae6fd;vertical-align:middle;}
.sw-roomactions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px;align-items:center;}
.sw-wait{font-size:13px;color:var(--dim);}

/* Màn chơi */
.sw-game{max-width:1280px;margin:0 auto;}
.sw-scorebar{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch;margin-bottom:10px;}
.sw-pcard{flex:1 1 170px;display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;
  background:var(--panel);border:1px solid var(--line);border-top:3px solid var(--pc);transition:opacity .2s;}
.sw-pcard.me{box-shadow:0 0 0 1px var(--pc) inset;}
.sw-pcard.dead{opacity:.45;}
.sw-av{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--pc);color:#04121f;font-weight:900;flex:none;}
.sw-pinfo{flex:1;min-width:0;}
.sw-pname{font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.sw-you,.sw-off{margin-left:6px;font-size:10px;padding:0 5px;border-radius:5px;background:rgba(255,255,255,.12);}
.sw-off{background:rgba(239,71,111,.25);color:#ffb3c4;}
.sw-hp{height:6px;border-radius:3px;background:#0a1222;margin:4px 0;overflow:hidden;}
.sw-hp-fill{height:100%;background:linear-gradient(90deg,#2ec27e,#7ee0ab);transform-origin:left;transition:transform .15s linear;}
.sw-pips{display:flex;gap:3px;}
.sw-pips span{width:10px;height:10px;border-radius:2px;border:1px solid var(--pc);}
.sw-pips span.on{background:var(--pc);}
.sw-icon-btn{width:44px;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--text);
  display:grid;place-items:center;cursor:pointer;}
.sw-stage{position:relative;border-radius:14px;overflow:hidden;border:1px solid var(--line);aspect-ratio:16/9;background:#5aa9e6;}
.sw-canvas{display:block;width:100%;height:100%;cursor:none;touch-action:none;}
.sw-chip{display:flex;align-items:center;gap:6px;padding:8px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--line);font-size:13px;}
.sw-chip strong{font-family:'Orbitron',sans-serif;color:#fff;}
.sw-effects .sw-ammo{display:flex;align-items:center;gap:7px;padding:4px 12px 4px 9px;font-family:'Orbitron',sans-serif;}
.sw-ammo-n{font-size:20px;font-weight:900;line-height:1;min-width:2ch;font-variant-numeric:tabular-nums;}
.sw-ammo-max{font-size:11px;font-weight:700;color:var(--dim);align-self:flex-end;margin-bottom:2px;}
.sw-bullet-ic{flex:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5));}
.sw-effects .sw-ammo.low .sw-ammo-n{color:#fde68a;}
.sw-effects .sw-ammo.empty .sw-ammo-n{color:#ffb3c4;}
.sw-effects .sw-ammo.empty .sw-bullet-ic{opacity:.4;filter:grayscale(1);}
.sw-effects .sw-ammo.empty{background:rgba(127,29,29,.85);border-color:#ef476f;}
.sw-banner.sw-banner-warn{top:10px;padding:3px 12px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:rgba(127,29,29,.78);border:1px solid rgba(239,71,111,.7);}
.sw-feed{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:4px;align-items:flex-end;pointer-events:none;}
.sw-feed-row{background:rgba(8,14,28,.72);padding:4px 10px;border-radius:8px;font-size:12px;color:#fff;animation:swIn .25s ease-out;}
.sw-effects{position:absolute;bottom:10px;left:10px;display:flex;align-items:center;gap:6px;pointer-events:none;}
.sw-effects span{background:rgba(8,14,28,.75);border:1px solid var(--ic);color:#fff;padding:3px 8px;border-radius:8px;font-size:12px;font-weight:700;}
.sw-overlay{position:absolute;inset:0;display:grid;place-items:center;background:rgba(6,12,26,.45);}
.sw-countdown{background:rgba(6,12,26,.25);pointer-events:none;text-align:center;}
.sw-round-label{font-family:'Orbitron',sans-serif;font-size:clamp(16px,2.4vw,24px);color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6);}
.sw-count{font-family:'Orbitron',sans-serif;font-weight:900;font-size:clamp(60px,12vw,140px);color:#fff;
  text-shadow:0 4px 24px rgba(0,0,0,.5);animation:swPop .9s ease-out;}
.sw-banner{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:rgba(8,14,28,.8);color:#fff;
  padding:8px 16px;border-radius:10px;font-size:13px;pointer-events:none;}
.sw-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:24px 28px;text-align:center;
  min-width:min(420px,90%);max-width:92%;box-shadow:0 20px 60px rgba(0,0,0,.5);animation:swIn .3s ease-out;}
.sw-card-title{font-family:'Orbitron',sans-serif;font-size:clamp(18px,2.6vw,26px);margin:8px 0;color:#fff;}
.sw-card-sub{color:var(--dim);font-size:13px;margin:0;}
.sw-standings{list-style:none;padding:0;margin:14px 0;text-align:left;}
.sw-standings li{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;border-left:4px solid var(--pc);background:var(--panel2);margin-bottom:6px;font-size:14px;}
.sw-rank{font-family:'Orbitron',sans-serif;font-weight:900;width:20px;color:var(--dim);}
.sw-st-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sw-st-wins{font-weight:700;}
.sw-card-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px;}
.sw-settings{margin-top:20px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px 18px;}
.sw-settings-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:12px;}
.sw-settings-head h2{font-family:'Orbitron',sans-serif;font-size:15px;margin:0;color:#fff;}
.sw-settings-note{font-size:12px;color:var(--dim);flex:1;}
.sw-btn-sm{min-height:36px;padding:6px 12px;font-size:12px;}
.sw-settings-sub{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);margin:14px 0 8px;}
.sw-maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;}
.sw-map{display:flex;flex-direction:column;align-items:stretch;gap:4px;text-align:left;padding:8px;border-radius:12px;
  background:rgba(10,18,34,.6);border:2px solid var(--line);color:var(--text);font:inherit;cursor:pointer;transition:border-color .15s,transform .15s;}
.sw-map:hover:not(.ro){border-color:#5b7bb3;}
.sw-map.on{border-color:var(--acc);box-shadow:0 0 0 3px rgba(56,189,248,.25);}
.sw-map.ro{cursor:default;}
.sw-map:disabled{opacity:.45;}
.sw-map-art{position:relative;display:grid;place-items:center;height:64px;border-radius:8px;overflow:hidden;}
.sw-map-q{font-family:'Orbitron',sans-serif;font-weight:900;font-size:28px;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6);}
.sw-map-name{font-weight:700;font-size:13px;}
.sw-map-desc{font-size:11px;color:var(--dim);line-height:1.45;}
.sw-map-label{font-family:'Orbitron',sans-serif;font-size:clamp(12px,1.6vw,16px);color:#e0f2fe;text-shadow:0 2px 8px rgba(0,0,0,.7);margin-top:4px;letter-spacing:.06em;}
.sw-settings-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px 18px;}
.sw-field{padding:8px 10px;border-radius:10px;background:rgba(10,18,34,.6);border:1px solid transparent;}
.sw-field.mod{border-color:rgba(56,189,248,.45);}
.sw-field-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--dim);margin-bottom:4px;}
.sw-field-val{color:#fff;font-weight:700;white-space:nowrap;}
.sw-field-row{display:flex;align-items:center;gap:8px;}
.sw-field-row input[type=range]{flex:1;min-width:0;accent-color:var(--acc);height:28px;cursor:pointer;}
.sw-field-row input[type=range]:disabled{cursor:default;opacity:.7;}
.sw-field-num{width:72px;min-height:34px;padding:4px 6px;border-radius:8px;border:1px solid var(--line);background:#0a1222;color:var(--text);font:inherit;font-size:13px;}
.sw-field-num:disabled{opacity:.7;}
.sw-help{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin-top:10px;font-size:12px;color:var(--dim);}
.sw-legend{display:flex;flex-wrap:wrap;gap:10px;margin-left:auto;}
.sw-legend i{font-style:normal;display:inline-flex;align-items:center;gap:5px;}
.sw-legend i::before{content:"";width:10px;height:10px;border-radius:50%;background:var(--ic);}
@keyframes swIn{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}
@keyframes swPop{from{transform:scale(1.5);opacity:0;}30%{opacity:1;}to{transform:scale(1);}}
@media (prefers-reduced-motion:reduce){.sw-count,.sw-card,.sw-feed-row{animation:none;}.sw-hp-fill{transition:none;}}
@media (max-width:640px){.sw-legend{margin-left:0;}.sw-root{padding:16px 8px 32px;}}
`;

function PlaneGlyph({ color }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12l7-2 4-7h2l-2 7 6-1 2-3h1.5l-1 4 1 4H21l-2-3-6-1 2 7h-2l-4-7-7-2z" fill={color} />
    </svg>
  );
}

function ControlsHelp() {
  return (
    <div className="sw-rules">
      <div><b>Bay</b><br /><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> hoặc <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd></div>
      <div><b>Ngắm 360°</b><br />Rê chuột, mũi máy bay luôn quay theo con trỏ</div>
      <div><b>Bắn</b><br />Chuột trái (giữ để bắn liên tục) hoặc <kbd>Space</kbd></div>
      <div><b>Đạn có hạn</b><br />Mặc định {DEFAULT_CFG.ammoStart} viên mỗi ván, bắn {DEFAULT_CFG.fireRate} viên/giây. Hết đạn thì nhặt hộp băng đạn màu vàng.</div>
      <div><b>Luật</b><br />Mỗi ván 1 mạng. Đâm núi, đảo mất {DEFAULT_CFG.terrainDmg} máu; hai máy bay đâm nhau thì nổ, mỗi bên mất {DEFAULT_CFG.collideDmg} máu (bên có khiên chỉ mất khiên). Thắng {DEFAULT_CFG.wins} ván là vô địch. Chủ phòng chỉnh được mọi chỉ số.</div>
      <div><b>Vật phẩm</b><br />{Object.values(ITEM_TYPES).map(t => t.label).join(" · ")}</div>
    </div>
  );
}

export default function SkyWarApp() {
  const { displayName, avatar, isGoogle } = useAuth();
  const [name, setName] = useState("");
  const [inputRoom, setInputRoom] = useState(readInviteRoom);
  const [roomId, setRoomId] = useState("");
  const [myRole, setMyRole] = useState("");
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [practice, setPractice] = useState(false);
  useRoomUrlSync(roomId);
  useGameStyles("skywar-styles", STYLES);

  const fieldName = isGoogle ? displayName : (name || displayName);
  const statusRef = useRef(null);
  useEffect(() => { statusRef.current = meta?.status ?? null; }, [meta?.status]);

  /* ── Nghe phòng ── */
  useEffect(() => {
    if (!roomId) return;
    return listenSkyMeta(roomId, setMeta);
  }, [roomId]);

  /* ── Có mặt / mất mạng ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    return onValue(ref(db, ".info/connected"), snap => {
      if (!snap.val()) return;
      update(ref(db, `rooms/${roomId}/players/${myRole}`), { online: true }).catch(() => {});
      onDisconnect(ref(db, `rooms/${roomId}/players/${myRole}/online`)).set(false);
    });
  }, [roomId, myRole]);

  /* ── Rời game (đóng game / về Hub) → nhả ghế ── */
  useEffect(() => {
    if (!roomId || !myRole) return;
    return () => { leaveSkyRoom(roomId, myRole, statusRef.current); };
  }, [roomId, myRole]);

  const enterRoom = (id, role) => { setMeta(null); setRoomId(id); setMyRole(role); setError(""); };

  const handleCreate = async () => {
    const n = fieldName.trim();
    if (!n) { setError("Nhập tên của bạn trước đã."); return; }
    setBusy(true); setError("");
    try { enterRoom(await createSkyRoom(n, { avatar, cfg: loadSavedCfg() }), "player1"); }
    catch (e) { setError(e?.message || "Không tạo được phòng — thử lại."); }
    finally { setBusy(false); }
  };

  const handleJoin = async () => {
    const n = fieldName.trim();
    const code = inputRoom.trim().toUpperCase();
    if (!n) { setError("Nhập tên của bạn trước đã."); return; }
    if (code.length !== 6) { setError("Mã phòng gồm 6 ký tự."); return; }
    setBusy(true); setError("");
    try { enterRoom(code, await joinSkyRoom(code, n, { avatar })); }
    catch (e) { setError(e?.message || "Không vào được phòng — thử lại."); }
    finally { setBusy(false); }
  };

  const handleLeave = () => {
    // cleanup của effect phía trên sẽ gọi leaveSkyRoom
    setRoomId(""); setMyRole(""); setMeta(null);
  };

  const handleCopy = () => {
    copyInviteLink(roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  /* ════════ Phòng tập (offline, không cần phòng) ════════ */
  if (practice) {
    const me = { name: fieldName.trim() || "Bạn", avatar, online: true };
    return (
      <div className="sw-root">
        <SkyWarGame practice myRole="player1" meta={{ players: { player1: me } }} onLeave={() => setPractice(false)} />
      </div>
    );
  }

  /* ════════ Sảnh ════════ */
  if (!roomId) {
    return (
      <div className="sw-root">
        <div className="sw-wrap">
          <h1 className="sw-title">SKY WAR</h1>
          <p className="sw-sub">Không chiến 2–{MAX_PLAYERS} người · mỗi ván 1 mạng · chủ phòng tuỳ chỉnh luật</p>
          <div className="sw-cards">
            <section className="sw-card-box" aria-labelledby="sw-create-h">
              <h2 id="sw-create-h">Tạo phòng</h2>
              <label className="sw-label" htmlFor="sw-name">Tên phi công</label>
              <input id="sw-name" className="sw-input" value={fieldName} maxLength={NAME_MAX} autoComplete="nickname"
                disabled={isGoogle} onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (isSubmitEnter(e)) handleCreate(); }} />
              <button className="sw-btn sw-btn-primary sw-btn-block" onClick={handleCreate} disabled={busy}>
                {busy ? "Đang tạo…" : "Tạo phòng mới"}
              </button>
            </section>
            <section className="sw-card-box" aria-labelledby="sw-join-h">
              <h2 id="sw-join-h">Vào phòng</h2>
              <label className="sw-label" htmlFor="sw-code">Mã phòng (6 ký tự)</label>
              <input id="sw-code" className="sw-input code" value={inputRoom} maxLength={6} autoComplete="off"
                autoCapitalize="characters" spellCheck={false} placeholder="ABC123"
                onChange={e => setInputRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                onKeyDown={e => { if (isSubmitEnter(e)) handleJoin(); }} />
              <button className="sw-btn sw-btn-block" onClick={handleJoin} disabled={busy}>
                {busy ? "Đang vào…" : "Vào phòng"}
              </button>
            </section>
            <section className="sw-card-box" aria-labelledby="sw-practice-h">
              <h2 id="sw-practice-h">Phòng tập</h2>
              <p className="sw-label" style={{ lineHeight: 1.6, marginBottom: 12 }}>
                Chơi một mình, bắn tự do vào các mục tiêu bay để làm quen điều khiển và vật phẩm. Không cần mã phòng.
              </p>
              <button className="sw-btn sw-btn-block" onClick={() => { setError(""); setPractice(true); }}>
                Vào phòng tập
              </button>
            </section>
          </div>
          {error && <div className="sw-error" role="alert">{error}</div>}
          {NO_KEYBOARD && <div className="sw-note">Sky War cần bàn phím. Hãy chơi trên máy tính.</div>}
          <ControlsHelp />
        </div>
      </div>
    );
  }

  if (!meta) {
    return <div className="sw-root"><p className="sw-sub" role="status">Đang kết nối phòng…</p></div>;
  }

  const players = meta.players || {};

  /* Ghế của mình bị dọn (vd. bị đánh dấu offline rồi chủ phòng về phòng chờ) */
  if (!players[myRole]) {
    return (
      <div className="sw-root">
        <div className="sw-wrap" style={{ textAlign: "center" }}>
          <p className="sw-error" role="alert">Bạn không còn trong phòng {roomId} (mất kết nối quá lâu).</p>
          <button className="sw-btn" style={{ marginTop: 16 }} onClick={handleLeave}>Về sảnh</button>
        </div>
      </div>
    );
  }

  /* ════════ Trong trận ════════ */
  if (meta.status === "playing" && meta.sky) {
    return (
      <div className="sw-root">
        <SkyWarGame roomId={roomId} myRole={myRole} meta={meta} onLeave={handleLeave} />
      </div>
    );
  }

  /* ════════ Phòng chờ ════════ */
  const online = onlineRoles(players);
  const host = online[0];
  const isHost = host === myRole;
  const canStart = online.length >= 2;

  return (
    <div className="sw-root">
      <div className="sw-wrap">
        <h1 className="sw-title">SKY WAR</h1>
        <div className="sw-roomhead">
          <button className="sw-code" onClick={handleCopy} aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để sao chép link mời`}>
            <strong>{roomId}</strong>
            <span aria-live="polite">{copied ? "Đã sao chép link!" : "Sao chép link mời"}</span>
          </button>
          <span className="sw-wait">{online.length}/{MAX_PLAYERS} phi công</span>
        </div>

        <ul className="sw-slots" aria-label="Các ghế trong phòng">
          {SLOTS.map((r, i) => {
            const p = players[r];
            const style = { "--pc": COLORS[r].body };
            if (!p) {
              return (
                <li key={r} className="sw-slot empty" style={style}>
                  <div className="sw-slot-av" aria-hidden="true"><PlaneGlyph color="#04121f" /></div>
                  <div><div className="sw-slot-name">Ghế {i + 1} trống</div><div className="sw-slot-meta">Máy bay {COLORS[r].label}</div></div>
                </li>
              );
            }
            return (
              <li key={r} className="sw-slot" style={style}>
                <UserAvatar name={p.name} avatar={p.avatar} className="sw-slot-av" />
                <div style={{ minWidth: 0 }}>
                  <div className="sw-slot-name">
                    {p.name}
                    {r === myRole && <span className="sw-badge">bạn</span>}
                    {r === host && <span className="sw-badge">chủ phòng</span>}
                  </div>
                  <div className="sw-slot-meta">Máy bay {COLORS[r].label}{p.online === false ? " · mất kết nối" : ""}</div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="sw-roomactions">
          {isHost ? (
            <button className="sw-btn sw-btn-primary" disabled={!canStart || busy}
              onClick={async () => { setBusy(true); try { await startMatch(roomId, players, meta.cfg); } finally { setBusy(false); } }}>
              Cất cánh!
            </button>
          ) : null}
          <span className="sw-wait" role="status">
            {!canStart ? "Cần ít nhất 2 người, gửi mã phòng cho bạn bè nhé."
              : isHost ? "Sẵn sàng, bấm Cất cánh để bắt đầu." : `Chờ ${players[host]?.name ?? "chủ phòng"} bắt đầu…`}
          </span>
          <button className="sw-btn sw-btn-ghost" style={{ marginLeft: "auto" }} onClick={handleLeave}>Rời phòng</button>
        </div>
        <SkyWarSettings cfg={meta.cfg}
          onChange={isHost ? (key, value) => {
            setCfgField(roomId, key, value);
            saveCfgLocal({ ...meta.cfg, [key]: value });
          } : null}
          onReset={() => { setCfgAll(roomId, DEFAULT_CFG); saveCfgLocal(DEFAULT_CFG); }}
          note={isHost ? "Bạn là chủ phòng: chỉnh tự do trước khi cất cánh." : `Chỉ ${players[host]?.name ?? "chủ phòng"} được chỉnh.`} />
        {NO_KEYBOARD && <div className="sw-note">Sky War cần bàn phím. Hãy chơi trên máy tính.</div>}
        <ControlsHelp />
      </div>
    </div>
  );
}
