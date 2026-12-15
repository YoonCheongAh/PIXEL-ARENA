import { useEffect, useRef, useState } from "react";
import { ref, onValue, onChildAdded } from "firebase/database";
import { db, serverNow } from "../firebase";
import UserAvatar from "../components/UserAvatar";
import { prefersReducedMotion } from "../shared/gameUi";
import {
  W, H, MAX_HP, PLANE_R, ACCEL, MAX_SPEED, DRAG, AIM_SPEED, BULLET_LIFE,
  BUMP_COOLDOWN, RAPID_MULT, TRIPLE_SPREAD, ITEM_R, ITEM_TYPES, TARGET_COLORS,
  pathBlocked, planeGap, planeTouches, planeTerrainHit, activeItems, drawMap, drawZone, drawClouds, drawWeather,
  drawPlane, drawPlaneLabel, drawShadow, pushTrail, drawTrail, drawBullet, drawItem, drawCrosshair, drawParticles,
  burst, explode, muzzleFlash, hitSparks, stepParticles, makeTargets, stepTarget,
} from "./skyWarEngine";
import {
  SLOTS, TEAM_IDS, teamInfo, lookIn, shipIn, sideOf, sameTeam, isAlly, spawnOf, startProblem,
} from "./skyWarTeams";
import { getMap, resolveMap } from "./skyWarMaps";
import { makeCrashBook, shieldedAt } from "./skyWarCrash";
import { zoneAt, zonePlace, outsideZone } from "./skyWarZone";
import { loadSprites, spritesReady } from "./skyWarSprites";
import PixelSprite from "./PixelSprite";
import { TrophyIcon, SpeakerIcon, PilotIcon } from "./SkyWarArt";
import { DEFAULT_CFG, normCfg, resetCfg, ammoCap, loadSavedCfg, saveCfgLocal, saveShipLocal } from "./skyWarConfig";
import SkyWarSettings from "./SkyWarSettings";
import PlanePicker from "./PlanePicker";
import {
  markDead, nextRound, rematch, backToLobby, claimItem, sendLive, sendShot, sendCrash, sendFeed,
  ROUND_END_MS,
} from "./skyWarService";
import { sfx, isMuted, setMuted } from "./skyWarSound";

