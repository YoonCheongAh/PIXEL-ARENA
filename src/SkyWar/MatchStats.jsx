import { useEffect, useState } from "react";
import { onValue, ref } from "firebase/database";
import { db } from "../firebase";
import { summarize } from "./skyWarStats";
import { YouIcon } from "./SkyWarArt";

/** Bảng thành tích cuối trận. rows: [{ role, name, color, wins (null khi chia phe) }] đã xếp hạng */
export default function MatchStats({ roomId, mid, rows, myRole }) {
  const [stats, setStats] = useState(null);
  useEffect(() => onValue(ref(db, `rooms/${roomId}/skystats`), snap => setStats(snap.val())), [roomId]);
  const sum = Object.fromEntries(summarize(stats, mid, rows.map(r => r.role)).map(s => [s.role, s]));
  const solo = rows.some(r => r.wins !== null);
  return (
    <table className="sw-stats">
      <caption className="sw-sr">Thành tích từng người</caption>
      <thead>
        <tr>
          <th scope="col">Phi công</th>
          {solo && <th scope="col">Thắng</th>}
          <th scope="col">Hạ</th><th scope="col">Trúng</th><th scope="col">Sát thương</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ role, name, color, wins }) => {
          const s = sum[role];
          return (
            <tr key={role} className={role === myRole ? "me" : undefined} style={{ "--pc": color }}>
              <th scope="row">
                <span className="sw-stats-name">{role === myRole && <YouIcon />}{name}</span>
                {s.title && <small>{s.title}</small>}
              </th>
              {solo && <td>{wins}</td>}
              <td>{s.kills}</td><td>{s.acc}%</td><td>{s.dmg}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
