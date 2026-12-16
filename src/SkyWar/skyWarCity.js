/* ─────────────────────────────────────────────
   Sky War: bản đồ Thành Phố Neon (chỉ vẽ, không có luật chơi).
   Phố, vỉa hè, nhà thấp, công viên tô từng điểm ảnh ở cỡ 640×360.
   Nhà cao (vật cản) vẽ ở skyWarPeaks.js. Quy ước cho dễ nhìn: chỉ nhà cao mới
   có viền neon sáng quanh mái, nhà thấp luôn tối và bay qua được.
───────────────────────────────────────────── */
import { fract, hash, noise } from "./skyWarPeaks";
import { pal, rgb } from "./skyWarScenery";
import { LH, LW, mix, paintMask, shoreDistance } from "./skyWarTerrain";

const ROAD = 20, LANE = 16;      // nửa bề rộng phố kể cả / không kể vỉa hè
const CELL = 32, OFF_Y = -12;
const WATER = pal(["#20406f", "#1a3360", "#162b54", "#132549"]);
const ASPHALT = pal(["#20233f", "#252847", "#2b2f51"]);
const WALK = pal(["#454a78", "#3b4069"]);
const YARD = pal(["#2f3359", "#343862"]);
const ROOFS = [pal(["#363a66", "#41467a", "#262a4c"]), pal(["#3c3660", "#4a4274", "#2a2547"]), pal(["#2f4363", "#3a5277", "#20304a"])];
const PARK = pal(["#244f4d", "#2b5c55", "#33695c"]);
const LEAF = pal(["#1f5348", "#2f7158", "#479069"]);
const MARK = rgb("#565c88"), YELLOW = rgb("#94824f"), WALL = rgb("#0f1830"), RAIL = rgb("#6a70a4");
const CARS = pal(["#8f4a5c", "#4a6f96", "#8a8fb5", "#8d7a4c"]);
const LAMP = rgb("#ffca7a"), INK = rgb("#151830");
const NIGHT = 0x080a1c;

