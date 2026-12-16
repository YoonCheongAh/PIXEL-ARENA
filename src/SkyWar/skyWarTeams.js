/* ─────────────────────────────────────────────
   Sky War: máy bay của từng người và chia phe (thuần, không Firebase, không React)

   players/{role}.ship — máy bay người đó chọn, số 0..11 (cột = màu, hàng = kiểu)
   players/{role}.team — "left" | "right", chỉ dùng khi cfg.mode = "team"
   cfg.colorL, colorR  — màu của mỗi phe (0..3), luôn khác nhau
   sky.ships           — { role: ship } chốt lúc tạo ván
   sky.spawns          — { role: góc 0..3 } bốc ngẫu nhiên mỗi ván, chỉ dùng khi đấu đơn
   sky.teams           — { role: team } chép lúc tạo ván; không có = đấu đơn

   "Bên" (side) là đơn vị tính thắng thua: phe khi chia phe, chính người chơi khi đấu đơn.
   sky.wins, sky.roundWinner, sky.matchWinner đều ghi theo bên.
───────────────────────────────────────────── */

export const SLOTS = ["player1", "player2", "player3", "player4"];

/* ── Máy bay: 4 màu × 3 kiểu, đúng thứ tự trong bộ sprite (cột = màu, hàng = kiểu) ── */
const PALETTE = [
  { body: "#2cc5f6", dark: "#11a5d4", light: "#b5ebff", label: "Xanh dương" },
  { body: "#fc683b", dark: "#de4b1e", light: "#ffc2ad", label: "Đỏ" },
  { body: "#b6d53c", dark: "#92b115", light: "#e4f5a0", label: "Xanh lá" },
  { body: "#ffbd20", dark: "#e2a106", light: "#ffe3a0", label: "Vàng" },
];
const LOOKS = Array.from({ length: 12 }, (_, ship) => ({ ...PALETTE[ship % 4], ship, kind: Math.floor(ship / 4) + 1 }));
/** Thứ tự trong bảng chọn: gom theo màu */
export const SHIP_ORDER = [1, 5, 9, 0, 4, 8, 2, 6, 10, 3, 7, 11];
const DEFAULT_SHIP = { player1: 1, player2: 0, player3: 2, player4: 3 };

const validShip = n => Number.isInteger(n) && n >= 0 && n < LOOKS.length;
export const COLOR_IDS = [1, 0, 2, 3];
export const colorOf = c => PALETTE[c];
/** Màu + sprite của một máy bay: { body, dark, light, label, ship, kind } */
export const lookOfShip = ship => LOOKS[ship];

/* ── Thế mạnh của 3 kiểu, theo ngoại hình: hệ số nhân với chỉ số trận. ammo bù cho sát thương mỗi viên ── */
export const KINDS = [
  { name: "Hạng nặng", note: "Thân to, nhiều nòng pháo: lì đòn, đạn đau, bay chậm", hp: 1.2, speed: 0.85, fireRate: 0.75, bulletDmg: 1.3, ammo: 0.8 },
  { name: "Cân bằng", note: "Tiêm kích cổ điển: không yếu điểm, dễ làm quen", hp: 1, speed: 1, fireRate: 1, bulletDmg: 1, ammo: 1 },
  { name: "Cơ động", note: "Nhỏ, nhẹ: bay nhanh, bắn nhanh, máu ít", hp: 0.85, speed: 1.2, fireRate: 1.4, bulletDmg: 0.75, ammo: 1.3 },
];
export const kindOf = ship => KINDS[Math.floor(ship / 4)];
export const shipName = ship => `${LOOKS[ship].label}, ${kindOf(ship).name.toLowerCase()}`;
/** Chỉ số trận áp cho một máy bay. cfg.classes = false → mọi kiểu như nhau */
export function shipCfg(cfg, ship) {
  if (cfg.classes === false) return cfg;
  const k = kindOf(ship);
  const int = v => Math.max(1, Math.round(v));
  return {
    ...cfg, hp: int(cfg.hp * k.hp), speed: int(cfg.speed * k.speed), fireRate: cfg.fireRate * k.fireRate, bulletDmg: int(cfg.bulletDmg * k.bulletDmg),
    ammoStart: cfg.ammoStart && int(cfg.ammoStart * k.ammo), ammoPick: int(cfg.ammoPick * k.ammo),
  };
}
/** Các máy bay một người được chọn: cả 12 khi đấu đơn, 3 kiểu của màu phe khi chia phe */
export const shipChoices = (players, role, cfg) => (cfg?.mode === "team"
  ? [0, 1, 2].map(k => teamColor(cfg, teamOf(players, role)) + 4 * k) : SHIP_ORDER);

