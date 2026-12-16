import { ITEM_TYPES } from "./skyWarEngine";
import PixelSprite from "./PixelSprite";
import { BitIcon } from "./SkyWarArt";

/** Hình vật phẩm: có sẵn trong bộ sprite (tile) hoặc tự vẽ (rows) */
export default function ItemIcon({ type, scale = 1.5 }) {
  const it = ITEM_TYPES[type];
  return it.rows ? <BitIcon rows={it.rows} colors={it.colors} size={scale} /> : <PixelSprite i={it.tile} scale={scale} />;
}
