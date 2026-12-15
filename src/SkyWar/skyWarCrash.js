/* ─────────────────────────────────────────────
   Sky War: luật hai máy bay đâm nhau.

   Do trễ mạng, hai máy không nhìn thấy cú chạm giống hệt nhau. Vì vậy máy nào
   thấy trước thì gửi MỘT sự kiện { a, b, nx, ny, x, y, t, rd } lên skycrash,
   cả hai bên cùng áp dụng sự kiện đó, mỗi bên đúng một lần:
     - có khiên   → mất khiên, không mất máu
     - không khiên → mất trọn sát thương va chạm
   (nx, ny) là hướng từ b sang a; a bật theo hướng đó, b bật ngược lại.
───────────────────────────────────────────── */
const HIT_AGAIN_MS = 1000;   // bật ra rồi lao lại ngay thì chỉ đẩy nhau, chưa tính cú mới
const SAME_HIT_MS = 400;     // hai máy cùng báo trong khoảng này → là một cú
const REARM_GAP = 6;         // phải tách nhau ra rồi mới tính cú mới
const SHIELD_GRACE_MS = 300; // khiên vừa mất ngay trước cú chạm (máy kia vẫn thấy khiên) → vẫn được che

/** Sổ theo dõi va chạm của một máy: theo từng đối thủ */
export function makeCrashBook() {
  const last = {};    // đối thủ → thời điểm cú đâm gần nhất
  const touching = {};
  return {
    /** Gọi mỗi khung với khoảng hở hiện tại. true = cú đâm mới, cần tính */
    detect(who, gap, now) {
      if (gap > REARM_GAP) { touching[who] = false; return false; }
      if (gap >= 0 || touching[who]) return false;
      touching[who] = true;
      if (now - (last[who] ?? -Infinity) < HIT_AGAIN_MS) return false;
      last[who] = now;
      return true;
    },
    /** Sự kiện từ máy kia. true = chưa tính, cần áp dụng */
    receive(who, t) {
      if (last[who] !== undefined && t - last[who] < SAME_HIT_MS) {
        last[who] = Math.min(last[who], t);
        return false;
      }
      last[who] = t;
      touching[who] = true;
      return true;
    },
  };
}

/** Lúc xảy ra cú đâm (t) máy bay có được khiên che không */
export function shieldedAt(me, t, now) {
  if (me.shieldHp > 0 && now < me.shieldUntil) return true;
  return (me.shieldEnd ?? 0) > 0 && me.shieldEnd >= t - SHIELD_GRACE_MS;
}
