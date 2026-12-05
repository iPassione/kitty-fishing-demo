// @ts-check
/**
 * 绘本风基础复合控件（按钮、徽章、图文混排行）
 */
import { RARITY_META } from '../core/catfishData.js?v=e72585b2';
import { THEME, RARITY_STARS, RARITY_FALLBACK_META, RARITY_VISUALS, font } from './theme.js?v=e72585b2';
import {
  drawStickerRect,
  fitText,
  measureInlineParts,
  measureTextWidth,
  resolveButtonColors,
  roundRectPath,
} from './canvasUtils.js?v=e72585b2';
import { drawUiIcon, drawVectorStar } from './icons.js?v=e72585b2';

/**
 * 在 (cx, cy) 水平居中绘制图文混排片段
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./canvasUtils.js?v=e72585b2').InlinePart[]} parts
 * @param {number} cx
 * @param {number} cy
 * @param {number} fontSize
 * @param {string} defaultColor
 * @param {number} [gap]
 * @param {number} [defaultWeight]
 */
export function drawInlinePartsCentered(ctx, parts, cx, cy, fontSize, defaultColor, gap = 4, defaultWeight = 700) {
  const totalW = measureInlineParts(ctx, parts, fontSize, gap);
  let cursor = cx - totalW * 0.5;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i > 0) cursor += gap;
    if (part.type === 'icon') {
      const iconSize = part.size || fontSize + 2;
      drawUiIcon(ctx, part.id, cursor + iconSize * 0.5, cy, iconSize, { color: part.color || defaultColor });
      cursor += iconSize;
    } else {
      ctx.font = font(fontSize, part.weight || defaultWeight);
      ctx.fillStyle = part.color || defaultColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(part.text, cursor, cy + THEME.textYOffset);
      cursor += measureTextWidth(ctx, part.text, fontSize);
    }
  }
}

/**
 * 绘制绘本贴纸按钮（支持纯文本或图文混排）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {string | import('./canvasUtils.js?v=e72585b2').InlinePart[]} content
 * @param {{
 *   variant?: 'green'|'orange'|'gold'|'neutral',
 *   pressed?: boolean,
 *   disabled?: boolean,
 *   radius?: number,
 *   fontSize?: number,
 *   shadowOffset?: number,
 *   lineWidth?: number,
 *   paint?: boolean
 * }} [opts]
 */
export function drawButton(ctx, rect, content, opts = {}) {
  const {
    variant = 'green',
    pressed = false,
    disabled = false,
    radius = 10,
    fontSize = 12,
    shadowOffset = 2.5,
    lineWidth = 2,
    paint = true,
  } = opts;

  if (!paint) return;

  const { fill, text: textColor } = resolveButtonColors(variant, pressed, disabled);
  const oy = drawStickerRect(ctx, {
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    r: radius,
    fill,
    stroke: THEME.ink,
    lineWidth,
    shadowOffset,
    pressed,
    disabled,
  });

  const cx = rect.x + rect.w * 0.5;
  const cy = oy + rect.h * 0.5;

  if (typeof content === 'string') {
    ctx.font = font(fontSize, 700);
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fitted = fitText(ctx, content, Math.max(8, rect.w - 12), fontSize);
    ctx.fillText(fitted, cx, cy + THEME.textYOffset);
  } else {
    drawInlinePartsCentered(ctx, content, cx, cy, fontSize, textColor, 3, 700);
  }
}

/**
 * 查询稀有度元信息（优先读 core/catfishData.js 的 RARITY_META，未包含 mythic 时用兜底）
 * @param {string} rarity
 */
export function resolveRarityMeta(rarity) {
  return (
    /** @type {any} */ (RARITY_META)[rarity] ||
    /** @type {any} */ (RARITY_FALLBACK_META)[rarity] ||
    RARITY_META.common
  );
}