const sameColor = (a, b) => a % 4 === b % 4;
/** Hai người không được cùng dùng: đấu đơn thì trùng màu là không được, chia phe thì chỉ cấm trùng đúng chiếc */
export const shipsClash = (cfg, a, b) => (cfg?.mode === "team" ? a === b : sameColor(a, b));

/** Máy bay thực tế của mọi người: { role: ship }. Đấu đơn mỗi người một màu; chia phe cùng màu phe, khác kiểu.
 *  Lấy chiếc đã chọn; vướng người ghế trước thì giữ kiểu và đổi sang màu còn trống (chia phe: đổi kiểu). */
export function assignShips(players, cfg) {
  const out = {};
  for (const r of SLOTS) {
    if (!players?.[r]) continue;
    const list = shipChoices(players, r, cfg);
    const want = validShip(players[r].ship) ? players[r].ship : DEFAULT_SHIP[r];
    const row = Math.floor(want / 4);
    const first = cfg?.mode === "team" ? list[row] : want;
    const spare = cfg?.mode === "team" ? list : [DEFAULT_SHIP[r] % 4, ...COLOR_IDS].map(c => c + 4 * row);
    const taken = Object.values(out);
    out[r] = [first, ...spare].find(n => !taken.some(t => shipsClash(cfg, n, t))) ?? first;
  }
  return out;
}
/** Máy bay của một người trong ván (đã chốt), hoặc chiếc đang chọn ở phòng tập */
export const shipIn = (sky, players, role) => {
  const ship = sky?.ships?.[role] ?? players?.[role]?.ship;
  return validShip(ship) ? ship : DEFAULT_SHIP[role] ?? 1;
};
export const lookIn = (sky, players, role) => LOOKS[shipIn(sky, players, role)];

/** Đổi máy bay. Sửa thẳng players; trả về false nếu chiếc đó (đấu đơn: màu đó) đã có người dùng */
export function takeShip(players, cfg, role, ship) {
  const now = assignShips(players, cfg);
  if (!players[role] || !shipChoices(players, role, cfg).includes(ship)) return false;
  if (Object.keys(now).some(r => r !== role && shipsClash(cfg, now[r], ship))) return false;
  for (const r of Object.keys(now)) players[r].ship = r === role ? ship : now[r]; // chốt luôn để người khác không bị đổi theo
  return true;
}

/* ── Phe ── */
export const TEAM_IDS = ["left", "right"];
export const TEAM_MAX = 3; // mỗi màu chỉ có 3 kiểu máy bay
const teamColor = (cfg, id) => (id === "left" ? cfg?.colorL ?? 1 : cfg?.colorR ?? 0);
/** { name, color, body, dark, light } theo màu phe đang chọn */
export function teamInfo(cfg, id) {
  const color = teamColor(cfg, id);
  return { ...PALETTE[color], color, name: `Phe ${PALETTE[color].label}` };
}

export const onlineRoles = players => SLOTS.filter(r => players?.[r] && players[r].online !== false);

export function teamOf(players, role) {
  const t = players?.[role]?.team;
  return TEAM_IDS.includes(t) ? t : TEAM_IDS[SLOTS.indexOf(role) % 2];
}

/** Phe đang ít người hơn, cho người mới vào */
export function smallerTeam(players) {
  const n = { left: 0, right: 0 };
  for (const r of SLOTS) if (players?.[r]) n[teamOf(players, r)] += 1;
  return n.right < n.left ? "right" : "left";
}

/** Sang phe khác, giữ kiểu máy bay nếu phe mới chưa ai dùng. Sửa thẳng players; false nếu phe đã đủ người */
export function changeTeam(players, cfg, role, team) {
  if (!players[role]) return false;
  const now = assignShips(players, cfg);
  const mates = Object.keys(now).filter(r => r !== role && teamOf(players, r) === team);
  if (mates.length >= TEAM_MAX) return false;
  for (const r of Object.keys(now)) players[r].ship = now[r];
  players[role].team = team;
  const kinds = mates.map(r => Math.floor(now[r] / 4));
  const kind = [Math.floor(now[role] / 4), 0, 1, 2].find(k => !kinds.includes(k));
  players[role].ship = teamColor(cfg, team) + 4 * kind;
  return true;
}

