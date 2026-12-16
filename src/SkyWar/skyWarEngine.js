/* ─────────────────────────────────────────────
   Sky War — va chạm, vật phẩm, vẽ (thuần, không React)
   Nhìn từ trên xuống, toạ độ thế giới cố định 1280×720; canvas tự scale.
   Mọi thứ vẽ theo lưới điểm ảnh PX×PX cho khớp sprite.
   Bản đồ nằm ở skyWarMaps.js, sprite ở skyWarSprites.js.
───────────────────────────────────────────── */
import { getMap } from "./skyWarMaps";
import { fract, hash, paintPeaks } from "./skyWarPeaks";
import { PX, SHIP_FIT, makeCanvas, cached, sprite, silhouette, recolorTiles, fromRows } from "./skyWarSprites";

export const W = 1280;
export const H = 720;

export const MAX_HP = 100;
export const PLANE_R = 20;          // chỉ để giữ máy bay trong khung; va chạm dùng hitbox bên dưới
export const SHIELD_R = 42;         // bán kính bong bóng khiên, đúng bằng vòng vẽ
export const ACCEL = 1000;          // px/s²
export const MAX_SPEED = 290;       // px/s
export const DRAG = 2.4;            // giảm tốc khi nhả phím
export const AIM_SPEED = 11;        // rad/s — mũi máy bay quay dần về phía con trỏ chuột
export const BULLET_LIFE = 1.3;     // s
export const BUMP_COOLDOWN = 0.7;   // s — tiếng và bụi khi cọ vào núi không lặp liên tục
export const RAPID_MULT = 0.4;      // item bắn nhanh: thời gian nạp còn 40% (nhanh gấp 2,5 lần)
export const TRIPLE_SPREAD = 0.16;  // rad

const INK = "#2a2f42";
const snap = v => Math.round(v / PX) * PX;
const wrap = (v, m) => ((v % m) + m) % m;

/* ─────────────────────────────────────────────
   ĐỊA HÌNH: chỉ núi cao mới cản
───────────────────────────────────────────── */
/** Va chạm núi cho vật tròn bán kính r. Trả về pháp tuyến {nx, ny} (hướng ra chỗ trống) hoặc null. */
export function terrainHit(map, x, y, r) {
  for (const p of map.peaks) {
    const n = p.n ?? 2;
    const dx = (x - p.x) / (p.rx + r);
    const dy = (y - p.y) / (p.ry + r);
    if (Math.abs(dx) ** n + Math.abs(dy) ** n < 1) {
      const gx = (Math.sign(dx) * Math.abs(dx) ** (n - 1)) / (p.rx + r);
      const gy = (Math.sign(dy) * Math.abs(dy) ** (n - 1)) / (p.ry + r);
      const len = Math.hypot(gx, gy);
      return len ? { nx: gx / len, ny: gy / len } : { nx: 1, ny: 0 };
    }
  }
  return null;
}

function bulletBlocked(map, x, y) {
  if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return true;
  return terrainHit(map, x, y, 0) !== null;
}

/** Điểm đầu tiên trên đường đạn bị núi/mép chặn, hoặc null */
export function pathBlocked(map, x0, y0, x1, y1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6));
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    if (bulletBlocked(map, x, y)) return { x, y };
  }
  return null;
}

/* ─────────────────────────────────────────────
   HITBOX THEO DÁNG MÁY BAY
   Hai "viên nang" xoay theo mũi: thân (dọc) và cánh (ngang), đo từ sprite.
   Đang có khiên thì hitbox là cả bong bóng khiên.
   Mọi kiểu máy bay to bằng nhau cho công bằng, chỉ khác vị trí cánh (p.ship).
───────────────────────────────────────────── */
// [tiến, ngang] của hai đầu + bán kính, đơn vị thế giới
const HULL = [
  { a: [16, 0], b: [-16, 0], r: 8 },    // thân
  { a: [0, 20], b: [0, -20], r: 11 },   // cánh, dời theo WING_AT
];
// cánh nằm trước (+) hay sau (-) tâm bao nhiêu, đo từ 12 sprite
const WING_AT = [-2, -2, -2, -2, 8, 5, 3, 0, 2, 5, 4, 2];

function pointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
}

function segSeg([ax, ay, bx, by], [cx, cy, dx, dy]) {
  const side = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  if (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0
    && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0) return 0; // cắt nhau
  return Math.min(
    pointSeg(ax, ay, cx, cy, dx, dy), pointSeg(bx, by, cx, cy, dx, dy),
    pointSeg(cx, cy, ax, ay, bx, by), pointSeg(dx, dy, ax, ay, bx, by),
  );
}

