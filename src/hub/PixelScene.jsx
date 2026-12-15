import { useLayoutEffect, useRef } from "react";
import { paintScene } from "./hubScenes";

/** Tranh pixel trang trí của trang chủ: ảnh bìa game (112×56) hoặc dải cảnh "hero" (348×84) */
export default function PixelScene({ id, w = 112, h = 56, className }) {
  const ref = useRef(null);
  useLayoutEffect(() => { paintScene(ref.current, id); }, [id]);
  return <canvas ref={ref} width={w} height={h} className={className} aria-hidden="true" />;
}
