import { useEffect, useRef } from "react";
import { mapLayer } from "./skyWarEngine";
import { getMap } from "./skyWarMaps";
import { loadSprites } from "./skyWarSprites";

// dựng một bản đồ mất vài trăm mili giây → làm lần lượt, có nghỉ ở giữa để giao diện không khựng
let queue = Promise.resolve();
const inTurn = job => { queue = queue.then(() => new Promise(done => setTimeout(done, 30))).then(job).catch(() => {}); };

/** Ảnh thu nhỏ vẽ từ chính bản đồ. Nhiều id → chia thành các dải dọc. */
export function MapArt({ ids, className }) {
  const ref = useRef(null);
  const key = ids.join(",");
  useEffect(() => {
    let off = false;
    loadSprites().then(() => {
      const c = ref.current;
      if (off || !c) return;
      const g = c.getContext("2d");
      const list = key.split(",");
      const w = c.width / list.length;
      list.forEach((id, i) => inTurn(() => {
        if (!off) g.drawImage(mapLayer(getMap(id)).canvas, i * w, 0, w, c.height, i * w, 0, w, c.height);
      }));
    }).catch(() => {});
    return () => { off = true; };
  }, [key]);
  return <canvas ref={ref} width={640} height={360} className={className} aria-hidden="true" />;
}

/** Icon vẽ bằng lưới ký tự, mỗi ký tự là một ô vuông */
export function BitIcon({ rows, colors, size }) {
  return (
    <svg width={rows[0].length * size} height={rows.length * size} viewBox={`0 0 ${rows[0].length} ${rows.length}`}
      shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((ch, x) => (
        colors[ch] ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={colors[ch]} /> : null
      )))}
    </svg>
  );
}

const TROPHY = [
  "...oooooooo...",
  ".oooywyyydooo.",
  "oyyoywyyydoyyo",
  "oy.oywyyydo.yo",
  "oyooywyyydooyo",
  ".oyoywyyydoyo.",
  "..ooywyyydoo..",
  "....oyyydo....",
  ".....oydo.....",
  ".....oydo.....",
  "....oyyydo....",
  "...oobbbboo...",
  "...obbbbbbo...",
  "...oooooooo...",
];
export function TrophyIcon() {
  return <BitIcon rows={TROPHY} size={5} colors={{ o: "#2a2f42", y: "#ffbd20", w: "#fff3c4", d: "#e2a106", b: "#b47253" }} />;
}

// Đầu phi công: mũ da và áo theo màu máy bay (c, d, l), kính, khăn trắng
const PILOT = [
  ".................",
  ".....ooooooo.....",
  "....occccccco....",
  "...occlccccddo...",
  "..occlccccccddo..",
  "..obbbbbbbbbbbo..",
  "..oyyyyyoyyyyyo..",
  "..oywggyoywggyo..",
  "..oygggyoygggyo..",
  "..oyyyyyoyyyyyo..",
  "..ocosssssssoco..",
  "..ocosssksssoco..",
  "..ocosskkkssoco..",
  "..odoosssssoodo..",
  "...owwwwwwwwwo...",
  "..oddwwwwwwwddo..",
  ".odccccwwwccccdo.",
];
/** Avatar mặc định trong Sky War. look = màu máy bay { body, dark, light } */
export function PilotIcon({ look }) {
  return <BitIcon rows={PILOT} size={2} colors={{
    o: "#2a2f42", c: look.body, d: look.dark, l: look.light, b: "#7a4a35", y: "#dce1e7", g: "#3f6f9e", w: "#ffffff", s: "#f2c49b", k: "#b47253",
  }} />;
}

const CROWN = [
  "o...ooo...o",
  "yo.oyyyo.oy",
  "yyoywyyyoyy",
  "yywyyyyyyyy",
  "yyyyryyryyy",
  "ddddddddddd",
];
/** Dấu chủ phòng */
export function CrownIcon() {
  return <BitIcon rows={CROWN} size={2} colors={{ y: "#ffbd20", w: "#fff3c4", d: "#e2a106", r: "#de4b1e" }} />;
}

const YOU = ["y......", "yyy....", "yyyyy..", "yyyyyyy", "yyyyy..", "yyy....", "y......"];
/** Dấu "đây là bạn" */
export function YouIcon() {
  return <BitIcon rows={YOU} size={2} colors={{ y: "#ffbd20" }} />;
}

const SPEAKER = [
  "....#......",
  "...##...#..",
  "..###.#..#.",
  "#####..#.#.",
  "#####..#.#.",
  "#####..#.#.",
  "..###.#..#.",
  "...##...#..",
  "....#......",
];
const SPEAKER_OFF = [
  "....#......",
  "...##......",
  "..###.#...#",
  "#####..#.#.",
  "#####...#..",
  "#####..#.#.",
  "..###.#...#",
  "...##......",
  "....#......",
];
/** Nốt nhạc kèm vạch âm lượng 0..3 */
const NOTE = [
  "....####......",
  "....####......",
  "....#..#......",
  "....#..#.....c",
  "....#..#.....c",
  "....#..#...b.c",
  ".####.##...b.c",
  ".####.##.a.b.c",
  "..##...#.a.b.c",
];
export function NoteIcon({ level }) {
  const on = n => (level >= n ? "currentColor" : "rgba(255,255,255,.22)");
  return <BitIcon rows={NOTE} size={2} colors={{ "#": level ? "currentColor" : "rgba(255,255,255,.4)", a: on(1), b: on(2), c: on(3) }} />;
}

export function SpeakerIcon({ muted }) {
  return <BitIcon rows={muted ? SPEAKER_OFF : SPEAKER} size={2} colors={{ "#": "currentColor" }} />;
}

const RESTART = [
  "...#####..#",
  "..#.....#.#",
  ".#.......##",
  "#......####",
  "#..........",
  "#..........",
  "#.........#",
  ".#.......#.",
  "..#.....#..",
  "...#####...",
];
export function RestartIcon() {
  return <BitIcon rows={RESTART} size={5} colors={{ "#": "#ffbd20" }} />;
}