/** Hitbox của máy bay {x, y, a, sh, ship} thành các đoạn thẳng có bán kính */
function hitShapes(p) {
  if (p.sh > 0) return [{ seg: [p.x, p.y, p.x, p.y], r: SHIELD_R }];
  const c = Math.cos(p.a), s = Math.sin(p.a);
  const wing = WING_AT[(p.ship ?? 0) % 12]; // 12..23 là bản xám của 0..11
  return HULL.map(({ a, b, r }, i) => {
    const f = i ? wing : 0;
    const a0 = a[0] + f, b0 = b[0] + f;
    return { seg: [p.x + a0 * c - a[1] * s, p.y + a0 * s + a[1] * c, p.x + b0 * c - b[1] * s, p.y + b0 * s + b[1] * c], r };
  });
}

/** Khoảng hở giữa hai máy bay; âm = đang chồng lên nhau */
export function planeGap(p, q) {
  if (Math.hypot(p.x - q.x, p.y - q.y) > 100) return 100;
  let gap = Infinity;
  const other = hitShapes(q);
  for (const m of hitShapes(p)) for (const n of other) gap = Math.min(gap, segSeg(m.seg, n.seg) - m.r - n.r);
  return gap;
}

/** Vật tròn bán kính r đi từ (x0,y0) đến (x1,y1) có quẹt vào máy bay không */
export function planeTouches(p, x0, y0, x1, y1, r) {
  return hitShapes(p).some(h => segSeg(h.seg, [x0, y0, x1, y1]) < h.r + r);
}

/** Máy bay chạm núi: xét từng phần thân và cánh. Trả về pháp tuyến + điểm chạm, hoặc null */
export function planeTerrainHit(map, p) {
  for (const { seg: [ax, ay, bx, by], r } of hitShapes({ ...p, sh: 0 })) {
    for (let i = 0; i <= 4; i++) {
      const x = ax + ((bx - ax) * i) / 4, y = ay + ((by - ay) * i) / 4;
      const n = terrainHit(map, x, y, r);
      if (n) return { ...n, x: x - n.nx * r, y: y - n.ny * r };
    }
  }
  return null;
}

/* ─────────────────────────────────────────────
   VẬT PHẨM: lịch xuất hiện suy ra từ seed của ván → mọi máy thấy giống nhau,
   chỉ việc "nhặt" mới cần ghi lên server (transaction).
───────────────────────────────────────────── */
// tile = số thứ tự trong bộ ô 16px; rows = hình 16×16 tự vẽ
const MISSILE_COLORS = { o: INK, r: "#fc683b", w: "#ffffff", g: "#afb3c5", y: "#ffbd20" };
export const ITEM_TYPES = {
  ammo:   { color: "#ffbd20", tile: 12, label: "Băng đạn +25" },
  heal:   { color: "#fc683b", tile: 24, label: "Hồi máu +35" },
  rapid:  { color: "#ffe066", tile: 13, label: "Bắn nhanh 8s" },
  triple: { color: "#c58bff", tile: 15, label: "Đạn chùm 8s" },
  shield: { color: "#2cc5f6", tile: 26, label: "Khiên 10s · đỡ 30 sát thương đạn" },
  missile: { color: "#ff7aa8", label: "Tên lửa đuổi · chuột phải", colors: MISSILE_COLORS, rows: [
    "................",
    ".......oo.......",
    "......orro......",
    ".....orrrro.....",
    ".....orrrro.....",
    ".....owwwgo.....",
    ".....owwwgo.....",
    ".....owwwgo.....",
    ".....owwwgo.....",
    "....oowwwgoo....",
    "...orowwwgoro...",
    "...orowwwgoro...",
    "...oroooooroo...",
    "....o.oyyo.o....",
    ".......yy.......",
    "................",
  ] },
  stealth: { color: "#b9c2ff", label: "Tàng hình 5s", colors: { o: INK, w: "#e6e9ff", d: "#9aa5ea", k: INK }, rows: [
    "................",
    ".....oooooo.....",
    "....owwwwwwo....",
    "...owwwwwwwdo...",
    "...owkkwkkwdo...",
    "...owkkwkkwdo...",
    "...owwwwwwwdo...",
    "...owwwwwwwdo...",
    "...owwwwwwwdo...",
    "...owwwwwwwdo...",
    "...owwwwwwddo...",
    "...owwdwwdwdo...",
    "...owo.oo.odo...",
    "...oo......oo...",
    "................",
    "................",
  ] },
};
// Băng đạn chiếm 1/3 — đạn có hạn nên phải có nguồn bổ sung đều
const TYPE_KEYS = ["ammo", "ammo", "ammo", "heal", "rapid", "triple", "shield", "missile", "stealth"];
const ITEM_FIRST_MS = 5000;
const ITEM_EVERY_MS = 6000;
const ITEM_LIFE_MS = 12000;
export const ITEM_R = 16;

