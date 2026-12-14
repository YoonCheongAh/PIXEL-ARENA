/* ─────────────────────────────────────────────
   Tiện ích UI dùng chung cho các game
───────────────────────────────────────────── */
import { useLayoutEffect } from "react";

/** Tải font ngay khi chunk game được nạp (thay cho @import nằm trong CSS
 *  chèn sau khi render — vốn làm chữ hiện muộn và nhảy layout). */
export function loadFonts(href) {
  if (typeof document === "undefined") return;
  if (document.querySelector(`link[data-game-font="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.gameFont = href;
  document.head.appendChild(link);
}

/** Chèn CSS của game TRƯỚC lần vẽ đầu tiên (useLayoutEffect) và gỡ khi rời
 *  game — các game dùng chung tên class (.card, .btn…) nên không để chồng nhau. */
export function useGameStyles(id, css) {
  useLayoutEffect(() => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      el.textContent = css;
      document.head.appendChild(el);
    }
    return () => el.remove();
  }, [id, css]);
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Enter để gửi, nhưng bỏ qua khi bộ gõ (IME, vd. tiếng Việt trên mobile)
 *  đang ghép chữ — Enter lúc đó chỉ để chốt chữ, không phải để gửi. */
export function isSubmitEnter(e) {
  if (e.key !== "Enter") return false;
  e.preventDefault();
  return !(e.nativeEvent?.isComposing || e.keyCode === 229);
}

/** Giả-ngẫu nhiên ổn định theo index: cùng kết quả ở mọi lần render
 *  (Math.random trong render làm confetti nhảy chỗ mỗi lần re-render). */
export function seeded(i, salt = 1) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
