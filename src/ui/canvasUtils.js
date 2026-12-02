// @ts-check
/**
 * Canvas 2D 基础绘图、排版与命中测试工具（零 DOM、零 Emoji、零原生 roundRect 依赖）
 */
import { THEME, font } from './theme.js?v=489f6f6b';

/**
 * 纯 arcTo 圆角矩形路径（兼容缺少 ctx.roundRect 的小游戏内核）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (w <= 0 || h <= 0) return;
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  if (radius <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 绘制绘本贴纸风格矩形（双层偏移投影，避免使用高开销 shadowBlur）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   x: number, y: number, w: number, h: number, r?: number,
 *   fill?: string, stroke?: string, lineWidth?: number,
 *   shadowOffset?: number, pressed?: boolean, disabled?: boolean
 * }} opts
 */
export function drawStickerRect(ctx, opts) {
  const {
    x,
    y,
    w,
    h,
    r = 12,
    fill = THEME.paper,
    stroke = THEME.ink,
    lineWidth = 2,
    shadowOffset = 2.5,
    pressed = false,
    disabled = false,
  } = opts;

  if (!disabled && !pressed && shadowOffset > 0) {
    ctx.fillStyle = THEME.shadow;
    roundRectPath(ctx, x, y + shadowOffset, w, h, r);
    ctx.fill();
  }

  const oy = pressed && !disabled ? y + 1.5 : y;
  roundRectPath(ctx, x, oy, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lineWidth > 0) {
    ctx.strokeStyle = disabled ? THEME.borderDisabled : stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  return oy;
}

/**
 * 绘制虚线（若内核缺少 setLineDash 则安全降级为实线）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {string} [color]
 * @param {number} [lineWidth]
 * @param {number[]} [dash]
 */
export function drawDashedLine(ctx, x1, y1, x2, y2, color = THEME.divider, lineWidth = 1.5, dash = [4, 4]) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  ctx.restore();
}

/**
 * 绘制虚线圆角矩形框
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 * @param {string} stroke
 * @param {string | null} [fill]
 * @param {number} [lineWidth]
 * @param {number[]} [dash]
 */
export function drawDashedRect(ctx, x, y, w, h, r, stroke, fill = null, lineWidth = 2, dash = [5, 4]) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  ctx.restore();
}

/** @param {number} n */
export function fmtNum(n) {
  // 去掉末尾多余的 0：20000 → 2w，35000 → 3.5w，6000000 → 600w
  const trim = (/** @type {string} */ t) => t.replace(/\.?0+$/, '');
  if (n >= 100000) return `${trim((n / 10000).toFixed(1))}w`;
  if (n >= 10000) return `${trim((n / 10000).toFixed(2))}w`;
  return String(Math.floor(n));
}

/** @param {number} sec */
export function fmtCountdown(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * 剥离字符串中的 Emoji / 变体选择符，避免小游戏 Canvas fillText 渲染出方框
 * @param {string} text
 */
export function stripEmoji(text) {
  return String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0E\uFE0F]/gu, '')
    .replace(/^\s+/, '')
    .replace(/\s{2,}/g, ' ');
}

/**
 * 测量文本宽度（在缺少 measureText 的极简 mock 上下文中回退估算）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} [fallbackSize]
 */
export function measureTextWidth(ctx, text, fallbackSize = 12) {
  const str = String(text ?? '');
  if (ctx && typeof ctx.measureText === 'function') {
    return ctx.measureText(str).width;
  }
  let w = 0;
  for (let i = 0; i < str.length; i++) {
    w += str.charCodeAt(i) > 255 ? fallbackSize : fallbackSize * 0.58;
  }
  return w;
}

/**
 * 单行超长文本末尾截断并加省略号
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} [fallbackSize]
 */
export function fitText(ctx, text, maxWidth, fallbackSize = 12) {
  const str = String(text ?? '');
  if (maxWidth <= 0) return '';
  if (measureTextWidth(ctx, str, fallbackSize) <= maxWidth) return str;
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const next = out + str[i];
    if (measureTextWidth(ctx, `${next}…`, fallbackSize) > maxWidth) break;
    out = next;
  }
  return out ? `${out}…` : '…';
}

/** 不允许出现在行首的标点（中文避头尾规则里的“避头”部分） */
const NO_LINE_START = new Set('，。、．！？：；）】》〉」』〕｝”’…,.!?:;)]}%');

/**
 * 中英文混排自动换行，超出 maxLines 时末尾追加省略号
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} [maxLines]
 * @param {number} [fallbackSize]
 * @returns {string[]}
 */
