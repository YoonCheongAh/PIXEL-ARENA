/* ─────────────────────────────────────────────
   Tranh pixel của trang chủ: tự vẽ bằng code trên canvas nhỏ,
   phóng to bằng CSS (image-rendering: pixelated). Không dùng ảnh ngoài.
───────────────────────────────────────────── */
const INK = "#2a2f42";
const PAPER = "#f4ead2";

const LETTERS = {
  A: "01110 10001 11111 10001 10001", B: "11110 10001 11110 10001 11110", E: "11111 10000 11110 10000 11111",
  G: "01111 10000 10011 10001 01111", L: "10000 10000 10000 10000 11111", N: "10001 11001 10101 10011 10001",
  O: "01110 10001 10001 10001 01110", P: "11110 10001 11110 10000 10000", R: "11110 10001 11110 10010 10001",
  S: "01111 10000 01110 00001 11110", T: "11111 00100 00100 00100 00100", V: "10001 10001 10001 01010 00100",
};

const HORSE = [
  "....oo.oo....",
  "...occocco...",
  "..occcccddo..",
  ".occwocccddo.",
  "occccccccddo.",
  "occcccoccddo.",
  ".ooooocccddo.",
  "....occccddo.",
  "...occcccddo.",
  "...occccdddo.",
  "..oooooooooo.",
  "..occcccccdo.",
  ".occcccccccdo",
  ".oooooooooooo",
];
// nửa trái; nửa phải là ảnh gương
const CAT_HALF = [
  ".oo.........",
  ".okoo.......",
  ".okpkoo.....",
  ".okppkkooooo",
  ".okpkkkkkkkk",
  ".okkkkkkkkkk",
  "okkkkkkkkkkk",
  "okkkwwwwkkkk",
  "okkwwwwwwkkk",
  "okkwwwoowkkk",
  "okkwwwoowkkk",
  "okkwwwwwwkkk",
  "okkkwwwwkkkn",
  "wkkkkkkkkkkn",
  "okkkkkkkokkk",
  "wkkkkkkkkook",
  ".okkkkkkkkkk",
  "..oookkkkkkk",
  ".....ooooooo",
];
const CAT = CAT_HALF.map(r => r + [...r].reverse().join(""));
const CAT_COLORS = { o: INK, k: "#4a5170", p: "#ff9e9e", w: "#ffffff", n: "#ff9e9e" };

const TEAM = {
  red: { c: "#fc683b", d: "#de4b1e" }, blue: { c: "#2cc5f6", d: "#11a5d4" },
  green: { c: "#b6d53c", d: "#92b115" }, yellow: { c: "#ffbd20", d: "#e2a106" },
};

/** Cọ vẽ theo điểm ảnh */
function brush(g) {
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const disc = (cx, cy, rad, c) => {
    for (let y = -rad; y <= rad; y++) {
      const half = Math.floor(Math.sqrt(rad * rad + rad * 0.6 - y * y) || 0);
      r(cx - half, cy + y, half * 2 + 1, 1, c);
    }
  };
  const rows = (list, x, y, colors, flip = false) => list.forEach((row, j) => [...row].forEach((ch, i) => {
    if (colors[ch]) r(x + (flip ? row.length - 1 - i : i), y + j, 1, 1, colors[ch]);
  }));
  const checker = (w, h, a, b, s = 8) => {
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) r(x, y, s, s, (x + y) / s % 2 ? a : b);
  };
  // ô chữ nổi 11×11
  const tile = (x, y, ch, face, text = INK) => {
    r(x, y, 12, 12, INK);
    r(x + 1, y + 1, 10, 10, face);
    r(x + 1, y + 1, 10, 1, "rgba(255,255,255,.5)");
    r(x + 1, y + 10, 10, 1, "rgba(0,0,0,.25)");
    if (ch) LETTERS[ch].split(" ").forEach((row, j) => [...row].forEach((v, i) => { if (v === "1") r(x + 3 + i, y + 3 + j, 1, 1, text); }));
  };
  const horse = (x, y, team, flip) => rows(HORSE, x, y, { o: INK, w: "#ffffff", ...TEAM[team] }, flip);
  // mèo + ngòi nổ
  const cat = (x, y) => {
    for (const [i, j] of [[12, -1], [12, -2], [13, -3], [14, -4], [15, -4], [16, -5]]) r(x + i, y + 3 + j, 2, 2, "#b47253");
    rows(["..w..", ".yyy.", "wyryw", ".yyy.", "..w.."], x + 16, y - 6, { y: "#ffe066", r: "#fc683b", w: "#ffffff" });
    rows(CAT, x, y, CAT_COLORS);
  };
  return { g, r, disc, rows, checker, tile, horse, cat };
}

