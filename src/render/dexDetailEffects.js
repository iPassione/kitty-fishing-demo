// @ts-check
/**
 * GEM-25：图鉴详情页按稀有度定制动效注册表（现有 19 种：珍稀 9 + 传说 7 + 神话 3）
 * - 通用档（普通 / 稀有）：弹性入场 + 轻柔浮动 + 海域背景柔焦一角
 * - 珍稀（9 种）：通用入场 + 海域背景 + 每条专属小动效
 * - 传说（7 种）：独立入场轨迹 + 独立待机动效
 * - 神话（3 种）：整页背景氛围 + 独立舞台背景 + 独立入场 + 独立待机
 *
 * 所有动效均使用纯 Canvas 2D 程序绘制 + 现有立绘/海域背景图，不新增美术；
 * 严格裁剪在舞台/弹窗内，克制不闪烁，不遮挡 320px/430px 文字；
 * 支持 opts.lowPower / opts.reduceParticles 关闭环境粒子。
 */
import { getSceneImageForBiome } from './assetLoader.js?v=e72585b2';
import { drawCatfish } from './catfishDraw.js?v=e72585b2';
import { drawJormungandrDexPageFrame, drawJormungandrDexStage } from './jormungandr.js?v=e72585b2';
import { roundRectPath } from '../ui/canvasUtils.js?v=e72585b2';

export const BIOME_FALLBACK_PALETTES = Object.freeze({
  dandelion_creek: ['#d9efe7', '#a6d2c3', '#7eb2a1'],
  sakura_lake: ['#f8dfe9', '#e8bfd0', '#cf9bb2'],
  coral_reef: ['#d3edf6', '#9fd2e5', '#73b2cc'],
  starlight_sea: ['#252c52', '#171d3a', '#0f142b'],
  misty_pool: ['#c5e0d8', '#8eb6ac', '#5f8b82'],
  mist_forest_pool: ['#c5e0d8', '#8eb6ac', '#5f8b82'],
  yunmeng_marsh: ['#dce9e4', '#b4cfc9', '#87ada8'],
  aurora_fjord: ['#162a48', '#2a4a6e', '#58789a'],
});

