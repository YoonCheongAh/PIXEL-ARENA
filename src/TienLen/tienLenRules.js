/* ─────────────────────────────────────────────
   Tiến lên: luật miền Nam và miền Bắc. Hàm thuần, không đụng Firebase.

   Lá bài là số 0–51 = hạng * 4 + chất
     hạng: 0 = lá 3, 1 = lá 4, … 11 = A, 12 = lá 2
     chất: 0 ♠, 1 ♣, 2 ♦, 3 ♥ (lớn dần)

   Ván (tl): { region, game, phase: "play"|"end", order: [ghế], hands: {ghế: [lá]},
     laid: [lá 3 đã hạ, chỉ miền Bắc], turn, turnAt, turnN, first: lá bắt buộc ở lượt đầu,
     top: { role, cards, borrow }, passed: {ghế}, out: {ghế: thối lá 2}, played: {ghế},
     chop: { from, to, value }, gain: {ghế: điểm chặt trong ván}, msg, result }
   Firebase bỏ mảng/object rỗng nên mọi chỗ đọc đều có giá trị thay thế.
───────────────────────────────────────────── */
export const NAM = "nam";
export const BAC = "bac";
export const SLOTS = ["player1", "player2", "player3", "player4"];
export const TURN_MS = 20000;
export const AWAY_MS = 3000;      // người mất mạng thì chỉ chờ chừng này
export const INSTANT_COST = 26;   // mỗi người trả cho người tới trắng

const TWO = 12;
const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const SUITS = ["♠", "♣", "♦", "♥"];
const SUIT_WORDS = ["bích", "tép", "rô", "cơ"];
export const rankOf = c => c >> 2;
export const suitOf = c => c & 3;
const red = c => suitOf(c) > 1;
export const cardText = c => RANKS[rankOf(c)] + SUITS[suitOf(c)];
export const cardLabel = c => `${RANKS[rankOf(c)]} ${SUIT_WORDS[suitOf(c)]}`;
const asc = (a, b) => a - b;
const twoValue = cards => cards.reduce((n, c) => n + (rankOf(c) === TWO ? (red(c) ? 6 : 3) : 0), 0);

/* ── Nhận dạng bộ bài ── */

/** Trả về { type, len, top, cards } hoặc null nếu không phải bộ hợp lệ.
 *  borrow: miền Bắc, nối thêm lá 3 cùng chất đã hạ trên bàn vào đầu dây. */
export function classify(cards, region, { laid = [], borrow = false } = {}) {
  const cs = [...cards].sort(asc);
  const n = cs.length;
  if (!n) return null;
  const top = cs[n - 1];
  const ranks = cs.map(rankOf);
  const sameSuit = cs.every(c => suitOf(c) === suitOf(top));
  const step = ranks.every((r, i) => i === 0 || r === ranks[i - 1] + 1) && ranks[n - 1] < TWO;

  if (borrow) {
    if (region !== BAC || n < 2 || !sameSuit || !step || ranks[0] !== 1 || !laid.includes(suitOf(top))) return null;
    return { type: "run", len: n + 1, top, cards: cs };
  }
  const sameRank = ranks[0] === ranks[n - 1];
  if (n === 1) return { type: "single", len: 1, top, cards: cs };
  if (sameRank && n === 2) return region === BAC && red(cs[0]) !== red(cs[1]) ? null : { type: "pair", len: 2, top, cards: cs };
  if (sameRank && n === 3) return { type: "triple", len: 3, top, cards: cs };
  if (sameRank && n === 4) return { type: "quad", len: 4, top, cards: cs };
  if (n >= 3 && step && (region === NAM || sameSuit)) return { type: "run", len: n, top, cards: cs };
  if (region === BAC && n === 8 && ranks[0] === ranks[3] && ranks[4] === ranks[7]) return { type: "quad2", len: 8, top, cards: cs };
  if (region === NAM && n >= 6 && n % 2 === 0 && ranks[n - 1] < TWO
    && ranks.every((r, i) => r === ranks[0] + (i >> 1))) return { type: "pairs", len: n / 2, top, cards: cs };
  return null;
}

const isTwos = c => rankOf(c.top) === TWO && (c.type === "single" || c.type === "pair");

/** Bộ a có đè được bộ b không */
export function beats(a, b, region) {
  if (region === NAM) {
    if (a.type === b.type && a.len === b.len) return a.top > b.top;
    if (a.type === "quad") return isTwos(b) || (b.type === "pairs" && b.len === 3);
    if (a.type === "pairs") {
      if (b.type === "pairs") return a.len > b.len;
      return a.len >= 4 ? isTwos(b) || b.type === "quad" : isTwos(b) && b.type === "single";
    }
    return false;
  }
  if (isTwos(b) && a.type === (b.type === "single" ? "quad" : "quad2")) return true;
  if (a.type !== b.type || a.len !== b.len) return false;
  if (a.type === "single") return isTwos(a) ? a.top > b.top : suitOf(a.top) === suitOf(b.top) && a.top > b.top;
  if (a.type === "pair") return isTwos(a) ? a.top > b.top : red(a.top) === red(b.top) && a.top > b.top;
  if (a.type === "run") return suitOf(a.top) === suitOf(b.top) && a.top > b.top;
  return a.top > b.top;
}

