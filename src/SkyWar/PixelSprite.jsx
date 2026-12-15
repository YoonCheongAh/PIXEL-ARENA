import { SHEETS, SHIP_FIT } from "./skyWarSprites";

/** Một ô sprite hiển thị bằng CSS. sheet: "ship" (32px) | "tile" (16px). Chỉ để trang trí. */
export default function PixelSprite({ sheet = "tile", i, scale = 2, className = "", style }) {
  const { url, cols, rows, size } = SHEETS[sheet];
  const s = size * scale;
  return (
    <span aria-hidden="true" className={`px-sprite ${className}`} style={{
      display: "inline-block", flex: "none", width: s, height: s, imageRendering: "pixelated",
      backgroundImage: `url(${url})`, backgroundRepeat: "no-repeat",
      backgroundSize: `${cols * s}px ${rows * s}px`,
      backgroundPosition: `${-(i % cols) * s}px ${-Math.floor(i / cols) * s}px`,
      ...(sheet === "ship" ? { scale: SHIP_FIT[i % 12] } : null),
      ...style,
    }} />
  );
}
