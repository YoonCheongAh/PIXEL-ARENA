/* Avatar mặc định của cả web: gương mặt pixel 16×16. Kiểu tóc và màu suy ra từ tên,
   nên mỗi người một khác mà máy nào cũng thấy giống nhau.
   Chỉ khai nửa trái, nửa phải là ảnh gương.
   o viền, h tóc, s da, e mắt, m miệng, t áo, b mũ */
const SHORT = [
  "........",
  ".....ooo",
  "...oohhh",
  "..ohhhhh",
  "..ohhhhh",
  "..ohhsss",
  "..ohssss",
  ".oossess",
  ".oossess",
  "..osssss",
  "..osssmm",
  "...ossss",
  "....ooss",
  "...ottss",
  "..ottttt",
  ".otttttt",
];
const swap = rows => SHORT.map((r, y) => rows[y] ?? r);
const STYLES = [
  SHORT,
  // tóc dài
  swap({ 5: ".ohhhhss", 6: ".ohhssss", 7: ".ohssess", 8: ".ohssess", 9: ".ohsssss", 10: ".ohsssmm", 11: ".ohhosss", 12: ".ohhooss", 13: "..oottss" }),
  // mũ lưỡi trai
  swap({ 2: "...oobbb", 3: "..obbbbb", 4: "..obbbbb", 5: ".ooooooo", 6: "..ohssss" }),
  // tóc dựng
  swap({ 0: "...o..o.", 1: "..oho.oh", 2: "..ohhohh", 3: "..ohhhhh" }),
];
const HAIR = ["#3a2d2a", "#7a4a35", "#d98a2b", "#e8c860", "#4a5170"];
const SKIN = ["#f7d0ab", "#f2c49b", "#c98a5e", "#96603f"];
const CLOTH = ["#fc683b", "#2cc5f6", "#b6d53c", "#ffbd20", "#b06bff", "#ff7fb0"];
const BACK = ["#8bd3e6", "#ffe39a", "#c9e88a", "#d9c2ff", "#ffc2ad"];

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  h ^= h >>> 15; // trộn bit cao xuống để các lựa chọn không đi theo cặp
  return Math.imul(h, 2246822519) >>> 8;
}

export default function PixelFace({ name = "" }) {
  const h = hash(name);
  const pick = (list, salt) => list[hash(`${h}${salt}`) % list.length];
  const cloth = pick(CLOTH, "c");
  const colors = { o: "#2a2f42", h: pick(HAIR, "h"), s: pick(SKIN, "s"), e: "#2a2f42", m: "#b4513f", t: cloth, b: cloth };
  const runs = [];
  pick(STYLES, "k").forEach((half, y) => {
    const row = half + [...half].reverse().join("");
    for (let x = 0, x0 = 0; x < 16; x = x0) {
      while (x0 < 16 && row[x0] === row[x]) x0++;
      if (colors[row[x]]) runs.push(<rect key={`${x}-${y}`} x={x} y={y} width={x0 - x} height="1" fill={colors[row[x]]} />);
    }
  });
  return (
    <svg viewBox="0 0 16 16" width="100%" height="100%" shapeRendering="crispEdges" style={{ display: "block" }} role="img" aria-label={name || "avatar"}>
      <rect width="16" height="16" fill={pick(BACK, "b")} />
      {runs}
    </svg>
  );
}