/** Tới trắng: trả về tên bộ, hoặc null. Xét trên 13 lá vừa chia. */
export function instantWin(hand, region, firstGame) {
  const count = Array(13).fill(0);
  hand.forEach(c => { count[rankOf(c)]++; });
  if (count.slice(0, TWO).every(n => n > 0)) return "sảnh rồng";
  if (count[TWO] === 4) return "tứ quý 2";
  if (region === NAM && firstGame && count[0] === 4) return "tứ quý 3";
  if (region === NAM) {
    for (let i = 0; i + 5 <= TWO; i++) if (count.slice(i, i + 5).every(n => n >= 2)) return "5 đôi thông";
  }
  if (count.reduce((n, k) => n + (k >> 1), 0) >= 6) return "6 đôi";
  if (region === BAC && hand.every(c => red(c) === red(hand[0]))) return "13 lá cùng màu";
  return null;
}

/** Miền Nam: 4 đôi thông trên tay đè được bài trên bàn → được chặt cả khi đã bỏ lượt */
function hasFourPairs(hand, top) {
  for (let r = 0; r + 4 <= TWO; r++) {
    const cards = [];
    for (let k = r; k < r + 4; k++) cards.push(...hand.filter(c => rankOf(c) === k).sort(asc).slice(-2));
    const combo = cards.length === 8 && classify(cards, NAM);
    if (combo && beats(combo, top, NAM)) return true;
  }
  return false;
}

export const topCombo = tl => (tl.top ? classify(tl.top.cards, tl.region, { laid: (tl.laid || []).map(suitOf), borrow: !!tl.top.borrow }) : null);

/* ── Chia bài ── */
export function deal({ region, roles, game, winner }, now, rnd = Math.random) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const order = [...roles];
  const hands = {};
  order.forEach((r, i) => { hands[r] = deck.slice(i * 13, i * 13 + 13).sort(asc); });
  const lowest = [...order].sort((a, b) => hands[a][0] - hands[b][0])[0];
  const opening = !order.includes(winner);
  const lead = opening ? lowest : winner;
  const tl = {
    region, game, phase: "play", order, hands, turn: lead, turnAt: now, turnN: 1,
    first: opening && region === NAM ? hands[lead][0] : null, msg: null,
  };

  const at = order.indexOf(lead);
  for (const r of [...order.slice(at), ...order.slice(0, at)]) {
    const name = instantWin(hands[r], region, opening);
    if (name) return finish(tl, r, { instant: name }, now);
  }
  if (region === BAC) {
    tl.laid = [0, 1, 2, 3]; // đủ cả bốn lá 3, kể cả lá không chia tới ai khi chơi 2–3 người
    order.forEach(r => { hands[r] = hands[r].filter(c => rankOf(c) !== 0); });
  }
  return tl;
}

/* ── Kết ván ── */
function settleChop(tl) {
  if (!tl.chop) return;
  const { from, to, value } = tl.chop;
  tl.gain = { ...tl.gain, [from]: (tl.gain?.[from] ?? 0) - value, [to]: (tl.gain?.[to] ?? 0) + value };
  tl.chop = null;
}

function finish(tl, winner, extra, now) {
  settleChop(tl);
  const rows = {};
  let pot = 0, worst = 0;
  // người bị loại vì thối 2 tính sau cùng: về bét nên trừ ít nhất bằng người thua nặng nhất
  const losers = tl.order.filter(r => r !== winner).sort((a, b) => !!tl.out?.[a] - !!tl.out?.[b]);
  for (const r of losers) {
    const hand = tl.hands[r] || [];
    const idle = !extra?.instant && !tl.played?.[r];
    const rotten = extra?.instant ? 0 : twoValue(hand);
    const own = extra?.instant ? INSTANT_COST : hand.length * (idle ? 2 : 1) + rotten;
    const last = !!tl.out?.[r];
    const cost = last ? Math.max(own, worst) : own;
    worst = Math.max(worst, cost);
    pot += cost;
    rows[r] = { left: hand.length, idle, rotten, last, chop: tl.gain?.[r] ?? 0, delta: (tl.gain?.[r] ?? 0) - cost };
  }
  rows[winner] = { left: 0, idle: false, rotten: 0, last: false, chop: tl.gain?.[winner] ?? 0, delta: (tl.gain?.[winner] ?? 0) + pot };
  tl.phase = "end";
  tl.turn = null;
  tl.endAt = now;
  tl.result = { winner, rows, instant: extra?.instant ?? null };
  return tl;
}

/* ── Lượt đi ── */
const inPlay = tl => tl.order.filter(r => !tl.out?.[r]);