/**
 * 绘制稀有度分级边框与光效（对齐 SPECIES_V2.md：rare 蓝细边 / epic 紫边+缓光斑 / legendary 金边+环绕光晕 / mythic 流光边+粒子）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {number} radius
 * @param {string} tier
 * @param {number} time
 * @param {{ isModal?: boolean }} [opts]
 */
export function drawRarityFrame(ctx, rect, radius, tier, time, opts = {}) {
  const vis = /** @type {any} */ (RARITY_VISUALS)[tier] || RARITY_VISUALS.common;
  if (vis.effect === 'none') return;
  const isModal = Boolean(opts.isModal);
  const { x, y, w, h } = rect;

  ctx.save();

  // 1. 内部或外围光效
  if (vis.effect === 'spots') {
    // 珍稀：缓慢移动的柔和紫光斑
    ctx.save();
    roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(2, radius - 1));
    ctx.clip();
    for (let i = 0; i < (isModal ? 4 : 3); i++) {
      const sx = x + w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(time * 0.65 + i * 2.1)));
      const sy = y + h * (0.18 + 0.64 * (0.5 + 0.5 * Math.cos(time * 0.5 + i * 1.7)));
      const sr = (isModal ? 32 : 20) + Math.sin(time * 1.1 + i) * 4;
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr);
        g.addColorStop(0, 'rgba(186, 138, 226, 0.24)');
        g.addColorStop(1, 'rgba(186, 138, 226, 0)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(186, 138, 226, 0.14)';
      }
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (vis.effect === 'halo') {
    // 传说：温暖环绕金色光晕
    const pulse = 0.65 + 0.35 * Math.sin(time * 2.6);
    roundRectPath(ctx, x - 2, y - 2, w + 4, h + 4, radius + 2);
    ctx.strokeStyle = `rgba(255, 209, 102, ${0.26 + pulse * 0.24})`;
    ctx.lineWidth = isModal ? 6 : 4;
    ctx.stroke();
  } else if (vis.effect === 'mythic') {
    // 神话：外环流光晕 + 悬浮微粒
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.0);
    roundRectPath(ctx, x - 2.5, y - 2.5, w + 5, h + 5, radius + 2.5);
    ctx.strokeStyle = `rgba(232, 110, 184, ${0.26 + pulse * 0.28})`;
    ctx.lineWidth = isModal ? 7.5 : 5;
    ctx.stroke();
  }

  // 2. 分级边框描边
  roundRectPath(ctx, x, y, w, h, radius);
  if (vis.effect === 'mythic' && typeof ctx.createLinearGradient === 'function') {
    const shift = Math.sin(time * 1.6) * w * 0.35;
    const grad = ctx.createLinearGradient(x + shift, y, x + w - shift, y + h);
    grad.addColorStop(0, '#f472b6');
    grad.addColorStop(0.35, '#ffd166');
    grad.addColorStop(0.7, '#7dd3fc');
    grad.addColorStop(1, '#c084fc');
    ctx.strokeStyle = grad;
  } else if (vis.effect === 'halo' && typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#f5b841');
    grad.addColorStop(0.5, '#ffe082');
    grad.addColorStop(1, '#d98c2b');
    ctx.strokeStyle = grad;
  } else {
    ctx.strokeStyle = vis.borderColor;
  }
  ctx.lineWidth = isModal ? vis.lineWidth + 0.6 : vis.lineWidth;
  ctx.stroke();

  // 3. 传说/神话边框游走星点粒子
  if (vis.effect === 'halo' || vis.effect === 'mythic') {
    const count = vis.effect === 'mythic' ? (isModal ? 8 : 5) : isModal ? 4 : 2;
    const perim = (w + h) * 2;
    for (let i = 0; i < count; i++) {
      const d = ((time * (vis.effect === 'mythic' ? 52 : 34) + (i * perim) / count) % perim + perim) % perim;
      let px = x;
      let py = y;
      if (d < w) {
        px = x + d;
        py = y;
      } else if (d < w + h) {
        px = x + w;
        py = y + (d - w);
      } else if (d < w * 2 + h) {
        px = x + w - (d - w - h);
        py = y + h;
      } else {
        px = x;
        py = y + h - (d - w * 2 - h);
      }
      const tw = 0.55 + 0.45 * Math.sin(time * 5 + i * 1.9);
      ctx.globalAlpha = 0.5 + tw * 0.5;
      ctx.fillStyle = vis.effect === 'mythic' ? (i % 2 === 0 ? '#fff5c2' : '#fbcfe8') : '#fff3c4';
      ctx.beginPath();
      ctx.arc(px, py, (vis.effect === 'mythic' ? 2.4 : 1.9) * (0.7 + tw * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * 测量并可选绘制稀有度徽章（矢量五角星 + 文字，无边框轻量化）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {string} rarity
 * @param {{ paint?: boolean, compact?: boolean }} [opts]
 * @returns {{ w: number, h: number }}
 */
export function drawRarityBadge(ctx, x, y, rarity, opts = {}) {
  const { paint = true, compact = false } = opts;
  const meta = resolveRarityMeta(rarity);
  const stars = /** @type {any} */ (RARITY_STARS)[rarity] || 1;
  const h = 20;
  const padX = compact ? 5 : 7;
  const starR = compact ? (stars >= 5 ? 2.7 : 3.2) : stars >= 5 ? 3.2 : 3.7;
  const starStep = starR * 2 + (stars >= 5 ? 1.0 : 1.5);
  const starsW = stars * starStep - (stars >= 5 ? 1.0 : 1.5);
  const gap = compact ? 3 : 4;

  ctx.font = font(11, 700);
  const labelW = measureTextWidth(ctx, meta.label, 11);
  const w = Math.ceil(padX * 2 + starsW + gap + labelW);

  if (paint) {
    roundRectPath(ctx, x, y, w, h, h * 0.5);
    ctx.fillStyle = meta.bg;
    ctx.fill();

    const cy = y + h * 0.5;
    for (let i = 0; i < stars; i++) {
      drawVectorStar(ctx, x + padX + starR + i * starStep, cy, starR, meta.color);
    }
    ctx.font = font(11, 700);
    ctx.fillStyle = meta.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.label, x + padX + starsW + gap, cy + THEME.textYOffset);
  }

  return { w, h };
}

/**
 * 测量并可选绘制轻量文本徽章（NEW 图鉴 / 破纪录 / 摆件 / 羁绊等）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {{ bg?: string, color?: string, iconId?: string | null, iconColor?: string, maxWidth?: number, paint?: boolean }} [opts]
 * @returns {{ w: number, h: number }}
 */
export function drawBadge(ctx, x, y, text, opts = {}) {
  const {
    bg = THEME.badgeNewBg,
    color = THEME.badgeNewText,
    iconId = null,
    iconColor = color,
    maxWidth = Infinity,
    paint = true,
  } = opts;
  const h = 20;
  const padX = 7;
  const iconSize = iconId ? 12 : 0;
  const iconGap = iconId ? 4 : 0;

  ctx.font = font(11, 700);
  const availTextW = Number.isFinite(maxWidth) ? Math.max(12, maxWidth - padX * 2 - iconSize - iconGap) : Infinity;
  const display = Number.isFinite(availTextW) ? fitText(ctx, text, availTextW, 11) : text;
  const textW = measureTextWidth(ctx, display, 11);
  const w = Math.min(maxWidth, Math.ceil(padX * 2 + iconSize + iconGap + textW));

  if (paint) {
    roundRectPath(ctx, x, y, w, h, h * 0.5);
    ctx.fillStyle = bg;
    ctx.fill();

    const cy = y + h * 0.5;
    let cursor = x + padX;
    if (iconId) {
      drawUiIcon(ctx, iconId, cursor + iconSize * 0.5, cy, iconSize, { color: iconColor });
      cursor += iconSize + iconGap;
    }
    ctx.font = font(11, 700);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(display, cursor, cy + THEME.textYOffset);
  }

  return { w, h };
}
