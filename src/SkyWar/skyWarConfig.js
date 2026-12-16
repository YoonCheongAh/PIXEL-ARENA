/* ─────────────────────────────────────────────
   Sky War: chỉ số trận đấu do chủ phòng chỉnh trong phòng chờ.
   Lưu ở rooms/{id}/skycfg; khi bắt đầu trận được chép vào sky.cfg
   để mọi máy dùng cùng một bộ số suốt trận.
───────────────────────────────────────────── */
import { MAP_IDS } from "./skyWarMaps";

/** Lựa chọn bản đồ: "random" = mỗi ván một map ngẫu nhiên, hoặc id của 1 map cố định */
export const MAP_CHOICES = ["random", ...MAP_IDS];
const DEFAULT_MAP_CHOICE = "random";

export const CFG_FIELDS = [
  { key: "fireRate",    label: "Tốc độ bắn",              unit: "viên/giây", min: 0.5, max: 10,   step: 0.5, def: 2 },
  { key: "bulletDmg",   label: "Sát thương mỗi viên đạn", unit: "máu",       min: 1,   max: 200,  step: 1,   def: 10 },
  { key: "bulletSpeed", label: "Tốc độ đạn",              unit: "px/giây",   min: 200, max: 1400, step: 20,  def: 640 },
  { key: "collideDmg",  label: "Hai máy bay đâm nhau",    unit: "máu/bên",   min: 0,   max: 500,  step: 5,   def: 35 },
  { key: "hp",          label: "Máu máy bay",             unit: "máu",       min: 10,  max: 500,  step: 10,  def: 100 },
  { key: "speed",       label: "Tốc độ bay",              unit: "px/giây",   min: 120, max: 600,  step: 10,  def: 290 },
  { key: "ammoStart",   label: "Đạn đầu ván",             unit: "viên",      min: 0,   max: 300,  step: 5,   def: 60, zero: "Vô hạn" },
  { key: "ammoPick",    label: "Đạn mỗi hộp băng đạn",    unit: "viên",      min: 1,   max: 200,  step: 1,   def: 25 },
  { key: "shieldTime",  label: "Khiên tồn tại",           unit: "giây",      min: 1,   max: 60,   step: 1,   def: 10 },
  { key: "shieldHp",    label: "Khiên đỡ đạn",             unit: "sát thương", min: 5,  max: 500,  step: 5,   def: 30 },
  { key: "healAmt",     label: "Máu hồi mỗi bình",        unit: "máu",       min: 5,   max: 500,  step: 5,   def: 35 },
  { key: "missileDmg",  label: "Sát thương tên lửa",      unit: "máu",       min: 5,   max: 500,  step: 5,   def: 30 },
  { key: "missileTime", label: "Giữ tên lửa để phóng",   unit: "giây",      min: 2,   max: 60,   step: 1,   def: 10 },
  { key: "missileLife", label: "Tên lửa đuổi trong",     unit: "giây",      min: 1,   max: 15,   step: 0.5, def: 3 },
  { key: "stealthTime", label: "Tàng hình",               unit: "giây",      min: 1,   max: 30,   step: 1,   def: 5 },
  { key: "itemEvery",   label: "Vật phẩm rơi mỗi",        unit: "giây",      min: 2,   max: 60,   step: 1,   def: 6 },
  { key: "zoneAfter",   label: "Bo bắt đầu thu sau",      unit: "giây",      min: 0,   max: 600,  step: 10,  def: 180, zero: "Không có bo" },
  { key: "zoneTime",    label: "Bo thu hết trong",        unit: "giây",      min: 20,  max: 300,  step: 10,  def: 120 },
  { key: "zoneDmg",     label: "Mất máu ngoài bo",        unit: "máu/giây",  min: 1,   max: 100,  step: 1,   def: 5 },
  { key: "wins",        label: "Thắng mấy ván thì vô địch", unit: "ván",     min: 1,   max: 15,   step: 1,   def: 5 },
];

/** Chế độ: "solo" = mỗi người một bên, "team" = hai phe đấu nhau (xem skyWarTeams.js) */
export const MODES = ["solo", "team"];
const normMode = v => (MODES.includes(v) ? v : "solo");