export function wrapText(ctx, text, maxWidth, maxLines = 10, fallbackSize = 12) {
  const raw = String(text ?? '');
  if (!raw || maxWidth <= 0 || maxLines <= 0) return [];

  /** @type {string[]} */
  const lines = [];
  const paragraphs = raw.split('\n');

  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    if (!para) {
      lines.push('');
      continue;
    }
    let current = '';
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const test = current + ch;
      if (current && measureTextWidth(ctx, test, fallbackSize) > maxWidth) {
        // 避头：标点要落到行首时，从上一行末尾带字下来（至少给上一行留一个字）
        const chars = Array.from(current);
        let carry = '';
        while (chars.length > 1 && NO_LINE_START.has((carry + ch)[0])) {
          carry = chars.pop() + carry;
        }
        // 整行几乎全是标点、挪不出合法断点时，按原位置断行
        if (NO_LINE_START.has((carry + ch)[0])) {
          lines.push(current);
          carry = '';
        } else {
          lines.push(chars.join(''));
        }
        current = ch === ' ' ? carry : carry + ch;
        if (lines.length === maxLines) {
          // 当前已满 maxLines，把剩余内容合并到最后一行并截断
          const rest = current + para.slice(i + 1);
          if (rest.trim().length > 0) {
            lines[maxLines - 1] = fitText(ctx, `${lines[maxLines - 1]}${rest}`, maxWidth, fallbackSize);
          }
          return lines;
        }
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    if (lines.length >= maxLines) {
      if (p < paragraphs.length - 1) {
        lines[maxLines - 1] = fitText(ctx, `${lines[maxLines - 1]}…`, maxWidth, fallbackSize);
      }
      return lines.slice(0, maxLines);
    }
  }
  return lines.slice(0, maxLines);
}

/**
 * 绘制单行居中/左对齐文字（统一 middle 基线与微调偏移）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {{ font?: string, color?: string, align?: CanvasTextAlign }} [opts]
 */
export function drawTextLine(ctx, text, x, y, opts = {}) {
  ctx.font = opts.font || font(13, 600);
  ctx.fillStyle = opts.color || THEME.ink;
  ctx.textAlign = opts.align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + THEME.textYOffset);
}

/**
 * 按钮/热区矩形结构
 * @typedef {{ x: number, y: number, w: number, h: number }} Rect
 */

/**
 * 按 UI_SPEC 1.3 将视觉热区扩充至至少 minSize × minSize（默认 40×40）
 * 可选 clampBounds 将扩充后的热区限制在允许范围内（如避让抖音右上角胶囊）
 * @param {Rect} rect
 * @param {number} [minSize]
 * @param {Rect | null} [clampBounds]
 * @returns {Rect}
 */
export function expandHitRect(rect, minSize = 40, clampBounds = null) {
  const w = Math.max(rect.w, minSize);
  const h = Math.max(rect.h, minSize);
  let x = rect.x - (w - rect.w) * 0.5;
  let y = rect.y - (h - rect.h) * 0.5;
  let right = x + w;
  let bottom = y + h;

  if (clampBounds) {
    x = Math.max(clampBounds.x, x);
    y = Math.max(clampBounds.y, y);
    right = Math.min(clampBounds.x + clampBounds.w, right);
    bottom = Math.min(clampBounds.y + clampBounds.h, bottom);
  }
  return {
    x,
    y,
    w: Math.max(0, right - x),
    h: Math.max(0, bottom - y),
  };
}

/**
 * 计算两个矩形的交集（用于裁剪滚动区内的点击热区）
 * @param {Rect} a
 * @param {Rect} b
 * @returns {Rect | null}
 */
export function intersectRect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  if (right <= x || bottom <= y) return null;
  return { x, y, w: right - x, h: bottom - y };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Rect | null | undefined} rect
 */
export function pointInRect(x, y, rect) {
  if (!rect || rect.w <= 0 || rect.h <= 0) return false;
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/**
 * 根据按钮风格获取填充色与文字色
 * @param {'green'|'orange'|'gold'|'neutral'} variant
 * @param {boolean} pressed
 * @param {boolean} disabled
 */
export function resolveButtonColors(variant, pressed, disabled) {
  if (disabled) {
    return { fill: THEME.btnDisabledBg, text: THEME.btnDisabledText };
  }
  if (variant === 'orange') {
    return { fill: pressed ? THEME.accentOrangePress : THEME.accentOrange, text: THEME.btnTextLight };
  }
  if (variant === 'gold') {
    return { fill: pressed ? THEME.accentGoldPress : THEME.accentGold, text: THEME.ink };
  }
  if (variant === 'neutral') {
    return { fill: pressed ? THEME.btnNeutralPress : THEME.btnNeutralBg, text: THEME.ink };
  }
  return { fill: pressed ? THEME.accentGreenPress : THEME.accentGreen, text: THEME.btnTextLight };
}

/**
 * 混排图文片段类型
 * @typedef {{ type: 'text', text: string, color?: string, weight?: number } | { type: 'icon', id: string, size?: number, color?: string }} InlinePart
 */

/**
 * 测量图文混排片段总宽度
 * @param {CanvasRenderingContext2D} ctx
 * @param {InlinePart[]} parts
 * @param {number} fontSize
 * @param {number} [gap]
 */
export function measureInlineParts(ctx, parts, fontSize, gap = 4) {
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i > 0) total += gap;
    if (part.type === 'icon') {
      total += part.size || fontSize + 2;
    } else {
      ctx.font = font(fontSize, part.weight || 700);
      total += measureTextWidth(ctx, part.text, fontSize);
    }
  }
  return total;
}
