import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { ref, set, update, get, remove, runTransaction, serverTimestamp, query, orderByChild, limitToLast } from "firebase/database";
import { readFileSync } from "fs";

const env = await initializeTestEnvironment({
  projectId: "demo-wordchain",
  database: { rules: readFileSync(new URL("../database.rules.json", import.meta.url), "utf8"), host: "127.0.0.1", port: 9000 },
});
const A = env.authenticatedContext("uidA").database();
const B = env.authenticatedContext("uidB").database();
const C = env.authenticatedContext("uidC").database();
const anon = env.unauthenticatedContext().database();
let pass = 0, fail = 0;
async function t(name, p, expectOk) {
  try { await (expectOk ? assertSucceeds(p) : assertFails(p)); pass++; console.log("  ok  ", name); }
  catch (e) { fail++; console.log("  FAIL", name, e.message); }
}
const R = "ABC234";
// Tạo phòng (roomService.createRoom)
await t("A tạo phòng", set(ref(A, `rooms/${R}`), { status: "waiting", members: { uidA: true }, players: { player1: { name: "A", lives: 3, online: true } }, game: null, createdAt: 1 }), true);
await t("Chưa đăng nhập không đọc được", get(ref(anon, `rooms/${R}`)), false);
await t("Người lạ đọc được phòng (để join)", get(ref(C, `rooms/${R}`)), true);
await t("Người lạ ghi đè cả phòng", set(ref(C, `rooms/${R}`), { status: "waiting", members: { uidC: true } }), false);
await t("Tạo phòng thiếu members", set(ref(C, `rooms/XYZ234`), { status: "waiting" }), false);
await t("Mã phòng sai định dạng", set(ref(C, `rooms/hack`), { members: { uidC: true } }), false);
// B join (roomService.joinRoom)
await t("B vào phòng", update(ref(B, `rooms/${R}`), { "members/uidB": true, "players/player2/name": "B", "players/player2/lives": 3, "players/player2/online": true, status: "ready" }), true);
await t("B ghi game state", update(ref(B, `rooms/${R}`), { status: "playing", "game/turn": "player1", "players/player1/lives": 2 }), true);
await t("B transaction cả phòng", runTransaction(ref(B, `rooms/${R}`), r => { if (r) r.game.turn = "player2"; return r; }), true);
await t("Members còn nguyên sau transaction", get(ref(A, `rooms/${R}/members`)).then(s => { if (!s.val()?.uidA || !s.val()?.uidB) throw new Error("mất members"); }), true);
// C tấn công
await t("Người lạ sửa máu", set(ref(C, `rooms/${R}/players/player1/lives`), 99), false);
await t("Người lạ sửa game", set(ref(C, `rooms/${R}/game/turn`), "x"), false);
await t("Người lạ chiếm slot có sẵn", update(ref(C, `rooms/${R}`), { "members/uidC": true, "players/player1/name": "C" }), false);
await t("Người lạ thêm member hộ người khác", set(ref(C, `rooms/${R}/members/uidX`), true), false);
await t("Người lạ join kèm sửa game", update(ref(C, `rooms/${R}`), { "members/uidC": true, "players/player3/name": "C", "game/turn": "x" }), false);
await t("Người lạ đổi status sang playing", update(ref(C, `rooms/${R}`), { "members/uidC": true, "players/player3/name": "C", status: "playing" }), false);
await t("Người lạ xoá phòng", remove(ref(C, `rooms/${R}`)), false);
await t("Người lạ ghi vào gốc rooms", set(ref(C, `rooms`), null), false);
// Caro join kiểu object
await set(ref(A, `rooms/CAR234`), { status: "waiting", gameType: "caro", members: { uidA: true }, players: { player1: { name: "A" } } });
await t("Caro: B vào phòng", update(ref(B, `rooms/CAR234`), { "members/uidB": true, "players/player2": { name: "B", score: 0, online: true }, status: "ready" }), true);
// Phòng đã giải tán
await set(ref(A, `rooms/DIS234`), { status: "dissolved", members: { uidA: true }, players: { player1: { name: "A" } } });
await t("Không vào được phòng đã giải tán", update(ref(C, `rooms/DIS234`), { "members/uidC": true, "players/player2/name": "C" }), false);
await t("Member xoá phòng", remove(ref(A, `rooms/DIS234`)), true);
// users
await t("Ghi hồ sơ của mình", set(ref(A, `users/uidA`), { name: "Tâm", avatar: "" }), true);
await t("Ghi hồ sơ người khác", set(ref(C, `users/uidA`), { name: "hacked" }), false);
await t("Tên quá dài", set(ref(A, `users/uidA/name`), "x".repeat(41)), false);
await t("Ghi path lạ ở gốc", set(ref(A, `admin`), true), false);
// leaderboards (Neon Hop)
const LB = "leaderboards/neonhop";
const entry = (score, extra = {}) => ({ name: "A", score, at: serverTimestamp(), ...extra });
await t("LB: ghi điểm của mình", set(ref(A, `${LB}/uidA`), entry(12)), true);
await t("LB: ghi điểm tuần", set(ref(A, `leaderboards/neonhop-2026w50/uidA`), entry(12)), true);
await t("LB: điểm cao hơn được ghi đè", set(ref(A, `${LB}/uidA`), entry(20)), true);
await t("LB: điểm thấp hơn bị từ chối", set(ref(A, `${LB}/uidA`), entry(5)), false);
await t("LB: điểm bằng bị từ chối", set(ref(A, `${LB}/uidA`), entry(20)), false);
await t("LB: ghi hộ người khác", set(ref(C, `${LB}/uidA`), entry(999)), false);
await t("LB: điểm quá lớn", set(ref(B, `${LB}/uidB`), entry(10000)), false);
await t("LB: điểm lẻ", set(ref(B, `${LB}/uidB`), entry(3.5)), false);
await t("LB: thời gian giả", set(ref(B, `${LB}/uidB`), { name: "B", score: 3, at: 1 }), false);
await t("LB: field lạ", set(ref(B, `${LB}/uidB`), entry(3, { hacked: true })), false);
await t("LB: tên bảng lạ", set(ref(B, `leaderboards/other/uidB`), entry(3)), false);
await t("LB: chưa đăng nhập không đọc", get(ref(anon, LB)), false);
await t("LB: đọc top theo score", get(query(ref(B, LB), orderByChild("score"), limitToLast(50))), true);
// Sky War (skyWarService)
const SW = "SKY234";
await t("SW: A tạo phòng", set(ref(A, `rooms/${SW}`), { status: "waiting", gameType: "skywar", members: { uidA: true }, players: { player1: { name: "A", avatar: "", online: true, uid: "uidA" } }, createdAt: 1 }), true);
await t("SW: B vào ghế trống", update(ref(B, `rooms/${SW}`), { "members/uidB": true, "players/player2": { name: "B", avatar: "", online: true, uid: "uidB" }, status: "ready" }), true);
await t("SW: C chiếm ghế đã có người", update(ref(C, `rooms/${SW}`), { "members/uidC": true, "players/player2": { name: "C", avatar: "", online: true, uid: "uidC" }, status: "ready" }), false);
await t("SW: C vào ghế 3", update(ref(C, `rooms/${SW}`), { "members/uidC": true, "players/player3": { name: "C", avatar: "", online: true, uid: "uidC" }, status: "ready" }), true);
await t("SW: A bắt đầu trận", update(ref(A, `rooms/${SW}`), { status: "playing", sky: { round: 1, phase: "fight", startAt: 1, seed: 1, alive: { player1: true, player2: true, player3: true }, wins: { player1: 0, player2: 0, player3: 0 } } }), true);
await t("SW: B gửi vị trí", set(ref(B, `rooms/${SW}/skylive/player2`), { x: 1, y: 2, hp: 90, rd: 1 }), true);
await t("SW: B transaction /sky", runTransaction(ref(B, `rooms/${SW}/sky`), sky => { if (sky) sky.alive.player2 = false; return sky; }), true);
await t("SW: C nhặt vật phẩm", runTransaction(ref(C, `rooms/${SW}/sky/taken/i0`), cur => (cur ? undefined : "player3")), true);
await t("SW: người lạ ghi skylive", set(ref(env.authenticatedContext("uidD").database(), `rooms/${SW}/skylive/player4`), { x: 1 }), false);
await t("SW: chủ phòng đổi chỉ số", set(ref(A, `rooms/${SW}/skycfg/fireRate`), 3), true);
await t("SW: người lạ đổi chỉ số", set(ref(env.authenticatedContext("uidD").database(), `rooms/${SW}/skycfg/bulletDmg`), 999), false);
await t("SW: B rời phòng (xoá ghế)", remove(ref(B, `rooms/${SW}/players/player2`)), true);
console.log(`\n${pass} pass, ${fail} fail`);
await env.cleanup();
process.exit(fail ? 1 : 0);
