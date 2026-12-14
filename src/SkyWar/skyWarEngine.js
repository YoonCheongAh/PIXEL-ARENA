/* ─────────────────────────────────────────────
   Sky War — va chạm, vật phẩm, vẽ (thuần, không React)
   Toạ độ thế giới cố định 1280×720, nhìn ngang; canvas tự scale.
   Địa hình và giao diện từng bản đồ nằm ở skyWarMaps.js.
───────────────────────────────────────────── */
import { getMap } from "./skyWarMaps";

export const W = 1280;
export const H = 720;

export const MAX_HP = 100;
export const PLANE_R = 16;
export const ACCEL = 1000;          // px/s²
export const MAX_SPEED = 290;       // px/s
export const DRAG = 2.4;            // giảm tốc khi nhả phím
export const AIM_SPEED = 11;        // rad/s — mũi máy bay quay dần về phía con trỏ chuột
export const BULLET_SPEED = 640;
export const BULLET_LIFE = 1.3;     // s
export const BULLET_DMG = 10;
export const TERRAIN_DMG = 3;
export const TERRAIN_HIT_COOLDOWN = 0.7; // s — không trừ máu liên tục khi cọ vào núi
export const COLLIDE_DMG = 50;      // 2 máy bay đâm nhau: mỗi bên mất 50 máu
export const COLLIDE_COOLDOWN = 1;  // s — một cú va chạm chỉ tính 1 lần
export const FIRE_CD = 1;           // mặc định 1 viên/giây (chủ phòng chỉnh được)
export const RAPID_MULT = 0.4;      // item bắn nhanh: thời gian nạp còn 40% (nhanh gấp 2,5 lần)
export const TRIPLE_SPREAD = 0.16;  // rad
export const AMMO_START = 40;       // đạn mỗi ván
export const AMMO_MAX = 80;
export const AMMO_PICK = 25;        // hộp đạn +25

export const SLOTS = ["player1", "player2", "player3", "player4"];

export const COLORS = {
  player1: { body: "#ef476f", dark: "#a8294a", light: "#ff9fb5", label: "Đỏ" },
  player2: { body: "#3a86ff", dark: "#1f4fa8", light: "#9cc2ff", label: "Xanh dương" },
  player3: { body: "#2ec27e", dark: "#1b7a4e", light: "#8ce8bb", label: "Xanh lá" },
  player4: { body: "#ffbe0b", dark: "#b07f00", light: "#ffe07a", label: "Vàng" },
};

export const SPAWNS = {
  player1: { x: 110, y: 150, a: 0 },
  player2: { x: 1170, y: 150, a: Math.PI },
  player3: { x: 110, y: 380, a: 0 },
  player4: { x: 1170, y: 380, a: Math.PI },
};

