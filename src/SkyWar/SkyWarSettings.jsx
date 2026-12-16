import { useRef } from "react";
import { CFG_FIELDS, MAP_CHOICES, normField, isStatChanged } from "./skyWarConfig";
import { MAPS, MAP_IDS } from "./skyWarMaps";
import { MapArt } from "./SkyWarArt";

function MapPicker({ value, onChange }) {
  const readOnly = !onChange;
  const refs = useRef([]);
  const pick = i => {
    const k = (i + MAP_CHOICES.length) % MAP_CHOICES.length;
    onChange(MAP_CHOICES[k]);
    refs.current[k]?.focus();
  };
  return (
    <div className="sw-maps" role="radiogroup" aria-label="Bản đồ">
      {MAP_CHOICES.map((id, i) => {
        const m = MAPS[id];
        const on = value === id;
        return (
          <button key={id} ref={el => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on}
            tabIndex={on ? 0 : -1} disabled={readOnly && !on}
            className={`sw-map${on ? " on" : ""}${readOnly ? " ro" : ""}`}
            onClick={() => { if (!readOnly) onChange(id); }}
            onKeyDown={e => {
              if (readOnly) return;
              if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); pick(i + 1); }
              if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); pick(i - 1); }
            }}>
            <span className="sw-map-art" aria-hidden="true">
              <MapArt ids={m ? [id] : MAP_IDS} />
              {!m && <span className="sw-map-q">?</span>}
            </span>
            <span className="sw-map-name">{m ? m.name : "Ngẫu nhiên"}</span>
            <span className="sw-map-desc">{m ? m.desc : "Mỗi ván đổi sang một bản đồ khác."}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Bảng chỉnh bản đồ và chỉ số trận. `onChange(key, value)` = null → chỉ xem (người không phải chủ phòng).
 */
export default function SkyWarSettings({ cfg, onChange, onReset, title = "Chỉ số trận đấu", note, practice = false }) {
  const readOnly = !onChange;
  const showFriendly = !practice && cfg.mode === "team";
  const changed = isStatChanged(cfg) || (showFriendly && cfg.friendly);
  return (
    <section className="sw-settings" aria-labelledby="sw-settings-h">
      <div className="sw-settings-head">
        <h2 id="sw-settings-h">{title}</h2>
        {note && <span className="sw-settings-note">{note}</span>}
        {!readOnly && changed && (
          <button className="sw-btn sw-btn-ghost sw-btn-sm" onClick={onReset}>Về mặc định</button>
        )}
      </div>
      <h3 className="sw-settings-sub">Bản đồ</h3>
      <MapPicker value={cfg.map} onChange={readOnly ? null : v => onChange("map", v)} />
      <h3 className="sw-settings-sub">Chỉ số</h3>
      <label className={`sw-check${cfg.classes ? "" : " mod"}`}>
        <input type="checkbox" checked={cfg.classes} disabled={readOnly} onChange={e => onChange("classes", e.target.checked)} />
        <span>Mỗi kiểu máy bay một thế mạnh<small>Bật thì máu, tốc độ, đạn bên dưới là của kiểu Cân bằng, hai kiểu kia tăng giảm theo. Tắt thì mọi máy bay như nhau.</small></span>
      </label>
      {showFriendly && (
        <label className={`sw-check${cfg.friendly ? " mod" : ""}`}>
          <input type="checkbox" checked={cfg.friendly} disabled={readOnly} onChange={e => onChange("friendly", e.target.checked)} />
          <span>Bắn trúng đồng đội<small>Bật thì đạn và cú đâm làm cả đồng đội mất máu. Tắt thì đạn bay xuyên qua đồng đội.</small></span>
        </label>
      )}
      <div className="sw-settings-grid">
        {CFG_FIELDS.map(f => {
          const v = cfg[f.key];
          const id = `sw-cfg-${f.key}`;
          const shown = f.zero && v === 0 ? f.zero : `${v} ${f.unit}`;
          return (
            <div key={f.key} className={`sw-field${v !== f.def ? " mod" : ""}`}>
              <label htmlFor={id} className="sw-field-label">
                <span>{f.label}</span>
                <output htmlFor={id} className="sw-field-val">{shown}</output>
              </label>
              <div className="sw-field-row">
                <input id={id} type="range" min={f.min} max={f.max} step={f.step} value={v}
                  disabled={readOnly} aria-valuetext={shown}
                  onChange={e => onChange(f.key, Number(e.target.value))} />
                {/* gõ số tự do, chỉ chốt (và kẹp vào khoảng hợp lệ) khi rời ô hoặc Enter */}
                <input key={v} type="number" className="sw-field-num" min={f.min} max={f.max} step={f.step} defaultValue={v}
                  disabled={readOnly} aria-label={`${f.label} (${f.unit})`}
                  onBlur={e => {
                    const nv = e.target.value === "" ? v : normField(f.key, e.target.value);
                    e.target.value = nv;
                    if (nv !== v) onChange(f.key, nv);
                  }}
                  onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
