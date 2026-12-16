/* ─────────────────────────────────────────────
   Sky War: phần chuyển động của bản đồ, vẽ dưới máy bay.
   Không trạng thái: mọi vị trí suy ra từ thời gian t.
   Người chơi bật "giảm chuyển động" (calm) thì mọi thứ đứng yên.
───────────────────────────────────────────── */
import { fract, hash, noise } from "./skyWarPeaks";
import { PX, cached, fromRows, makeCanvas } from "./skyWarSprites";
import { paintMask, smoothPath } from "./skyWarTerrain";
import { drawTraffic } from "./skyWarCity";

const W = 1280, H = 720, LW = W / PX, LH = H / PX;
const snap = v => Math.round(v / PX) * PX;
const FOAM_FRAMES = 6;
const AURORA_FPS = 8;

/** Sóng vỗ bờ: vài khung hình dựng sẵn, vạch bọt dịch dần vào bờ */
function foamFrames(map, { land, dist }) {
  return cached(`foam-${map.id}`, () => {
    const n = parseInt(map.theme.foam.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
    return Array.from({ length: FOAM_FRAMES }, (_, f) => paintMask((x, y, i) => {
      if (land[i] || dist[i] > 10) return null;
      if (dist[i] < 1) return [...c, 235];
      const k = fract(f / FOAM_FRAMES + noise(x / 26, y / 26) * 2);
      if (Math.abs(dist[i] - 8 + k * 7) > 0.6 || noise(x / 7, y / 7 + 20) < 0.42) return null;
      return [...c, Math.round(60 + k * 130)];
    }));
  });
}

/** Các điểm lấp lánh trên mặt nước, cách xa bờ */
function glintSpots(map, { land, dist }) {
  return cached(`glint-${map.id}`, () => {
    const list = [];
    for (let i = 0; i < 1500 && list.length < 110; i++) {
      const x = Math.floor(hash(i, 51) * (LW - 8)) + 2, y = Math.floor(hash(i, 52) * (LH - 6)) + 2;
      if (!land[y * LW + x] && dist[y * LW + x] > 9) list.push([x * PX, y * PX, hash(i, 53)]);
    }
    return list;
  });
}

const BOAT = ["....w....", "....ww...", "....www..", "..W.www..", ".WW.wwww.", "WWW.wwww.", "....k....", "rrrrrrrrr", ".RRRRRRR."];
const BOAT_C = { w: "#ffffff", W: "#ffd9a0", k: "#5b3b34", r: "#c8694b", R: "#8f4a3f" };
const GULL = [["w...w", ".w.w.", "..w.."], [".....", "wwwww", "..w.."]];
const ENGINE = ["..kkkkkkkk..", "kkRRRRRkkkkk", "kRrrrrrkyykk", "kRrrrrrkkkkk", "kkRRRRRkkkkk", "..kkkkkkkk.."];
const CAR = ["kkkkkkkkkk", "kbbbbbbbbk", "kbBBBBBBbk", "kbBBBBBBbk", "kbbbbbbbbk", "kkkkkkkkkk"];

function boats(g, map, t) {
  const img = fromRows("boat", BOAT, BOAT_C);
  map.boats.forEach(([x, y, span], i) => {
    const k = t * 0.09 + i * 2, dir = Math.cos(k) >= 0 ? 1 : -1;
    const bx = snap(x + Math.sin(k) * span), by = snap(y + Math.sin(t * 1.4 + i) * 1.6);
    g.fillStyle = "rgba(255,255,255,0.5)"; // vệt nước sau thuyền
    g.fillRect(bx - dir * 18 - 6, by + 6, 12, PX);
    g.fillRect(bx - dir * 24 - 4, by + 10, 8, PX);
    g.save();
    g.translate(bx, by);
    g.scale(dir, 1);
    g.drawImage(img, -9, -10, 18, 18);
    g.restore();
  });
}

/** Cánh cối xay: bốn nan ghép từ ô vuông */
function mills(g, map, t) {
  for (const [kind, x, y] of map.decor) {
    if (kind !== "mill") continue;
    const cx = snap(x), cy = snap(y) - 12;
    for (let b = 0; b < 4; b++) {
      const a = t * 0.9 + (b * Math.PI) / 2;
      for (let r = 2; r <= 16; r += 2) {
        const px = snap(cx + Math.cos(a) * r), py = snap(cy + Math.sin(a) * r);
        g.fillStyle = "#6b4536";
        g.fillRect(px, py, PX, PX);
        if (r < 6) continue;
        g.fillStyle = "#fffaf0";
        g.fillRect(snap(px - Math.sin(a) * 2.6), snap(py + Math.cos(a) * 2.6), PX, PX);
      }
    }
  }
}

/** Hai đàn hải âu bay ngang, có bóng dưới đất */
function gulls(g, t) {
  for (let f = 0; f < 2; f++) {
    const dir = f ? -1 : 1, k = fract(t / 34 + f * 0.5);
    const x = dir > 0 ? k * 1500 - 110 : 1390 - k * 1500, y = 170 + f * 330 + Math.sin(t * 0.3 + f) * 40;
    [[0, 0], [-20, 12], [-22, -14], [-42, 22]].forEach(([a, b], i) => {
      const w = Math.floor(t * 4 + i * 0.7 + f) % 2, gx = snap(x + a * dir), gy = snap(y + b);
      g.globalAlpha = 0.16;
      g.drawImage(fromRows(`gull-shadow${w}`, GULL[w], { w: "#1a2444" }), gx + 14, gy + 20, 10, 6);
      g.globalAlpha = 0.9;
      g.drawImage(fromRows(`gull${w}`, GULL[w], { w: "#ffffff" }), gx, gy, 10, 6);
    });
  }
  g.globalAlpha = 1;
}

/** Tàu hoả chạy dọc đường ray, hết đường thì một lúc sau quay lại */
function train(g, map, t) {
  const pts = cached(`rail-${map.id}`, () => smoothPath(map.paths.find(p => p.rail).points));
  const len = pts[pts.length - 1].s;
  const head = (t * 24) % (len + 260);
  const at = s => {
    if (s < 0 || s > len) return null;
    let a = 0, b = pts.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (pts[m].s < s) a = m + 1; else b = m;
    }
    return pts[a];
  };
  for (let i = 4; i >= 0; i--) {
    const p = at(head - i * 11.5), q = at(head - i * 11.5 - 3);
    if (!p || !q) continue;
    const img = i ? fromRows(`car${i % 2}`, CAR, { k: "#3d2a35", b: "#8a5f4c", B: i % 2 ? "#4d4452" : "#c79a5d" })
      : fromRows("engine", ENGINE, { k: "#3d2a35", R: "#a5413d", r: "#d35a4a", y: "#ffd976" });
    g.save();
    g.translate(snap(p.x * PX), snap(p.y * PX));
    g.rotate(Math.atan2(p.y - q.y, p.x - q.x));
    g.drawImage(img, -img.width, -img.height, img.width * PX, img.height * PX);
    g.restore();
  }
  g.fillStyle = "#fff1dc";
  for (let i = 0; i < 5; i++) { // khói
    const age = fract(t * 0.8) + i, p = at(head - age * 6);
    if (!p) continue;
    const r = snap(5 + age * 2.4);
    g.globalAlpha = 0.5 - age * 0.1;
    g.fillRect(snap(p.x * PX + 4 + age * 3) - r / 2, snap(p.y * PX - 6 - age * 7) - r / 2, r, r);
  }
  g.globalAlpha = 1;
}

