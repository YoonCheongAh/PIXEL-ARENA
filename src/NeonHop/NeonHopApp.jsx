import { useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "../auth/AuthContext";
import UserAvatar from "../components/UserAvatar";
import { sfx, isMuted, setMuted } from "./neonHopSound";
import { subscribeBoard, subscribeMine, submitScore, weekId } from "./leaderboardService";

/* ─────────────────────────────────────────────
   CẤU HÌNH GAME (toạ độ logic 360×640, canvas tự scale)
───────────────────────────────────────────── */
const W = 360;
const H = 640;
const GROUND_H = 84;
const GROUND_Y = H - GROUND_H;
const ORB_X = 104;
const ORB_R = 12;
const GRAVITY = 1550;
const FLAP_V = -440;
const MAX_FALL = 720;
const GATE_W = 58;
const STEP = 1 / 120;

const speedFor = s => Math.min(150 + s * 2.2, 230);
const gapFor = s => Math.max(170 - s * 0.9, 128);
const spacingFor = s => Math.max(215 - s * 0.6, 185);
const hueFor = s => (300 + Math.floor(s / 10) * 42) % 360;

const BEST_LOCAL_KEY = "neonhop_best_local";
const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const MEDALS = [
  { min: 80, name: "Kim cương", color: "#7df9ff" },
  { min: 40, name: "Vàng", color: "#ffd54a" },
  { min: 20, name: "Bạc", color: "#d7dde8" },
  { min: 10, name: "Đồng", color: "#e0955a" },
];
const medalFor = s => MEDALS.find(m => s >= m.min) || null;

/* Thành phố nền: sinh 1 lần, cuộn lặp vô hạn */
function makeSkyline(seed, count, minH, maxH) {
  let x = 0;
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const out = [];
  for (let i = 0; i < count; i++) {
    const w = 26 + rnd() * 44;
    const h = minH + rnd() * (maxH - minH);
    const windows = [];
    for (let wy = 8; wy < h - 6; wy += 11) {
      for (let wx = 5; wx < w - 6; wx += 9) if (rnd() < 0.28) windows.push([wx, wy]);
    }
    out.push({ x, w, h, windows });
    x += w + 2 + rnd() * 6;
  }
  return { buildings: out, width: x };
}

function newWorld() {
  return {
    phase: "ready", // ready | playing | dying | over
    y: H * 0.42,
    vy: 0,
    rot: 0,
    t: 0,
    score: 0,
    gates: [],
    particles: [],
    trail: [],
    scroll: 0,
    shake: 0,
    flash: 0,
    deadAt: 0,
    popups: [],
  };
}

const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: (i * 97.3) % W,
  y: (i * 53.7) % (GROUND_Y - 160),
  r: (i % 3) * 0.4 + 0.5,
  p: i * 0.7,
}));
const FAR = makeSkyline(7, 26, 60, 170);
const NEAR = makeSkyline(31, 20, 40, 110);

