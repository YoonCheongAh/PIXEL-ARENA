/* ─────────────────────────────────────────────
   Sky War: hình vật cản riêng của từng bản đồ (chỉ vẽ, không có luật chơi).
   Mỗi vật cản trong skyWarMaps có `kind` ứng với một hàm vẽ ở đây.
   Hàm vẽ tô từng điểm ảnh ở cỡ 640×360, hình phải khớp vùng va chạm
   |dx/rx|^n + |dy/ry|^n < 1 (n = 2: elip, n lớn: vuông vức hơn).
   Viền đậm và bóng đổ được thêm chung ở cuối.
───────────────────────────────────────────── */
export const fract = v => v - Math.floor(v);
export const hash = (i, k) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

// nút lưới của noise tính sẵn khi gặp lần đầu: vẽ một bản đồ gọi noise hàng triệu lần
const KNOTS = new Float64Array(1 << 15).fill(-1);
function knot(i) {
  const k = i + 4096;
  if (k < 0 || k >= KNOTS.length) return hash(i, 9);
  return KNOTS[k] < 0 ? (KNOTS[k] = hash(i, 9)) : KNOTS[k];
}

/** Nhiễu mượt 2 chiều, 0..1 */
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const i = xi * 57 + yi;
  const nw = knot(i), sw = knot(i + 1);
  const a = nw + (knot(i + 57) - nw) * sx;
  const b = sw + (knot(i + 58) - sw) * sx;
  return a + (b - a) * sy;
}

/** Duyệt các điểm ảnh quanh vật cản p (đơn vị điểm ảnh). fn(x, y, u, v, d): d < 1 là bên trong */
function eachPixel(p, fn) {
  const n = p.n ?? 2;
  for (let y = Math.floor(p.y - p.ry - 4); y <= p.y + p.ry + 4; y++) {
    for (let x = Math.floor(p.x - p.rx - 4); x <= p.x + p.rx + 4; x++) {
      const u = (x + 0.5 - p.x) / p.rx, v = (y + 0.5 - p.y) / p.ry;
      fn(x, y, u, v, (Math.abs(u) ** n + Math.abs(v) ** n) ** (1 / n));
    }
  }
}

/* ── Núi đá xám bậc thang: bậc càng cao càng sáng, đỉnh phủ tuyết, vách phía nam tối ── */
const ROCK = ["#757b9a", "#8a90ab", "#a5aac0", "#dce1e7", "#ffffff"];
const ROCK_CLIFF = "#5a607d";
function rock(put, p) {
  const lv = new Map();
  const key = (x, y) => y * 640 + x;
  eachPixel(p, (x, y, u, v, d) => {
    const h = 1 - d + (noise(x / 5, y / 5) - 0.5) * 0.16 + (d < 0.8 ? (noise(x / 9 + 40, y / 9) - 0.5) * 0.3 : 0);
    if (h > 0.02) lv.set(key(x, y), Math.min(ROCK.length, 1 + Math.floor(h * 5.6)));
  });
  const L = (x, y) => lv.get(key(x, y)) ?? 0;
  eachPixel(p, (x, y) => {
    const v = L(x, y);
    if (!v) return;
    let color = ROCK[v - 1];
    if (L(x, y - 1) > v || L(x, y - 2) > v || !L(x, y + 1) || !L(x, y + 2)) color = ROCK_CLIFF;
    else if (L(x, y - 1) < v || L(x - 1, y) < v) color = ROCK[Math.min(ROCK.length - 1, v)]; // mép bắt sáng
    else if (hash(key(x, y), 7) > 0.965) color = ROCK[Math.max(0, v - 2)];
    put(x, y, color);
  });
}