/** Chia ngẫu nhiên, lệch nhau tối đa 1 người → { role: team } */
export function shuffleTeams(roles, rnd = Math.random) {
  const order = roles.map(r => [rnd(), r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const first = rnd() < 0.5 ? 0 : 1;
  return Object.fromEntries(order.map((r, i) => [r, TEAM_IDS[(i + first) % 2]]));
}

/** Vì sao chưa thể bắt đầu, hoặc null nếu đã đủ người */
export function startProblem(players, cfg) {
  const roles = onlineRoles(players);
  if (roles.length < 2) return "Cần ít nhất 2 người, gửi mã phòng cho bạn bè nhé.";
  if (cfg?.mode === "team" && new Set(roles.map(r => teamOf(players, r))).size < 2) return "Mỗi phe cần ít nhất 1 người.";
  return null;
}

/* ── Trong ván ── */
export const sideOf = (sky, role) => sky?.teams?.[role] ?? role;
export const sameTeam = (sky, a, b) => !!sky?.teams && a !== b && !!sky.teams[a] && sky.teams[a] === sky.teams[b];
/** Đồng đội mà đạn và cú đâm không gây sát thương */
export const isAlly = (sky, a, b) => sameTeam(sky, a, b) && !sky.cfg?.friendly;
/** Các bên còn máy bay sống */
export const livingSides = sky => [...new Set(Object.keys(sky.alive || {}).filter(r => sky.alive[r]).map(r => sideOf(sky, r)))];

// Đấu đơn: bốn góc, mũi hướng vào giữa
const CORNERS = [
  { x: 110, y: 130, a: 0 },
  { x: 1170, y: 590, a: Math.PI },
  { x: 110, y: 590, a: 0 },
  { x: 1170, y: 130, a: Math.PI },
];
/** Bốc góc xuất phát cho ván mới, không ai trùng ai → { role: góc } */
export function randomSpawns(roles, rnd = Math.random) {
  const order = CORNERS.map((_, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  return Object.fromEntries(roles.map((r, i) => [r, order[i]]));
}
// Chia phe: mỗi phe một bên màn hình, xếp dọc theo số người
const TEAM_ROWS = { 1: [360], 2: [130, 590], 3: [130, 360, 590] };
export function spawnOf(sky, role) {
  const team = sky?.teams?.[role];
  if (!team) return CORNERS[sky?.spawns?.[role] ?? SLOTS.indexOf(role)] ?? CORNERS[0];
  const mates = SLOTS.filter(r => sky.teams[r] === team);
  const y = (TEAM_ROWS[mates.length] ?? TEAM_ROWS[3])[mates.indexOf(role)] ?? 360;
  return team === "left" ? { x: 110, y, a: 0 } : { x: 1170, y, a: Math.PI };
}

/* ── Kết quả ván (chạy trong transaction, sửa thẳng trên sky) ── */
const DRAW_WINDOW_MS = 2000;

/** Một máy bay bị hạ; còn ≤1 bên thì chốt ván / trận. Trả về undefined nếu không có gì để ghi.
 *  byCrash: chết do đâm nhau. Nếu đối thủ chết cùng cú đâm đã báo trước vài trăm ms
 *  (ván vừa chốt cho bên mình thắng) mà bên mình không còn ai thì sửa lại thành hoà. */
export function applyDeath(sky, role, round, byCrash, now) {
  if (sky.round !== round || !sky.alive?.[role]) return undefined;
  const side = sideOf(sky, role);
  sky.wins = sky.wins || {};
  if (sky.phase !== "fight") {
    if (!byCrash || sky.roundWinner !== side || now - (sky.endAt ?? 0) >= DRAW_WINDOW_MS) return undefined;
    sky.alive[role] = false;
    if (livingSides(sky).includes(side)) return sky; // đồng đội còn sống → vẫn thắng
    sky.wins[side] = Math.max(0, (sky.wins[side] ?? 0) - 1);
    sky.phase = "roundEnd";
    sky.roundWinner = null;
    sky.matchWinner = null;
    return sky;
  }
  sky.alive[role] = false;
  const living = livingSides(sky);
  if (living.length > 1) return sky;
  const winner = living[0] ?? null;
  if (winner) sky.wins[winner] = (sky.wins[winner] ?? 0) + 1;
  sky.roundWinner = winner;
  sky.endAt = now;
  if (winner && sky.wins[winner] >= (sky.cfg?.wins ?? 5)) {
    sky.phase = "matchEnd";
    sky.matchWinner = winner;
  } else {
    sky.phase = "roundEnd";
  }
  return sky;
}
