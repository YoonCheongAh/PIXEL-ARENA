import { useEffect, useState } from "react";
import { serverNow } from "../firebase";
import UserAvatar from "../components/UserAvatar";
import PlayCard from "./PlayCard";
import { BAC, cardLabel, checkPlay, rankOf, suitOf, topCombo } from "./tienLenRules";
import { backToLobby, passTurn, playCards, startGame, timeoutTurn, turnLimit } from "./tienLenService";

const EMPTY = [];
const signed = n => (n > 0 ? `+${n}` : `${n}`);
const comboName = ({ type, len }) => ({
  single: "1 lá", pair: "đôi", triple: "sám", quad: "tứ quý", run: `dây ${len} lá`, pairs: `${len} đôi thông`, quad2: "hai tứ quý",
}[type]);

/** Thời gian còn lại của lượt, và nhờ một máy xử lý khi hết giờ */
function useTurnClock(roomId, tl, players, myRole) {
  const limit = turnLimit(players, tl.turn);
  const away = players[tl.turn]?.online === false;
  const [left, setLeft] = useState(limit);
  const { phase, turn, turnAt, turnN } = tl;
  useEffect(() => {
    if (phase !== "play") return;
    // máy của người tới lượt xử lý trước; máy khác chờ thêm chút phòng khi họ rớt mạng
    const grace = turn === myRole || away ? 0 : 1500;
    let sent = 0;
    const tick = () => {
      const ms = turnAt + limit - serverNow();
      setLeft(Math.max(0, ms));
      if (ms + grace <= 0 && Date.now() - sent > 2000) { sent = Date.now(); timeoutTurn(roomId, turnN); }
    };
    const first = setTimeout(tick, 0), id = setInterval(tick, 250);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [roomId, phase, turn, turnAt, turnN, limit, away, myRole]);
  return { left, limit };
}

function seatStatus(tl, r, player) {
  if (tl.out?.[r]) return ["Thối 2", "bad"];
  if (player?.online === false) return ["Vắng", "bad"];
  if (tl.turn === r) return ["Đang đi", "go"];
  if (tl.passed?.[r]) return ["Bỏ lượt", ""];
  return null;
}

function Seat({ tl, r, player, score, clock, me }) {
  const n = tl.hands?.[r]?.length ?? 0;
  const status = seatStatus(tl, r, player);
  const turn = tl.turn === r;
  return (
    <div className={`tl-seat${turn ? " turn" : ""}${tl.out?.[r] || player?.online === false ? " gone" : ""}${me ? " tl-mine" : ""}`}>
      <UserAvatar name={player?.name} avatar={player?.avatar} className="tl-av" />
      <div className="tl-seat-info">
        <span className="tl-seat-name">{player?.name ?? "Đã rời"}{me && " (bạn)"}</span>
        <span className={`tl-seat-sub ${status?.[1] ?? ""}`}>{status ? status[0] : `${signed(score)} điểm`}</span>
      </div>
      <div className={`tl-count${n <= 3 ? " low" : ""}`}>
        <PlayCard /><b aria-hidden="true">{n}</b><span className="tl-sr">còn {n} lá</span>
      </div>
      {turn && (
        <div className={`tl-time${clock.left < 6000 ? " low" : ""}`} aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, clock.left / clock.limit)})` }} />
        </div>
      )}
    </div>
  );
}

function Pile({ tl, players }) {
  const { top } = tl;
  const laid = tl.laid || EMPTY;
  // dây có nối lá 3 đã hạ: vẽ thêm lá 3 đó ở đầu
  const shown = top ? (top.borrow ? [suitOf(top.cards[0]), ...top.cards] : top.cards) : EMPTY;
  const lap = shown.length > 8 ? 50 : shown.length > 5 ? 34 : shown.length > 1 ? 22 : 0;
  return (
    <div className={`tl-table${laid.length ? " has-laid" : ""}`}>
      {laid.length > 0 && (
        <div className="tl-laid">
          <span>Đã hạ</span>
          <div role="img" aria-label={laid.map(cardLabel).join(", ")}>{laid.map(c => <PlayCard key={c} c={c} />)}</div>
        </div>
      )}
      {top ? (
        <>
          <div className="tl-pile" key={top.cards.join()} role="img" aria-label={shown.map(cardLabel).join(", ")} style={{ "--lap": `${lap}px` }}>
            {shown.map((c, i) => <PlayCard key={c} c={c} className={top.borrow && i === 0 ? "borrowed" : ""} />)}
          </div>
          <p className="tl-who"><b>{players[top.role]?.name ?? "Người đã rời"}</b> đánh {comboName(topCombo(tl))}</p>
        </>
      ) : <p className="tl-empty">{players[tl.turn]?.name ?? "?"} mở vòng mới</p>}
    </div>
  );
}

function Result({ roomId, tl, players, scores, myRole, isHost }) {
  const { winner, rows, instant } = tl.result;
  const order = Object.keys(rows).sort((a, b) => !!rows[a].last - !!rows[b].last || rows[b].delta - rows[a].delta);
  const online = Object.values(players).filter(p => p.online !== false).length;
  const note = r => {
    const w = rows[r];
    const base = w.last ? `Về bét vì thối 2 · còn ${w.left} lá` : r === winner ? (instant ? "Tới trắng" : "Về nhất") : instant ? "Đền tới trắng" : `Còn ${w.left} lá`;
    return [base, w.idle && "chưa đánh lá nào ×2", w.rotten > 0 && `lá 2 trên tay: −${w.rotten}`, w.chop !== 0 && `chặt 2: ${signed(w.chop)}`].filter(Boolean).join(" · ");
  };
  return (
    <section className="tl-box tl-end" aria-labelledby="tl-end-h">
      <h2 id="tl-end-h" role="status">{winner === myRole ? "Bạn thắng!" : `${players[winner]?.name ?? "Người đã rời"} thắng!`}</h2>
      <p className="tl-note">{instant ? `Tới trắng: ${instant}` : tl.msg ?? `Ván ${tl.game}`}</p>
      <ol className="tl-res">
        {order.map(r => (
          <li key={r} className={r === winner ? "win" : ""}>
            <UserAvatar name={players[r]?.name} avatar={players[r]?.avatar} className="tl-av" />
            <div className="tl-name">{players[r]?.name ?? "Đã rời"}{r === myRole && " (bạn)"}<small>{note(r)}</small></div>
            <span className={`tl-delta ${rows[r].delta >= 0 ? "up" : "down"}`}>{signed(rows[r].delta)}</span>
            <span className="tl-total">tổng {scores[players[r]?.uid] ?? 0}</span>
            {tl.hands?.[r]?.length > 0 && (
              <div className="tl-left" role="img" aria-label={`Bài còn lại: ${tl.hands[r].map(cardLabel).join(", ")}`}>
                {tl.hands[r].map(c => <PlayCard key={c} c={c} />)}
              </div>
            )}
          </li>
        ))}
      </ol>
      {isHost ? (
        <div className="tl-actions">
          <button className="tl-btn pri" disabled={online < 2} onClick={() => startGame(roomId, tl.game)}>{online < 2 ? "Cần ít nhất 2 người" : "Ván tiếp"}</button>
          <button className="tl-btn" onClick={() => backToLobby(roomId)}>Về phòng chờ</button>
        </div>
      ) : <p className="tl-center">Chờ chủ phòng chia ván tiếp…</p>}
    </section>
  );
}

export default function TienLenTable({ roomId, myRole, room, isHost, onLeave }) {
  const { tl } = room;
  const players = room.players || {};
  const scores = room.tlscores || {};
  const [picked, setPicked] = useState({ game: 0, cards: EMPTY }); // gắn với ván: sang ván mới thì bỏ hết
  const [bySuit, setBySuit] = useState(tl.region === BAC);
  const [joinThree, setJoinThree] = useState(true);
  const clock = useTurnClock(roomId, tl, players, myRole);

  const hand = tl.hands?.[myRole] || EMPTY;
  const playing = tl.order.includes(myRole);
  const myTurn = tl.phase === "play" && tl.turn === myRole;
  const sel = picked.game === tl.game ? picked.cards.filter(c => hand.includes(c)) : EMPTY; // bài đã đánh thì tự bỏ chọn
  const shown = bySuit ? [...hand].sort((a, b) => suitOf(a) - suitOf(b) || a - b) : hand;
  const toggle = c => setPicked({ game: tl.game, cards: sel.includes(c) ? sel.filter(x => x !== c) : [...sel, c] });

  // Miền Bắc: 4-5… cùng chất có thể nối thêm lá 3 đã hạ. Hợp lệ cả hai cách thì cho chọn.
  const plain = checkPlay(tl, myRole, sel, false), joined = checkPlay(tl, myRole, sel, true);
  const borrow = !!joined.combo && (!plain.combo || joinThree);
  const check = borrow ? joined : plain;

  const at = tl.order.indexOf(myRole);
  const others = playing ? [...tl.order.slice(at + 1), ...tl.order.slice(0, at)] : tl.order;
  const scoreOf = r => scores[players[r]?.uid] ?? 0;

  let hint = "";
  if (tl.out?.[myRole]) hint = "Bạn chỉ còn lá 2 nên bị thối, về bét ván này.";
  else if (myTurn && sel.length) hint = check.error ?? "";
  else if (myTurn && tl.region === BAC && hand.length <= 4 && hand.some(c => rankOf(c) === 12)) hint = "Nhớ đánh lá 2 sớm: chỉ còn lá 2 là thối!";
  else if (myTurn && tl.first != null) hint = `Lượt đầu phải có ${cardLabel(tl.first)}.`;
  else if (myTurn) hint = tl.top ? "Chọn bài để đè, hoặc bỏ lượt." : "Bạn mở vòng: đánh bộ nào cũng được.";

  return (
    <div className="tl">
      <div className="tl-head">
        <span>Miền {tl.region === BAC ? "Bắc" : "Nam"} · ván {tl.game} · #{roomId}</span>
        <button className="tl-btn out" onClick={onLeave}>Thoát</button>
      </div>
      {tl.phase === "end" ? (
        <Result roomId={roomId} tl={tl} players={players} scores={scores} myRole={myRole} isHost={isHost} />
      ) : (
        <>
          <div className="tl-seats" style={{ "--n": others.length }}>
            {others.map(r => <Seat key={r} tl={tl} r={r} player={players[r]} score={scoreOf(r)} clock={clock} />)}
          </div>
          <Pile tl={tl} players={players} />
          <p className="tl-msg" role="status">{tl.msg}</p>
          <p className="tl-sr" aria-live="polite">{myTurn ? "Tới lượt bạn" : `Lượt của ${players[tl.turn]?.name ?? ""}`}</p>
          {playing ? (
            <>
              <Seat tl={tl} r={myRole} player={players[myRole]} score={scoreOf(myRole)} clock={clock} me />
              <div className="tl-hand" role="group" aria-label="Bài của bạn" style={{ "--k": shown.length }}>
                {shown.map(c => (
                  <button key={c} type="button" className="tl-card" aria-pressed={sel.includes(c)} aria-label={cardLabel(c)} onClick={() => toggle(c)}>
                    <PlayCard c={c} />
                  </button>
                ))}
              </div>
              <div className="tl-bar">
                <button className="tl-btn pri" disabled={!myTurn || !check.combo} onClick={() => playCards(roomId, myRole, sel, borrow)}>Đánh</button>
                <button className="tl-btn" disabled={!myTurn || !tl.top} onClick={() => passTurn(roomId, myRole)}>Bỏ lượt</button>
                <button className="tl-btn" onClick={() => setBySuit(!bySuit)}>{bySuit ? "Xếp theo số" : "Xếp theo chất"}</button>
                {plain.combo && joined.combo && (
                  <label className="tl-check"><input type="checkbox" checked={joinThree} onChange={e => setJoinThree(e.target.checked)} />Nối lá 3 đã hạ</label>
                )}
              </div>
              <p className="tl-hint">{hint}</p>
            </>
          ) : <p className="tl-center">Bạn đang xem, ván sau sẽ được chia bài.</p>}
        </>
      )}
    </div>
  );
}
