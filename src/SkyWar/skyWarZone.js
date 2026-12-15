/* ─────────────────────────────────────────────
   Sky War: bo thu dần. Đánh được cfg.zoneAfter giây thì vùng an toàn bắt đầu co
   về một điểm ngẫu nhiên (thường lệch về một góc) trong cfg.zoneTime giây, tới khi
   không còn chỗ nào an toàn. Ở ngoài bo mất cfg.zoneDmg máu mỗi giây.
   Điểm co suy ra từ seed của ván nên mọi máy thấy giống nhau, không cần gửi qua mạng.
───────────────────────────────────────────── */
import { W, H, mulberry32, terrainHit } from "./skyWarEngine";
import { getMap } from "./skyWarMaps";

export const ZONE_WARN_MS = 15000;

/** Tên khu vực của điểm co, để thông báo */
export function zonePlace(x, y) {
  const v = y < H / 3 ? "trên" : y > (H * 2) / 3 ? "dưới" : "";
  const h = x < W / 3 ? "trái" : x > (W * 2) / 3 ? "phải" : "";
  if (v && h) return `góc ${v} bên ${h}`;
  if (v) return `phía ${v}`;
  if (h) return `bên ${h}`;
  return "giữa bản đồ";
}

function pickCenter(sky) {
  const rnd = mulberry32(((sky.seed ?? 1) ^ 0x5ca1ab1e) >>> 0);
  const map = getMap(sky.map);
  let x = W / 2, y = H / 2;
  for (let i = 0; i < 40; i++) {
    x = Math.round(130 + rnd() * (W - 260));
    y = Math.round(110 + rnd() * (H - 220));
    if (!terrainHit(map, x, y, 70)) break; // điểm cuối không nằm sát núi
  }
  return { x, y, r0: Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([cx, cy]) => Math.hypot(cx - x, cy - y))) };
}

let memo = { key: null, center: null };

/**
 * Trạng thái bo tại thời điểm now, hoặc null nếu ván này không có bo.
 * phase: "wait" → "warn" → "shrink" → "closed"; left = số ms tới mốc kế tiếp.
 * Phòng tập (sky.free) chỉ có bo khi sky.zoneAt được đặt.
 */
export function zoneAt(sky, now) {
  const after = sky?.cfg?.zoneAfter;
  if (!sky?.startAt || (!sky.zoneAt && (sky.free || !after))) return null;
  const key = `${sky.seed}|${sky.map}`;
  if (memo.key !== key) memo = { key, center: pickCenter(sky) };
  const { x, y, r0 } = memo.center;
  const start = sky.zoneAt ?? sky.startAt + after * 1000;
  const end = start + (sky.cfg.zoneTime ?? 120) * 1000;
  if (now >= end) return { phase: "closed", x, y, r: 0, left: 0 };
  if (now >= start) return { phase: "shrink", x, y, r: (r0 * (end - now)) / (end - start), left: end - now };
  return { phase: start - now <= ZONE_WARN_MS ? "warn" : "wait", x, y, r: r0, left: start - now };
}

export const outsideZone = (z, x, y) => !!z && (z.phase === "shrink" || z.phase === "closed") && Math.hypot(x - z.x, y - z.y) > z.r;
