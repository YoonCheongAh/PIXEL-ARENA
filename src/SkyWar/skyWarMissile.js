/* ─────────────────────────────────────────────
   Sky War: tên lửa đuổi (thuần). Bay chậm hơn đạn và bẻ lái có giới hạn nên né được
   bằng cách cua gấp lúc nó còn cách chừng 150–200px, hoặc chạy tới khi nó
   hết cfg.missileLife giây và tự biến mất. Mục tiêu tàng hình thì mất dấu, tên lửa bay thẳng.
   Có núi chắn giữa đường thì lượn vòng qua mép núi. Nấp sau núi vì vậy chỉ câu giờ, không chặn được hẳn.
───────────────────────────────────────────── */
export const MISSILE_SPEED = 340;  // px/s
export const MISSILE_R = 6;
const TURN = 2.4;                  // rad/s
const TURN_AVOID = 4.2;            // rad/s khi đang lượn tránh núi
const LOOK = 240;                  // nhìn trước bao xa để tránh núi
const LOCK_CONE = 0.8;             // rad lệch tối đa so với hướng mũi
const LOCK_RANGE = 800;

const diff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Chọn mục tiêu gần hướng mũi nhất. list: [[key, {x, y}]] → key hoặc null */
export function pickLock(p, list) {
  let best = null, score = LOCK_CONE;
  for (const [key, d] of list) {
    if (Math.hypot(d.x - p.x, d.y - p.y) > LOCK_RANGE) continue;
    const off = Math.abs(diff(p.a, Math.atan2(d.y - p.y, d.x - p.x)));
    if (off < score) { score = off; best = key; }
  }
  return best;
}

const SWITCH_RANGE = 450;
const SWITCH_CONE = 1.3;           // chỉ đổi sang kẻ ở phía trước tên lửa
const SWITCH_RATIO = 0.7;          // phải gần hơn hẳn (dưới 70% khoảng cách) mới đổi, tránh đổi qua đổi lại

/** Đang bay mà gặp kẻ khác gần hơn (hoặc mất dấu mục tiêu cũ) → key mới, không thì null.
 *  cur = vị trí mục tiêu đang bám, null nếu đã mất dấu. */
export function closerTarget(m, cur, list) {
  let near = Math.min(SWITCH_RANGE, cur ? Math.hypot(cur.x - m.x, cur.y - m.y) * SWITCH_RATIO : Infinity);
  let key = null;
  for (const [k, d] of list) {
    const dist = Math.hypot(d.x - m.x, d.y - m.y);
    if (k === m.tg || dist >= near || Math.abs(diff(m.a, Math.atan2(d.y - m.y, d.x - m.x))) > SWITCH_CONE) continue;
    near = dist;
    key = k;
  }
  return key;
}

/** Đi theo hướng a trong len px có thông không. blocked(x, y): chỗ đó có núi hoặc ngoài bản đồ */
function clear(m, a, len, blocked) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let d = 12; d < len; d += 12) if (blocked(m.x + c * d, m.y + s * d)) return false;
  return true;
}

/** Hướng nên bay: thẳng tới mục tiêu, bị núi chắn thì hướng thông gần nhất. Giữ một phía (m.side) cho tới khi qua núi */
function heading(m, target, blocked) {
  const want = Math.atan2(target.y - m.y, target.x - m.x);
  const len = Math.min(LOOK, Math.hypot(target.x - m.x, target.y - m.y) - 24);
  if (clear(m, want, len, blocked)) { m.side = 0; return want; }
  for (let off = 0.12; off < 2.2; off += 0.12) {
    // lần đầu gặp núi: thử trước phía mà mũi tên lửa đang lệch sang
    const first = m.side || (diff(want, m.a) < 0 ? -1 : 1);
    for (const side of m.side ? [first] : [first, -first]) {
      if (clear(m, want + side * off, len, blocked)) { m.side = side; return want + side * off; }
    }
  }
  m.side = 0;
  return want;
}

/** Bẻ lái về phía mục tiêu trong dt giây, vòng qua núi (target null = bay thẳng) */
export function steerMissile(m, target, dt, blocked = () => false) {
  if (!target) return;
  const d = diff(m.a, heading(m, target, blocked));
  m.a += Math.sign(d) * Math.min(Math.abs(d), (m.side ? TURN_AVOID : TURN) * dt);
}

/** Phát bắn tới trễ `age` giây: bay bù từng bước nhỏ cho khớp quỹ đạo cong */
export function catchUp(m, target, age, blocked) {
  for (let left = age; left > 0; left -= 1 / 60) {
    const dt = Math.min(left, 1 / 60);
    steerMissile(m, target, dt, blocked);
    m.x += Math.cos(m.a) * m.v * dt;
    m.y += Math.sin(m.a) * m.v * dt;
  }
}
