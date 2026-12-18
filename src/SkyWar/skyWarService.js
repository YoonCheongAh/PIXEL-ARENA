/* ─────────────────────────────────────────────
   Sky War — phòng chơi & đồng bộ (Firebase RTDB)

   rooms/{id}/status, players, members        — như các game khác
   rooms/{id}/sky       — trạng thái ván (tần suất thấp, vào React state):
        { round, first: ván đầu của trận này, was: tỉ số trận trước (chỉ khi chơi lại), mid: mã trận, phase: "fight"|"roundEnd"|"matchEnd", startAt, endAt, seed,
          alive: {role: true|false}, spawns: {role: góc} (chỉ khi đấu đơn), taken: {itemKey: role}, teams: {role: phe} (chỉ khi chia phe),
          wins: {bên: n}, roundWinner, matchWinner, again: {role: true} (hết trận, ai đã xác nhận chơi lại) } — "bên" là phe hoặc người chơi, xem skyWarTeams.js
   rooms/{id}/skylive/{role} — vị trí/máu máy bay, ~15 lần/giây (KHÔNG vào React)
   rooms/{id}/skyshots/{push} — mỗi phát bắn { r, x, y, a, t, rd }; tên lửa thêm m: 1, id, tg: mục tiêu;
                                   m: 2 = tên lửa id đổi sang mục tiêu tg (chỉ máy người phóng quyết định)
   rooms/{id}/skycrash/{push} — hai máy bay đâm nhau, cả hai bên cùng áp dụng (xem skyWarCrash.js)
   rooms/{id}/skyfeed/{push}  — dòng sự kiện "A bắn hạ B"

   rooms/{id}/skystats/{role}  — thống kê cả trận, mỗi người ghi phần mình (skyWarStats.js)

   Không nghe cả node phòng (như listenRoom) vì skylive/skyshots ghi liên tục.
   Máu do CHÍNH máy bị bắn tự trừ (mỗi máy chỉ ghi skylive của mình); kết quả
   ván chốt bằng transaction trên /sky nên không bị tính trùng.
───────────────────────────────────────────── */
import { ref, set, get, update, remove, push, onValue, runTransaction, onDisconnect } from "firebase/database";
import { db, requireUid, serverNow } from "../firebase";
import {
  SLOTS, TEAM_IDS, onlineRoles, teamOf, smallerTeam, shuffleTeams, startProblem, assignShips, takeShip, changeTeam, applyDeath, randomSpawns,
} from "./skyWarTeams";
import { normCfg, normField, DEFAULT_CFG } from "./skyWarConfig";
import { resolveMap } from "./skyWarMaps";

export const GAME_TYPE = "skywar";
export const MAX_PLAYERS = 4;
export const COUNTDOWN_MS = 3000;
export const RESTART_MS = 1800; // hiệu ứng chơi lại, rồi mới đếm ngược
export const ROUND_END_MS = 8300; // đoạn phát lại (REPLAY_TOTAL trong skyWarReplay.js, gần 5 giây) rồi bảng điểm khoảng 3,5 giây

function genRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

const roomRef = (id, sub = "") => ref(db, `rooms/${id}${sub ? `/${sub}` : ""}`);

export async function createSkyRoom(name, { avatar = "", ship, cfg = DEFAULT_CFG } = {}) {
  const uid = requireUid();
  const roomId = genRoomId();
  await set(roomRef(roomId), {
    status: "waiting",
    gameType: GAME_TYPE,
    members: { [uid]: true },
    players: { player1: { name, avatar, online: true, uid, ship: ship ?? null, team: "left" } },
    skycfg: normCfg(cfg),
    createdAt: Date.now(),
  });
  onDisconnect(roomRef(roomId, "players/player1/online")).set(false);
  return roomId;
}

/** Vào phòng bằng update() nhiều đường dẫn (rules cho người lạ tạo đúng 1 ghế trống).
 *  2 người cùng vào một ghế → người sau bị rules từ chối → thử ghế kế tiếp. */