/* ─────────────────────────────────────────────
   VẼ
───────────────────────────────────────────── */
function drawScene(c, w, now) {
  const hue = hueFor(w.score);

  // Bầu trời
  const sky = c.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, "#07061a");
  sky.addColorStop(0.6, `hsl(${(hue + 250) % 360} 55% 12%)`);
  sky.addColorStop(1, `hsl(${hue} 60% 22%)`);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, GROUND_Y);

  // Sao
  for (const s of STARS) {
    const a = 0.35 + 0.65 * Math.abs(Math.sin(now / 900 + s.p));
    c.fillStyle = `rgba(255,255,255,${a * 0.8})`;
    c.fillRect((s.x - w.scroll * 0.03 + W * 10) % W, s.y, s.r, s.r);
  }

  // Mặt trời lưới kiểu synthwave
  const sunY = GROUND_Y - 40;
  c.save();
  c.beginPath();
  c.arc(W * 0.7, sunY, 78, Math.PI, 0);
  c.clip();
  const sun = c.createLinearGradient(0, sunY - 78, 0, sunY);
  sun.addColorStop(0, "#ffe27a");
  sun.addColorStop(1, `hsl(${hue} 90% 60%)`);
  c.fillStyle = sun;
  c.fillRect(W * 0.7 - 80, sunY - 80, 160, 80);
  c.fillStyle = `hsl(${(hue + 250) % 360} 55% 14%)`;
  for (let i = 0; i < 6; i++) c.fillRect(W * 0.7 - 80, sunY - 34 + i * 6.5, 160, 1.5 + i * 0.7);
  c.restore();

  // Thành phố 2 lớp
  const drawCity = (city, factor, base, body, win) => {
    const off = (w.scroll * factor) % city.width;
    c.fillStyle = body;
    for (let rep = 0; rep < 2; rep++) {
      for (const b of city.buildings) {
        const x = b.x - off + rep * city.width;
        if (x > W || x + b.w < 0) continue;
        c.fillRect(x, base - b.h, b.w, b.h);
      }
    }
    c.fillStyle = win;
    for (let rep = 0; rep < 2; rep++) {
      for (const b of city.buildings) {
        const x = b.x - off + rep * city.width;
        if (x > W || x + b.w < 0) continue;
        for (const [wx, wy] of b.windows) c.fillRect(x + wx, base - b.h + wy, 3, 4);
      }
    }
  };
  drawCity(FAR, 0.15, GROUND_Y, "#120f2e", `hsla(${hue} 90% 70% / 0.35)`);
  drawCity(NEAR, 0.35, GROUND_Y, "#0a0920", "rgba(255,220,140,0.55)");

  // Cổng neon
  for (const g of w.gates) drawGate(c, g, hue);

  // Mặt đất: lưới phối cảnh
  const gr = c.createLinearGradient(0, GROUND_Y, 0, H);
  gr.addColorStop(0, "#14082a");
  gr.addColorStop(1, "#05030c");
  c.fillStyle = gr;
  c.fillRect(0, GROUND_Y, W, GROUND_H);
  c.strokeStyle = `hsla(${hue} 100% 65% / 0.55)`;
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 1; i < 7; i++) {
    const y = GROUND_Y + (i * i * GROUND_H) / 49;
    c.moveTo(0, y); c.lineTo(W, y);
  }
  const gOff = w.scroll % 40;
  for (let x = -200; x < W + 200; x += 40) {
    const x0 = x - gOff;
    c.moveTo(x0, GROUND_Y);
    c.lineTo(W / 2 + (x0 - W / 2) * 2.6, H);
  }
  c.stroke();
  c.shadowColor = `hsl(${hue} 100% 60%)`;
  c.shadowBlur = 12;
  c.fillStyle = `hsl(${hue} 100% 70%)`;
  c.fillRect(0, GROUND_Y, W, 2);
  c.shadowBlur = 0;

  // Vệt sáng + hạt
  for (const p of w.trail) {
    c.fillStyle = `hsla(${p.h} 100% 70% / ${p.life * 0.5})`;
    c.beginPath();
    c.arc(p.x, p.y, ORB_R * 0.75 * p.life, 0, Math.PI * 2);
    c.fill();
  }
  for (const p of w.particles) {
    c.fillStyle = `hsla(${p.h} 100% ${p.l}% / ${p.life})`;
    c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
  }

  drawOrb(c, w, now);

  // Chữ +1 bay lên
  c.textAlign = "center";
  c.font = "10px 'Press Start 2P', monospace";
  for (const p of w.popups) {
    c.fillStyle = `rgba(255,255,255,${p.life})`;
    c.fillText(p.text, p.x, p.y);
  }
}

function drawGate(c, g, hue) {
  const top = g.gapY - g.gap / 2;
  const bot = g.gapY + g.gap / 2;
  const col = `hsl(${hue} 100% 62%)`;
  const body = c.createLinearGradient(g.x, 0, g.x + GATE_W, 0);
  body.addColorStop(0, "#1a0b33");
  body.addColorStop(0.5, "#2a1250");
  body.addColorStop(1, "#140826");

  const pillar = (y, h, capY) => {
    if (h <= 0) return;
    c.fillStyle = body;
    c.fillRect(g.x, y, GATE_W, h);
    // vạch trang trí
    c.fillStyle = `hsla(${hue} 100% 70% / 0.18)`;
    for (let yy = y + 10; yy < y + h; yy += 22) c.fillRect(g.x + 8, yy, GATE_W - 16, 2);
    c.save();
    c.shadowColor = col;
    c.shadowBlur = 14;
    c.strokeStyle = col;
    c.lineWidth = 2;
    c.strokeRect(g.x + 1, y, GATE_W - 2, h);
    // nắp cổng
    c.fillStyle = col;
    c.fillRect(g.x - 5, capY, GATE_W + 10, 6);
    c.restore();
  };
  pillar(0, top, top - 6);
  pillar(bot, GROUND_Y - bot, bot);
}

