import { useEffect, useRef, useState } from "react";
import { ref, onValue, onChildAdded } from "firebase/database";
import { db, serverNow } from "../firebase";
import UserAvatar from "../components/UserAvatar";
import { prefersReducedMotion } from "../shared/gameUi";
import {
  W, H, MAX_HP, PLANE_R, ACCEL, MAX_SPEED, DRAG, AIM_SPEED, BULLET_LIFE,
  TERRAIN_HIT_COOLDOWN, RAPID_MULT, TRIPLE_SPREAD, COLLIDE_COOLDOWN, SLOTS, COLORS, SPAWNS, ITEM_R, ITEM_TYPES, TARGET_COLORS,
  terrainHit, bulletBlocked, activeItems, renderStaticLayer, renderOverlayLayer, drawClouds, drawWeather,
  drawPlane, drawPlaneLabel, drawShadow, pushTrail, drawTrail, drawBullet, drawItem, drawParticles,
  burst, explode, muzzleFlash, hitSparks, stepParticles, makeTargets, stepTarget,
} from "./skyWarEngine";
import { getMap, resolveMap } from "./skyWarMaps";
import { DEFAULT_CFG, normCfg, ammoCap, loadSavedCfg, saveCfgLocal } from "./skyWarConfig";
import SkyWarSettings from "./SkyWarSettings";
import {
  markDead, nextRound, rematch, backToLobby, claimItem, sendLive, sendShot, sendFeed,
  ROUND_END_MS,
} from "./skyWarService";
import { sfx, isMuted, setMuted } from "./skyWarSound";

const SEND_HZ = 15;
const RESPAWN_MS = 1500;
const TARGET_RESPAWN_MS = 2500;
const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
const r1 = v => Math.round(v * 10) / 10;
const r3 = v => Math.round(v * 1000) / 1000;

function angleDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function freshMe(role, alive, cfg) {
  const s = SPAWNS[role] ?? SPAWNS.player1;
  return {
    x: s.x, y: s.y, vx: 0, vy: 0, a: s.a, hp: cfg.hp, alive, cd: 0, flash: 0, ammo: cfg.ammoStart,
    lastTerrain: 0, lastCrash: 0, rapidUntil: 0, tripleUntil: 0, shieldUntil: 0, shieldHp: 0,
  };
}

/** Phòng tập chạy offline → dùng giờ máy; online dùng giờ server để các máy khớp nhau */
const clockOf = practice => (practice ? Date.now : serverNow);

function practiceSky(round, cfg, prevMap) {
  return {
    round, cfg, map: resolveMap(cfg.map, prevMap), phase: "fight", startAt: Date.now() + 1000, seed: Math.floor(Math.random() * 1e9),
    alive: { player1: true }, wins: {},
  };
}