export async function joinSkyRoom(roomId, name, { avatar = "", ship } = {}) {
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
        [`players/${slot}`]: { name, avatar, online: true, uid, ship: ship ?? null, team: smallerTeam(players) },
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

const newMatchId = () => Math.floor(Math.random() * 1e9);

/** Các bên tham gia: 2 phe, hoặc từng người khi đấu đơn */
const sidesFor = (roles, cfg) => (cfg?.mode === "team" ? TEAM_IDS : roles);

function freshSky(players, round, wins, cfg, prevMap, mid = newMatchId(), first = round) {
  const c = normCfg(cfg);
  const roles = onlineRoles(players);
  return {
    round,
    first,
    mid,
    cfg: c,
    map: resolveMap(c.map, prevMap),
    phase: "fight",
    startAt: serverNow() + COUNTDOWN_MS,
    seed: Math.floor(Math.random() * 1e9),
    alive: Object.fromEntries(roles.map(r => [r, true])),
    wins: Object.fromEntries(sidesFor(roles, c).map(s => [s, 0]).concat(Object.entries(wins ?? {}))),
    ships: assignShips(players, c),
    ...(c.mode === "team" ? { teams: Object.fromEntries(roles.map(r => [r, teamOf(players, r)])) } : { spawns: randomSpawns(roles) }),
  };
}

function clearChannels(roomId) {
  return update(roomRef(roomId), { skylive: null, skyshots: null, skycrash: null, skyfeed: null });
}

/** Chủ phòng đổi 1 chỉ số trong phòng chờ */
export function setCfgField(roomId, key, value) {
  return set(roomRef(roomId, `skycfg/${key}`), normField(key, value)).catch(() => {});
}
export function setCfgAll(roomId, cfg) {
  return set(roomRef(roomId, "skycfg"), normCfg(cfg)).catch(() => {});
}

async function playersTx(roomId, fn) {
  try {
    const res = await runTransaction(roomRef(roomId, "players"), players => (players === null ? null : fn(players)));
    return res.committed;
  } catch {
    return false;
  }
}

/** Đổi máy bay trong phòng chờ. Transaction để hai người không lấy trùng một chiếc */
export function pickShip(roomId, role, ship, cfg) {
  return playersTx(roomId, players => (takeShip(players, cfg, role, ship) ? players : undefined));
}

export function setTeam(roomId, role, team, cfg) {
  return playersTx(roomId, players => (changeTeam(players, cfg, role, team) ? players : undefined));
}
/** Đổi màu phe. Transaction để hai phe không lấy trùng một màu cùng lúc */
export async function setTeamColor(roomId, team, color) {
  try {
    await runTransaction(roomRef(roomId, "skycfg"), raw => {
      if (raw === null) return null;
      const cfg = normCfg(raw);
      const [mine, other] = team === "left" ? ["colorL", "colorR"] : ["colorR", "colorL"];
      if (cfg[other] === color) return;
      return { ...cfg, [mine]: color };
    });
  } catch { /* màu cũ giữ nguyên */ }
}
export function randomTeams(roomId) {
  return playersTx(roomId, players => {
    for (const [r, team] of Object.entries(shuffleTeams(onlineRoles(players)))) players[r].team = team;
    return players;
  });
}

export async function startMatch(roomId, players, cfg) {
  if (startProblem(players, cfg)) return false;
  await update(roomRef(roomId), {
    status: "playing",
    sky: freshSky(players, 1, undefined, cfg),
    skylive: null, skyshots: null, skycrash: null, skyfeed: null, skystats: null,
  });
  return true;
}

/** applyLocally = false: chỉ nhận kết quả server đã chốt. Bắt buộc khi tạo ván mới, vì mọi máy cùng
 *  chạy và mỗi máy tự bốc góc xuất phát, bản đồ, seed: dùng bản nháp của mình là lệch với máy khác. */
async function skyTx(roomId, fn, applyLocally = true) {
  try {
    const res = await runTransaction(roomRef(roomId, "sky"), sky => {
      if (sky === null) return null; // chưa có cache → SDK lấy bản server rồi gọi lại
      return fn(sky);
    }, { applyLocally });
    return res.committed && res.snapshot.exists();
  } catch (e) {
    console.warn("[skywar] tx failed", e);
    return false;
  }
}

/** Đánh dấu một máy bay bị hạ; luật chốt ván nằm ở applyDeath */
export function markDead(roomId, role, round, byCrash = false) {
  return skyTx(roomId, sky => applyDeath(sky, role, round, byCrash, serverNow()));
}

/** Sang ván mới — mọi máy cùng gọi, transaction + số ván đảm bảo chỉ chạy 1 lần */
export async function nextRound(roomId, round, players) {
  const roles = onlineRoles(players);
  const ok = await skyTx(roomId, sky => {
    if (sky.round !== round || sky.phase !== "roundEnd") return;
    if (serverNow() < (sky.endAt ?? 0) + ROUND_END_MS) return;
    if (startProblem(players, sky.cfg)) {
      // Chỉ còn một bên (hoặc không còn ai) → bên còn lại, không thì bên nhiều ván thắng nhất, vô địch
      const wins = sky.wins || {};
      const left = roles[0] && (sky.cfg?.mode === "team" ? teamOf(players, roles[0]) : roles[0]);
      const best = left ?? Object.keys(wins).sort((a, b) => (wins[b] ?? 0) - (wins[a] ?? 0))[0] ?? null;
      return { ...sky, phase: "matchEnd", matchWinner: best, endAt: serverNow() };
    }
    return freshSky(players, round + 1, sky.wins, sky.cfg, sky.map, sky.mid ?? null, sky.first ?? 1);
  }, false);
  if (ok) clearChannels(roomId).catch(() => {});
  return ok;
}

/** Còn ai đang online mà chưa bấm chơi lại */
export const notAgreed = (sky, players) => onlineRoles(players).filter(r => !sky?.again?.[r]);

/** Hết trận: xác nhận hoặc rút lại việc chơi lại */
export function voteRematch(roomId, role, yes) {
  return skyTx(roomId, sky => (sky.phase === "matchEnd" ? { ...sky, again: { ...sky.again, [role]: yes || null } } : undefined));
}

/** Mọi người đang online đều đã xác nhận → trận mới, về lại ván 1. Máy nào cũng gọi, transaction chỉ cho chạy 1 lần.
 *  round vẫn tăng tiếp để phân biệt với dữ liệu còn sót của trận trước; số ván hiện ra tính từ first */
export async function rematch(roomId, players) {
  const ok = await skyTx(roomId, sky => {
    if (sky.phase !== "matchEnd" || startProblem(players, sky.cfg) || notAgreed(sky, players).length) return;
    const next = freshSky(players, (sky.round ?? 0) + 1, undefined, sky.cfg, sky.map);
    return { ...next, was: sky.wins ?? null, startAt: next.startAt + RESTART_MS };
  }, false);
  if (ok) clearChannels(roomId).catch(() => {});
  return ok;
}

/** Về phòng chờ: cho người mới vào, dọn ghế của người đã thoát */
export async function backToLobby(roomId, players) {
  const updates = { status: "ready", sky: null, skylive: null, skyshots: null, skycrash: null, skyfeed: null, skystats: null };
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

export function sendCrash(roomId, crash) {
  push(roomRef(roomId, "skycrash"), crash).catch(() => {});
}

export function sendStats(roomId, role, tally) {
  set(roomRef(roomId, `skystats/${role}`), tally).catch(() => {});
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
