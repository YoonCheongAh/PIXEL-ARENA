import { useEffect, useRef, useState } from "react";
import { ref, onValue } from "firebase/database";
import { db } from "../firebase";
import { listenRoom, onlineSlots } from "../roomService";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";
import { readInviteRoom, useRoomUrlSync, copyInviteLink } from "../router";
import { useGameStyles, isSubmitEnter } from "../shared/gameUi";
import { STYLES } from "./tienLenStyles";
import { NAM, BAC, SLOTS } from "./tienLenRules";
import { createRoom, joinRoom, leaveRoom, markOnline, setRegion, startGame } from "./tienLenService";
import PlayCard from "./PlayCard";
import TienLenTable from "./TienLenTable";

const NAME_MAX = 40; // khớp database.rules.json
const REGIONS = [
  { id: NAM, name: "Miền Nam", desc: "Đè không cần cùng chất. Có đôi thông chặt 2.", cards: [4, 10, 13] },
  { id: BAC, name: "Miền Bắc", desc: "Đè phải cùng chất. Lá 3 tự hạ, không về bằng lá 2.", cards: [7, 11, 15] },
];
const RULES = [
  ["Lá lẻ", "Lớn hơn là đè", "Cùng chất và lớn hơn"],
  ["Đôi", "Cùng số", "Cùng số, cùng màu"],
  ["Dây", "Từ 3 lá, chất tùy ý", "Từ 3 lá, cùng chất"],
  ["Lá 3", "Ván đầu, ai có 3♠ đi trước", "Cả bốn lá 3 tự hạ xuống bàn. Ai mở vòng bằng 4-5… cùng chất thì nối được lá 3 đó"],
  ["Lá 2", "Đè mọi lá lẻ, về bằng lá 2 được", "Đè mọi lá lẻ. Chỉ còn lá 2 là thối, về bét"],
  ["Chặt 2", "3 đôi thông, tứ quý, 4 đôi thông", "Tứ quý. Đôi 2 phải hai tứ quý"],
  ["Tới trắng", "Sảnh rồng, tứ quý 2, 6 đôi, 5 đôi thông", "Sảnh rồng, tứ quý 2, 6 đôi, 13 lá cùng màu"],
];

function RegionPicker({ value, onChange, disabled }) {
  return (
    <div className="tl-regions" role="radiogroup" aria-label="Luật chơi">
      {REGIONS.map(r => (
        <button key={r.id} type="button" role="radio" aria-checked={value === r.id} disabled={disabled} className="tl-region" onClick={() => onChange(r.id)}>
          <span className="tl-mini">{r.cards.map(c => <PlayCard key={c} c={c} />)}</span>
          <b>{r.name}</b><small>{r.desc}</small>
        </button>
      ))}
    </div>
  );
}