function TrophyIcon() {
  return (
    <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#ffbe0b" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  );
}

/** Viên đạn: đầu đạn đồng + vỏ đạn vàng */
function BulletIcon() {
  return (
    <svg className="sw-bullet-ic" width="10" height="22" viewBox="0 0 10 22" aria-hidden="true">
      <defs>
        <linearGradient id="sw-tip" x1="0" x2="1">
          <stop offset="0" stopColor="#f3b07a" /><stop offset=".5" stopColor="#c86f35" /><stop offset="1" stopColor="#7c3f17" />
        </linearGradient>
        <linearGradient id="sw-case" x1="0" x2="1">
          <stop offset="0" stopColor="#fff1a8" /><stop offset=".45" stopColor="#e5b520" /><stop offset="1" stopColor="#8a6508" />
        </linearGradient>
      </defs>
      <path d="M1.5 9C1.5 4.5 3 1.5 5 0.5C7 1.5 8.5 4.5 8.5 9Z" fill="url(#sw-tip)" />
      <rect x="1.5" y="9" width="7" height="11" rx="0.8" fill="url(#sw-case)" />
      <rect x="1" y="19" width="8" height="2.5" rx="0.6" fill="#a87a0c" />
      <rect x="2.3" y="10" width="1.2" height="9" rx="0.6" fill="rgba(255,255,255,.55)" />
    </svg>
  );
}

function SpeakerIcon({ muted }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      {muted ? <path d="m22 9-6 6M16 9l6 6" /> : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" /></>}
    </svg>
  );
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
    const offFeed = onChildAdded(ref(db, `rooms/${roomId}/skyfeed`), snap => {
      const v = snap.val();
      if (v) setFeed(f => [...f.slice(-4), { id: snap.key, ...v }]);
    });
    return () => { offLive(); offShots(); offFeed(); };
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
  useEffect(() => {
    if ((phase === "roundEnd" || phase === "matchEnd") && roundWinner === myRole) sfx.win();
  }, [phase, roundWinner, myRole]);

  /* ── Vòng lặp game ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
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
      sendLive() {}, sendShot() {}, nextRound() {},
      sendFeed: (text, rd) => setFeed(f => [...f.slice(-4), { id: `p${feedId++}`, text, rd, t: Date.now() }]),
    } : {
      markDead: (role, round) => markDead(roomId, role, round),
      claimItem: (key, role) => claimItem(roomId, key, role),
      sendLive: st => sendLive(roomId, myRole, st),
      sendShot: shot => sendShot(roomId, shot),
      sendFeed: (text, rd) => sendFeed(roomId, text, rd),
      nextRound: (round, pl) => nextRound(roomId, round, pl),
    };

    const s = {
      round: null, me: freshMe(myRole, false, DEFAULT_CFG), bullets: [], parts: [], disp: {},
      claimed: new Set(), deadSent: new Set(), lastBeep: null, emptyAt: 0, kills: 0,
      targets: [], mapId: null, bg: null, fg: null, shake: 0, shaking: false,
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

    const resetRound = sky => {
      s.round = sky.round;
      s.me = freshMe(myRole, !!sky.alive?.[myRole], normCfg(sky.cfg));
      s.bullets = [];
      s.disp = {};
      s.claimed = new Set();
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
        s.bg = renderStaticLayer(map, dpr);
        s.fg = renderOverlayLayer(map, dpr);
        if (practice) s.targets = makeTargets(map);
      }
      const th = map.theme;
      g.drawImage(s.bg, 0, 0, W, H);
      drawClouds(g, map, t);
      if (!sky) { g.drawImage(s.fg, 0, 0, W, H); return; }
      if (s.round !== sky.round) resetRound(sky);

      const me = s.me;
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

      const hasShield = () => now < me.shieldUntil && me.shieldHp > 0;
      const breakShield = () => {
        me.shieldUntil = 0;
        me.shieldHp = 0;
        s.parts.push({ k: "ring", x: me.x, y: me.y, vx: 0, vy: 0, life: 1, fade: 2.2, s: PLANE_R + 8, grow: 36, c: "#67e8f9" });
        burst(s.parts, me.x, me.y, 18, ["#22d3ee", "#a5f3fc", "#ffffff"], 230, 2.4);
        sfx.shieldBreak();
      };
      const damage = (amt, by) => {
        if (!me.alive) return;
        // Khiên chỉ hút sát thương ĐẠN (va chạm xử lý riêng): hết độ bền thì vỡ, phần dư trừ vào máu
        const isBullet = by !== "terrain" && !by.startsWith("crash:");
        if (isBullet && hasShield()) {
          const absorbed = Math.min(me.shieldHp, amt);
          me.shieldHp -= absorbed;
          amt -= absorbed;
          burst(s.parts, me.x, me.y, 6, ["#22d3ee", "#a5f3fc"], 120, 2);
          if (me.shieldHp <= 0) breakShield();
          if (amt <= 0) return;
        }
        me.hp = Math.max(0, me.hp - amt);
        me.flash = 1;
        if (by !== "terrain" && !by.startsWith("crash:")) sfx.hit();
        if (me.hp <= 0) {
          me.alive = false;
          me.trail = [];
          explode(s.parts, me.x, me.y, 1.3);
          shakeAt(me.x, me.y, 12);
          sfx.explode();
          net.markDead(myRole, round);
          const other = by.startsWith("crash:") ? by.slice(6) : null;
          net.sendFeed(by === "terrain" ? `${nameOf(myRole)} đâm vào địa hình`
            : other === "target" ? `${nameOf(myRole)} đâm vào mục tiêu`
            : other ? `${nameOf(myRole)} đâm vào ${nameOf(other)}`
            : `${nameOf(by)} bắn hạ ${nameOf(myRole)}`, round);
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

        // địa hình: đẩy ra, nảy lại, mất ít máu (có hồi chiêu)
        let n = terrainHit(map, me.x, me.y, PLANE_R);
        if (n) {
          for (let i = 0; i < 16 && n; i++) {
            me.x += n.nx * 2; me.y += n.ny * 2;
            const nn = terrainHit(map, me.x, me.y, PLANE_R);
            if (!nn) break;
            n = nn;
          }
          const vn = me.vx * n.nx + me.vy * n.ny;
          if (vn < 0) { me.vx -= 1.6 * vn * n.nx; me.vy -= 1.6 * vn * n.ny; }
          if (now - me.lastTerrain > TERRAIN_HIT_COOLDOWN * 1000) {
            me.lastTerrain = now;
            sfx.bump();
            burst(s.parts, me.x - n.nx * PLANE_R, me.y - n.ny * PLANE_R, 10, [th.ground[0], th.rim.color, th.rim.light], 150, 2.5);
            shakeAt(me.x, me.y, 3);
            if (cfg.terrainDmg > 0) damage(cfg.terrainDmg, "terrain");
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
              const b = { x: me.x + Math.cos(ang) * 22, y: me.y + Math.sin(ang) * 22, a: ang, v: cfg.bulletSpeed, r: myRole, life: BULLET_LIFE };
              s.bullets.push(b);
              net.sendShot({ r: myRole, x: r1(b.x), y: r1(b.y), a: r3(ang), t: now, rd: round });
            }
            muzzleFlash(s.parts, me.x + Math.cos(me.a) * 24, me.y + Math.sin(me.a) * 24, me.a, COLORS[myRole].light);
            if (!unlimited) me.ammo -= 1;
            me.cd = now < me.rapidUntil ? fireCd * RAPID_MULT : fireCd;
            sfx.shoot();
          }
        }

        // nhặt vật phẩm
        for (const it of activeItems(sky, now)) {
          if (s.claimed.has(it.key)) continue;
          if (Math.hypot(me.x - it.x, me.y - it.y) > PLANE_R + ITEM_R) continue;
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
          const sp = SPAWNS[role];
          s.disp[role] = d = d ?? { x: sp.x, y: sp.y, a: sp.a, hp: cfg.hp, maxHp: cfg.hp, sh: 0, flash: 0, alive: sky.alive[role] };
          d.alive = !!sky.alive[role];
          continue;
        }
        const age = Math.min((tnow - L.recv) / 1000, 0.25);
        const tx = L.x + (L.vx || 0) * age;
        const ty = L.y + (L.vy || 0) * age;
        if (!d) s.disp[role] = d = { x: tx, y: ty, a: L.a, hp: L.hp, sh: L.sh, flash: 0, alive: true };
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

      /* ── Va chạm máy bay: nổ, mỗi bên mất COLLIDE_DMG ──
         Mỗi máy tự trừ máu của mình (giống trúng đạn); máy kia cũng tự phát hiện va chạm. */
      if (me.alive && fighting && cfg.collideDmg > 0 && now - me.lastCrash > COLLIDE_COOLDOWN * 1000) {
        const others = [
          ...Object.entries(s.disp).filter(([, d]) => d.alive),
          ...s.targets.filter(d => d.alive).map(d => ["target", d]),
        ];
        for (const [who, d] of others) {
          const dx = me.x - d.x, dy = me.y - d.y;
          const dist = Math.hypot(dx, dy);
          if (dist >= PLANE_R * 2) continue;
          const nx = dist ? dx / dist : 1, ny = dist ? dy / dist : 0;
          me.lastCrash = now;
          me.x += nx * (PLANE_R * 2 - dist);
          me.y += ny * (PLANE_R * 2 - dist);
          me.vx = nx * 260;
          me.vy = ny * 260;
          const mx = (me.x + d.x) / 2, my = (me.y + d.y) / 2;
          // Va chạm: bên có khiên chỉ mất khiên (không mất máu, dù khiên còn bao nhiêu);
          // bên không có khiên mất trọn sát thương va chạm. Mỗi máy tự xét phần của mình.
          if (who === "target") hitTarget(d, cfg.collideDmg);
          if (hasShield()) {
            burst(s.parts, mx, my, 14, ["#22d3ee", "#a5f3fc", "#fff"], 200, 2.2);
            shakeAt(me.x, me.y, 4);
            breakShield();
          } else {
            explode(s.parts, mx, my, 0.9);
            shakeAt(me.x, me.y, 10);
            sfx.explode();
            damage(cfg.collideDmg, `crash:${who}`);
          }
          break;
        }
      }

      /* ── Đạn từ mạng ── */
      const q = shotQueueRef.current;
      shotQueueRef.current = [];
      for (const shot of q) {
        if (!shot || shot.r === myRole || shot.rd !== round) continue;
        const age = Math.max(0, (now - shot.t) / 1000);
        if (age >= BULLET_LIFE) continue;
        if (age < 0.15) muzzleFlash(s.parts, shot.x, shot.y, shot.a, COLORS[shot.r]?.light ?? "#fff");
        s.bullets.push({
          x: shot.x + Math.cos(shot.a) * cfg.bulletSpeed * age,
          y: shot.y + Math.sin(shot.a) * cfg.bulletSpeed * age,
          a: shot.a, v: cfg.bulletSpeed, r: shot.r, life: BULLET_LIFE - age,
        });
      }

      /* ── Đạn bay ── */
      for (let i = s.bullets.length - 1; i >= 0; i--) {
        const b = s.bullets[i];
        b.x += Math.cos(b.a) * b.v * dt;
        b.y += Math.sin(b.a) * b.v * dt;
        b.life -= dt;
        let gone = b.life <= 0;
        if (!gone && bulletBlocked(map, b.x, b.y)) {
          gone = true;
          burst(s.parts, b.x, b.y, 5, [th.rim.light, th.ground[0]], 90, 1.6);
        }
        if (!gone && b.r !== myRole && me.alive && fighting && Math.hypot(b.x - me.x, b.y - me.y) < PLANE_R + 3) {
          gone = true;
          hitSparks(s.parts, b.x, b.y);
          damage(cfg.bulletDmg, b.r);
        }
        if (!gone) {
          for (const role of Object.keys(s.disp)) {
            const d = s.disp[role];
            if (role === b.r || !d.alive) continue;
            if (Math.hypot(b.x - d.x, b.y - d.y) < PLANE_R + 3) {
              gone = true;
              hitSparks(s.parts, b.x, b.y);
              break;
            }
          }
        }
        if (!gone) {
          for (const d of s.targets) {
            if (!d.alive || Math.hypot(b.x - d.x, b.y - d.y) >= PLANE_R + 3) continue;
            gone = true;
            hitSparks(s.parts, b.x, b.y);
            sfx.hit();
            hitTarget(d, cfg.bulletDmg);
            break;
          }
        }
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
          s.parts.push({ k: "smoke", x: p.x - Math.cos(p.a) * 14, y: p.y - Math.sin(p.a) * 14, vx: (Math.random() - 0.5) * 10, vy: -20, life: 1, s: 3.5, c: p.hp < 20 ? "#3a3a3a" : "#6a6a6a", g: -10, fade: 0.9 });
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
            if (players?.[role] && players[role].online !== false) continue;
            s.deadSent.add(role);
            net.markDead(role, round).then(ok => { if (ok) net.sendFeed(`${nameOf(role)} mất kết nối`, round); });
          }
        }
        if (sky.phase === "roundEnd" && now >= (sky.endAt ?? 0) + ROUND_END_MS) net.nextRound(round, players);
      }

      /* ── Vẽ ── */
      const planes = [
        ...s.targets.filter(d => d.alive).map(d => [d, TARGET_COLORS]),
        ...Object.entries(s.disp).filter(([, d]) => d.alive).map(([role, d]) => [d, COLORS[role]]),
      ];
      const meDraw = { ...me, maxHp: cfg.hp, sh: shieldFrac };
      if (me.alive) planes.push([meDraw, COLORS[myRole]]);
      for (const [p] of planes) drawShadow(g, map, p);
      for (const it of activeItems(sky, now)) drawItem(g, it, t, now);
      for (const [p] of planes) drawTrail(g, p, th.trail);
      for (const b of s.bullets) drawBullet(g, b, COLORS[b.r]?.body ?? "#fff");
      for (const [p, col] of planes) drawPlane(g, p, col, t);
      drawParticles(g, s.parts);
      drawWeather(g, map, t, calm);
      g.drawImage(s.fg, 0, 0, W, H);
      for (const d of s.targets) if (d.alive) drawPlaneLabel(g, d, "Mục tiêu", TARGET_COLORS, false);
      for (const [role, d] of Object.entries(s.disp)) if (d.alive) drawPlaneLabel(g, d, nameOf(role), COLORS[role], false);
      if (me.alive) drawPlaneLabel(g, meDraw, nameOf(myRole), COLORS[myRole], true);

      // Tâm ngắm
      if (mouse.has) {
        g.save();
        g.strokeStyle = "rgba(255,255,255,0.9)";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          g.moveTo(mouse.x + dx * 5, mouse.y + dy * 5);
          g.lineTo(mouse.x + dx * 14, mouse.y + dy * 14);
        }
        g.stroke();
        g.restore();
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
      if (hudAcc > 0.15) {
        hudAcc = 0;
        const hp = { [myRole]: me.hp };
        const alive = { [myRole]: me.alive };
        for (const [role, d] of Object.entries(s.disp)) { hp[role] = d.hp; alive[role] = d.alive; }
        setHud({
          hp, alive, now, ammo: me.ammo, kills: s.kills, unlimited,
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
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); canvas.style.transform = ""; };
  }, [roomId, myRole, practice]);

  /* ════════ UI ════════ */
  const roles = SLOTS.filter(r => sky?.alive?.[r] !== undefined || (sky?.wins?.[r] !== undefined && players?.[r]));
  const now = hud.now || clockOf(practice)();
  const countdown = sky?.phase === "fight" && now < sky.startAt ? Math.ceil((sky.startAt - now) / 1000) : 0;
  const nameOf = r => players?.[r]?.name ?? r;
  const meDead = sky?.phase === "fight" && !countdown && hud.alive[myRole] === false;
  const recentFeed = feed.filter(f => (practice || f.rd === sky?.round) && now - f.t < 6000);
  const standings = SLOTS.filter(r => sky?.wins?.[r] !== undefined)
    .sort((a, b) => (sky.wins[b] ?? 0) - (sky.wins[a] ?? 0));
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
  const outOfAmmo = !unlimited && hud.ammo <= 0 && !meDead && !countdown;

  const act = async fn => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  return (
    <div className="sw-game">
      <div className="sw-scorebar" role="list" aria-label="Người chơi">
        {roles.map(r => {
          const hp = Math.max(0, Math.round(hud.hp[r] ?? cfg.hp));
          const dead = sky?.alive?.[r] === false || hud.alive[r] === false;
          const offline = players?.[r]?.online === false;
          const wins = sky?.wins?.[r] ?? 0;
          return (
            <div key={r} role="listitem" className={`sw-pcard${dead ? " dead" : ""}${r === myRole ? " me" : ""}`}
              style={{ "--pc": COLORS[r].body }}
              aria-label={`${nameOf(r)}${r === myRole ? " (bạn)" : ""}: ${dead ? "đã bị hạ" : `${hp} máu`}${practice ? "" : `, thắng ${wins}/${winsNeed} ván`}${offline ? ", mất kết nối" : ""}`}>
              <UserAvatar name={nameOf(r)} avatar={players?.[r]?.avatar} className="sw-av" />
              <div className="sw-pinfo" aria-hidden="true">
                <div className="sw-pname">{nameOf(r)}{r === myRole && <span className="sw-you">bạn</span>}{offline && <span className="sw-off">offline</span>}</div>
                <div className="sw-hp"><div className="sw-hp-fill" style={{ transform: `scaleX(${dead ? 0 : Math.min(1, hp / cfg.hp)})` }} /></div>
                {!practice && (
                  <div className="sw-pips">
                    {Array.from({ length: winsNeed }, (_, i) => <span key={i} className={i < wins ? "on" : ""} />)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {practice && (
          <>
            <div className="sw-chip" role="status">Đã hạ <strong>{hud.kills}</strong> mục tiêu</div>
            <button className="sw-btn" aria-pressed={infAmmo} onClick={() => setInfAmmo(v => !v)}>
              Đạn vô hạn: {infAmmo ? "Bật" : "Tắt"}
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
          aria-label="Bầu trời chiến đấu Sky War. WASD hoặc mũi tên để bay, rê chuột để ngắm, chuột trái để bắn." />

        <div className="sw-feed" aria-live="polite">
          {recentFeed.map(f => <div key={f.id} className="sw-feed-row">{f.text}</div>)}
        </div>

        <div className="sw-effects" aria-label="Đạn và hiệu ứng">
          <span className={`sw-ammo${outOfAmmo ? " empty" : hud.ammo <= 8 && !unlimited ? " low" : ""}`} style={{ "--ic": ITEM_TYPES.ammo.color }}
            role="img" aria-label={unlimited ? "Đạn vô hạn" : `Còn ${hud.ammo} viên đạn, tối đa ${ammoCap(cfg)}`}>
            <BulletIcon />
            <b className="sw-ammo-n">{unlimited ? "∞" : hud.ammo}</b>
            {!unlimited && <small className="sw-ammo-max">/{ammoCap(cfg)}</small>}
          </span>
          {hud.eff.shield > 0 && <span style={{ "--ic": ITEM_TYPES.shield.color }}>Khiên {hud.eff.shield}s · {hud.eff.shieldHp}/{cfg.shieldHp}</span>}
          {hud.eff.rapid > 0 && <span style={{ "--ic": ITEM_TYPES.rapid.color }}>Bắn nhanh {hud.eff.rapid}s</span>}
          {hud.eff.triple > 0 && <span style={{ "--ic": ITEM_TYPES.triple.color }}>Đạn chùm {hud.eff.triple}s</span>}
        </div>

        {countdown > 0 && (
          <div className="sw-overlay sw-countdown" role="status">
            <div className="sw-round-label">{practice ? (sky.round > 1 ? "Hồi sinh" : "Phòng tập") : `Ván ${sky.round}`}</div>
            <div className="sw-map-label">{getMap(sky.map).name}</div>
            <div className="sw-count" key={countdown}>{countdown}</div>
          </div>
        )}

        {meDead && (
          <div className="sw-banner" role="status">
            {practice ? "Máy bay bị hạ, sắp hồi sinh…" : "Bạn đã bị hạ, xem nốt ván này"}
          </div>
        )}
        {outOfAmmo && (
          <div className="sw-banner sw-banner-warn" role="status">Hết đạn · nhặt hộp vàng</div>
        )}

        {sky?.phase === "roundEnd" && (
          <div className="sw-overlay" role="status">
            <div className="sw-card">
              <h2 className="sw-card-title">
                {sky.roundWinner ? (sky.roundWinner === myRole ? "Bạn thắng ván này!" : `${nameOf(sky.roundWinner)} thắng ván ${sky.round}`) : "Hoà, không ai sống sót"}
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
                {sky.matchWinner === myRole ? "Bạn vô địch!" : sky.matchWinner ? `${nameOf(sky.matchWinner)} vô địch!` : "Trận đấu kết thúc"}
              </h2>
              <ol className="sw-standings">
                {standings.map((r, i) => (
                  <li key={r} style={{ "--pc": COLORS[r].body }}>
                    <span className="sw-rank" aria-hidden="true">{i + 1}</span>
                    <span className="sw-st-name">{nameOf(r)}{r === myRole ? " (bạn)" : ""}</span>
                    <span className="sw-st-wins">{sky.wins[r] ?? 0} ván</span>
                  </li>
                ))}
              </ol>
              <div className="sw-card-actions">
                <button className="sw-btn sw-btn-primary" disabled={busy} autoFocus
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
        <span className="sw-legend">
          {Object.entries(ITEM_TYPES).filter(([k]) => k !== "ammo" || cfg.ammoStart > 0).map(([k, v]) => (
            <i key={k} style={{ "--ic": v.color }}>
              {k === "ammo" ? `Băng đạn +${cfg.ammoPick}` : k === "heal" ? `Hồi máu +${cfg.healAmt}` : k === "shield" ? `Khiên ${cfg.shieldTime}s · đỡ ${cfg.shieldHp} sát thương đạn` : v.label}
            </i>
          ))}
        </span>
      </div>

      {practice && (
        <SkyWarSettings cfg={cfg} onChange={changeCfg}
          onReset={() => { saveCfgLocal(DEFAULT_CFG); setLocalRef.current?.(m => ({ ...m, sky: practiceSky(m.sky.round + 1, { ...DEFAULT_CFG }, m.sky.map) })); }}
          title="Chỉ số phòng tập" note="Đổi là áp dụng ngay. Lần sau tạo phòng sẽ dùng lại bộ số này." />
      )}
    </div>
  );
}