/* ── Cao nguyên đỉnh phẳng: mặt trên bằng, vách phía nam lộ các lớp đá ── */
const STRATA = ["#f7bd78", "#c9744f", "#a8584a", "#d98f58", "#a8584a", "#84474a", "#9c574c", "#67363f", "#5a2f3a", "#5a2f3a", "#4d2833"];
const CLIFF = 11;
function mesa(put, p) {
  const inside = (x, y) => {
    const u = Math.abs(x + 0.5 - p.x) / p.rx, v = Math.abs(y + 0.5 - p.y) / p.ry;
    const d = (u ** p.n + v ** p.n) ** (1 / p.n);
    return d + (noise(Math.floor(x / 4) * 1.7, Math.floor(y / 4) * 1.7) - 0.5) * 0.16 < 1; // mép vỡ thành khối
  };
  eachPixel(p, (x, y, u, v, d) => {
    if (!inside(x, y)) return;
    // bao nhiêu điểm nữa thì hết khối theo hướng nam → vách hay mặt trên
    let below = 0;
    while (below < CLIFF && inside(x, y + below + 1)) below++;
    if (below < CLIFF) {
      const k = CLIFF - 1 - below;
      const crack = noise(x / 2.2, 7) > 0.74 && k > 0;
      put(x, y, crack ? "#4d2833" : STRATA[k]);
      return;
    }
    if (!inside(x, y - 1) || !inside(x - 1, y)) { put(x, y, "#ffdca0"); return; }
    if (!inside(x + 2, y)) { put(x, y, "#c98350"); return; }
    const seam = Math.abs(noise(x / 9, y / 9) - 0.5) < 0.022; // đường nứt
    const step = d < 0.55; // bậc cao hơn ở giữa
    const stepS = d >= 0.55 && d < 0.64 && v > 0.1;
    put(x, y, seam ? "#b86d50" : stepS ? "#b86d50" : hash(x * 17 + y * 5, 6) > 0.94 ? "#d08a58" : step ? "#f4b673" : "#e39d62");
  });
}

/* ── Cột đá nhiều tầng: nhìn từ trên thấy các vòng lớp đá, phiến đá đội trên đỉnh ── */
const RINGS = ["#84474a", "#c9744f", "#9c574c", "#e0a063", "#a8584a"];
function hoodoo(put, p) {
  eachPixel(p, (x, y, u, v, d) => {
    if (d + (noise(x / 4, y / 4) - 0.5) * 0.12 > 1) return;
    // các tầng lệch dần lên trên để thấy vách phía nam
    for (let i = RINGS.length; i >= 0; i--) {
      const r = 1 - i * 0.135;
      const e = Math.hypot(u, v + i * 0.06) / r;
      if (e > 1) continue;
      if (i === RINGS.length) { put(x, y, e > 0.78 && v + i * 0.06 > 0 ? "#b86d50" : u + v < -0.5 ? "#ffdca0" : "#f7bd78"); return; }
      put(x, y, e > 0.93 && u + v > 0.2 ? "#67363f" : e > 0.9 && u + v < 0 ? "#ffdca0" : RINGS[i]);
      return;
    }
  });
}

/* ── Khối băng pha lê: đa giác góc cạnh chia thành nhiều mặt phẳng sáng tối ── */
const ICE = ["#356099", "#4a7db5", "#6ba2d0", "#93c6e6", "#c2e6f7", "#f2fcff"];
function ice(put, p) {
  const seed = p.x * 3 + p.y * 11;
  const k = p.rx + p.ry > 45 ? 11 : 8;
  const ring = (radius, jitter, turn, oy) => Array.from({ length: k }, (_, i) => {
    const a = ((i + turn + (hash(seed + i, 31) - 0.5) * 0.5) / k) * Math.PI * 2;
    const r = radius + (hash(seed + i, 32) - 0.5) * jitter;
    return [Math.cos(a) * r, Math.sin(a) * r + oy];
  });
  const out = ring(1.03, 0.12, 0, 0), mid = ring(0.55, 0.22, 0.5, -0.08), top = [-0.06, -0.14];
  const tris = [];
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    tris.push([out[i], out[j], mid[i], 0], [mid[i], mid[j], out[j], 0.7], [mid[i], mid[j], top, 1.5]);
  }
  const faces = tris.map(([a, b, c, lift], i) => {
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, len = Math.hypot(cx, cy) || 1;
    const light = (-cx * 0.55 - cy * 0.85) / len; // ánh trăng từ tây bắc
    const tone = 1.6 + light * 1.5 + lift + (hash(seed + i, 33) - 0.5) * 1.1;
    return { a, b, c, tone: Math.max(0, Math.min(5, Math.round(tone))) };
  });
  const area = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  eachPixel(p, (x, y, u, v) => {
    for (const { a, b, c, tone } of faces) {
      const s1 = area(a, b, u, v), s2 = area(b, c, u, v), s3 = area(c, a, u, v);
      if (!((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0))) continue;
      // vệt phản quang chéo trên các mặt sáng
      const glint = tone >= 3 && (x + y) % 13 < 2 && noise(x / 6, y / 6) > 0.5;
      put(x, y, ICE[glint ? 5 : tone]);
      return;
    }
  });
}