/** Vẽ thành phố lên g. Trả về { land, dist } như paintTerrain, cầu tính là đất */
export function paintCity(g, map) {
  const px = new Uint32Array(LW * LH), land = new Uint8Array(LW * LH);
  const vx = map.streets.x.map(v => v / 2), hy = map.streets.y.map(v => v / 2);
  const bridges = map.streets.bridges.map(v => v / 2);
  const first = vx[0], last = vx[vx.length - 1];
  const near = (v, list) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const solid = (x, y) => map.land[Math.min(11, Math.floor((y - OFF_Y) / CELL))][Math.min(19, Math.floor(x / CELL))] !== ".";
  const shore = [LW, 0]; // mép đất trái, phải
  for (let y = 0; y < LH; y++) {
    for (let x = 0; x < LW; x++) {
      const ground = solid(x, y);
      if (ground) { shore[0] = Math.min(shore[0], x); shore[1] = Math.max(shore[1], x); }
      land[y * LW + x] = ground || Math.abs(y - near(y, bridges)) < ROAD ? 1 : 0;
    }
  }
  const dist = shoreDistance(land);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < LW && y < LH) px[y * LW + x] = c; };
  const rect = (x, y, w, h, c) => { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) set(x + a, y + b, c); };

  /* 1. Nước, phố, vỉa hè */
  for (let y = 0; y < LH; y++) {
    for (let x = 0; x < LW; x++) {
      const i = y * LW + x;
      if (!land[i]) {
        const wall = [1, 2, 3, 4].some(k => y >= k && land[i - k * LW]);
        const d = dist[i] + (noise(x / 9, y / 9) - 0.5) * 8;
        px[i] = wall ? WALL : WATER[d < 3 ? 0 : d < 9 ? 1 : d < 18 ? 2 : 3];
        continue;
      }
      const v = near(x, vx), h = near(y, hy);
      const dv = Math.abs(x + 0.5 - v), cross = bridges.includes(h);
      const dh = cross || (x > first - ROAD && x < last + ROAD) ? Math.abs(y + 0.5 - h) : 99;
      if (dv >= ROAD && dh >= ROAD) { px[i] = (x >> 2) + (y >> 2) & 1 ? YARD[0] : YARD[1]; continue; }
      if (dv >= LANE && dh >= LANE) {
        const bridge = dist[i] < 2 && !solid(x, y);
        px[i] = bridge ? RAIL : x % 6 === 0 || y % 6 === 0 ? WALK[1] : WALK[0];
        continue;
      }
      // mặt đường ướt: vệt sáng dọc, ánh hồng và xanh từ biển hiệu
      const wet = noise(x / 3, y / 14);
      let c = ASPHALT[wet > 0.66 ? 2 : wet > 0.4 ? 1 : 0];
      if (wet > 0.76) c = mix(c, noise(x / 40 + 9, y / 40) > 0.5 ? 0xff5fb8 : 0x45d8ff, 0.11);
      const both = dv < ROAD && dh < ROAD;
      if (both) {
        // vạch sang đường ở bốn phía ngã tư
        if ((dv > 11 && dv < LANE && dh < 13 && y % 4 < 2) || (dh > 11 && dh < LANE && dv < 13 && x % 4 < 2)) c = MARK;
      } else {
        const off = dv < LANE ? dv : dh, along = dv < LANE ? y : x;
        if (off < 1) c = YELLOW;
        else if (off > 7 && off < 8.1 && along % 10 < 4) c = MARK;
      }
      px[i] = c;
    }
  }

  /* 2. Các khu nhà thấp giữa những con phố */
  const tree = (x, y, r) => {
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.hypot(a, b) < r + 0.3) set(x + a + 1, y + b + 2, mix(PARK[0], NIGHT, 0.5));
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.hypot(a, b) < r + 0.3) set(x + a, y + b, LEAF[a + b < -r * 0.6 ? 2 : a + b < r * 0.7 ? 1 : 0]);
  };
  const car = (x, y, id, upright) => {
    const c = CARS[Math.floor(hash(id, 71) * CARS.length)], w = upright ? 3 : 6, h = upright ? 6 : 3;
    rect(x, y, w, h, c);
    rect(x + (upright ? 0 : 2), y + (upright ? 2 : 0), upright ? 3 : 2, upright ? 2 : 3, INK);
  };
  const park = (x, y, w, h, id) => {
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) set(x + a, y + b, PARK[Math.floor(noise((x + a) / 6, (y + b) / 6) * 2.99)]);
    const my = y + (h >> 1) - 1;
    rect(x, my, w, 2, WALK[0]);
    if (w > 22 && h > 18) { // đài phun nước
      const cx = x + (w >> 1), cy = my + 1;
      for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const d = Math.hypot(a, b); if (d < 5.4) set(cx + a, cy + b, d > 4 ? WALK[0] : d > 1.5 ? 0x2f78a8 : 0xbdefff); }
    }
    for (let k = 0; k < (w * h) / 55; k++) {
      const a = x + 3 + Math.floor(hash(id + k, 72) * (w - 6)), b = y + 3 + Math.floor(hash(id + k, 73) * (h - 6));
      if (Math.abs(b - my) > 3 && Math.hypot(a - x - w / 2, b - my) > 8) tree(a, b, hash(id + k, 74) > 0.5 ? 3 : 2);
    }
  };
  const parking = (x, y, w, h, id) => {
    rect(x, y, w, h, ASPHALT[1]);
    for (let a = 2; a + 4 < w; a += 5) {
      rect(x + a - 1, y + 1, 1, 8, MARK);
      if (hash(id + a, 75) > 0.45) car(x + a, y + 2, id + a, true);
      if (h > 20) {
        rect(x + a - 1, y + h - 9, 1, 8, MARK);
        if (hash(id + a, 76) > 0.45) car(x + a, y + h - 8, id + a * 3, true);
      }
    }
  };
  const roof = (x, y, w, h, id) => {
    const [base, light, dark] = ROOFS[Math.floor(hash(id, 77) * ROOFS.length)];
    const face = 4; // mặt tiền phía nam
    rect(x + 2, y + 2, w, h, NIGHT);
    rect(x, y, w, h - face, base);
    rect(x, y, w, 1, light); rect(x, y, 1, h - face, light);
    rect(x, y + h - face, w, face, dark);
    for (let a = 2; a < w - 2; a += 3) if (hash(id + a, 78) > 0.4) rect(x + a, y + h - face + 1, 2, 1, hash(id + a, 79) > 0.3 ? 0xd9ab62 : 0x5fb4c9);
    // cục nóng, bồn nước, giếng trời
    const kind = hash(id, 80);
    if (kind < 0.4) for (let k = 0; k < 3; k++) { if (4 + k * 6 + 4 < w) { rect(x + 4 + k * 6, y + 4, 4, 4, light); rect(x + 5 + k * 6, y + 5, 2, 2, dark); } }
    else if (kind < 0.7) { rect(x + 4, y + 4, w - 8, Math.max(2, h - 13), dark); for (let a = 6; a < w - 5; a += 4) rect(x + a, y + 4, 1, Math.max(2, h - 13), base); }
    else for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (Math.hypot(a, b) < 3.4) set(x + w - 7 + a, y + 6 + b, a + b < -1 ? light : dark);
  };
  const spans = (lines, from, to) => {
    const cuts = [from, ...lines.flatMap(v => [v - ROAD, v + ROAD]), to], out = [];
    for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 8) out.push([cuts[i], cuts[i + 1]]);
    return out;
  };
  const lots = ([a, b], size) => {
    const n = Math.max(1, Math.round((b - a) / size)), w = (b - a - 2) / n;
    return Array.from({ length: n }, (_, k) => [Math.round(a + 2 + k * w), Math.round(a + 2 + (k + 1) * w) - 2]);
  };
  let id = 900;
  for (const bx of spans(vx, shore[0], shore[1] + 1)) {
    for (const by of spans(hy, 0, LH)) {
      for (const [y0, y1] of lots(by, 27)) {
        for (const [x0, x1] of lots(bx, 30)) {
          id += 17;
          const w = x1 - x0, h = y1 - y0, pick = hash(id, 81);
          if (bx[0] === shore[0] || bx[1] === shore[1] + 1 || pick < 0.2) park(x0, y0, w, h, id); // bờ sông là dải cây xanh
          else if (pick < 0.34 && h > 12) parking(x0, y0, w, h, id);
          else if (h > 9) roof(x0, y0, w, h, id);
        }
      }
    }
  }

  /* 3. Ánh sáng: đèn đường, và quầng neon quanh chân nhà cao */
  const glow = (cx, cy, r, color, k) => {
    for (let y = Math.max(0, cy - r); y <= Math.min(LH - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(LW - 1, cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy) + ((x + y) & 1);
        if (d < r) px[y * LW + x] = mix(px[y * LW + x], color, d < r * 0.45 ? k : k * 0.45);
      }
    }
  };
  const lamp = (x, y) => { if (land[y * LW + x]) { glow(x, y, 9, LAMP, 0.2); set(x, y, 0xfff0c4); set(x, y + 1, INK); } };
  for (const v of vx) for (let y = 22; y < LH; y += 45) { lamp(v - 18, y); lamp(v + 18, y); }
  for (const h of hy) for (let x = 25; x < LW; x += 45) if (bridges.includes(h) || (x > first && x < last)) { lamp(x, h - 18); lamp(x, h + 18); }
  for (const p of map.peaks) {
    const c = rgb(p.hue), cx = p.x / 2, cy = p.y / 2, rx = p.rx / 2, ry = p.ry / 2;
    for (let y = Math.floor(cy - ry - 14); y < cy + ry + 14; y++) {
      for (let x = Math.floor(cx - rx - 14); x < cx + rx + 14; x++) {
        const d = Math.hypot(Math.max(0, Math.abs(x - cx) - rx), Math.max(0, Math.abs(y - cy) - ry)) + ((x + y) & 1) * 1.5;
        if (d < 14) set(x, y, mix(px[y * LW + x], c, d < 4 ? 0.34 : d < 9 ? 0.2 : 0.09));
      }
    }
  }
  g.drawImage(paintMask((x, y, i) => [px[i] >> 16, (px[i] >> 8) & 255, px[i] & 255, 255]), 0, 0);
  return { land, dist };
}

