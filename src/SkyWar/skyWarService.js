/* ─────────────────────────────────────────────
   Sky War — phòng chơi & đồng bộ (Firebase RTDB)

   rooms/{id}/status, players, members        — như các game khác
   rooms/{id}/sky       — trạng thái ván (tần suất thấp, vào React state):
        { round, phase: "fight"|"roundEnd"|"matchEnd", startAt, endAt, seed,
          alive: {role: true|false}, wins: {role: n}, roundWinner, matchWinner,
          taken: {itemKey: role} }
   rooms/{id}/skylive/{role} — vị trí/máu máy bay, ~15 lần/giây (KHÔNG vào React)
   rooms/{id}/skyshots/{push} — mỗi phát bắn { r, x, y, a, t, rd }
   rooms/{id}/skyfeed/{push}  — dòng sự kiện "A bắn hạ B"

   Không nghe cả node phòng (như listenRoom) vì skylive/skyshots ghi liên tục.
   Máu do CHÍNH máy bị bắn tự trừ (mỗi máy chỉ ghi skylive của mình); kết quả
   ván chốt bằng transaction trên /sky nên không bị tính trùng.
───────────────────────────────────────────── */
import { ref, set, get, update, remove, push, onValue, runTransaction, onDisconnect } from "firebase/database";
import { db, requireUid, serverNow } from "../firebase";
import { SLOTS } from "./skyWarEngine";
import { normCfg, normField, DEFAULT_CFG } from "./skyWarConfig";
import { resolveMap } from "./skyWarMaps";

export const GAME_TYPE = "skywar";
export const MAX_PLAYERS = 4;
export const WINS_TO_MATCH = 5;
export const COUNTDOWN_MS = 3000;
export const ROUND_END_MS = 3500;

function genRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

const roomRef = (id, sub = "") => ref(db, `rooms/${id}${sub ? `/${sub}` : ""}`);

export async function createSkyRoom(name, { avatar = "", cfg = DEFAULT_CFG } = {}) {
  const uid = requireUid();
  const roomId = genRoomId();
  await set(roomRef(roomId), {
    status: "waiting",
    gameType: GAME_TYPE,
    members: { [uid]: true },
    players: { player1: { name, avatar, online: true, uid } },
    skycfg: normCfg(cfg),
    createdAt: Date.now(),
  });
  onDisconnect(roomRef(roomId, "players/player1/online")).set(false);
  return roomId;
}

/** Vào phòng bằng update() nhiều đường dẫn (rules cho người lạ tạo đúng 1 ghế trống).
 *  2 người cùng vào một ghế → người sau bị rules từ chối → thử ghế kế tiếp. */
export async function joinSkyRoom(roomId, name, { avatar = "" } = {}) {
  const uid = requireUid();
  for (let attempt = 0; attempt < 4; attempt++) {
    const snap = await get(roomRef(roomId));
    if (!snap.exists()) throw new Error("Phòng không tồn tại — kiểm tra lại mã phòng.");
    const room = snap.val();
    if (room.gameType !== GAME_TYPE) throw new Error("Mã này là phòng của game khác, không phải Sky War.");
    if (room.status === "dissolved") throw new Error("Phòng đã đóng.");
    if (room.status === "playing") throw new Error("Trận đang diễn ra — chờ hết trận rồi vào lại.");
    const players = room.players || {};
    if (room.members?.[uid]) {
      const mine = Object.keys(players).find(r => players[r]?.uid === uid);
      if (mine) return mine;
    }
    const slot = SLOTS.find(s => !players[s]);
    if (!slot) throw new Error(`Phòng đã đầy (${MAX_PLAYERS}/${MAX_PLAYERS}).`);
    try {
      await update(roomRef(roomId), {
        [`members/${uid}`]: true,
        [`players/${slot}`]: { name, avatar, online: true, uid },
        status: "ready",
      });
      onDisconnect(roomRef(roomId, `players/${slot}/online`)).set(false);
      return slot;
    } catch {
      /* ghế vừa bị người khác lấy → thử lại */
    }
  }
  throw new Error("Không vào được phòng — thử lại.");
}

/** Nghe các phần tần suất thấp của phòng, gộp thành 1 object */
export function listenSkyMeta(roomId, cb) {
  const state = { status: null, players: null, sky: null, skycfg: null, loaded: 0 };
  const parts = ["status", "players", "sky", "skycfg"];
  const offs = parts.map(key => onValue(roomRef(roomId, key), snap => {
    state[key] = snap.val();
    state.loaded |= 1 << parts.indexOf(key);
    if (state.loaded === 15) cb({ ...state, cfg: normCfg(state.skycfg) });
  }));
  return () => offs.forEach(f => f());
}

export function onlineRoles(players) {
  return SLOTS.filter(r => players?.[r] && players[r].online !== false);
}

function freshSky(roles, round, wins, cfg, prevMap) {
  const c = normCfg(cfg);
  return {
    round,
    cfg: c,
    map: resolveMap(c.map, prevMap),
    phase: "fight",
    startAt: serverNow() + COUNTDOWN_MS,
    seed: Math.floor(Math.random() * 1e9),
    alive: Object.fromEntries(roles.map(r => [r, true])),
    wins: wins ?? Object.fromEntries(roles.map(r => [r, 0])),
  };
}

