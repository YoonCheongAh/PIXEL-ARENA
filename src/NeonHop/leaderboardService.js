/* ─────────────────────────────────────────────
   Bảng xếp hạng Neon Hop (Firebase RTDB)
   leaderboards/neonhop/{uid}              → kỷ lục mọi thời đại
   leaderboards/neonhop-2026w50/{uid}      → kỷ lục tuần (ISO week)
   Mỗi người 1 dòng = điểm cao nhất. Rules chỉ cho ghi dòng của mình
   và chỉ khi điểm mới CAO HƠN điểm cũ.
───────────────────────────────────────────── */
import { ref, query, orderByChild, limitToLast, onValue, set, serverTimestamp } from "firebase/database";
import { db, serverNow, requireUid } from "../firebase";

export const GAME_KEY = "neonhop";
export const TOP_N = 50;
export const MAX_SCORE = 9999;

/** ISO week: "2026w50" (tuần bắt đầu thứ Hai) */
export function weekId(ts = serverNow()) {
  const d = new Date(ts);
  const day = (d.getDay() + 6) % 7; // T2 = 0
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day + 3); // thứ Năm của tuần này quyết định năm ISO
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil((Math.round((d - yearStart) / 864e5) + 1) / 7);
  return `${d.getFullYear()}w${String(week).padStart(2, "0")}`;
}

export function boardKey(kind) {
  return kind === "week" ? `${GAME_KEY}-${weekId()}` : GAME_KEY;
}

/** Nghe top N của 1 bảng; cb nhận mảng đã sắp xếp giảm dần */
export function subscribeBoard(kind, cb) {
  const q = query(ref(db, `leaderboards/${boardKey(kind)}`), orderByChild("score"), limitToLast(TOP_N));
  return onValue(q, snap => {
    const rows = [];
    snap.forEach(c => { rows.push({ uid: c.key, ...c.val() }); });
    rows.sort((a, b) => b.score - a.score || (a.at ?? 0) - (b.at ?? 0));
    cb(rows);
  }, () => cb([]));
}

/** Nghe kỷ lục của chính mình trong 1 bảng (null nếu chưa có) */
export function subscribeMine(kind, uid, cb) {
  return onValue(ref(db, `leaderboards/${boardKey(kind)}/${uid}`),
    snap => cb(snap.val()?.score ?? null),
    () => cb(null));
}

/** Ghi điểm nếu cao hơn kỷ lục hiện có. Trả về true nếu đã ghi. */
export async function submitScore(kind, score, currentBest, { name, avatar }) {
  const s = Math.floor(score);
  if (!(s > 0) || s > MAX_SCORE) return false;
  if (currentBest != null && s <= currentBest) return false;
  const uid = requireUid();
  const entry = {
    name: (name || "Ẩn danh").slice(0, 40),
    score: s,
    at: serverTimestamp(),
  };
  if (avatar && !avatar.startsWith("/") && avatar.length <= 2048) entry.avatar = avatar;
  try {
    await set(ref(db, `leaderboards/${boardKey(kind)}/${uid}`), entry);
    return true;
  } catch {
    return false; // rules từ chối (vd. máy khác vừa ghi điểm cao hơn)
  }
}