const LIGHTS = ["#c46a7c", "#6f94bd", "#a9aed0", "#b39c66"];

/** Xe chạy hai chiều trên các phố dài suốt bản đồ, đèn nhấp nháy trên nóc nhà cao */
export function drawTraffic(g, map, t) {
  const snap = v => Math.round(v / 2) * 2;
  const roads = [...map.streets.bridges.map(v => [v, 1280, false]), ...map.streets.x.map(v => [v, 720, true])];
  roads.forEach(([mid, len, upright], r) => {
    for (let k = 0; k < (upright ? 3 : 5); k++) {
      const id = r * 11 + k, dir = k % 2 ? 1 : -1;
      const speed = 34 + (r * 7) % 20 + (dir > 0 ? 8 : 0); // cùng làn cùng tốc độ → không đâm đuôi nhau
      const run = len + 80;
      const s = fract((t * speed) / run + k / 5.3 + hash(r, 61)) * run - 40;
      const along = snap(dir > 0 ? s : len - s), side = snap(mid + dir * (upright ? -15 : 15));
      const box = (a, b, l, w, c) => { // a: dọc theo hướng chạy, b: ngang
        g.fillStyle = c;
        const p = dir > 0 ? along + a : along - a - l;
        if (upright) g.fillRect(side + b, p, w, l); else g.fillRect(p, side + b, l, w);
      };
      box(8, -6, 22, 12, "rgba(255,226,150,0.13)");
      box(8, -4, 12, 8, "rgba(255,226,150,0.16)");
      box(-8, -4, 16, 8, "#12142a");
      box(-6, -4, 12, 8, LIGHTS[Math.floor(hash(id, 62) * 4)]);
      box(-2, -4, 4, 8, "#1c2040");
      box(-8, -4, 2, 8, "#d8405a");
    }
  });
  map.peaks.forEach((p, i) => {
    if (fract(t * 0.6 + i * 0.37) > 0.5) return;
    g.fillStyle = "#ff5468";
    g.fillRect(p.x + p.rx - 14, p.y - p.ry + 10, 4, 4);
  });
}