/** Cực quang soi bóng xuống biển: các dải sáng cắt theo hình mặt nước */
function aurora(g, map, { land, dist }, t) {
  const sea = cached(`sea-${map.id}`, () => paintMask((x, y, i) => (land[i] || dist[i] < 3 ? null : [0, 0, 0, 255])));
  const strip = cached("aurora", () => {
    const [c, a] = makeCanvas(LW / 2, 64);
    for (let x = 0; x < LW / 2; x += 2) {
      const h = 22 + Math.round(noise(x / 9, 3) * 38);
      for (let y = 0; y < h; y += 2) {
        a.fillStyle = y > h * 0.62 ? "#63f0b4" : y > h * 0.32 ? "#4bb8c9" : "#8a6be0";
        a.globalAlpha = (y / h) * (0.35 + noise(x / 4, 8) * 0.6);
        a.fillRect(x, 64 - h + y, 2, 2);
      }
    }
    return c;
  });
  const [c, a] = cached("aurora-buffer", () => makeCanvas(LW, LH));
  a.globalCompositeOperation = "source-over";
  a.clearRect(0, 0, LW, LH);
  for (let i = 0; i < 4; i++) {
    const shift = t * (5 + i * 2) + i * 97, y0 = 20 + i * 88;
    for (let x = 0; x < LW; x += 8) {
      const sx = Math.floor(fract((x + shift) / (LW / 2)) * (LW / 2 - 8));
      a.drawImage(strip, sx, 0, 8, 64, x, Math.round(y0 + Math.sin(x * 0.013 + t * 0.22 + i * 1.7) * 26), 8, 64);
    }
  }
  a.globalCompositeOperation = "destination-in";
  a.drawImage(sea, 0, 0);
  g.globalAlpha = 0.34 + Math.sin(t * 0.5) * 0.08;
  g.drawImage(c, 0, 0);
  g.globalAlpha = 1;
}

