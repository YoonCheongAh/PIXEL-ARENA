import { useRef } from "react";
import { assignShips, lookOfShip, shipChoices, shipName, shipsClash, shipCfg, kindOf } from "./skyWarTeams";
import PixelSprite from "./PixelSprite";

const num = v => String(Math.round(v * 10) / 10).replace(".", ",");
const STATS = [["hp", "Máu"], ["speed", "Tốc độ bay"], ["fireRate", "Tốc độ bắn"], ["bulletDmg", "Sát thương"], ["ammoStart", "Đạn"]];

/** So sánh 3 kiểu máy bay cùng màu với chiếc đang chọn. Thanh dài gấp rưỡi = chỉ số hơn 50% so với mức chung. */
function KindCompare({ mine, cfg }) {
  return (
    <>
    <p className="sw-kinds-note">Tính theo chỉ số trận ở bảng bên dưới: chỉnh bên dưới thì ở đây đổi theo.</p>
    <div className="sw-kinds">
      {[0, 1, 2].map(k => {
        const ship = (mine % 4) + 4 * k;
        const kind = kindOf(ship), own = shipCfg(cfg, ship);
        return (
          <section key={k} className={`sw-kind${ship === mine ? " on" : ""}`} aria-label={`${kind.name}${ship === mine ? ", đang chọn" : ""}`}>
            <div className="sw-kind-head"><PixelSprite sheet="ship" i={ship} scale={1.5} /><h3>{kind.name}</h3></div>
            <p>{kind.note}</p>
            <dl>
              {STATS.filter(([key]) => cfg[key] > 0).map(([key, label]) => {
                const k2 = own[key] / cfg[key], pct = Math.round((k2 - 1) * 100);
                return (
                  <div key={key} className={k2 > 1.04 ? "up" : k2 < 0.96 ? "down" : undefined}>
                    <dt>{label}</dt>
                    <dd><span className="sw-bar" aria-hidden="true"><i style={{ width: `${Math.max(8, Math.min(100, (k2 - 0.5) * 100))}%` }} /></span><b>{num(own[key])}</b><small>{pct ? `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%` : ""}</small></dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
    </>
  );
}

/** Chọn máy bay: đấu đơn 4 màu × 3 kiểu, màu người khác đang dùng thì khoá cả 3 kiểu;
 *  chia phe 3 kiểu của màu phe, chỉ khoá chiếc đồng đội đang dùng. */
export default function PlanePicker({ players, role, cfg, onPick }) {
  const refs = useRef({});
  const ships = assignShips(players, cfg);
  const mine = ships[role];
  const choices = shipChoices(players, role, cfg);
  const isTeam = cfg?.mode === "team";
  const owner = {};
  for (const r of Object.keys(ships)) {
    if (r !== role) for (const s of choices) if (shipsClash(cfg, s, ships[r])) owner[s] = players[r].name;
  }
  const lockText = isTeam ? "đang dùng" : "đang dùng màu này";
  // phím mũi tên nhảy qua các chiếc đã có người lấy
  const step = dir => {
    let i = choices.indexOf(mine);
    do i = (i + dir + choices.length) % choices.length; while (owner[choices[i]] !== undefined);
    onPick(choices[i]);
    refs.current[choices[i]]?.focus();
  };
  return (
    <section className="sw-settings" aria-labelledby="sw-planes-h">
      <div className="sw-settings-head">
        <h2 id="sw-planes-h">Máy bay của bạn</h2>
        <span className="sw-settings-note">{shipName(mine)}. {isTeam ? "Cả phe cùng màu, mỗi người một kiểu khác nhau." : "Mỗi người một màu."}</span>
      </div>
      <div className={`sw-planes${isTeam ? " team" : ""}`} role="radiogroup" aria-labelledby="sw-planes-h">
        {choices.map(ship => {
          const by = owner[ship];
          const on = ship === mine;
          return (
            <button key={ship} ref={el => { refs.current[ship] = el; }} type="button" role="radio" aria-checked={on}
              tabIndex={on ? 0 : -1} disabled={by !== undefined} style={{ "--pc": lookOfShip(ship).body }}
              className={`sw-plane${on ? " on" : ""}`}
              aria-label={`${shipName(ship)}${by !== undefined ? `, ${by} ${lockText}` : ""}`}
              title={by !== undefined ? `${by} ${lockText}` : shipName(ship)}
              onClick={() => { if (!on) onPick(ship); }}
              onKeyDown={e => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
                if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
              }}>
              <PixelSprite sheet="ship" i={ship} scale={1.5} />
            </button>
          );
        })}
      </div>
      {cfg?.classes ? <KindCompare mine={mine} cfg={cfg} /> : <p className="sw-kind-off">Trận này mọi máy bay có chỉ số như nhau, chỉ khác hình dáng.</p>}
    </section>
  );
}
