import { useEffect, useState } from "react";
import { summarize } from "./skyWarStats";
import { YouIcon, RestartIcon } from "./SkyWarArt";
import { sfx } from "./skyWarSound";

/* Nhịp của bảng: "+1" hiện ra rồi bay vào số, xong mới tới ô ván thắng sáng lên.
   Khớp với swGain và swFill trong CSS (SkyWarApp.jsx). */
const LAND_MS = 1300;
const FILL_MS = 1800;

/** Ô ván thắng. fresh: ván vừa thắng → "hold" còn để trống (đang phát lại), "fill" thì đổ màu.
 *  was: vừa chơi lại → số ô của trận trước, tắt dần từ phải sang */
export function WinPips({ wins, need, fresh = null, was = 0 }) {
  const lit = fresh ? wins - 1 : wins;
  return (
    <span className="sw-pips" aria-hidden="true">
      {Array.from({ length: Math.max(need, wins) }, (_, i) => (
        <span key={i} className={i < lit ? "on" : fresh === "fill" && i === lit ? "new" : i < was ? "drain" : ""}
          style={i < was ? { animationDelay: `${0.3 + (was - 1 - i) * 0.1}s` } : undefined} />
      ))}
    </span>
  );
}

const TILES = Array.from({ length: 16 * 9 }, (_, i) => (i % 16) + Math.floor(i / 16));

/** Chơi lại: màn hình tối, hiện chữ rồi các ô vuông mở dần ra trận mới */
export function RestartWipe({ title }) {
  return (
    <div className="sw-restart">
      <div className="sw-restart-tiles" aria-hidden="true">
        {TILES.map((d, i) => <i key={i} style={{ animationDelay: `${1 + d * 0.022}s` }} />)}
      </div>
      {title && <div className="sw-restart-title" role="status"><RestartIcon /><strong>Trận mới</strong><span>Tỉ số về 0</span></div>}
    </div>
  );
}

/** Con số vừa tăng: hiện số cũ, "+n" bay vào rồi mới đổi sang số mới */
function Count({ total, gain }) {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!gain) return;
    const id = setTimeout(() => setLanded(true), LAND_MS);
    return () => clearTimeout(id);
  }, [gain]);
  if (!gain) return total;
  return (
    <>
      <span className="sw-sr">{total}</span>
      <span className="sw-num" aria-hidden="true">
        {landed ? <b className="sw-num-up">{total}</b> : <>{total - gain}<small className="sw-gain">+{gain}</small></>}
      </span>
    </>
  );
}

/**
 * Bảng thành tích, hiện sau đoạn phát lại ở cuối ván và cuối trận.
 * groups: [{ side, name, color, wins, rows: [{ role, name, color }] }] đã xếp hạng; đấu đơn thì mỗi bên một người
 * again: { role: true } ai đã xác nhận chơi lại
 * full: cuối trận → thêm cột Trúng, Sát thương và danh hiệu
 */
export default function MatchStats({ stats, mid, round, groups, winner, need, teams, myRole, full, again }) {
  const roles = groups.flatMap(g => g.rows.map(r => r.role));
  const sum = Object.fromEntries(summarize(stats, mid, roles, round).map(s => [s.role, s]));
  const anyGain = roles.some(r => sum[r].gain.kills || sum[r].gain.deaths || sum[r].gain.assists);

  useEffect(() => {
    if (!anyGain) return;
    const id = setTimeout(sfx.count, LAND_MS);
    return () => clearTimeout(id);
  }, [anyGain]);
  useEffect(() => {
    if (!winner) return;
    const id = setTimeout(sfx.star, FILL_MS);
    return () => clearTimeout(id);
  }, [winner]);

  const winCell = g => (
    <>
      <span className="sw-sr">{g.wins}/{need}</span>
      <WinPips wins={g.wins} need={need} fresh={g.side === winner ? "fill" : null} />
    </>
  );
  const cols = (teams ? 4 : 5) + (full ? 2 : 0);
  return (
    <table className="sw-stats">
      <caption className="sw-sr">Thành tích từng người</caption>
      <thead>
        <tr>
          <th scope="col">Phi công</th>
          {!teams && <th scope="col" className="sw-stats-wins">Ván thắng</th>}
          <th scope="col">Hạ</th><th scope="col">Chết</th><th scope="col">Hỗ trợ</th>
          {full && <><th scope="col">Trúng</th><th scope="col">Sát thương</th></>}
        </tr>
      </thead>
      {groups.map(g => (
        <tbody key={g.side} style={{ "--pc": g.color }}>
          {teams && (
            <tr className="sw-stats-team">
              <th scope="rowgroup" colSpan={cols}><span>{g.name}{winCell(g)}</span></th>
            </tr>
          )}
          {g.rows.map(({ role, name, color }) => {
            const s = sum[role];
            return (
              <tr key={role} className={role === myRole ? "me" : undefined} style={{ "--pc": color }}>
                <th scope="row">
                  <span className="sw-stats-name">{role === myRole && <YouIcon />}{name}{again?.[role] && <i className="sw-ready">sẵn sàng</i>}</span>
                  {full && s.title && <small>{s.title}</small>}
                </th>
                {!teams && <td className="sw-stats-wins">{winCell(g)}</td>}
                {["kills", "deaths", "assists"].map(k => <td key={k}><Count total={s[k]} gain={s.gain[k]} /></td>)}
                {full && <><td>{s.acc}%</td><td>{s.dmg}</td></>}
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