export function mulberry32(a) {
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

/** Chỗ trống gần máy bay để thả vật phẩm: ưu tiên phía trước mũi, tránh núi và mép màn hình */
export function dropSpot(map, p) {
  for (let i = 0; i < 12; i++) {
    const a = p.a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.55;
    const x = p.x + Math.cos(a) * 110, y = p.y + Math.sin(a) * 110;
    if (x > 40 && x < W - 40 && y > 40 && y < H - 40 && !terrainHit(map, x, y, ITEM_R + 8)) return { x, y };
  }
  return { x: p.x, y: p.y };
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
  // phòng tập: vật phẩm người chơi tự thả
  for (const it of sky.drops ?? []) if (now < it.despawnAt && !sky.taken?.[it.key]) out.push(it);
  return out;
}

/* ─────────────────────────────────────────────
   NỀN TĨNH: vẽ 1 lần mỗi bản đồ ở cỡ 640×360, mỗi khung phóng 2 lần
───────────────────────────────────────────── */
const LW = W / PX, LH = H / PX;
const TILE = 16, COLS = 40, ROWS = 24;
const OFF_Y = (LH - ROWS * TILE) / 2; // lưới cao hơn màn hình một chút → căn giữa

// Ô gạch theo vị trí: viền 8 mảnh + 4 góc trong + ô giữa và đồ trang trí
const SETS = {
  G: { nw: 37, n: 38, ne: 39, w: 49, e: 51, sw: 61, s: 62, se: 63, iSE: 40, iSW: 41, iNE: 52, iNW: 53, mid: [50, 110], trees: [48, 48, 60, 36], dense: 0.42, extra: [72, 84, 96, 111] },
  D: { nw: 43, n: 44, ne: 45, w: 55, e: 57, sw: 67, s: 68, se: 69, iSE: 46, iSW: 47, iNE: 58, iNW: 59, mid: [56, 116], trees: [54, 54, 66], dense: 0.26, extra: [78, 90, 102, 117, 115] },
};
const WATER = 42;

function edgeTile(at, c, r, set) {
  const me = at(c, r);
  const same = (dc, dr) => at(c + dc, r + dr) === me;
  const n = same(0, -1), s = same(0, 1), w = same(-1, 0), e = same(1, 0);
  if (!n) return !w ? set.nw : !e ? set.ne : set.n;
  if (!s) return !w ? set.sw : !e ? set.se : set.s;
  if (!w) return set.w;
  if (!e) return set.e;
  if (!same(1, 1)) return set.iSE;
  if (!same(-1, 1)) return set.iSW;
  if (!same(1, -1)) return set.iNE;
  if (!same(-1, -1)) return set.iNW;
  return null; // ô nằm hẳn bên trong
}

/** Vẽ đất, nước, cây cối. Trả về các ô nước để vẽ ánh nước sau này. */
function paintTiles(g, map) {
  const sheet = recolorTiles(map.theme.swaps);
  const clamp = (v, m) => Math.max(0, Math.min(m, v));
  const at = (c, r) => map.land[clamp(r, ROWS - 1) >> 1][clamp(c, COLS - 1) >> 1];
  const put = (i, c, r) => g.drawImage(sheet, (i % 12) * TILE, Math.floor(i / 12) * TILE, TILE, TILE, c * TILE, OFF_Y + r * TILE, TILE, TILE);
  const nearPeak = (c, r) => terrainHit(map, (c + 0.5) * TILE * PX, (OFF_Y + (r + 0.5) * TILE) * PX, 26) !== null;
  const water = [];
  const seed = map.id.charCodeAt(0);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const kind = at(c, r);
      const i = r * COLS + c + seed * 1000;
      if (kind === ".") {
        put(WATER, c, r);
        water.push([c * TILE * PX, (OFF_Y + r * TILE) * PX, i]);
        continue;
      }
      const set = SETS[kind];
      const edge = edgeTile(at, c, r, set);
      if (edge !== null) { put(edge, c, r); continue; }
      put(set.mid[hash(i, 1) > 0.5 ? 1 : 0], c, r);
      if (nearPeak(c, r)) continue;
      // cây mọc thành cụm, thỉnh thoảng có lều, cờ, ruộng
      const forest = hash((r >> 2) * 31 + (c >> 2) + seed, 2) > 0.62;
      const roll = hash(i, 3);
      if (roll < (forest ? set.dense : 0.06)) put(set.trees[Math.floor(hash(i, 4) * set.trees.length)], c, r);
      else if (roll > 0.975) put(set.extra[Math.floor(hash(i, 5) * set.extra.length)], c, r);
    }
  }
  return water;
}

