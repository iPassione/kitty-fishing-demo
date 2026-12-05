// @ts-check
/**
 * GEM-26：世界蛇（挪威森林猫巨蛇 / jormungandr）全套视觉演出模块
 * 涵盖：
 * 1. 钓鱼时（咬钩 / 遛鱼）：冰洞周围露出弯曲蛇身，随遛鱼进度一圈圈收紧盘绕。
 * 2. 钓起时（2.6 秒全屏演出 → 结算卡）：身体沿屏幕四边绕一整圈、首尾相接咬住自己尾巴，
 *    并带“托尔抬猫只抬起一只爪子”彩蛋。
 * 3. 生态缸里：身体沿缸四边绕一圈，右下角露出猫头（jormungandr_head.png）慢慢打哈欠、
 *    偶尔眨眼、支持摸猫头被撸与喂食张嘴；普通鱼在它怀里缩小一圈的水域中游动。
 * 4. 图鉴详情页：整页北欧极光氛围 + 卡片外框极光蛇鳞环 + 舞台画框内身体绕一圈、猫头在一角。
 */
import {
  getCatfishImage,
  getJormungandrHeadImage,
  getJormungandrPartImage,
  preloadJormungandrParts,
} from './assetLoader.js?v=e72585b2';
import { createOffscreenCanvas, drawGoldenSparkles } from './catfishDraw.js?v=e72585b2';

export const JORMUNGANDR_ID = 'jormungandr';
/** 世界蛇钓起全屏演出总时长（秒，2.5~3s），之后切入结算卡 */
export const JORMUNGANDR_CUTSCENE_DURATION = 2.8;

const INK = '#5c4636';
const GOLD_INK = '#7a4e16';

/** jormungandr_head.png（原图朝右微仰）的归一化脸部锚点 */
const HEAD_ANCHORS = Object.freeze({
  eyes: [
    { x: 0.618, y: 0.402, r: 0.052 },
    { x: 0.742, y: 0.396, r: 0.036 },
  ],
  mouth: { x: 0.728, y: 0.495 },
  cheek: { x: 0.595, y: 0.505 },
});

/** @type {HTMLCanvasElement | null | undefined} */
let goldenHeadCache;
/** @type {HTMLImageElement | null} */
let goldenHeadSource = null;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function getPalette(golden) {
  if (golden) {
    return {
      ink: GOLD_INK,
      bodyDark: '#8c5812',
      bodyMid: '#c88c24',
      bodyLight: '#f4c85a',
      ridgeGlow: 'rgba(255, 245, 184, 0.46)',
      belly: '#fff2c4',
      scaleFillA: 'rgba(154, 98, 20, 0.32)',
      scaleFillB: 'rgba(255, 234, 148, 0.34)',
      scaleEdge: 'rgba(116, 72, 18, 0.38)',
      shimmerA: 'rgba(255, 246, 186, 0.72)',
      shimmerB: 'rgba(255, 214, 102, 0.62)',
      finBase: '#e4a632',
      finMid: '#ffdf7e',
      finTip: '#fff8d4',
      eyelid: '#dfae4b',
      furBase: '#e8b954',
      furLight: '#fff3cc',
      pawFur: '#ecc264',
    };
  }
  return {
    ink: INK,
    bodyDark: '#264950',
    bodyMid: '#447676',
    bodyLight: '#77b3a7',
    ridgeGlow: 'rgba(182, 242, 224, 0.36)',
    belly: '#ede1c8',
    scaleFillA: 'rgba(30, 62, 70, 0.34)',
    scaleFillB: 'rgba(132, 208, 192, 0.28)',
    scaleEdge: 'rgba(58, 44, 34, 0.34)',
    shimmerA: 'rgba(154, 238, 208, 0.64)',
    shimmerB: 'rgba(212, 168, 246, 0.58)',
    finBase: '#5c9f97',
    finMid: '#98dfc7',
    finTip: '#d6b2f2',
    eyelid: '#738d8c',
    furBase: '#638086',
    furLight: '#efe3cd',
    pawFur: '#879da0',
  };
}

