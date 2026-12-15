/* ─────────────────────────────────────────────
   Sky War: nạp và cắt sprite.
   Hình gốc: "Pixel Shmup" của Kenney (kenney.nl), giấy phép CC0.
   ships: 4×6 ô 32px, mũi máy bay hướng LÊN. tiles: 12×10 ô 16px.
───────────────────────────────────────────── */
import shipsUrl from "./assets/ships_packed.png?inline";
import tilesUrl from "./assets/tiles_packed.png?inline";

/** 1 điểm ảnh của sprite = 2 đơn vị thế giới */
export const PX = 2;

export const SHEETS = {
  ship: { url: shipsUrl, cols: 4, rows: 6, size: 32 },
  tile: { url: tilesUrl, cols: 12, rows: 10, size: 16 },
};

/** Độ phóng của 12 kiểu máy bay: bản vẽ gốc to nhỏ khác nhau, phóng lên cho khớp chung một hitbox */
export const SHIP_FIT = [1, 1, 1, 1, 1.25, 1.05, 1.3, 1.05, 1.2, 1.3, 1.45, 1.25];

const images = {};
let loading = null;
let ready = false;
export const spritesReady = () => ready;

export function loadSprites() {
  loading ??= Promise.all(Object.entries(SHEETS).map(([key, s]) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { images[key] = img; resolve(); };
    img.onerror = reject;
    img.src = s.url;
  }))).then(() => { ready = true; });
  return loading;
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** Hình dựng một lần rồi dùng lại */
const cache = new Map();
export function cached(key, make) {
  let c = cache.get(key);
  if (!c) cache.set(key, c = make());
  return c;
}

/** Một ô sprite tách thành canvas riêng */
export function sprite(sheet, i) {
  return cached(`${sheet}${i}`, () => {
    const { cols, size } = SHEETS[sheet];
    const [c, g] = makeCanvas(size, size);
    g.drawImage(images[sheet], (i % cols) * size, Math.floor(i / cols) * size, size, size, 0, 0, size, size);
    return c;
  });
}

/** Hình một màu của sprite (bóng đổ, nháy trắng, viền) */
export function silhouette(sheet, i, color) {
  return cached(`${sheet}${i}${color}`, () => {
    const src = sprite(sheet, i);
    const [c, g] = makeCanvas(src.width, src.height);
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });
}

const hexInt = h => parseInt(h, 16);

/** Bộ ô gạch đổi màu theo bản đồ. swaps: { "mã màu gốc": "mã màu mới" } */
export function recolorTiles(swaps) {
  const img = images.tile;
  const [c, g] = makeCanvas(img.width, img.height);
  g.drawImage(img, 0, 0);
  const map = new Map(Object.entries(swaps).map(([a, b]) => [hexInt(a), hexInt(b)]));
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const to = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (to === undefined) continue;
    d[i] = to >> 16; d[i + 1] = (to >> 8) & 255; d[i + 2] = to & 255;
  }
  g.putImageData(data, 0, 0);
  return c;
}

/** Vẽ từ chuỗi ký tự: mỗi ký tự là 1 điểm ảnh, "." là trong suốt */
export function fromRows(key, rows, colors) {
  return cached(key, () => {
    const [c, g] = makeCanvas(rows[0].length, rows.length);
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (!colors[ch]) return;
      g.fillStyle = colors[ch];
      g.fillRect(x, y, 1, 1);
    }));
    return c;
  });
}