function clearChannels(roomId) {
  return update(roomRef(roomId), { skylive: null, skyshots: null, skyfeed: null });
}

/** Chủ phòng đổi 1 chỉ số trong phòng chờ */
export function setCfgField(roomId, key, value) {
  return set(roomRef(roomId, `skycfg/${key}`), normField(key, value)).catch(() => {});
}
export function setCfgAll(roomId, cfg) {
  return set(roomRef(roomId, "skycfg"), normCfg(cfg)).catch(() => {});
}

export async function startMatch(roomId, players, cfg) {
  const roles = onlineRoles(players);
  if (roles.length < 2) return false;
  await update(roomRef(roomId), {
    status: "playing",
    sky: freshSky(roles, 1, undefined, cfg),
    skylive: null, skyshots: null, skyfeed: null,
  });
  return true;
}

async function skyTx(roomId, fn) {
  try {
    const res = await runTransaction(roomRef(roomId, "sky"), sky => {
      if (sky === null) return null; // chưa có cache → SDK lấy bản server rồi gọi lại
      return fn(sky);
    });
    return res.committed && res.snapshot.exists();
  } catch (e) {
    console.warn("[skywar] tx failed", e);
    return false;
  }
}

/** Đánh dấu một máy bay bị hạ; nếu còn ≤1 máy → chốt ván / trận. */
export function markDead(roomId, role, round) {
  return skyTx(roomId, sky => {
    if (sky.round !== round || sky.phase !== "fight" || !sky.alive?.[role]) return; // huỷ
    sky.alive[role] = false;
    const living = Object.keys(sky.alive).filter(r => sky.alive[r]);
    if (living.length <= 1) {
      const winner = living[0] ?? null;
      sky.wins = sky.wins || {};
      if (winner) sky.wins[winner] = (sky.wins[winner] ?? 0) + 1;
      sky.roundWinner = winner;
      sky.endAt = serverNow();
      if (winner && sky.wins[winner] >= (sky.cfg?.wins ?? WINS_TO_MATCH)) {
        sky.phase = "matchEnd";
        sky.matchWinner = winner;
      } else {
        sky.phase = "roundEnd";
      }
    }
    return sky;
  });
}

/** Sang ván mới — mọi máy cùng gọi, transaction + số ván đảm bảo chỉ chạy 1 lần */
export async function nextRound(roomId, round, players) {
  const roles = onlineRoles(players);
  const ok = await skyTx(roomId, sky => {
    if (sky.round !== round || sky.phase !== "roundEnd") return;
    if (serverNow() < (sky.endAt ?? 0) + ROUND_END_MS) return;
    if (roles.length < 2) {
      // Không đủ người để đánh tiếp → người còn lại (nhiều ván thắng nhất) vô địch
      const wins = sky.wins || {};
      const best = roles[0] ?? Object.keys(wins).sort((a, b) => (wins[b] ?? 0) - (wins[a] ?? 0))[0] ?? null;
      return { ...sky, phase: "matchEnd", matchWinner: best, endAt: serverNow() };
    }
    const wins = { ...(sky.wins || {}) };
    roles.forEach(r => { wins[r] = wins[r] ?? 0; });
    return freshSky(roles, round + 1, wins, sky.cfg, sky.map);
  });
  if (ok) clearChannels(roomId).catch(() => {});
  return ok;
}

/** Đấu lại ngay với những người đang online (giữ phòng, reset số ván thắng) */
export async function rematch(roomId, players) {
  const roles = onlineRoles(players);
  if (roles.length < 2) return false;
  const ok = await skyTx(roomId, sky => {
    if (sky.phase !== "matchEnd") return;
    return freshSky(roles, (sky.round ?? 0) + 1, undefined, sky.cfg, sky.map);
  });
  if (ok) clearChannels(roomId).catch(() => {});
  return ok;
}

/** Về phòng chờ: cho người mới vào, dọn ghế của người đã thoát */
export async function backToLobby(roomId, players) {
  const updates = { status: "ready", sky: null, skylive: null, skyshots: null, skyfeed: null };
  for (const r of SLOTS) if (players?.[r] && players[r].online === false) updates[`players/${r}`] = null;
  await update(roomRef(roomId), updates);
}

/** Nhặt vật phẩm: ai ghi được trước thì được */
export async function claimItem(roomId, key, role) {
  try {
    const res = await runTransaction(roomRef(roomId, `sky/taken/${key}`), cur => (cur ? undefined : role));
    return res.committed && res.snapshot.val() === role;
  } catch {
    return false;
  }
}

export function sendLive(roomId, role, state) {
  set(roomRef(roomId, `skylive/${role}`), state).catch(() => {});
}

export function sendShot(roomId, shot) {
  push(roomRef(roomId, "skyshots"), shot).catch(() => {});
}

export function sendFeed(roomId, text, round) {
  push(roomRef(roomId, "skyfeed"), { text, rd: round, t: serverNow() }).catch(() => {});
}

/** Rời phòng: phòng chờ → nhả ghế; đang đấu → đánh dấu offline (máy khác coi như bị hạ) */
export async function leaveSkyRoom(roomId, role, status) {
  if (!roomId || !role) return;
  try {
    if (status === "playing") await update(roomRef(roomId, `players/${role}`), { online: false });
    else await remove(roomRef(roomId, `players/${role}`));
  } catch { /* tab đang đóng */ }
}