/* ─────────────────────────────────────────────
   ĐỊA HÌNH (theo bản đồ)
───────────────────────────────────────────── */
function polyY(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    if (x <= x1) {
      const [x0, y0] = pts[i - 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

export function groundY(map, x) {
  return polyY(map.ground, x);
}

/** Va chạm địa hình cho vật tròn bán kính r. Trả về pháp tuyến {nx, ny} (hướng ra chỗ trống) hoặc null. */
export function terrainHit(map, x, y, r) {
  const gy = polyY(map.ground, x);
  if (y + r > gy) {
    const slope = (polyY(map.ground, x + 4) - polyY(map.ground, x - 4)) / 8;
    const len = Math.hypot(slope, 1);
    return { nx: slope / len, ny: -1 / len };
  }
  if (map.ceiling) {
    const cy = polyY(map.ceiling, x);
    if (y - r < cy) {
      const slope = (polyY(map.ceiling, x + 4) - polyY(map.ceiling, x - 4)) / 8;
      const len = Math.hypot(slope, 1);
      return { nx: -slope / len, ny: 1 / len };
    }
  }
  for (const is of map.islands) {
    const dx = (x - is.x) / (is.rx + r);
    const dy = (y - is.y) / (is.ry + r);
    if (dx * dx + dy * dy < 1) {
      const gx = dx / (is.rx + r);
      const gyy = dy / (is.ry + r);
      const len = Math.hypot(gx, gyy) || 1;
      return { nx: gx / len, ny: gyy / len };
    }
  }
  return null;
}

export function bulletBlocked(map, x, y) {
  if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return true;
  if (y > polyY(map.ground, x)) return true;
  if (map.ceiling && y < polyY(map.ceiling, x)) return true;
  for (const is of map.islands) {
    const dx = (x - is.x) / is.rx;
    const dy = (y - is.y) / is.ry;
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

/* ─────────────────────────────────────────────
   VẬT PHẨM: lịch xuất hiện suy ra từ seed của ván → mọi máy thấy giống nhau,
   chỉ việc "nhặt" mới cần ghi lên server (transaction).
───────────────────────────────────────────── */
export const ITEM_TYPES = {
  ammo:   { color: "#eab308", label: "Băng đạn +25" },
  heal:   { color: "#2ec27e", label: "Hồi máu +35" },
  rapid:  { color: "#ff8a00", label: "Bắn nhanh 8s" },
  triple: { color: "#b26bff", label: "Đạn chùm 8s" },
  shield: { color: "#22d3ee", label: "Khiên 10s · đỡ 30 sát thương đạn" },
};
// Băng đạn ra nhiều gấp đôi — đạn có hạn nên phải có nguồn bổ sung đều
const TYPE_KEYS = ["ammo", "ammo", "heal", "rapid", "triple", "shield"];
export const ITEM_FIRST_MS = 5000;
export const ITEM_EVERY_MS = 6000;
export const ITEM_LIFE_MS = 12000;
export const ITEM_R = 14;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function itemAt(map, seed, startAt, i, everyMs = ITEM_EVERY_MS, noAmmo = false) {
  const rnd = mulberry32((seed ^ (i * 2654435761)) >>> 0);
  const [x, y] = map.itemSpots[Math.floor(rnd() * map.itemSpots.length)];
  const spawnAt = startAt + ITEM_FIRST_MS + i * everyMs;
  // đạn vô hạn → không cần hộp băng đạn
  const keys = noAmmo ? TYPE_KEYS.filter(k => k !== "ammo") : TYPE_KEYS;
  return { key: `i${i}`, x, y, type: keys[Math.floor(rnd() * keys.length)], spawnAt, despawnAt: spawnAt + ITEM_LIFE_MS };
}

export function activeItems(sky, now) {
  if (!sky?.startAt || sky.phase !== "fight") return [];
  const map = getMap(sky.map);
  const every = (sky.cfg?.itemEvery ?? ITEM_EVERY_MS / 1000) * 1000;
  const out = [];
  for (let i = 0; i <= 500; i++) {
    const it = itemAt(map, sky.seed ?? 1, sky.startAt, i, every, sky.cfg?.ammoStart === 0);
    if (it.spawnAt > now) break;
    if (now < it.despawnAt && !sky.taken?.[it.key]) out.push(it);
  }
  return out;
}

/* ─────────────────────────────────────────────
   LỚP NỀN TĨNH (vẽ 1 lần mỗi bản đồ, mỗi khung chỉ drawImage)
───────────────────────────────────────────── */
function makeLayer(dpr) {
  const c = document.createElement("canvas");
  c.width = W * dpr;
  c.height = H * dpr;
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  return [c, g];
}

function vGrad(g, y0, y1, stops) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

function polyPath(g, pts, closeY) {
  g.beginPath();
  g.moveTo(0, closeY);
  for (const [x, y] of pts) g.lineTo(x, y);
  g.lineTo(W, closeY);
  g.closePath();
}

function paintBackdrop(g, th, rnd) {
  g.fillStyle = vGrad(g, 0, H, th.sky);
  g.fillRect(0, 0, W, H);

  // Sao
  if (th.stars) {
    for (let i = 0; i < th.stars; i++) {
      const x = rnd() * W, y = rnd() * H * 0.65, r = rnd() * 1.3 + 0.3;
      g.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.65})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  // Cực quang
  if (th.aurora) {
    g.save();
    g.globalCompositeOperation = "lighter";
    const cols = ["rgba(80,255,180,", "rgba(90,200,255,", "rgba(170,120,255,"];
    for (let k = 0; k < 3; k++) {
      const base = 150 + k * 40;
      g.beginPath();
      for (let x = 0; x <= W; x += 16) g.lineTo(x, base + Math.sin(x / 170 + k * 1.7) * 38);
      for (let x = W; x >= 0; x -= 16) g.lineTo(x, base + 90 + Math.sin(x / 150 + k) * 30);
      g.closePath();
      const gr = g.createLinearGradient(0, base - 40, 0, base + 120);
      gr.addColorStop(0, cols[k] + "0)");
      gr.addColorStop(0.45, cols[k] + "0.16)");
      gr.addColorStop(1, cols[k] + "0)");
      g.fillStyle = gr;
      g.fill();
    }
    g.restore();
  }
  // Mặt trời
  if (th.sun) {
    const s = th.sun;
    const glow = g.createRadialGradient(s.x, s.y, s.r * 0.6, s.x, s.y, s.glow);
    glow.addColorStop(0, `rgba(${s.color},0.85)`);
    glow.addColorStop(0.35, `rgba(${s.color},0.3)`);
    glow.addColorStop(1, `rgba(${s.color},0)`);
    g.fillStyle = glow;
    g.fillRect(s.x - s.glow, s.y - s.glow, s.glow * 2, s.glow * 2);
    const disc = g.createRadialGradient(s.x - s.r * 0.3, s.y - s.r * 0.3, 2, s.x, s.y, s.r);
    disc.addColorStop(0, "rgba(255,255,250,1)");
    disc.addColorStop(1, `rgba(${s.color},1)`);
    g.fillStyle = disc;
    g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
  }
  // Mặt trăng
  if (th.moon) {
    const m = th.moon;
    const glow = g.createRadialGradient(m.x, m.y, m.r, m.x, m.y, m.r * 5);
    glow.addColorStop(0, "rgba(200,225,255,0.35)");
    glow.addColorStop(1, "rgba(200,225,255,0)");
    g.fillStyle = glow;
    g.fillRect(m.x - m.r * 5, m.y - m.r * 5, m.r * 10, m.r * 10);
    const disc = g.createRadialGradient(m.x - m.r * 0.35, m.y - m.r * 0.35, 3, m.x, m.y, m.r);
    disc.addColorStop(0, "#ffffff");
    disc.addColorStop(1, "#c9d8ef");
    g.fillStyle = disc;
    g.beginPath(); g.arc(m.x, m.y, m.r, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(140,160,195,0.45)";
    for (const [dx, dy, r] of [[-10, -6, 6], [8, 9, 4.5], [10, -12, 3], [-4, 14, 3.5]]) {
      g.beginPath(); g.arc(m.x + dx, m.y + dy, r, 0, Math.PI * 2); g.fill();
    }
  }
  // Núi xa (trang trí, không va chạm) + lớp sương
  for (const L of th.far) {
    g.fillStyle = L.color;
    g.beginPath();
    g.moveTo(0, H);
    if (L.mesas) {
      g.lineTo(0, L.base + 60);
      for (const [x0, x1, top] of L.mesas) {
        g.lineTo(x0 - 30, L.base + 60);
        g.lineTo(x0, top);
        g.lineTo(x1, top + 4);
        g.lineTo(x1 + 30, L.base + 60);
      }
      g.lineTo(W, L.base + 60);
    } else {
      for (let x = 0; x <= W; x += 12) {
        const wave = L.peaks
          ? -Math.abs(Math.sin(x / L.f1)) * L.amp - Math.abs(Math.sin(x / L.f2)) * L.amp * 0.35
          : Math.sin(x / L.f1) * L.amp + Math.sin(x / L.f2) * L.amp * 0.4;
        g.lineTo(x, L.base + wave);
      }
    }
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    // đỉnh tuyết cho núi xa ban đêm
    if (L.peaks) {
      g.save(); g.clip();
      g.fillStyle = "rgba(230,240,255,0.18)";
      g.fillRect(0, L.base - L.amp * 1.4, W, L.amp * 0.8);
      g.restore();
    }
  }
}

function paintGround(g, map, th, rnd) {
  const pts = map.ground;
  const top = Math.min(...pts.map(p => p[1]));
  polyPath(g, pts, H);
  g.fillStyle = vGrad(g, top, H, [[0, th.ground[0]], [1, th.ground[1]]]);
  g.fill();

  // Kết cấu: đốm, vân đá — chỉ vẽ bên trong đất
  g.save();
  polyPath(g, pts, H);
  g.clip();
  if (th.strata) {
    g.strokeStyle = th.strata;
    g.lineWidth = 3;
    for (let y = top + 18; y < H; y += 22) {
      g.beginPath();
      for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin(x / 60 + y) * 4);
      g.stroke();
    }
  }
  g.fillStyle = th.speckle;
  for (let i = 0; i < 700; i++) {
    const x = rnd() * W, y = top + rnd() * (H - top);
    g.fillRect(x, y, 1.5 + rnd() * 2.5, 1.5 + rnd() * 1.5);
  }
  // bóng tối phía dưới cho có chiều sâu
  g.fillStyle = vGrad(g, top, H, [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.35)"]]);
  g.fillRect(0, top, W, H - top);
  g.restore();

  // Viền mặt đất: cỏ / cát / tuyết
  g.lineJoin = "round";
  g.lineCap = "round";
  g.strokeStyle = th.rim.color;
  g.lineWidth = th.rim.width;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y + th.rim.width / 2 - 2) : g.moveTo(x, y + th.rim.width / 2 - 2)));
  g.stroke();
  g.strokeStyle = th.rim.light;
  g.lineWidth = 2.5;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();

  // Ngọn cỏ
  if (th.rim.tufts) {
    for (let i = 0; i < 160; i++) {
      const x = rnd() * W;
      const y = polyY(pts, x) + 2;
      const h = 4 + rnd() * 7;
      g.strokeStyle = rnd() > 0.5 ? th.rim.light : th.rim.color;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - h * 0.6, x + (rnd() - 0.5) * 6, y - h);
      g.stroke();
    }
  }
}

function paintCeiling(g, map, th) {
  if (!map.ceiling) return;
  const pts = map.ceiling;
  const bottom = Math.max(...pts.map(p => p[1]));
  polyPath(g, pts, 0);
  g.fillStyle = vGrad(g, 0, bottom, [[0, th.ceilingFill[0]], [1, th.ceilingFill[1]]]);
  g.fill();
  // viền sáng của nhũ băng
  g.strokeStyle = "rgba(220,245,255,0.85)";
  g.lineWidth = 2.5;
  g.lineJoin = "round";
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  // vệt phản quang dọc nhũ băng
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 1.5;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    if (y > pts[i - 1][1] && y > pts[i + 1][1]) {
      g.beginPath(); g.moveTo(x - 4, y - 50); g.lineTo(x - 1, y - 8); g.stroke();
    }
  }
}

function paintIslands(g, map, th, rnd) {
  for (const is of map.islands) {
    const top = is.y - is.ry * 0.25;
    // khối đá lởm chởm (nằm gọn trong elip va chạm)
    g.beginPath();
    g.moveTo(is.x - is.rx * 0.98, top);
    const steps = 11;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const px = is.x - is.rx + t * is.rx * 2;
      const dx = (px - is.x) / is.rx;
      const yMax = is.y + is.ry * Math.sqrt(Math.max(0, 1 - dx * dx));
      const jag = k % 2 ? 0.92 : 0.5 + rnd() * 0.15;
      g.lineTo(px, top + (yMax - top) * jag);
    }
    g.lineTo(is.x + is.rx * 0.98, top);
    g.closePath();
    g.fillStyle = vGrad(g, top, is.y + is.ry, [[0, th.island[0]], [1, th.island[1]]]);
    g.fill();
    // khối sáng bên trái, tối bên phải
    g.save();
    g.clip();
    const side = g.createLinearGradient(is.x - is.rx, 0, is.x + is.rx, 0);
    side.addColorStop(0, "rgba(255,255,255,0.18)");
    side.addColorStop(0.5, "rgba(255,255,255,0)");
    side.addColorStop(1, "rgba(0,0,0,0.25)");
    g.fillStyle = side;
    g.fillRect(is.x - is.rx, top, is.rx * 2, is.ry * 2);
    if (th.strata) {
      g.strokeStyle = th.strata;
      g.lineWidth = 2;
      for (let y = top + 6; y < is.y + is.ry; y += 7) {
        g.beginPath(); g.moveTo(is.x - is.rx, y); g.lineTo(is.x + is.rx, y + 2); g.stroke();
      }
    }
    g.restore();
    // rễ cây / nhũ băng treo bên dưới (chỉ trang trí, ngắn để không lệch va chạm nhiều)
    if (th.roots) {
      g.strokeStyle = th.roots;
      g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const x = is.x - is.rx * 0.5 + rnd() * is.rx;
        const y0 = is.y + is.ry * 0.4;
        g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + 5, y0 + 10, x - 2, y0 + 16 + rnd() * 8); g.stroke();
      }
    }
    // mặt trên
    g.beginPath();
    g.ellipse(is.x, top, is.rx, is.ry * 0.42, 0, Math.PI, 0);
    g.lineTo(is.x + is.rx, top + 6);
    g.ellipse(is.x, top + 6, is.rx, 6, 0, 0, Math.PI);
    g.closePath();
    g.fillStyle = th.islandTop;
    g.fill();
    g.fillStyle = th.islandTopDark;
    g.fillRect(is.x - is.rx, top, is.rx * 2, 5);
    g.fillStyle = "rgba(255,255,255,0.25)";
    g.beginPath();
    g.ellipse(is.x - is.rx * 0.25, top - is.ry * 0.2, is.rx * 0.45, is.ry * 0.12, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** Nền + địa hình của một bản đồ */
export function renderStaticLayer(map, dpr) {
  const [c, g] = makeLayer(dpr);
  const th = map.theme;
  const rnd = mulberry32(map.id.length * 7919 + map.id.charCodeAt(0));
  paintBackdrop(g, th, rnd);
  paintCeiling(g, map, th);
  paintGround(g, map, th, rnd);
  paintIslands(g, map, th, rnd);
  return c;
}

/** Lớp phủ trên cùng: tia nắng, ám màu, tối viền */
export function renderOverlayLayer(map, dpr) {
  const [c, g] = makeLayer(dpr);
  const th = map.theme;
  if (th.sun) {
    g.save();
    g.globalCompositeOperation = "lighter";
    const { x, y } = th.sun;
    for (let k = 0; k < 6; k++) {
      // mặt trời cao → tia chiếu xuống; mặt trời lặn thấp → tia toả lên trời
      const a = th.sun.y > 300 ? -Math.PI / 2 - 0.55 + k * 0.22 : Math.PI * 0.55 + k * 0.17;
      const len = 900;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a - 0.03) * len, y + Math.sin(a - 0.03) * len);
      g.lineTo(x + Math.cos(a + 0.03) * len, y + Math.sin(a + 0.03) * len);
      g.closePath();
      const gr = g.createRadialGradient(x, y, 20, x, y, len);
      gr.addColorStop(0, `rgba(${th.sun.color},0.10)`);
      gr.addColorStop(1, `rgba(${th.sun.color},0)`);
      g.fillStyle = gr;
      g.fill();
    }
    g.restore();
  }
  if (th.tint) {
    g.fillStyle = th.tint;
    g.fillRect(0, 0, W, H);
  }
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,10,0.38)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  return c;
}