function Rules() {
  return (
    <details className="tl-box">
      <summary>Luật chơi</summary>
      <table className="tl-rules">
        <thead><tr><td /><th scope="col">Miền Nam</th><th scope="col">Miền Bắc</th></tr></thead>
        <tbody>{RULES.map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
      </table>
      <p>
        Có người về nhất là hết ván. Mỗi lá còn lại trừ 1 điểm, chưa đánh lá nào thì trừ gấp đôi, người nhất ăn hết.
        Lá 2 bị chặt hoặc còn trên tay: đen 3 điểm, đỏ 6 điểm. Tới trắng ăn mỗi người 26 điểm.
        Miền Bắc thối 2 về bét: trừ ít nhất bằng người thua nặng nhất.
      </p>
    </details>
  );
}

export default function TienLenApp() {
  const { displayName, avatar, isGoogle } = useAuth();
  const [name, setName] = useState("");
  const [code, setCode] = useState(readInviteRoom);
  const [region, setLocalRegion] = useState(NAM);
  const [seat, setSeat] = useState(null); // { roomId, role }
  const [room, setRoom] = useState(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const roomId = seat?.roomId ?? "", myRole = seat?.role ?? "";
  useRoomUrlSync(roomId);
  useGameStyles("tienlen-styles", STYLES);
  const fieldName = isGoogle ? displayName : (name || displayName);

  useEffect(() => (roomId ? listenRoom(roomId, setRoom) : undefined), [roomId]);
  useEffect(() => {
    if (!roomId) return;
    return onValue(ref(db, ".info/connected"), snap => { if (snap.val()) markOnline(roomId, myRole); });
  }, [roomId, myRole]);

  /* Rời game (nút Thoát, về Hub) → nhả ghế */
  const statusRef = useRef(null);
  useEffect(() => { statusRef.current = room?.status ?? null; }, [room?.status]);
  useEffect(() => {
    if (!roomId) return;
    return () => { leaveRoom(roomId, myRole, statusRef.current); };
  }, [roomId, myRole]);

  async function enter(fn) {
    if (!fieldName.trim()) { setError("Nhập tên của bạn trước đã."); return; }
    setBusy(true); setError("");
    try { const next = await fn(fieldName.trim()); setRoom(undefined); setSeat(next); }
    catch (e) { setError(e?.message || "Có lỗi, thử lại nhé."); }
    finally { setBusy(false); }
  }
  const handleCreate = () => enter(n => createRoom(n, avatar || "", region));
  const handleJoin = () => {
    if (code.length !== 6) { setError("Mã phòng gồm 6 ký tự."); return; }
    enter(async n => ({ roomId: code, role: await joinRoom(code, n, avatar || "") }));
  };
  const leave = () => setSeat(null);
  const copy = () => { copyInviteLink(roomId); setCopied(true); setTimeout(() => setCopied(false), 1800); };

  if (!seat) return (
    <div className="tl">
      <header className="tl-hero">
        <div className="tl-fan" aria-hidden="true">{[31, 35, 39, 43, 47].map((c, i) => <PlayCard key={c} c={c} style={{ "--i": i - 2 }} />)}</div>
        <h1 className="tl-logo">TIẾN LÊN</h1>
        <p className="tl-sub">2–4 người · luật miền Nam hoặc miền Bắc</p>
      </header>
      <section className="tl-box">
        <label className="tl-label" htmlFor="tl-name">Tên của bạn</label>
        <input id="tl-name" className="tl-inp" value={fieldName} maxLength={NAME_MAX} disabled={isGoogle} autoComplete="nickname" placeholder="vd: Minh"
          onChange={e => { setName(e.target.value); setError(""); }} />
      </section>
      <div className="tl-cols">
        <section className="tl-box" aria-labelledby="tl-new">
          <h2 id="tl-new">Tạo phòng</h2>
          <RegionPicker value={region} onChange={setLocalRegion} />
          <button className="tl-btn pri wide" style={{ marginTop: 20 }} disabled={busy} onClick={handleCreate}>Tạo phòng</button>
        </section>
        <section className="tl-box" aria-labelledby="tl-join">
          <h2 id="tl-join">Vào phòng bạn bè</h2>
          <label className="tl-label" htmlFor="tl-code">Mã phòng</label>
          <input id="tl-code" className="tl-inp tl-code-inp" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC123"
            onChange={e => { setCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase()); setError(""); }} onKeyDown={e => isSubmitEnter(e) && handleJoin()} />
          <button className="tl-btn wide" disabled={busy} onClick={handleJoin}>Vào phòng</button>
        </section>
      </div>
      {error && <p className="tl-err" role="alert">{error}</p>}
      <Rules />
    </div>
  );

  if (room === undefined) return <div className="tl"><p className="tl-center" role="status">Đang vào phòng…</p></div>;
  const players = room?.players || {};
  if (!players[myRole]) return (
    <div className="tl"><section className="tl-box tl-center">
      <p role="alert" style={{ marginBottom: 16 }}>Bạn không còn trong phòng này.</p>
      <button className="tl-btn" onClick={leave}>Về sảnh</button>
    </section></div>
  );

  const online = onlineSlots(players);
  const isHost = online[0] === myRole;
  if (room.status === "playing" && room.tl) return <TienLenTable roomId={roomId} myRole={myRole} room={room} isHost={isHost} onLeave={leave} />;

  const scores = room.tlscores || {};
  return (
    <div className="tl">
      <section className="tl-box">
        <h2>Mã phòng</h2>
        <button type="button" className="tl-code" onClick={copy} aria-label={`Mã phòng ${roomId.split("").join(" ")}. Bấm để copy link mời`}>{roomId}</button>
        <p className="tl-center" role="status">{copied ? "Đã copy link mời!" : `Bấm vào mã để copy link mời · ${online.length}/4 người`}</p>
        <ul className="tl-list">
          {SLOTS.map(r => {
            const p = players[r];
            return (
              <li key={r} className={p ? "" : "empty"}>
                <UserAvatar name={p?.name} avatar={p?.avatar} className="tl-av" fallback="·" />
                <span className="tl-name">{p ? p.name : "Ghế trống"}{r === myRole && " (bạn)"}</span>
                {p && scores[p.uid] !== undefined && <span className="tl-tag">{scores[p.uid]} điểm</span>}
                {p?.online === false ? <span className="tl-tag">vắng</span> : r === online[0] && <span className="tl-tag">chủ phòng</span>}
              </li>
            );
          })}
        </ul>
        <RegionPicker value={room.tlregion ?? NAM} disabled={!isHost} onChange={v => setRegion(roomId, v)} />
        <div className="tl-actions" style={{ marginTop: 22 }}>
          {isHost
            ? <button className="tl-btn pri" disabled={online.length < 2} onClick={() => startGame(roomId, 0)}>{online.length < 2 ? "Chờ thêm người…" : `Chia bài (${online.length} người)`}</button>
            : <p className="tl-center">Chờ chủ phòng chia bài…</p>}
          <button className="tl-btn out" onClick={leave}>Thoát phòng</button>
        </div>
      </section>
      <Rules />
    </div>
  );
}