/* ── Nhà cao tầng: mái phẳng viền neon (p.hue), mặt tiền phía nam đầy cửa sổ sáng đèn ── */
const FACADE = 15;
const WINDOWS = ["#ffe08a", "#ffe08a", "#ffb765", "#7fe3ff", "#3c4274", "#3c4274"];
function tower(put, p) {
  const inside = (x, y) => Math.abs((x + 0.5 - p.x) / p.rx) ** p.n + Math.abs((y + 0.5 - p.y) / p.ry) ** p.n < 1;
  const seed = Math.round(p.x * 3 + p.y * 7);
  const top = p.y - p.ry, bottom = p.y + p.ry - FACADE; // phạm vi mái
  const cy = (top + bottom) / 2;
  eachPixel(p, (x, y) => {
    if (!inside(x, y)) return;
    const a = Math.floor(x - p.x + p.rx);
    if (!inside(x, y + FACADE)) {
      let k = 0; // tầng thứ mấy tính từ mái xuống
      while (!inside(x, y + FACADE - k - 1)) k++;
      const floor = Math.floor((k - 1) / 4), lit = a % 5 > 1 && (k - 1) % 4 > 1;
      put(x, y, k < 1 ? p.hue : !lit ? (a % 10 < 2 ? "#1b1f42" : "#252a55") : WINDOWS[Math.floor(hash(seed + Math.floor(a / 5) * 13 + floor * 5, 35) * WINDOWS.length)]);
      return;
    }
    const edge = k => !inside(x - k, y) || !inside(x + k, y) || !inside(x, y - k) || !inside(x, y + FACADE + k);
    if (edge(1)) { put(x, y, "#ffffff"); return; }
    if (edge(3)) { put(x, y, p.hue); return; }
    if (edge(4)) { put(x, y, "#2a2e58"); return; }
    const u = x + 0.5 - p.x, v = y + 0.5 - cy, d = Math.hypot(u, v);
    const r = Math.min(p.rx, p.ry - FACADE / 2) - 7;
    let c = (Math.floor(u / 6) + Math.floor(v / 6)) % 2 ? "#565b92" : "#5d639c";
    if (p.roof === "pad") { // bãi đáp trực thăng
      if (d < r) c = d > r - 1.6 ? "#ffd76a" : "#474b80";
      if ((Math.abs(Math.abs(u) - 3) < 1 && Math.abs(v) < 5) || (Math.abs(u) < 3 && Math.abs(v) < 1)) c = "#eef1ff";
    } else if (p.roof === "spire") { // tháp bậc có kim thu sóng
      const e = Math.max(Math.abs(u) / (p.rx - 8), Math.abs(v) / (p.ry - FACADE / 2 - 7));
      if (e < 1) c = e > 0.86 ? (u + v < 0 ? "#9aa1dc" : "#343966") : "#6a70ad";
      if (e < 0.55) c = e > 0.4 ? p.hue : u + v < 0 ? "#c3c8f2" : "#8a90cc";
      if (d < 2) c = "#ffffff";
    } else if (p.roof === "pool") { // hồ bơi trên mái
      const e = Math.max(Math.abs(u) / (p.rx * 0.55), Math.abs(v) / (r * 0.6));
      if (e < 1) c = e > 0.82 ? "#c3c8f2" : (x + y * 2) % 9 < 2 ? "#a6f2ff" : "#3cb9e0";
    } else { // dãy máy lạnh
      const i = ((Math.floor(u) % 11) + 11) % 11, j = ((Math.floor(v) % 10) + 10) % 10;
      if (i > 2 && j > 2 && Math.abs(u) < p.rx - 8) c = i === 3 || j === 3 ? "#9aa1dc" : i > 5 && i < 9 && j > 5 && j < 9 ? "#2a2e58" : "#757bb5";
    }
    put(x, y, c);
  });
}

const PAINTERS = { rock, mesa, hoodoo, ice, tower };

/** Vẽ mọi vật cản lên g (canvas w×h, cỡ 1/scale thế giới) */
export function paintPeaks(g, map, w, h, scale) {
  const px = new Array(w * h).fill(null);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
  for (const p of map.peaks) {
    PAINTERS[p.kind](put, { ...p, x: p.x / scale, y: p.y / scale, rx: p.rx / scale, ry: p.ry / scale, n: p.n ?? 2 });
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : px[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (c) g.fillStyle = c;
      else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) g.fillStyle = map.theme.outline;
      else if (at(x - 5, y - 6) || at(x - 3, y - 3)) g.fillStyle = "rgba(20,24,48,0.28)";
      else continue;
      g.fillRect(x, y, 1, 1);
    }
  }
}
