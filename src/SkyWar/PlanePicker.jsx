import { useRef } from "react";
import { assignShips, lookOfShip, shipChoices, shipName } from "./skyWarTeams";
import PixelSprite from "./PixelSprite";

/** Chọn máy bay: đấu đơn 4 màu × 3 kiểu, chia phe 3 kiểu của màu phe. Chiếc người khác đang dùng thì khoá lại. */
export default function PlanePicker({ players, role, cfg, onPick }) {
  const refs = useRef({});
  const ships = assignShips(players, cfg);
  const mine = ships[role];
  const choices = shipChoices(players, role, cfg);
  const isTeam = cfg?.mode === "team";
  const owner = Object.fromEntries(Object.keys(ships).filter(r => r !== role).map(r => [ships[r], players[r].name]));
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
        <span className="sw-settings-note">{shipName(mine)}. {isTeam ? "Cả phe cùng màu, mỗi người một kiểu khác nhau." : "Chỉ khác hình dáng và màu, sức mạnh như nhau."}</span>
      </div>
      <div className={`sw-planes${isTeam ? " team" : ""}`} role="radiogroup" aria-labelledby="sw-planes-h">
        {choices.map(ship => {
          const by = owner[ship];
          const on = ship === mine;
          return (
            <button key={ship} ref={el => { refs.current[ship] = el; }} type="button" role="radio" aria-checked={on}
              tabIndex={on ? 0 : -1} disabled={by !== undefined} style={{ "--pc": lookOfShip(ship).body }}
              className={`sw-plane${on ? " on" : ""}`}
              aria-label={`${shipName(ship)}${by !== undefined ? `, ${by} đang dùng` : ""}`}
              title={by !== undefined ? `${by} đang dùng` : shipName(ship)}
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
    </section>
  );
}
