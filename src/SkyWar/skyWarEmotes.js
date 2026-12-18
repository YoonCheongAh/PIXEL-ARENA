/* Sky War: biểu cảm nhanh. Gửi kèm trạng thái máy bay: em = số thứ tự (1..), et = lúc bấm (giờ server) */
export const EMOTE_MS = 2200;      // hiện bao lâu
export const EMOTE_GAP_MS = 1200;  // bấm liên tục thì phải cách nhau chừng này
export const EMOTE_COLORS = { Y: "#ffd84f", y: "#e8a92e", k: "#3a2a35", w: "#ffffff", r: "#e0504a", b: "#3fb8ee" };

export const EMOTES = [
  { code: "Digit1", key: "1", name: "Cười", rows: [
    "...YYYYY...",
    ".YYYYYYYYY.",
    ".YYkYYYkYY.",
    "YYkYkYkYkYY",
    "YYYYYYYYYYY",
    "YYkkkkkkkYY",
    "YYkwwwwwkYY",
    "YYkrrrrrkYY",
    ".YYkrrrkYy.",
    ".yYYkkkYYy.",
    "...yyyyy...",
  ] },
  { code: "Digit2", key: "2", name: "Khóc", rows: [
    "...YYYYY...",
    ".YYYYYYYYY.",
    ".YYkYYYkYY.",
    "YYkYYYYYkYY",
    "YYkkYYYkkYY",
    "YYbbYYYbbYY",
    "YYbbkkkbbYY",
    "YYbkrrrkbYY",
    ".YbkrrrkbY.",
    ".ybbYYYbby.",
    "...yyyyy...",
  ] },
  { code: "Digit3", key: "3", name: "Trêu", rows: [
    "...YYYYY...",
    ".YYYYYYYYY.",
    ".YkkYYYYYY.",
    "YYkkYYYYYYY",
    "YYkkYYkkkYY",
    "YYYYYYYYYYY",
    "YkYYYYYYYkY",
    "YYkkkkkkkYY",
    ".YYYYrrrYy.",
    ".yYYYrrrYy.",
    "...yyyry...",
  ] },
];
export const EMOTE_KEYS = Object.fromEntries(EMOTES.map((e, i) => [e.code, i + 1]));

/** Biểu cảm còn đang hiện của máy bay p (p.em = { k, t }), hoặc null. Tàng hình thì không hiện. */
export function emoteOf(p, now) {
  if (!p.em?.k || p.st) return null;
  const age = now - p.em.t;
  return age < EMOTE_MS && age > -1000 ? { ...EMOTES[p.em.k - 1], age: Math.max(0, age) } : null;
}