/** Nền + núi của một bản đồ (canvas 640×360) */
export function mapLayer(map) {
  return cached(`map-${map.id}`, () => {
    const [canvas, g] = makeCanvas(LW, LH);
    const water = paintTiles(g, map);
    paintPeaks(g, map, LW, LH, PX);
    return { canvas, water };
  });
}

export function drawMap(g, map, t, calm) {
  const { canvas, water } = mapLayer(map);
  g.drawImage(canvas, 0, 0, W, H);
  // ánh nước lấp lánh
  g.fillStyle = map.theme.glint;
  for (const [x, y, i] of water) {
    if (hash(i, 11) > 0.3) continue;
    const k = calm ? 0.2 : fract(t * 0.35 + hash(i, 12));
    if (k > 0.5) continue;
    const gx = x + 4 + snap(hash(i, 13) * 14), gy = y + 6 + snap(hash(i, 14) * 18);
    const w = k < 0.12 || k > 0.38 ? 4 : 8;
    g.fillRect(gx, gy, w, PX);
    if (w === 8) g.fillRect(gx + 6, gy + PX * 2, 4, PX);
  }
}

/* ─────────────────────────────────────────────
   MÂY & THỜI TIẾT (không trạng thái: vị trí suy ra từ thời gian)
───────────────────────────────────────────── */
const CLOUD_W = 96, CLOUD_H = 40;
const CLOUD_SHAPES = [
  [[18, 22, 13], [36, 18, 15], [55, 21, 13], [68, 25, 8]],
  [[14, 24, 10], [30, 18, 13], [44, 24, 12]],
  [[16, 18, 12], [34, 23, 13], [52, 18, 14], [70, 22, 11], [84, 26, 7]],
];
function cloudSprite(k, color, shade) {
  return cached(`cloud${k}${color}${shade}`, () => {
    const [c, g] = makeCanvas(CLOUD_W, CLOUD_H);
    const inside = (x, y) => CLOUD_SHAPES[k].some(([cx, cy, r]) => Math.hypot(x - cx, (y - cy) * 1.15) < r);
    for (let y = 0; y < CLOUD_H; y++) {
      for (let x = 0; x < CLOUD_W; x++) {
        if (!inside(x, y)) continue;
        g.fillStyle = inside(x - 1, y + 4) ? color : shade;
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  });
}

/** Mây bay thấp hơn máy bay, có bóng trên mặt đất */
export function drawClouds(g, map, t) {
  const cl = map.theme.clouds;
  const w = CLOUD_W * PX, h = CLOUD_H * PX;
  for (const shadow of [true, false]) {
    g.globalAlpha = shadow ? 0.1 : cl.alpha;
    for (let i = 0; i < cl.count; i++) {
      const x = snap(wrap(hash(i, 2) * (W + 240) + t * (6 + hash(i, 1) * 12), W + 240) - 200);
      const y = snap(((i + hash(i, 3) * 0.7) / cl.count) * H - 30);
      const k = i % CLOUD_SHAPES.length;
      if (shadow) g.drawImage(cloudSprite(k, INK, INK), x + 36, y + 52, w, h);
      else g.drawImage(cloudSprite(k, cl.color, cl.shade), x, y, w, h);
    }
  }
  g.globalAlpha = 1;
}

export function drawWeather(g, map, t, calm) {
  const w = map.theme.weather;
  if (!w || calm) return;
  g.fillStyle = w.color;
  for (let i = 0; i < w.count; i++) {
    const a = hash(i, 5), b = hash(i, 6), c = hash(i, 7);
    let x, y, alpha;
    let sw = a > 0.7 ? 4 : 2, sh = sw;
    if (w.kind === "snow") {
      x = b * W + t * (14 + a * 22) + Math.sin(t * 0.9 + i) * 12;
      y = c * H + t * (28 + a * 46);
      alpha = 0.6 + a * 0.4;
    } else if (w.kind === "dust") {
      x = b * W + t * (90 + a * 130);
      y = c * H + Math.sin(t * 0.6 + i) * 10;
      sw = 6 + Math.floor(a * 4) * 2;
      sh = 2;
      alpha = 0.3 + b * 0.3;
    } else {
      x = b * W + t * (8 + a * 14);
      y = c * H - t * (5 + b * 8);
      alpha = Math.sin(t * 3 + i) > 0 ? 0.75 : 0.35;
    }
    g.globalAlpha = alpha;
    g.fillRect(snap(wrap(x, W)), snap(wrap(y, H)), sw, sh);
  }
  g.globalAlpha = 1;
}

/* ─────────────────────────────────────────────
   HÌNH CƠ BẢN THEO LƯỚI ĐIỂM ẢNH
───────────────────────────────────────────── */
/** Vòng tròn ghép từ các ô vuông; gap > 0 → nét đứt, spin = số ô đã xoay */
function pixelRing(g, x, y, r, size, color, gap = 0, spin = 0) {
  g.fillStyle = color;
  const n = Math.max(8, Math.round((Math.PI * 2 * r) / size));
  for (let i = 0; i < n; i++) {
    if (gap && (i + Math.floor(spin)) % (gap * 3) < gap) continue;
    const a = (i / n) * Math.PI * 2;
    g.fillRect(snap(x + Math.cos(a) * r) - size / 2, snap(y + Math.sin(a) * r) - size / 2, size, size);
  }
}

/** Vùng ngoài bo phủ tím, viền bo nhấp nháy, dấu tròn ở điểm co cuối cùng */
export function drawZone(g, z, t, calm) {
  if (!z || z.phase === "wait") return;
  if (z.phase !== "warn") {
    const step = 4;
    g.fillStyle = "rgba(94,38,150,0.45)";
    for (let y = 0; y < H; y += step) {
      const dy = y + step / 2 - z.y;
      const half = Math.abs(dy) < z.r ? Math.round(Math.sqrt(z.r * z.r - dy * dy) / step) * step : 0;
      if (!half) { g.fillRect(0, y, W, step); continue; }
      const x0 = Math.round(z.x / step) * step - half, x1 = x0 + half * 2;
      if (x0 > 0) g.fillRect(0, y, x0, step);
      if (x1 < W) g.fillRect(x1, y, W - x1, step);
    }
    if (z.r > 4) {
      pixelRing(g, z.x, z.y, z.r + 4, 6, INK);
      pixelRing(g, z.x, z.y, z.r, 6, calm || t % 0.6 < 0.3 ? "#e9c8ff" : "#b06bff");
    }
  }
  if (z.r > 50) {
    pixelRing(g, z.x, z.y, 24, 4, INK);
    pixelRing(g, z.x, z.y, calm ? 18 : 14 + (t * 12) % 8, 4, "#e9c8ff", 2, calm ? 0 : t * 8);
  }
}

function drawDisc(g, x, y, r, color, alpha) {
  const img = cached(`disc${r}${color}`, () => {
    const [c, d] = makeCanvas(r * 2, r * 2);
    d.fillStyle = color;
    for (let j = 0; j < r * 2; j++) {
      for (let i = 0; i < r * 2; i++) if (Math.hypot(i + 0.5 - r, j + 0.5 - r) < r) d.fillRect(i, j, 1, 1);
    }
    return c;
  });
  g.globalAlpha = alpha;
  g.drawImage(img, snap(x) - r * PX, snap(y) - r * PX, r * 2 * PX, r * 2 * PX);
  g.globalAlpha = 1;
}

/* ─────────────────────────────────────────────
   MÁY BAY
───────────────────────────────────────────── */
/** Lưu hai vệt khí sau đầu cánh (gọi mỗi khung) */
export function pushTrail(p, dt) {
  p.trail = p.trail || [];
  p.trailT = (p.trailT || 0) + dt;
  if (p.trailT < 0.035) return;
  p.trailT = 0;
  const c = Math.cos(p.a), s = Math.sin(p.a);
  p.trail.push([p.x - c * 10 - s * 26, p.y - s * 10 + c * 26, p.x - c * 10 + s * 26, p.y - s * 10 - c * 26]);
  if (p.trail.length > 14) p.trail.shift();
}

export function drawTrail(g, p, rgb) {
  const tr = p.trail;
  if (!tr || tr.length < 2) return;
  tr.forEach(([x1, y1, x2, y2], i) => {
    const k = (i + 1) / tr.length;
    const s = k > 0.6 ? 4 : 2;
    g.fillStyle = `rgba(${rgb},${k * 0.55})`;
    g.fillRect(snap(x1) - s / 2, snap(y1) - s / 2, s, s);
    g.fillRect(snap(x2) - s / 2, snap(y2) - s / 2, s, s);
  });
}

function blitShip(g, img, x, y, a, ship) {
  const k = 32 * SHIP_FIT[ship % 12];
  g.save();
  g.translate(x, y);
  g.rotate(a + Math.PI / 2); // sprite gốc hướng lên
  g.drawImage(img, -k, -k, k * 2, k * 2);
  g.restore();
}

/** Bóng máy bay trên mặt đất, lệch xuống phải cho cảm giác độ cao */
export function drawShadow(g, p, colors, alpha = 1) {
  g.globalAlpha = 0.25 * alpha;
  blitShip(g, silhouette("ship", colors.ship, "#141830"), p.x + 14, p.y + 20, p.a, colors.ship);
  g.globalAlpha = 1;
}

/** alpha = độ rõ khi tàng hình (0 = mất hẳn, chỉ lộ ra lúc nháy trắng vì trúng đòn) */
export function drawPlane(g, p, colors, t, alpha = 1) {
  if (alpha > 0) {
    g.globalAlpha = alpha;
    blitShip(g, sprite("ship", colors.ship), p.x, p.y, p.a, colors.ship);
    g.globalAlpha = 1;
  }
  // nháy trắng khi trúng đạn
  if (p.flash > 0) {
    g.globalAlpha = Math.min(1, p.flash) * 0.9;
    blitShip(g, silhouette("ship", colors.ship, "#ffffff"), p.x, p.y, p.a, colors.ship);
    g.globalAlpha = 1;
  }
  // khiên: p.sh = độ bền còn lại (0..1), khiên yếu thì mờ dần
  if (p.sh > 0 && alpha > 0) {
    const k = (0.45 + 0.55 * Math.min(1, p.sh)) * alpha;
    drawDisc(g, p.x, p.y, 20, "#2cc5f6", 0.22 * k);
    g.globalAlpha = k;
    pixelRing(g, p.x, p.y, SHIELD_R, 4, "#11a5d4");
    pixelRing(g, p.x, p.y, 39, 4, "#d8f6ff", 4, t * 16);
    g.globalAlpha = 1;
  }
}

/** team = đang chia phe: khung máu viền thêm màu phe (cũng là màu máy bay) */
export function drawPlaneLabel(g, p, name, colors, isMe, team) {
  const w = 48;
  const below = p.y < 78; // sát mép trên thì đưa nhãn xuống dưới máy bay
  const x = snap(Math.max(6, Math.min(W - w - 6, p.x - w / 2)));
  const y = snap(below ? p.y + 46 : p.y - 50);
  const max = p.maxHp ?? MAX_HP;
  const pct = Math.max(0, Math.min(1, (p.hp ?? max) / max));
  const fill = Math.max(2, snap(w * pct));
  g.fillStyle = INK;
  if (team) {
    g.fillRect(x - 6, y - 6, w + 12, 18);
    g.fillStyle = colors.body;
    g.fillRect(x - 4, y - 4, w + 8, 14);
    g.fillStyle = INK;
  }
  g.fillRect(x - 2, y - 2, w + 4, 10);
  g.fillStyle = pct > 0.5 ? "#b6d53c" : pct > 0.25 ? "#ffbd20" : "#fc683b";
  g.fillRect(x, y, fill, 6);
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.fillRect(x, y, fill, 2);
  g.font = "22px VT323, monospace";
  g.textAlign = "center";
  g.lineWidth = 5;
  g.lineJoin = "round";
  g.strokeStyle = INK;
  // giữ chữ trong khung khi máy bay sát mép màn hình
  const half = g.measureText(name).width / 2 + 4;
  const tx = Math.max(half, Math.min(W - half, p.x));
  const ty = below ? y + (team ? 28 : 24) : y - (team ? 11 : 7);
  g.strokeText(name, tx, ty);
  g.fillStyle = isMe ? "#fff" : colors.light;
  g.fillText(name, tx, ty);
  if (!isMe) return;
  // mũi tên vàng chỉ vào máy bay của mình
  const ay = snap(below ? ty + 8 : ty - 30);
  for (const [c, o] of [[INK, 2], ["#ffbd20", 0]]) {
    g.fillStyle = c;
    for (let i = 0; i < 4; i++) {
      const hw = 8 - i * 2;
      g.fillRect(snap(tx) - hw - o, ay + (below ? 6 - i * 2 : i * 2) - o, hw * 2 + o * 2, 2 + o * 2);
    }
  }
}

/* ─────────────────────────────────────────────
   ĐẠN, VẬT PHẨM, TÂM NGẮM
───────────────────────────────────────────── */
const BULLET_ROWS = [
  "..oo..",
  ".owwo.",
  "ocwwco",
  "ocwwco",
  "ocwwco",
  "ocwwco",
  "occcco",
  "occcco",
  "odccdo",
  "oddddo",
  ".oooo.",
];
export function drawBullet(g, b, colors) {
  const { body, dark } = colors;
  const img = fromRows(`bullet${body}`, BULLET_ROWS, { o: INK, w: "#ffffff", c: body, d: dark });
  g.save();
  g.translate(b.x, b.y);
  g.rotate(b.a + Math.PI / 2);
  g.drawImage(img, -6, -8, 12, 22);
  g.restore();
}

export function drawMissile(g, m) {
  const { rows, colors } = ITEM_TYPES.missile;
  g.save();
  g.translate(m.x, m.y);
  g.rotate(m.a + Math.PI / 2);
  g.drawImage(fromRows("item-missile", rows, colors), -16, -16, 32, 32);
  g.restore();
}

/** Khung khoá mục tiêu: bốn góc vuông. hot = tên lửa đang bám, nhấp nháy */
export function drawLock(g, p, t, hot) {
  if (hot && Math.floor(t * 8) % 2) return;
  const r = 34, c = hot ? "#ff4f4f" : "#ffffff";
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = snap(p.x + sx * r), y = snap(p.y + sy * r);
    for (const [w, h, col] of [[14, 8, INK], [8, 14, INK], [12, 4, c], [4, 12, c]]) {
      const o = col === INK ? 2 : 0;
      g.fillStyle = col;
      g.fillRect(sx < 0 ? x - o : x - w + o, sy < 0 ? y - o : y - h + o, w, h);
    }
  }
}

export function drawItem(g, it, t, now) {
  const info = ITEM_TYPES[it.type];
  const img = info.rows ? fromRows(`item-${it.type}`, info.rows, info.colors) : sprite("tile", info.tile);
  const y = it.y + Math.sin(t * 3 + it.x) * 5;
  // sắp biến mất → nhấp nháy
  const dim = it.despawnAt - now < 3000 && Math.floor(now / 140) % 2;
  g.globalAlpha = 0.25;
  if (info.rows) drawDisc(g, it.x + 6, it.y + 14, 5, "#141830", 0.25);
  else g.drawImage(silhouette("tile", info.tile, "#141830"), snap(it.x) - 10, snap(it.y) - 2, 32, 32);
  drawDisc(g, it.x, y, 13, "#ffffff", dim ? 0.15 : 0.45);
  g.globalAlpha = dim ? 0.35 : 1;
  pixelRing(g, it.x, y, 28, 4, INK);
  pixelRing(g, it.x, y, 26, 4, info.color, 3, t * 10);
  g.drawImage(img, snap(it.x) - 16, snap(y) - 16, 32, 32);
  g.globalAlpha = 1;
}

export function drawCrosshair(g, x, y) {
  const ink = silhouette("tile", 27, INK);
  const cx = Math.round(x) - 16, cy = Math.round(y) - 16;
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.drawImage(ink, cx + dx, cy + dy, 32, 32);
  g.drawImage(sprite("tile", 27), cx, cy, 32, 32);
}

/* ─────────────────────────────────────────────
   HẠT HIỆU ỨNG: toàn ô vuông
   k: undefined (mảnh vụn), "glow" (lửa, co lại dần), "ring" (sóng nổ),
      "smoke" (khói nở ra), "boom" (4 khung hình nổ của bộ sprite)
───────────────────────────────────────────── */
const BOOM = [5, 6, 7, 8];
export function drawParticles(g, parts) {
  for (const p of parts) {
    const a = Math.max(0, Math.min(1, p.life));
    const age = 1 - a;
    if (p.k === "boom") {
      const s = 16 * p.s;
      g.globalAlpha = 1;
      g.drawImage(sprite("tile", BOOM[Math.min(3, Math.floor(age * 4))]), snap(p.x - s / 2), snap(p.y - s / 2), s, s);
    } else if (p.k === "ring") {
      g.globalAlpha = a;
      pixelRing(g, p.x, p.y, p.s + age * p.grow, a > 0.5 ? 6 : 4, p.c, a > 0.5 ? 0 : 2);
    } else {
      const k = p.k === "smoke" ? 1 + age * 1.6 : p.k === "glow" ? 0.4 + a * 0.9 : 1;
      const s = Math.max(PX, snap(p.s * 2 * k));
      // khói tan theo nấc thay vì mờ mượt
      g.globalAlpha = p.k === "smoke" ? Math.ceil(a * 4) / 6 : a > 0.25 ? 1 : 0.6;
      g.fillStyle = p.c;
      g.fillRect(snap(p.x) - s / 2, snap(p.y) - s / 2, s, s);
    }
  }
  g.globalAlpha = 1;
}

const rand = (a, b) => a + Math.random() * (b - a);
function radial(parts, x, y, n, mk) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const p = mk(i);
    parts.push({ x, y, vx: Math.cos(a) * p.v, vy: Math.sin(a) * p.v, life: 1, ...p });
  }
}

