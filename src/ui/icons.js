// @ts-check
/**
 * 双轨图标系统（对齐 docs/UI_SPEC.md 第 6 节，彻底去 Emoji 化）：
 * - Tier A：优先使用 assets/ui/*.png 彩铅绘本贴图（getUiImage）与 assets/decor/*.png（getDecorImage）；
 * - Tier B：纯 Canvas 2D 矢量图标（未加载完成时作为 Tier A 自动回退，以及天气/开关/星级等轻量图标）。
 */
import { getDecorImage, getUiImage } from '../render/assetLoader.js?v=489f6f6b';
import { THEME } from './theme.js?v=489f6f6b';
import { roundRectPath } from './canvasUtils.js?v=489f6f6b';

/** @type {Set<string>} */
const TIER_A_UI_KEYS = new Set([
  'icon_shell',
  'icon_purr',
  'tab_fishing',
  'tab_aquarium',
  'tab_book',
  'tab_shop',
  'icon_yarn',
  'icon_map',
  'icon_fish_food',
  'mark_caught',
  'mark_huge',
  'mark_giant',
  'mark_golden',
  'legendary_incense',
  'legendary_video',
  'charm_bell',
  'charm_fish',
  'charm_pearl',
]);

/**
 * 安全绘制已加载图片（按正方形区域等比居中）
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 */
function drawCenteredImage(ctx, img, cx, cy, size) {
  const nw = img.naturalWidth || size;
  const nh = img.naturalHeight || size;
  const aspect = nw / Math.max(1, nh);
  const drawW = aspect >= 1 ? size : size * aspect;
  const drawH = aspect >= 1 ? size / aspect : size;
  ctx.drawImage(img, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);
}

/**
 * 绘制实心五角星（用于稀有度徽章）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {string} [color]
 */
export function drawVectorStar(ctx, cx, cy, r, color = THEME.ink) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 绘制四角星芒（用于离线收益 / 羁绊徽章 / 满级提示）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {string} [color]
 */
function drawSparkle(ctx, cx, cy, r, color = '#f4b942') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.32;
    const ang = -Math.PI / 2 + (i * Math.PI) / 4;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * 绘制 UI 图标（Tier A 贴图就绪用贴图，否则自动回退到 Tier B 纯矢量图标）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} iconId
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @param {{ color?: string, active?: boolean }} [opts]
 */
export function drawUiIcon(ctx, iconId, cx, cy, size, opts = {}) {
  const isTrait = iconId?.startsWith('trait_');
  if (TIER_A_UI_KEYS.has(iconId) || isTrait) {
    const img = getUiImage(/** @type {any} */ (iconId));
    if (img) {
      ctx.save();
      drawCenteredImage(ctx, img, cx, cy, size);
      ctx.restore();
      return;
    }
  }
  drawVectorIcon(ctx, isTrait ? 'heart_outline' : iconId, cx, cy, size, opts);
}

