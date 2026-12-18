import { useEffect, useRef, useState } from "react";
import { ref, onValue, onChildAdded } from "firebase/database";
import { db, serverNow } from "../firebase";
import UserAvatar from "../components/UserAvatar";
import { prefersReducedMotion } from "../shared/gameUi";
import {
  W, H, MAX_HP, PLANE_R, ACCEL, MAX_SPEED, DRAG, AIM_SPEED, BULLET_LIFE,
  BUMP_COOLDOWN, RAPID_MULT, TRIPLE_SPREAD, ITEM_R, ITEM_TYPES, TARGET_COLORS,
  pathBlocked, planeGap, planeTouches, planeTerrainHit, activeItems, dropSpot, missileAvoids, drawMap, drawZone, drawClouds, drawWeather,
  drawPlane, drawPlaneLabel, drawShadow, pushTrail, drawTrail, drawBullet, drawMissile, drawLock, drawItem, drawCrosshair, drawParticles, drawEmote,
  burst, explode, muzzleFlash, hitSparks, stepParticles, makeTargets, stepTarget,
} from "./skyWarEngine";
import {
  SLOTS, TEAM_IDS, onlineRoles, teamInfo, lookIn, shipIn, sideOf, sameTeam, isAlly, spawnOf, randomSpawns, startProblem, shipCfg,
} from "./skyWarTeams";
import { getMap, resolveMap } from "./skyWarMaps";
import { makeCrashBook, shieldedAt } from "./skyWarCrash";
import { MISSILE_SPEED, MISSILE_R, pickLock, closerTarget, steerMissile, catchUp } from "./skyWarMissile";
import { newTally, bump, recordDeath } from "./skyWarStats";
import { makeReplay, record, markDeath, startReplay, replayState, drawReplay } from "./skyWarReplay";
import { EMOTES, EMOTE_KEYS, EMOTE_COLORS, EMOTE_GAP_MS } from "./skyWarEmotes";
import { zoneAt, zonePlace, outsideZone } from "./skyWarZone";
import { loadSprites, spritesReady } from "./skyWarSprites";
import PixelSprite from "./PixelSprite";
import ItemIcon from "./ItemIcon";
import MatchStats, { WinPips, RestartWipe } from "./MatchStats";
import { BitIcon, TrophyIcon, SpeakerIcon, PilotIcon, YouIcon } from "./SkyWarArt";
import { DEFAULT_CFG, normCfg, resetCfg, ammoCap, loadSavedCfg, saveCfgLocal, saveShipLocal } from "./skyWarConfig";
import SkyWarSettings from "./SkyWarSettings";
import PlanePicker from "./PlanePicker";
import {
  markDead, nextRound, rematch, voteRematch, notAgreed, backToLobby, claimItem, sendLive, sendShot, sendCrash, sendFeed, sendStats,
  ROUND_END_MS, COUNTDOWN_MS,
} from "./skyWarService";
import { sfx, isMuted, setMuted } from "./skyWarSound";
import { playMusic, tuneMusic, refreshMusic } from "./skyWarMusic";
import MusicButton from "./MusicButton";

