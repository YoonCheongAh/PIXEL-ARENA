/* ─────────────────────────────────────────────
   Sky War: bảng màu từng vùng đất và hình nhỏ trang trí (dữ liệu cho skyWarTerrain.js)
───────────────────────────────────────────── */
export const rgb = h => parseInt(h.slice(1), 16);
export const pal = list => list.map(rgb);

/* water: nông → sâu. ground: tối → sáng. shore: mép nước → vào trong. bank: vách đứng ở bờ bắc. */
export const BIOMES = {
  isles: {
    water: pal(["#c6f1ec", "#a0e2e8", "#84d3e4", "#70c6df", "#64bcd9"]),
    ground: pal(["#8db840", "#9cc545", "#abd04a", "#bbdb5a"]),
    tuft: pal(["#82ad3c", "#c9e66e"]),
    shore: pal(["#e0c583", "#f3dc98", "#fbebb2"]), rim: rgb("#7fa93b"),
    path: pal(["#c9ab6b", "#e2c98a"]),
    scree: pal(["#93a05a", "#a3ab72"]),
    flowers: pal(["#ffffff", "#ffd84f", "#ff9eb0"]),
    tree: [pal(["#4d7f36", "#669b3b", "#86b845"]), pal(["#3f7440", "#558d46", "#74a951"])],
    pine: pal(["#346b45", "#4a8550", "#69a35a"]),
    trunk: rgb("#7a5338"), ink: rgb("#35513f"),
  },
  // đảo đất đỏ nằm trong bản đồ biển
  clay: {
    ground: pal(["#b96f4f", "#c67b57", "#d18861", "#dc966c"]),
    tuft: pal(["#aa6248", "#e8a97c"]),
    shore: pal(["#d99a5e", "#f0b872", "#fbcf8c"]), rim: rgb("#a85f46"),
  },
  desert: {
    water: pal(["#b5e6dc", "#8dd3d0", "#74c4c8", "#64b7bf", "#5aadb8"]),
    ground: pal(["#c27a57", "#ca825c", "#d28b63", "#da966c"]),
    tuft: pal(["#b56d4e", "#e8a678"]),
    shore: pal(["#8f9a4c", "#a5ae55"]),
    bank: pal(["#a35a45", "#84474a", "#67363f"]),
    path: pal(["#b87a55", "#e6ab79"]),
    scree: pal(["#b06a4d", "#ba7453"]),
    trunk: rgb("#8a5a3c"), ink: rgb("#4d2f36"),
  },
  polar: {
    water: pal(["#5f8cc0", "#456fa8", "#365a92", "#2d4c81", "#274273"]),
    ground: pal(["#bccfe6", "#c9daec", "#d5e3f2", "#e3eef9"]),
    tuft: pal(["#aec4df", "#f6fbff"]),
    shore: pal(["#f4faff", "#e6f1fb", "#dbe8f5"]),
    bank: pal(["#a4c6e6", "#7ba5d2", "#5580b5"]),
    path: pal(["#a9c0dc", "#b9cde4"]),
    scree: pal(["#a9c4e2", "#b7cfe8"]),
    flowers: pal(["#ffffff", "#ffffff", "#9db8d8"]),
    pine: pal(["#2f5a6b", "#417383", "#eef6ff"]),
    trunk: rgb("#5b4a55"), ink: rgb("#263a5c"),
  },
};
BIOMES.desert.flowers = BIOMES.desert.shore.concat(rgb("#f7d08a"));

export const RAIL = pal(["#6d4a42", "#8a5f4c", "#b9bfcc"]);
export const PLANK = pal(["#8a5a3c", "#b9814e", "#d7a468", "#5b3b34"]);
export const SLAB = pal(["#e8c191", "#d5a674", "#b78457", "#8f5f49", "#ffe6bd"]);
export const FIELD = {
  wheat: pal(["#e7c052", "#d2a540", "#f4d672"]),
  green: pal(["#7fae41", "#69983a", "#96c24f"]),
  soil: pal(["#b98a58", "#a27447", "#8fbb4a"]),
};

const DAY = { wall: rgb("#fff0cf"), wall2: rgb("#dcc49a"), win: rgb("#6d8fb0"), door: rgb("#6d4a42") };
/** Kiểu nhà. top: mái sáng, mái tối, nóc */
export const ROOFS = {
  red: { top: pal(["#e2694f", "#b94a41", "#f39a78"]), ...DAY },
  blue: { top: pal(["#5f8fc4", "#466ea3", "#8fb8df"]), ...DAY },
  snow: { top: pal(["#f6fbff", "#c5d8ec", "#ffffff"]), wall: rgb("#8a5f4c"), wall2: rgb("#6d4a42"), win: rgb("#ffd976"), door: rgb("#ffd976") },
};

/* c: ký tự → màu, r: từng hàng điểm ảnh ("." là trống). Viền đậm được thêm tự động khi vẽ. */
export const SHAPES = {
  cactus: { c: { g: "#5d8f4a", G: "#83b257" }, r: ["..Gg...", "..Gg..G", "G.Gg..g", "G.Gg.Gg", "gGGgGg.", "..Gg...", "..Gg...", "..Gg..."] },
  palm: { c: { g: "#5f9546", G: "#8dbd55", t: "#9a6a42" }, r: ["..GG..GG..", ".GggGGggG.", "GggGggGggG", "g..Ggtg..g", "g..g.t.g..", ".....t....", "....tt....", "....t....."] },
  bones: { c: { b: "#f6e6c8", B: "#d8bd98" }, r: ["b.b.b.b....", "B.b.b.b.bb.", "bbbbbbbbbbb", "B.b.b.b.bb.", "b.b.b.b...."] },
  tent: { c: { a: "#f3e3bd", b: "#d1b384", r: "#d35a4a", k: "#5a3a3a" }, r: [".....a.....", "....aab....", "...araabb..", "..aarabbb..", ".aaraakbbb.", "aaaraakkbbb"] },
  igloo: { c: { a: "#f6fbff", b: "#cfe0f2", c: "#9dbbdb", k: "#2b4268" }, r: ["....aaaaa....", "..aaacaaaab..", ".aaaacaaabbb.", "acccccccccccb", "aaacaaacabbbb", "aaacakkkcabbb", "aaacakkkcabbb"] },
  barrel: { c: { a: "#b9814e", b: "#8f5c3b" }, r: ["aab", "bbb", "aab", "aab"] },
  lighthouse: { c: { r: "#e5533f", R: "#b83c36", w: "#ffffff", W: "#d5dbe6", y: "#ffe27a", k: "#4b5166" }, r: ["...r...", "..rrR..", ".yyyyy.", ".yyyyy.", "kkkkkkk", ".wwwWW.", ".wwwWW.", ".rrrRR.", ".rrrRR.", ".wwwWW.", ".wwwWW.", "rrrrRRR", "rrrrRRR", "wwwwWWW", "wwwwWWW"] },
  mill: { c: { a: "#c8694b", A: "#9d4d3f", w: "#fff4da", W: "#dcc9a3", k: "#7a5338" }, r: ["...aaA...", "..aaaAA..", ".aaaaaAA.", "..wwwWW..", "..wwwWW..", "..wwwWW..", ".wwwwWWW.", ".wwkkWWW.", ".wwkkWWW."] },
  fire: { c: { y: "#ffe27a", o: "#ff9c3e", r: "#d9542f", k: "#6b4536" }, r: ["..o..", ".oyo.", ".yyo.", "krork"] },
};
for (const s of Object.values(SHAPES)) s.c = Object.fromEntries(Object.entries(s.c).map(([k, v]) => [k, rgb(v)]));