/**
 * 绘制生态缸摆件缩略图（优先用 assets/decor/<id>.png，未就绪用矢量回退）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} decorId
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 */
export function drawDecorThumb(ctx, decorId, cx, cy, size) {
  const img = getDecorImage(decorId);
  if (img) {
    ctx.save();
    drawCenteredImage(ctx, img, cx, cy, size);
    ctx.restore();
    return;
  }

  const r = size * 0.36;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = Math.max(1.4, size * 0.06);

  if (decorId === 'lotus') {
    ctx.fillStyle = '#89b87c';
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.25, r * 0.85, 0.3, Math.PI * 1.9);
    ctx.lineTo(cx, cy + r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8c4d0';
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.2, r * 0.36, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (decorId === 'paper_lantern') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy - r * 0.55);
    ctx.stroke();
    ctx.fillStyle = '#ffcb77';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.1, r * 0.65, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#f7e1d7';
    roundRectPath(ctx, cx - r * 0.85, cy - r * 0.2, r * 1.7, r * 0.9, r * 0.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f4b8c5';
    for (const dx of [-r * 0.45, r * 0.45]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx - r * 0.32, cy - r * 0.2);
      ctx.lineTo(cx + dx, cy - r * 0.85);
      ctx.lineTo(cx + dx + r * 0.32, cy - r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * 纯 Canvas 2D 矢量图标库（Tier B + Tier A 回退）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} id
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @param {{ color?: string, active?: boolean }} [opts]
 */
function drawVectorIcon(ctx, id, cx, cy, size, opts = {}) {
  const s = size * 0.5;
  const ink = opts.color || THEME.ink;
  const lw = Math.max(1.3, size * 0.085);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = lw;

  switch (id) {
    case 'icon_shell': {
      ctx.fillStyle = '#fbd4c5';
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, s * 0.72);
      ctx.lineTo(s * 0.25, s * 0.72);
      ctx.lineTo(s * 0.86, -s * 0.12);
      ctx.arc(0, s * 0.1, s * 0.86, -0.22, Math.PI + 0.22, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = lw * 0.7;
      for (const dx of [-0.36, 0, 0.36]) {
        ctx.beginPath();
        ctx.moveTo(0, s * 0.62);
        ctx.lineTo(s * dx * 1.4, -s * 0.55);
        ctx.stroke();
      }
      break;
    }

    case 'icon_purr': {
      ctx.fillStyle = '#dff3f8';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.3, -s * 0.32, s * 0.24, s * 0.14, -0.6, 0, Math.PI * 2);
      ctx.fill();
      // 小猫爪印
      ctx.fillStyle = '#f28482';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.22, s * 0.24, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [px, py] of [[-0.24, -0.06], [0, -0.16], [0.24, -0.06]]) {
        ctx.beginPath();
        ctx.arc(s * px, s * py, s * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'icon_yarn': {
      ctx.fillStyle = '#f28482';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3e6';
      ctx.lineWidth = Math.max(1.1, lw * 0.75);
      ctx.beginPath();
      ctx.arc(-s * 0.1, 0, s * 0.5, -0.6, 1.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 0.2, -s * 0.05, s * 0.45, 2.2, 4.4);
      ctx.stroke();
      break;
    }

    case 'icon_map': {
      ctx.fillStyle = '#f4e6c8';
      ctx.beginPath();
      ctx.moveTo(-s * 0.82, -s * 0.62);
      ctx.lineTo(-s * 0.25, -s * 0.78);
      ctx.lineTo(s * 0.28, -s * 0.58);
      ctx.lineTo(s * 0.82, -s * 0.75);
      ctx.lineTo(s * 0.82, s * 0.62);
      ctx.lineTo(s * 0.28, s * 0.78);
      ctx.lineTo(-s * 0.25, s * 0.58);
      ctx.lineTo(-s * 0.82, s * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f28482';
      ctx.beginPath();
      ctx.arc(s * 0.28, -s * 0.06, s * 0.17, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'icon_fish_food': {
      // 猫猫鱼粮袋：牛皮纸袋 + 袋口 + 几颗鱼形粮粒
      ctx.fillStyle = '#f2d3a0';
      roundRectPath(ctx, -s * 0.62, -s * 0.42, s * 1.24, s * 1.2, s * 0.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c98a4b';
      roundRectPath(ctx, -s * 0.66, -s * 0.62, s * 1.32, s * 0.26, s * 0.12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e76f51';
      for (const [fx, fy] of [[-0.24, -0.02], [0.2, 0.08], [-0.02, 0.34]]) {
        ctx.beginPath();
        ctx.ellipse(s * fx, s * fy, s * 0.17, s * 0.1, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * (fx - 0.17), s * fy);
        ctx.lineTo(s * (fx - 0.32), s * (fy - 0.09));
        ctx.lineTo(s * (fx - 0.32), s * (fy + 0.09));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'tab_fishing': {
      ctx.strokeStyle = opts.active ? '#fffdf7' : '#8c5f3c';
      ctx.beginPath();
      ctx.moveTo(-s * 0.78, s * 0.68);
      ctx.quadraticCurveTo(-s * 0.2, -s * 0.55, s * 0.65, -s * 0.7);
      ctx.stroke();
      ctx.strokeStyle = opts.active ? '#fffdf7' : ink;
      ctx.lineWidth = Math.max(1, lw * 0.65);
      ctx.beginPath();
      ctx.moveTo(s * 0.65, -s * 0.7);
      ctx.lineTo(s * 0.65, s * 0.05);
      ctx.stroke();
      ctx.fillStyle = '#f28482';
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw * 0.85;
      ctx.beginPath();
      ctx.arc(s * 0.62, s * 0.34, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'tab_aquarium': {
      ctx.fillStyle = '#c8ece6';
      ctx.beginPath();
      ctx.arc(0, s * 0.12, s * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f4a261';
      ctx.beginPath();
      ctx.ellipse(-s * 0.08, s * 0.16, s * 0.32, s * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tab_book': {
      ctx.fillStyle = '#ffe599';
      roundRectPath(ctx, -s * 0.78, -s * 0.72, s * 1.56, s * 1.44, s * 0.2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.68);
      ctx.lineTo(0, s * 0.68);
      ctx.stroke();
      break;
    }

    case 'tab_shop': {
      ctx.fillStyle = '#f4a261';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-s * 0.78, -s * 0.5);
      ctx.lineTo(-s * 0.78, s * 0.5);
      ctx.closePath();
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.78, -s * 0.5);
      ctx.lineTo(s * 0.78, s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe599';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'sound_on':
    case 'sound_off': {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, -s * 0.26);
      ctx.lineTo(-s * 0.32, -s * 0.26);
      ctx.lineTo(s * 0.12, -s * 0.62);
      ctx.lineTo(s * 0.12, s * 0.62);
      ctx.lineTo(-s * 0.32, s * 0.26);
      ctx.lineTo(-s * 0.72, s * 0.26);
      ctx.closePath();
      ctx.fill();
      if (id === 'sound_on') {
        ctx.beginPath();
        ctx.arc(s * 0.14, 0, s * 0.38, -0.75, 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s * 0.14, 0, s * 0.66, -0.78, 0.78);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#d96b6b';
        ctx.lineWidth = lw * 1.15;
        ctx.beginPath();
        ctx.moveTo(-s * 0.68, -s * 0.68);
        ctx.lineTo(s * 0.74, s * 0.74);
        ctx.stroke();
      }
      break;
    }

    case 'sunny': {
      ctx.fillStyle = '#f4b942';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f4b942';
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.58, Math.sin(a) * s * 0.58);
        ctx.lineTo(Math.cos(a) * s * 0.86, Math.sin(a) * s * 0.86);
        ctx.stroke();
      }
      break;
    }

    case 'rainy': {
      ctx.fillStyle = '#e6eef2';
      ctx.strokeStyle = '#7ab3d4';
      ctx.beginPath();
      ctx.arc(-s * 0.28, -s * 0.15, s * 0.34, Math.PI * 0.5, Math.PI * 1.85);
      ctx.arc(s * 0.12, -s * 0.3, s * 0.38, Math.PI * 1.1, Math.PI * 1.95);
      ctx.arc(s * 0.44, -s * 0.12, s * 0.26, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      for (const rx of [-0.4, 0, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(s * rx, s * 0.26);
        ctx.lineTo(s * (rx - 0.16), s * 0.74);
        ctx.stroke();
      }
      break;
    }

    case 'sunset': {
      ctx.fillStyle = '#f08a5d';
      ctx.beginPath();
      ctx.arc(0, s * 0.2, s * 0.62, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-s * 0.84, s * 0.22);
      ctx.lineTo(s * 0.84, s * 0.22);
      ctx.stroke();
      ctx.strokeStyle = '#f4a261';
      ctx.beginPath();
      ctx.moveTo(-s * 0.52, s * 0.52);
      ctx.lineTo(s * 0.52, s * 0.52);
      ctx.stroke();
      break;
    }

    case 'starry': {
      ctx.fillStyle = '#e9c46a';
      ctx.beginPath();
      ctx.arc(-s * 0.1, 0, s * 0.66, 0.55, Math.PI * 1.75);
      ctx.quadraticCurveTo(0, 0, -s * 0.1 + Math.cos(0.55) * s * 0.66, Math.sin(0.55) * s * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawSparkle(ctx, s * 0.46, -s * 0.36, s * 0.3, '#ffe599');
      break;
    }

    case 'decor': {
      ctx.fillStyle = '#d98a5b';
      ctx.beginPath();
      ctx.moveTo(-s * 0.46, s * 0.08);
      ctx.lineTo(s * 0.46, s * 0.08);
      ctx.lineTo(s * 0.34, s * 0.78);
      ctx.lineTo(-s * 0.34, s * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7ec088';
      ctx.beginPath();
      ctx.ellipse(-s * 0.25, -s * 0.26, s * 0.34, s * 0.2, -0.5, 0, Math.PI * 2);
      ctx.ellipse(s * 0.25, -s * 0.32, s * 0.34, s * 0.2, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'hat': {
      ctx.fillStyle = '#f2d084';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.28, s * 0.88, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.22, s * 0.48, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'quest': {
      ctx.fillStyle = '#fffdf8';
      roundRectPath(ctx, -s * 0.68, -s * 0.78, s * 1.36, s * 1.56, s * 0.18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f4a261';
      roundRectPath(ctx, -s * 0.34, -s * 0.9, s * 0.68, s * 0.26, s * 0.1);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#7ec088';
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, s * 0.05);
      ctx.lineTo(-s * 0.1, s * 0.3);
      ctx.lineTo(s * 0.38, -s * 0.26);
      ctx.stroke();
      break;
    }

    case 'star': {
      ctx.restore();
      drawVectorStar(ctx, cx, cy, s * 0.85, ink);
      return;
    }

    case 'sparkle': {
      ctx.restore();
      drawSparkle(ctx, cx, cy, s * 0.85, opts.color || THEME.accentGold);
      return;
    }

    case 'legendary_video': {
      ctx.fillStyle = '#fff4cd';
      roundRectPath(ctx, -s * 0.54, -s * 0.38, s * 1.08, s * 0.76, s * 0.16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-s * 0.13, -s * 0.20);
      ctx.lineTo(s * 0.22, 0);
      ctx.lineTo(-s * 0.13, s * 0.20);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'legendary_incense': {
      ctx.strokeStyle = '#9b604a';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.32);
      ctx.lineTo(0, -s * 0.08);
      ctx.moveTo(0, -s * 0.16);
      ctx.quadraticCurveTo(s * 0.38, -s * 0.30, s * 0.08, -s * 0.49);
      ctx.stroke();
      ctx.fillStyle = '#f2af82';
      roundRectPath(ctx, -s * 0.45, s * 0.26, s * 0.9, s * 0.2, s * 0.08);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'charm_bell': {
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(-s * 0.43, s * 0.15);
      ctx.bezierCurveTo(-s * 0.32, -s * 0.62, s * 0.32, -s * 0.62, s * 0.43, s * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, s * 0.19);
      ctx.lineTo(0, s * 0.46);
      ctx.stroke();
      break;
    }

    case 'charm_fish': {
      ctx.fillStyle = '#9edfd2';
      ctx.beginPath();
      ctx.moveTo(s * 0.18, 0);
      ctx.lineTo(s * 0.52, -s * 0.26);
      ctx.lineTo(s * 0.52, s * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-s * 0.12, 0, s * 0.36, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'charm_pearl': {
      ctx.fillStyle = '#e2cef4';
      ctx.beginPath();
      ctx.arc(0, s * 0.08, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffdf6';
      ctx.beginPath();
      ctx.arc(-s * 0.12, -s * 0.04, s * 0.10, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'chevron_up':
    case 'chevron_down': {
      const dir = id === 'chevron_up' ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(-s * 0.56, -dir * s * 0.24);
      ctx.lineTo(0, dir * s * 0.32);
      ctx.lineTo(s * 0.56, -dir * s * 0.24);
      ctx.stroke();
      break;
    }

    case 'mark_caught': {
      // 小鱼钩图标（钓到）
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.3, size * 0.12);
      ctx.beginPath();
      ctx.moveTo(s * 0.18, -s * 0.72);
      ctx.lineTo(s * 0.18, s * 0.22);
      ctx.arc(-s * 0.14, s * 0.22, s * 0.32, 0, Math.PI, false);
      ctx.lineTo(-s * 0.46, s * 0.02);
      ctx.stroke();
      // 鱼钩顶环
      ctx.beginPath();
      ctx.arc(s * 0.18, -s * 0.72, s * 0.14, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'mark_huge': {
      // 尺子图标（特大）
      ctx.save();
      ctx.rotate(-Math.PI * 0.25);
      ctx.fillStyle = opts.active ? '#f6d38b' : 'transparent';
      roundRectPath(ctx, -s * 0.78, -s * 0.28, s * 1.56, s * 0.56, s * 0.14);
      if (opts.active) ctx.fill();
      ctx.stroke();
      ctx.lineWidth = Math.max(1, lw * 0.7);
      for (const rx of [-0.42, -0.14, 0.14, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(s * rx, -s * 0.26);
        ctx.lineTo(s * rx, s * 0.04);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'mark_giant': {
      // 向上箭头 + 小鱼（巨型）
      ctx.fillStyle = opts.active ? '#8ec59a' : 'transparent';
      ctx.beginPath();
      ctx.ellipse(-s * 0.12, s * 0.26, s * 0.48, s * 0.28, 0, 0, Math.PI * 2);
      if (opts.active) ctx.fill();
      ctx.stroke();
      // 鱼尾
      ctx.beginPath();
      ctx.moveTo(-s * 0.56, s * 0.26);
      ctx.lineTo(-s * 0.84, s * 0.04);
      ctx.lineTo(-s * 0.84, s * 0.48);
      ctx.closePath();
      if (opts.active) ctx.fill();
      ctx.stroke();
      // 右上向上箭头
      ctx.lineWidth = Math.max(1.2, lw * 0.95);
      ctx.beginPath();
      ctx.moveTo(s * 0.54, s * 0.06);
      ctx.lineTo(s * 0.54, -s * 0.7);
      ctx.moveTo(s * 0.26, -s * 0.42);
      ctx.lineTo(s * 0.54, -s * 0.72);
      ctx.lineTo(s * 0.82, -s * 0.42);
      ctx.stroke();
      break;
    }

    case 'mark_golden': {
      // 金色鱼鳞图标（金色个体）
      ctx.fillStyle = opts.active ? '#ffd166' : 'transparent';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.76);
      ctx.quadraticCurveTo(s * 0.76, -s * 0.12, s * 0.54, s * 0.56);
      ctx.quadraticCurveTo(0, s * 0.86, -s * 0.54, s * 0.56);
      ctx.quadraticCurveTo(-s * 0.76, -s * 0.12, 0, -s * 0.76);
      ctx.closePath();
      if (opts.active) ctx.fill();
      ctx.stroke();
      if (opts.active) {
        ctx.fillStyle = '#fff7cc';
        ctx.beginPath();
        ctx.arc(-s * 0.18, -s * 0.18, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'exclamation': {
      ctx.fillStyle = THEME.accentCoral;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.84, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fffdf7';
      ctx.lineWidth = Math.max(1.6, lw * 1.15);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.42);
      ctx.lineTo(0, s * 0.08);
      ctx.stroke();
      ctx.fillStyle = '#fffdf7';
      ctx.beginPath();
      ctx.arc(0, s * 0.4, lw * 0.65, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'camera': {
      // 生态缸拍照相机图标（GEM-02）
      ctx.fillStyle = '#fff8ee';
      roundRectPath(ctx, -s * 0.82, -s * 0.48, s * 1.64, s * 1.16, s * 0.24);
      ctx.fill();
      ctx.stroke();
      // 顶部取景器
      ctx.fillStyle = '#f4b942';
      roundRectPath(ctx, -s * 0.34, -s * 0.74, s * 0.68, s * 0.3, s * 0.12);
      ctx.fill();
      ctx.stroke();
      // 镜头
      ctx.fillStyle = '#8ec9c2';
      ctx.beginPath();
      ctx.arc(0, s * 0.1, s * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 镜头高光
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-s * 0.12, -s * 0.02, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'heart':
    case 'heart_outline': {
      const filled = id === 'heart' || Boolean(opts.active);
      ctx.fillStyle = filled ? (opts.color || '#f28482') : 'transparent';
      ctx.strokeStyle = opts.color && !filled ? opts.color : THEME.ink;
      ctx.lineWidth = Math.max(1.1, lw * 0.85);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.76);
      ctx.bezierCurveTo(-s * 1.18, s * 0.02, -s * 0.78, -s * 0.92, 0, -s * 0.28);
      ctx.bezierCurveTo(s * 0.78, -s * 0.92, s * 1.18, s * 0.02, 0, s * 0.76);
      ctx.closePath();
      if (filled) ctx.fill();
      ctx.stroke();
      break;
    }

    case 'edit': {
      // 铅笔起名图标
      ctx.rotate(-0.65);
      ctx.fillStyle = '#f6c86e';
      roundRectPath(ctx, -s * 0.62, -s * 0.22, s * 1.05, s * 0.44, s * 0.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath();
      ctx.moveTo(s * 0.43, -s * 0.22);
      ctx.lineTo(s * 0.82, 0);
      ctx.lineTo(s * 0.43, s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'dice': {
      // 随机起名骰子图标
      ctx.fillStyle = '#fffdf7';
      roundRectPath(ctx, -s * 0.72, -s * 0.72, s * 1.44, s * 1.44, s * 0.28);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = THEME.ink;
      for (const [dx, dy] of [[-0.32, -0.32], [0.32, 0.32], [0, 0]]) {
        ctx.beginPath();
        ctx.arc(dx * s, dy * s, s * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'wand': {
      // GEM-10 生态缸逗猫棒图标（木柄 + 弯绳 + 彩羽）
      ctx.strokeStyle = opts.active ? '#fff9ee' : THEME.ink;
      ctx.lineWidth = Math.max(1.8, lw * 1.1);
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, s * 0.68);
      ctx.lineTo(s * 0.25, -s * 0.48);
      ctx.stroke();
      // 弯绳
      ctx.lineWidth = Math.max(1.2, lw * 0.75);
      ctx.beginPath();
      ctx.moveTo(s * 0.25, -s * 0.48);
      ctx.quadraticCurveTo(s * 0.68, -s * 0.56, s * 0.52, s * 0.08);
      ctx.stroke();
      // 羽毛
      ctx.fillStyle = opts.active ? '#ffe082' : '#f6a6b7';
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = Math.max(1.1, lw * 0.8);
      ctx.beginPath();
      ctx.ellipse(s * 0.52, s * 0.34, s * 0.24, s * 0.38, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    default: {
      ctx.fillStyle = THEME.accentGold;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}