const SCENES = {
  // Nối chữ: chữ cuối của từ trước là chữ đầu của từ sau
  wordchain(b) {
    b.checker(112, 56, "#16281f", "#1a3025");
    const place = (word, cx, cy, dx, dy) => [...word].forEach((ch, i) => {
      const link = (word !== "GOAT" && i === word.length - 1) || (word !== "APPLE" && i === 0);
      b.tile(8 + (cx + dx * i) * 12, 10 + (cy + dy * i) * 12, ch, link ? "#ffbd20" : PAPER);
    });
    place("APPLE", 0, 0, 1, 0);
    place("EGG", 4, 0, 0, 1);
    place("GOAT", 4, 2, 1, 0);
    b.r(13, 34, 38, 2, "#2c5238"); b.r(13, 40, 26, 2, "#2c5238");
    b.r(74, 12, 26, 2, "#2c5238"); b.r(74, 18, 18, 2, "#2c5238");
  },
  wordle(b) {
    b.checker(112, 56, "#10262e", "#132d36");
    const G = "#6fc24a", Y = "#ffbd20", N = "#7d86a3";
    [["BRAVE", [N, N, Y, N, N]], ["PLANT", [N, N, G, N, Y]], ["STATE", [G, G, G, G, G]]].forEach(([word, cs], j) => {
      [...word].forEach((ch, i) => b.tile(24 + i * 13, 4 + j * 13, ch, cs[i], cs[i] === N ? "#ffffff" : INK));
    });
    for (let i = 0; i < 5; i++) { b.r(24 + i * 13, 43, 12, 12, "#2b4c57"); b.r(25 + i * 13, 44, 10, 10, "#0d1f26"); }
  },
  // Cùng màu quân và bàn cờ với Caro/CaroApp.jsx
  caro(b) {
    b.r(0, 0, 112, 56, "#2c3050");
    const at = (c, r) => [7 + c * 11, 1 + r * 11];
    for (let r = -1; r < 6; r++) for (let c = -1; c < 10; c++) b.r(...at(c, r), 10, 10, (r + c) % 2 ? "#15172a" : "#191c33");
    const X = (c, r) => { const [x, y] = at(c, r); for (let i = 0; i < 7; i++) { b.r(x + 1 + Math.min(i, 6), y + 1 + i, 2, 1, "#ff7a5c"); b.r(x + 7 - i, y + 1 + i, 2, 1, "#ff7a5c"); } };
    const O = (c, r) => { const [x, y] = at(c, r); b.r(x + 2, y + 1, 5, 7, "#5bb8ff"); b.r(x + 1, y + 2, 7, 5, "#5bb8ff"); b.r(x + 3, y + 3, 3, 3, "#15172a"); };
    for (let i = 0; i < 5; i++) { const [x, y] = at(6 - i, i); b.r(x - 1, y - 1, 12, 12, "#ffc83d"); b.r(x, y, 10, 10, "#4a3a10"); X(6 - i, i); }
    [[1, 0], [3, 0], [4, 1], [2, 1], [6, 2], [5, 3], [1, 3], [3, 4], [8, 1], [7, 3]].forEach(p => O(...p));
    [[3, 2], [7, 1], [0, 2], [8, 4]].forEach(p => X(...p));
  },
  // Dải cảnh đầu trang chủ, 348×84: phần trên là trời trống cho logo
  hero(b) {
    ["#120e30", "#1a1342", "#271a58", "#3d226f", "#5f2d85"].forEach((c, i) => b.r(0, i * 13, 348, i === 4 ? 40 : 13, c));
    for (let i = 0; i < 70; i++) b.r((i * 97) % 348, (i * 53 + (i % 7) * 5) % 50, 1, 1, i % 5 ? "#8f86c9" : "#ffffff");
    // mặt trời neon sau dãy núi
    b.disc(174, 68, 27, "#ff4fa3"); b.disc(174, 68, 24, "#ff8a5c"); b.disc(174, 66, 17, "#ffc83d");
    for (const [y, half] of [[51, 20], [56, 23], [61, 25]]) b.r(174 - half, y, half * 2 + 1, 1, "#5f2d85");
    const cloud = (x, y) => { b.r(x, y, 26, 2, "#4a2f86"); b.r(x + 5, y - 2, 13, 2, "#4a2f86"); b.r(x - 5, y + 2, 22, 1, "#33246a"); };
    [[28, 18], [84, 36], [268, 34], [318, 14]].forEach(p => cloud(...p));
    b.g.save();
    b.g.translate(0, 18); // mặt đất và nhân vật
    for (let x = 0; x < 348; x++) {
      const far = 42 - Math.round(Math.sin(x / 31) * 6 + Math.sin(x / 13 + 1) * 3);
      b.r(x, far, 1, 66 - far, "#2a1f5e"); b.r(x, far, 1, 1, "#8a5cff");
      const near = 50 - Math.round(Math.sin(x / 47 + 2) * 3);
      b.r(x, near, 1, 66 - near, "#1c2a4a");
    }
    b.r(0, 56, 348, 10, "#1f5a52"); b.r(0, 56, 348, 1, "#4fe3b0"); b.r(0, 62, 348, 4, "#2b1e3f"); b.r(0, 62, 348, 1, "#150f24");
    for (let x = 3; x < 348; x += 17) { b.r(x, 59, 2, 1, "#2f7d6c"); b.r(x + 8, 64, 3, 1, "#46325f"); }
    const tree = x => { b.r(x + 3, 51, 3, 6, "#7a4a35"); b.disc(x + 4, 45, 6, INK); b.disc(x + 4, 45, 5, "#1f6b5c"); b.disc(x + 3, 43, 2, "#34a07f"); };
    [6, 60, 279, 332].forEach(tree);
    b.horse(84, 43, "red", true); b.horse(102, 43, "blue", true);
    b.tile(124, 45, "A", "#ffbd20"); b.tile(136, 45, "B", "#6fc24a"); b.tile(130, 33, "E", PAPER);
    b.cat(206, 38);
    // quả cầu Neon Hop và cột
    b.r(250, 36, 12, 21, INK); b.r(251, 37, 10, 20, "#ff5ad8"); b.r(253, 37, 2, 20, "#ffb3ee"); b.r(248, 34, 16, 5, INK); b.r(249, 35, 14, 3, "#ff5ad8");
    b.disc(255, 27, 5, INK); b.disc(255, 27, 4, "#4fe3ff"); b.disc(254, 26, 1, "#ffffff");
    b.disc(170, 50, 6, INK); b.disc(170, 50, 5, "#1c83c4"); b.disc(170, 50, 2, "#d7ec7a");
    for (let i = 0; i < 10; i++) { b.r(181 + i, 45 + i, 3, 2, "#de4b1e"); b.r(190 - i, 45 + i, 3, 2, "#de4b1e"); }
    b.g.restore();
  },
};

export function paintScene(canvas, id) {
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, canvas.width, canvas.height);
  SCENES[id](brush(g));
}