// colorL, colorR: màu phe trái, phe phải = cột trong bộ sprite máy bay (0..3)
// classes: 3 kiểu máy bay có thế mạnh khác nhau (KINDS trong skyWarTeams.js)
// friendly: đạn và cú đâm có làm đồng đội mất máu không
export const DEFAULT_CFG = { map: DEFAULT_MAP_CHOICE, mode: "solo", classes: true, friendly: false, colorL: 1, colorR: 0, ...Object.fromEntries(CFG_FIELDS.map(f => [f.key, f.def])) };

function clampField(f, v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return f.def;
  const stepped = Math.round((n - f.min) / f.step) * f.step + f.min;
  return Math.min(f.max, Math.max(f.min, Math.round(stepped * 100) / 100));
}

/** Chuẩn hoá cấu hình từ server/localStorage: thiếu thì lấy mặc định, vượt khoảng thì kẹp lại */
export function normCfg(raw) {
  const out = { map: MAP_CHOICES.includes(raw?.map) ? raw.map : DEFAULT_MAP_CHOICE, mode: normMode(raw?.mode), classes: raw?.classes !== false, friendly: raw?.friendly === true };
  const color = (v, def) => (Number.isInteger(v) && v >= 0 && v < 4 ? v : def);
  out.colorL = color(raw?.colorL, DEFAULT_CFG.colorL);
  out.colorR = color(raw?.colorR, DEFAULT_CFG.colorR);
  if (out.colorR === out.colorL) out.colorR = out.colorL === DEFAULT_CFG.colorR ? DEFAULT_CFG.colorL : DEFAULT_CFG.colorR; // hai phe không trùng màu
  for (const f of CFG_FIELDS) out[f.key] = raw?.[f.key] === undefined ? f.def : clampField(f, raw[f.key]);
  return out;
}

export function normField(key, v) {
  if (key === "map") return MAP_CHOICES.includes(v) ? v : DEFAULT_MAP_CHOICE;
  if (key === "mode") return normMode(v);
  if (key === "friendly" || key === "classes") return v === true;
  const f = CFG_FIELDS.find(x => x.key === key);
  return f ? clampField(f, v) : v;
}

/** Về mặc định nhưng giữ chế độ chơi và màu phe (chọn ở phòng chờ, không phải chỉ số) */
export const resetCfg = cfg => ({ ...DEFAULT_CFG, mode: cfg.mode, colorL: cfg.colorL, colorR: cfg.colorR });
export const isStatChanged = cfg => Object.keys(DEFAULT_CFG).some(k => !["mode", "friendly", "colorL", "colorR"].includes(k) && cfg[k] !== DEFAULT_CFG[k]);

/** Sức chứa đạn tối đa: ít nhất 80, hoặc gấp đôi số đạn đầu ván */
export const ammoCap = cfg => Math.max(80, cfg.ammoStart * 2);

const LS_KEY = "skywar_cfg3";
// Bộ số lưu từ bản trước: chỉ giữ những số người chơi đã tự chỉnh, còn lại lấy mặc định mới
const OLD = [
  ["skywar_cfg2", { bulletDmg: 12 }],
  ["skywar_cfg", { fireRate: 1, bulletDmg: 10, collideDmg: 50, ammoStart: 40 }],
];
function migrateOld() {
  for (const [key, defs] of OLD) {
    const old = JSON.parse(localStorage.getItem(key) || "null");
    if (!old) continue;
    for (const k of Object.keys(defs)) if (old[k] === defs[k]) delete old[k];
    return old;
  }
  return null;
}
export function loadSavedCfg() {
  try { return normCfg(JSON.parse(localStorage.getItem(LS_KEY) || "null") ?? migrateOld()); } catch { return { ...DEFAULT_CFG }; }
}
/** Máy bay chọn lần trước, dùng lại khi vào phòng khác */
const SHIP_KEY = "skywar_ship";
export function loadShipLocal() {
  try { const v = localStorage.getItem(SHIP_KEY); return v === null ? undefined : Number(v); } catch { return undefined; }
}
export function saveShipLocal(ship) {
  try { localStorage.setItem(SHIP_KEY, String(ship)); } catch { /* ignore */ }
}
export function saveCfgLocal(cfg) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}
