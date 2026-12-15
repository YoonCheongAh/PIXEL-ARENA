// node tests/tienLen.test.mjs
import assert from "node:assert/strict";
import { classify, beats, instantWin, deal, play, pass, timeout, checkPlay, NAM, BAC, rankOf } from "../src/TienLen/tienLenRules.js";
const R = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"], S = { s: 0, c: 1, d: 2, h: 3 };
const C = str => str.split(" ").filter(Boolean).map(t => R.indexOf(t.slice(0, -1)) * 4 + S[t.slice(-1)]);
const k = (s, g, o) => classify(C(s), g, o);
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const b = (a, t, g) => beats(k(a, g), k(t, g), g);

// miền Nam
ok(b("3c", "3s", NAM)); ok(b("4s", "3h", NAM)); ok(b("2s", "Ah", NAM)); ok(!b("2s", "2h", NAM));
ok(k("5s 5h", NAM).type === "pair"); ok(b("5s 5h", "5c 5d", NAM)); ok(!b("5c 5d", "5s 5h", NAM));
ok(k("3s 4h 5d", NAM).type === "run"); ok(!k("K s A s 2s".replace("K s", "Ks").replace("A s", "As"), NAM)); ok(!k("3s 4s", NAM));
ok(b("3s 4h 5h", "3h 4s 5d", NAM)); ok(!b("3s 4s 5s 6s", "3h 4h 5h", NAM));
const p3 = "4s 4c 5s 5c 6s 6c", p4 = p3 + " 7s 7c", q = "8s 8c 8d 8h";
ok(k(p3, NAM).type === "pairs"); ok(!k("Ks Kc As Ac 2s 2c", NAM)); ok(!k("4s 4c 5s 5c", NAM));
ok(b(p3, "2h", NAM)); ok(!b(p3, "2h 2s", NAM)); ok(!b(p3, "Ah", NAM)); ok(b(q, "2h", NAM)); ok(b(q, "2h 2d", NAM)); ok(!b(q, "Ah Ad", NAM));
ok(b(q, p3, NAM)); ok(!b(p3, q, NAM)); ok(b(p4, q, NAM)); ok(b(p4, "2h 2d", NAM)); ok(b(p4, p3, NAM)); ok(!b(q, p4, NAM)); ok(b("9s 9c 9d 9h", q, NAM));
ok(!b(q, "3s 3c 3d", NAM));
// miền Bắc
ok(b("5s", "4s", BAC)); ok(!b("5h", "4s", BAC)); ok(b("2s", "Ah", BAC)); ok(b("2h", "2s", BAC)); ok(!b("2s", "2h", BAC));
ok(!k("5s 5h", BAC)); ok(k("5s 5c", BAC)); ok(b("6s 6c", "5s 5c", BAC)); ok(!b("6d 6h", "5s 5c", BAC)); ok(b("2s 2c", "Kd Kh", BAC));
ok(!k("4s 5h 6s", BAC)); ok(b("5s 6s 7s", "4s 5s 6s", BAC)); ok(!b("5h 6h 7h", "4s 5s 6s", BAC)); ok(!k("Qs Ks As 2s", BAC)); ok(!k("As 2s 3s", BAC));
ok(!k(p3, BAC)); ok(b(q, "2h", BAC)); ok(!b(q, "2h 2d", BAC)); ok(b(q + " 5s 5c 5d 5h", "2h 2d", BAC)); ok(!b(q, "Ah", BAC)); ok(b("9s 9c 9d 9h", q, BAC));
const L = { laid: [0], borrow: true };
ok(k("4s 5s", BAC, L).len === 3); ok(k("4s 5s 6s", BAC, L).len === 4); ok(!k("4h 5h", BAC, L)); ok(!k("5s 6s", BAC, L)); ok(!k("4s", BAC, L)); ok(!k("4s 5s", NAM, L));
ok(beats(k("5s 6s 7s", BAC), k("4s 5s", BAC, L), BAC));
// tới trắng
ok(instantWin(C("3s 4h 5s 6s 7s 8s 9s 10s Js Qs Ks As As"), NAM) === "sảnh rồng"); ok(instantWin(C("2s 2c 2d 2h 3s 4s 5s 7h 9h 10s Js Qs Ks"), BAC));
ok(instantWin(C("3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc As"), BAC) === "6 đôi"); ok(!instantWin(C("3s 3c 4s 4c 5s 5c 6s 6c 7s 7h 9s 9h Kc").slice(0, 10).concat(C("9s Jh Kc")), BAC));
ok(instantWin(C("3s 3c 4s 4c 5s 5c 6s 6c 7s 7h 9s Jh Kc"), NAM) === "5 đôi thông"); ok(instantWin(C("3s 3c 4s 6c 6s 8c 8s 9c 9s Jc Js Ac 2s"), BAC));

