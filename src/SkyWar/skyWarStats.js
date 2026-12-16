/* ─────────────────────────────────────────────
   Sky War: thống kê cả trận (thuần, không Firebase, không React).
   Máy nào bị bắn thì máy đó biết ai bắn trúng, nên mỗi người tự ghi phần của mình vào
   rooms/{id}/skystats/{role}; cuối trận cộng chéo lại ở summarize().
     mid    — mã trận, để bỏ số liệu còn sót của trận trước
     shots  — số viên đạn đã bắn (không tính tên lửa)
     hits, dmg, kills — { kẻ bắn: số lần trúng mình / sát thương lên mình / số lần hạ mình }
     taken, rams, zone, items — sát thương nhận, số cú đâm, số lần chết vì bo, số vật phẩm nhặt
───────────────────────────────────────────── */
export const newTally = mid => ({ mid, shots: 0, hits: {}, dmg: {}, kills: {}, taken: 0, rams: 0, zone: 0, items: 0 });

export const bump = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };

const MIN_SHOTS = 10; // bắn ít hơn thế này thì chưa xét danh hiệu Xạ thủ
/** Xét lần lượt; mỗi danh hiệu một người, mỗi người một danh hiệu */
const TITLES = [
  { name: "Sát thủ bầu trời", score: p => p.kills },
  { name: "Xạ thủ", score: p => (p.shots >= MIN_SHOTS ? p.acc : 0) },
  { name: "Thánh húc", score: p => (p.rams >= 2 ? p.rams : 0) },
  { name: "Bạn thân của bo", score: p => p.zone },
  { name: "Thợ săn đồ", score: p => (p.items >= 2 ? p.items : 0) },
  { name: "Bao cát", score: p => p.taken },
];

/** → [{ role, kills, acc (0..100), dmg, taken, shots, rams, zone, items, title }] theo thứ tự roles */
export function summarize(stats, mid, roles) {
  const of = r => (stats?.[r]?.mid === mid ? stats[r] : null);
  const sum = (key, r) => roles.reduce((n, v) => n + (v === r ? 0 : of(v)?.[key]?.[r] ?? 0), 0);
  const rows = roles.map(role => {
    const own = of(role);
    const shots = own?.shots ?? 0;
    return {
      role, shots, kills: sum("kills", role), dmg: Math.round(sum("dmg", role)),
      acc: shots ? Math.min(100, Math.round((sum("hits", role) / shots) * 100)) : 0,
      taken: own?.taken ?? 0, rams: own?.rams ?? 0, zone: own?.zone ?? 0, items: own?.items ?? 0, title: null,
    };
  });
  for (const t of TITLES) {
    const best = Math.max(...rows.map(t.score));
    const top = best > 0 ? rows.filter(p => t.score(p) === best) : [];
    const who = top.find(p => !p.title);
    if (who) who.title = t.name;
  }
  return rows;
}
