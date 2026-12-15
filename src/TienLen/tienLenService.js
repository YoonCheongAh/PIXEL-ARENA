/* ─────────────────────────────────────────────
   Tiến lên: phòng chơi (Firebase RTDB)
     rooms/{id}/tlregion  — "nam" | "bac", chủ phòng đổi trong phòng chờ
     rooms/{id}/tl        — ván đang chơi, xem tienLenRules.js
     rooms/{id}/tlscores  — điểm cộng dồn theo uid (đổi ghế không lẫn điểm)
     rooms/{id}/tlwinner  — uid người nhất ván trước, đi trước ván sau
   Mọi nước đi chạy trong transaction nên bấm trùng / hết giờ cùng lúc không bị tính hai lần.
───────────────────────────────────────────── */
import { ref, set, get, update, remove, onDisconnect } from "firebase/database";
import { db, requireUid, serverNow } from "../firebase";
import { roomTx, onlineSlots } from "../roomService";
import { SLOTS, NAM, BAC, AWAY_MS, TURN_MS, deal, play, pass, timeout } from "./tienLenRules";

export const GAME_TYPE = "tienlen";
const roomRef = (id, sub = "") => ref(db, `rooms/${id}${sub ? `/${sub}` : ""}`);

function genRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export async function createRoom(name, avatar, region) {
  const uid = requireUid();
  const roomId = genRoomId();
  await set(roomRef(roomId), {
    status: "waiting",
    gameType: GAME_TYPE,
    members: { [uid]: true },
    players: { player1: { name, avatar, online: true, uid } },
    tlregion: region === BAC ? BAC : NAM,
    createdAt: Date.now(),
  });
  return { roomId, role: "player1" };
}

/** Người ngoài chỉ được tạo một ghế trống (rules). Trùng ghế thì thử ghế kế tiếp.
 *  Người đã có ghế (vd. vừa F5) thì vào lại được cả khi ván đang chạy. */
export async function joinRoom(roomId, name, avatar) {
  const uid = requireUid();
  for (let attempt = 0; attempt < SLOTS.length; attempt++) {
    const snap = await get(roomRef(roomId));
    if (!snap.exists()) throw new Error("Phòng không tồn tại. Kiểm tra lại mã phòng.");
    const room = snap.val();
    if (room.gameType !== GAME_TYPE) throw new Error("Mã này là phòng của game khác.");
    const players = room.players || {};
    const mine = room.members?.[uid] && SLOTS.find(r => players[r]?.uid === uid);
    if (mine) return mine;
    if (room.status === "playing") throw new Error("Ván đang chơi. Đợi chủ phòng về phòng chờ rồi vào lại.");
    const slot = SLOTS.find(r => !players[r]);
    if (!slot) throw new Error("Phòng đã đầy (4/4).");
    try {
      await update(roomRef(roomId), {
        ...(room.members?.[uid] ? null : { [`members/${uid}`]: true }),
        [`players/${slot}`]: { name, avatar, online: true, uid },
        status: "ready",
      });
      return slot;
    } catch { /* ghế vừa bị người khác lấy */ }
  }
  throw new Error("Không vào được phòng. Thử lại nhé.");
}

/** Có mạng (lại) → báo có mặt. Ghế đã bị dọn thì thôi, để không tạo ra ghế ma. */
export async function markOnline(roomId, role) {
  try {
    const seat = roomRef(roomId, `players/${role}`);
    if (!(await get(seat)).exists()) return;
    await onDisconnect(roomRef(roomId, `players/${role}/online`)).set(false);
    await update(seat, { online: true });
  } catch { /* mất mạng lại → lần nối sau sẽ báo */ }
}

export const setRegion = (roomId, region) => set(roomRef(roomId, "tlregion"), region).catch(() => {});

/** Ghi tl; ván vừa xong thì cộng điểm luôn trong cùng transaction */
function record(room, tl) {
  if (tl.phase !== "end") return { tl };
  const scores = { ...room.tlscores };
  for (const [r, row] of Object.entries(tl.result.rows)) {
    const uid = room.players?.[r]?.uid;
    if (uid) scores[uid] = (scores[uid] ?? 0) + row.delta;
  }
  return { tl, tlscores: scores, tlwinner: room.players?.[tl.result.winner]?.uid ?? null };
}

/** Chia ván mới. game = số ván đang thấy, để hai người bấm cùng lúc chỉ chia một lần */
export function startGame(roomId, game) {
  return roomTx(roomId, (room, commit) => {
    if ((room.tl?.game ?? 0) !== game || room.tl?.phase === "play") return;
    const roles = onlineSlots(room.players);
    if (roles.length < 2) return;
    const tl = deal({
      region: room.tlregion === BAC ? BAC : NAM, roles, game: game + 1,
      winner: roles.find(r => room.players[r].uid === room.tlwinner),
    }, serverNow());
    commit({ status: "playing", ...record(room, tl) });
  });
}

function move(roomId, fn) {
  return roomTx(roomId, (room, commit) => {
    if (!room.tl) return;
    const names = Object.fromEntries(SLOTS.map(r => [r, room.players?.[r]?.name ?? "?"]));
    const tl = fn(room.tl, names, room);
    if (tl) commit(record(room, tl));
  });
}

export const playCards = (roomId, role, cards, borrow) => move(roomId, (tl, names) => play(tl, role, cards, borrow, serverNow(), names));
export const passTurn = (roomId, role) => move(roomId, tl => pass(tl, role, serverNow()));

export const turnLimit = (players, role) => (players?.[role]?.online === false ? AWAY_MS : TURN_MS);

/** Máy nào thấy hết giờ cũng gọi được; turnN đảm bảo mỗi lượt chỉ xử lý một lần */
export const timeoutTurn = (roomId, turnN) => move(roomId, (tl, names, room) => {
  if (serverNow() < tl.turnAt + turnLimit(room.players, tl.turn) - 200) return undefined;
  return timeout(tl, turnN, serverNow(), names);
});

/** Về phòng chờ: cho người mới vào, dọn ghế người đã thoát. Điểm vẫn giữ. */
export function backToLobby(roomId) {
  return roomTx(roomId, (room, commit) => {
    if (room.tl?.phase === "play") return;
    const gone = SLOTS.filter(r => room.players?.[r]?.online === false);
    commit({ status: "ready", tl: null, ...Object.fromEntries(gone.map(r => [`players/${r}`, null])) });
  });
}

/** Phòng chờ → nhả ghế; đang chơi → đánh dấu vắng, máy khác tự bỏ lượt giúp */
export async function leaveRoom(roomId, role, status) {
  try {
    await onDisconnect(roomRef(roomId, `players/${role}/online`)).cancel();
    if (status === "playing") await update(roomRef(roomId, `players/${role}`), { online: false });
    else await remove(roomRef(roomId, `players/${role}`));
  } catch { /* tab đang đóng */ }
}