/* ─────────────────────────────────────────────
   MÂY & THỜI TIẾT (không trạng thái: vị trí suy ra từ thời gian)
───────────────────────────────────────────── */
const fract = v => v - Math.floor(v);
const hash = (i, k) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const wrap = (v, m) => ((v % m) + m) % m;

function drawCloud(g, x, y, s, cl) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = `rgba(${cl.shade},${cl.alpha * 0.9})`;
  g.beginPath();
  g.arc(4, 10, 26, 0, Math.PI * 2);
  g.arc(34, 4, 30, 0, Math.PI * 2);
  g.arc(64, 10, 24, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `rgba(${cl.color},${cl.alpha})`;
  g.beginPath();
  g.arc(0, 0, 26, 0, Math.PI * 2);
  g.arc(28, -12, 32, 0, Math.PI * 2);
  g.arc(58, -2, 24, 0, Math.PI * 2);
  g.arc(32, 4, 26, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function drawClouds(g, map, t) {
  const cl = map.theme.clouds;
  for (let i = 0; i < cl.count; i++) {
    const v = 5 + hash(i, 1) * 12;
    const x = wrap(hash(i, 2) * (W + 240) + t * v, W + 240) - 140;
    const y = 50 + hash(i, 3) * 260;
    drawCloud(g, x, y, 0.6 + hash(i, 4) * 0.7, cl);
  }
}

export function drawWeather(g, map, t, calm) {
  const w = map.theme.weather;
  if (!w || calm) return;
  g.save();
  for (let i = 0; i < w.count; i++) {
    const r1 = hash(i, 5), r2 = hash(i, 6), r3 = hash(i, 7);
    let x, y, size, alpha;
    if (w.kind === "snow") {
      x = wrap(r2 * W + t * (-8 + r1 * 16) + Math.sin(t * 0.9 + i) * 14, W);
      y = wrap(r3 * H + t * (28 + r1 * 46), H);
      size = 1 + r1 * 2.2;
      alpha = 0.45 + r1 * 0.5;
    } else if (w.kind === "dust") {
      x = wrap(r2 * W + t * (50 + r1 * 90), W);
      y = wrap(r3 * H + Math.sin(t * 0.6 + i) * 10, H);
      size = 0.8 + r1 * 1.6;
      alpha = 0.18 + r2 * 0.3;
    } else {
      x = wrap(r2 * W + t * (8 + r1 * 14), W);
      y = wrap(r3 * H - t * (5 + r2 * 8), H);
      size = 1 + r1 * 1.6;
      alpha = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * 3 + i));
    }
    g.fillStyle = `rgba(${w.color},${alpha})`;
    g.beginPath();
    g.arc(x, y, size, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/* ─────────────────────────────────────────────
   MÁY BAY
───────────────────────────────────────────── */
/** Lưu vệt khói sau đuôi máy bay (gọi mỗi khung) */
export function pushTrail(p, dt) {
  p.trail = p.trail || [];
  p.trailT = (p.trailT || 0) + dt;
  if (p.trailT < 0.03) return;
  p.trailT = 0;
  p.trail.push({ x: p.x - Math.cos(p.a) * 20, y: p.y - Math.sin(p.a) * 20 });
  if (p.trail.length > 16) p.trail.shift();
}

export function drawTrail(g, p, rgb) {
  const tr = p.trail;
  if (!tr || tr.length < 2) return;
  g.save();
  g.lineCap = "round";
  for (let i = 1; i < tr.length; i++) {
    const k = i / tr.length;
    g.strokeStyle = `rgba(${rgb},${k * 0.38})`;
    g.lineWidth = 1 + k * 4;
    g.beginPath();
    g.moveTo(tr[i - 1].x, tr[i - 1].y);
    g.lineTo(tr[i].x, tr[i].y);
    g.stroke();
  }
  g.restore();
}

/** Bóng máy bay đổ xuống mặt đất — càng bay cao bóng càng nhỏ và mờ */
export function drawShadow(g, map, p) {
  const gy = polyY(map.ground, p.x);
  const h = gy - p.y;
  if (h < 0) return;
  const alpha = Math.max(0, 0.3 - h / 1500);
  if (alpha <= 0.01) return;
  const s = 1 - Math.min(0.6, h / 900);
  g.fillStyle = `rgba(0,0,0,${alpha})`;
  g.beginPath();
  g.ellipse(p.x, gy + 2, 20 * s, 4 * s, 0, 0, Math.PI * 2);
  g.fill();
}

function fuselage(g) {
  g.beginPath();
  g.moveTo(-21, -1.5);
  g.quadraticCurveTo(-12, -6.5, -6, -6.5);
  g.lineTo(12, -6);
  g.quadraticCurveTo(20, -5, 21, 0);
  g.quadraticCurveTo(20, 5, 12, 6);
  g.lineTo(-6, 5.5);
  g.quadraticCurveTo(-14, 4, -21, 1.5);
  g.closePath();
}

export function drawPlane(g, p, colors, t) {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.a);
  // Quay qua trái thì lật dọc để buồng lái luôn hướng lên (như máy bay lộn vòng)
  if (Math.cos(p.a) < 0) g.scale(1, -1);

  // cánh phía xa (sau thân)
  g.fillStyle = colors.dark;
  g.beginPath();
  g.moveTo(-3, -1); g.lineTo(9, -1); g.lineTo(5, -5); g.lineTo(-6, -5); g.closePath();
  g.fill();
  // đuôi đứng
  const fin = g.createLinearGradient(-22, -15, -12, -2);
  fin.addColorStop(0, colors.light);
  fin.addColorStop(1, colors.dark);
  g.fillStyle = fin;
  g.beginPath();
  g.moveTo(-21, -2); g.lineTo(-11, -3); g.lineTo(-18, -15); g.lineTo(-23, -15); g.closePath();
  g.fill();
  // thân
  const body = g.createLinearGradient(0, -7, 0, 7);
  body.addColorStop(0, colors.light);
  body.addColorStop(0.45, colors.body);
  body.addColorStop(1, colors.dark);
  fuselage(g);
  g.fillStyle = body;
  g.fill();
  // sọc trắng gần đuôi + phù hiệu
  g.save();
  fuselage(g);
  g.clip();
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.fillRect(-13, -8, 3, 16);
  g.restore();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(-2, 1, 3.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = colors.dark;
  g.beginPath(); g.arc(-2, 1, 1.8, 0, Math.PI * 2); g.fill();
  fuselage(g);
  g.strokeStyle = "rgba(0,0,0,0.35)";
  g.lineWidth = 1;
  g.stroke();
  // cánh ngang đuôi
  g.fillStyle = colors.dark;
  g.beginPath(); g.roundRect(-23, 0.5, 10, 2.6, 1.3); g.fill();
  // cánh chính phía gần
  g.beginPath();
  g.moveTo(-5, 1); g.lineTo(10, 1); g.lineTo(6, 7.5); g.lineTo(-7, 7.5); g.closePath();
  g.fillStyle = colors.body;
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.3)";
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.45)";
  g.beginPath(); g.moveTo(-4, 1.8); g.lineTo(9, 1.8); g.stroke();
  // buồng lái kính
  const glass = g.createLinearGradient(0, -10, 0, -5);
  glass.addColorStop(0, "#f0fcff");
  glass.addColorStop(1, "#4f97c0");
  g.fillStyle = glass;
  g.beginPath();
  g.ellipse(5, -5.5, 6, 4.2, 0, Math.PI, 0);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.3)";
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(2.5, -8); g.lineTo(5, -9); g.stroke();
  // mũi
  const nose = g.createRadialGradient(20, -1, 0.5, 21, 0, 3.4);
  nose.addColorStop(0, "#f2f2f2");
  nose.addColorStop(1, "#5a5a5a");
  g.fillStyle = nose;
  g.beginPath(); g.arc(21, 0, 3.2, 0, Math.PI * 2); g.fill();
  // cánh quạt: đĩa mờ + 1 cánh đang quay
  g.fillStyle = "rgba(230,230,230,0.22)";
  g.beginPath(); g.ellipse(23.5, 0, 1.8, 12.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(30,30,30,0.65)";
  g.beginPath(); g.ellipse(23.5, 0, 1.3, 12 * Math.abs(Math.sin(t * 47)) + 1.5, 0, 0, Math.PI * 2); g.fill();
  g.restore();

  // khiên — p.sh = độ bền còn lại (0..1), khiên yếu thì mờ dần
  if (p.sh > 0) {
    const r = PLANE_R + 11 + Math.sin(t * 8) * 1.5;
    g.save();
    g.globalAlpha = 0.35 + 0.65 * Math.min(1, p.sh);
    const bub = g.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r);
    bub.addColorStop(0, "rgba(34,211,238,0)");
    bub.addColorStop(1, "rgba(34,211,238,0.32)");
    g.fillStyle = bub;
    g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(165,243,252,${0.6 + Math.sin(t * 10) * 0.3})`;
    g.lineWidth = 2;
    g.setLineDash([10, 6]);
    g.lineDashOffset = -t * 30;
    g.stroke();
    g.restore();
  }
  // nháy sáng khi trúng đạn
  if (p.flash > 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = Math.min(1, p.flash) * 0.8;
    g.fillStyle = "#fff";
    g.beginPath(); g.arc(p.x, p.y, PLANE_R + 2, 0, Math.PI * 2); g.fill();
    g.restore();
  }
}

export function drawPlaneLabel(g, p, name, colors, isMe) {
  const w = 46;
  const x = p.x - w / 2;
  const y = p.y - PLANE_R - 18;
  const max = p.maxHp ?? MAX_HP;
  const pct = Math.max(0, Math.min(1, (p.hp ?? max) / max));
  g.fillStyle = "rgba(8,14,28,0.7)";
  g.beginPath(); g.roundRect(x - 1.5, y - 1.5, w + 3, 8, 4); g.fill();
  g.fillStyle = pct > 0.5 ? "#2ec27e" : pct > 0.25 ? "#ffbe0b" : "#ef476f";
  g.beginPath(); g.roundRect(x, y, Math.max(2, w * pct), 5, 2.5); g.fill();
  g.font = "bold 11px system-ui, sans-serif";
  g.textAlign = "center";
  g.lineWidth = 3.5;
  g.lineJoin = "round";
  g.strokeStyle = "rgba(8,14,28,0.85)";
  const label = isMe ? `${name} (bạn)` : name;
  // giữ chữ trong khung khi máy bay sát mép màn hình
  const half = g.measureText(label).width / 2 + 3;
  const tx = Math.max(half, Math.min(W - half, p.x));
  g.strokeText(label, tx, y - 5);
  g.fillStyle = isMe ? "#fff" : colors.light ?? colors.body;
  g.fillText(label, tx, y - 5);
}

/* ─────────────────────────────────────────────
   ĐẠN, VẬT PHẨM
───────────────────────────────────────────── */
export function drawBullet(g, b, color) {
  const tx = b.x - Math.cos(b.a) * 18, ty = b.y - Math.sin(b.a) * 18;
  g.save();
  g.lineCap = "round";
  // viền tối để đạn vẫn rõ trên nền trời sáng
  g.strokeStyle = "rgba(10,10,30,0.35)";
  g.lineWidth = 5.5;
  g.beginPath(); g.moveTo(b.x - Math.cos(b.a) * 8, b.y - Math.sin(b.a) * 8); g.lineTo(b.x, b.y); g.stroke();
  const gr = g.createLinearGradient(tx, ty, b.x, b.y);
  gr.addColorStop(0, color + "00");
  gr.addColorStop(1, color);
  g.strokeStyle = gr;
  g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(tx, ty); g.lineTo(b.x, b.y); g.stroke();
  g.fillStyle = color + "55";
  g.beginPath(); g.arc(b.x, b.y, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fffbe8";
  g.beginPath(); g.arc(b.x, b.y, 2.4, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function drawItem(g, it, t, now) {
  const info = ITEM_TYPES[it.type];
  const y = it.y + Math.sin(t * 3 + it.x) * 4;
  const left = it.despawnAt - now;
  g.save();
  // sắp biến mất → nhấp nháy
  if (left < 3000 && Math.floor(now / 140) % 2) g.globalAlpha = 0.35;
  // quầng sáng
  const halo = g.createRadialGradient(it.x, y, ITEM_R * 0.6, it.x, y, ITEM_R * 2.6);
  halo.addColorStop(0, info.color + "88");
  halo.addColorStop(1, info.color + "00");
  g.fillStyle = halo;
  g.beginPath(); g.arc(it.x, y, ITEM_R * 2.6, 0, Math.PI * 2); g.fill();
  // vòng xoay
  g.strokeStyle = info.color;
  g.lineWidth = 2;
  g.setLineDash([5, 5]);
  g.lineDashOffset = -t * 24;
  g.beginPath(); g.arc(it.x, y, ITEM_R + 5, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  // đĩa
  const disc = g.createRadialGradient(it.x - 4, y - 5, 1, it.x, y, ITEM_R);
  disc.addColorStop(0, "#ffffff");
  disc.addColorStop(1, "#dfe7f1");
  g.fillStyle = disc;
  g.beginPath(); g.arc(it.x, y, ITEM_R, 0, Math.PI * 2); g.fill();
  g.lineWidth = 3;
  g.strokeStyle = info.color;
  g.stroke();
  g.fillStyle = info.color;
  g.lineCap = "round";
  if (it.type === "heal") {
    g.fillRect(it.x - 7, y - 2.5, 14, 5);
    g.fillRect(it.x - 2.5, y - 7, 5, 14);
  } else if (it.type === "rapid") {
    for (const dx of [-4, 3]) {
      g.beginPath();
      g.moveTo(it.x + dx - 3, y - 6); g.lineTo(it.x + dx + 3, y); g.lineTo(it.x + dx - 3, y + 6);
      g.stroke();
    }
  } else if (it.type === "triple") {
    for (const dy of [-6, 0, 6]) {
      g.beginPath(); g.arc(it.x, y + dy, 2.6, 0, Math.PI * 2); g.fill();
    }
  } else if (it.type === "ammo") {
    for (const dx of [-5, 0, 5]) {
      g.fillRect(it.x + dx - 1.6, y - 3, 3.2, 9);
      g.beginPath(); g.arc(it.x + dx, y - 3, 1.6, Math.PI, 0); g.fill();
    }
  } else {
    g.beginPath();
    g.moveTo(it.x, y - 8); g.lineTo(it.x + 7, y - 4); g.lineTo(it.x + 6, y + 3);
    g.lineTo(it.x, y + 8); g.lineTo(it.x - 6, y + 3); g.lineTo(it.x - 7, y - 4); g.closePath();
    g.fill();
  }
  g.restore();
}

/* ─────────────────────────────────────────────
   HẠT HIỆU ỨNG
   k: undefined (chấm), "glow" (sáng cộng màu), "ring" (sóng xung kích),
      "smoke" (khói phình ra), "spark" (tia lửa)
───────────────────────────────────────────── */
export function drawParticles(g, parts) {
  let mode = "source-over";
  const setMode = m => { if (m !== mode) { g.globalCompositeOperation = m; mode = m; } };
  for (const p of parts) {
    const a = Math.max(0, Math.min(1, p.life));
    const age = 1 - a;
    if (p.k === "ring") {
      setMode("lighter");
      g.globalAlpha = a * 0.8;
      g.strokeStyle = p.c;
      g.lineWidth = 1 + 4 * a;
      g.beginPath(); g.arc(p.x, p.y, p.s + age * p.grow, 0, Math.PI * 2); g.stroke();
    } else if (p.k === "glow") {
      setMode("lighter");
      g.globalAlpha = a;
      g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x, p.y, p.s * (0.5 + age * 0.9), 0, Math.PI * 2); g.fill();
    } else if (p.k === "smoke") {
      setMode("source-over");
      g.globalAlpha = a * 0.45;
      g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x, p.y, p.s * (1 + age * 2.2), 0, Math.PI * 2); g.fill();
    } else if (p.k === "spark") {
      setMode("lighter");
      g.globalAlpha = a;
      g.strokeStyle = p.c;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); g.stroke();
    } else {
      setMode("source-over");
      g.globalAlpha = a;
      g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x, p.y, p.s * (p.grow ? 2 - p.life : 1), 0, Math.PI * 2); g.fill();
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

export function burst(parts, x, y, n, colors, speed = 180, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1,
      s: size * (0.5 + Math.random()), c: colors[i % colors.length], g: 300,
    });
  }
}

const rand = (a, b) => a + Math.random() * (b - a);
function radial(parts, x, y, n, mk) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const p = mk(i);
    const v = p.v;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, ...p });
  }
}

/** Vụ nổ nhiều lớp: sóng xung kích, cầu lửa, tia lửa, mảnh vỡ, khói */
export function explode(parts, x, y, scale = 1) {
  parts.push({ k: "ring", x, y, vx: 0, vy: 0, life: 1, fade: 2.4, s: 6, grow: 80 * scale, c: "#fff1c9" });
  radial(parts, x, y, Math.round(14 * scale), i => ({
    k: "glow", v: rand(30, 150) * scale, s: rand(7, 15) * scale, c: ["#fff3b0", "#ffc14d", "#ff7a1a"][i % 3], g: -30, fade: 1.7,
  }));
  radial(parts, x, y, Math.round(16 * scale), () => ({ k: "spark", v: rand(220, 440), s: 1, c: "#ffd27a", g: 320, fade: 1.8 }));
  radial(parts, x, y, Math.round(8 * scale), i => ({ v: rand(120, 300), s: rand(2, 3.6), c: i % 2 ? "#2b2b2b" : "#5a5a5a", g: 520, fade: 0.9 }));
  radial(parts, x, y, Math.round(10 * scale), i => ({
    k: "smoke", v: rand(15, 60), s: rand(6, 10) * scale, c: i % 2 ? "#4a4a4a" : "#6f6f6f", g: -25, fade: 0.55,
  }));
}

/** Chớp lửa đầu nòng */
export function muzzleFlash(parts, x, y, a, color) {
  parts.push({ k: "glow", x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: 1, s: 8, c: "#fff6c8", fade: 9 });
  for (let i = 0; i < 3; i++) {
    const d = a + rand(-0.45, 0.45);
    parts.push({ k: "spark", x, y, vx: Math.cos(d) * 260, vy: Math.sin(d) * 260, life: 1, s: 1, c: color, fade: 7 });
  }
}

/** Tia lửa khi đạn trúng */
export function hitSparks(parts, x, y) {
  parts.push({ k: "glow", x, y, vx: 0, vy: 0, life: 1, s: 7, c: "#fff1b8", fade: 6 });
  radial(parts, x, y, 7, () => ({ k: "spark", v: rand(120, 260), s: 1, c: "#ffd27a", g: 200, fade: 3 }));
}

export function stepParticles(parts, dt) {
  for (const p of parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.g ?? 0) * dt;
    p.vx *= 1 - dt * 1.5;
    p.life -= dt * (p.fade ?? 1.3);
  }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  if (parts.length > 900) parts.splice(0, parts.length - 900);
}

/* ── Phòng tập: mục tiêu bay theo quỹ đạo cố định, không bắn lại ── */
export const TARGET_COLORS = { body: "#94a3b8", dark: "#475569", light: "#d5dde8", label: "Mục tiêu" };
const TARGET_PATHS = [
  { cx: 640, cy: 200, ax: 260, ay: 60, f1: 0.35, f2: 0.7, ph: 0 },
  { cx: 450, cy: 420, ax: 80, ay: 50, f1: 0.5, f2: 0.33, ph: 2 },
  { cx: 900, cy: 420, ax: 150, ay: 70, f1: 0.42, f2: 0.6, ph: 4 },
];
export function makeTargets(map) {
  return (map?.targets ?? TARGET_PATHS).map((p, i) => ({ id: i, ...p, x: p.cx, y: p.cy, a: 0, hp: MAX_HP, alive: true, respawnAt: 0, flash: 0 }));
}
export function stepTarget(d, t, dt) {
  const k = t + d.ph;
  const nx = d.cx + Math.sin(k * d.f1) * d.ax;
  const ny = d.cy + Math.sin(k * d.f2) * d.ay;
  if (dt > 0) d.a = Math.atan2(ny - d.y, nx - d.x);
  d.x = nx; d.y = ny;
  d.flash = Math.max(0, d.flash - dt * 5);
}