function advance(tl, from, now) {
  tl.turnAt = now;
  tl.turnN += 1;
  const { order } = tl;
  const top = topCombo(tl);
  const start = order.indexOf(from);
  for (let i = 1; i <= order.length; i++) {
    const r = order[(start + i) % order.length];
    if (r === tl.top.role) break;
    if (tl.out?.[r]) continue;
    if (!tl.passed?.[r] || (tl.region === NAM && hasFourPairs(tl.hands[r] || [], top))) { tl.turn = r; return tl; }
  }
  // hết vòng: người đánh cuối mở vòng mới (nếu đã bị loại vì thối thì người kế tiếp)
  settleChop(tl);
  const owner = order.indexOf(tl.top.role);
  tl.top = null;
  tl.passed = null;
  for (let i = 0; i < order.length; i++) {
    const r = order[(owner + i) % order.length];
    if (!tl.out?.[r]) { tl.turn = r; break; }
  }
  return tl;
}

/** Kiểm tra một nước đánh. Trả về { combo } hoặc { error } để hiện cho người chơi. */
export function checkPlay(tl, role, cards, borrow = false) {
  const hand = tl.hands?.[role] || [];
  if (tl.phase !== "play" || tl.turn !== role) return { error: "Chưa tới lượt bạn" };
  if (!cards.length) return { error: "Chọn bài để đánh" };
  if (new Set(cards).size !== cards.length || !cards.every(c => hand.includes(c))) return { error: "Bài không hợp lệ" };
  const combo = classify(cards, tl.region, { laid: (tl.laid || []).map(suitOf), borrow });
  if (!combo) {
    const mixed = tl.region === BAC && classify(cards, NAM);
    if (mixed?.type === "pair") return { error: "Miền Bắc: đôi phải cùng màu" };
    if (mixed?.type === "run") return { error: "Miền Bắc: dây phải cùng chất" };
    return { error: "Không thành bộ" };
  }
  const top = topCombo(tl);
  if (!top) {
    if (combo.type === "quad2") return { error: "Hai tứ quý chỉ dùng để chặt đôi 2" };
    if (tl.first != null && !cards.includes(tl.first)) return { error: `Lượt đầu phải có ${cardText(tl.first)}` };
    return { combo };
  }
  if (tl.passed?.[role] && !(combo.type === "pairs" && combo.len >= 4)) return { error: "Đã bỏ lượt, chỉ còn được chặt bằng 4 đôi thông" };
  if (!beats(combo, top, tl.region)) {
    if (combo.type !== top.type || combo.len !== top.len) return { error: "Khác loại với bài trên bàn" };
    if (tl.region === BAC && combo.top > top.top) return { error: combo.type === "pair" ? "Phải cùng màu với đôi trên bàn" : "Phải cùng chất với bài trên bàn" };
    return { error: "Chưa đủ lớn" };
  }
  return { combo };
}

/** Đánh bài. Sửa thẳng trên tl; undefined = không hợp lệ */
export function play(tl, role, cards, borrow, now, names = {}) {
  const { combo } = checkPlay(tl, role, cards, borrow);
  if (!combo) return undefined;
  const top = topCombo(tl);
  const name = names[role] ?? role;
  tl.msg = null;

  if (top) {
    const bomb = t => t === "quad" || t === "quad2" || t === "pairs";
    if (bomb(combo.type) && (isTwos(top) || bomb(top.type))) {
      const value = tl.chop?.value ?? twoValue(top.cards); // chặt chồng: người bị chặt cuối chịu hết
      if (value) tl.chop = { from: tl.top.role, to: role, value };
      tl.msg = `${name} chặt ${top.cards.map(cardText).join(" ")} của ${names[tl.top.role] ?? tl.top.role}!`;
    }
  }
  const hand = (tl.hands[role] || []).filter(c => !cards.includes(c));
  tl.hands[role] = hand;
  tl.played = { ...tl.played, [role]: true };
  tl.first = null;
  tl.top = { role, cards: combo.cards, borrow: !!borrow };
  if (!hand.length) return finish(tl, role, null, now);

  // miền Bắc: chỉ còn toàn lá 2 → không về được nữa, thối thua
  if (tl.region === BAC && hand.every(c => rankOf(c) === TWO)) {
    tl.out = { ...tl.out, [role]: true };
    tl.msg = `${name} chỉ còn lá 2: thối, về bét!`;
    const left = inPlay(tl);
    if (left.length === 1) return finish(tl, left[0], null, now);
  }
  return advance(tl, role, now);
}

export function pass(tl, role, now) {
  if (tl.phase !== "play" || tl.turn !== role || !tl.top) return undefined;
  tl.passed = { ...tl.passed, [role]: true };
  tl.msg = null;
  return advance(tl, role, now);
}

/** Hết giờ: có bài trên bàn thì bỏ lượt, đang mở vòng thì đánh lá nhỏ nhất */
export function timeout(tl, turnN, now, names) {
  if (tl.phase !== "play" || tl.turnN !== turnN) return undefined;
  const role = tl.turn;
  if (tl.top) return pass(tl, role, now);
  return play(tl, role, [tl.first ?? tl.hands[role][0]], false, now, names);
}