const BIOME_CORNER_CROPS = Object.freeze({
  dandelion_creek: { sx: 0.14, sy: 0.36, sw: 0.72, sh: 0.44, tint: 'rgba(26, 46, 40, 0.16)' },
  sakura_lake: { sx: 0.12, sy: 0.3, sw: 0.76, sh: 0.46, tint: 'rgba(54, 28, 42, 0.16)' },
  coral_reef: { sx: 0.14, sy: 0.34, sw: 0.72, sh: 0.44, tint: 'rgba(18, 44, 58, 0.18)' },
  starlight_sea: { sx: 0.1, sy: 0.24, sw: 0.8, sh: 0.5, tint: 'rgba(10, 14, 34, 0.22)' },
  misty_pool: { sx: 0.12, sy: 0.32, sw: 0.76, sh: 0.46, tint: 'rgba(20, 42, 38, 0.22)' },
  yunmeng_marsh: { sx: 0.12, sy: 0.28, sw: 0.76, sh: 0.48, tint: 'rgba(24, 42, 44, 0.18)' },
  aurora_fjord: { sx: 0.1, sy: 0.22, sw: 0.8, sh: 0.52, tint: 'rgba(14, 28, 52, 0.22)' },
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

function easeOutBack(t) {
  const u = clamp(t, 0, 1) - 1;
  const c1 = 1.55;
  const c3 = c1 + 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function isLowPower(opts) {
  return Boolean(opts && (opts.lowPower || opts.reduceParticles));
}

const SPRITE_BOX = 72;
/** 记录各海域背景图首次就绪时的 totalTime，避免首次异步加载完成时从渐变硬切到实景 */
const biomeImgReadyAt = new Map();

/** 预热图鉴常用海域背景图（不阻塞首屏，首次打开图鉴详情时并行发起加载） */
export function preloadDexBiomeBackgrounds(primaryBiome) {
  if (primaryBiome) getSceneImageForBiome(primaryBiome);
  for (const id of Object.keys(BIOME_CORNER_CROPS)) {
    if (id !== primaryBiome) getSceneImageForBiome(id);
  }
}

/**
 * 计算鱼体局部归一化锚点 (u, v ∈ [-0.5, 0.5]) 在画布上的实时坐标
 * 完整对齐 drawCatfish 内部呼吸缩放 (breath)、摇摆倾角 (spriteTilt) 与上下浮动 (bobY)，避免挂件与立绘脱节
 * @param {{ cx: number, cy: number, scale: number, rot: number, bobY: number, breath?: number, spriteTilt?: number } | undefined} fish
 * @param {number} u
 * @param {number} v
 */
export function fishAnchorPoint(fish, u, v) {
  if (!fish) return { x: 0, y: 0 };
  const breath = Number.isFinite(fish.breath) ? /** @type {number} */ (fish.breath) : 1;
  const spriteTilt = Number.isFinite(fish.spriteTilt) ? /** @type {number} */ (fish.spriteTilt) : 0;
  const effScale = fish.scale * breath;
  // 先在立绘自身坐标系做 spriteTilt 旋转，再叠加外层入场/待机 rot 与 bobY
  const lx0 = u * SPRITE_BOX * effScale;
  const ly0 = v * SPRITE_BOX * effScale;
  const cs = Math.cos(spriteTilt);
  const ss = Math.sin(spriteTilt);
  const lx1 = lx0 * cs - ly0 * ss;
  const ly1 = lx0 * ss + ly0 * cs + (fish.bobY || 0);
  const c = Math.cos(fish.rot || 0);
  const s = Math.sin(fish.rot || 0);
  return {
    x: fish.cx + lx1 * c - ly1 * s,
    y: fish.cy + lx1 * s + ly1 * c,
  };
}

/** 通用档入场与轻柔浮动变换 */
export function computeCommonTransform(elapsed, totalTime) {
  const p = clamp(elapsed / 0.52, 0, 1);
  const pop = p < 1 ? 0.82 + 0.18 * easeOutBack(p) : 1;
  const enterY = (1 - easeOutCubic(p)) * 12;
  return {
    dx: 0,
    dy: enterY + Math.sin(totalTime * 2.2) * 3,
    scale: pop,
    rot: Math.sin(totalTime * 1.4) * 0.025,
    alpha: clamp(elapsed / 0.22, 0, 1),
  };
}

/**
 * 通用海域柔焦背景一角（取海域背景图局部裁切 + 轻微柔焦与压暗暗角，无图时回退三段渐变；
 * 首次异步就绪时 0.38s 平滑淡入，避免从渐变硬切到实景）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {string} biomeId
 * @param {{ darken?: number, elapsed?: number, totalTime?: number }} [opts]
 */
export function drawBiomeCornerBackdrop(ctx, rect, biomeId, opts = {}) {
  const { x, y, w, h } = rect;
  const palette = /** @type {any} */ (BIOME_FALLBACK_PALETTES)[biomeId] || BIOME_FALLBACK_PALETTES.dandelion_creek;
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(0.55, palette[1]);
    grad.addColorStop(1, palette[2]);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = palette[0];
  }
  ctx.fillRect(x, y, w, h);

  const img = getSceneImageForBiome(biomeId);
  const crop = /** @type {any} */ (BIOME_CORNER_CROPS)[biomeId] || BIOME_CORNER_CROPS.dandelion_creek;
  if (img && img.width > 0 && img.height > 0) {
    const nowT = Number.isFinite(opts.totalTime) ? /** @type {number} */ (opts.totalTime) : 0;
    const elapsed = Number.isFinite(opts.elapsed) ? /** @type {number} */ (opts.elapsed) : 1;
    let imgFade = 1;
    if (!biomeImgReadyAt.has(biomeId)) {
      // 若在弹窗已打开中途（elapsed > 0.08s）才解码完成，从当前时刻平滑淡入；否则视为已就绪
      biomeImgReadyAt.set(biomeId, elapsed > 0.08 ? nowT : nowT - 1);
    }
    const readyAt = biomeImgReadyAt.get(biomeId);
    if (readyAt != null && nowT >= readyAt) {
      imgFade = easeOutCubic(clamp((nowT - readyAt) / 0.38, 0, 1));
    }
    ctx.save();
    const sx = img.width * crop.sx;
    const sy = img.height * crop.sy;
    const sw = img.width * crop.sw;
    const sh = img.height * crop.sh;
    // 轻微两次错位半透明叠加模拟柔焦，不依赖可能掉帧的 ctx.filter blur
    ctx.globalAlpha = 0.86 * imgFade;
    ctx.drawImage(img, sx, sy, sw, sh, x - 4, y - 4, w + 8, h + 8);
    ctx.globalAlpha = 0.26 * imgFade;
    ctx.drawImage(img, sx, sy, sw, sh, x - 1, y - 6, w + 10, h + 10);
    ctx.restore();
  }

  // 压暗一层柔光暗角，突出前景立绘
  ctx.save();
  ctx.fillStyle = crop.tint;
  ctx.fillRect(x, y, w, h);
  const extraDarken = Number(opts.darken) || 0;
  if (extraDarken > 0) {
    ctx.fillStyle = `rgba(12, 18, 32, ${clamp(extraDarken, 0, 0.65).toFixed(3)})`;
    ctx.fillRect(x, y, w, h);
  }
  if (typeof ctx.createRadialGradient === 'function') {
    const vig = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, Math.min(w, h) * 0.22, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(255, 252, 245, 0.08)');
    vig.addColorStop(1, 'rgba(18, 22, 36, 0.24)');
    ctx.fillStyle = vig;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** 绘制柔和四角星芒 */
function drawSparkleStar(ctx, cx, cy, r, color, alpha = 1) {
  if (alpha <= 0.01 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.28;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 绘制飘落花瓣（樱花 / 桂花通用） */
function drawPetal(ctx, cx, cy, rx, ry, rot, color, alpha = 0.85) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 绘制极光峡湾六角雪花 */
function drawSnowflake(ctx, cx, cy, r, rot, alpha = 0.85) {
  if (alpha <= 0.01 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.strokeStyle = '#eef8ff';
  ctx.lineWidth = Math.max(0.9, r * 0.26);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.beginPath();
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(dx, dy);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.8, r * 0.28), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// 珍稀（9 种）：通用入场 + 海域背景 + 每条专属小动效
// ============================================================================

const EPIC_EFFECTS = {
  /** 布偶水母：蓬松长毛随水轻飘 + 樱花瓣拂过毛尖 */
  ragdoll_jelly: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.56;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 245, 232, 0.55)';
      ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        const bx = cx + i * 11;
        const sway1 = Math.sin(totalTime * 1.9 + i * 0.8) * 7;
        const sway2 = Math.sin(totalTime * 1.9 + i * 0.8 - 1.1) * 10;
        ctx.lineWidth = i === 0 ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.moveTo(bx, cy + 4);
        ctx.quadraticCurveTo(bx + sway1, cy + 22, bx + sway2, rect.y + rect.h - 4);
        ctx.stroke();
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        for (let i = 0; i < 3; i++) {
          const p = (totalTime * 0.14 + i * 0.34) % 1;
          const px = rect.x + rect.w * (0.2 + p * 0.65);
          const py = rect.y + rect.h * (0.26 + i * 0.22) + Math.sin(totalTime * 1.8 + i * 2) * 6;
          drawPetal(ctx, px, py, 3.8, 2.1, totalTime * 0.9 + i, '#ffd7e3', Math.sin(p * Math.PI) * 0.78);
        }
      }
    },
  },

  /** 波斯神仙鱼：柔和长鳍丝带光影 + 托起迟落樱花 */
  persian_angelfish: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.52;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 242, 248, 0.45)';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 2; i++) {
        const yOff = (i === 0 ? -12 : 12);
        const wave = Math.sin(totalTime * 2.1 + i * 1.5) * 6;
        ctx.beginPath();
        ctx.moveTo(cx + 8, cy + yOff);
        ctx.quadraticCurveTo(cx + 38, cy + yOff + wave, cx + 66, cy + yOff - wave * 0.7);
        ctx.stroke();
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        for (let i = 0; i < 3; i++) {
          const p = (totalTime * 0.16 + i * 0.33) % 1;
          const px = rect.x + rect.w * (0.28 + i * 0.22) + Math.sin(totalTime * 1.4 + i) * 8;
          const py = rect.y + rect.h * (0.85 - p * 0.65);
          drawPetal(ctx, px, py, 3.6, 2.0, -0.4 + Math.sin(totalTime + i) * 0.4, '#ffc6da', Math.sin(p * Math.PI) * 0.82);
        }
      }
    },
  },

  /** 阿比彗星鳗：亮尾彗星拖光 + 三颗星影微闪 */
  abyssinian_comet: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const cx = rect.x + rect.w * 0.52;
      const cy = rect.y + rect.h * 0.52;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(cx + 8, cy, rect.x + rect.w - 8, cy);
        grad.addColorStop(0, 'rgba(154, 232, 255, 0.58)');
        grad.addColorStop(0.55, 'rgba(255, 224, 138, 0.34)');
        grad.addColorStop(1, 'rgba(255, 224, 138, 0)');
        ctx.strokeStyle = grad;
      } else {
        ctx.strokeStyle = 'rgba(154, 232, 255, 0.45)';
      }
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + 8, cy);
      ctx.quadraticCurveTo(cx + 42, cy + Math.sin(totalTime * 3.1) * 8, rect.x + rect.w - 12, cy - 4);
      ctx.stroke();
      ctx.restore();
      if (!isLowPower(opts)) {
        const anchors = [
          [0.24, 0.28],
          [0.74, 0.26],
          [0.8, 0.66],
        ];
        for (let i = 0; i < anchors.length; i++) {
          const pulse = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(totalTime * 2.4 + i * 2.1));
          drawSparkleStar(ctx, rect.x + rect.w * anchors[i][0], rect.y + rect.h * anchors[i][1], 4.2, '#e6f8ff', pulse * 0.85);
        }
      }
    },
  },

  /** 星云孟买鱼：幽蓝紫星云柔涡 + 双星眨眼微光 */
  nebula_bombay: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const g1 = ctx.createRadialGradient(
          cx - 18 + Math.cos(totalTime * 0.7) * 6,
          cy - 4 + Math.sin(totalTime * 0.7) * 4,
          4,
          cx - 12,
          cy,
          56
        );
        g1.addColorStop(0, 'rgba(156, 126, 255, 0.34)');
        g1.addColorStop(0.6, 'rgba(92, 168, 255, 0.14)');
        g1.addColorStop(1, 'rgba(40, 48, 110, 0)');
        ctx.fillStyle = g1;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        const blink = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(totalTime * 1.9), 2);
        drawSparkleStar(ctx, rect.x + rect.w * 0.22, rect.y + rect.h * 0.32, 3.8, '#d8d4ff', blink * 0.85);
        drawSparkleStar(ctx, rect.x + rect.w * 0.78, rect.y + rect.h * 0.38, 3.4, '#b8e2ff', blink * 0.75);
      }
    },
  },

  /** 德文卷毛海马：水藻摇曳 + 藻尖挂着晃动的小星星 */
  devon_seahorse: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 214, 184, 0.48)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      const stems = [0.16, 0.82];
      for (let i = 0; i < stems.length; i++) {
        const bx = rect.x + rect.w * stems[i];
        const sway = Math.sin(totalTime * 1.8 + i * 1.9) * 7;
        const tipX = bx + sway;
        const tipY = rect.y + rect.h * (i === 0 ? 0.26 : 0.32);
        ctx.beginPath();
        ctx.moveTo(bx, rect.y + rect.h);
        ctx.quadraticCurveTo(bx - sway * 0.5, rect.y + rect.h * 0.64, tipX, tipY);
        ctx.stroke();
        if (!isLowPower(opts)) {
          const glow = 0.55 + 0.45 * Math.sin(totalTime * 2.5 + i * 2.4);
          drawSparkleStar(ctx, tipX, tipY - 2, 4.4, '#ffe599', glow);
        }
      }
      ctx.restore();
    },
  },

  /** 挪威森林狗鱼：深潭绿雾缓缓流过 + 边缘长水草轻摆 */
  forest_pike: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime) {
      ctx.save();
      ctx.strokeStyle = 'rgba(72, 126, 108, 0.42)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const bx = rect.x + (i < 2 ? 14 + i * 14 : rect.w - 14 - (i - 2) * 14);
        const sway = Math.sin(totalTime * 1.4 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(bx, rect.y + rect.h);
        ctx.quadraticCurveTo(bx + sway, rect.y + rect.h * 0.65, bx + sway * 1.4, rect.y + rect.h * 0.32);
        ctx.stroke();
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime) {
      const drift = Math.sin(totalTime * 0.75) * 16;
      ctx.save();
      ctx.fillStyle = 'rgba(218, 240, 232, 0.2)';
      ctx.beginPath();
      ctx.ellipse(rect.x + rect.w * 0.34 + drift, rect.y + rect.h * 0.84, rect.w * 0.36, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(rect.x + rect.w * 0.68 - drift * 0.8, rect.y + rect.h * 0.88, rect.w * 0.32, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
  },

  /** 孟加拉虎纹鲶：暖金夜眼微光脉动 + 潭底落叶轻旋 */
  bengal_catfish: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const pulse = 0.5 + 0.5 * Math.sin(totalTime * 2.0);
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const cx = rect.x + rect.w * 0.46;
        const cy = rect.y + rect.h * 0.46;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
        g.addColorStop(0, `rgba(255, 212, 108, ${(0.28 * pulse).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 212, 108, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        for (let i = 0; i < 3; i++) {
          const lx = rect.x + rect.w * (0.2 + i * 0.28) + Math.sin(totalTime * 0.9 + i * 2) * 8;
          const ly = rect.y + rect.h * 0.84 + Math.cos(totalTime * 1.1 + i) * 3;
          drawPetal(ctx, lx, ly, 5.2, 2.3, Math.sin(totalTime * 0.8 + i) * 0.6, '#c89b5e', 0.48);
        }
      }
    },
  },

  /** 埃及猫莲灯鱼：头顶粉金莲花灯呼吸明暗 + 水底圆光斑（锁定立绘双耳间莲花位置） */
  mau_lotus_lantern: {
    tier: 'epic',
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      const breathe = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(totalTime * 2.1));
      const anchor = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.26, -0.15)
        : { x: rect.x + rect.w * 0.58, y: rect.y + rect.h * 0.35 };
      const lx = anchor.x;
      const ly = anchor.y;
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
        glow.addColorStop(0, `rgba(255, 232, 238, ${(0.64 * breathe).toFixed(3)})`);
        glow.addColorStop(0.45, `rgba(255, 178, 198, ${(0.28 * breathe).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(255, 178, 198, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      // 水底柔和圆斑投影（落在莲灯正下方水域）
      ctx.fillStyle = `rgba(255, 236, 210, ${(0.22 * breathe).toFixed(3)})`;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.ellipse(lx + i * 16, rect.y + rect.h - 10, 6.5 - Math.abs(i) * 1.4, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
  },

  /** 拉邦龙须鱼：细雨斜纹 + 支点锁死在右侧卷须尖端的悬挂水珠（贴须轻摆不留缝） */
  laperm_whisker_fish: {
    tier: 'epic',
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (opts?.skipFish) return;
      ctx.save();
      // 锁定立绘右侧上下两缕卷须内弯尖端
      const whiskerAnchors = [
        [0.425, 0.015],
        [0.37, 0.115],
      ];
      for (let i = 0; i < whiskerAnchors.length; i++) {
        const pt = opts?.fish
          ? fishAnchorPoint(opts.fish, whiskerAnchors[i][0], whiskerAnchors[i][1])
          : { x: rect.x + rect.w * 0.66, y: rect.y + rect.h * (0.5 + i * 0.09) };
        const swing = Math.sin(totalTime * 2.8 + i * 1.4) * 0.14;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(swing);
        // 泪滴顶部直接紧贴须尖支点 (0, 0)，向下轻垂 4.4px
        ctx.fillStyle = 'rgba(228, 249, 255, 0.86)';
        ctx.strokeStyle = 'rgba(96, 158, 178, 0.78)';
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(0, -0.4);
        ctx.quadraticCurveTo(2.7, 2.2, 2.2, 3.8);
        ctx.arc(0, 3.8, 2.2, 0, Math.PI, false);
        ctx.quadraticCurveTo(-2.7, 2.2, 0, -0.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 水珠高光点
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.beginPath();
        ctx.arc(-0.7, 3.2, 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (!isLowPower(opts)) {
        ctx.strokeStyle = 'rgba(235, 248, 252, 0.36)';
        ctx.lineWidth = 1.1;
        for (let i = 0; i < 5; i++) {
          const p = (totalTime * 0.45 + i * 0.21) % 1;
          const rx = rect.x + rect.w * (0.14 + i * 0.18) - p * 8;
          const ry = rect.y + p * (rect.h - 14);
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 3, ry + 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    },
  },

  /** GEM-26 极光峡湾珍稀：猞猁冰鱼——半透明冰晶棱光缓缓扫过鱼身 + 双耳尖黑毛旁冷冽冰霜闪烁 */
  lynx_icefish: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const sweep = (totalTime * 0.28) % 1;
      const bx = rect.x - rect.w * 0.2 + sweep * (rect.w * 1.4);
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const prism = ctx.createLinearGradient(bx - 28, rect.y, bx + 28, rect.y + rect.h);
        prism.addColorStop(0, 'rgba(182, 240, 255, 0)');
        prism.addColorStop(0.45, 'rgba(186, 242, 255, 0.24)');
        prism.addColorStop(0.55, 'rgba(222, 214, 255, 0.18)');
        prism.addColorStop(1, 'rgba(182, 240, 255, 0)');
        ctx.fillStyle = prism;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        for (let i = 0; i < 4; i++) {
          const cx = rect.x + rect.w * (0.18 + i * 0.2) + Math.sin(totalTime * 1.2 + i * 1.6) * 5;
          const cy = rect.y + rect.h * (0.28 + (i % 2) * 0.42);
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(totalTime * 2.4 + i * 1.9));
          drawSparkleStar(ctx, cx, cy, 3.6, '#d8f4ff', tw * 0.78);
        }
      }
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (opts?.skipFish || isLowPower(opts)) return;
      // 呼应立绘双耳尖两撮黑毛的冰晶微芒
      const tufts = [
        [0.145, -0.135],
        [0.315, -0.135],
      ];
      for (let i = 0; i < tufts.length; i++) {
        const pt = opts?.fish
          ? fishAnchorPoint(opts.fish, tufts[i][0], tufts[i][1])
          : { x: rect.x + rect.w * (0.58 + i * 0.1), y: rect.y + rect.h * 0.34 };
        const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(totalTime * 2.9 + i * 2.2));
        drawSparkleStar(ctx, pt.x, pt.y, 4.2, '#e8fbff', pulse * 0.85);
      }
    },
  },

  /** GEM-26 极光峡湾珍稀：卷毛鮟鱇——锁定头前小灯笼的暖橘金呼吸明暗 + 趋光冰尘轻舞 */
  rex_anglerfish: {
    tier: 'epic',
    drawBehindFish(ctx, rect, _elapsed, totalTime, opts) {
      const lamp = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.34, -0.09)
        : { x: rect.x + rect.w * 0.68, y: rect.y + rect.h * 0.42 };
      const breathe = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(totalTime * 2.3));
      ctx.save();
      ctx.fillStyle = 'rgba(12, 22, 42, 0.28)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(lamp.x, lamp.y, 3, lamp.x, lamp.y, 58);
        g.addColorStop(0, `rgba(255, 226, 138, ${(0.56 * breathe).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(255, 186, 92, ${(0.22 * breathe).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 186, 92, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (opts?.skipFish) return;
      const lamp = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.34, -0.09)
        : { x: rect.x + rect.w * 0.68, y: rect.y + rect.h * 0.42 };
      const breathe = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(totalTime * 2.3));
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const core = ctx.createRadialGradient(lamp.x, lamp.y, 1, lamp.x, lamp.y, 18);
        core.addColorStop(0, `rgba(255, 248, 206, ${(0.58 * breathe).toFixed(3)})`);
        core.addColorStop(1, 'rgba(255, 210, 108, 0)');
        ctx.fillStyle = core;
        ctx.fillRect(lamp.x - 20, lamp.y - 20, 40, 40);
      }
      ctx.restore();
      if (!isLowPower(opts)) {
        for (let i = 0; i < 4; i++) {
          const ang = totalTime * 1.4 + i * (Math.PI * 0.5);
          const rad = 11 + (i % 2) * 7 + Math.sin(totalTime * 2 + i) * 2.5;
          const px = lamp.x + Math.cos(ang) * rad;
          const py = lamp.y + Math.sin(ang) * rad * 0.72;
          drawSparkleStar(ctx, px, py, 2.4, '#ffeaa0', 0.45 + 0.45 * breathe);
        }
      }
    },
  },
};

// ============================================================================
// 传说（7 种）：独立入场轨迹 + 独立待机动效
// ============================================================================

const LEGENDARY_EFFECTS = {
  /** 黑猫灯笼鱼：先由右侧头顶提灯亮起暖光，随鱼身入场与待机漂动，单一光源不分裂 */
  blackcat_lantern: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime) {
      const p = easeOutCubic(clamp((elapsed - 0.12) / 0.64, 0, 1));
      return {
        dx: (1 - p) * 18,
        dy: Math.sin(totalTime * 1.9) * 3,
        scale: 0.9 + 0.1 * p,
        rot: Math.sin(totalTime * 1.2) * 0.025,
        alpha: clamp((elapsed - 0.08) / 0.45, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime, opts) {
      // 深海夜幕压暗，突出右侧提灯照明一角
      ctx.save();
      ctx.fillStyle = 'rgba(8, 12, 26, 0.46)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      const lampOn = easeOutCubic(clamp(elapsed / 0.45, 0, 1));
      const breathe = 0.88 + 0.12 * Math.sin(totalTime * 2.3);
      const lamp = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.38, -0.15)
        : { x: rect.x + rect.w * 0.64, y: rect.y + rect.h * 0.36 };
      if (typeof ctx.createRadialGradient === 'function') {
        const cone = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y + 6, Math.max(rect.w, rect.h) * 0.62);
        cone.addColorStop(0, `rgba(255, 228, 138, ${(0.58 * lampOn * breathe).toFixed(3)})`);
        cone.addColorStop(0.38, `rgba(255, 192, 94, ${(0.24 * lampOn * breathe).toFixed(3)})`);
        cone.addColorStop(1, 'rgba(255, 192, 94, 0)');
        ctx.fillStyle = cone;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, elapsed, totalTime, opts) {
      const lampOn = easeOutCubic(clamp(elapsed / 0.45, 0, 1));
      if (lampOn <= 0.05) return;
      const lamp = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.38, -0.15)
        : { x: rect.x + rect.w * 0.64, y: rect.y + rect.h * 0.36 };
      // 提灯中心柔和内光晕
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const core = ctx.createRadialGradient(lamp.x, lamp.y, 1, lamp.x, lamp.y, 20);
        core.addColorStop(0, `rgba(255, 245, 196, ${(0.45 * lampOn).toFixed(3)})`);
        core.addColorStop(1, 'rgba(255, 214, 118, 0)');
        ctx.fillStyle = core;
        ctx.fillRect(lamp.x - 22, lamp.y - 22, 44, 44);
      }
      ctx.restore();
      if (isLowPower(opts)) return;
      for (let i = 0; i < 4; i++) {
        const p = (totalTime * 0.22 + i * 0.25) % 1;
        const mx = lamp.x + (i - 1.5) * 14 + Math.sin(totalTime * 1.6 + i) * 5;
        const my = lamp.y + 24 - p * 38;
        drawSparkleStar(ctx, mx, my, 2.6, '#ffe69a', Math.sin(p * Math.PI) * 0.72 * lampOn);
      }
    },
  },

  /** 银渐层星鲸：从星海平波缓缓上浮，待机呼出一弯上升星弧 */
  silver_star_whale: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = easeOutCubic(clamp(elapsed / 0.78, 0, 1));
      return {
        dx: 0,
        dy: (1 - p) * (rect.h * 0.34) + Math.sin(totalTime * 1.6) * 3.5,
        scale: 0.88 + 0.12 * p,
        rot: (1 - p) * -0.06 + Math.sin(totalTime * 1.1) * 0.02,
        alpha: clamp(elapsed / 0.3, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      const p = clamp(elapsed / 0.85, 0, 1);
      ctx.save();
      // 平静星海水面波纹
      const wy = rect.y + rect.h * 0.78;
      ctx.strokeStyle = `rgba(216, 236, 255, ${(0.28 + 0.16 * (1 - p)).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 2; i++) {
        const rx = rect.w * (0.26 + i * 0.14) + Math.sin(totalTime * 1.3 + i) * 5;
        ctx.beginPath();
        ctx.ellipse(rect.x + rect.w * 0.5, wy + i * 7, rx, 4.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 5; i++) {
        const p = (totalTime * 0.24 + i * 0.2) % 1;
        const sx = rect.x + rect.w * 0.44 + Math.sin(p * Math.PI * 1.2 + i) * 28;
        const sy = rect.y + rect.h * (0.58 - p * 0.48);
        drawSparkleStar(ctx, sx, sy, 3.2 + (i % 2), '#fff1b8', Math.sin(p * Math.PI) * 0.85);
      }
    },
  },

  /** 金渐层皇冠鲟：金冠微光破雾游入，身旁流淌金色水路 */
  chinchilla_sturgeon: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = easeOutCubic(clamp(elapsed / 0.75, 0, 1));
      return {
        dx: -(1 - p) * (rect.w * 0.22),
        dy: Math.sin(totalTime * 1.8) * 2.5,
        scale: 0.9 + 0.1 * p,
        rot: Math.sin(totalTime * 1.2) * 0.018,
        alpha: clamp(elapsed / 0.28, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      const p = easeOutCubic(clamp(elapsed / 0.65, 0, 1));
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.42;
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const halo = ctx.createRadialGradient(cx, cy - 10, 4, cx, cy, rect.w * 0.44);
        halo.addColorStop(0, `rgba(255, 226, 132, ${(0.42 * p).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(255, 212, 102, ${(0.14 * p).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(255, 212, 102, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      // 柔和金色水路波纹
      ctx.strokeStyle = 'rgba(255, 224, 140, 0.36)';
      ctx.lineWidth = 1.6;
      const waveY = rect.y + rect.h * 0.72;
      ctx.beginPath();
      ctx.moveTo(rect.x + 12, waveY);
      ctx.quadraticCurveTo(cx, waveY + Math.sin(totalTime * 2.1) * 6, rect.x + rect.w - 12, waveY);
      ctx.stroke();
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      const pulse = 0.5 + 0.5 * Math.sin(totalTime * 2.6);
      drawSparkleStar(ctx, rect.x + rect.w * 0.46, rect.y + rect.h * 0.22, 5.2, '#ffe896', 0.5 + 0.45 * pulse);
      drawSparkleStar(ctx, rect.x + rect.w * 0.62, rect.y + rect.h * 0.3, 3.4, '#fff4cc', 0.4 + 0.45 * (1 - pulse));
    },
  },

  /** 梵猫银龙鱼：春水跃弧入场 + 落樱与银鳞碎光 */
  van_arowana: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.78, 0, 1);
      const jump = p < 1 ? -Math.sin(p * Math.PI) * (rect.h * 0.24) + (1 - easeOutCubic(p)) * 18 : 0;
      return {
        dx: -(1 - easeOutCubic(p)) * 22,
        dy: jump + Math.sin(totalTime * 2.2) * 3,
        scale: 0.88 + 0.12 * easeOutCubic(p),
        rot: p < 1 ? Math.cos(p * Math.PI) * -0.18 * (1 - p * 0.5) : Math.sin(totalTime * 1.5) * 0.03,
        alpha: clamp(elapsed / 0.2, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed) {
      const p = clamp(elapsed / 0.78, 0, 1);
      if (p < 0.98) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 244, 248, ${(0.55 * Math.sin(p * Math.PI)).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rect.x + rect.w * 0.5, rect.y + rect.h * 0.78, 18 + p * 46, 5 + p * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 4; i++) {
        const p = (totalTime * 0.2 + i * 0.26) % 1;
        const px = rect.x + rect.w * (0.15 + p * 0.72);
        const py = rect.y + rect.h * (0.2 + (i % 3) * 0.24) + Math.sin(totalTime * 2.2 + i) * 6;
        drawPetal(ctx, px, py, 4.0, 2.2, totalTime + i, '#ffd0e0', Math.sin(p * Math.PI) * 0.82);
      }
      const glint = Math.pow(0.5 + 0.5 * Math.sin(totalTime * 3.0), 3);
      drawSparkleStar(ctx, rect.x + rect.w * 0.58, rect.y + rect.h * 0.44, 4.8, '#ffffff', glint * 0.85);
    },
  },

  /** 加菲跃门金鲤：从下往上跃过一道水雾龙门虚影，待机保留淡金龙门与上升金雾 */
  exotic_dragongate_carp: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.85, 0, 1);
      const leap = p < 1 ? (1 - easeOutCubic(p)) * (rect.h * 0.42) - Math.sin(p * Math.PI) * (rect.h * 0.2) : 0;
      return {
        dx: 0,
        dy: leap + Math.sin(totalTime * 2.0) * 3,
        scale: 0.84 + 0.16 * easeOutBack(p),
        rot: p < 1 ? -0.22 * Math.sin(p * Math.PI) : Math.sin(totalTime * 1.3) * 0.025,
        alpha: clamp(elapsed / 0.18, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      const gateAlpha = 0.28 + 0.18 * easeOutCubic(clamp(elapsed / 0.6, 0, 1)) + 0.06 * Math.sin(totalTime * 1.8);
      const cx = rect.x + rect.w * 0.5;
      const baseY = rect.y + rect.h - 6;
      const topY = rect.y + 12;
      const pillarHalf = Math.min(54, rect.w * 0.24);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 222, 132, ${clamp(gateAlpha, 0, 0.72).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      // 龙门双柱与拱梁虚影
      ctx.beginPath();
      ctx.moveTo(cx - pillarHalf, baseY);
      ctx.lineTo(cx - pillarHalf, topY + 12);
      ctx.moveTo(cx + pillarHalf, baseY);
      ctx.lineTo(cx + pillarHalf, topY + 12);
      ctx.moveTo(cx - pillarHalf - 10, topY + 14);
      ctx.quadraticCurveTo(cx, topY - 2, cx + pillarHalf + 10, topY + 14);
      ctx.moveTo(cx - pillarHalf - 5, topY + 23);
      ctx.lineTo(cx + pillarHalf + 5, topY + 23);
      ctx.stroke();
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 4; i++) {
        const p = (totalTime * 0.28 + i * 0.25) % 1;
        const sx = rect.x + rect.w * (0.34 + i * 0.11) + Math.sin(totalTime * 2 + i) * 5;
        const sy = rect.y + rect.h * (0.88 - p * 0.68);
        drawSparkleStar(ctx, sx, sy, 3.0, '#ffe394', Math.sin(p * Math.PI) * 0.8);
      }
    },
  },

  /** 安哥拉广寒鲂：自银月清辉轻落入场，身旁缓缓飘落金色桂花 */
  angora_moonpalace_bream: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = easeOutCubic(clamp(elapsed / 0.8, 0, 1));
      return {
        dx: (1 - p) * 16,
        dy: -(1 - p) * (rect.h * 0.24) + Math.sin(totalTime * 1.8) * 3,
        scale: 0.9 + 0.1 * p,
        rot: Math.sin(totalTime * 1.3) * 0.025,
        alpha: clamp(elapsed / 0.3, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      const moonAlpha = 0.72 * easeOutCubic(clamp(elapsed / 0.55, 0, 1));
      const mx = rect.x + rect.w * 0.78;
      const my = rect.y + rect.h * 0.28;
      const r = Math.min(22, rect.h * 0.2);
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const halo = ctx.createRadialGradient(mx, my, r * 0.4, mx, my, r * 2.4);
        halo.addColorStop(0, `rgba(246, 250, 255, ${(0.52 * moonAlpha).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(220, 236, 255, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.fillStyle = `rgba(252, 250, 240, ${(0.88 * moonAlpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, r + Math.sin(totalTime * 1.4) * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      // 飘落小桂花（4 瓣暖金小花）
      for (let i = 0; i < 5; i++) {
        const p = (totalTime * 0.17 + i * 0.2) % 1;
        const gx = rect.x + rect.w * (0.2 + i * 0.15) - p * 18 + Math.sin(totalTime * 2 + i) * 6;
        const gy = rect.y + p * (rect.h - 6);
        const alpha = Math.sin(p * Math.PI) * 0.88;
        drawPetal(ctx, gx, gy, 2.8, 1.8, totalTime + i, '#ffd978', alpha);
        drawPetal(ctx, gx, gy, 1.8, 2.8, totalTime + i, '#ffe7a0', alpha);
      }
    },
  },

  /** 索马里文鳐：展翼滑翔连续收进待机（C1 位置与速度无缝衔接），双翼青金流光沿飞行轨迹掠出 */
  somali_wenyao: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.95, 0, 1);
      // 二次衰减保证 p=1 处偏移与导数均为 0，入场滑翔无缝过渡到待机
      const decay = (1 - p) * (1 - p);
      const ang = p * Math.PI * 1.5;
      const idleDx = Math.sin(totalTime * 1.15) * 9;
      const idleDy = Math.sin(totalTime * 2.3) * 3.5;
      const idleRot = Math.cos(totalTime * 1.15) * 0.045;
      return {
        dx: idleDx - Math.cos(ang) * (rect.w * 0.2) * decay,
        dy: idleDy - Math.sin(ang) * (rect.h * 0.18) * decay,
        scale: 0.84 + 0.16 * (1 - decay),
        rot: idleRot - Math.sin(ang) * 0.12 * decay,
        alpha: clamp(elapsed / 0.22, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      const baseX = rect.x + rect.w * 0.5;
      const baseY = rect.y + rect.h * 0.5;
      // 沿索马里文鳐实时飞行轨迹采样上下两道青金翼迹流光
      const samples = 8;
      const step = 0.055;
      const pts = [];
      for (let i = 0; i < samples; i++) {
        const te = Math.max(0, elapsed - i * step);
        const tt = totalTime - i * step;
        const tf = LEGENDARY_EFFECTS.somali_wenyao.computeTransform(te, tt, rect);
        pts.push({ x: baseX + tf.dx - i * 4.5, y: baseY + tf.dy });
      }
      ctx.save();
      ctx.lineCap = 'round';
      for (const yOff of [-12, 10]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = (1 - i / (pts.length - 1)) * 0.48;
          ctx.strokeStyle = yOff < 0 ? `rgba(154, 238, 224, ${a.toFixed(3)})` : `rgba(255, 224, 146, ${(a * 0.82).toFixed(3)})`;
          ctx.lineWidth = (1 - i / pts.length) * 3.2 + 0.8;
          ctx.beginPath();
          ctx.moveTo(pts[i].x, pts[i].y + yOff);
          ctx.lineTo(pts[i + 1].x, pts[i + 1].y + yOff * 0.92);
          ctx.stroke();
        }
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 4; i++) {
        const p = (totalTime * 0.22 + i * 0.25) % 1;
        const sx = rect.x + rect.w * (0.22 + i * 0.18) + Math.cos(totalTime + i) * 7;
        const sy = rect.y + rect.h * (0.68 - p * 0.36);
        drawSparkleStar(ctx, sx, sy, 3.2, '#ffe082', Math.sin(p * Math.PI) * 0.82);
      }
    },
  },

  /** GEM-26 极光峡湾传说：芙蕾雅双猫鲑——两条并排齐游入场 + 双轨霞光尾流 + 两声金铃波纹 */
  freya_twin_salmon: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.88, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: -(rect.w * 0.24) * decay + Math.sin(totalTime * 1.45) * 6,
        dy: Math.sin(p * Math.PI) * -7 * decay + Math.sin(totalTime * 2.1) * 3.2,
        scale: 0.86 + 0.14 * (1 - decay),
        rot: Math.sin(totalTime * 1.45) * 0.028,
        alpha: clamp(elapsed / 0.24, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, _elapsed, totalTime) {
      // 两条并排游动的柔和霞金双轨尾流（与立绘上下并排的两条林猫鲑完全呼应）
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      ctx.save();
      ctx.lineCap = 'round';
      for (const [laneY, phase, color] of [
        [-13, 0, 'rgba(255, 212, 148, 0.44)'],
        [13, 0.9, 'rgba(252, 180, 152, 0.42)'],
      ]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(rect.x + 8, cy + laneY + Math.sin(totalTime * 2.6 + phase) * 4);
        ctx.bezierCurveTo(
          cx - rect.w * 0.18,
          cy + laneY - Math.sin(totalTime * 2.6 + phase) * 6,
          cx + rect.w * 0.1,
          cy + laneY + Math.cos(totalTime * 2.6 + phase) * 5,
          rect.x + rect.w - 14,
          cy + laneY
        );
        ctx.stroke();
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      // 呼应“铃响两声再启程”的两圈交替暖金声波微环 + 暖霞星点
      ctx.save();
      for (let i = 0; i < 2; i++) {
        const ringP = (totalTime * 0.55 + i * 0.48) % 1;
        const bx = rect.x + rect.w * (i === 0 ? 0.68 : 0.75);
        const by = rect.y + rect.h * (i === 0 ? 0.34 : 0.62);
        const r = 4 + ringP * 16;
        ctx.strokeStyle = `rgba(255, 224, 148, ${((1 - ringP) * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      for (let i = 0; i < 4; i++) {
        const p = (totalTime * 0.24 + i * 0.25) % 1;
        const sx = rect.x + rect.w * (0.14 + (1 - p) * 0.66);
        const sy = rect.y + rect.h * (i % 2 === 0 ? 0.36 : 0.64) + Math.sin(totalTime * 2.4 + i) * 4;
        drawSparkleStar(ctx, sx, sy, 3.0, '#ffe3a3', Math.sin(p * Math.PI) * 0.8);
      }
    },
  },

  /** GEM-26 极光峡湾传说：尤尔黑猫——冬夜暖光衬托大黑猫 + 身边纷扬落雪与冬青微芒 */
  yule_black_cat: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = easeOutCubic(clamp(elapsed / 0.84, 0, 1));
      return {
        dx: -(1 - p) * (rect.w * 0.16),
        dy: (1 - p) * 10 + Math.sin(totalTime * 1.65) * 2.8,
        scale: 0.88 + 0.12 * p,
        rot: Math.sin(totalTime * 1.1) * 0.022,
        alpha: clamp(elapsed / 0.26, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      // 柔和冬夜暖金松林背光，清晰勾勒大黑猫轮廓
      const p = easeOutCubic(clamp(elapsed / 0.6, 0, 1));
      const cx = rect.x + rect.w * 0.52;
      const cy = rect.y + rect.h * 0.5;
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const halo = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(rect.w, rect.h) * 0.56);
        halo.addColorStop(0, `rgba(255, 208, 128, ${(0.34 * p).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(116, 168, 134, ${(0.18 * p).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(24, 34, 58, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      // 远景轻飘细雪
      ctx.fillStyle = 'rgba(240, 248, 255, 0.52)';
      for (let i = 0; i < 6; i++) {
        const sp = (totalTime * (0.2 + (i % 3) * 0.06) + i * 0.17) % 1;
        const sx = rect.x + rect.w * ((i * 0.19 + 0.08) % 1) + Math.sin(totalTime * 1.3 + i) * 7;
        const sy = rect.y + sp * rect.h;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.4 + (i % 2) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      // 前景落雪：六角雪花 + 轻风微斜飘落
      for (let i = 0; i < 8; i++) {
        const p = (totalTime * (0.22 + (i % 4) * 0.055) + i * 0.13) % 1;
        const sx = rect.x + rect.w * ((i * 0.145 + 0.06) % 0.92) - p * 14 + Math.sin(totalTime * 1.8 + i * 1.4) * 6;
        const sy = rect.y - 4 + p * (rect.h + 8);
        const alpha = Math.sin(p * Math.PI) * 0.88;
        if (i % 2 === 0) {
          drawSnowflake(ctx, sx, sy, 3.2 + (i % 3) * 0.7, totalTime * 0.9 + i, alpha);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha * 0.85;
          ctx.fillStyle = '#f4faff';
          ctx.beginPath();
          ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      // 冬青暖金星点呼应
      const glint = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(totalTime * 2.5));
      drawSparkleStar(ctx, rect.x + rect.w * 0.64, rect.y + rect.h * 0.36, 3.4, '#ffd77a', glint * 0.72);
    },
  },

  /** GEM-26 极光峡湾传说：独角鲸猫——极光帷幕下破浪轻跃 + 螺旋长角接引极光发光并洒向冰面 */
  narwhal_cat: {
    tier: 'legendary',
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.86, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: -(rect.w * 0.12) * decay,
        dy: (rect.h * 0.24) * decay - Math.sin(p * Math.PI) * 9 * decay + Math.sin(totalTime * 1.85) * 3.2,
        scale: 0.86 + 0.14 * (1 - decay),
        rot: -0.1 * decay + Math.sin(totalTime * 1.25) * 0.025,
        alpha: clamp(elapsed / 0.24, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, _elapsed, totalTime) {
      // 舞台上方的北欧极光柔带 + 冰面极光反光
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const wave = Math.sin(totalTime * 1.1) * 9;
        const g = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h * 0.55);
        g.addColorStop(0, 'rgba(92, 238, 206, 0)');
        g.addColorStop(0.35, 'rgba(96, 240, 208, 0.24)');
        g.addColorStop(0.7, 'rgba(176, 146, 252, 0.22)');
        g.addColorStop(1, 'rgba(176, 146, 252, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(rect.x, rect.y + rect.h * 0.12 + wave * 0.4);
        ctx.bezierCurveTo(
          rect.x + rect.w * 0.35,
          rect.y + rect.h * 0.04 - wave,
          rect.x + rect.w * 0.72,
          rect.y + rect.h * 0.34 + wave,
          rect.x + rect.w,
          rect.y + rect.h * 0.16
        );
        ctx.lineTo(rect.x + rect.w, rect.y + rect.h * 0.46);
        ctx.lineTo(rect.x, rect.y + rect.h * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (opts?.skipFish) return;
      // 锁定螺旋长角根部到角尖（u: 0.24 -> 0.295, v: -0.09 -> -0.195）
      const hornBase = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.24, -0.09)
        : { x: rect.x + rect.w * 0.62, y: rect.y + rect.h * 0.42 };
      const hornTip = opts?.fish
        ? fishAnchorPoint(opts.fish, 0.295, -0.195)
        : { x: rect.x + rect.w * 0.67, y: rect.y + rect.h * 0.26 };
      const pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(totalTime * 2.8));

      ctx.save();
      // 沿螺旋长角的极光流光束
      if (typeof ctx.createLinearGradient === 'function') {
        const lg = ctx.createLinearGradient(hornBase.x, hornBase.y, hornTip.x, hornTip.y);
        lg.addColorStop(0, `rgba(128, 244, 218, ${(0.25 * pulse).toFixed(3)})`);
        lg.addColorStop(0.55, `rgba(196, 178, 255, ${(0.52 * pulse).toFixed(3)})`);
        lg.addColorStop(1, `rgba(244, 255, 252, ${(0.82 * pulse).toFixed(3)})`);
        ctx.strokeStyle = lg;
      } else {
        ctx.strokeStyle = 'rgba(182, 248, 232, 0.65)';
      }
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hornBase.x, hornBase.y);
      ctx.lineTo(hornTip.x, hornTip.y);
      ctx.stroke();

      // 角尖极光棱彩柔晕
      if (typeof ctx.createRadialGradient === 'function') {
        const tipGlow = ctx.createRadialGradient(hornTip.x, hornTip.y, 1, hornTip.x, hornTip.y, 26);
        tipGlow.addColorStop(0, `rgba(240, 255, 252, ${(0.78 * pulse).toFixed(3)})`);
        tipGlow.addColorStop(0.42, `rgba(122, 242, 214, ${(0.36 * pulse).toFixed(3)})`);
        tipGlow.addColorStop(0.75, `rgba(182, 152, 252, ${(0.18 * pulse).toFixed(3)})`);
        tipGlow.addColorStop(1, 'rgba(182, 152, 252, 0)');
        ctx.fillStyle = tipGlow;
        ctx.fillRect(hornTip.x - 28, hornTip.y - 28, 56, 56);
      }
      drawSparkleStar(ctx, hornTip.x, hornTip.y, 5.8 * (0.85 + 0.25 * pulse), '#f2fffd', 0.9 * pulse);

      // “剩下的留给冰面”：从角尖洒向冰面的极光微粒
      if (!isLowPower(opts)) {
        for (let i = 0; i < 4; i++) {
          const p = (totalTime * 0.32 + i * 0.25) % 1;
          const px = hornTip.x + (i - 1.2) * 14 + Math.sin(totalTime * 2 + i) * 4;
          const py = hornTip.y + p * Math.max(24, rect.y + rect.h - hornTip.y - 6);
          drawSparkleStar(ctx, px, py, 2.8, i % 2 === 0 ? '#a8f8e4' : '#e0ccff', Math.sin(p * Math.PI) * 0.8);
        }
      }
      ctx.restore();
    },
  },
};

// ============================================================================
// 神话（3 种）：整页背景氛围 + 独立舞台背景 + 独立入场 + 独立待机
// ============================================================================

const MYTHIC_EFFECTS = {
  /** 九命猫龙鱼：整页玉雾金纹边饰 + 深潭水雾光束 + 柔光九命金珠景深环绕 */
  ninelives_dragon: {
    tier: 'mythic',
    drawPageBackdrop(ctx, cardRect, _elapsed, totalTime) {
      const { x, y, w, h } = cardRect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        // 顶部青玉水雾与底部暖金晕染，中部留白保证文字清晰
        const topWash = ctx.createLinearGradient(x, y, x, y + h * 0.34);
        topWash.addColorStop(0, 'rgba(64, 138, 124, 0.22)');
        topWash.addColorStop(0.55, 'rgba(138, 198, 180, 0.08)');
        topWash.addColorStop(1, 'rgba(138, 198, 180, 0)');
        ctx.fillStyle = topWash;
        ctx.fillRect(x, y, w, h * 0.36);

        const botWash = ctx.createLinearGradient(x, y + h, x, y + h * 0.72);
        botWash.addColorStop(0, 'rgba(214, 166, 72, 0.18)');
        botWash.addColorStop(1, 'rgba(214, 166, 72, 0)');
        ctx.fillStyle = botWash;
        ctx.fillRect(x, y + h * 0.7, w, h * 0.3);
      }
      // 四角双线古卷云纹（避让文字区）
      const pulse = 0.34 + 0.1 * Math.sin(totalTime * 1.4);
      ctx.strokeStyle = `rgba(184, 130, 38, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.5;
      const corners = [
        [x + 10, y + 10, 1, 1],
        [x + w - 10, y + 10, -1, 1],
        [x + 10, y + h - 10, 1, -1],
        [x + w - 10, y + h - 10, -1, -1],
      ];
      for (let i = 0; i < corners.length; i++) {
        const [cx, cy, sx, sy] = corners[i];
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * 18);
        ctx.quadraticCurveTo(cx, cy, cx + sx * 18, cy);
        ctx.moveTo(cx + sx * 4, cy + sy * 12);
        ctx.quadraticCurveTo(cx + sx * 4, cy + sy * 4, cx + sx * 12, cy + sy * 4);
        ctx.stroke();
      }
      ctx.restore();
    },
    drawStageBg(ctx, rect, _biomeId, _elapsed, totalTime) {
      const { x, y, w, h } = rect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#133232');
        g.addColorStop(0.52, '#1a423e');
        g.addColorStop(1, '#0d2224');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = '#1a423e';
      }
      ctx.fillRect(x, y, w, h);

      // 斜射潭底的柔边玉金光柱（横向 0->柔光->0 渐隐，彻底消除硬边斜带）
      if (typeof ctx.createLinearGradient === 'function') {
        for (let i = 0; i < 3; i++) {
          const bx = x + w * (0.2 + i * 0.3) + Math.sin(totalTime * 0.55 + i) * 10;
          const bw = 28 + i * 6;
          ctx.save();
          ctx.translate(bx, y - 6);
          ctx.rotate(-0.24);
          const beam = ctx.createLinearGradient(-bw, 0, bw, 0);
          beam.addColorStop(0, 'rgba(196, 242, 224, 0)');
          beam.addColorStop(0.35, 'rgba(196, 242, 224, 0.09)');
          beam.addColorStop(0.5, 'rgba(244, 218, 146, 0.14)');
          beam.addColorStop(0.65, 'rgba(196, 242, 224, 0.09)');
          beam.addColorStop(1, 'rgba(196, 242, 224, 0)');
          ctx.fillStyle = beam;
          ctx.fillRect(-bw, 0, bw * 2, h * 1.25);
          ctx.restore();
        }
      }
      // 柔和潭底水雾层
      if (typeof ctx.createRadialGradient === 'function') {
        const mist = ctx.createRadialGradient(x + w * 0.5, y + h * 0.85, 8, x + w * 0.5, y + h * 0.85, w * 0.6);
        mist.addColorStop(0, 'rgba(154, 222, 200, 0.22)');
        mist.addColorStop(1, 'rgba(16, 42, 40, 0)');
        ctx.fillStyle = mist;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
    },
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.92, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: Math.sin(p * Math.PI) * 16 * decay,
        dy: (rect.h * 0.16) * decay + Math.sin(totalTime * 1.65) * 3.2,
        scale: 0.84 + 0.16 * (1 - decay),
        rot: 0.1 * decay + Math.sin(totalTime * 1.1) * 0.025,
        alpha: clamp(elapsed / 0.3, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime, opts) {
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const p = easeOutCubic(clamp(elapsed / 0.9, 0, 1));
      ctx.save();
      // 中心暖金玉雾光晕（柔光替代硬边椭圆）
      if (typeof ctx.createRadialGradient === 'function') {
        const aura = ctx.createRadialGradient(cx, cy, 6, cx, cy, Math.max(rect.w, rect.h) * 0.48);
        aura.addColorStop(0, `rgba(255, 226, 146, ${(0.28 * p).toFixed(3)})`);
        aura.addColorStop(0.5, `rgba(128, 220, 192, ${(0.14 * p).toFixed(3)})`);
        aura.addColorStop(1, 'rgba(128, 220, 192, 0)');
        ctx.fillStyle = aura;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      // 后景金珠（景深较远的一半）
      if (!isLowPower(opts)) {
        for (let i = 0; i < 9; i++) {
          const ang = totalTime * 0.55 + (i * Math.PI * 2) / 9;
          if (Math.sin(ang) >= 0) continue;
          const ox = cx + Math.cos(ang) * (rect.w * 0.35);
          const oy = cy + Math.sin(ang) * (rect.h * 0.3);
          const a = (0.36 + 0.25 * Math.sin(totalTime * 2 + i)) * p;
          if (typeof ctx.createRadialGradient === 'function') {
            const g = ctx.createRadialGradient(ox, oy, 0.5, ox, oy, 7);
            g.addColorStop(0, `rgba(255, 236, 170, ${a.toFixed(3)})`);
            g.addColorStop(1, 'rgba(255, 212, 110, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(ox - 8, oy - 8, 16, 16);
          }
        }
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const p = easeOutCubic(clamp(elapsed / 0.9, 0, 1));
      ctx.save();
      // 前景金珠（景深较近的一半，带柔和金晕）
      for (let i = 0; i < 9; i++) {
        const ang = totalTime * 0.55 + (i * Math.PI * 2) / 9;
        if (Math.sin(ang) < 0) continue;
        const ox = cx + Math.cos(ang) * (rect.w * 0.36);
        const oy = cy + Math.sin(ang) * (rect.h * 0.32);
        const a = (0.55 + 0.35 * Math.sin(totalTime * 2.1 + i)) * p;
        if (typeof ctx.createRadialGradient === 'function') {
          const g = ctx.createRadialGradient(ox, oy, 1, ox, oy, 8.5);
          g.addColorStop(0, `rgba(255, 246, 206, ${a.toFixed(3)})`);
          g.addColorStop(0.45, `rgba(255, 216, 120, ${(a * 0.55).toFixed(3)})`);
          g.addColorStop(1, 'rgba(255, 216, 120, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(ox - 9, oy - 9, 18, 18);
        }
      }
      ctx.restore();
    },
  },

  /** 极光雪豹鳐：整页极夜柔光边晕 + 多层渐隐极光帷幕（无硬边色带）+ 海面极光倒影 */
  aurora_leopard_ray: {
    tier: 'mythic',
    drawPageBackdrop(ctx, cardRect, _elapsed, totalTime) {
      const { x, y, w, h } = cardRect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const shift = 0.48 + 0.14 * Math.sin(totalTime * 0.75);
        const topAura = ctx.createLinearGradient(x, y, x + w, y + h * 0.36);
        topAura.addColorStop(0, 'rgba(72, 214, 194, 0.2)');
        topAura.addColorStop(shift, 'rgba(146, 126, 242, 0.16)');
        topAura.addColorStop(1, 'rgba(72, 214, 194, 0)');
        ctx.fillStyle = topAura;
        ctx.fillRect(x, y, w, h * 0.38);

        const botAura = ctx.createLinearGradient(x, y + h, x, y + h * 0.76);
        botAura.addColorStop(0, 'rgba(96, 148, 224, 0.14)');
        botAura.addColorStop(1, 'rgba(96, 148, 224, 0)');
        ctx.fillStyle = botAura;
        ctx.fillRect(x, y + h * 0.74, w, h * 0.26);
      }
      ctx.restore();
    },
    drawStageBg(ctx, rect, _biomeId, _elapsed, totalTime) {
      const { x, y, w, h } = rect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const sky = ctx.createLinearGradient(x, y, x, y + h);
        sky.addColorStop(0, '#0a112c');
        sky.addColorStop(0.55, '#132145');
        sky.addColorStop(1, '#0c2338');
        ctx.fillStyle = sky;
      } else {
        ctx.fillStyle = '#132145';
      }
      ctx.fillRect(x, y, w, h);

      // 连续起伏的多层柔光极光帷幕（10 层高密度高斯渐隐笔触 + 柔和辉光，彻底消除宽度阶梯硬边）
      if (typeof ctx.createLinearGradient === 'function') {
        const veils = [
          { yRatio: 0.28, amp: 13, speed: 0.8, phase: 0, glow: 'rgba(84, 242, 206, 0.28)', c0: 'rgba(80, 244, 204, 0)', c1: 'rgba(84, 242, 206, 0.22)', c2: 'rgba(122, 198, 250, 0.16)', c3: 'rgba(156, 128, 252, 0)' },
          { yRatio: 0.48, amp: 11, speed: 0.65, phase: 2.1, glow: 'rgba(148, 126, 252, 0.24)', c0: 'rgba(148, 126, 252, 0)', c1: 'rgba(154, 132, 252, 0.18)', c2: 'rgba(92, 234, 208, 0.20)', c3: 'rgba(92, 234, 208, 0)' },
        ];
        const passCount = 10;
        for (let i = 0; i < veils.length; i++) {
          const v = veils[i];
          const by = y + h * v.yRatio;
          const w1 = Math.sin(totalTime * v.speed + v.phase) * v.amp;
          const w2 = Math.cos(totalTime * v.speed * 0.85 + v.phase) * v.amp;
          const hGrad = ctx.createLinearGradient(x, by, x + w, by);
          hGrad.addColorStop(0, v.c0);
          hGrad.addColorStop(0.28, v.c1);
          hGrad.addColorStop(0.68, v.c2);
          hGrad.addColorStop(1, v.c3);
          ctx.strokeStyle = hGrad;
          ctx.lineCap = 'round';
          for (let k = 0; k < passCount; k++) {
            const u = k / (passCount - 1);
            const lw = 44 * (1 - u * 0.88);
            const layerAlpha = 0.045 + 0.085 * u * u;
            ctx.save();
            ctx.globalAlpha = layerAlpha;
            ctx.lineWidth = lw;
            if (k === 0 || k === passCount - 1) {
              ctx.shadowColor = v.glow;
              ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.moveTo(x - 16, by + w1 * 0.4);
            ctx.bezierCurveTo(
              x + w * 0.3,
              by - v.amp + w1,
              x + w * 0.7,
              by + v.amp + w2,
              x + w + 16,
              by - w2 * 0.3
            );
            ctx.stroke();
            ctx.restore();
          }
        }
        // 海面微弱极光倒影
        const refl = ctx.createLinearGradient(x, y + h * 0.74, x, y + h);
        refl.addColorStop(0, 'rgba(96, 232, 208, 0)');
        refl.addColorStop(0.5, 'rgba(96, 232, 208, 0.14)');
        refl.addColorStop(1, 'rgba(142, 124, 238, 0.18)');
        ctx.fillStyle = refl;
        ctx.fillRect(x, y + h * 0.74, w, h * 0.26);
      }
      ctx.restore();
    },
    computeTransform(elapsed, totalTime, rect) {
      const p = clamp(elapsed / 0.92, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: -(rect.w * 0.15) * decay + Math.sin(totalTime * 1.0) * 6,
        dy: (rect.h * 0.24) * decay + Math.sin(totalTime * 1.85) * 3.5,
        scale: 0.84 + 0.16 * (1 - decay),
        rot: -0.1 * decay + Math.cos(totalTime * 1.0) * 0.03,
        alpha: clamp(elapsed / 0.3, 0, 1),
      };
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 6; i++) {
        const sx = rect.x + rect.w * (0.12 + i * 0.15);
        const sy = rect.y + rect.h * (0.2 + ((i * 37) % 55) / 100);
        const twinkle = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(totalTime * 2.2 + i * 1.7));
        drawSparkleStar(ctx, sx, sy, 2.8 + (i % 2) * 0.9, i % 2 === 0 ? '#c8fff2' : '#e0d6ff', twinkle * 0.85);
      }
    },
  },

  /** 北冥鲲猫：整页宣纸水墨晕染 + 前景水墨巨浪先遮鱼身、再向两侧退开露出主体 + 分层鹏翼淡金光影 */
  siberian_kun: {
    tier: 'mythic',
    drawPageBackdrop(ctx, cardRect, _elapsed, totalTime) {
      const { x, y, w, h } = cardRect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        // 上下缘柔和水墨宣纸晕染（无硬边，中部保持纯净纸色保证正文高对比）
        const topInk = ctx.createLinearGradient(x, y, x, y + h * 0.22);
        topInk.addColorStop(0, 'rgba(46, 62, 72, 0.18)');
        topInk.addColorStop(0.55, 'rgba(84, 102, 112, 0.07)');
        topInk.addColorStop(1, 'rgba(84, 102, 112, 0)');
        ctx.fillStyle = topInk;
        ctx.fillRect(x, y, w, h * 0.24);

        const botInk = ctx.createLinearGradient(x, y + h, x, y + h * 0.78);
        botInk.addColorStop(0, 'rgba(46, 62, 72, 0.16)');
        botInk.addColorStop(0.55, 'rgba(186, 162, 110, 0.06)');
        botInk.addColorStop(1, 'rgba(186, 162, 110, 0)');
        ctx.fillStyle = botInk;
        ctx.fillRect(x, y + h * 0.76, w, h * 0.24);
      }
      // 淡淡水墨云气飘拂在顶角
      if (typeof ctx.createRadialGradient === 'function') {
        const drift = Math.sin(totalTime * 0.55) * 10;
        const c1 = ctx.createRadialGradient(x + w * 0.16 + drift, y + 18, 4, x + w * 0.16 + drift, y + 18, 56);
        c1.addColorStop(0, 'rgba(60, 76, 86, 0.12)');
        c1.addColorStop(1, 'rgba(60, 76, 86, 0)');
        ctx.fillStyle = c1;
        ctx.fillRect(x, y, w, 80);
      }
      ctx.restore();
    },
    drawStageBg(ctx, rect, _biomeId, _elapsed, totalTime) {
      const { x, y, w, h } = rect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const bg = ctx.createLinearGradient(x, y, x, y + h);
        bg.addColorStop(0, '#f2efe6');
        bg.addColorStop(0.46, '#d6dedb');
        bg.addColorStop(0.82, '#8fa3a8');
        bg.addColorStop(1, '#4b5f68');
        ctx.fillStyle = bg;
      } else {
        ctx.fillStyle = '#d6dedb';
      }
      ctx.fillRect(x, y, w, h);

      // 远处水墨山雾（使用纵向渐隐渐变，避免平涂灰块）
      if (typeof ctx.createLinearGradient === 'function') {
        const mGrad = ctx.createLinearGradient(x, y + h * 0.34, x, y + h * 0.85);
        mGrad.addColorStop(0, 'rgba(64, 82, 90, 0.32)');
        mGrad.addColorStop(1, 'rgba(64, 82, 90, 0)');
        ctx.fillStyle = mGrad;
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.74);
        ctx.quadraticCurveTo(x + w * 0.26, y + h * 0.34, x + w * 0.54, y + h * 0.62);
        ctx.quadraticCurveTo(x + w * 0.78, y + h * 0.4, x + w, y + h * 0.66);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.fill();
      }
      // 背景淡墨云浪（柔和渐变）
      const waveShift = Math.sin(totalTime * 0.85) * 14;
      if (typeof ctx.createLinearGradient === 'function') {
        const wGrad = ctx.createLinearGradient(x, y + h * 0.64, x, y + h);
        wGrad.addColorStop(0, 'rgba(42, 58, 66, 0.42)');
        wGrad.addColorStop(1, 'rgba(28, 40, 48, 0.18)');
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.moveTo(x - 8, y + h);
        ctx.lineTo(x - 8, y + h * 0.76);
        ctx.quadraticCurveTo(x + w * 0.32 + waveShift, y + h * 0.62, x + w * 0.58, y + h * 0.76);
        ctx.quadraticCurveTo(x + w * 0.84 - waveShift, y + h * 0.86, x + w + 8, y + h * 0.72);
        ctx.lineTo(x + w + 8, y + h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    },
    computeTransform(elapsed, totalTime, rect) {
      // 鱼身先隐在水墨巨浪后蓄势，随浪向两侧退开而升起现身
      const p = clamp(elapsed / 1.0, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: 0,
        dy: (rect.h * 0.22) * decay + Math.sin(totalTime * 1.35) * 3.2,
        scale: 0.86 + 0.14 * (1 - decay),
        rot: Math.sin(totalTime * 0.9) * 0.02,
        alpha: clamp((elapsed - 0.1) / 0.4, 0, 1),
      };
    },
    drawBehindFish(ctx, rect, elapsed, totalTime) {
      // 身后分层展开的淡金鹏翼光影（柔光渐变羽层）
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.48;
      const spread = easeOutCubic(clamp((elapsed - 0.24) / 0.76, 0, 1));
      if (spread <= 0.01) return;
      const breathe = 0.28 + 0.1 * Math.sin(totalTime * 1.45);
      const span = rect.w * 0.44 * (0.4 + 0.6 * spread);
      ctx.save();
      for (const dir of [-1, 1]) {
        if (typeof ctx.createLinearGradient === 'function') {
          const wg = ctx.createLinearGradient(cx, cy, cx + dir * span, cy - 16);
          wg.addColorStop(0, `rgba(248, 224, 152, ${(breathe * spread).toFixed(3)})`);
          wg.addColorStop(0.65, `rgba(220, 206, 166, ${(breathe * 0.55 * spread).toFixed(3)})`);
          wg.addColorStop(1, 'rgba(220, 206, 166, 0)');
          ctx.fillStyle = wg;
        } else {
          ctx.fillStyle = `rgba(248, 224, 152, ${(breathe * spread).toFixed(3)})`;
        }
        // 三层渐隐羽翼剪影
        for (let layer = 0; layer < 2; layer++) {
          const ly = layer * 8;
          const ls = 1 - layer * 0.18;
          ctx.beginPath();
          ctx.moveTo(cx, cy + ly);
          ctx.quadraticCurveTo(
            cx + dir * span * 0.52 * ls,
            cy - 32 * ls + ly,
            cx + dir * span * ls,
            cy - 10 + ly + Math.sin(totalTime * 1.6 + layer) * 3.5
          );
          ctx.quadraticCurveTo(cx + dir * span * 0.58 * ls, cy + 10 + ly, cx, cy + 12 + ly);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    },
    drawInFrontOfFish(ctx, rect, elapsed, totalTime, opts) {
      const { x, y, w, h } = rect;
      // 关键入场动作：三层错落起伏的连续水墨浪峰 0~0.32s 自然交叠遮蔽鱼身，0.32~1.04s 错位退开沉降
      // 浪体横向延伸至 [x - w, x + 2w]（平移量 |ox| <= 0.46w < w），确保退浪全程左右直边永不进入舞台可视区
      const surge = easeOutCubic(clamp(elapsed / 0.32, 0, 1));
      const part = easeOutCubic(clamp((elapsed - 0.32) / 0.72, 0, 1));
      const waveAlpha = surge * (1 - part);
      if (waveAlpha > 0.02) {
        ctx.save();
        const dropY = part * h * 0.62;
        const layers = [
          { yBase: 0.24, shift: -part * w * 0.42, freq: 1.8, phase: 0.4, amp: 13, alpha: 0.72, tone: '36, 52, 60' },
          { yBase: 0.34, shift: part * w * 0.46, freq: 2.1, phase: 2.2, amp: 15, alpha: 0.82, tone: '26, 40, 48' },
          { yBase: 0.46, shift: -part * w * 0.22, freq: 1.6, phase: 4.1, amp: 11, alpha: 0.62, tone: '50, 68, 76' },
        ];
        const segs = 18;
        for (let i = 0; i < layers.length; i++) {
          const ly = layers[i];
          const topY = y + h * ly.yBase + dropY * (0.85 + i * 0.15);
          const startX = x - w + ly.shift;
          const spanW = w * 3;
          if (typeof ctx.createLinearGradient === 'function') {
            const ink = ctx.createLinearGradient(x, topY - ly.amp, x, y + h);
            ink.addColorStop(0, `rgba(${ly.tone}, ${(ly.alpha * waveAlpha).toFixed(3)})`);
            ink.addColorStop(0.65, `rgba(${ly.tone}, ${(ly.alpha * 0.65 * waveAlpha).toFixed(3)})`);
            ink.addColorStop(1, `rgba(${ly.tone}, 0)`);
            ctx.fillStyle = ink;
          } else {
            ctx.fillStyle = `rgba(${ly.tone}, ${(ly.alpha * waveAlpha).toFixed(3)})`;
          }
          const crestPts = [];
          for (let s = 0; s <= segs; s++) {
            const u = s / segs;
            const px = startX + u * spanW;
            const py = topY + Math.sin(u * Math.PI * 2 * ly.freq + ly.phase) * ly.amp + Math.cos(u * Math.PI * 3 + ly.phase) * (ly.amp * 0.32);
            crestPts.push({ x: px, y: py });
          }
          ctx.beginPath();
          ctx.moveTo(crestPts[0].x, y + h + 8);
          ctx.lineTo(crestPts[0].x, crestPts[0].y);
          for (let s = 1; s < crestPts.length; s++) {
            const prev = crestPts[s - 1];
            const cur = crestPts[s];
            ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
          }
          ctx.lineTo(crestPts[crestPts.length - 1].x, crestPts[crestPts.length - 1].y);
          ctx.lineTo(crestPts[crestPts.length - 1].x, y + h + 8);
          ctx.closePath();
          ctx.fill();

          // 柔和宣纸留白浪沫线
          ctx.strokeStyle = `rgba(244, 240, 228, ${(0.42 * waveAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(crestPts[0].x, crestPts[0].y);
          for (let s = 1; s < crestPts.length; s++) {
            const prev = crestPts[s - 1];
            const cur = crestPts[s];
            ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // 待机底部柔和墨浪轻涌
      if (typeof ctx.createLinearGradient === 'function') {
        const idleWave = ctx.createLinearGradient(x, y + h * 0.8, x, y + h);
        idleWave.addColorStop(0, 'rgba(38, 52, 60, 0)');
        idleWave.addColorStop(1, 'rgba(38, 52, 60, 0.24)');
        ctx.fillStyle = idleWave;
        ctx.fillRect(x, y + h * 0.8, w, h * 0.2);
      }

      if (!isLowPower(opts)) {
        for (let i = 0; i < 4; i++) {
          const mp = (totalTime * 0.16 + i * 0.25) % 1;
          const mx = x + w * (0.18 + i * 0.21) + Math.sin(totalTime + i) * 6;
          const my = y + h * (0.84 - mp * 0.52);
          drawSparkleStar(ctx, mx, my, 2.8, '#fff2c4', Math.sin(mp * Math.PI) * 0.65);
        }
      }
    },
  },

  /** GEM-26 极光峡湾神话：世界蛇——整页北欧极光冰晕 + 绕卡外框极光蛇鳞环 + 舞台画框绕一圈、猫头在左上角 */
  jormungandr: {
    tier: 'mythic',
    drawPageBackdrop(ctx, cardRect, _elapsed, totalTime) {
      const { x, y, w, h } = cardRect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const shift = 0.5 + 0.12 * Math.sin(totalTime * 0.7);
        const topAura = ctx.createLinearGradient(x, y, x + w, y + h * 0.34);
        topAura.addColorStop(0, 'rgba(54, 156, 146, 0.22)');
        topAura.addColorStop(shift, 'rgba(136, 120, 224, 0.15)');
        topAura.addColorStop(1, 'rgba(54, 156, 146, 0)');
        ctx.fillStyle = topAura;
        ctx.fillRect(x, y, w, h * 0.35);

        const botAura = ctx.createLinearGradient(x, y + h, x, y + h * 0.74);
        botAura.addColorStop(0, 'rgba(42, 108, 126, 0.18)');
        botAura.addColorStop(1, 'rgba(42, 108, 126, 0)');
        ctx.fillStyle = botAura;
        ctx.fillRect(x, y + h * 0.72, w, h * 0.28);
      }
      // 四角北欧冰晶菱纹（避开文字与按钮）
      const pulse = 0.34 + 0.1 * Math.sin(totalTime * 1.5);
      ctx.strokeStyle = `rgba(68, 148, 142, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      for (const [cx, cy, sx, sy] of [
        [x + 11, y + 11, 1, 1],
        [x + w - 11, y + 11, -1, 1],
        [x + 11, y + h - 11, 1, -1],
        [x + w - 11, y + h - 11, -1, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * 16);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * 16, cy);
        ctx.stroke();
      }
      ctx.restore();
    },
    drawPageOverlay(ctx, cardRect, radius, elapsed, totalTime, opts) {
      drawJormungandrDexPageFrame(ctx, cardRect, radius, elapsed, totalTime, opts);
    },
    drawStageBg(ctx, rect, _biomeId, _elapsed, totalTime) {
      const { x, y, w, h } = rect;
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const bg = ctx.createLinearGradient(x, y, x, y + h);
        bg.addColorStop(0, '#0a162b');
        bg.addColorStop(0.52, '#142c47');
        bg.addColorStop(1, '#1d3f54');
        ctx.fillStyle = bg;
      } else {
        ctx.fillStyle = '#142c47';
      }
      ctx.fillRect(x, y, w, h);

      // 舞台中央流淌的北欧绿紫极光帷幕
      if (typeof ctx.createLinearGradient === 'function') {
        for (let i = 0; i < 2; i++) {
          const by = y + h * (0.32 + i * 0.24);
          const sway = Math.sin(totalTime * (0.85 - i * 0.15) + i * 1.9) * 10;
          const ag = ctx.createLinearGradient(x, by, x + w, by);
          ag.addColorStop(0, 'rgba(92, 240, 206, 0)');
          ag.addColorStop(0.32, i === 0 ? 'rgba(92, 240, 206, 0.28)' : 'rgba(170, 140, 250, 0.22)');
          ag.addColorStop(0.68, i === 0 ? 'rgba(164, 140, 250, 0.24)' : 'rgba(96, 232, 206, 0.22)');
          ag.addColorStop(1, 'rgba(164, 140, 250, 0)');
          ctx.strokeStyle = ag;
          ctx.lineWidth = 22 - i * 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - 10, by + sway * 0.4);
          ctx.bezierCurveTo(x + w * 0.32, by - 12 - sway, x + w * 0.68, by + 12 + sway, x + w + 10, by - sway * 0.3);
          ctx.stroke();
        }
      }

      // 远处覆雪峡湾山影与冰海面微光
      ctx.fillStyle = 'rgba(22, 46, 68, 0.65)';
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + h * 0.72);
      ctx.lineTo(x + w * 0.28, y + h * 0.56);
      ctx.lineTo(x + w * 0.52, y + h * 0.74);
      ctx.lineTo(x + w * 0.76, y + h * 0.54);
      ctx.lineTo(x + w, y + h * 0.7);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
    computeTransform(elapsed, totalTime) {
      const p = clamp(elapsed / 0.85, 0, 1);
      const decay = (1 - p) * (1 - p);
      return {
        dx: 0,
        dy: Math.sin(totalTime * 1.5) * 1.6,
        scale: 0.88 + 0.12 * (1 - decay),
        rot: Math.sin(totalTime * 1.2) * 0.02,
        alpha: clamp(elapsed / 0.25, 0, 1),
      };
    },
    customFishDraw(ctx, rect, elapsed, totalTime, opts) {
      drawJormungandrDexStage(ctx, rect, elapsed, totalTime, opts);
    },
    drawInFrontOfFish(ctx, rect, _elapsed, totalTime, opts) {
      if (isLowPower(opts)) return;
      for (let i = 0; i < 5; i++) {
        const sx = rect.x + rect.w * (0.28 + i * 0.14);
        const sy = rect.y + rect.h * (0.24 + ((i * 29) % 48) / 100);
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(totalTime * 2.5 + i * 1.6));
        drawSparkleStar(ctx, sx, sy, 2.8 + (i % 2) * 0.8, i % 2 === 0 ? '#c8fff0' : '#e4d6ff', tw * 0.82);
      }
    },
  },
};

export const DEX_DETAIL_EFFECTS = Object.freeze({
  ...EPIC_EFFECTS,
  ...LEGENDARY_EFFECTS,
  ...MYTHIC_EFFECTS,
});

/**
 * 按鱼种 id 查询自定义详情页动效配置（未注册返回 null，走通用档）
 * @param {string | null | undefined} speciesId
 */
export function getDexDetailEffect(speciesId) {
  if (!speciesId) return null;
  return /** @type {any} */ (DEX_DETAIL_EFFECTS)[speciesId] || null;
}

/** @param {string | null | undefined} speciesId */
export function hasCustomDexEffect(speciesId) {
  return Boolean(getDexDetailEffect(speciesId));
}

/** 列出所有已注册的定制动效（供测试与验收核对） */
export function listRegisteredDexEffects() {
  return Object.keys(DEX_DETAIL_EFFECTS).map((speciesId) => ({
    speciesId,
    tier: /** @type {any} */ (DEX_DETAIL_EFFECTS)[speciesId].tier,
  }));
}

/**
 * 绘制神话鱼整页定制氛围层（裁剪在卡片圆角内、位于文字下方）
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp
 * @param {{ x: number, y: number, w: number, h: number }} cardRect
 * @param {number} radius
 * @param {number} elapsed
 * @param {number} totalTime
 * @param {{ lowPower?: boolean, reduceParticles?: boolean }} [opts]
 */
export function drawDexDetailPageBackdrop(ctx, sp, cardRect, radius, elapsed, totalTime, opts = {}) {
  const spec = getDexDetailEffect(sp?.id);
  if (!spec || typeof spec.drawPageBackdrop !== 'function') return false;
  ctx.save();
  roundRectPath(ctx, cardRect.x, cardRect.y, cardRect.w, cardRect.h, radius);
  ctx.clip();
  spec.drawPageBackdrop(ctx, cardRect, elapsed, totalTime, opts);
  ctx.restore();
  return true;
}

/**
 * 绘制神话鱼整页前景边框装饰（如世界蛇沿卡片圆角边框盘绕的极光鳞环，不遮挡内部文字）
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp
 * @param {{ x: number, y: number, w: number, h: number }} cardRect
 * @param {number} radius
 * @param {number} elapsed
 * @param {number} totalTime
 * @param {{ lowPower?: boolean, reduceParticles?: boolean, golden?: boolean }} [opts]
 */
export function drawDexDetailPageOverlay(ctx, sp, cardRect, radius, elapsed, totalTime, opts = {}) {
  const spec = getDexDetailEffect(sp?.id);
  if (!spec || typeof spec.drawPageOverlay !== 'function') return false;
  ctx.save();
  spec.drawPageOverlay(ctx, cardRect, radius, elapsed, totalTime, opts);
  ctx.restore();
  return true;
}

/**
 * 渲染图鉴详情页主舞台（已解锁鱼：海域背景/神话背景 + 后景动效 + 鱼体入场与待机 + 前景动效）
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {number} elapsed 弹窗打开后经过的秒数
 * @param {number} totalTime 全局时间（秒）
 * @param {{ golden?: boolean, baseScale?: number, lowPower?: boolean, reduceParticles?: boolean }} [opts]
 */
export function renderDexDetailPreview(ctx, sp, rect, elapsed, totalTime, opts = {}) {
  const safeElapsed = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
  const safeTime = Number.isFinite(totalTime) ? totalTime : 0;
  const primaryBiome = Array.isArray(sp?.biomes) && sp.biomes[0] ? sp.biomes[0] : 'dandelion_creek';
  const spec = getDexDetailEffect(sp?.id);

  // 1. 先计算鱼体实时变换，使鱼身锚点（提灯/莲花/胡须等）在后景与前景动效中均与主体严密对齐
  const tf = spec && typeof spec.computeTransform === 'function'
    ? spec.computeTransform(safeElapsed, safeTime, rect)
    : computeCommonTransform(safeElapsed, safeTime);
  const baseScale = Number.isFinite(opts.baseScale) ? /** @type {number} */ (opts.baseScale) : 1.75;
  const totalScale = baseScale * (tf.scale || 1);
  const cx = rect.x + rect.w * 0.5 + (tf.dx || 0);
  const cy = rect.y + rect.h * 0.5 + (tf.dy || 0);
  const fishState = {
    cx,
    cy,
    scale: totalScale,
    rot: tf.rot || 0,
    bobY: Math.sin(safeTime * 3.6) * 1.8 * totalScale,
    breath: 1 + Math.sin(safeTime * 3.0) * 0.025,
    spriteTilt: Math.sin(safeTime * 4.2) * 0.045,
  };
  const effectOpts = { ...opts, fish: fishState };

  // 2. 舞台背景：神话走专属背景，其余走海域背景柔焦一角（异步就绪平滑淡入）
  if (spec && typeof spec.drawStageBg === 'function') {
    spec.drawStageBg(ctx, rect, primaryBiome, safeElapsed, safeTime, effectOpts);
  } else {
    drawBiomeCornerBackdrop(ctx, rect, primaryBiome, {
      darken: spec?.tier === 'legendary' ? 0.12 : 0.04,
      elapsed: safeElapsed,
      totalTime: safeTime,
    });
  }

  // 3. 鱼体后方动效
  if (spec && typeof spec.drawBehindFish === 'function') {
    spec.drawBehindFish(ctx, rect, safeElapsed, safeTime, effectOpts);
  }

  // 4. 绘制立绘（世界蛇等整页定制舞台可由 customFishDraw 接管；立绘异步加载中 skipFish=true 时暂不绘制扁平占位鱼）
  if (spec && typeof spec.customFishDraw === 'function') {
    spec.customFishDraw(ctx, rect, safeElapsed, safeTime, effectOpts);
  } else if (!opts.skipFish) {
    ctx.save();
    ctx.globalAlpha = clamp(tf.alpha != null ? tf.alpha : 1, 0, 1);
    ctx.translate(cx, cy);
    if (tf.rot) ctx.rotate(tf.rot);
    drawCatfish(ctx, sp, 0, 0, totalScale, safeTime, 1, { golden: Boolean(opts.golden) });
    ctx.restore();
  }

  // 5. 鱼体前方动效
  if (spec && typeof spec.drawInFrontOfFish === 'function') {
    spec.drawInFrontOfFish(ctx, rect, safeElapsed, safeTime, effectOpts);
  }

  return { tier: spec ? spec.tier : 'common', transform: tf, fish: fishState };
}
