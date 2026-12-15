import sheet from "./assets/cards.png";

/* Bộ bài "Playing Cards Pack" của Kenney (CC0), ghép lại: cột 3→2, hàng ♠♣♦♥, hàng cuối là mặt sau.
   Ký hiệu chất dưới con số ở góc trái là vẽ thêm, để xếp chồng bài vẫn biết chất. */
const STYLE = {
  display: "block", flex: "none", aspectRatio: "42 / 60", imageRendering: "pixelated",
  backgroundImage: `url("${sheet}")`, backgroundSize: "1300% 500%",
};

/** c = số lá (xem tienLenRules.js), null → mặt sau. Cỡ bài lấy theo width của className/style */
export default function PlayCard({ c = null, className = "", style }) {
  const x = c === null ? 0 : c >> 2, y = c === null ? 4 : c & 3;
  return <span aria-hidden="true" className={className} style={{ ...STYLE, backgroundPosition: `${x / 12 * 100}% ${y / 4 * 100}%`, ...style }} />;
}
