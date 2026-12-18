/* ─────────────────────────────────────────────
   Sky War: phát lại chậm pha hạ cuối ván.
   Mỗi máy tự ghi những gì nó vừa vẽ trong vài giây gần nhất rồi chiếu lại, không qua mạng.
   Thời gian tính bằng giây theo đồng hồ của trình duyệt (performance.now).
───────────────────────────────────────────── */
import {
  W, H, drawMap, drawClouds, drawWeather, drawZone, drawItem, drawShadow, drawTrail, drawBullet, drawMissile,
  drawPlane, drawPlaneLabel, drawParticles, drawEmote,
} from "./skyWarEngine";

const LEAD = 1.5;         // chiếu từ chừng này trước lúc nổ
const SLOW_FROM = 0.4;    // còn chừng này thì chuyển sang quay thật chậm
const TAIL = 0.45;        // chiếu thêm sau lúc nổ
const RATE = 0.8, SLOW_RATE = 0.3;
const FAST_PART = (LEAD - SLOW_FROM) / RATE;
const SLOW_PART = (SLOW_FROM + TAIL) / SLOW_RATE;
/** Cả đoạn chiếu dài bao lâu (giây), tính từ lúc nổ: chờ ghi nốt phần đuôi rồi mới chiếu */
export const REPLAY_WAIT = 0.6;
export const REPLAY_TOTAL = REPLAY_WAIT + FAST_PART + SLOW_PART;

const STEP = 1 / 70;      // màn hình tần số cao thì ghi tối đa khoảng 60 khung/giây
const MIN_FRAMES = 15;    // tab bị ẩn nên ghi quá thưa → thôi không chiếu
const MAX_PARTS = 220;
const ZOOM = 1.8;
const GHOST = 0.45;       // máy bay tàng hình hiện mờ trong đoạn phát lại

export const makeReplay = () => ({ frames: [], death: null, clip: null, bulletId: 0 });

const lerp = (a, b, k) => a + (b - a) * k;
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const ease = k => k * k * (3 - 2 * k);

/** view: { planes: [{ key, p, col, name, isMe, team, alpha }], bullets: [{ b, col }], parts, zone, items, now } */
export function record(r, t, view) {
  const { frames, clip } = r;
  if (clip ? t > clip.kill + TAIL + 0.1 : frames.length && t - frames[frames.length - 1].t < STEP) return;
  while (frames.length && frames[0].t < t - LEAD - REPLAY_WAIT - 1) frames.shift();
  frames.push({
    t, now: view.now, zone: view.zone, items: view.items, parts: view.parts.slice(-MAX_PARTS).map(p => ({ ...p })),
    planes: view.planes.map(({ p, ...rest }) => ({
      ...rest, x: p.x, y: p.y, a: p.a, hp: p.hp, maxHp: p.maxHp, sh: p.sh, flash: p.flash, em: p.em, trail: p.trail?.slice(),
    })),
    bullets: view.bullets.map(({ b, col }) => ({ key: b.rid ??= ++r.bulletId, x: b.x, y: b.y, a: b.a, m: b.m, life: b.life, col })),
  });
}

export function markDeath(r, t, x, y) { if (!r.clip) r.death = { t, x, y }; }

/** Ván vừa chốt: có pha hạ vừa xảy ra thì chuẩn bị chiếu. Trả về có chiếu hay không */
export function startReplay(r, t) {
  const d = r.death;
  if (!d || t - d.t > 1.5 || r.frames.filter(f => f.t > d.t - LEAD).length < MIN_FRAMES) return false;
  r.clip = { kill: d.t, x: d.x, y: d.y, begin: Math.max(t, d.t + REPLAY_WAIT), boomed: false };
  return true;
}

/** "wait" = sắp chiếu, "play" = đang chiếu, null = không có hoặc đã xong. hold = chiếu xong thì đứng ở khung cuối */
export function replayState(r, t, hold = false) {
  if (!r.clip) return null;
  if (t < r.clip.begin) return "wait";
  return hold || t < r.clip.begin + FAST_PART + SLOW_PART ? "play" : null;
}

/** Trộn hai khung liền nhau để quay chậm vẫn mượt */
function frameAt(frames, t) {
  let i = frames.findIndex(f => f.t > t);
  if (i < 0) i = frames.length - 1;
  const b = frames[i], a = frames[Math.max(0, i - 1)];
  const k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
  const blend = (from, to) => {
    const next = new Map(to.map(o => [o.key, o]));
    return from.map(o => {
      const n = next.get(o.key);
      return n ? { ...o, x: lerp(o.x, n.x, k), y: lerp(o.y, n.y, k), a: turn(o.a, n.a, k) } : o;
    });
  };
  return { ...a, planes: blend(a.planes, b.planes), bullets: blend(a.bullets, b.bullets) };
}

/** Vẽ một khung phát lại. onBoom gọi một lần đúng lúc nổ */
export function drawReplay(g, r, map, tnow, calm, onBoom) {
  const c = r.clip;
  const gone = Math.min(tnow - c.begin, FAST_PART + SLOW_PART);
  const t = c.kill - LEAD + (gone < FAST_PART ? gone * RATE : LEAD - SLOW_FROM + (gone - FAST_PART) * SLOW_RATE);
  if (t >= c.kill && !c.boomed) { c.boomed = true; onBoom(); }
  const f = frameAt(r.frames, t);

  // máy quay tiến lại gần chỗ nổ, không ra ngoài mép bản đồ
  const z = calm ? 1 : lerp(1, ZOOM, ease(Math.min(1, gone / FAST_PART)));
  const cx = Math.max(W / 2 / z, Math.min(W - W / 2 / z, c.x));
  const cy = Math.max(H / 2 / z, Math.min(H - H / 2 / z, c.y));
  g.save();
  g.translate(W / 2, H / 2);
  g.scale(z, z);
  g.translate(-cx, -cy);
  drawMap(g, map, t, calm);
  drawClouds(g, map, t);
  drawZone(g, f.zone, t, calm);
  const alpha = p => Math.max(GHOST, p.alpha);
  for (const p of f.planes) drawShadow(g, p, p.col, alpha(p));
  for (const it of f.items) drawItem(g, it, t, f.now);
  for (const p of f.planes) drawTrail(g, p, map.theme.trail);
  for (const b of f.bullets) if (b.m) drawMissile(g, b); else drawBullet(g, b, b.col);
  for (const p of f.planes) drawPlane(g, p, p.col, t, alpha(p));
  drawParticles(g, f.parts);
  drawWeather(g, map, t, calm);
  for (const p of f.planes) {
    drawPlaneLabel(g, p, p.name, p.col, p.isMe, p.team);
    drawEmote(g, p, f.now);
  }
  g.restore();
  // hai dải đen kiểu phim
  g.fillStyle = "#12142a";
  g.fillRect(0, 0, W, 44);
  g.fillRect(0, H - 44, W, 44);
}