export function burst(parts, x, y, n, colors, speed = 180, size = 3) {
  radial(parts, x, y, n, i => ({ v: speed * rand(0.3, 1.3), s: size * rand(0.5, 1.3), c: colors[i % colors.length], fade: 1.9 }));
}

/** Vụ nổ nhiều lớp: khói, lửa, mảnh vỡ, sóng xung kích, khung hình nổ */
export function explode(parts, x, y, scale = 1) {
  radial(parts, x, y, Math.round(10 * scale), i => ({
    k: "smoke", v: rand(20, 80), s: rand(4, 8) * scale, c: i % 2 ? "#434a5f" : "#757b9a", fade: 0.8,
  }));
  radial(parts, x, y, Math.round(16 * scale), i => ({
    k: "glow", v: rand(40, 190) * scale, s: rand(4, 8) * scale, c: ["#ffffff", "#ffbd20", "#fc683b", "#de4b1e"][i % 4], fade: 1.7,
  }));
  radial(parts, x, y, Math.round(10 * scale), i => ({ v: rand(160, 360), s: rand(2, 3.5), c: i % 2 ? "#434a5f" : "#afb3c5", fade: 1.2 }));
  parts.push({ k: "ring", x, y, vx: 0, vy: 0, life: 1, fade: 2.6, s: 10, grow: 80 * scale, c: "#fff3c4" });
  parts.push({ k: "boom", x, y, vx: 0, vy: 0, life: 1, fade: 2.8, s: 6 * scale });
}