function drawOrb(c, w, now) {
  const hue = hueFor(w.score);
  const bob = w.phase === "ready" ? Math.sin(now / 260) * 7 : 0;
  const y = w.y + bob;
  c.save();
  c.translate(ORB_X, y);
  c.rotate(w.rot);

  // Hào quang
  const glow = c.createRadialGradient(0, 0, 2, 0, 0, ORB_R * 2.6);
  glow.addColorStop(0, `hsla(${(hue + 180) % 360} 100% 70% / 0.55)`);
  glow.addColorStop(1, "transparent");
  c.fillStyle = glow;
  c.beginPath();
  c.arc(0, 0, ORB_R * 2.6, 0, Math.PI * 2);
  c.fill();

  // Thân
  const body = c.createRadialGradient(-4, -5, 2, 0, 0, ORB_R);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.35, `hsl(${(hue + 180) % 360} 100% 72%)`);
  body.addColorStop(1, `hsl(${(hue + 200) % 360} 90% 45%)`);
  c.fillStyle = body;
  c.beginPath();
  c.arc(0, 0, ORB_R, 0, Math.PI * 2);
  c.fill();

  // Cánh nhỏ đập theo nhịp
  const flapA = w.phase === "playing" || w.phase === "ready" ? Math.sin(now / 55) * 0.6 : 0.4;
  c.fillStyle = "rgba(255,255,255,0.85)";
  c.save();
  c.translate(-4, 1);
  c.rotate(-0.6 + flapA);
  c.beginPath();
  c.ellipse(-7, 0, 8, 4, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // Mắt
  const dead = w.phase === "dying" || w.phase === "over";
  c.fillStyle = "#0b0820";
  if (dead) {
    c.strokeStyle = "#0b0820";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(2, -6); c.lineTo(8, 0); c.moveTo(8, -6); c.lineTo(2, 0);
    c.stroke();
  } else {
    c.beginPath(); c.arc(5, -3, 3.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff";
    c.beginPath(); c.arc(6, -4, 1.1, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/* ─────────────────────────────────────────────
   VẬT LÝ
───────────────────────────────────────────── */
function circleHitsRect(cx, cy, r, x, y, w, h) {
  const nx = Math.max(x, Math.min(cx, x + w));
  const ny = Math.max(y, Math.min(cy, y + h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

function burst(w, x, y, n, hue, speed = 220) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    w.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 1, s: 2 + Math.random() * 3, h: hue + Math.random() * 40, l: 60 + Math.random() * 20,
    });
  }
}

function step(w, dt, events) {
  w.t += dt;
  const hue = hueFor(w.score);

  // hạt & popup
  for (const p of w.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.life -= dt * 1.4;
  }
  w.particles = w.particles.filter(p => p.life > 0);
  for (const p of w.trail) p.life -= dt * 3;
  w.trail = w.trail.filter(p => p.life > 0);
  for (const p of w.popups) { p.y -= 40 * dt; p.life -= dt * 1.5; }
  w.popups = w.popups.filter(p => p.life > 0);
  w.shake = Math.max(0, w.shake - dt * 30);
  w.flash = Math.max(0, w.flash - dt * 3);

  if (w.phase === "ready") {
    w.scroll += 60 * dt;
    return;
  }
  if (w.phase === "over") return;

  const speed = w.phase === "playing" ? speedFor(w.score) : 0;
  w.scroll += speed * dt;

  // Orb
  w.vy = Math.min(w.vy + GRAVITY * dt, MAX_FALL);
  w.y += w.vy * dt;
  const targetRot = Math.max(-0.45, Math.min(1.3, w.vy / 520));
  w.rot += (targetRot - w.rot) * Math.min(1, dt * 10);
  if (w.y < ORB_R) { w.y = ORB_R; w.vy = Math.max(0, w.vy); }

  if (w.phase === "playing" && Math.random() < 0.6) {
    w.trail.push({ x: ORB_X - 4, y: w.y, life: 1, h: (hue + 180) % 360 });
  }
  for (const p of w.trail) p.x -= speed * dt;

  if (w.phase === "dying") {
    if (w.y + ORB_R >= GROUND_Y) {
      w.y = GROUND_Y - ORB_R;
      w.vy = 0;
      if (!w.deadAt) w.deadAt = w.t;
      if (w.t - w.deadAt > 0.45) { w.phase = "over"; events.push("over"); }
    }
    return;
  }

  // Cổng
  for (const g of w.gates) g.x -= speed * dt;
  w.gates = w.gates.filter(g => g.x + GATE_W > -10);
  const last = w.gates[w.gates.length - 1];
  if (!last || last.x < W - spacingFor(w.score)) {
    const gap = gapFor(w.score);
    const margin = 70;
    const lo = margin + gap / 2;
    const hi = GROUND_Y - margin - gap / 2;
    let gapY = lo + Math.random() * (hi - lo);
    if (last) gapY = Math.max(last.gapY - 170, Math.min(last.gapY + 170, gapY));
    w.gates.push({ x: (last ? last.x + spacingFor(w.score) : W + 40), gapY, gap, scored: false });
  }

  // Ghi điểm
  for (const g of w.gates) {
    if (!g.scored && g.x + GATE_W < ORB_X - ORB_R) {
      g.scored = true;
      w.score += 1;
      w.popups.push({ x: ORB_X, y: w.y - 24, text: "+1", life: 1 });
      burst(w, g.x + GATE_W, g.gapY, 10, hueFor(w.score), 140);
      events.push(w.score % 10 === 0 ? "milestone" : "point");
    }
  }

  // Va chạm
  let hit = w.y + ORB_R >= GROUND_Y;
  for (const g of w.gates) {
    const top = g.gapY - g.gap / 2;
    const bot = g.gapY + g.gap / 2;
    const r = ORB_R - 2; // hitbox hơi rộng lượng
    if (circleHitsRect(ORB_X, w.y, r, g.x - 4, 0, GATE_W + 8, top) ||
        circleHitsRect(ORB_X, w.y, r, g.x - 4, bot, GATE_W + 8, GROUND_Y - bot)) hit = true;
  }
  if (hit) {
    w.phase = "dying";
    w.shake = 10;
    w.flash = 1;
    w.vy = Math.min(w.vy, -180);
    burst(w, ORB_X, w.y, 28, hue);
    events.push("hit");
  }
}

/* ─────────────────────────────────────────────
   STYLES
───────────────────────────────────────────── */
const STYLES = `
.nh-root { width: 100%; max-width: 1040px; padding: 16px; display: flex; gap: 20px; justify-content: center; align-items: flex-start; font-family: 'Space Mono', monospace; color: #f2f0ec; }
.nh-stage { position: relative; height: min(640px, calc(100svh - 82px)); aspect-ratio: 9 / 16; border-radius: 18px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,0.08), 0 20px 60px rgba(160,60,255,0.25); touch-action: manipulation; user-select: none; -webkit-user-select: none; flex-shrink: 0; }
.nh-canvas { width: 100%; height: 100%; display: block; cursor: pointer; }
.nh-hud-score { position: absolute; top: 34px; left: 0; right: 0; text-align: center; font-family: 'Press Start 2P', monospace; font-size: 34px; color: #fff; text-shadow: 0 0 14px rgba(255,120,255,0.8), 0 3px 0 #2a0a40; pointer-events: none; }
.nh-mute { position: absolute; top: 8px; right: 8px; width: 44px; height: 44px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.18); background: rgba(10,8,30,0.6); color: #fff; display: grid; place-items: center; cursor: pointer; z-index: 3; transition: background 0.15s; }
.nh-mute:hover { background: rgba(40,30,80,0.75); }
.nh-mute:active { transform: scale(0.94); }
.nh-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; pointer-events: none; text-align: center; padding: 20px; }
.nh-title { font-family: 'Press Start 2P', monospace; font-size: 30px; line-height: 1.25; color: #fff; text-shadow: 0 0 18px #ff4bd8, 0 0 40px #7a3cff, 0 4px 0 #3a0b52; letter-spacing: 1px; }
.nh-title span { color: #7df9ff; text-shadow: 0 0 18px #33e0ff, 0 4px 0 #0b3a52; }
.nh-hint { font-size: 14px; color: #f2eeff; animation: nh-pulse 1.2s ease-in-out infinite; margin-top: 90px; padding: 8px 14px; border-radius: 999px; background: rgba(8,6,24,0.72); border: 1px solid rgba(255,255,255,0.12); }
@keyframes nh-pulse { 50% { opacity: 0.55; } }
.nh-hint kbd { font-family: inherit; border: 1px solid rgba(255,255,255,0.3); border-radius: 5px; padding: 1px 6px; }
.nh-card { pointer-events: auto; width: 100%; max-width: 270px; background: rgba(14,9,36,0.88); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 18px; box-shadow: 0 10px 40px rgba(0,0,0,0.5); animation: nh-pop 0.35s cubic-bezier(.2,1.4,.4,1); }
@keyframes nh-pop { from { transform: translateY(30px) scale(0.9); opacity: 0; } }
.nh-over-title { font-family: 'Press Start 2P', monospace; font-size: 18px; color: #ff6bd6; text-shadow: 0 0 12px #ff2fc0; margin-bottom: 14px; }
.nh-stats { display: flex; align-items: center; gap: 14px; justify-content: center; }
.nh-medal { width: 62px; height: 62px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; border: 3px solid; flex-shrink: 0; }
.nh-medal-none { border-color: rgba(255,255,255,0.15); color: rgba(255,255,255,0.25); font-size: 12px; }
.nh-statcol { text-align: left; }
.nh-label { font-size: 11px; color: #a9a2d6; text-transform: uppercase; letter-spacing: 1px; }
.nh-num { font-family: 'Press Start 2P', monospace; font-size: 20px; margin: 4px 0 8px; }
.nh-new { display: inline-block; margin-top: 10px; font-size: 11px; font-weight: 700; color: #1a0b00; background: #ffd54a; border-radius: 6px; padding: 3px 8px; animation: nh-pulse 0.8s infinite; }
.nh-btn { margin-top: 14px; width: 100%; min-height: 48px; padding: 12px; border: none; border-radius: 12px; font-family: 'Press Start 2P', monospace; font-size: 12px; color: #12051f; background: linear-gradient(90deg, #7df9ff, #ff6bd6); cursor: pointer; box-shadow: 0 4px 0 #6a2a7a; transition: transform 0.1s; }
.nh-btn:active { transform: translateY(3px); box-shadow: 0 1px 0 #6a2a7a; }
.nh-btn:disabled { opacity: 0.5; cursor: wait; }
.nh-root :focus-visible { outline: 2px solid #7df9ff; outline-offset: 2px; }
.nh-sub { font-size: 12px; color: #a9a2d6; margin-top: 8px; }

.nh-board { flex: 1; max-width: 380px; min-width: 280px; background: #10101a; border: 1px solid rgba(255,255,255,0.07); border-radius: 18px; padding: 16px; max-height: min(640px, calc(100svh - 82px)); display: flex; flex-direction: column; }
.nh-board-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.nh-board-title { font-family: 'Press Start 2P', monospace; font-weight: 400; font-size: 12px; color: #fff; display: flex; align-items: center; gap: 8px; margin: 0; }
.nh-board-title svg { color: #ffd54a; }
.nh-tabs { display: flex; background: rgba(255,255,255,0.05); border-radius: 10px; padding: 3px; gap: 3px; }
.nh-tab { border: none; background: none; color: #a9a2d6; font-family: inherit; font-size: 12px; padding: 8px 12px; min-height: 36px; border-radius: 8px; cursor: pointer; transition: background 0.15s, color 0.15s; }
.nh-tab:hover:not(.on) { color: #fff; background: rgba(255,255,255,0.05); }
.nh-tab.on { background: linear-gradient(90deg, #3b1d6e, #5a1f62); color: #fff; }
.nh-list { list-style: none; overflow-y: auto; flex: 1; margin: 0 -6px; padding: 0 6px; }
.nh-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; font-size: 13px; }
.nh-row + .nh-row { margin-top: 2px; }
.nh-row.me { background: rgba(125,249,255,0.08); box-shadow: inset 0 0 0 1px rgba(125,249,255,0.3); }
.nh-rank { width: 26px; text-align: center; font-family: 'Press Start 2P', monospace; font-size: 10px; color: #8a8aa2; font-variant-numeric: tabular-nums; }
.nh-rank.r1 { color: #ffd54a; font-size: 14px; } .nh-rank.r2 { color: #d7dde8; font-size: 13px; } .nh-rank.r3 { color: #e0955a; font-size: 12px; }
.nh-av { width: 28px; height: 28px; border-radius: 50%; background: #2a1c4a; color: #cbb8ff; display: grid; place-items: center; font-size: 12px; font-weight: 700; flex-shrink: 0; }
.nh-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nh-score { font-family: 'Press Start 2P', monospace; font-size: 11px; color: #7df9ff; font-variant-numeric: tabular-nums; }
.nh-empty { text-align: center; color: #8a8aa2; font-size: 12px; padding: 30px 10px; line-height: 1.7; }
.nh-mine { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.07); font-size: 12px; color: #a0a0b4; display: flex; justify-content: space-between; }
.nh-mine b { color: #fff; }

.nh-skel { height: 44px; border-radius: 10px; margin-top: 2px; background: linear-gradient(90deg, rgba(255,255,255,0.03), rgba(255,255,255,0.07), rgba(255,255,255,0.03)); background-size: 200% 100%; animation: nh-shimmer 1.2s linear infinite; }
@keyframes nh-shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) {
  .nh-hint, .nh-new, .nh-skel { animation: none; }
  .nh-card { animation: none; }
}
@media (max-width: 760px) {
  .nh-root { flex-direction: column; align-items: center; padding: 10px; }
  .nh-stage { height: auto; width: min(100%, calc((100svh - 70px) * 9 / 16)); }
  .nh-board { width: 100%; max-width: 420px; max-height: none; }
  .nh-list { max-height: 420px; }
}
`;

/* ─────────────────────────────────────────────
   ICON (SVG, cùng nét 2px — không dùng emoji)
───────────────────────────────────────────── */
const svgProps = {
  width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false,
};
function SoundOnIcon() {
  return <svg {...svgProps}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" /></svg>;
}
function SoundOffIcon() {
  return <svg {...svgProps}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m22 9-6 6M16 9l6 6" /></svg>;
}
function TrophyIcon() {
  return <svg {...svgProps} width={16} height={16}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>;
}
function StarIcon() {
  return <svg {...svgProps} width={28} height={28} fill="currentColor" stroke="none"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" /></svg>;
}

/* ─────────────────────────────────────────────
   BẢNG XẾP HẠNG
───────────────────────────────────────────── */
function Leaderboard({ tab, setTab, rows, uid, myBest, loading }) {
  const myRank = rows.findIndex(r => r.uid === uid);
  return (
    <aside className="nh-board">
      <div className="nh-board-head">
        <h2 className="nh-board-title" id="nh-board-title"><TrophyIcon /> BXH</h2>
        <div className="nh-tabs" role="tablist" aria-labelledby="nh-board-title">
          {[["week", "Tuần này"], ["all", "Mọi thời đại"]].map(([k, label]) => (
            <button
              key={k}
              role="tab"
              id={`nh-tab-${k}`}
              aria-selected={tab === k}
              aria-controls="nh-board-panel"
              tabIndex={tab === k ? 0 : -1}
              className={`nh-tab ${tab === k ? "on" : ""}`}
              onClick={() => setTab(k)}
              onKeyDown={e => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  const next = tab === "week" ? "all" : "week";
                  setTab(next);
                  document.getElementById(`nh-tab-${next}`)?.focus();
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div id="nh-board-panel" role="tabpanel" aria-labelledby={`nh-tab-${tab}`} style={{ display: "contents" }}>
      {loading ? (
        <div aria-busy="true" aria-label="Đang tải bảng xếp hạng">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="nh-skel" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="nh-empty">Chưa có ai ghi điểm {tab === "week" ? "tuần này" : ""}.<br />Hãy là người đầu tiên!</div>
      ) : (
        <ol className="nh-list">
          {rows.map((r, i) => (
            <li
              key={r.uid}
              className={`nh-row ${r.uid === uid ? "me" : ""}`}
              aria-label={`Hạng ${i + 1}: ${r.name || "Ẩn danh"}, ${r.score} điểm${r.uid === uid ? " (bạn)" : ""}`}
            >
              <span className={`nh-rank ${i < 3 ? `r${i + 1}` : ""}`} aria-hidden="true">{i + 1}</span>
              <UserAvatar name={r.name} avatar={r.avatar} className="nh-av" fallback="?" />
              <span className="nh-name" title={r.name || "Ẩn danh"} aria-hidden="true">{r.name || "Ẩn danh"}</span>
              <span className="nh-score" aria-hidden="true">{r.score}</span>
            </li>
          ))}
        </ol>
      )}
      </div>
      <div className="nh-mine">
        <span>Kỷ lục của bạn: <b>{myBest ?? "—"}</b></span>
        <span>Hạng: <b>{myRank >= 0 ? `#${myRank + 1}` : myBest != null ? `>${rows.length}` : "—"}</b></span>
      </div>
      {tab === "week" && <div className="nh-sub" style={{ textAlign: "right" }}>Tuần {weekId().split("w")[1]} · reset mỗi thứ Hai</div>}
    </aside>
  );
}

/* ─────────────────────────────────────────────
   APP
───────────────────────────────────────────── */
export default function NeonHopApp() {
  const { user, displayName, avatar } = useAuth();
  const uid = user?.uid;
  const canvasRef = useRef(null);
  const worldRef = useRef(newWorld());
  const [phase, setPhase] = useState("ready");
  const [score, setScore] = useState(0);
  const [muted, setMutedState] = useState(isMuted());
  const [localBest, setLocalBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_LOCAL_KEY)) || 0; } catch { return 0; }
  });
  const [newRecord, setNewRecord] = useState(false);
  const [canRestart, setCanRestart] = useState(false);
  const restartRef = useRef(null);
  useEffect(() => { if (canRestart) restartRef.current?.focus({ preventScroll: true }); }, [canRestart]);

  const [tab, setTab] = useState("week");
  const [boards, setBoards] = useState({ week: null, all: null });
  const [mine, setMine] = useState({ week: null, all: null });
  const mineRef = useRef(mine);
  useEffect(() => { mineRef.current = mine; }, [mine]);

  /* Styles */
  useEffect(() => {
    const id = "nh-styles-v1";
    if (document.getElementById(id)) return;
    const el = document.createElement("style");
    el.id = id;
    el.textContent = STYLES;
    document.head.appendChild(el);
  }, []);

  /* Bảng xếp hạng realtime */
  useEffect(() => {
    if (!uid) return;
    const offs = ["week", "all"].flatMap(kind => [
      subscribeBoard(kind, rows => setBoards(b => ({ ...b, [kind]: rows }))),
      subscribeMine(kind, uid, best => setMine(m => ({ ...m, [kind]: best }))),
    ]);
    return () => offs.forEach(f => f());
  }, [uid]);

  /* Kết thúc ván: lưu kỷ lục */
  const finishRun = useCallback(async (final) => {
    setTimeout(() => setCanRestart(true), 550);
    const best = Math.max(localBest, mineRef.current.all ?? 0);
    const isRecord = final > best;
    setNewRecord(isRecord);
    if (isRecord) {
      sfx.record();
      setLocalBest(final);
      try { localStorage.setItem(BEST_LOCAL_KEY, String(final)); } catch { /* ignore */ }
    }
    if (!uid || final <= 0) return;
    const who = { name: displayName, avatar };
    await Promise.all([
      submitScore("week", final, mineRef.current.week, who),
      submitScore("all", final, mineRef.current.all, who),
    ]);
  }, [uid, displayName, avatar, localBest]);

  const finishRef = useRef(finishRun);
  useEffect(() => { finishRef.current = finishRun; }, [finishRun]);

  /* Input */
  const flap = useCallback(() => {
    const w = worldRef.current;
    if (w.phase === "over") return;
    if (w.phase === "dying") return;
    if (w.phase === "ready") {
      w.phase = "playing";
      setPhase("playing");
    }
    w.vy = FLAP_V;
    sfx.flap();
    burst(w, ORB_X - 8, w.y + 6, 5, (hueFor(w.score) + 180) % 360, 90);
  }, []);

  const restart = useCallback(() => {
    worldRef.current = newWorld();
    setPhase("ready");
    setScore(0);
    setNewRecord(false);
    setCanRestart(false);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        if (worldRef.current.phase === "over") { if (canRestart) restart(); }
        else flap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flap, restart, canRestart]);

  /* Vòng lặp game */
  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let shownScore = 0;
    let shownPhase = "ready";

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      acc += Math.min((now - last) / 1000, 0.1);
      last = now;
      const w = worldRef.current;
      const events = [];
      while (acc >= STEP) { step(w, STEP, events); acc -= STEP; }

      for (const ev of events) {
        if (ev === "point") sfx.point();
        else if (ev === "milestone") sfx.milestone();
        else if (ev === "hit") { sfx.hit(); sfx.die(); }
        else if (ev === "over") finishRef.current(w.score);
      }
      if (w.score !== shownScore) { shownScore = w.score; setScore(w.score); }
      if (w.phase !== shownPhase) { shownPhase = w.phase; setPhase(w.phase); }

      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const calm = reducedMotion();
      if (w.shake > 0 && !calm) c.translate((Math.random() - 0.5) * w.shake, (Math.random() - 0.5) * w.shake);
      drawScene(c, w, now);
      if (w.flash > 0 && !calm) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = `rgba(255,255,255,${w.flash * 0.6})`;
        c.fillRect(0, 0, W, H);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onPointerDown = (e) => {
    e.preventDefault();
    if (worldRef.current.phase === "over") return;
    flap();
  };

  const toggleMute = () => { const v = !muted; setMuted(v); setMutedState(v); };

  const best = Math.max(localBest, mine.all ?? 0);
  const medal = medalFor(score);
  const rows = boards[tab];

  return (
    <div className="nh-root">
      <div className="nh-stage">
        <canvas
          ref={canvasRef}
          className="nh-canvas"
          onPointerDown={onPointerDown}
          role="img"
          aria-label="Màn chơi Neon Hop. Nhấn Space, mũi tên lên hoặc chạm để bay."
        />
        <button
          className="nh-mute"
          onClick={toggleMute}
          aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
          aria-pressed={muted}
        >
          {muted ? <SoundOffIcon /> : <SoundOnIcon />}
        </button>

        {phase !== "ready" && phase !== "over" && <div className="nh-hud-score" aria-hidden="true">{score}</div>}

        {phase === "ready" && (
          <div className="nh-overlay">
            <h1 className="nh-title" style={{ fontWeight: 400 }}>NEON<br /><span>HOP</span></h1>
            <div className="nh-hint">Chạm / <kbd>Space</kbd> để bay</div>
            {best > 0 && <div className="nh-sub">Kỷ lục: {best}</div>}
          </div>
        )}

        {phase === "over" && (
          <div className="nh-overlay">
            <div className="nh-card" role="dialog" aria-labelledby="nh-over-title" aria-describedby="nh-over-desc">
              <h2 className="nh-over-title" id="nh-over-title" style={{ fontWeight: 400 }}>GAME OVER</h2>
              <p className="gh-sr-only" id="nh-over-desc" aria-live="assertive">
                {`Bạn đạt ${score} điểm. Kỷ lục ${best}.${newRecord ? " Kỷ lục mới!" : ""}${medal ? ` Huy chương ${medal.name}.` : ""}`}
              </p>
              <div className="nh-stats">
                {medal ? (
                  <div className="nh-medal" style={{ borderColor: medal.color, color: medal.color, boxShadow: `0 0 18px ${medal.color}66` }} title={`Huy chương ${medal.name}`} aria-hidden="true"><StarIcon /></div>
                ) : (
                  <div className="nh-medal nh-medal-none" aria-hidden="true">—</div>
                )}
                <div className="nh-statcol">
                  <div className="nh-label">Điểm</div>
                  <div className="nh-num">{score}</div>
                  <div className="nh-label">Kỷ lục</div>
                  <div className="nh-num" style={{ marginBottom: 0 }}>{best}</div>
                </div>
              </div>
              {medal && <div className="nh-sub">Huy chương {medal.name}</div>}
              {newRecord && <div className="nh-new">★ KỶ LỤC MỚI ★</div>}
              <button className="nh-btn" onClick={restart} disabled={!canRestart} ref={restartRef}>Chơi lại</button>
              <div className="nh-sub">hoặc nhấn Space</div>
            </div>
          </div>
        )}
      </div>

      <Leaderboard
        tab={tab}
        setTab={setTab}
        rows={rows ?? []}
        loading={rows == null}
        uid={uid}
        myBest={mine[tab]}
      />
    </div>
  );
}
