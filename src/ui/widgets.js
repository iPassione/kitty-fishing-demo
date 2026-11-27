// @ts-check
/**
 * 绘本风基础复合控件（按钮、徽章、图文混排行）
 */
import { RARITY_META } from '../core/catfishData.js';
import { THEME, RARITY_STARS, font } from './theme.js';
import {
  drawStickerRect,
  fitText,
  measureInlineParts,
  measureTextWidth,
  resolveButtonColors,
  roundRectPath,
} from './canvasUtils.js';
import { drawUiIcon, drawVectorStar } from './icons.js';

/**
 * 在 (cx, cy) 水平居中绘制图文混排片段
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./canvasUtils.js').InlinePart[]} parts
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
 * @param {string | import('./canvasUtils.js').InlinePart[]} content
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
 * 测量并可选绘制稀有度徽章（矢量五角星 + 文字，无边框轻量化）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {keyof typeof RARITY_META} rarity
 * @param {{ paint?: boolean, compact?: boolean }} [opts]
 * @returns {{ w: number, h: number }}
 */
export function drawRarityBadge(ctx, x, y, rarity, opts = {}) {
  const { paint = true, compact = false } = opts;
  const meta = RARITY_META[rarity] || RARITY_META.common;
  const stars = RARITY_STARS[rarity] || 1;
  const h = 20;
  const padX = compact ? 6 : 7;
  const starR = compact ? 3.2 : 3.7;
  const starStep = starR * 2 + 1.5;
  const starsW = stars * starStep - 1.5;
  const gap = 4;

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