/** Chớp lửa đầu nòng */
export function muzzleFlash(parts, x, y, a, color) {
  parts.push({ k: "boom", x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: 1, s: 1.5, fade: 11 });
  for (let i = 0; i < 3; i++) {
    const d = a + rand(-0.5, 0.5);
    parts.push({ x, y, vx: Math.cos(d) * 240, vy: Math.sin(d) * 240, life: 1, s: 1.5, c: color, fade: 6 });
  }
}

/** Tia lửa khi đạn trúng */
export function hitSparks(parts, x, y) {
  parts.push({ k: "boom", x, y, vx: 0, vy: 0, life: 1, s: 2, fade: 5 });
  radial(parts, x, y, 7, i => ({ v: rand(120, 260), s: 1.6, c: i % 2 ? "#ffbd20" : "#ffffff", fade: 3 }));
}

export function stepParticles(parts, dt) {
  const drag = Math.max(0, 1 - dt * 2.2);
  for (const p of parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= drag;
    p.vy *= drag;
    p.life -= dt * (p.fade ?? 1.3);
  }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  if (parts.length > 900) parts.splice(0, parts.length - 900);
}

/* ── Phòng tập: mục tiêu bay theo quỹ đạo cố định, không bắn lại ── */
const TARGET_SHIPS = [13, 12, 15]; // bản xám của máy bay người chơi
export const TARGET_COLORS = { body: "#afb3c5", dark: "#757b9a", light: "#dce1e7", label: "Mục tiêu", ship: 13 };
export function makeTargets(map) {
  return map.targets.map((p, i) => ({
    id: i, ...p, ship: TARGET_SHIPS[i % TARGET_SHIPS.length],
    colors: { ...TARGET_COLORS, ship: TARGET_SHIPS[i % TARGET_SHIPS.length] },
    x: p.cx, y: p.cy, a: 0, hp: MAX_HP, alive: true, respawnAt: 0, flash: 0,
  }));
}
export function stepTarget(d, t, dt) {
  const k = t + d.ph;
  const nx = d.cx + Math.sin(k * d.f1) * d.ax;
  const ny = d.cy + Math.sin(k * d.f2) * d.ay;
  if (dt > 0) d.a = Math.atan2(ny - d.y, nx - d.x);
  d.x = nx; d.y = ny;
  d.flash = Math.max(0, d.flash - dt * 5);
}