/** Nền + sóng + cực quang gộp sẵn ở cỡ 640×360. Chỉ dựng lại khi hình đổi (vài lần mỗi giây),
    nên mỗi khung hình chỉ tốn một lần vẽ toàn màn hình. */
function scene(map, layer, t) {
  const s = cached("scene", () => {
    const [canvas, g] = makeCanvas(LW, LH);
    return { canvas, g, key: "" };
  });
  const wave = Math.floor(t * 3.2) % FOAM_FRAMES;
  const tick = map.theme.aurora ? Math.floor(t * AURORA_FPS) : 0;
  const key = `${map.id}/${wave}/${tick}`;
  if (s.key !== key) {
    s.key = key;
    s.g.drawImage(layer.canvas, 0, 0);
    s.g.drawImage(foamFrames(map, layer)[wave], 0, 0);
    if (map.theme.aurora) aurora(s.g, map, layer, tick / AURORA_FPS);
  }
  return s.canvas;
}

/** Tàn lửa trại và khói ống khói */
function embers(g, map, t) {
  for (const [kind, x, y] of map.decor) {
    if (kind !== "fire" && kind !== "cabin") continue;
    const fire = kind === "fire";
    g.fillStyle = fire ? "#ffb04a" : "#e8f0fb";
    for (let i = 0; i < 3; i++) {
      const k = fract(t * 0.5 + i / 3 + hash(x, 3));
      const size = fire ? 2 : 4 + snap(k * 4);
      g.globalAlpha = (1 - k) * (fire ? 0.9 : 0.4);
      g.fillRect(snap(x + (fire ? 0 : 7) + Math.sin(t * 2 + i * 2) * 3 + k * 6), snap(y - (fire ? 8 : 26) - k * 22), size, size);
    }
  }
  g.globalAlpha = 1;
}

/** Vẽ nền kèm phần chuyển động. layer = kết quả của mapLayer: { canvas, land, dist } */
export function drawScene(g, map, layer, time, calm) {
  const t = calm ? 7 : time;
  g.drawImage(scene(map, layer, t), 0, 0, W, H);
  g.fillStyle = map.theme.glint;
  for (const [x, y, p] of glintSpots(map, layer)) {
    const k = fract(t * 0.3 + p);
    if (k > 0.5) continue;
    const wide = k > 0.12 && k < 0.38;
    g.fillRect(x, y, wide ? 10 : 4, PX);
    if (wide) g.fillRect(x + 6, y + PX * 2, 6, PX);
  }
  if (map.boats) boats(g, map, t);
  if (map.streets) drawTraffic(g, map, t);
  if (map.paths.some(p => p.rail)) train(g, map, t);
  mills(g, map, t);
  embers(g, map, t);
  if (map.theme.gulls) gulls(g, t);
}
