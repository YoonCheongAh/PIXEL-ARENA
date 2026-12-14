/* ─────────────────────────────────────────────
   Sky War: các bản đồ.
   Mỗi map gồm: địa hình va chạm (ground: đường gấp khúc dưới đáy,
   ceiling: đường gấp khúc trên trần nếu có, islands: elip), chỗ rơi vật phẩm,
   quỹ đạo mục tiêu ở phòng tập, bảng màu và thời tiết để vẽ.
   Toạ độ thế giới 1280×720.
───────────────────────────────────────────── */

export const MAPS = {
  hills: {
    id: "hills",
    name: "Đồi Xanh",
    desc: "Ban ngày, đồi cỏ và 3 đảo bay. Thoáng, dễ làm quen.",
    swatch: "linear-gradient(180deg,#3aa0ff 0%,#9fdcff 55%,#5cc85f 56%,#6b4a2e 100%)",
    ground: [
      [0, 650], [110, 612], [200, 540], [290, 600], [420, 662], [540, 622], [640, 672],
      [740, 622], [860, 662], [990, 600], [1080, 540], [1170, 612], [1280, 650],
    ],
    ceiling: null,
    islands: [
      { x: 330, y: 300, rx: 92, ry: 34 },
      { x: 950, y: 300, rx: 92, ry: 34 },
      { x: 640, y: 450, rx: 72, ry: 28 },
    ],
    itemSpots: [[640, 330], [420, 160], [860, 160], [210, 250], [1070, 250], [640, 90], [520, 470], [760, 470]],
    targets: null, // dùng quỹ đạo mặc định
    theme: {
      sky: [[0, "#2f8fff"], [0.5, "#7cc8ff"], [1, "#d8f1ff"]],
      sun: { x: 1050, y: 110, r: 46, color: "255,246,214", glow: 170 },
      far: [
        { color: "rgba(120,165,215,0.55)", base: 500, amp: 46, f1: 90, f2: 37 },
        { color: "rgba(86,150,120,0.55)", base: 560, amp: 30, f1: 70, f2: 23 },
      ],
      ground: ["#7a5a3a", "#3f2b1b"],
      rim: { color: "#4caf50", light: "#7ddc6a", width: 12, tufts: true },
      speckle: "rgba(40,25,10,0.35)",
      island: ["#8d6e52", "#4f3a28"],
      islandTop: "#5cc85f",
      islandTopDark: "#3f9a43",
      roots: "rgba(70,120,50,0.8)",
      clouds: { color: "255,255,255", shade: "205,225,245", alpha: 0.9, count: 8 },
      trail: "255,255,255",
      weather: { kind: "pollen", count: 28, color: "255,250,200" },
      tint: null,
    },
  },

  canyon: {
    id: "canyon",
    name: "Hẻm Núi Hoàng Hôn",
    desc: "Sa mạc lúc chiều tà, 2 vách núi cao, phiến đá bay ở giữa.",
    swatch: "linear-gradient(180deg,#3b1d5c 0%,#e0567a 40%,#f9a15a 62%,#c9753e 63%,#7a3f22 100%)",
    ground: [
      [0, 640], [80, 604], [150, 600], [175, 470], [300, 470], [325, 600], [460, 650], [560, 628],
      [640, 660], [720, 628], [820, 650], [955, 600], [980, 470], [1105, 470], [1130, 600], [1200, 604], [1280, 640],
    ],
    ceiling: null,
    islands: [
      { x: 640, y: 300, rx: 120, ry: 24 },
      { x: 410, y: 205, rx: 52, ry: 18 },
      { x: 870, y: 205, rx: 52, ry: 18 },
    ],
    itemSpots: [[640, 232], [640, 420], [240, 360], [1040, 360], [410, 120], [870, 120], [520, 540], [760, 540]],
    targets: [
      { cx: 640, cy: 135, ax: 330, ay: 25, f1: 0.35, f2: 0.7, ph: 0 },
      { cx: 520, cy: 420, ax: 110, ay: 50, f1: 0.5, f2: 0.33, ph: 2 },
      { cx: 800, cy: 420, ax: 110, ay: 50, f1: 0.42, f2: 0.6, ph: 4 },
    ],
    theme: {
      sky: [[0, "#2a1450"], [0.38, "#a83f7c"], [0.62, "#f07a5a"], [0.82, "#fbb168"], [1, "#ffe0a0"]],
      sun: { x: 640, y: 520, r: 70, color: "255,214,140", glow: 320 },
      far: [
        { color: "rgba(120,50,100,0.55)", base: 470, amp: 0, mesas: [[60, 170, 380], [420, 560, 420], [720, 900, 390], [1080, 1240, 400]] },
        { color: "rgba(160,70,70,0.6)", base: 540, amp: 0, mesas: [[0, 120, 500], [260, 380, 480], [560, 700, 510], [880, 1010, 485], [1160, 1280, 505]] },
      ],
      ground: ["#d08a4a", "#6e3a1e"],
      rim: { color: "#f2b26b", light: "#ffd59a", width: 6, tufts: false },
      strata: "rgba(110,50,20,0.28)",
      speckle: "rgba(90,40,15,0.3)",
      island: ["#c97a45", "#6b3620"],
      islandTop: "#e7a565",
      islandTopDark: "#b86a3a",
      roots: null,
      clouds: { color: "255,190,160", shade: "190,110,130", alpha: 0.75, count: 6 },
      trail: "255,230,210",
      weather: { kind: "dust", count: 60, color: "255,200,140" },
      tint: "rgba(255,120,60,0.08)",
    },
  },

  frost: {
    id: "frost",
    name: "Đỉnh Băng Đêm",
    desc: "Đêm tuyết rơi, có trần nhũ băng phía trên và 3 tảng băng trôi.",
    swatch: "linear-gradient(180deg,#9fe8ff 0%,#050b1f 10%,#14295a 60%,#e8f4ff 61%,#7c93b8 100%)",
    ground: [
      [0, 650], [90, 620], [180, 560], [260, 610], [360, 520], [450, 640], [560, 600], [640, 560],
      [720, 600], [830, 640], [920, 520], [1020, 610], [1100, 560], [1190, 620], [1280, 650],
    ],
    ceiling: [
      [0, 40], [160, 36], [210, 70], [240, 140], [270, 70], [380, 44], [470, 60], [500, 120], [530, 60],
      [640, 40], [750, 60], [780, 120], [810, 60], [900, 44], [1010, 70], [1040, 140], [1070, 70], [1120, 36], [1280, 40],
    ],
    islands: [
      { x: 640, y: 330, rx: 80, ry: 26 },
      { x: 300, y: 340, rx: 60, ry: 22 },
      { x: 980, y: 340, rx: 60, ry: 22 },
    ],
    itemSpots: [[640, 250], [640, 450], [170, 250], [1110, 250], [430, 200], [850, 200], [450, 440], [830, 440]],
    targets: [
      { cx: 640, cy: 210, ax: 300, ay: 40, f1: 0.35, f2: 0.7, ph: 0 },
      { cx: 450, cy: 450, ax: 90, ay: 40, f1: 0.5, f2: 0.33, ph: 2 },
      { cx: 830, cy: 450, ax: 90, ay: 40, f1: 0.42, f2: 0.6, ph: 4 },
    ],
    theme: {
      sky: [[0, "#040919"], [0.55, "#11234d"], [1, "#2b4c84"]],
      stars: 140,
      moon: { x: 1080, y: 210, r: 34 },
      aurora: true,
      far: [
        { color: "rgba(60,90,150,0.55)", base: 470, amp: 60, f1: 60, f2: 21, peaks: true },
        { color: "rgba(90,120,175,0.6)", base: 545, amp: 40, f1: 45, f2: 17, peaks: true },
      ],
      ground: ["#dce8f6", "#5d7398"],
      rim: { color: "#f4faff", light: "#ffffff", width: 14, tufts: false },
      speckle: "rgba(255,255,255,0.25)",
      island: ["#bfe6ff", "#5b86b8"],
      islandTop: "#f4faff",
      islandTopDark: "#cfe6f7",
      roots: null,
      ceilingFill: ["#1c2d55", "#8ec9f0"],
      clouds: { color: "150,170,210", shade: "70,90,140", alpha: 0.45, count: 5 },
      trail: "190,225,255",
      weather: { kind: "snow", count: 120, color: "255,255,255" },
      tint: "rgba(40,80,160,0.08)",
    },
  },
};

export const MAP_IDS = Object.keys(MAPS);
export const DEFAULT_MAP = "hills";

export function getMap(id) {
  return MAPS[id] ?? MAPS[DEFAULT_MAP];
}

/** "random" → chọn ngẫu nhiên (tránh lặp lại map của ván trước nếu được) */
export function resolveMap(choice, prev) {
  if (MAPS[choice]) return choice;
  const pool = MAP_IDS.filter(id => id !== prev);
  return pool[Math.floor(Math.random() * pool.length)] ?? DEFAULT_MAP;
}