/** 离屏缓存金色版猫头贴图，避免每帧重建 */
function getGoldenHeadSprite(img) {
  if (goldenHeadSource === img && goldenHeadCache !== undefined) return goldenHeadCache;
  goldenHeadSource = img;
  const raw = /** @type {any} */ (img);
  const sw = raw.naturalWidth || raw.width || 0;
  const sh = raw.naturalHeight || raw.height || 0;
  if (sw <= 0 || sh <= 0) {
    goldenHeadCache = null;
    return null;
  }
  const box = 160;
  const off = createOffscreenCanvas(box, box);
  if (!off) {
    goldenHeadCache = null;
    return null;
  }
  const octx = off.getContext('2d');
  if (!octx) {
    goldenHeadCache = null;
    return null;
  }
  octx.clearRect(0, 0, box, box);
  octx.drawImage(img, 0, 0, box, box);
  octx.globalCompositeOperation = 'source-atop';
  const grad = octx.createLinearGradient(0, 0, box, box);
  grad.addColorStop(0, 'rgba(255, 234, 134, 0.5)');
  grad.addColorStop(0.55, 'rgba(255, 198, 68, 0.42)');
  grad.addColorStop(1, 'rgba(222, 150, 26, 0.48)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, box, box);
  octx.globalCompositeOperation = 'source-over';
  goldenHeadCache = off;
  return off;
}

/** @type {Map<string, { src: any, canvas: HTMLCanvasElement | null }>} */
const goldenPartCache = new Map();

/**
 * 获取世界蛇模块化部件贴图（普通版直接返回原图；金色版使用离屏缓存叠加暖金光泽）
 * @param {'body_straight'|'body_corner'|'body_tail'|'body_arc_ice'|'head_bite'|'paw_raised'|'ring_arc_large'|'ring_head_bite_large'} partName
 * @param {boolean} [golden]
 */
function resolveJormPartSprite(partName, golden = false) {
  const img = getJormungandrPartImage(partName);
  if (!img) return null;
  const raw = /** @type {any} */ (img);
  const sw = raw.naturalWidth || raw.width || 0;
  const sh = raw.naturalHeight || raw.height || 0;
  if (sw <= 0 || sh <= 0) return null;
  if (!golden) return img;
  const cached = goldenPartCache.get(partName);
  if (cached && cached.src === img) return cached.canvas || img;
  const scale = Math.min(1, 512 / Math.max(sw, sh));
  const cw = Math.max(1, Math.round(sw * scale));
  const ch = Math.max(1, Math.round(sh * scale));
  const off = createOffscreenCanvas(cw, ch);
  if (!off) {
    goldenPartCache.set(partName, { src: img, canvas: null });
    return img;
  }
  const octx = off.getContext('2d');
  if (!octx) {
    goldenPartCache.set(partName, { src: img, canvas: null });
    return img;
  }
  octx.clearRect(0, 0, cw, ch);
  octx.drawImage(img, 0, 0, cw, ch);
  octx.globalCompositeOperation = 'source-atop';
  const grad = octx.createLinearGradient(0, 0, cw, ch);
  grad.addColorStop(0, 'rgba(255, 234, 134, 0.5)');
  grad.addColorStop(0.55, 'rgba(255, 198, 68, 0.42)');
  grad.addColorStop(1, 'rgba(222, 150, 26, 0.48)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, cw, ch);
  octx.globalCompositeOperation = 'source-over';
  goldenPartCache.set(partName, { src: img, canvas: off });
  return off;
}

/** 沿中心线 (x0, y0) 按角度 angle 无缝平铺 body_straight（源图 256×96，实体中心线在 y=59，实体粗细 44px） */
function drawTiledStraightEdge(ctx, straightImg, x0, y0, length, k, angle) {
  if (length <= 0.5 || k <= 0.01) return;
  const raw = /** @type {any} */ (straightImg);
  const imgW = raw.naturalWidth || raw.width || 256;
  const imgH = raw.naturalHeight || raw.height || 96;
  const tileLen = imgW * k;
  const drawH = imgH * k;
  const centerY = 59 * k;
  ctx.save();
  ctx.translate(x0, y0);
  if (angle) ctx.rotate(angle);
  let pos = 0;
  while (pos < length - 0.25) {
    const rem = length - pos;
    const drawLen = Math.min(tileLen, rem);
    const srcW = Math.max(1, imgW * (drawLen / tileLen));
    ctx.drawImage(straightImg, 0, 0, srcW, imgH, pos - 0.5, -centerY, drawLen + 1.0, drawH);
    pos += drawLen;
  }
  ctx.restore();
}

/** 绘制以中心线交点 (cx, cy) 为锚点的 90° 环形转角（源图 192×192：左进 y=103.5，下出 x=87.5，背鳍朝外、浅腹朝内） */
function drawRotatedCornerAtCenterline(ctx, cornerImg, cx, cy, k, rotation) {
  const size = 192 * k;
  ctx.save();
  ctx.translate(cx, cy);
  if (rotation) ctx.rotate(rotation);
  ctx.drawImage(cornerImg, -87.5 * k, -103.5 * k, size, size);
  ctx.restore();
}

/**
 * 方案 A：用 DS-18 模块化蛇身部件（body_straight + body_corner + head_bite）按精确像素中心线拼出贴边绕圈
 * - 源图实体蛇身粗细 = 44px（缩放系数 k = bodyPx / 44），直段、转角与咬尾头严格同比例（猫头约为蛇身 3 倍）
 * - 背鳍全程朝外、奶油腹全程朝内，所有接口对齐到 0px 误差、无方头断口
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} centerRect 蛇身中心线矩形
 * @param {number} bodyPx 期望的可见鳞片蛇身粗细（像素，约等于猫头高度的 1/3）
 * @param {{ golden?: boolean, headBiteTopLeft?: boolean, time?: number }} [opts]
 * @returns {boolean} 部件已就绪并完成绘制返回 true；分包尚未就绪返回 false（调用方回退程序绘制）
 */
export function drawJormungandrTiledLoop(ctx, centerRect, bodyPx, opts = {}) {
  const golden = Boolean(opts.golden);
  const straightImg = resolveJormPartSprite('body_straight', golden);
  const cornerImg = resolveJormPartSprite('body_corner', golden);
  const headBiteImg = opts.headBiteTopLeft ? resolveJormPartSprite('head_bite', golden) : null;
  if (!straightImg || !cornerImg || (opts.headBiteTopLeft && !headBiteImg)) {
    return false;
  }

  const L = centerRect.x;
  const T = centerRect.y;
  const R = centerRect.x + centerRect.w;
  const B = centerRect.y + centerRect.h;
  // 保证左右/上下两端圆角不互相重叠，同时直段与转角共享同一个 k
  const maxK = Math.min(centerRect.w / 184, centerRect.h / 184);
  const k = Math.max(0.16, Math.min(bodyPx / 44, maxK));
  const trim = 88 * k;

  const sideLen = Math.max(0, B - T - trim * 2);
  const bottomLen = Math.max(0, R - L - trim * 2);

  // 图鉴画框模式（headBiteTopLeft）：左上角放 head_bite.png（384×256），嘴在 (64,136)，右颈中心线在 (384,136)
  const headDrawX = L - 64 * k;
  const headDrawY = T - 136 * k;
  const headDrawW = 384 * k;
  const headDrawH = 256 * k;
  const topStartX = opts.headBiteTopLeft ? Math.min(R - trim, L + 318 * k) : L + trim;
  const topLen = Math.max(0, R - trim - topStartX);

  ctx.save();
  // 1. 四条直边（顺时针：顶→右→底→左，背鳍朝外、浅腹朝内）
  drawTiledStraightEdge(ctx, straightImg, topStartX, T, topLen, k, 0);
  drawTiledStraightEdge(ctx, straightImg, R, T + trim, sideLen, k, Math.PI * 0.5);
  drawTiledStraightEdge(ctx, straightImg, R - trim, B, bottomLen, k, Math.PI);
  if (opts.headBiteTopLeft) {
    // 左侧直段向上延伸直入猫嘴（y = T + 4*k），被 head_bite 咬住无方头
    const leftExtLen = Math.max(0, B - trim - (T + 4 * k));
    drawTiledStraightEdge(ctx, straightImg, L, B - trim, leftExtLen, k, -Math.PI * 0.5);
  } else {
    drawTiledStraightEdge(ctx, straightImg, L, B - trim, sideLen, k, -Math.PI * 0.5);
  }

  // 2. 环形转角（原图左进下出：右上 0° / 右下 +90° / 左下 180° / 左上 -90°）
  drawRotatedCornerAtCenterline(ctx, cornerImg, R, T, k, 0);
  drawRotatedCornerAtCenterline(ctx, cornerImg, R, B, k, Math.PI * 0.5);
  drawRotatedCornerAtCenterline(ctx, cornerImg, L, B, k, Math.PI);
  if (opts.headBiteTopLeft && headBiteImg) {
    const breathY = Math.sin((opts.time || 0) * 1.9) * 1.0;
    ctx.drawImage(headBiteImg, headDrawX, headDrawY + breathY, headDrawW, headDrawH);
  } else {
    drawRotatedCornerAtCenterline(ctx, cornerImg, L, T, k, -Math.PI * 0.5);
  }
  ctx.restore();
  return true;
}

// ============================================================================
// 1. 圆角矩形闭合周长均匀采样器（用于绕屏、绕缸、绕图鉴框）
// ============================================================================

/**
 * 构建圆角矩形闭合周长描述（顺时针：顶边右行 → 右上圆角 → 右边下行 → 右下圆角 → 底边左行 → 左下圆角 → 左边上行 → 左上圆角）
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {number} radius
 */
export function createRoundedRectPathInfo(rect, radius) {
  const x = rect.x;
  const y = rect.y;
  const w = Math.max(2, rect.w);
  const h = Math.max(2, rect.h);
  const r = Math.max(1, Math.min(radius, w * 0.46, h * 0.46));
  const topLen = Math.max(0, w - r * 2);
  const sideLen = Math.max(0, h - r * 2);
  const arcLen = Math.PI * 0.5 * r;
  const segs = [
    { kind: 'line', len: topLen, x0: x + r, y0: y, x1: x + w - r, y1: y },
    { kind: 'arc', len: arcLen, cx: x + w - r, cy: y + r, r, a0: -Math.PI * 0.5, a1: 0 },
    { kind: 'line', len: sideLen, x0: x + w, y0: y + r, x1: x + w, y1: y + h - r },
    { kind: 'arc', len: arcLen, cx: x + w - r, cy: y + h - r, r, a0: 0, a1: Math.PI * 0.5 },
    { kind: 'line', len: topLen, x0: x + w - r, y0: y + h, x1: x + r, y1: y + h },
    { kind: 'arc', len: arcLen, cx: x + r, cy: y + h - r, r, a0: Math.PI * 0.5, a1: Math.PI },
    { kind: 'line', len: sideLen, x0: x, y0: y + h - r, x1: x, y1: y + r },
    { kind: 'arc', len: arcLen, cx: x + r, cy: y + r, r, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  let total = 0;
  for (let i = 0; i < segs.length; i++) total += segs[i].len;
  return { x, y, w, h, r, segs, total: Math.max(1, total) };
}

/**
 * 按归一化弧长 u ∈ [0, 1] 采样圆角矩形周长上的点、顺时针切线与外法线
 * @param {ReturnType<typeof createRoundedRectPathInfo>} info
 * @param {number} u
 * @returns {{ x: number, y: number, tx: number, ty: number, nx: number, ny: number }}
 */
export function sampleRoundedRectAt(info, u) {
  const norm = ((u % 1) + 1) % 1;
  let dist = norm * info.total;
  for (let i = 0; i < info.segs.length; i++) {
    const s = info.segs[i];
    if (dist <= s.len || i === info.segs.length - 1) {
      const t = s.len > 1e-6 ? clamp(dist / s.len, 0, 1) : 0;
      if (s.kind === 'line') {
        const dx = s.x1 - s.x0;
        const dy = s.y1 - s.y0;
        const d = Math.hypot(dx, dy) || 1;
        const tx = dx / d;
        const ty = dy / d;
        return { x: s.x0 + dx * t, y: s.y0 + dy * t, tx, ty, nx: ty, ny: -tx };
      }
      const ang = s.a0 + (s.a1 - s.a0) * t;
      const nx = Math.cos(ang);
      const ny = Math.sin(ang);
      return {
        x: s.cx + nx * s.r,
        y: s.cy + ny * s.r,
        tx: -ny,
        ty: nx,
        nx,
        ny,
      };
    }
    dist -= s.len;
  }
  return { x: info.x + info.r, y: info.y, tx: 1, ty: 0, nx: 0, ny: -1 };
}

/**
 * 沿着一组带切线与外法线的采样点绘制水粉绘本风世界蛇蛇身：
 * 柔和阴影 + 连续优雅波浪极光羽鳍 + 立体圆柱渐层躯干 + 错落桃形彩铅叠鳞 + 暖棕描边
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x: number, y: number, tx: number, ty: number, nx: number, ny: number, halfW: number, u: number }>} spine
 * @param {{ time: number, golden?: boolean, finSide?: number, finStep?: number, scaleSpacing?: number, drawTail?: boolean, lowPower?: boolean, openEnds?: boolean }} opts
 */
function drawSerpentRibbon(ctx, spine, opts) {
  if (!spine || spine.length < 2) return;
  const pal = getPalette(Boolean(opts.golden));
  const time = opts.time || 0;
  const finSide = opts.finSide ?? 1;
  const n = spine.length;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  /** @type {Array<{x: number, y: number}>} */
  const outerEdge = [];
  /** @type {Array<{x: number, y: number}>} */
  const innerEdge = [];
  for (let i = 0; i < n; i++) {
    const p = spine[i];
    outerEdge.push({ x: p.x + p.nx * p.halfW, y: p.y + p.ny * p.halfW });
    innerEdge.push({ x: p.x - p.nx * p.halfW, y: p.y - p.ny * p.halfW });
  }

  // 1. 柔和贴地投影
  ctx.beginPath();
  ctx.moveTo(outerEdge[0].x - spine[0].nx * 2, outerEdge[0].y - spine[0].ny * 2 + 2.5);
  for (let i = 1; i < n; i++) ctx.lineTo(outerEdge[i].x - spine[i].nx * 2, outerEdge[i].y - spine[i].ny * 2 + 2.5);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(innerEdge[i].x - spine[i].nx * 2, innerEdge[i].y - spine[i].ny * 2 + 2.5);
  ctx.closePath();
  ctx.fillStyle = 'rgba(14, 28, 38, 0.24)';
  ctx.fill();

  // 2. 沿蛇身舒展的极光波浪背鳍（类似 jormungandr.png 外围飘逸的紫绿羽鳍）
  const finStep = Math.max(4, opts.finStep || 7);
  for (let i = 2; i < n - 3; i += finStep) {
    const endIdx = Math.min(n - 2, i + Math.max(3, Math.floor(finStep * 0.62)));
    const pA = spine[i];
    const pMid = spine[Math.floor((i + endIdx) * 0.5)];
    const pB = spine[endIdx];
    const finLen = pMid.halfW * 1.15;
    const sway = Math.sin(time * 2.2 + pMid.u * 14) * 1.8;
    const baseA = { x: pA.x + pA.nx * finSide * pA.halfW * 0.72, y: pA.y + pA.ny * finSide * pA.halfW * 0.72 };
    const baseB = { x: pB.x + pB.nx * finSide * pB.halfW * 0.72, y: pB.y + pB.ny * finSide * pB.halfW * 0.72 };
    const tip = {
      x: pMid.x + pMid.nx * finSide * (pMid.halfW * 0.78 + finLen) - pMid.tx * finLen * 0.55 + pMid.nx * sway * 0.25,
      y: pMid.y + pMid.ny * finSide * (pMid.halfW * 0.78 + finLen) - pMid.ty * finLen * 0.55 + pMid.ny * sway * 0.25,
    };
    const c1 = {
      x: baseA.x + pA.nx * finSide * (finLen * 0.78) + pA.tx * finLen * 0.2,
      y: baseA.y + pA.ny * finSide * (finLen * 0.78) + pA.ty * finLen * 0.2,
    };
    const c2 = {
      x: (tip.x + baseB.x) * 0.5 + pB.nx * finSide * (finLen * 0.16),
      y: (tip.y + baseB.y) * 0.5 + pB.ny * finSide * (finLen * 0.16),
    };
    ctx.beginPath();
    ctx.moveTo(baseA.x, baseA.y);
    ctx.quadraticCurveTo(c1.x, c1.y, tip.x, tip.y);
    ctx.quadraticCurveTo(c2.x, c2.y, baseB.x, baseB.y);
    ctx.closePath();
    if (typeof ctx.createLinearGradient === 'function') {
      const fg = ctx.createLinearGradient(baseA.x, baseA.y, tip.x, tip.y);
      fg.addColorStop(0, pal.finBase);
      fg.addColorStop(0.55, pal.finMid);
      fg.addColorStop(1, pal.finTip);
      ctx.fillStyle = fg;
    } else {
      ctx.fillStyle = pal.finMid;
    }
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // 3. 蛇身主体轮廓 + 立体渐层
  ctx.beginPath();
  ctx.moveTo(outerEdge[0].x, outerEdge[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(innerEdge[i].x, innerEdge[i].y);
  ctx.closePath();

  if (typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(spine[0].x, spine[0].y, spine[Math.floor(n * 0.5)].x, spine[Math.floor(n * 0.5)].y);
    g.addColorStop(0, pal.bodyMid);
    g.addColorStop(0.5, pal.bodyDark);
    g.addColorStop(1, pal.bodyMid);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = pal.bodyMid;
  }
  ctx.fill();

  // 裁剪进蛇身内部：画圆柱体暗部/高光带 + 错落桃形彩铅叠鳞
  ctx.save();
  ctx.clip();

  const avgHalfW = spine[Math.floor(n * 0.5)].halfW;
  // 外侧深青阴影带（增加圆滚立体感）
  ctx.beginPath();
  ctx.moveTo(outerEdge[0].x, outerEdge[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
  ctx.strokeStyle = pal.bodyDark;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = avgHalfW * 0.72;
  ctx.stroke();

  // 中脊柔亮高光带
  ctx.beginPath();
  ctx.moveTo(spine[0].x - spine[0].nx * spine[0].halfW * 0.12, spine[0].y - spine[0].ny * spine[0].halfW * 0.12);
  for (let i = 1; i < n; i++) {
    ctx.lineTo(spine[i].x - spine[i].nx * spine[i].halfW * 0.12, spine[i].y - spine[i].ny * spine[i].halfW * 0.12);
  }
  ctx.strokeStyle = pal.ridgeGlow;
  ctx.globalAlpha = 1;
  ctx.lineWidth = avgHalfW * 0.62;
  ctx.stroke();

  // 内侧浅奶油柔腹缘
  ctx.beginPath();
  ctx.moveTo(innerEdge[0].x, innerEdge[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(innerEdge[i].x, innerEdge[i].y);
  ctx.strokeStyle = pal.belly;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = avgHalfW * 0.48;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 4. 错落桃形彩铅叠鳞（两行交替、柔细描边、流淌极光绿/淡紫虹彩斑）
  const stepDist = Math.max(5.5, opts.scaleSpacing || 8.5);
  let accum = 0;
  let colIdx = 0;
  for (let i = 1; i < n - 1; i++) {
    const prev = spine[i - 1];
    const cur = spine[i];
    accum += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (accum < stepDist) continue;
    accum = 0;
    colIdx += 1;
    const ang = Math.atan2(cur.ty, cur.tx);
    const rx = Math.max(3.0, cur.halfW * 0.44);
    const ry = Math.max(2.6, cur.halfW * 0.36);
    const shimmer = 0.5 + 0.5 * Math.sin(time * 2.0 - cur.u * 16 + colIdx * 0.55);
    const offsets = colIdx % 2 === 0 ? [-0.52, 0.02, 0.54] : [-0.26, 0.28];
    for (let k = 0; k < offsets.length; k++) {
      const off = offsets[k] * cur.halfW;
      const sx = cur.x + cur.nx * off;
      const sy = cur.y + cur.ny * off;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.beginPath();
      // 柔和的盾形/桃形鱼鳞（前端尖润、后端圆弧）
      ctx.moveTo(-rx * 0.55, -ry * 0.85);
      ctx.quadraticCurveTo(rx * 0.95, -ry * 0.65, rx * 0.95, 0);
      ctx.quadraticCurveTo(rx * 0.95, ry * 0.65, -rx * 0.55, ry * 0.85);
      ctx.quadraticCurveTo(-rx * 0.15, 0, -rx * 0.55, -ry * 0.85);
      ctx.closePath();

      if (!opts.lowPower && shimmer > 0.58 && (colIdx + k) % 3 === 0) {
        ctx.fillStyle = (colIdx + k) % 2 === 0 ? pal.shimmerA : pal.shimmerB;
        ctx.globalAlpha = clamp((shimmer - 0.5) * 1.15, 0.16, 0.62);
      } else {
        ctx.fillStyle = (colIdx + k) % 2 === 0 ? pal.scaleFillA : pal.scaleFillB;
        ctx.globalAlpha = 1;
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.scaleEdge;
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // 5. 暖棕绘本外描边（若 openEnds 为 true 只描上下两条边，不封口）
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.9;
  if (opts.openEnds) {
    ctx.beginPath();
    ctx.moveTo(outerEdge[0].x, outerEdge[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(innerEdge[0].x, innerEdge[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(innerEdge[i].x, innerEdge[i].y);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(outerEdge[0].x, outerEdge[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(innerEdge[i].x, innerEdge[i].y);
    ctx.closePath();
    ctx.stroke();
  }

  // 6. 可选尾端：丰满优雅的极光鱼尾鳍（位于 spine[0] 向反向延伸）
  if (opts.drawTail) {
    const tail = spine[0];
    const tailAng = Math.atan2(-tail.ty, -tail.tx);
    drawSerpentTailFin(ctx, tail.x, tail.y, tailAng, Math.max(15, tail.halfW * 2.15), time, Boolean(opts.golden));
  }

  ctx.restore();
}

/** 绘制世界蛇尾端的极光色飘逸三瓣尾鳍 */
export function drawSerpentTailFin(ctx, x, y, angle, size, time, golden = false) {
  const pal = getPalette(golden);
  const wave = Math.sin(time * 3.0) * 0.08;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + wave);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(-4, 0, size * 1.8, 0);
    g.addColorStop(0, pal.finBase);
    g.addColorStop(0.48, pal.finMid);
    g.addColorStop(1, pal.finTip);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = pal.finMid;
  }

  // 丰满舒展的三瓣极光尾鳍（能被猫头稳稳咬住尾尖）
  ctx.beginPath();
  ctx.moveTo(-4, -size * 0.24);
  ctx.bezierCurveTo(size * 0.48, -size * 0.78, size * 1.18, -size * 0.62, size * 1.85, -size * 0.14);
  ctx.quadraticCurveTo(size * 1.45, 0, size * 1.76, size * 0.28);
  ctx.bezierCurveTo(size * 1.12, size * 0.64, size * 0.45, size * 0.56, -4, size * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // 柔和尾脉纹理
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.6)';
  ctx.lineWidth = 1.15;
  for (const vy of [-0.2, 0.01, 0.18]) {
    ctx.beginPath();
    ctx.moveTo(0, size * vy * 0.42);
    ctx.quadraticCurveTo(size * 0.75, size * vy * 1.35, size * 1.5, size * vy * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// 2. 世界蛇猫头（jormungandr_head.png + 眨眼 / 打哈欠 / 被撸 / 喂食张嘴）
// ============================================================================

/**
 * 绘制世界蛇挪威森林猫头
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x 猫头中心 X
 * @param {number} y 猫头中心 Y
 * @param {number} size 绘制基准直径（像素）
 * @param {{
 *   facing?: number,
 *   rotation?: number,
 *   time?: number,
 *   golden?: boolean,
 *   blink?: boolean,
 *   sleeping?: boolean,
 *   yawn?: number,
 *   eating?: boolean,
 *   enjoyment?: number,
 *   blushAlpha?: number,
 *   eyeSquint?: number,
 *   bitingTail?: boolean,
 * }} [opts]
 */
export function drawJormungandrHead(ctx, x, y, size, opts = {}) {
  const facing = opts.facing !== undefined && opts.facing < 0 ? -1 : 1;
  const time = opts.time || 0;
  const golden = Boolean(opts.golden);
  const pal = getPalette(golden);
  const yawn = clamp(Number(opts.yawn) || 0, 0, 1);
  const enjoy = clamp(Number(opts.enjoyment) || 0, 0, 1);
  const eyeSquint = clamp(Math.max(Number(opts.eyeSquint) || 0, yawn * 0.78), 0, 1);
  const blushAlpha = clamp(Number(opts.blushAlpha) || (enjoy > 0.05 ? 0.14 + enjoy * 0.58 : 0), 0, 0.8);
  const breath = 1 + Math.sin(time * 2.2) * 0.02 + yawn * 0.035;

  const img = getJormungandrHeadImage();
  ctx.save();
  ctx.translate(x, y);
  if (opts.rotation) ctx.rotate(opts.rotation);
  ctx.scale(facing * breath, breath);

  if (golden) {
    if (typeof ctx.createRadialGradient === 'function') {
      const g = ctx.createRadialGradient(0, 0, size * 0.12, 0, 0, size * 0.68);
      g.addColorStop(0, 'rgba(255, 238, 150, 0.55)');
      g.addColorStop(0.6, 'rgba(255, 206, 78, 0.22)');
      g.addColorStop(1, 'rgba(255, 196, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (img) {
    const drawTarget = golden ? getGoldenHeadSprite(img) || img : img;
    ctx.drawImage(drawTarget, -size * 0.5, -size * 0.5, size, size);
  } else {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = pal.furLight;
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-size * 0.04, size * 0.1, size * 0.36, size * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.furBase;
    ctx.beginPath();
    ctx.ellipse(size * 0.06, -size * 0.04, size * 0.28, size * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const [ex, ey, dx] of [[-0.08, -0.22, -0.06], [0.16, -0.24, 0.04]]) {
      ctx.beginPath();
      ctx.moveTo(size * (ex - 0.09), size * (ey + 0.06));
      ctx.lineTo(size * (ex + dx), size * (ey - 0.16));
      ctx.lineTo(size * (ex + 0.1), size * (ey + 0.06));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = pal.furLight;
    ctx.beginPath();
    ctx.ellipse(size * 0.18, size * 0.04, size * 0.14, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < HEAD_ANCHORS.eyes.length; i++) {
      const e = HEAD_ANCHORS.eyes[i];
      const ex = (e.x - 0.5) * size;
      const ey = (e.y - 0.5) * size;
      const er = e.r * size;
      ctx.fillStyle = '#c8de72';
      ctx.beginPath();
      ctx.ellipse(ex, ey, er, er * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#25312a';
      ctx.beginPath();
      ctx.arc(ex + er * 0.18, ey, er * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e59486';
    ctx.beginPath();
    ctx.arc((HEAD_ANCHORS.mouth.x - 0.48) * size, (HEAD_ANCHORS.mouth.y - 0.55) * size, size * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }

  const toPt = (pt) => ({ x: (pt.x - 0.5) * size, y: (pt.y - 0.5) * size });

  // 1. 腮红（被撸时渐显）
  if (blushAlpha > 0.02) {
    const ck = toPt(HEAD_ANCHORS.cheek);
    ctx.fillStyle = `rgba(246, 128, 150, ${blushAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(ck.x, ck.y, size * 0.085, size * 0.048, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. 眼皮（睡觉 / 眨眼 / 被撸或打哈欠眯眼）
  const closed = Boolean(opts.sleeping || opts.blink);
  if (closed || eyeSquint > 0.06) {
    const alpha = closed ? 1 : eyeSquint;
    const happyArc = !opts.sleeping && (enjoy > 0.15 || yawn > 0.15);
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (let i = 0; i < HEAD_ANCHORS.eyes.length; i++) {
      const e = HEAD_ANCHORS.eyes[i];
      const pt = toPt(e);
      const er = e.r * size;
      ctx.fillStyle = pal.eyelid;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, er * 1.28, er * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = Math.max(1.3, er * 0.48);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (happyArc) {
        ctx.arc(pt.x, pt.y + er * 0.2, er * 0.86, Math.PI * 1.12, Math.PI * 1.88);
      } else {
        ctx.arc(pt.x, pt.y - er * 0.1, er * 0.86, Math.PI * 0.12, Math.PI * 0.88);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. 张嘴（喂食嚼动 / 慢慢打哈欠）
  const mouth = toPt(HEAD_ANCHORS.mouth);
  if (opts.eating) {
    const chomp = 0.55 + 0.45 * Math.sin(time * 16);
    const rx = size * 0.052;
    const ry = size * (0.036 + chomp * 0.045);
    ctx.fillStyle = '#cf636c';
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(mouth.x, mouth.y + ry * 0.2, rx, ry, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f6a2ab';
    ctx.beginPath();
    ctx.ellipse(mouth.x, mouth.y + ry * 0.55, rx * 0.62, ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (yawn > 0.08) {
    const rx = size * (0.04 + yawn * 0.038);
    const ry = size * (0.02 + yawn * 0.072);
    ctx.fillStyle = '#c85e68';
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(mouth.x, mouth.y + ry * 0.28, rx, ry, 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f7a5af';
    ctx.beginPath();
    ctx.ellipse(mouth.x, mouth.y + ry * 0.62, rx * 0.68, ry * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    if (yawn > 0.45) {
      ctx.fillStyle = '#fffaf0';
      for (const tx of [-rx * 0.45, rx * 0.42]) {
        ctx.beginPath();
        ctx.moveTo(mouth.x + tx - 1.5, mouth.y - ry * 0.42);
        ctx.lineTo(mouth.x + tx, mouth.y - ry * 0.08);
        ctx.lineTo(mouth.x + tx + 1.5, mouth.y - ry * 0.42);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  ctx.restore();

  if (golden) {
    drawGoldenSparkles(ctx, x, y, size / 78, time);
  }
}

// ============================================================================
// 3. 钓鱼时（咬钩 + 遛鱼）：冰洞周围弯曲蛇身 + 随进度一圈圈收紧
// ============================================================================

/**
 * 计算世界蛇钓鱼盘绕的几何状态（纯函数，供渲染与测试共用）
 * @param {'biting' | 'reeling' | string} phase
 * @param {number} reelProgress 0..1
 * @param {number} struggleLevel 0..1
 * @param {number} time
 */
export function computeJormungandrReelCoilState(phase, reelProgress, struggleLevel = 0, time = 0) {
  const isBiting = phase === 'biting';
  const isReeling = phase === 'reeling';
  if (!isBiting && !isReeling) {
    return { visible: false, ringRadiusScale: 1.5, tightFactor: 0, coilAngle: 0, arcCount: 0, surge: 0 };
  }
  const p = isReeling ? clamp(Number(reelProgress) || 0, 0, 1) : 0;
  const struggle = clamp(Number(struggleLevel) || 0, 0, 1);
  const ringRadiusScale = isBiting
    ? 1.28 + Math.sin(time * 9) * 0.06
    : lerp(1.52, 0.62, easeOutCubic(p)) + struggle * 0.14 * Math.sin(time * 18);
  const tightFactor = isBiting ? 0.12 : p;
  const coilAngle = isBiting
    ? Math.sin(time * 4.5) * 0.25
    : time * (0.9 + p * 1.45) + p * Math.PI * 2.2;
  const arcCount = isBiting ? 1 : p >= 0.5 ? 3 : 2;
  const surge = isBiting ? 0.65 + 0.35 * Math.sin(time * 12) : 0.72 + p * 0.28 + struggle * 0.22;
  return { visible: true, ringRadiusScale, tightFactor, coilAngle, arcCount, surge };
}

/**
 * 在钓鱼画面中绘制世界蛇于冰洞（或浮漂水面）周围的弯曲蛇身与收紧盘环
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   cx: number,
 *   cy: number,
 *   holeRadius: number,
 *   phase: string,
 *   reelProgress: number,
 *   struggleLevel?: number,
 *   time: number,
 *   golden?: boolean,
 * }} opts
 */
export function drawJormungandrFishingCoils(ctx, opts) {
  const state = computeJormungandrReelCoilState(opts.phase, opts.reelProgress, opts.struggleLevel, opts.time);
  if (!state.visible) return state;

  const { cx, cy, time } = opts;
  const baseR = Math.max(24, Number(opts.holeRadius) || 34);
  const rx = baseR * state.ringRadiusScale;
  const ry = rx * 0.46;
  const pal = getPalette(Boolean(opts.golden));
  const struggle = clamp(Number(opts.struggleLevel) || 0, 0, 1);

  ctx.save();

  // 1. 冰层下隐现的深青巨环与极光收紧环（随遛鱼进度一圈圈往洞心收拢）
  const ringThickness = clamp(baseR * (0.34 + state.tightFactor * 0.12), 9, 18);
  ctx.save();
  ctx.strokeStyle = opts.golden ? 'rgba(176, 128, 36, 0.30)' : 'rgba(18, 52, 64, 0.38)';
  ctx.lineWidth = ringThickness;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, rx * 1.18, ry * 1.16, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (state.tightFactor > 0.25) {
    ctx.strokeStyle = opts.golden ? 'rgba(196, 146, 44, 0.22)' : 'rgba(26, 72, 84, 0.28)';
    ctx.lineWidth = ringThickness * 0.75;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3, rx * 1.52, ry * 1.44, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = opts.golden
    ? `rgba(255, 224, 128, ${(0.26 + state.tightFactor * 0.34).toFixed(3)})`
    : `rgba(146, 238, 212, ${(0.26 + state.tightFactor * 0.36).toFixed(3)})`;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -time * 30;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, rx * 1.02, ry * 1.02, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 2. 优先使用 DS-18 破冰巨弧 body_arc_ice.png（明显比冰洞大好几倍，随遛鱼进度向冰洞收紧、挣扎时剧烈起伏）
  const iceArcImg = resolveJormPartSprite('body_arc_ice', Boolean(opts.golden));
  if (iceArcImg) {
    const tightScale = lerp(1.06, 0.78, state.tightFactor);
    const arcW = clamp(baseR * 5.2, 168, 320) * tightScale;
    const arcH = arcW * 0.5;
    const surgeLift = (1 - state.surge) * 26;
    const heaveY = Math.sin(time * (4.4 + struggle * 6.5)) * (2.5 + struggle * 7.5);
    const swayX = Math.cos(time * (2.6 + struggle * 4.5)) * (2.0 + struggle * 5.0);
    const tilt = Math.sin(time * (3.2 + struggle * 5.0)) * (0.018 + struggle * 0.045);

    ctx.save();
    ctx.translate(cx + swayX, cy - arcH * 0.24 + surgeLift + heaveY);
    if (tilt) ctx.rotate(tilt);
    ctx.globalAlpha = clamp(0.65 + state.surge * 0.35, 0, 1);
    ctx.drawImage(iceArcImg, -arcW * 0.5, -arcH * 0.5, arcW, arcH);
    ctx.restore();

    // 挣扎时在破冰两端激起亮青极光水花与碎冰晶
    if (struggle > 0.12) {
      ctx.fillStyle = pal.shimmerA;
      for (let i = 0; i < 8; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const spread = ((i >> 1) - 1.5) * 9;
        const sx = cx + side * (arcW * 0.4) + spread;
        const sy = cy + 6 - Math.abs(Math.sin(time * 9.5 + i * 1.3)) * (10 + struggle * 12);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2 + (i % 2) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return state;
  }

  // 分包未加载完时回退程序画法
  const arcs = [];
  if (state.arcCount === 1) {
    arcs.push({ startAng: -0.95 + state.coilAngle * 0.4, sweep: 1.55, rMult: 0.92, archH: 18 * state.surge });
  } else {
    for (let k = 0; k < state.arcCount; k++) {
      const layerShift = k * ((Math.PI * 2) / state.arcCount);
      const spiralShrink = 1 - k * (0.14 + state.tightFactor * 0.08);
      arcs.push({
        startAng: state.coilAngle + layerShift,
        sweep: 1.18 + state.tightFactor * 0.42,
        rMult: spiralShrink,
        archH: (16 + state.tightFactor * 11 + k * 2.5) * state.surge,
      });
    }
  }
  arcs.sort((a, b) => Math.sin(a.startAng + a.sweep * 0.5) - Math.sin(b.startAng + b.sweep * 0.5));

  for (let ai = 0; ai < arcs.length; ai++) {
    const arc = arcs[ai];
    const samples = 16;
    const arx = rx * arc.rMult;
    const ary = ry * arc.rMult;
    const bodyHalfW = clamp(baseR * (0.21 + state.tightFactor * 0.05), 6.2, 12.5);
    const pts = [];
    for (let s = 0; s <= samples; s++) {
      const f = s / samples;
      const ang = arc.startAng + arc.sweep * f;
      const arch = Math.sin(f * Math.PI);
      const px = cx + Math.cos(ang) * arx;
      const py = cy + Math.sin(ang) * ary - arch * arc.archH;
      pts.push({ x: px, y: py, arch, f });
    }
    const spine = [];
    for (let s = 0; s <= samples; s++) {
      const prev = pts[Math.max(0, s - 1)];
      const next = pts[Math.min(samples, s + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const d = Math.hypot(dx, dy) || 1;
      const tx = dx / d;
      const ty = dy / d;
      let nx = ty;
      let ny = -tx;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      // 两端平滑收细入水，不再截断成方块
      const endTaper = Math.pow(Math.sin(pts[s].f * Math.PI), 0.55);
      spine.push({
        x: pts[s].x,
        y: pts[s].y,
        tx,
        ty,
        nx,
        ny,
        halfW: Math.max(1.2, bodyHalfW * (0.12 + 0.92 * endTaper)),
        u: pts[s].f * 0.25 + ai * 0.31,
      });
    }

    drawSerpentRibbon(ctx, spine, {
      time,
      golden: opts.golden,
      finSide: 1,
      finStep: 5,
      scaleSpacing: 6.5,
      drawTail: false,
      openEnds: true,
    });

    // 柔和半透明月牙浪花与飞溅水珠（取代生硬白椭圆）
    for (let ei = 0; ei < 2; ei++) {
      const endPt = ei === 0 ? pts[0] : pts[samples];
      const foamR = bodyHalfW * 1.1;
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 248, 255, 0.72)';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(endPt.x, endPt.y + 1, foamR, foamR * 0.38, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(endPt.x, endPt.y + 2.5, foamR * 1.35, foamR * 0.45, 0, 0.2, Math.PI - 0.2);
      ctx.stroke();
      // 细碎水珠
      ctx.fillStyle = 'rgba(240, 252, 255, 0.8)';
      for (let d = -1; d <= 1; d += 2) {
        const dropLift = Math.abs(Math.sin(time * 7 + ai * 2 + ei + d)) * 4;
        ctx.beginPath();
        ctx.arc(endPt.x + d * (foamR * 0.7), endPt.y - 2 - dropLift, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 3. 挣扎时激起一圈亮青极光水花
  if ((opts.struggleLevel || 0) > 0.15) {
    ctx.fillStyle = pal.shimmerA;
    for (let i = 0; i < 6; i++) {
      const ang = time * 4 + i * (Math.PI / 3);
      const sx = cx + Math.cos(ang) * rx * 0.95;
      const sy = cy + Math.sin(ang) * ry * 0.95 - Math.abs(Math.sin(time * 9 + i)) * 8;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return state;
}

// ============================================================================
// 4. 钓起全屏绕屏演出（含首尾相接咬尾 + 托尔抬爪彩蛋，2.6s 后切结算卡）
// ============================================================================

/**
 * 计算世界蛇钓起演出在 elapsed 秒时的各阶段进度（纯函数）
 * - 0.00 ~ 1.15s：身体沿屏幕四边绕一整圈展开（wrapProgress 0 → 1）
 * - 1.15 ~ 1.45s：首尾相接，猫头咬住自己的尾巴（tailBitten = true，咬合波纹）
 * - 1.45 ~ 2.45s：彩蛋——猫头旁抬起一只爪子（0.25s 抬起 → 0.45s 空中停顿 → 0.30s 放下）
 * - 2.45 ~ 2.60s：余韵收束
 * - >= 2.60s：结算卡弹性浮现，绕屏蛇身保留为外围柔光护框
 * @param {number} elapsed
 */
export function computeJormungandrCutsceneState(elapsed) {
  const t = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
  const inCutscene = t < JORMUNGANDR_CUTSCENE_DURATION;
  const wrapProgress = easeInOutCubic(clamp(t / 1.15, 0, 1));
  const tailBitten = t >= 1.15;
  const biteFlash = t >= 1.15 && t < 1.6 ? Math.sin(clamp((t - 1.15) / 0.45, 0, 1) * Math.PI) : 0;

  let pawLift = 0;
  let pawPhase = 'hidden';
  if (t >= 1.45 && t < 1.72) {
    pawPhase = 'lifting';
    pawLift = easeOutCubic((t - 1.45) / 0.27);
  } else if (t >= 1.72 && t < 2.17) {
    pawPhase = 'holding';
    pawLift = 1;
  } else if (t >= 2.17 && t < 2.48) {
    pawPhase = 'lowering';
    pawLift = 1 - easeInOutCubic((t - 2.17) / 0.31);
  } else if (t >= 2.48 && t < 2.68) {
    pawPhase = 'settled';
    pawLift = 0;
  }

  let phase = 'wrap';
  if (!inCutscene) phase = 'card';
  else if (t >= 1.45) phase = 'paw_egg';
  else if (t >= 1.15) phase = 'bite_tail';

  const cardEnter = inCutscene ? 0 : easeOutCubic(clamp((t - JORMUNGANDR_CUTSCENE_DURATION) / 0.34, 0, 1));
  const cardAlpha = cardEnter;
  const cardScale = 0.88 + 0.12 * cardEnter;
  const frameAlpha = inCutscene ? 1 : lerp(1, 0.56, cardEnter);

  return {
    inCutscene,
    phase,
    wrapProgress,
    tailBitten,
    biteFlash,
    pawLift,
    pawPhase,
    cardAlpha,
    cardScale,
    frameAlpha,
  };
}

/** 绘制托尔抬猫彩蛋前爪：优先用 DS-18 的 paw_raised.png，未就绪时回退程序画法 */
function drawThorLiftedPaw(ctx, x, y, scale, lift, time, golden) {
  const pal = getPalette(golden);
  const liftY = -22 * scale * lift;
  const wobble = lift > 0.05 ? Math.sin(time * 10) * 0.055 * lift : 0;

  ctx.save();
  ctx.translate(x, y + liftY);

  // 抬起时的“托尔巨力”双层暖金托举微光弧（清晰位于爪底）
  if (lift > 0.08) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = `rgba(255, 228, 142, ${(0.85 * lift).toFixed(3)})`;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 26, 24, Math.PI * 0.16, Math.PI * 0.84);
    ctx.stroke();
    ctx.strokeStyle = `rgba(176, 240, 224, ${(0.64 * lift).toFixed(3)})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(0, 33, 16, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.restore();
  }

  const pawImg = resolveJormPartSprite('paw_raised', golden);
  if (pawImg) {
    const drawSize = 72 * scale;
    ctx.rotate(-0.08 * lift + wobble);
    ctx.drawImage(pawImg, -drawSize * 0.5, -drawSize * 0.42, drawSize, drawSize);
    ctx.restore();
    return;
  }

  ctx.scale(scale, scale);
  ctx.rotate(-0.14 * lift + wobble);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 毛茸茸前臂袖口（上端自然连向猫头颈毛）
  ctx.fillStyle = pal.pawFur;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-12, -22);
  ctx.quadraticCurveTo(-16, -2, -13, 9);
  ctx.quadraticCurveTo(0, 18, 13, 9);
  ctx.quadraticCurveTo(16, -2, 12, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 奶油白毛茸茸猫爪掌心
  ctx.fillStyle = pal.furLight;
  ctx.beginPath();
  ctx.ellipse(0, 9, 14.5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 淡粉圆润掌垫 + 3 颗小趾垫
  ctx.fillStyle = '#f2a5b0';
  ctx.beginPath();
  ctx.ellipse(0, 11.5, 5.8, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [tx, ty] of [[-7.2, 5], [0, 2.8], [7.2, 5]]) {
    ctx.beginPath();
    ctx.arc(tx, ty, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // 指缝小线
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.4;
  for (const fx of [-5, 5]) {
    ctx.beginPath();
    ctx.moveTo(fx, 15.5);
    ctx.lineTo(fx * 0.88, 19);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 绘制世界蛇钓起全屏绕屏演出（身体沿屏幕四边绕一圈、首尾相接咬尾、托尔抬爪彩蛋）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ width: number, height: number, elapsed: number, totalTime: number, golden?: boolean }} opts
 */
export function drawJormungandrCatchCutscene(ctx, opts) {
  const { width: w, height: h, elapsed, totalTime, golden = false } = opts;
  const st = computeJormungandrCutsceneState(elapsed);
  // 提前预热完整盘蛇、猫头与全部蛇身部件，确保无缝衔接
  getCatfishImage(JORMUNGANDR_ID);
  getJormungandrHeadImage();
  preloadJormungandrParts();

  ctx.save();

  // 1. 深邃北欧极夜暗场 + 流动绿紫极光帷幕
  const bgAlpha = st.inCutscene ? Math.min(0.88, 0.56 + elapsed * 0.65) : 0.82;
  ctx.fillStyle = `rgba(9, 18, 34, ${bgAlpha.toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);

  if (typeof ctx.createLinearGradient === 'function') {
    for (let i = 0; i < 2; i++) {
      const yMid = h * (0.24 + i * 0.44);
      const sway = Math.sin(totalTime * 1.1 + i * 2.0) * 26;
      const g = ctx.createLinearGradient(0, yMid - 70, w, yMid + 70);
      g.addColorStop(0, 'rgba(84, 240, 200, 0)');
      g.addColorStop(0.32, i === 0 ? 'rgba(92, 236, 198, 0.22)' : 'rgba(164, 134, 250, 0.18)');
      g.addColorStop(0.68, i === 0 ? 'rgba(154, 136, 248, 0.2)' : 'rgba(96, 224, 204, 0.2)');
      g.addColorStop(1, 'rgba(154, 136, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, yMid - 36 + sway * 0.4);
      ctx.bezierCurveTo(w * 0.35, yMid - 64 - sway, w * 0.68, yMid + 26 + sway, w, yMid - 18 - sway * 0.3);
      ctx.lineTo(w, yMid + 58);
      ctx.bezierCurveTo(w * 0.65, yMid + 82 + sway * 0.6, w * 0.32, yMid + 12 - sway * 0.6, 0, yMid + 46);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 飘浮冰晶星尘
  const starColors = golden ? ['#fff6c4', '#ffe082', '#fffdf0'] : ['#c8fff0', '#e3d4ff', '#eef9ff'];
  for (let i = 0; i < 22; i++) {
    const px = ((i * 73 + 19) % Math.max(40, w - 24)) + 12 + Math.sin(totalTime * 1.3 + i) * 8;
    const py = h - (((totalTime * (22 + (i % 4) * 10) + i * 61) % (h + 30)) - 15);
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(totalTime * 4.2 + i * 1.4));
    ctx.globalAlpha = tw * 0.78 * st.frameAlpha;
    ctx.fillStyle = starColors[i % starColors.length];
    ctx.beginPath();
    ctx.arc(px, py, 1.4 + (i % 3) * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = st.frameAlpha;

  // 2. 方案 B（老大拍板）：比屏幕还大的世界蛇巨环（ring_arc_large + ring_head_bite_large）从画面后面缓慢转过，左右出画
  const ringArcImg = resolveJormPartSprite('ring_arc_large', golden);
  const ringHeadImg = resolveJormPartSprite('ring_head_bite_large', golden);
  if (ringArcImg && ringHeadImg) {
    const glideP = easeInOutCubic(clamp(elapsed / JORMUNGANDR_CUTSCENE_DURATION, 0, 1));
    const headEnterP = easeOutCubic(clamp(elapsed / 1.15, 0, 1));

    // 大圆弧宽度 > 2× 屏幕宽，左右两端自然出画，缓慢横移+轻旋营造“屏幕装不下”的巨物感
    const arcW = Math.max(w * 2.08, 660);
    const arcH = arcW * (768 / 2048);
    const arcCx = w * 0.5 + lerp(-w * 0.24, w * 0.16, glideP);
    const arcCy = h * 0.27 + Math.sin(totalTime * 1.35) * 4.5;
    const arcRot = lerp(-0.065, 0.045, glideP);

    ctx.save();
    ctx.translate(arcCx, arcCy);
    ctx.rotate(arcRot);
    ctx.drawImage(ringArcImg, -arcW * 0.5, -arcH * 0.5, arcW, arcH);
    ctx.restore();

    // 大尺寸咬尾猫头叠在大弧右侧上方，从右侧滑入定格后轻柔呼吸
    const headW = clamp(w * 0.78, 236, 344);
    const headH = headW * (640 / 768);
    const headCx = w * 0.70 + lerp(w * 0.52, 0, headEnterP);
    const headCy = h * 0.30 + Math.sin(totalTime * 1.55) * 3.5;

    if (st.biteFlash > 0.01) {
      const biteX = headCx - headW * 0.26;
      const biteY = headCy + headH * 0.02;
      ctx.save();
      ctx.strokeStyle = golden
        ? `rgba(255, 236, 152, ${(0.88 * st.biteFlash).toFixed(3)})`
        : `rgba(164, 246, 224, ${(0.88 * st.biteFlash).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(biteX, biteY, 14 + (1 - st.biteFlash) * 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 托尔抬爪彩蛋：用 paw_raised.png 从猫头下巴下方抬起、停顿、放下
    if (st.inCutscene && st.pawPhase !== 'hidden') {
      const pawScale = clamp(w / 340, 0.92, 1.24);
      drawThorLiftedPaw(
        ctx,
        headCx - headW * 0.06,
        headCy + headH * 0.42,
        pawScale,
        st.pawLift,
        totalTime,
        golden
      );
    }

    ctx.save();
    ctx.translate(headCx, headCy);
    ctx.rotate(st.pawLift > 0 ? -0.04 * st.pawLift : Math.sin(totalTime * 1.6) * 0.02);
    ctx.drawImage(ringHeadImg, -headW * 0.5, -headH * 0.5, headW, headH);
    ctx.restore();

    // 中央静谧极光标题（位于大弧下方、结算卡出现前渐隐）
    if (st.inCutscene) {
      const centerAlpha = easeOutCubic(clamp((elapsed - 0.3) / 0.55, 0, 1)) * (1 - clamp((elapsed - (JORMUNGANDR_CUTSCENE_DURATION - 0.28)) / 0.28, 0, 1));
      if (centerAlpha > 0.02) {
        const cx = w * 0.5;
        const cy = h * 0.62;
        ctx.save();
        ctx.globalAlpha = centerAlpha;
        ctx.fillStyle = golden ? '#ffe9a3' : '#e8fff8';
        ctx.font = `700 ${Math.round(clamp(w * 0.072, 23, 30))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('世界蛇', cx, cy - 10);

        ctx.fillStyle = golden ? 'rgba(255, 234, 168, 0.88)' : 'rgba(210, 240, 246, 0.88)';
        ctx.font = `600 ${Math.round(clamp(w * 0.035, 12, 14.5))}px sans-serif`;
        const subtitle = st.pawPhase === 'holding' || st.pawPhase === 'lifting'
          ? '只轻轻抬起了一只爪子'
          : '屏幕装不下的冰海巨环';
        ctx.fillText(subtitle, cx, cy + 18);
        ctx.restore();
      }
    }

    ctx.restore();
    return st;
  }

  // 分包未加载完时回退程序画法
  const margin = clamp(w * 0.062, 18, 28);
  const topOffset = clamp(h * 0.036, 22, 34);
  const cornerR = clamp(w * 0.14, 38, 56);
  const trackRect = { x: margin, y: topOffset, w: w - margin * 2, h: h - topOffset - margin - 6 };
  const pathInfo = createRoundedRectPathInfo(trackRect, cornerR);

  // 猫头精准定在顶边中右，颈部深入猫头后脑勺、尾尖伸进猫嘴（零断口！）
  const headSize = clamp(w * 0.25, 76, 102);
  const topStraightLen = Math.max(1, trackRect.w - cornerR * 2);
  const headU = (topStraightLen * 0.56) / pathInfo.total;
  const headSpanU = (headSize * 0.34) / pathInfo.total;
  // 颈部位于 headU + 0.002（直接藏在猫头厚实颈毛下方，彻底消除缝隙）
  const neckU = headU + 0.002;
  // 满圈长度 = 1 - headSpanU，让尾鳍正好伸进猫头嘴里被稳稳咬住
  const maxSpan = clamp(1 - headSpanU, 0.92, 0.985);
  const span = Math.max(0.06, st.wrapProgress * maxSpan);
  const steps = Math.max(28, Math.round(span * 100));
  const bodyHalfW = clamp(w * 0.037, 11, 15.5);

  /** @type {Array<{ x: number, y: number, tx: number, ty: number, nx: number, ny: number, halfW: number, u: number }>} */
  const spine = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps; // 0 = 尾端, 1 = 颈部（接猫头）
    const u = st.wrapProgress < 1
      ? neckU + f * span
      : neckU + (1 - f) * maxSpan;
    const sample = sampleRoundedRectAt(pathInfo, u);
    const wave = Math.sin(totalTime * 2.5 + f * 16) * 1.6;
    const taper = f < 0.14 ? 0.45 + (f / 0.14) * 0.55 : f > 0.88 ? 1.0 + (f - 0.88) * 1.1 : 1.0;
    spine.push({
      x: sample.x + sample.nx * wave,
      y: sample.y + sample.ny * wave,
      tx: st.wrapProgress < 1 ? sample.tx : -sample.tx,
      ty: st.wrapProgress < 1 ? sample.ty : -sample.ty,
      nx: sample.nx,
      ny: sample.ny,
      halfW: bodyHalfW * taper,
      u: f,
    });
  }

  drawSerpentRibbon(ctx, spine, {
    time: totalTime,
    golden,
    finSide: 1,
    finStep: 6,
    scaleSpacing: 9.0,
    drawTail: st.wrapProgress >= 0.2,
  });

  // 3. 猫头定位与咬尾光环
  let headSample;
  let headFacing = -1;
  let headRot = 0;
  if (st.wrapProgress < 1) {
    headSample = sampleRoundedRectAt(pathInfo, neckU + span);
    headFacing = headSample.tx >= 0 ? 1 : -1;
    headRot = Math.atan2(headSample.ty, Math.abs(headSample.tx)) * headFacing * 0.45;
  } else {
    headSample = sampleRoundedRectAt(pathInfo, headU);
    headFacing = -1;
    headRot = st.pawLift > 0 ? -0.05 * st.pawLift : Math.sin(totalTime * 1.8) * 0.025;
  }

  if (st.biteFlash > 0.01) {
    const biteX = headSample.x - headSize * 0.24;
    const biteY = headSample.y + headSize * 0.02;
    ctx.save();
    ctx.strokeStyle = golden
      ? `rgba(255, 236, 152, ${(0.88 * st.biteFlash).toFixed(3)})`
      : `rgba(164, 246, 224, ${(0.88 * st.biteFlash).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(biteX, biteY, 12 + (1 - st.biteFlash) * 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 先画猫头，再画从胸前毛茸茸伸出并向上抬起的托尔彩蛋前爪（爪掌完全清晰不被猫头遮挡！）
  drawJormungandrHead(ctx, headSample.x, headSample.y + 4, headSize, {
    facing: headFacing,
    rotation: headRot,
    time: totalTime,
    golden,
    bitingTail: st.tailBitten,
    eyeSquint: st.pawPhase === 'holding' ? 0.35 : 0,
  });

  if (st.inCutscene && st.pawPhase !== 'hidden') {
    const pawScale = clamp(w / 360, 0.88, 1.12);
    drawThorLiftedPaw(
      ctx,
      headSample.x + headSize * 0.16,
      headSample.y + headSize * 0.72,
      pawScale,
      st.pawLift,
      totalTime,
      golden
    );
  }

  // 4. 演出期屏幕中央极光巨环意象与静谧文字
  if (st.inCutscene) {
    const centerAlpha = easeOutCubic(clamp((elapsed - 0.3) / 0.55, 0, 1)) * (1 - clamp((elapsed - 2.35) / 0.25, 0, 1));
    if (centerAlpha > 0.02) {
      const cx = w * 0.5;
      const cy = h * 0.52;
      ctx.save();
      ctx.globalAlpha = centerAlpha;
      ctx.strokeStyle = golden ? 'rgba(255, 226, 134, 0.38)' : 'rgba(154, 238, 214, 0.36)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.16, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = golden ? '#ffe9a3' : '#e8fff8';
      ctx.font = `700 ${Math.round(clamp(w * 0.068, 22, 28))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('世界蛇', cx, cy - 10);

      ctx.fillStyle = golden ? 'rgba(255, 234, 168, 0.86)' : 'rgba(210, 240, 246, 0.86)';
      ctx.font = `600 ${Math.round(clamp(w * 0.034, 11.5, 14))}px sans-serif`;
      const subtitle = st.pawPhase === 'holding' || st.pawPhase === 'lifting'
        ? '只轻轻抬起了一只爪子'
        : '环绕冰海的首尾之环';
      ctx.fillText(subtitle, cx, cy + 18);
      ctx.restore();
    }
  }

  ctx.restore();
  return st;
}

// ============================================================================
// 5. 生态缸绕缸渲染（身体沿四边绕一圈 + 角落猫头打哈欠/眨眼/被撸/喂食张嘴）
// ============================================================================

/**
 * 绘制生态缸四边环绕的世界蛇身体（画在普通鱼与摆件之下，把其他鱼“抱在怀里”）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, width: number, height: number }} waterBounds
 * @param {{ time: number, golden?: boolean, inset?: number, headX?: number, headY?: number }} opts
 */
export function drawAquariumJormungandrBody(ctx, waterBounds, opts) {
  const time = opts.time || 0;
  const inset = Math.max(20, Number(opts.inset) || 34);
  // 方案 A：实体鳞片蛇身粗细约为猫头的 1/3（320 宽约 18px，430 宽约 22~24px），右下转角藏在猫头厚毛后无方头
  const minDim = Math.min(waterBounds.width, waterBounds.height);
  const bodyPx = clamp(minDim * 0.06, 18, 24);
  const centerInset = Math.max(bodyPx * 0.85, inset * 0.56);
  const centerRect = {
    x: waterBounds.x + centerInset,
    y: waterBounds.y + centerInset,
    w: Math.max(60, waterBounds.width - centerInset * 2),
    h: Math.max(60, waterBounds.height - centerInset * 2),
  };
  if (drawJormungandrTiledLoop(ctx, centerRect, bodyPx, { golden: Boolean(opts.golden), time })) {
    return;
  }

  // 分包未加载完时回退程序画法
  const trackHalf = inset * 0.52;
  const rect = {
    x: waterBounds.x + trackHalf,
    y: waterBounds.y + trackHalf,
    w: Math.max(20, waterBounds.width - trackHalf * 2),
    h: Math.max(20, waterBounds.height - trackHalf * 2),
  };
  const pathInfo = createRoundedRectPathInfo(rect, Math.min(28, Math.min(rect.w, rect.h) * 0.22));
  const bodyHalfW = clamp(inset * 0.44, 8.5, 13.5);

  const headX = Number.isFinite(opts.headX)
    ? opts.headX
    : waterBounds.x + waterBounds.width - inset - Math.min(26, waterBounds.width * 0.075);
  const headY = Number.isFinite(opts.headY)
    ? opts.headY
    : waterBounds.y + waterBounds.height - inset - Math.min(24, waterBounds.height * 0.068);

  const topLen = Math.max(0, rect.w - pathInfo.r * 2);
  const sideLen = Math.max(0, rect.h - pathInfo.r * 2);
  const arcLen = Math.PI * 0.5 * pathInfo.r;
  const rightStartDist = topLen + arcLen;
  const brCornerU = (topLen + arcLen + sideLen + arcLen * 0.5) / pathInfo.total;

  // 在右侧直边上找到猫头上方约 28px 处的切出点，随后平滑内弯钻入猫头厚实颈毛下方（彻底消除硬切口）
  const exitY = clamp(headY - 28, rect.y + pathInfo.r, rect.y + rect.h - pathInfo.r);
  const exitU = (rightStartDist + (exitY - (rect.y + pathInfo.r))) / pathInfo.total;
  const startU = brCornerU + 0.032;
  const loopSpan = ((exitU - startU) % 1 + 1) % 1;

  const loopSteps = 84;
  const neckSteps = 12;
  const totalSteps = loopSteps + neckSteps;

  /** @type {Array<{ x: number, y: number, tx: number, ty: number, nx: number, ny: number, halfW: number, u: number }>} */
  const spine = [];
  for (let i = 0; i <= loopSteps; i++) {
    const lf = i / loopSteps;
    const f = i / totalSteps;
    const u = startU + lf * loopSpan;
    const sample = sampleRoundedRectAt(pathInfo, u);
    const breathAmp = lf > 0.9 ? 1.3 * ((1 - lf) / 0.1) : 1.3;
    const breath = Math.sin(time * 1.4 + f * Math.PI * 6) * breathAmp;
    const taper = f < 0.1 ? 0.52 + (f / 0.1) * 0.48 : 1.0;
    spine.push({
      x: sample.x + sample.nx * breath,
      y: sample.y + sample.ny * breath,
      tx: sample.tx,
      ty: sample.ty,
      nx: sample.nx,
      ny: sample.ny,
      halfW: bodyHalfW * taper,
      u: f,
    });
  }

  // 右下颈部三次贝塞尔平滑内收，直抵猫头后颈中心（被 drawAquariumJormungandrHead 完整覆盖）
  const p0 = spine[spine.length - 1];
  const p3 = { x: headX + 2, y: headY + 7 };
  const p1 = { x: p0.x, y: lerp(p0.y, p3.y, 0.72) };
  const p2 = { x: lerp(p0.x, p3.x, 0.55), y: p3.y + 4 };
  for (let j = 1; j <= neckSteps; j++) {
    const t = j / neckSteps;
    const mt = 1 - t;
    const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
    const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
    const dx = 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
    const dy = 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
    const d = Math.hypot(dx, dy) || 1;
    const tx = dx / d;
    const ty = dy / d;
    const f = (loopSteps + j) / totalSteps;
    spine.push({
      x,
      y,
      tx,
      ty,
      nx: ty,
      ny: -tx,
      halfW: bodyHalfW * lerp(1.0, 0.92, t),
      u: f,
    });
  }

  drawSerpentRibbon(ctx, spine, {
    time,
    golden: Boolean(opts.golden),
    finSide: -1,
    finStep: 8,
    scaleSpacing: 9.0,
    drawTail: true,
  });
}

/**
 * 绘制生态缸右下角的世界蛇猫头（含打哈欠、眨眼、被撸、喂食张嘴、睡眠 Zzz 与名字标签）
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} fish
 * @param {any} view
 * @param {{ x: number, y: number, width: number, height: number }} waterBounds
 * @param {number} time
 * @param {{ tilt?: number, sx?: number, sy?: number, pushX?: number, pushY?: number, blushAlpha?: number, eyeSquint?: number }} [vis]
 */
export function drawAquariumJormungandrHead(ctx, fish, view, waterBounds, time, vis = {}) {
  const headSize = clamp(Math.min(waterBounds.width, waterBounds.height) * 0.24, 68, 88);
  const hx = view.x + (vis.pushX || 0);
  const hy = view.y + (vis.pushY || 0) + Math.sin(time * 1.5) * 1.6;
  const rawEnjoy = Number.isFinite(view.enjoyment) ? clamp(view.enjoyment, 0, 1) : 0;
  const isPetting = view.state === 'petted' || rawEnjoy > 0.04;
  const yawn = !view.sleeping && !isPetting && view.state !== 'eating' ? clamp(Number(view.yawn) || 0, 0, 1) : 0;

  ctx.save();
  ctx.translate(hx, hy);
  if (vis.tilt) ctx.rotate(vis.tilt * 0.45);
  if (vis.sx && vis.sy) ctx.scale(1 + (vis.sx - 1) * 0.6, 1 + (vis.sy - 1) * 0.6);

  drawJormungandrHead(ctx, 0, 0, headSize, {
    facing: view.facing ?? -1,
    time,
    golden: Boolean(fish.golden),
    blink: Boolean(view.blink),
    sleeping: Boolean(view.sleeping),
    yawn,
    eating: view.state === 'eating',
    enjoyment: rawEnjoy,
    blushAlpha: vis.blushAlpha,
    eyeSquint: vis.eyeSquint,
  });

  if (yawn > 0.35) {
    const dir = (view.facing ?? -1) >= 0 ? 1 : -1;
    for (let i = 0; i < 2; i++) {
      const p = (time * 1.1 + i * 0.5) % 1;
      ctx.strokeStyle = `rgba(240, 252, 255, ${((1 - p) * yawn * 0.7).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(dir * (headSize * 0.26 + p * 8), -p * 18 - i * 5, 2 + p * 2.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (isPetting) {
    const bubbleCount = rawEnjoy > 0.6 ? 3 : 2;
    const dir = (view.facing ?? -1) >= 0 ? 1 : -1;
    for (let i = 0; i < bubbleCount; i++) {
      const p = (time * 1.4 + i / bubbleCount) % 1;
      ctx.strokeStyle = `rgba(255, 250, 240, ${((1 - p) * (0.55 + rawEnjoy * 0.4)).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(dir * (headSize * 0.22 + i * 5), -headSize * 0.14 - p * 22, 2 + p * 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (view.sleeping) {
    const zPhase = (time * 0.65) % 1;
    ctx.save();
    ctx.fillStyle = `rgba(232, 242, 255, ${(0.45 + Math.sin(Math.PI * zPhase) * 0.5).toFixed(3)})`;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Zzz', hx - 16 + Math.sin(time * 1.8) * 3, hy - headSize * 0.46 - zPhase * 14);
    ctx.restore();
  }

  if (view.name) {
    ctx.save();
    ctx.font = '600 11px sans-serif';
    const tw = ctx.measureText(view.name).width;
    const pillW = tw + (view.bestFriend ? 19 : 11);
    const pillH = 17;
    const px = Math.min(waterBounds.x + waterBounds.width - pillW - 6, hx - pillW * 0.5);
    const py = hy - headSize * 0.52 - pillH;
    ctx.fillStyle = 'rgba(255, 250, 240, 0.88)';
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.48)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 8, py);
    ctx.arcTo(px + pillW, py, px + pillW, py + pillH, 8);
    ctx.arcTo(px + pillW, py + pillH, px, py + pillH, 8);
    ctx.arcTo(px, py + pillH, px, py, 8);
    ctx.arcTo(px, py, px + pillW, py, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(view.name, px + pillW * 0.5 + (view.bestFriend ? 4 : 0), py + pillH * 0.5 + 0.5);
    ctx.restore();
  }
}

// ============================================================================
// 6. 图鉴详情页定制（整页极光细鳞边框 + 舞台内绕画框一圈、猫头在左上角）
// ============================================================================

/**
 * 图鉴详情页整页外框：沿卡片圆角边框外缘轻绕一圈精致青绿极光蛇鳞环（不压文字与按钮）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} cardRect
 * @param {number} radius
 * @param {number} elapsed
 * @param {number} totalTime
 * @param {{ golden?: boolean, lowPower?: boolean }} [opts]
 */
export function drawJormungandrDexPageFrame(ctx, cardRect, radius, elapsed, totalTime, opts = {}) {
  const pal = getPalette(Boolean(opts.golden));
  const enter = easeOutCubic(clamp(elapsed / 0.85, 0, 1));
  const info = createRoundedRectPathInfo(cardRect, radius);
  const steps = 160;
  const maxIdx = Math.max(8, Math.round(steps * enter));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = opts.golden ? 'rgba(255, 224, 128, 0.42)' : 'rgba(124, 228, 204, 0.36)';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  for (let i = 0; i <= maxIdx; i++) {
    const pt = sampleRoundedRectAt(info, i / steps);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  ctx.strokeStyle = pal.bodyMid;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  if (!opts.lowPower) {
    for (let i = 0; i < maxIdx; i += 5) {
      const u = i / steps;
      const pt = sampleRoundedRectAt(info, u);
      const shimmer = 0.45 + 0.55 * Math.sin(totalTime * 2.2 - u * 18);
      ctx.fillStyle = i % 10 === 0 ? pal.shimmerA : pal.shimmerB;
      ctx.globalAlpha = 0.35 + shimmer * 0.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * 图鉴详情页主舞台：身体沿着画框四边绕一整圈，猫头探在左上角（完全避开右下角金色切换按钮）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {number} elapsed
 * @param {number} totalTime
 * @param {{ golden?: boolean, lowPower?: boolean, skipFish?: boolean }} [opts]
 */
export function drawJormungandrDexStage(ctx, rect, elapsed, totalTime, opts = {}) {
  if (opts.skipFish) return;
  const enter = easeOutCubic(clamp(elapsed / 0.82, 0, 1));
  const stageAlpha = clamp(elapsed / 0.22, 0, 1);

  // 方案 A：实体蛇身约 15~17px，左上角 head_bite 咬住左直段且右颈无缝接顶直段（猫头约为蛇身 3 倍）
  const bodyPx = clamp(Math.min(rect.w, rect.h) * 0.135, 14.5, 17.5);
  const k = bodyPx / 44;
  const padLeft = Math.max(26, 72 * k);
  const padRight = Math.max(20, 56 * k);
  const padTop = Math.max(34, 98 * k);
  const padBot = Math.max(16, 48 * k);
  const centerRect = {
    x: rect.x + padLeft,
    y: rect.y + padTop,
    w: Math.max(66, rect.w - padLeft - padRight),
    h: Math.max(62, rect.h - padTop - padBot),
  };
  ctx.save();
  ctx.globalAlpha = stageAlpha * clamp(0.25 + enter * 0.75, 0, 1);
  if (
    drawJormungandrTiledLoop(ctx, centerRect, bodyPx, {
      golden: Boolean(opts.golden),
      headBiteTopLeft: true,
      time: totalTime,
    })
  ) {
    ctx.restore();
    return;
  }
  ctx.restore();

  // 分包未加载完时回退程序画法
  const inset = clamp(Math.min(rect.w, rect.h) * 0.125, 11, 15);
  const frameRect = {
    x: rect.x + inset,
    y: rect.y + inset,
    w: Math.max(24, rect.w - inset * 2),
    h: Math.max(24, rect.h - inset * 2),
  };
  const pathInfo = createRoundedRectPathInfo(frameRect, Math.min(18, Math.min(frameRect.w, frameRect.h) * 0.32));
  const bodyHalfW = clamp(Math.min(rect.w, rect.h) * 0.088, 7.2, 10.2);

  // 猫头位于画框左上角，颈部无缝藏进猫头后方，身体顺时针绕顶→右→底→左回到左上角猫头下巴下方
  const steps = Math.max(28, Math.round(76 * Math.max(0.24, enter)));
  const span = 0.84 * Math.max(0.24, enter);
  const startU = 0.035;
  /** @type {Array<{ x: number, y: number, tx: number, ty: number, nx: number, ny: number, halfW: number, u: number }>} */
  const spine = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    // f=0 为尾端（沿着左边缘向上靠近猫头下巴），f=1 为颈部（藏进左上角猫头后方）
    const u = startU + (1 - f) * span;
    const sample = sampleRoundedRectAt(pathInfo, u);
    const wave = Math.sin(totalTime * 2.0 + f * 14) * 1.0;
    const taper = f < 0.14 ? 0.5 + (f / 0.14) * 0.5 : 1.0;
    spine.push({
      x: sample.x + sample.nx * wave,
      y: sample.y + sample.ny * wave,
      tx: -sample.tx,
      ty: -sample.ty,
      nx: sample.nx,
      ny: sample.ny,
      halfW: bodyHalfW * taper,
      u: f,
    });
  }

  ctx.save();
  ctx.globalAlpha = clamp(elapsed / 0.22, 0, 1);

  drawSerpentRibbon(ctx, spine, {
    time: totalTime,
    golden: Boolean(opts.golden),
    finSide: -1,
    finStep: 6,
    scaleSpacing: 7.5,
    drawTail: enter > 0.35,
    lowPower: Boolean(opts.lowPower),
  });

  // 左上角猫头（原图朝右，自然凝视画框中央极光海与自己的盘身；偶尔眨眼）
  const headSize = clamp(Math.min(rect.w, rect.h) * 0.66, 56, 80);
  const headX = rect.x + headSize * 0.48 + 4;
  const headY = rect.y + headSize * 0.44 + 2 + Math.sin(totalTime * 1.9) * 1.5;
  const blinkCycle = totalTime % 5.2;
  const blinking = blinkCycle > 4.95 && blinkCycle < 5.12;

  drawJormungandrHead(ctx, headX, headY, headSize, {
    facing: 1,
    rotation: Math.sin(totalTime * 1.3) * 0.03,
    time: totalTime,
    golden: Boolean(opts.golden),
    blink: blinking,
  });

  ctx.restore();
}