// ván dựng sẵn
const mk = (region, hands, x = {}) => ({ region, game: 1, phase: "play", order: Object.keys(hands), hands: Object.fromEntries(Object.entries(hands).map(([r, h]) => [r, C(h)])), turn: "a", turnAt: 0, turnN: 1, first: null, ...x });
let t = mk(BAC, { a: "7s 2h", b: "8s 9c", c: "Kd Ad" }, { laid: C("3s") });
play(t, "a", C("7s"), false, 1); ok(t.out.a && t.turn === "b" && t.phase === "play");
pass(t, "b", 2); pass(t, "c", 3); ok(t.turn === "b" && !t.top, "chủ bài đã loại → người kế mở vòng");
play(t, "b", C("8s"), false, 4); pass(t, "c", 5); play(t, "b", C("9c"), false, 6); ok(t.result.winner === "b");
ok(t.result.rows.a.delta === -7 && t.result.rows.c.delta === -4 && t.result.rows.b.delta === 11, JSON.stringify(t.result));
t = mk(BAC, { a: "7s 2s", b: "8s", c: "Kd Ad Qd Jd 9d 8d 7d" }, { played: { c: true } }); play(t, "a", C("7s"), false, 1); play(t, "b", C("8s"), false, 1);
ok(t.result.rows.c.delta === -7 && t.result.rows.a.delta === -7 && t.result.rows.a.last, "thối 2 về bét: trừ bằng người thua nặng nhất"); ok(t.result.rows.b.delta === 14);
t = mk(BAC, { a: "7s 2h", b: "8s 9c" }); play(t, "a", C("7s"), false, 1); ok(t.result.winner === "b");
t = mk(NAM, { a: "7s 2h", b: "8s 9c" }); play(t, "a", C("2h"), false, 1); pass(t, "b", 1); play(t, "a", C("7s"), false, 1); ok(t.result.winner === "a" && t.result.rows.b.delta === -4);
t = mk(NAM, { a: "5s 2h", b: "8s 9c" }); play(t, "a", C("5s"), false, 1); pass(t, "b", 1); play(t, "a", C("2h"), false, 1); ok(t.result.winner === "a", "Nam về bằng 2 được");
// chặt chồng, 4 đôi thông sau khi bỏ lượt
t = mk(NAM, { a: "2s 4h", c: p4 + " Kh", b: q + " Ks" });
play(t, "a", C("2s"), false, 1); pass(t, "c", 1); play(t, "b", C(q), false, 1); ok(t.chop.from === "a" && t.chop.value === 3);
pass(t, "a", 1); ok(t.turn === "c", "c bỏ lượt vẫn được chặt bằng 4 đôi thông"); ok(checkPlay(t, "c", C("Kh")).error);
play(t, "c", C(p4), false, 1); pass(t, "b", 1); ok(t.turn === "c" && !t.top && t.gain.b === -3 && t.gain.c === 3 && !t.gain.a, JSON.stringify(t));
play(t, "c", C("Kh"), false, 1); ok(t.result.rows.c.delta === 5 && t.result.rows.b.delta === -4 && t.result.rows.a.delta === -1, JSON.stringify(t.result));
// mô phỏng ngẫu nhiên: luôn kết thúc, tổng điểm = 0, không mất lá
const stats = {};
for (let g = 0; g < 6000; g++) {
  const region = g % 2 ? NAM : BAC, roles = ["a", "b", "c", "d"].slice(0, 2 + g % 3);
  let x = deal({ region, roles, game: 1, winner: g % 5 ? null : "a" }, 0), m = 0;
  ok(x.phase === "end" || region === NAM || x.laid.length === 4);
  const trim = o => JSON.parse(JSON.stringify(o, (_, v) => (v === null || (typeof v === "object" && !Object.keys(v).length) ? undefined : v))); // giống Firebase
  while (x.phase === "play") {
    ok(++m < 400, "không kết thúc"); x = trim(x);
    const hand = x.hands[x.turn], role = x.turn; ok(hand?.length && !x.out?.[role]);
    const groups = [];
    for (let i = 0; i < hand.length; i++) { groups.push([hand[i]]); for (let j = i + 1; j <= hand.length; j++) groups.push(hand.slice(i, j)); }
    for (let s = 0; s < 4; s++) { const f = hand.filter(c => c % 4 === s); for (let i = 0; i < f.length; i++) for (let j = i + 2; j <= f.length; j++) groups.push(f.slice(i, j)); }
    const opts = groups.flatMap(c => [[c, false], [c, true]]).filter(([c, w]) => checkPlay(x, role, c, w).combo);
    let r;
    if (opts.length && (!x.top || Math.random() < .8)) { const o = opts[Math.floor(Math.random() * opts.length)]; if (o[1]) stats.borrow = (stats.borrow || 0) + 1; r = play(x, role, o[0], o[1], m); }
    else r = Math.random() < .5 && x.top ? pass(x, role, m) : timeout(x, x.turnN, m);
    ok(r); if (r.out && !x._o) { x._o = 1; stats.thoi = (stats.thoi || 0) + 1; }
  }
  ok(Object.values(x.result.rows).reduce((a, r) => a + r.delta, 0) === 0, "tổng điểm khác 0"); if (x.result.instant) stats[x.result.instant] = (stats[x.result.instant] || 0) + 1;
  if (region === BAC && !x.result.instant) ok(!Object.values(x.hands).flat().some(c => rankOf(c) === 0));
}
console.log("ok", n, "phép thử", stats);