const NO_AVATAR = "/none.png"; // ảnh mặc định của web (AuthContext) → thay bằng đầu phi công
const SEND_HZ = 15;
const RESPAWN_MS = 1500;
const TARGET_RESPAWN_MS = 2500;
const MUZZLE = 26;    // đạn xuất hiện trước tâm máy bay
const BULLET_R = 4;
const ITEM_TOUCH = ITEM_R + 6; // chạm vòng ngoài của vật phẩm là nhặt
const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
const ZONE_IDLE_MS = 5000; // bo đã đóng mà máy kia im lặng chừng này (tab bị ẩn) → tính là chết
const mmss = ms => { const n = Math.ceil(ms / 1000); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
const r1 = v => Math.round(v * 10) / 10;
const r3 = v => Math.round(v * 1000) / 1000;

function angleDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function freshMe(role, sky, players, alive, cfg) {
  const s = spawnOf(sky, role);
  return {
    ship: shipIn(sky, players, role),
    x: s.x, y: s.y, vx: 0, vy: 0, a: s.a, hp: cfg.hp, alive, cd: 0, flash: 0, ammo: cfg.ammoStart,
    lastBump: 0, rapidUntil: 0, tripleUntil: 0, shieldUntil: 0, shieldHp: 0, shieldEnd: 0, zoneTick: 0,
  };
}

/** Phòng tập chạy offline → dùng giờ máy; online dùng giờ server để các máy khớp nhau */
const clockOf = practice => (practice ? Date.now : serverNow);

function practiceSky(round, cfg, prevMap) {
  return {
    round, cfg, map: resolveMap(cfg.map, prevMap), phase: "fight", startAt: Date.now() + 1000, seed: Math.floor(Math.random() * 1e9),
    alive: { player1: true }, wins: {}, free: true, // free: bo chỉ chạy khi bấm "Thử bo"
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
  const keysRef = useRef({});
  const mouseRef = useRef({ x: 0, y: 0, has: false, down: false });
  const liveRef = useRef({});
  const shotQueueRef = useRef([]);
  const crashQueueRef = useRef([]);
  const [infAmmo, setInfAmmo] = useState(true);
  const infAmmoRef = useRef(infAmmo);
  const [hud, setHud] = useState({ hp: {}, alive: {}, eff: {}, ammo: 0, kills: 0, now: 0 });
  const [feed, setFeed] = useState([]);
  const [muted, setMutedState] = useState(isMuted());
  const [busy, setBusy] = useState(false);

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
    return () => { offLive(); offShots(); offCrash(); offFeed(); };
  }, [roomId, practice]);

  /* ── Bàn phím (di chuyển) + chuột (ngắm, bắn) ── */
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const canvas = canvasRef.current;
    const down = e => {
      if (!GAME_KEYS.has(e.code)) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      keysRef.current[e.code] = true;
    };
    const up = e => { if (GAME_KEYS.has(e.code)) keysRef.current[e.code] = false; };
    const toWorld = e => {
      const r = canvas.getBoundingClientRect();
      const m = mouseRef.current;
      m.x = ((e.clientX - r.left) / r.width) * W;
      m.y = ((e.clientY - r.top) / r.height) * H;
      m.has = true;
    };
    const pDown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      toWorld(e);
      mouseRef.current.down = true;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    const pUp = e => { if (e.button === 0) mouseRef.current.down = false; };
    const clear = () => { keysRef.current = {}; mouseRef.current.down = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    window.addEventListener("pointermove", toWorld);
    window.addEventListener("pointerup", pUp);
    canvas.addEventListener("pointerdown", pDown);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pointermove", toWorld);
      window.removeEventListener("pointerup", pUp);
      canvas.removeEventListener("pointerdown", pDown);
    };
  }, []);

  /* ── Âm báo kết thúc ván ── */
  const phase = sky?.phase;
  const roundWinner = sky?.roundWinner;
  const mySide = sideOf(sky, myRole);
  useEffect(() => {
    if ((phase === "roundEnd" || phase === "matchEnd") && roundWinner === mySide) sfx.win();
  }, [phase, roundWinner, mySide]);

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
      sendLive() {}, sendShot() {}, sendCrash() {}, nextRound() {},
      sendFeed: (text, rd) => setFeed(f => [...f.slice(-4), { id: `p${feedId++}`, text, rd, t: Date.now() }]),
    } : {
      markDead: (role, round, byCrash) => markDead(roomId, role, round, byCrash),
      claimItem: (key, role) => claimItem(roomId, key, role),
      sendLive: st => sendLive(roomId, myRole, st),
      sendShot: shot => sendShot(roomId, shot),
      sendCrash: crash => sendCrash(roomId, crash),
      sendFeed: (text, rd) => sendFeed(roomId, text, rd),
      nextRound: (round, pl) => nextRound(roomId, round, pl),
    };

    const s = {
      round: null, me: freshMe(myRole, null, null, false, DEFAULT_CFG), bullets: [], parts: [], disp: {},
      claimed: new Set(), deadSent: new Set(), lastBeep: null, emptyAt: 0, kills: 0,
      targets: [], mapId: null, shake: 0, shaking: false, crashes: makeCrashBook(), bornAt: clock(),
    };
    // rung màn hình khi có vụ nổ — càng gần máy bay của mình càng rung mạnh
    const shakeAt = (x, y, amt) => {
      if (calm) return;
      const d = Math.hypot(x - s.me.x, y - s.me.y);
      s.shake = Math.min(14, s.shake + amt * Math.max(0.25, 1 - d / 800));
    };
    let raf = 0;
    let last = performance.now();
    let sendAcc = 0, slowAcc = 0, hudAcc = 0, smokeAcc = 0;
    const nameOf = role => metaRef.current.players?.[role]?.name ?? role;

    const resetRound = (sky, players) => {
      s.round = sky.round;
      s.me = freshMe(myRole, sky, players, !!sky.alive?.[myRole], normCfg(sky.cfg));
      s.bullets = [];
      s.disp = {};
      s.claimed = new Set();
      s.crashes = makeCrashBook();
      s.zonePhase = null;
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
      drawMap(g, map, t, calm);
      drawClouds(g, map, t);
      if (!sky) return;
      if (s.round !== sky.round) resetRound(sky, players);
      const zone = zoneAt(sky, sky.phase === "fight" ? now : sky.endAt ?? now); // hết ván thì bo đứng yên
      drawZone(g, zone, t, calm);

      const me = s.me;
      me.ship = shipIn(sky, players, myRole); // phòng tập đổi máy bay được ngay khi đang bay
      const round = s.round;
      const fighting = sky.phase === "fight" && now >= sky.startAt;
      const cfg = sky.cfg ?? DEFAULT_CFG; // đã chuẩn hoá khi tạo ván
      const unlimited = cfg.ammoStart === 0 || (practice && infAmmoRef.current);
      const maxSpeed = cfg.speed, accel = ACCEL * (cfg.speed / MAX_SPEED);
      const fireCd = 1 / cfg.fireRate;
      if (me.alive && sky.alive?.[myRole] === false) me.alive = false;

      /* Đếm ngược */
      if (sky.phase === "fight" && now < sky.startAt) {
        const sec = Math.ceil((sky.startAt - now) / 1000);
        if (sec !== s.lastBeep) { s.lastBeep = sec; sfx.beep(false); }
      } else if (sky.phase === "fight" && s.lastBeep !== 0 && s.lastBeep !== null) {
        s.lastBeep = 0; sfx.beep(true);
      }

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
      const damage = (amt, by) => {
        if (!me.alive) return;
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
        me.hp = Math.max(0, me.hp - amt);
        me.flash = 1;
        if (!isCrash) sfx.hit();
        if (me.hp <= 0) {
          me.alive = false;
          me.trail = [];
          explode(s.parts, me.x, me.y, 1.3);
          shakeAt(me.x, me.y, 12);
          sfx.explode();
          net.markDead(myRole, round, isCrash);
          const other = isCrash ? by.slice(6) : null;
          net.sendFeed(by === "zone" ? `${nameOf(myRole)} chết ngoài bo`
            : other === "target" ? `${nameOf(myRole)} đâm vào mục tiêu`
            : other ? `${nameOf(myRole)} đâm vào ${sameTeam(sky, myRole, other) ? "đồng đội " : ""}${nameOf(other)}`
            : `${nameOf(by)} ${sameTeam(sky, myRole, by) ? "bắn nhầm đồng đội" : "bắn hạ"} ${nameOf(myRole)}`, round);
          net.sendLive({ x: r1(me.x), y: r1(me.y), vx: 0, vy: 0, a: r3(me.a), hp: 0, al: 0, sh: 0, rd: round, t: now });
        }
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
            if (!unlimited) me.ammo -= 1;
            me.cd = now < me.rapidUntil ? fireCd * RAPID_MULT : fireCd;
            sfx.shoot();
          }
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
            if (it.type === "heal") m.hp = Math.min(cfg.hp, m.hp + cfg.healAmt);
            if (it.type === "ammo") m.ammo = Math.min(ammoCap(cfg), m.ammo + cfg.ammoPick);
            if (it.type === "rapid") m.rapidUntil = until + 8000;
            if (it.type === "triple") m.tripleUntil = until + 8000;
            if (it.type === "shield") { m.shieldUntil = until + cfg.shieldTime * 1000; m.shieldHp = cfg.shieldHp; }
            if (it.type === "ammo") sfx.ammo(); else sfx.pickup();
            burst(s.parts, m.x, m.y, 14, [ITEM_TYPES[it.type].color, "#fff"], 140, 2.5);
            s.parts.push({ k: "ring", x: m.x, y: m.y, vx: 0, vy: 0, life: 1, fade: 2.5, s: 8, grow: 40, c: ITEM_TYPES[it.type].color });
          });
        }
      }
      me.flash = Math.max(0, me.flash - dt * 5);
      if (me.alive) pushTrail(me, dt);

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
          s.disp[role] = d = d ?? { x: sp.x, y: sp.y, a: sp.a, ship: shipIn(sky, players, role), hp: cfg.hp, maxHp: cfg.hp, sh: 0, flash: 0, alive: sky.alive[role] };
          d.alive = !!sky.alive[role];
          continue;
        }
        // bù trễ mạng (tối đa 150 ms) để vị trí thấy được sát vị trí thật hơn
        const sinceRecv = tnow - L.recv;
        const age = Math.min(Math.max(sinceRecv, Math.min(now - L.t, sinceRecv + 150)) / 1000, 0.3);
        const tx = L.x + (L.vx || 0) * age;
        const ty = L.y + (L.vy || 0) * age;
        if (!d) s.disp[role] = d = { x: tx, y: ty, a: L.a, ship: shipIn(sky, players, role), hp: L.hp, sh: L.sh, flash: 0, alive: true };
        d.maxHp = cfg.hp;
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
          d.trail = [];
          explode(s.parts, d.x, d.y, 1.3);
          shakeAt(d.x, d.y, 9);
          sfx.explode();
        }
        d.alive = aliveNow;
        if (d.alive) pushTrail(d, dt);
      }

      /* ── Hai máy bay đâm nhau (luật ở skyWarCrash.js) ── */
      // Áp dụng một cú đâm lên máy bay của mình. (nx, ny): hướng mình bị bật ra
      const applyCrash = (who, nx, ny, x, y, at) => {
        me.vx = nx * maxSpeed;
        me.vy = ny * maxSpeed;
        sendAcc = 1; // báo vị trí/máu mới ngay
        if (cfg.collideDmg <= 0) { sfx.bump(); shakeAt(x, y, 3); return; }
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
        b.x += Math.cos(b.a) * b.v * dt;
        b.y += Math.sin(b.a) * b.v * dt;
        b.life -= dt;
        const wall = pathBlocked(map, x0, y0, b.x, b.y);
        const x1 = wall?.x ?? b.x, y1 = wall?.y ?? b.y;
        const hits = p => planeTouches(p, x0, y0, x1, y1, BULLET_R);
        let gone = false;
        if (b.r !== myRole && !isAlly(sky, b.r, myRole) && me.alive && fighting && hits(myHull())) {
          gone = true;
          hitSparks(s.parts, x1, y1);
          damage(cfg.bulletDmg, b.r);
        }
        if (!gone) {
          for (const role of Object.keys(s.disp)) {
            const d = s.disp[role];
            if (role === b.r || isAlly(sky, b.r, role) || !d.alive || !hits(d)) continue;
            gone = true;
            hitSparks(s.parts, x1, y1);
            break;
          }
        }
        if (!gone) {
          for (const d of s.targets) {
            if (!d.alive || !hits(d)) continue;
            gone = true;
            hitSparks(s.parts, x1, y1);
            sfx.hit();
            hitTarget(d, cfg.bulletDmg);
            break;
          }
        }
        if (!gone && wall) {
          gone = true;
          burst(s.parts, x1, y1, 5, th.debris, 90, 1.6);
        }
        if (b.life <= 0) gone = true;
        if (gone) s.bullets.splice(i, 1);
      }

      /* ── Khói khi máy bay yếu máu ── */
      smokeAcc += dt;
      if (smokeAcc > 0.08 && !calm) {
        smokeAcc = 0;
        const smokers = [];
        if (me.alive && me.hp < 40) smokers.push(me);
        for (const d of Object.values(s.disp)) if (d.alive && d.hp < 40) smokers.push(d);
        for (const d of s.targets) if (d.alive && d.hp < 40) smokers.push(d);
        for (const p of smokers) {
          s.parts.push({ k: "smoke", x: p.x - Math.cos(p.a) * 14, y: p.y - Math.sin(p.a) * 14, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, life: 1, s: 3.5, c: p.hp < 20 ? "#434a5f" : "#757b9a", fade: 0.9 });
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
          al: me.alive ? 1 : 0, sh: shieldFrac, rd: round, t: now,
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
      const meDraw = { ...me, maxHp: cfg.hp, sh: shieldFrac };
      if (me.alive) planes.push([meDraw, lookIn(sky, players, myRole)]);
      for (const [p, col] of planes) drawShadow(g, p, col);
      for (const it of activeItems(sky, now)) drawItem(g, it, t, now);
      for (const [p] of planes) drawTrail(g, p, th.trail);
      for (const b of s.bullets) drawBullet(g, b, lookIn(sky, players, b.r));
      for (const [p, col] of planes) drawPlane(g, p, col, t);
      drawParticles(g, s.parts);
      drawWeather(g, map, t, calm);
      for (const d of s.targets) if (d.alive) drawPlaneLabel(g, d, "Mục tiêu", TARGET_COLORS, false);
      for (const [role, d] of Object.entries(s.disp)) if (d.alive) drawPlaneLabel(g, d, nameOf(role), lookIn(sky, players, role), false, !!sky.teams);
      if (me.alive) drawPlaneLabel(g, meDraw, nameOf(myRole), lookIn(sky, players, myRole), true, !!sky.teams);

      if (mouse.has) drawCrosshair(g, mouse.x, mouse.y);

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
      if (hudAcc > 0.15) {
        hudAcc = 0;
        const hp = { [myRole]: me.hp };
        const alive = { [myRole]: me.alive };
        for (const [role, d] of Object.entries(s.disp)) { hp[role] = d.hp; alive[role] = d.alive; }
        setHud({
          hp, alive, now, ammo: me.ammo,
          zone: fighting && zone ? { ...zone, out: inStorm } : null,
          underTop: me.alive && me.y < 130 && Math.abs(me.x - W / 2) < 260,
          underHud: me.alive && me.y > H - 120 && me.x < 420, underFeed: me.alive && me.y < 190 && me.x > W - 420, kills: s.kills, unlimited,
          eff: {
            rapid: Math.max(0, Math.ceil((me.rapidUntil - now) / 1000)),
            triple: Math.max(0, Math.ceil((me.tripleUntil - now) / 1000)),
            shield: Math.max(0, Math.ceil((me.shieldUntil - now) / 1000)),
            shieldHp: me.shieldHp,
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
  const nameOf = r => players?.[r]?.name ?? r;
  const meDead = sky?.phase === "fight" && !countdown && hud.alive[myRole] === false;
  const recentFeed = feed.filter(f => (practice || f.rd === sky?.round) && now - f.t < 6000);
  const sideName = side => (teams ? teamInfo(cfg, side).name : nameOf(side));
  const matesOf = r => roles.filter(x => sameTeam(sky, r, x));
  const liveMates = matesOf(myRole).filter(r => sky.alive[r] && hud.alive[r] !== false).map(nameOf);
  const cantRematch = sky?.phase === "matchEnd" ? startProblem(players, sky.cfg) : null;
  const standings = (teams ? TEAM_IDS : SLOTS).filter(r => sky?.wins?.[r] !== undefined)
    .sort((a, b) => (b === sky.matchWinner) - (a === sky.matchWinner) || (sky.wins[b] ?? 0) - (sky.wins[a] ?? 0));
  const cfg = sky?.cfg ?? DEFAULT_CFG;
  const unlimited = hud.unlimited ?? (cfg.ammoStart === 0 || (practice && infAmmo));
  const winsNeed = cfg.wins;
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

  const act = async fn => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const pips = wins => (
    <div className="sw-pips" aria-hidden="true">
      {Array.from({ length: winsNeed }, (_, i) => <span key={i} className={i < wins ? "on" : ""} />)}
    </div>
  );
  const playerCard = r => {
    const hp = Math.max(0, Math.round(hud.hp[r] ?? cfg.hp));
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
          <div className="sw-pname">{nameOf(r)}{r === myRole && <span className="sw-you">bạn</span>}{offline && <span className="sw-off">offline</span>}</div>
          <div className="sw-hp"><div className="sw-hp-fill" style={{ transform: `scaleX(${dead ? 0 : Math.min(1, hp / cfg.hp)})` }} /></div>
          {showWins && pips(wins)}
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
              <span>{teamInfo(cfg, id).name}</span>{id === mySide && <span className="sw-you">phe bạn</span>}
              {pips(sky.wins?.[id] ?? 0)}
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
        <button className="sw-icon-btn" onClick={() => { const v = !muted; setMuted(v); setMutedState(v); }}
          aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"} aria-pressed={muted}>
          <SpeakerIcon muted={muted} />
        </button>
      </div>

      <div className="sw-stage">
        <canvas ref={canvasRef} className="sw-canvas" role="img" onContextMenu={e => e.preventDefault()}
          aria-label="Chiến trường Sky War nhìn từ trên cao. WASD hoặc mũi tên để bay, rê chuột để ngắm, chuột trái để bắn." />

        <div className={`sw-feed${hud.underFeed ? " under" : ""}`} aria-live="polite">
          {recentFeed.map(f => <div key={f.id} className="sw-feed-row">{f.text}</div>)}
        </div>

        <div className={`sw-effects${hud.underHud ? " under" : ""}`} aria-label="Đạn và hiệu ứng">
          <span className={`sw-ammo${outOfAmmo ? " empty" : hud.ammo <= 8 && !unlimited ? " low" : ""}`} style={{ "--ic": ITEM_TYPES.ammo.color }}
            role="img" aria-label={unlimited ? "Đạn vô hạn" : `Còn ${hud.ammo} viên đạn, tối đa ${ammoCap(cfg)}`}>
            <PixelSprite i={ITEM_TYPES.ammo.tile} className="sw-bullet-ic" />
            <b className="sw-ammo-n">{unlimited ? "∞" : hud.ammo}</b>
            {!unlimited && <small className="sw-ammo-max">/{ammoCap(cfg)}</small>}
          </span>
          {hud.eff.shield > 0 && <span style={{ "--ic": ITEM_TYPES.shield.color }}><PixelSprite i={ITEM_TYPES.shield.tile} scale={1.5} />Khiên {hud.eff.shield}s · {hud.eff.shieldHp}/{cfg.shieldHp}</span>}
          {hud.eff.rapid > 0 && <span style={{ "--ic": ITEM_TYPES.rapid.color }}><PixelSprite i={ITEM_TYPES.rapid.tile} scale={1.5} />Bắn nhanh {hud.eff.rapid}s</span>}
          {hud.eff.triple > 0 && <span style={{ "--ic": ITEM_TYPES.triple.color }}><PixelSprite i={ITEM_TYPES.triple.tile} scale={1.5} />Đạn chùm {hud.eff.triple}s</span>}
        </div>

        {countdown > 0 && (
          <div className="sw-overlay sw-countdown" role="status">
            <div className="sw-round-label">{practice ? (sky.round > 1 ? "Hồi sinh" : "Phòng tập") : `Ván ${sky.round}`}</div>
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
            {outOfAmmo && (
              <div className="sw-banner sw-banner-warn" role="status">Hết đạn · nhặt hộp đạn</div>
            )}
          </div>
        )}

        {sky?.phase === "roundEnd" && (
          <div className="sw-overlay" role="status">
            <div className="sw-card">
              <h2 className="sw-card-title">
                {sky.roundWinner ? (sky.roundWinner === mySide ? `${teams ? "Phe bạn" : "Bạn"} thắng ván này!` : `${sideName(sky.roundWinner)} thắng ván ${sky.round}`) : "Hoà, không ai sống sót"}
              </h2>
              <p className="sw-card-sub">Ván tiếp theo bắt đầu ngay sau đây…</p>
            </div>
          </div>
        )}

        {sky?.phase === "matchEnd" && (
          <div className="sw-overlay">
            <div className="sw-card" role="dialog" aria-labelledby="sw-match-title">
              <TrophyIcon />
              <h2 className="sw-card-title" id="sw-match-title" role="status">
                {sky.matchWinner === mySide ? `${teams ? "Phe bạn" : "Bạn"} vô địch!` : sky.matchWinner ? `${sideName(sky.matchWinner)} vô địch!` : "Trận đấu kết thúc"}
              </h2>
              <ol className="sw-standings">
                {standings.map((r, i) => (
                  <li key={r} style={{ "--pc": (teams ? teamInfo(cfg, r) : lookIn(sky, players, r)).body }}>
                    <span className="sw-rank" aria-hidden="true">{i + 1}</span>
                    <span className="sw-st-name">
                      {sideName(r)}{r === mySide ? (teams ? " (phe bạn)" : " (bạn)") : ""}
                      {teams && <small>{SLOTS.filter(x => teams[x] === r).map(nameOf).join(", ")}</small>}
                    </span>
                    <span className="sw-st-wins">{sky.wins[r] ?? 0} ván</span>
                  </li>
                ))}
              </ol>
              {cantRematch && <p className="sw-card-sub">Không đấu lại được: {cantRematch.toLowerCase()}</p>}
              <div className="sw-card-actions">
                <button className="sw-btn sw-btn-primary" disabled={busy || !!cantRematch} autoFocus
                  onClick={() => act(() => rematch(roomId, players))}>Đấu lại</button>
                <button className="sw-btn" disabled={busy}
                  onClick={() => act(() => backToLobby(roomId, players))}>Về phòng chờ</button>
                <button className="sw-btn sw-btn-ghost" onClick={onLeave}>Thoát</button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="sw-help" aria-hidden="true">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> bay</span>
        <span>Rê chuột: ngắm</span>
        <span>Chuột trái / <kbd>Space</kbd>: bắn</span>
        <span>Đâm nhau: mỗi bên −{cfg.collideDmg} máu</span>
        {teams && <span>Bắn trúng, đâm trúng đồng đội: {cfg.friendly ? "có mất máu" : "không sao"}</span>}
        <span className="sw-legend">
          {Object.entries(ITEM_TYPES).filter(([k]) => k !== "ammo" || cfg.ammoStart > 0).map(([k, v]) => (
            <i key={k}>
              <PixelSprite i={v.tile} scale={1.5} />
              {k === "ammo" ? `Băng đạn +${cfg.ammoPick}` : k === "heal" ? `Hồi máu +${cfg.healAmt}` : k === "shield" ? `Khiên ${cfg.shieldTime}s · đỡ ${cfg.shieldHp} sát thương đạn` : v.label}
            </i>
          ))}
        </span>
      </div>

      {practice && (
        <PlanePicker players={players} role={myRole} cfg={null}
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