const NO_AVATAR = "/none.png"; // ảnh mặc định của web (AuthContext) → thay bằng đầu phi công
const SEND_HZ = 15;
const RESPAWN_MS = 1500;
const TARGET_RESPAWN_MS = 2500;
const MUZZLE = 26;    // đạn xuất hiện trước tâm máy bay
const BULLET_R = 4;
const ITEM_TOUCH = ITEM_R + 6; // chạm vòng ngoài của vật phẩm là nhặt
const TYPING = new Set(["text", "number", "search"]); // đang gõ chữ/số thì WASD là gõ, không phải bay
/** Khoá chuột vào canvas nếu đang bật. Trình duyệt từ chối (chưa có cú bấm nào) thì thôi, màn hình sẽ nhắc bấm. */
function grabMouse(canvas, lock, clicked = false) {
  if (!canLock || !lock.on || (lock.freed && !clicked) || document.pointerLockElement === canvas) return;
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* không hỗ trợ */ }
}
// phòng tập: phím 4–9 và 0 thả vật phẩm (1–3 là biểu cảm)
const DROP_DIGITS = "4567890";
const ITEM_NAMES = { ammo: "Băng đạn", heal: "Hồi máu", rapid: "Bắn nhanh", triple: "Đạn chùm", shield: "Khiên", missile: "Tên lửa", stealth: "Tàng hình" };
const DROP_KEYS = Object.fromEntries(Object.keys(ITEM_NAMES).map((type, i) => [`Digit${DROP_DIGITS[i]}`, type]));
const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyE"]);
const STEALTH_FADE = 0.8; // s — mờ dần rồi mới mất hẳn; thời gian tàng hình tính từ lúc mất hẳn
const STEALTH_BACK = 0.15; // s — hiện lại
const HIT_MARK_S = 0.15;  // tâm ngắm chớp chừng này khi bắn trúng
const LOW_HP = 0.25;     // dưới chừng này thì viền màn hình đỏ lên
const RETARGET_S = 0.4;   // s giữa hai lần tên lửa đổi mục tiêu
const LOCK_KEY = "skywar_mouselock";
const canLock = typeof Element !== "undefined" && !!Element.prototype.requestPointerLock;
const stepFade = (p, st, dt) => { p.fade = st ? Math.max(0, (p.fade ?? 1) - dt / STEALTH_FADE) : Math.min(1, (p.fade ?? 1) + dt / STEALTH_BACK); };
const vanished = p => !!p.st && (p.fade ?? 1) <= 0;
const ZONE_IDLE_MS = 5000; // bo đã đóng mà máy kia im lặng chừng này (tab bị ẩn) → tính là chết
const mmss = ms => { const n = Math.ceil(ms / 1000); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
const r1 = v => Math.round(v * 10) / 10;
const r3 = v => Math.round(v * 1000) / 1000;

function angleDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function freshMe(role, sky, players, alive, baseCfg) {
  const s = spawnOf(sky, role);
  const ship = shipIn(sky, players, role);
  const cfg = shipCfg(baseCfg, ship);
  return {
    ship, missileUntil: 0, stealthUntil: 0, fade: 1,
    x: s.x, y: s.y, vx: 0, vy: 0, a: s.a, hp: cfg.hp, alive, cd: 0, flash: 0, ammo: cfg.ammoStart,
    lastBump: 0, rapidUntil: 0, tripleUntil: 0, shieldUntil: 0, shieldHp: 0, shieldEnd: 0, zoneTick: 0,
  };
}

/** Phòng tập chạy offline → dùng giờ máy; online dùng giờ server để các máy khớp nhau */
const clockOf = practice => (practice ? Date.now : serverNow);

function practiceSky(round, cfg, prevMap) {
  return {
    round, cfg, map: resolveMap(cfg.map, prevMap), phase: "fight", startAt: Date.now() + 1000, seed: Math.floor(Math.random() * 1e9),
    alive: { player1: true }, spawns: randomSpawns(["player1"]), wins: {}, free: true, // free: bo chỉ chạy khi bấm "Thử bo"
  };
}

/**
 * Màn chơi. `practice` = phòng tập offline: không dùng Firebase, có mục tiêu bay để bắn,
 * chết thì tự hồi sinh, có thể bật đạn vô hạn.
 */
export default function SkyWarGame({ roomId, myRole, meta: onlineMeta, onLeave, practice = false }) {
  const [localMeta, setLocalMeta] = useState(() => (practice ? { players: onlineMeta.players, sky: practiceSky(1, loadSavedCfg(), null) } : null));
  const meta = practice ? localMeta : onlineMeta;
  const { players, sky } = meta;

  const canvasRef = useRef(null);
  const metaRef = useRef(meta);
  const localRef = useRef(localMeta);
  const setLocalRef = useRef(null);
  const dropRef = useRef(null); // phòng tập: thả một vật phẩm trước mũi máy bay
  const emoteRef = useRef(null); // hiện biểu cảm số k
  const skipRef = useRef(null);  // bỏ qua đoạn phát lại
  const keysRef = useRef({});
  const mouseRef = useRef({ x: 0, y: 0, has: false, down: false, fire2: false });
  const liveRef = useRef({});
  const shotQueueRef = useRef([]);
  const crashQueueRef = useRef([]);
  const [infAmmo, setInfAmmo] = useState(true);
  const infAmmoRef = useRef(infAmmo);
  const [hud, setHud] = useState({ hp: {}, alive: {}, eff: {}, ammo: 0, kills: 0, now: 0 });
  const [feed, setFeed] = useState([]);
  const [stats, setStats] = useState(null);
  const [muted, setMutedState] = useState(isMuted());
  const [busy, setBusy] = useState(false);
  const [lockOn, setLockOn] = useState(() => { try { return localStorage.getItem(LOCK_KEY) === "1"; } catch { return false; } });
  const [locked, setLocked] = useState(false);
  const lockRef = useRef({ on: lockOn, freed: false }); // freed: người chơi tự bấm Esc → đừng tự khoá lại, chờ họ bấm vào màn hình

  useEffect(() => { metaRef.current = meta; }, [meta]);
  useEffect(() => { infAmmoRef.current = infAmmo; }, [infAmmo]);

  /* ── Kênh nhanh (chỉ khi chơi online) ── */
  useEffect(() => {
    if (practice) return;
    const offLive = onValue(ref(db, `rooms/${roomId}/skylive`), snap => {
      const val = snap.val() || {};
      const t = performance.now();
      for (const role of Object.keys(val)) {
        const prev = liveRef.current[role];
        val[role].recv = prev && prev.t === val[role].t ? prev.recv : t;
      }
      liveRef.current = val;
    });
    const offShots = onChildAdded(ref(db, `rooms/${roomId}/skyshots`), snap => {
      shotQueueRef.current.push(snap.val());
    });
    const offCrash = onChildAdded(ref(db, `rooms/${roomId}/skycrash`), snap => {
      crashQueueRef.current.push(snap.val());
    });
    const offFeed = onChildAdded(ref(db, `rooms/${roomId}/skyfeed`), snap => {
      const v = snap.val();
      if (v) setFeed(f => [...f.slice(-4), { id: snap.key, ...v }]);
    });
    const offStats = onValue(ref(db, `rooms/${roomId}/skystats`), snap => setStats(snap.val()));
    return () => { offLive(); offShots(); offCrash(); offFeed(); offStats(); };
  }, [roomId, practice]);

  /* ── Khoá chuột trong khung game (Pointer Lock): chuột không vẩy ra ngoài được ── */
  useEffect(() => { lockRef.current.on = lockOn; }, [lockOn]);
  useEffect(() => {
    const canvas = canvasRef.current;
    const lock = lockRef.current;
    const change = () => {
      const on = document.pointerLockElement === canvas;
      setLocked(on);
      if (on) lock.freed = false;
      else { lock.freed = !lock.byCode; mouseRef.current.down = false; mouseRef.current.fire2 = false; }
      lock.byCode = false;
    };
    document.addEventListener("pointerlockchange", change);
    return () => {
      document.removeEventListener("pointerlockchange", change);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
  }, []);
  const freeMouse = () => {
    if (!document.pointerLockElement) return;
    lockRef.current.byCode = true;
    document.exitPointerLock();
  };

  /* ── Bàn phím (di chuyển) + chuột (ngắm, bắn) ── */
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const canvas = canvasRef.current;
    const down = e => {
      const el = e.target;
      const drop = practice && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && DROP_KEYS[e.code];
      if (drop && !(el?.tagName === "INPUT" && TYPING.has(el.type))) { dropRef.current?.(drop); return; }
      const typing = el?.tagName === "TEXTAREA" || (el?.tagName === "INPUT" && TYPING.has(el.type));
      if (EMOTE_KEYS[e.code] && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !typing) { emoteRef.current?.(EMOTE_KEYS[e.code]); return; }
      if (!GAME_KEYS.has(e.code)) return;
      if (el?.tagName === "TEXTAREA" || (el?.tagName === "INPUT" && (TYPING.has(el.type) || e.code.startsWith("Arrow")))) return;
      e.preventDefault();
      keysRef.current[e.code] = true;
    };
    const up = e => { if (GAME_KEYS.has(e.code)) keysRef.current[e.code] = false; };
    const toWorld = e => {
      const r = canvas.getBoundingClientRect();
      const m = mouseRef.current;
      if (document.pointerLockElement === canvas) { // chuột đã khoá: chỉ có độ dịch, tự cộng dồn và chặn ở mép
        if (e.type !== "pointermove") return;
        m.x = Math.max(0, Math.min(W, m.x + (e.movementX / r.width) * W));
        m.y = Math.max(0, Math.min(H, m.y + (e.movementY / r.height) * H));
        m.has = true;
        return;
      }
      m.x = ((e.clientX - r.left) / r.width) * W;
      m.y = ((e.clientY - r.top) / r.height) * H;
      m.has = true;
    };
    const pDown = e => {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      toWorld(e);
      mouseRef.current[e.button ? "fire2" : "down"] = true;
      grabMouse(canvas, lockRef.current, true);
      canvas.focus({ preventScroll: true });
    };
    // dùng sự kiện mouse, không dùng pointer: đang giữ chuột trái mà bấm chuột phải thì pointerdown/up không bắn ra
    const pUp = e => { if (e.button === 0) mouseRef.current.down = false; };
    const clear = () => { keysRef.current = {}; mouseRef.current.down = false; mouseRef.current.fire2 = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    window.addEventListener("pointermove", toWorld);
    window.addEventListener("mouseup", pUp);
    canvas.addEventListener("mousedown", pDown);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pointermove", toWorld);
      window.removeEventListener("mouseup", pUp);
      canvas.removeEventListener("mousedown", pDown);
    };
  }, [practice]);

  /* ── Âm báo kết thúc ván ── */
  const phase = sky?.phase;
  const roundWinner = sky?.roundWinner;
  const mySide = sideOf(sky, myRole);
  useEffect(() => {
    if ((phase === "roundEnd" || phase === "matchEnd") && roundWinner === mySide) sfx.win();
  }, [phase, roundWinner, mySide]);
  /* ── Nhạc nền theo bản đồ, nhỏ lại khi hết ván ── */
  const mapId = sky?.map;
  const fightOn = phase === "fight";
  useEffect(() => { if (mapId) playMusic(getMap(mapId).theme.music); }, [mapId]);
  useEffect(() => { tuneMusic({ quiet: !fightOn }); }, [mapId, fightOn]);
  // hết trận: đủ người xác nhận (người đã thoát không tính) thì vào trận mới
  const allAgreed = phase === "matchEnd" && !startProblem(players, sky.cfg) && !notAgreed(sky, players).length;
  useEffect(() => { if (allAgreed) rematch(roomId, metaRef.current.players); }, [allAgreed, roomId]);
  const isRematch = fightOn && !!sky?.was;
  useEffect(() => { if (isRematch) sfx.restart(); }, [isRematch]);
  useEffect(() => { if (phase === "matchEnd") freeMouse(); }, [phase]); // trả chuột để bấm nút

  /* ── Vòng lặp game ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    g.imageSmoothingEnabled = false; // giữ điểm ảnh sắc nét khi phóng to
    loadSprites().catch(() => {});
    document.fonts?.load("22px VT323").catch(() => {});
    const calm = prefersReducedMotion();
    const clock = clockOf(practice);
    const timers = [];

    /* Lớp mạng: online gọi Firebase, phòng tập chạy cục bộ */
    const setLocal = fn => {
      const n = fn(localRef.current);
      localRef.current = n;
      metaRef.current = n;
      setLocalMeta(n);
    };
    setLocalRef.current = setLocal;
    let feedId = 0;
    const net = practice ? {
      markDead: (role, round) => {
        timers.push(setTimeout(() => setLocal(m => (m.sky.round === round ? { ...m, sky: practiceSky(round + 1, m.sky.cfg, m.sky.map) } : m)), RESPAWN_MS));
        return Promise.resolve(true);
      },
      claimItem: (key, role) => {
        setLocal(m => ({ ...m, sky: { ...m.sky, taken: { ...(m.sky.taken || {}), [key]: role } } }));
        return Promise.resolve(true);
      },
      sendLive() {}, sendShot() {}, sendCrash() {}, sendStats() {}, nextRound() {},
      sendFeed: (text, rd) => setFeed(f => [...f.slice(-4), { id: `p${feedId++}`, text, rd, t: Date.now() }]),
    } : {
      markDead: (role, round, byCrash) => markDead(roomId, role, round, byCrash),
      claimItem: (key, role) => claimItem(roomId, key, role),
      sendLive: st => sendLive(roomId, myRole, st),
      sendShot: shot => sendShot(roomId, shot),
      sendCrash: crash => sendCrash(roomId, crash),
      sendFeed: (text, rd) => sendFeed(roomId, text, rd),
      sendStats: tally => sendStats(roomId, myRole, tally),
      nextRound: (round, pl) => nextRound(roomId, round, pl),
    };

    const s = {
      round: null, me: freshMe(myRole, null, null, false, DEFAULT_CFG), bullets: [], parts: [], disp: {},
      claimed: new Set(), deadSent: new Set(), lastBeep: null, emptyAt: 0, kills: 0,
      targets: [], mapId: null, shake: 0, shaking: false, crashes: makeCrashBook(), bornAt: clock(), replay: makeReplay(), ended: false, replayShown: null, tally: newTally(null), statsSent: true, hurtBy: new Set(), hitAt: -1,
    };
    // rung màn hình khi có vụ nổ — càng gần máy bay của mình càng rung mạnh
    const shakeAt = (x, y, amt) => {
      if (calm) return;
      const d = Math.hypot(x - s.me.x, y - s.me.y);
      s.shake = Math.min(14, s.shake + amt * Math.max(0.25, 1 - d / 800));
    };
    emoteRef.current = k => {
      const me = s.me, now = clock();
      // đang tàng hình mà hiện mặt lên thì lộ chỗ
      if (!me.alive || now < me.stealthUntil || now - (me.em?.t ?? 0) < EMOTE_GAP_MS) return;
      me.em = { k, t: now };
      sendAcc = 1;
      sfx.emote(k);
    };
    skipRef.current = () => { s.replay.clip = null; };
    const markHit = () => { s.hitAt = performance.now() / 1000; sfx.hit(); };
    let dropId = 0;
    dropRef.current = type => {
      if (!practice) return;
      const now = clock();
      const { x, y } = dropSpot(getMap(localRef.current.sky.map), s.me);
      const it = { key: `drop${dropId++}`, x, y, type, spawnAt: now, despawnAt: now + 12000 };
      setLocal(m => ({ ...m, sky: { ...m.sky, drops: [...(m.sky.drops ?? []).filter(d => d.despawnAt > now), it] } }));
    };
    let raf = 0;
    let last = performance.now();
    let sendAcc = 0, slowAcc = 0, hudAcc = 0, smokeAcc = 0;
    const nameOf = role => metaRef.current.players?.[role]?.name ?? role;

    const resetRound = (sky, players) => {
      s.round = sky.round;
      if (s.tally.mid !== (sky.mid ?? null)) s.tally = newTally(sky.mid ?? null); // trận mới
      s.statsSent = false;
      s.hurtBy = new Set();
      mouseRef.current.fire2 = keysRef.current.KeyE = false;
      // ván mới: lấy lại bàn phím và chuột, trừ khi đang gõ vào ô nhập
      const el = document.activeElement;
      if (!(el?.tagName === "INPUT" && TYPING.has(el.type))) canvas.focus({ preventScroll: true });
      if (document.hasFocus()) grabMouse(canvas, lockRef.current);
      s.me = freshMe(myRole, sky, players, !!sky.alive?.[myRole], normCfg(sky.cfg));
      s.bullets = [];
      s.disp = {};
      s.claimed = new Set();
      s.crashes = makeCrashBook();
      s.zonePhase = null;
      s.replay = makeReplay();
      s.ended = false;
      s.deadSent = new Set();
      s.lastBeep = null;
      if (!practice) s.parts = [];
      shotQueueRef.current = [];
    };

    const frame = tnow => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((tnow - last) / 1000, 0.05);
      last = tnow;
      const { sky, players } = metaRef.current;
      const now = clock();
      const t = tnow / 1000;

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const map = getMap(sky?.map);
      if (s.mapId !== map.id) {
        s.mapId = map.id;
        if (practice) s.targets = makeTargets(map);
      }
      const th = map.theme;
      if (!spritesReady()) return; // sprite nhúng sẵn trong bundle, chỉ chờ giải mã vài khung đầu
      if (sky && s.round !== sky.round) resetRound(sky, players);
      // hết ván: chiếu lại pha hạ, xong thì hiện bảng điểm
      const replay = replayState(s.replay, t);
      if (replay !== "play") { drawMap(g, map, t, calm); drawClouds(g, map, t); }
      if (!sky) return;
      const zone = zoneAt(sky, sky.phase === "fight" ? now : sky.endAt ?? now); // hết ván thì bo đứng yên
      if (replay !== "play") drawZone(g, zone, t, calm);

      const me = s.me;
      me.ship = shipIn(sky, players, myRole); // phòng tập đổi máy bay được ngay khi đang bay
      const round = s.round;
      const fighting = sky.phase === "fight" && now >= sky.startAt;
      const baseCfg = sky.cfg ?? DEFAULT_CFG; // đã chuẩn hoá khi tạo ván
      const cfg = shipCfg(baseCfg, me.ship); // chỉ số của máy bay mình
      const missileLife = baseCfg.missileLife ?? DEFAULT_CFG.missileLife;
      const cfgOf = role => shipCfg(baseCfg, shipIn(sky, players, role));
      if (practice && me.hpMax !== cfg.hp) { // phòng tập đổi kiểu máy bay hoặc chỉnh máu → đầy máu và đạn theo chỉ số mới
        if (me.hpMax) { me.hp = cfg.hp; me.ammo = cfg.ammoStart; }
        me.hpMax = cfg.hp;
      }
      if (sky.phase !== "fight" && !s.statsSent) { s.statsSent = true; net.sendStats(s.tally); }
      const unlimited = cfg.ammoStart === 0 || (practice && infAmmoRef.current);
      const maxSpeed = cfg.speed, accel = ACCEL * (cfg.speed / MAX_SPEED);
      const fireCd = 1 / cfg.fireRate;
      if (me.alive && sky.alive?.[myRole] === false) me.alive = false;

      /* Đếm ngược */
      if (sky.phase === "fight" && now < sky.startAt) {
        const sec = Math.ceil((sky.startAt - now) / 1000);
        if (sec !== s.lastBeep && now >= sky.startAt - COUNTDOWN_MS) { s.lastBeep = sec; sfx.beep(false); }
      } else if (sky.phase === "fight" && s.lastBeep !== 0 && s.lastBeep !== null) {
        s.lastBeep = 0; sfx.beep(true);
      }

      // bo bắt đầu thu thì nhạc dồn dập lên cho tới hết ván
      const tense = sky.phase === "fight" && !!zone && zone.phase !== "wait" && zone.phase !== "warn";
      if (tense !== s.tense) { s.tense = tense; tuneMusic({ tense }); }

      // còi báo khi bo sắp thu và khi bắt đầu thu
      if (zone && sky.phase === "fight" && s.zonePhase !== zone.phase) {
        if (s.zonePhase && (zone.phase === "warn" || zone.phase === "shrink")) sfx.zone();
        s.zonePhase = zone.phase;
      }

      const hasShield = () => now < me.shieldUntil && me.shieldHp > 0;
      // hitbox của mình: có khiên thì tính theo bong bóng khiên
      const myHull = () => ({ x: me.x, y: me.y, a: me.a, ship: me.ship, sh: hasShield() ? 1 : 0 });
      if (me.shieldUntil && now >= me.shieldUntil) { me.shieldEnd = me.shieldUntil; me.shieldUntil = 0; me.shieldHp = 0; }
      const breakShield = () => {
        me.shieldEnd = now;
        me.shieldUntil = 0;
        me.shieldHp = 0;
        s.parts.push({ k: "ring", x: me.x, y: me.y, vx: 0, vy: 0, life: 1, fade: 2.2, s: PLANE_R + 8, grow: 36, c: "#b5ebff" });
        burst(s.parts, me.x, me.y, 18, ["#2cc5f6", "#b5ebff", "#ffffff"], 230, 2.4);
        sfx.shieldBreak();
      };
      const stealthed = () => now < me.stealthUntil;
      me.st = me.alive && stealthed();
      stepFade(me, me.st, dt);
      const damage = (amt, by, weapon) => {
        if (!me.alive) return;
        s.tally.taken += Math.min(amt, me.hp + (hasShield() ? me.shieldHp : 0));
        // Khiên chỉ hút sát thương ĐẠN (va chạm xử lý riêng): hết độ bền thì vỡ, phần dư trừ vào máu
        const isCrash = by.startsWith("crash:");
        const isBullet = !isCrash && by !== "zone";
        if (isBullet && hasShield()) {
          const absorbed = Math.min(me.shieldHp, amt);
          me.shieldHp -= absorbed;
          amt -= absorbed;
          burst(s.parts, me.x, me.y, 6, ["#2cc5f6", "#b5ebff"], 120, 2);
          if (me.shieldHp <= 0) breakShield();
          if (amt <= 0) return;
        }
        const foe = isCrash ? by.slice(6) : by;
        if (by !== "zone" && !sameTeam(sky, myRole, foe)) s.hurtBy.add(foe);
        me.hp = Math.max(0, me.hp - amt);
        me.flash = 1;
        if (!isCrash) sfx.hit();
        if (me.hp <= 0) {
          me.alive = false;
          markDeath(s.replay, t, me.x, me.y);
          me.trail = [];
          explode(s.parts, me.x, me.y, 1.3);
          shakeAt(me.x, me.y, 12);
          sfx.explode();
          net.markDead(myRole, round, isCrash);
          const other = isCrash ? by.slice(6) : null;
          if (by === "zone") s.tally.zone += 1;
          recordDeath(s.tally, round, by !== "zone" && !sameTeam(sky, myRole, foe) ? foe : null, s.hurtBy);
          net.sendStats(s.tally);
          net.sendFeed(by === "zone" ? `${nameOf(myRole)} chết ngoài bo`
            : other === "target" ? `${nameOf(myRole)} đâm vào mục tiêu`
            : other ? `${nameOf(myRole)} đâm vào ${sameTeam(sky, myRole, other) ? "đồng đội " : ""}${nameOf(other)}`
            : `${nameOf(by)} ${sameTeam(sky, myRole, by) ? "bắn nhầm đồng đội" : weapon === "missile" ? "phóng tên lửa hạ" : "bắn hạ"} ${nameOf(myRole)}`, round);
          net.sendLive({ x: r1(me.x), y: r1(me.y), vx: 0, vy: 0, a: r3(me.a), hp: 0, al: 0, sh: 0, rd: round, t: now });
        }
      };

      // mục tiêu tên lửa: kẻ địch còn sống và không tàng hình
      const lockable = () => [
        ...Object.entries(s.disp).filter(([role, d]) => d.alive && !vanished(d) && !sameTeam(sky, myRole, role)),
        ...s.targets.filter(d => d.alive).map(d => [`t${d.id}`, d]),
      ];
      const avoid = (x, y) => missileAvoids(map, x, y);
      const targetPos = key => {
        if (key === myRole) return me.alive && !vanished(me) ? me : null;
        const d = s.disp[key] ?? s.targets.find(x => `t${x.id}` === key);
        return d?.alive && !vanished(d) ? d : null;
      };

      /* ── Máy bay của mình ── */
      const mouse = mouseRef.current;
      if (me.alive && fighting) {
        const k = keysRef.current;
        const ix = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
        const iy = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
        const len = Math.hypot(ix, iy) || 1;
        me.vx += (ix / len) * accel * dt;
        me.vy += (iy / len) * accel * dt;
        if (!ix) me.vx *= Math.max(0, 1 - DRAG * dt);
        if (!iy) me.vy *= Math.max(0, 1 - DRAG * dt);
        const sp = Math.hypot(me.vx, me.vy);
        if (sp > maxSpeed) { me.vx *= maxSpeed / sp; me.vy *= maxSpeed / sp; }
        me.x += me.vx * dt;
        me.y += me.vy * dt;

        // mũi máy bay quay về phía con trỏ (nhanh nhưng không giật)
        if (mouse.has && Math.hypot(mouse.x - me.x, mouse.y - me.y) > 6) {
          const d = angleDiff(me.a, Math.atan2(mouse.y - me.y, mouse.x - me.x));
          const step = AIM_SPEED * dt;
          me.a += Math.abs(d) <= step ? d : Math.sign(d) * step;
        }

        if (me.x < PLANE_R) { me.x = PLANE_R; me.vx = Math.abs(me.vx) * 0.3; }
        if (me.x > W - PLANE_R) { me.x = W - PLANE_R; me.vx = -Math.abs(me.vx) * 0.3; }
        if (me.y < PLANE_R) { me.y = PLANE_R; me.vy = Math.abs(me.vy) * 0.3; }
        if (me.y > H - PLANE_R) { me.y = H - PLANE_R; me.vy = -Math.abs(me.vy) * 0.3; }

        // núi: đẩy ra, nảy lại, không mất máu
        let n = planeTerrainHit(map, me);
        if (n) {
          for (let i = 0; i < 16 && n; i++) {
            me.x += n.nx * 2; me.y += n.ny * 2;
            const nn = planeTerrainHit(map, me);
            if (!nn) break;
            n = nn;
          }
          const vn = me.vx * n.nx + me.vy * n.ny;
          if (vn < 0) { me.vx -= 1.6 * vn * n.nx; me.vy -= 1.6 * vn * n.ny; }
          if (vn < -40 && now - me.lastBump > BUMP_COOLDOWN * 1000) {
            me.lastBump = now;
            sfx.bump();
            burst(s.parts, n.x, n.y, 10, th.debris, 150, 2.5);
            shakeAt(me.x, me.y, 3);
          }
        }

        // bắn: chuột trái (hoặc Space); mỗi lần bóp cò tốn 1 viên (đạn chùm vẫn 1 viên)
        me.cd -= dt;
        if ((mouse.down || k.Space) && me.cd <= 0 && me.alive) {
          if (me.ammo <= 0 && !unlimited) {
            if (now - s.emptyAt > 300) { s.emptyAt = now; sfx.empty(); }
          } else {
            const angles = now < me.tripleUntil ? [me.a - TRIPLE_SPREAD, me.a, me.a + TRIPLE_SPREAD] : [me.a];
            for (const ang of angles) {
              const b = { px: me.x, py: me.y, x: me.x + Math.cos(ang) * MUZZLE, y: me.y + Math.sin(ang) * MUZZLE, a: ang, v: cfg.bulletSpeed, r: myRole, life: BULLET_LIFE };
              s.bullets.push(b);
              net.sendShot({ r: myRole, x: r1(b.x), y: r1(b.y), a: r3(ang), t: now, rd: round });
            }
            muzzleFlash(s.parts, me.x + Math.cos(me.a) * 28, me.y + Math.sin(me.a) * 28, me.a, lookIn(sky, players, myRole).light);
            s.tally.shots += angles.length;
            if (!unlimited) me.ammo -= 1;
            me.cd = now < me.rapidUntil ? fireCd * RAPID_MULT : fireCd;
            sfx.shoot();
          }
        }

        // tên lửa: nhặt được thì có cfg.missileTime giây để phóng bằng chuột phải hoặc E
        if (mouse.fire2 || k.KeyE) {
          if (now < me.missileUntil) {
            me.missileUntil = 0;
            const tg = pickLock(me, lockable());
            const b = { px: me.x, py: me.y, x: me.x + Math.cos(me.a) * MUZZLE, y: me.y + Math.sin(me.a) * MUZZLE, a: me.a, v: MISSILE_SPEED, r: myRole, life: missileLife, m: 1, tg, id: `${myRole}-${now}` };
            s.bullets.push(b);
            net.sendShot({ r: myRole, x: r1(b.x), y: r1(b.y), a: r3(b.a), t: now, rd: round, m: 1, tg, id: b.id });
            sfx.missile();
          }
          mouse.fire2 = k.KeyE = false;
        }

        // nhặt vật phẩm
        for (const it of activeItems(sky, now)) {
          if (s.claimed.has(it.key)) continue;
          if (!planeTouches({ ...me, sh: 0 }, it.x, it.y, it.x, it.y, ITEM_TOUCH)) continue;
          s.claimed.add(it.key);
          net.claimItem(it.key, myRole).then(ok => {
            if (!ok || s.round !== round || !s.me.alive) return;
            const m = s.me;
            const until = clock();
            s.tally.items += 1;
            if (it.type === "heal") m.hp = Math.min(cfg.hp, m.hp + cfg.healAmt);
            if (it.type === "ammo") m.ammo = Math.min(ammoCap(cfg), m.ammo + cfg.ammoPick);
            if (it.type === "rapid") m.rapidUntil = until + 8000;
            if (it.type === "triple") m.tripleUntil = until + 8000;
            if (it.type === "shield") { m.shieldUntil = until + cfg.shieldTime * 1000; m.shieldHp = cfg.shieldHp; }
            if (it.type === "missile") m.missileUntil = until + cfg.missileTime * 1000;
            if (it.type === "stealth") { m.stealthUntil = until + (STEALTH_FADE + cfg.stealthTime) * 1000; m.trail = []; m.em = null; sendAcc = 1; sfx.stealth(); }
            else if (it.type === "ammo") sfx.ammo(); else sfx.pickup();
            burst(s.parts, m.x, m.y, 14, [ITEM_TYPES[it.type].color, "#fff"], 140, 2.5);
            s.parts.push({ k: "ring", x: m.x, y: m.y, vx: 0, vy: 0, life: 1, fade: 2.5, s: 8, grow: 40, c: ITEM_TYPES[it.type].color });
          });
        }
      }
      me.flash = Math.max(0, me.flash - dt * 5);
      if (me.alive && !stealthed()) pushTrail(me, dt);

      /* ── Ngoài bo: mất máu mỗi giây, khiên không đỡ ── */
      const inStorm = me.alive && fighting && outsideZone(zone, me.x, me.y);
      if (!inStorm) me.zoneTick = now + 1000; // ra khỏi bo được 1 giây mới bắt đầu mất máu
      else while (me.alive && now >= me.zoneTick) { // while: tab ẩn chạy thưa vẫn trừ đủ
        me.zoneTick += 1000;
        burst(s.parts, me.x, me.y, 8, ["#b06bff", "#e9c8ff"], 120, 2.4);
        damage(cfg.zoneDmg, "zone");
      }

      /* ── Mục tiêu tập bắn ── */
      const hitTarget = (d, amt) => {
        d.hp -= amt;
        d.flash = 1;
        if (d.hp > 0) return;
        d.alive = false;
        d.respawnAt = now + TARGET_RESPAWN_MS;
        s.kills += 1;
        d.trail = [];
        explode(s.parts, d.x, d.y, 1.1);
        shakeAt(d.x, d.y, 6);
        sfx.explode();
      };
      for (const d of s.targets) {
        if (!d.alive && now >= d.respawnAt) { d.alive = true; d.hp = MAX_HP; }
        stepTarget(d, t, dt);
        if (d.alive) pushTrail(d, dt);
      }

      /* ── Máy bay người khác (nội suy) ── */
      const live = liveRef.current;
      if (!practice) for (const role of SLOTS) {
        if (role === myRole || !players?.[role]) continue;
        const L = live[role];
        let d = s.disp[role];
        if (sky.alive?.[role] === undefined) { delete s.disp[role]; continue; }
        if (!L || L.rd !== round) {
          const sp = spawnOf(sky, role);
          const hp = cfgOf(role).hp;
          s.disp[role] = d = d ?? { x: sp.x, y: sp.y, a: sp.a, ship: shipIn(sky, players, role), hp, maxHp: hp, sh: 0, flash: 0, alive: sky.alive[role] };
          d.alive = !!sky.alive[role];
          continue;
        }
        // bù trễ mạng (tối đa 150 ms) để vị trí thấy được sát vị trí thật hơn
        const sinceRecv = tnow - L.recv;
        const age = Math.min(Math.max(sinceRecv, Math.min(now - L.t, sinceRecv + 150)) / 1000, 0.3);
        const tx = L.x + (L.vx || 0) * age;
        const ty = L.y + (L.vy || 0) * age;
        if (!d) s.disp[role] = d = { x: tx, y: ty, a: L.a, ship: shipIn(sky, players, role), hp: L.hp, sh: L.sh, flash: 0, alive: true };
        d.maxHp = cfgOf(role).hp;
        if (L.st && !d.st) d.trail = [];
        d.st = !!L.st;
        if (L.em && L.et !== d.em?.t) { d.em = { k: L.em, t: L.et }; if (now - L.et < 600) sfx.emote(L.em); }
        else if (!L.em) d.em = null;
        stepFade(d, d.st, dt);
        const kf = Math.min(1, dt * 14);
        d.x += (tx - d.x) * kf;
        d.y += (ty - d.y) * kf;
        d.a += angleDiff(d.a, L.a) * kf;
        if (L.hp < d.hp) d.flash = 1;
        d.hp = L.hp;
        d.sh = L.sh;
        d.flash = Math.max(0, d.flash - dt * 5);
        const aliveNow = L.al === 1 && sky.alive[role] !== false;
        if (d.alive && !aliveNow) {
          markDeath(s.replay, t, d.x, d.y);
          d.trail = [];
          explode(s.parts, d.x, d.y, 1.3);
          shakeAt(d.x, d.y, 9);
          sfx.explode();
        }
        d.alive = aliveNow;
        if (d.alive && !d.st) pushTrail(d, dt);
      }

      /* ── Hai máy bay đâm nhau (luật ở skyWarCrash.js) ── */
      // Áp dụng một cú đâm lên máy bay của mình. (nx, ny): hướng mình bị bật ra
      const applyCrash = (who, nx, ny, x, y, at) => {
        me.vx = nx * maxSpeed;
        me.vy = ny * maxSpeed;
        sendAcc = 1; // báo vị trí/máu mới ngay
        if (cfg.collideDmg <= 0) { sfx.bump(); shakeAt(x, y, 3); return; }
        s.tally.rams += 1;
        explode(s.parts, x, y, 0.9);
        sfx.explode();
        if (shieldedAt(me, at, now)) {
          shakeAt(x, y, 5);
          if (hasShield()) breakShield();
        } else {
          shakeAt(x, y, 10);
          damage(cfg.collideDmg, `crash:${who}`);
        }
      };

      // Máy kia đã thấy cú đâm → áp dụng phần của mình. Vẫn xét khi ván vừa chốt để xử hoà.
      const crashes = crashQueueRef.current;
      crashQueueRef.current = [];
      for (const c of crashes) {
        if (!c || c.rd !== round || c.t < s.bornAt || (c.a !== myRole && c.b !== myRole)) continue;
        const iAmA = c.a === myRole;
        const who = iAmA ? c.b : c.a;
        if (!s.crashes.receive(who, c.t) || !me.alive) continue;
        if (sky.endAt && c.t > sky.endAt) continue;
        applyCrash(who, iAmA ? c.nx : -c.nx, iAmA ? c.ny : -c.ny, c.x, c.y, c.t);
      }

      if (me.alive && fighting) {
        const others = [
          ...Object.entries(s.disp).filter(([, d]) => d.alive).map(([role, d]) => [role, role, d]),
          ...s.targets.filter(d => d.alive).map(d => [`t${d.id}`, "target", d]),
        ];
        for (const [key, who, d] of others) {
          const gap = planeGap(myHull(), d);
          const ally = isAlly(sky, myRole, who);
          const isNew = !ally && s.crashes.detect(key, gap, now); // đồng đội chỉ đẩy nhau ra
          if (gap >= 0) continue;
          const dx = me.x - d.x, dy = me.y - d.y, dist = Math.hypot(dx, dy);
          const nx = dist ? dx / dist : 1, ny = dist ? dy / dist : 0;
          // luôn là vật rắn: không bay xuyên qua nhau
          me.x += nx * Math.min(-gap, 8);
          me.y += ny * Math.min(-gap, 8);
          const vn = me.vx * nx + me.vy * ny;
          if (vn < 0) { me.vx -= vn * nx; me.vy -= vn * ny; }
          if (!isNew) continue;
          const x = (me.x + d.x) / 2, y = (me.y + d.y) / 2;
          if (who === "target") hitTarget(d, cfg.collideDmg);
          else net.sendCrash({ a: myRole, b: who, nx: r3(nx), ny: r3(ny), x: r1(x), y: r1(y), t: now, rd: round });
          applyCrash(who, nx, ny, x, y, now);
          if (!me.alive) break;
        }
      }

      /* ── Đạn từ mạng ── */
      const q = shotQueueRef.current;
      shotQueueRef.current = [];
      for (const shot of q) {
        if (!shot || shot.r === myRole || shot.rd !== round) continue;
        const age = Math.max(0, (now - shot.t) / 1000);
        if (shot.m === 2) { // tên lửa đổi mục tiêu giữa đường
          const b = s.bullets.find(x => x.id === shot.id);
          if (!b) continue;
          Object.assign(b, { x: shot.x, y: shot.y, a: shot.a, tg: shot.tg });
          catchUp(b, targetPos(b.tg), Math.min(age, b.life), avoid);
          if (b.tg === myRole && me.alive) sfx.locked();
          continue;
        }
        if (shot.m) {
          if (age >= missileLife) continue;
          const b = { x: shot.x, y: shot.y, a: shot.a, v: MISSILE_SPEED, r: shot.r, life: missileLife - age, m: 1, tg: shot.tg, id: shot.id };
          catchUp(b, targetPos(b.tg), age, avoid);
          s.bullets.push(b);
          sfx.missile();
          if (b.tg === myRole && me.alive) sfx.locked();
          continue;
        }
        if (age >= BULLET_LIFE) continue;
        if (age < 0.15) muzzleFlash(s.parts, shot.x, shot.y, shot.a, lookIn(sky, players, shot.r).light);
        s.bullets.push({
          px: shot.x - Math.cos(shot.a) * MUZZLE, py: shot.y - Math.sin(shot.a) * MUZZLE,
          x: shot.x + Math.cos(shot.a) * cfg.bulletSpeed * age,
          y: shot.y + Math.sin(shot.a) * cfg.bulletSpeed * age,
          a: shot.a, v: cfg.bulletSpeed, r: shot.r, life: BULLET_LIFE - age,
        });
      }

      /* ── Đạn bay ── */
      for (let i = s.bullets.length - 1; i >= 0; i--) {
        const b = s.bullets[i];
        // quét cả đoạn đường đi trong khung này để đạn nhanh không xuyên qua máy bay
        const x0 = b.px ?? b.x, y0 = b.py ?? b.y;
        b.px = b.py = undefined;
        if (b.m) {
          b.swap = (b.swap ?? 0) + dt;
          if (b.r === myRole && b.swap > RETARGET_S) {
            const key = closerTarget(b, targetPos(b.tg), lockable());
            if (key) {
              b.swap = 0;
              b.tg = key;
              net.sendShot({ r: myRole, x: r1(b.x), y: r1(b.y), a: r3(b.a), t: now, rd: round, m: 2, id: b.id, tg: key });
            }
          }
          steerMissile(b, targetPos(b.tg), dt, avoid);
          b.puff = (b.puff ?? 0) + dt;
          if (b.puff > 0.04) {
            b.puff = 0;
            s.parts.push({ k: "smoke", x: b.x - Math.cos(b.a) * 14, y: b.y - Math.sin(b.a) * 14, vx: 0, vy: 0, life: 1, s: 2.5, c: "#dce1e7", fade: 1.6 });
          }
        }
        b.x += Math.cos(b.a) * b.v * dt;
        b.y += Math.sin(b.a) * b.v * dt;
        b.life -= dt;
        const wall = pathBlocked(map, x0, y0, b.x, b.y);
        const x1 = wall?.x ?? b.x, y1 = wall?.y ?? b.y;
        const hits = p => planeTouches(p, x0, y0, x1, y1, b.m ? MISSILE_R : BULLET_R);
        const dmg = b.m ? baseCfg.missileDmg ?? DEFAULT_CFG.missileDmg : cfgOf(b.r).bulletDmg;
        let gone = false;
        if (b.r !== myRole && !isAlly(sky, b.r, myRole) && me.alive && fighting && hits(myHull())) {
          gone = true;
          hitSparks(s.parts, x1, y1);
          if (!sameTeam(sky, myRole, b.r)) {
            if (!b.m) bump(s.tally.hits, b.r);
            bump(s.tally.dmg, b.r, Math.min(dmg, me.hp + (hasShield() ? me.shieldHp : 0)));
          }
          damage(dmg, b.r, b.m ? "missile" : "gun");
        }
        if (!gone) {
          for (const role of Object.keys(s.disp)) {
            const d = s.disp[role];
            if (role === b.r || isAlly(sky, b.r, role) || !d.alive || !hits(d)) continue;
            gone = true;
            hitSparks(s.parts, x1, y1);
            if (b.r === myRole && !sameTeam(sky, myRole, role)) markHit();
            break;
          }
        }
        if (!gone) {
          for (const d of s.targets) {
            if (!d.alive || !hits(d)) continue;
            gone = true;
            hitSparks(s.parts, x1, y1);
            if (b.r === myRole) markHit();
            hitTarget(d, dmg);
            break;
          }
        }
        if (!gone && wall) {
          gone = true;
          burst(s.parts, x1, y1, 5, th.debris, 90, 1.6);
        }
        if (gone && b.m) { explode(s.parts, x1, y1, 0.5); shakeAt(x1, y1, 4); sfx.bump(); }
        if (b.life <= 0) gone = true; // hết giờ bay thì biến mất luôn, tên lửa cũng không nổ
        if (gone) s.bullets.splice(i, 1);
      }

      /* ── Khói khi máy bay yếu máu ── */
      smokeAcc += dt;
      if (smokeAcc > 0.08 && !calm) {
        smokeAcc = 0;
        const smokers = [];
        if (me.alive && !stealthed() && me.hp < cfg.hp * 0.4) smokers.push(me);
        for (const d of Object.values(s.disp)) if (d.alive && !d.st && d.hp < d.maxHp * 0.4) smokers.push(d);
        for (const d of s.targets) if (d.alive && d.hp < 40) smokers.push(d);
        for (const p of smokers) {
          s.parts.push({ k: "smoke", x: p.x - Math.cos(p.a) * 14, y: p.y - Math.sin(p.a) * 14, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, life: 1, s: 3.5, c: p.hp < (p.maxHp ?? cfg.hp) * 0.2 ? "#434a5f" : "#757b9a", fade: 0.9 });
        }
      }
      stepParticles(s.parts, dt);

      const shieldFrac = now < me.shieldUntil && me.shieldHp > 0 ? Math.round((me.shieldHp / cfg.shieldHp) * 100) / 100 : 0;

      /* ── Gửi trạng thái của mình ── */
      sendAcc += dt;
      if (sendAcc >= (me.alive ? 1 / SEND_HZ : 0.5)) {
        sendAcc = 0;
        net.sendLive({
          x: r1(me.x), y: r1(me.y), vx: r1(me.vx), vy: r1(me.vy), a: r3(me.a), hp: Math.round(me.hp),
          al: me.alive ? 1 : 0, sh: shieldFrac, st: me.alive && stealthed() ? 1 : 0, em: me.em?.k ?? 0, et: me.em?.t ?? 0, rd: round, t: now,
        });
      }

      /* ── Việc chậm (1 lần/giây): người rớt mạng, sang ván mới ── */
      slowAcc += dt;
      if (slowAcc >= 1 && !practice) {
        slowAcc = 0;
        if (sky.phase === "fight") {
          for (const role of Object.keys(sky.alive || {})) {
            if (!sky.alive[role] || s.deadSent.has(role)) continue;
            const gone = !players?.[role] || players[role].online === false;
            const idle = zone?.phase === "closed" && role !== myRole && now - (liveRef.current[role]?.t ?? sky.startAt) > ZONE_IDLE_MS;
            if (!gone && !idle) continue;
            s.deadSent.add(role);
            net.markDead(role, round).then(ok => { if (ok) net.sendFeed(`${nameOf(role)} ${gone ? "mất kết nối" : "chết ngoài bo"}`, round); });
          }
        }
        if (sky.phase === "roundEnd" && now >= (sky.endAt ?? 0) + ROUND_END_MS) net.nextRound(round, players);
      }

      /* ── Vẽ ── */
      const planes = [
        ...s.targets.filter(d => d.alive).map(d => [d, d.colors]),
        ...Object.entries(s.disp).filter(([, d]) => d.alive).map(([role, d]) => [d, lookIn(sky, players, role)]),
      ];
      const meDraw = { ...me, maxHp: cfg.hp, sh: shieldFrac, mate: true };
      // độ rõ: địch tàng hình mờ dần tới mất hẳn; mình và đồng đội thì vẫn thấy mờ mờ
      const seen = p => { const f = p.fade ?? 1; return p.mate ? 0.4 + 0.6 * f : f; };
      for (const [role, d] of Object.entries(s.disp)) d.mate = sameTeam(sky, myRole, role);
      if (me.alive) planes.push([meDraw, lookIn(sky, players, myRole)]);
      if (!practice) {
        record(s.replay, t, {
          now, zone, parts: s.parts, items: activeItems(sky, now),
          planes: [...Object.entries(s.disp).filter(([, d]) => d.alive), ...(me.alive ? [[myRole, meDraw]] : [])]
            .map(([role, p]) => ({ key: role, p, col: lookIn(sky, players, role), name: nameOf(role), isMe: role === myRole, team: !!sky.teams, alpha: seen(p) })),
          bullets: s.bullets.map(b => ({ b, col: lookIn(sky, players, b.r) })),
        });
        if (sky.phase !== "fight" && !s.ended) { s.ended = true; startReplay(s.replay, t); }
      }
      const chased = me.alive && !vanished(me) && s.bullets.some(b => b.m && b.tg === myRole);
      if (replay === "play") drawReplay(g, s.replay, map, t, calm, () => sfx.explode());
      else {
        for (const [p, col] of planes) if (seen(p) > 0) drawShadow(g, p, col, seen(p));
        for (const it of activeItems(sky, now)) drawItem(g, it, t, now);
        for (const [p] of planes) drawTrail(g, p, th.trail);
        for (const b of s.bullets) if (b.m) drawMissile(g, b); else drawBullet(g, b, lookIn(sky, players, b.r));
        for (const [p, col] of planes) drawPlane(g, p, col, t, seen(p));
        drawParticles(g, s.parts);
        drawWeather(g, map, t, calm);
        for (const d of s.targets) if (d.alive) drawPlaneLabel(g, d, "Mục tiêu", TARGET_COLORS, false);
        for (const [role, d] of Object.entries(s.disp)) {
          if (!d.alive || seen(d) <= 0) continue;
          g.globalAlpha = seen(d);
          drawPlaneLabel(g, d, nameOf(role), lookIn(sky, players, role), false, !!sky.teams);
          g.globalAlpha = 1;
        }
        if (me.alive) drawPlaneLabel(g, meDraw, nameOf(myRole), lookIn(sky, players, myRole), true, !!sky.teams);

        // có tên lửa: đánh dấu kẻ sẽ bị khoá. Đang bị tên lửa bám: khung đỏ nhấp nháy quanh mình
        if (me.alive && fighting && now < me.missileUntil) {
          const key = pickLock(me, lockable());
          if (key) drawLock(g, targetPos(key), t, false);
        }
        if (chased) drawLock(g, me, t, !calm);

        for (const [p] of planes) drawEmote(g, p, now);
        if (mouse.has) drawCrosshair(g, mouse.x, mouse.y, t - s.hitAt < HIT_MARK_S);
      }

      /* ── Rung màn hình (CSS transform, không vẽ lại) ── */
      if (s.shake > 0.2) {
        const k = canvas.clientWidth / W;
        const sx = (Math.random() - 0.5) * 2 * s.shake * k, sy = (Math.random() - 0.5) * 2 * s.shake * k;
        canvas.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(1.03)`;
        s.shaking = true;
        s.shake = Math.max(0, s.shake - dt * 28);
      } else if (s.shaking) {
        canvas.style.transform = "";
        s.shaking = false;
      }

      /* ── HUD (DOM) — ~7 lần/giây ── */
      hudAcc += dt;
      const shown = `${s.ended}/${replay}`;
      if (shown !== s.replayShown) { s.replayShown = shown; hudAcc = 1; } // đổi cảnh thì cập nhật ngay
      if (hudAcc > 0.15) {
        hudAcc = 0;
        const hp = { [myRole]: me.hp };
        const alive = { [myRole]: me.alive };
        for (const [role, d] of Object.entries(s.disp)) { hp[role] = d.hp; alive[role] = d.alive; }
        setHud({
          hp, alive, now, ended: s.ended ? round : 0, replay: replayState(s.replay, t), ammo: me.ammo, chased, unfocused: !document.hasFocus(),
          zone: fighting && zone ? { ...zone, out: inStorm } : null,
          underTop: me.alive && me.y < 130 && Math.abs(me.x - W / 2) < 260,
          underHud: me.alive && me.y > H - 120 && me.x < 420, underFeed: me.alive && me.y < 190 && me.x > W - 420, kills: s.kills, unlimited,
          eff: {
            rapid: Math.max(0, Math.ceil((me.rapidUntil - now) / 1000)),
            triple: Math.max(0, Math.ceil((me.tripleUntil - now) / 1000)),
            shield: Math.max(0, Math.ceil((me.shieldUntil - now) / 1000)),
            shieldHp: me.shieldHp,
            missile: Math.max(0, Math.ceil((me.missileUntil - now) / 1000)),
            stealth: Math.max(0, Math.ceil((me.stealthUntil - now) / 1000)),
          },
        });
      }
    };
    raf = requestAnimationFrame(frame);
    // Tab bị ẩn thì trình duyệt ngừng gọi frame → vẫn chạy mỗi giây một nhịp để không thành bất tử
    const hiddenTick = setInterval(() => {
      if (!document.hidden) return;
      cancelAnimationFrame(raf);
      frame(performance.now());
    }, 1000);
    return () => { clearInterval(hiddenTick); cancelAnimationFrame(raf); timers.forEach(clearTimeout); canvas.style.transform = ""; };
  }, [roomId, myRole, practice]);

  /* ════════ UI ════════ */
  const teams = sky?.teams;
  const roles = SLOTS.filter(r => sky?.alive?.[r] !== undefined || (sky?.wins?.[r] !== undefined && players?.[r]));
  const now = hud.now || clockOf(practice)();
  const countdown = sky?.phase === "fight" && now < sky.startAt ? Math.ceil((sky.startAt - now) / 1000) : 0;
  // chơi lại: chạy hiệu ứng trước, xong mới đếm ngược
  const restarted = !practice && !!sky?.was && countdown > 0;
  const restarting = restarted && now < sky.startAt - COUNTDOWN_MS;
  const roundNo = (sky?.round ?? 1) - (sky?.first ?? 1) + 1;
  const nameOf = r => players?.[r]?.name ?? r;
  const meDead = sky?.phase === "fight" && !countdown && hud.alive[myRole] === false;
  const recentFeed = feed.filter(f => (practice || f.rd === sky?.round) && now - f.t < 6000);
  const sideName = side => (teams ? teamInfo(cfg, side).name : nameOf(side));
  const matesOf = r => roles.filter(x => sameTeam(sky, r, x));
  const liveMates = matesOf(myRole).filter(r => sky.alive[r] && hud.alive[r] !== false).map(nameOf);
  const cantRematch = sky?.phase === "matchEnd" ? startProblem(players, sky.cfg) : null;
  const agreed = !!sky?.again?.[myRole];
  const waitingFor = sky?.phase === "matchEnd" ? notAgreed(sky, players) : [];
  const voters = onlineRoles(players).length;
  const standings = (teams ? TEAM_IDS : SLOTS).filter(r => sky?.wins?.[r] !== undefined)
    .sort((a, b) => (b === sky.matchWinner) - (a === sky.matchWinner) || (sky.wins[b] ?? 0) - (sky.wins[a] ?? 0));
  const cfg = sky?.cfg ?? DEFAULT_CFG;
  const unlimited = hud.unlimited ?? (cfg.ammoStart === 0 || (practice && infAmmo));
  const winsNeed = cfg.wins;
  const myCfg = shipCfg(cfg, shipIn(sky, players, myRole));
  const lowHp = phase === "fight" && hud.alive[myRole] && hud.hp[myRole] > 0 && hud.hp[myRole] < myCfg.hp * LOW_HP;
  const isHost = onlineRoles(players)[0] === myRole; // người vào sớm nhất còn online, như ở phòng chờ
  const changeCfg = (key, value) => {
    // đọc cfg mới nhất (không dùng bản trong closure, tránh ghi đè khi đổi liên tiếp)
    setLocalRef.current?.(m => {
      const next = normCfg({ ...m.sky.cfg, [key]: value });
      saveCfgLocal(next);
      // đổi bản đồ → sang ván mới trên map đó; chỉ số khác áp dụng ngay
      return key === "map"
        ? { ...m, sky: practiceSky(m.sky.round + 1, next, m.sky.map) }
        : { ...m, sky: { ...m.sky, cfg: next } };
    });
  };
  const zone = hud.zone;
  // thông báo lớn hiện vài giây khi bo sắp thu và khi vừa bắt đầu thu
  const zoneNews = zone?.phase === "warn" ? `Bo sẽ thu về ${zonePlace(zone.x, zone.y)}`
    : zone?.phase === "shrink" && cfg.zoneTime * 1000 - zone.left < 5000 ? `Bo bắt đầu thu về ${zonePlace(zone.x, zone.y)}!` : null;
  const outOfAmmo = !unlimited && hud.ammo <= 0 && !meDead && !countdown;

  // hết ván: chờ vòng lặp game quyết định có phát lại hay không rồi mới hiện bảng
  const ended = (phase === "roundEnd" || phase === "matchEnd") && hud.ended === sky.round;
  const replaying = ended && !!hud.replay;
  const roundResult = !sky?.roundWinner ? "Hoà, không ai sống sót"
    : sky.roundWinner === mySide ? `${teams ? "Phe bạn" : "Bạn"} thắng ván này!` : `${sideName(sky.roundWinner)} thắng ván ${roundNo}`;

  const act = async fn => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  // ô của ván vừa thắng để trống tới khi bảng điểm hiện ra, rồi đổ màu cùng lúc với bảng
  const pips = side => (
    <WinPips wins={sky?.wins?.[side] ?? 0} need={winsNeed} was={restarted ? sky.was[side] ?? 0 : 0}
      fresh={phase === "fight" || sky?.roundWinner !== side ? null : ended && !replaying ? "fill" : "hold"} />
  );
  const board = (phase === "roundEnd" || phase === "matchEnd") && (
    <MatchStats key={sky.round} stats={stats} mid={sky.mid ?? null} round={sky.round} winner={sky.roundWinner ?? null}
      need={winsNeed} teams={!!teams} myRole={myRole} full={phase === "matchEnd"} again={phase === "matchEnd" ? sky.again : null}
      groups={standings.map(side => ({
        side, name: sideName(side) + (teams && side === mySide ? " (phe bạn)" : ""), wins: sky.wins[side] ?? 0,
        color: teams ? teamInfo(cfg, side).body : lookIn(sky, players, side).body,
        rows: (teams ? SLOTS.filter(r => teams[r] === side) : [side]).map(r => ({ role: r, name: nameOf(r), color: lookIn(sky, players, r).body })),
      }))} />
  );
  const playerCard = r => {
    const maxHp = shipCfg(cfg, shipIn(sky, players, r)).hp;
    const hp = Math.max(0, Math.round(hud.hp[r] ?? maxHp));
    const dead = sky?.alive?.[r] === false || hud.alive[r] === false;
    const offline = players?.[r]?.online === false;
    const wins = sky?.wins?.[r] ?? 0;
    const look = lookIn(sky, players, r);
    const avatar = players?.[r]?.avatar;
    const photo = avatar === NO_AVATAR ? "" : avatar;
    const showWins = !practice && !teams; // chia phe thì ván thắng ghi ở đầu cột của phe
    return (
      <div key={r} role="listitem" className={`sw-pcard${dead ? " dead" : ""}${r === myRole ? " me" : ""}`}
        style={{ "--pc": look.body }}
        aria-label={`${nameOf(r)}${r === myRole ? " (bạn)" : ""}: ${dead ? "đã bị hạ" : `${hp} máu`}${showWins ? `, thắng ${wins}/${winsNeed} ván` : ""}${offline ? ", mất kết nối" : ""}`}>
        {photo ? <UserAvatar name={nameOf(r)} avatar={photo} className="sw-av" />
          : <span className="sw-av sw-pilot"><PilotIcon look={look} /></span>}
        <div className="sw-pinfo" aria-hidden="true">
          <div className="sw-pname">{r === myRole && <YouIcon />}<span>{nameOf(r)}</span>{offline && <span className="sw-off">offline</span>}</div>
          <div className="sw-hp"><div className="sw-hp-fill" style={{ transform: `scaleX(${dead ? 0 : Math.min(1, hp / maxHp)})` }} /></div>
          {showWins && pips(r)}
        </div>
      </div>
    );
  };

  return (
    <div className={`sw-game${teams ? " teams" : ""}`}>
      <div className="sw-scorebar" role={teams ? undefined : "list"} aria-label={teams ? undefined : "Người chơi"}>
        {teams ? TEAM_IDS.map(id => (
          <section key={id} className="sw-team" style={{ "--tc": teamInfo(cfg, id).body, "--pc": teamInfo(cfg, id).body }}
            aria-label={`${teamInfo(cfg, id).name}${id === mySide ? " (phe bạn)" : ""}, thắng ${sky.wins?.[id] ?? 0}/${winsNeed} ván`}>
            <div className="sw-team-head" aria-hidden="true">
              {id === mySide && <YouIcon />}<span>{teamInfo(cfg, id).name}</span>
              {pips(id)}
            </div>
            <div className="sw-team-cards" role="list">{roles.filter(r => teams[r] === id).map(playerCard)}</div>
          </section>
        )) : roles.map(playerCard)}
        {practice && (
          <>
            <div className="sw-chip" role="status">Đã hạ <strong>{hud.kills}</strong> mục tiêu</div>
            <button className="sw-btn" aria-pressed={infAmmo} onClick={() => setInfAmmo(v => !v)}>
              Đạn vô hạn: {infAmmo ? "Bật" : "Tắt"}
            </button>
            <button className="sw-btn" disabled={!!sky.zoneAt}
              onClick={() => setLocalRef.current?.(m => ({ ...m, sky: { ...m.sky, zoneAt: Date.now() + 5000 } }))}>
              Thử bo
            </button>
            <button className="sw-btn sw-btn-ghost" onClick={onLeave}>Thoát phòng tập</button>
          </>
        )}
        {canLock && (
          <button className="sw-btn sw-btn-sm" aria-pressed={lockOn} title="Giữ chuột trong khung game. Bấm Esc để nhả."
            onClick={() => { const v = !lockOn; setLockOn(v); try { localStorage.setItem(LOCK_KEY, v ? "1" : "0"); } catch { /* ignore */ } }}>
            Khoá chuột: {lockOn ? "Bật" : "Tắt"}
          </button>
        )}
        <MusicButton />
        <button className="sw-icon-btn" onClick={() => { const v = !muted; setMuted(v); setMutedState(v); refreshMusic(); }}
          title={muted ? "Bật âm thanh" : "Tắt hết âm thanh, cả nhạc"} aria-label={muted ? "Bật âm thanh" : "Tắt hết âm thanh"} aria-pressed={muted}>
          <SpeakerIcon muted={muted} />
        </button>
      </div>

      <div className={`sw-stage${replaying ? " replay" : ""}`}>
        <canvas ref={canvasRef} className="sw-canvas" role="img" tabIndex={-1} onContextMenu={e => e.preventDefault()}
          aria-label="Chiến trường Sky War nhìn từ trên cao. WASD hoặc mũi tên để bay, rê chuột để ngắm, chuột trái để bắn, chuột phải hoặc E để phóng tên lửa." />

        <div className={`sw-feed${hud.underFeed ? " under" : ""}`} aria-live="polite">
          {recentFeed.map(f => <div key={f.id} className="sw-feed-row">{f.text}</div>)}
        </div>

        <div className={`sw-effects${hud.underHud ? " under" : ""}`} aria-label="Đạn và hiệu ứng">
          <span className={`sw-ammo${outOfAmmo ? " empty" : hud.ammo <= 8 && !unlimited ? " low" : ""}`} style={{ "--ic": ITEM_TYPES.ammo.color }}
            role="img" aria-label={unlimited ? "Đạn vô hạn" : `Còn ${hud.ammo} viên đạn, tối đa ${ammoCap(myCfg)}`}>
            <PixelSprite i={ITEM_TYPES.ammo.tile} className="sw-bullet-ic" />
            <b className="sw-ammo-n">{unlimited ? "∞" : hud.ammo}</b>
            {!unlimited && <small className="sw-ammo-max">/{ammoCap(myCfg)}</small>}
          </span>
          {hud.eff.missile > 0 && <span style={{ "--ic": ITEM_TYPES.missile.color }}><ItemIcon type="missile" />Tên lửa {hud.eff.missile}s · chuột phải</span>}
          {hud.eff.stealth > 0 && <span style={{ "--ic": ITEM_TYPES.stealth.color }}><ItemIcon type="stealth" />Tàng hình {hud.eff.stealth}s</span>}
          {hud.eff.shield > 0 && <span style={{ "--ic": ITEM_TYPES.shield.color }}><PixelSprite i={ITEM_TYPES.shield.tile} scale={1.5} />Khiên {hud.eff.shield}s · {hud.eff.shieldHp}/{cfg.shieldHp}</span>}
          {hud.eff.rapid > 0 && <span style={{ "--ic": ITEM_TYPES.rapid.color }}><PixelSprite i={ITEM_TYPES.rapid.tile} scale={1.5} />Bắn nhanh {hud.eff.rapid}s</span>}
          {hud.eff.triple > 0 && <span style={{ "--ic": ITEM_TYPES.triple.color }}><PixelSprite i={ITEM_TYPES.triple.tile} scale={1.5} />Đạn chùm {hud.eff.triple}s</span>}
        </div>

        {sky?.phase === "fight" && (hud.unfocused || (canLock && lockOn && !locked)) && (
          <div className="sw-banner sw-lockhint" role="status">{hud.unfocused ? "Bấm vào màn hình để điều khiển" : "Bấm vào màn hình để khoá chuột"}</div>
        )}

        {restarted && <RestartWipe key={sky.round} title={restarting} />}
        {countdown > 0 && !restarting && (
          <div className="sw-overlay sw-countdown" role="status">
            <div className="sw-round-label">{practice ? (sky.round > 1 ? "Hồi sinh" : "Phòng tập") : `Ván ${roundNo}`}</div>
            <div className="sw-map-label">{getMap(sky.map).name}</div>
            {teams?.[myRole] && (
              <div className="sw-team-label" style={{ "--tc": teamInfo(cfg, mySide).body }}>
                Bạn ở {teamInfo(cfg, mySide).name}{matesOf(myRole).length ? `, cùng ${matesOf(myRole).map(nameOf).join(", ")}` : ""}
              </div>
            )}
            <div className="sw-count" key={countdown}>{countdown}</div>
          </div>
        )}

        {sky?.phase === "fight" && !countdown && (
          <div className={`sw-top${hud.underTop ? " under" : ""}`}>
            {zone && (
              <div className={`sw-zone ${zone.phase}`} role="timer" aria-label={zone.phase === "closed" ? "Bo đã đóng" : `${zone.phase === "shrink" ? "Bo đóng hết sau" : "Bo thu sau"} ${mmss(zone.left)}`}>
                <span>{zone.phase === "closed" ? "Bo đã đóng" : zone.phase === "shrink" ? "Bo đang thu" : "Bo thu sau"}</span>
                {zone.phase !== "closed" && <b>{mmss(zone.left)}</b>}
              </div>
            )}
            {zoneNews && <div className="sw-banner sw-banner-zone" role="status" key={zone.phase}>{zoneNews}</div>}
            {zone?.out && !meDead && <div className="sw-banner sw-banner-warn" role="status">Ngoài bo! −{cfg.zoneDmg} máu/giây</div>}
            {meDead && (
              <div className="sw-banner" role="status">
                {practice ? "Máy bay bị hạ, sắp hồi sinh…"
                  : liveMates.length ? `Bạn đã bị hạ, ${liveMates.join(", ")} vẫn đang chiến đấu` : "Bạn đã bị hạ, xem nốt ván này"}
              </div>
            )}
            {hud.chased && <div className="sw-banner sw-banner-warn" role="status">Tên lửa đang bám bạn!</div>}
            {outOfAmmo && (
              <div className="sw-banner sw-banner-warn" role="status">Hết đạn · nhặt hộp đạn</div>
            )}
          </div>
        )}

        {lowHp && <div className="sw-lowhp" aria-hidden="true" />}

        {replaying && (
          <div className="sw-replay" role="status">
            <span className="sw-replay-tag">{hud.replay === "play" ? "Phát lại" : ""}</span>
            <strong>{roundResult}</strong>
            <span className="sw-replay-side">
              {phase === "matchEnd" && <button className="sw-btn sw-btn-sm" onClick={() => skipRef.current?.()}>Bỏ qua</button>}
            </span>
          </div>
        )}

        {phase === "roundEnd" && ended && !replaying && (
          <div className="sw-overlay" role="status">
            <div className="sw-card">
              <h2 className="sw-card-title">{roundResult}</h2>
              {board}
              <p className="sw-card-sub">Ván tiếp theo bắt đầu ngay sau đây…</p>
            </div>
          </div>
        )}

        {phase === "matchEnd" && ended && !replaying && (
          <div className="sw-overlay">
            <div className="sw-card" role="dialog" aria-labelledby="sw-match-title">
              {!teams && <TrophyIcon />}
              <h2 className="sw-card-title" id="sw-match-title" role="status">
                {sky.matchWinner === mySide ? `${teams ? "Phe bạn" : "Bạn"} vô địch!` : sky.matchWinner ? `${sideName(sky.matchWinner)} vô địch!` : "Trận đấu kết thúc"}
              </h2>
              {board}
              {cantRematch && <p className="sw-card-sub">Chưa chơi lại được: {cantRematch.toLowerCase()}</p>}
              {!cantRematch && (
                <p className="sw-card-sub" role="status">
                  {waitingFor.length === voters ? "Cả phòng cùng xác nhận thì chơi lại"
                    : waitingFor.length ? `Chờ ${waitingFor.map(r => (r === myRole ? "bạn" : nameOf(r))).join(", ")} xác nhận chơi lại` : "Đủ người, bắt đầu!"}
                </p>
              )}
              <div className="sw-card-actions">
                <button className={`sw-btn${agreed ? "" : " sw-btn-primary"}`} disabled={busy || !!cantRematch} aria-pressed={agreed}
                  onClick={() => act(() => voteRematch(roomId, myRole, !agreed))}>{agreed ? "Huỷ chơi lại" : "Chơi lại"} ({voters - waitingFor.length}/{voters})</button>
                {isHost && <button className="sw-btn" disabled={busy} title="Đưa cả phòng về phòng chờ"
                  onClick={() => act(() => backToLobby(roomId, players))}>Về phòng chờ</button>}
                <button className="sw-btn sw-btn-ghost" onClick={onLeave}>Thoát</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {practice && (
        <div className="sw-drops" role="group" aria-label="Thả vật phẩm để thử">
          <span>Thả:</span>
          {Object.entries(ITEM_NAMES).map(([type, name], i) => (
            <button key={type} className="sw-btn sw-btn-sm" onClick={() => dropRef.current?.(type)} title={`Phím ${DROP_DIGITS[i]}`}>
              <kbd aria-hidden="true">{DROP_DIGITS[i]}</kbd><ItemIcon type={type} />{name}
            </button>
          ))}
        </div>
      )}

      <div className="sw-help" aria-hidden="true">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> bay</span>
        <span>Rê chuột: ngắm</span>
        <span>Chuột trái / <kbd>Space</kbd>: bắn</span>
        <span>Chuột phải / <kbd>E</kbd>: phóng tên lửa</span>
        {EMOTES.map(e => <span key={e.key} className="sw-emote"><kbd>{e.key}</kbd><BitIcon rows={e.rows} colors={EMOTE_COLORS} size={2} />{e.name}</span>)}
        {canLock && lockOn && <span><kbd>Esc</kbd> nhả chuột</span>}
        <span>Đâm nhau: mỗi bên −{cfg.collideDmg} máu</span>
        {teams && <span>Bắn trúng, đâm trúng đồng đội: {cfg.friendly ? "có mất máu" : "không sao"}</span>}
        <span className="sw-legend">
          {Object.entries(ITEM_TYPES).filter(([k]) => k !== "ammo" || cfg.ammoStart > 0).map(([k, v]) => (
            <i key={k}>
              <ItemIcon type={k} />
              {k === "ammo" ? `Băng đạn +${myCfg.ammoPick}` : k === "stealth" ? `Tàng hình ${cfg.stealthTime}s, bắn không lộ` : k === "missile" ? `Tên lửa đuổi −${cfg.missileDmg} máu, phóng trong ${cfg.missileTime}s, đuổi ${cfg.missileLife}s` : k === "heal" ? `Hồi máu +${cfg.healAmt}` : k === "shield" ? `Khiên ${cfg.shieldTime}s · đỡ ${cfg.shieldHp} sát thương đạn` : v.label}
            </i>
          ))}
        </span>
      </div>

      {practice && (
        <PlanePicker players={players} role={myRole} cfg={{ ...cfg, mode: "solo" }}
          onPick={ship => { saveShipLocal(ship); setLocalRef.current?.(m => ({ ...m, players: { [myRole]: { ...m.players[myRole], ship } } })); }} />
      )}
      {practice && (
        <SkyWarSettings practice cfg={cfg} onChange={changeCfg}
          onReset={() => { saveCfgLocal(resetCfg(cfg)); setLocalRef.current?.(m => ({ ...m, sky: practiceSky(m.sky.round + 1, resetCfg(cfg), m.sky.map) })); }}
          title="Chỉ số phòng tập" note="Đổi là áp dụng ngay. Lần sau tạo phòng sẽ dùng lại bộ số này." />
      )}
    </div>
  );
}
