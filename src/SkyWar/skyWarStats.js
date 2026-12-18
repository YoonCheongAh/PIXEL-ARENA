/* ─────────────────────────────────────────────
   Sky War: thống kê cả trận (thuần, không Firebase, không React).
   Máy nào bị bắn thì máy đó biết ai bắn trúng, nên mỗi người tự ghi phần của mình vào
   rooms/{id}/skystats/{role}; cuối trận cộng chéo lại ở summarize().
     mid    — mã trận, để bỏ số liệu còn sót của trận trước
     shots  — số viên đạn đã bắn (không tính tên lửa)
     hits, dmg, kills — { kẻ bắn: số lần trúng mình / sát thương lên mình / số lần hạ mình }
     deaths, assists — số lần chết, { người bắn trúng mình trong ván mà không phải kẻ hạ: số lần }
     last   — lần chết gần nhất { rd: ván, k: kẻ hạ | null, a: [người hỗ trợ] }, để bảng cuối ván biết số nào vừa tăng
     taken, rams, zone, items — sát thương nhận, số cú đâm, số lần chết vì bo, số vật phẩm nhặt
───────────────────────────────────────────── */
export const newTally = mid => ({ mid, shots: 0, hits: {}, dmg: {}, kills: {}, assists: {}, deaths: 0, last: null, taken: 0, rams: 0, zone: 0, items: 0 });

export const bump = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };

/** Mình vừa bị hạ. killer: kẻ địch hạ mình (null nếu chết vì bo hoặc do đồng đội); hurtBy: những kẻ địch đã làm mình mất máu */
export function recordDeath(tally, rd, killer, hurtBy) {
  const a = [...hurtBy].filter(r => r !== killer);
  tally.deaths += 1;
  if (killer) bump(tally.kills, killer);
  for (const r of a) bump(tally.assists, r);
  tally.last = { rd, k: killer, a };
}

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

/** → [{ role, kills, deaths, assists, acc (0..100), dmg, taken, shots, rams, zone, items, title,
 *       gain: { kills, deaths, assists } phần tăng trong ván round }] theo thứ tự roles */
export function summarize(stats, mid, roles, round = null) {
  const of = r => (stats?.[r]?.mid === mid ? stats[r] : null);
  const sum = (key, r) => roles.reduce((n, v) => n + (v === r ? 0 : of(v)?.[key]?.[r] ?? 0), 0);
  const fell = Object.fromEntries(roles.map(r => [r, of(r)?.last]).filter(([, l]) => l && l.rd === round));
  const count = test => Object.values(fell).filter(test).length;
  const rows = roles.map(role => {
    const own = of(role);
    const shots = own?.shots ?? 0;
    return {
      role, shots, kills: sum("kills", role), deaths: own?.deaths ?? 0, assists: sum("assists", role), dmg: Math.round(sum("dmg", role)),
      gain: { kills: count(l => l.k === role), deaths: fell[role] ? 1 : 0, assists: count(l => Object.values(l.a ?? {}).includes(role)) },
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
