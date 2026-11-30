// @ts-check
import {
  getCatfishImage,
  getKittyHatImage,
  getKittyScarfImage,
  getKittySkinImage,
  getMiscImage,
} from './assetLoader.js';
import {
  drawKittyLayer, kittyAccessoryRect, kittyRigImages, kittySkinRig, placeKittyRig, setKittyInteractionFrame,
} from './kittyRig.js';
import { drawKittyFace } from './kittyFace.js';

/**
 * 风格 A（彩铅绘本风）角色与猫猫鱼绘制模块
 * - 猫猫鱼：优先使用 assets/catfish/<id>.png 贴图；未就绪时无缝回退到暖棕色手绘程序化绘制。
 * - 钓鱼小猫（DEV-03）：优先皮肤贴图，再叠加帽子 / 围巾分层贴图；任意一层缺失只回退该层手绘。
 * - 小猫动画：呼吸挤压、蓄力后仰、抛竿前倾、遛鱼弹性抖动、钓起雀跃弹跳，全部由渲染层传入的平滑姿态驱动。
 */

const INK = '#5c4636';
const CATFISH_SPRITE_BOX = 72;

/**
 * 小猫贴图绘制参数。ART-06 约定 256×256 真透明底，坐垫线（alpha 内容底边）落在 y≈92%。
 * 因此贴图不能简单「底边对齐」：按 KITTY_CONTENT_BOTTOM 把坐垫线压到 KITTY_SEAT_Y，
 * 透明留白有多少都不会让小猫悬在码头木板面上。
 */
const KITTY_SPRITE_BOX = 92;
/** 坐垫线相对 drawFishingKitty 原点的 y；sceneRenderer 用它把小猫对齐到甲板顶面 */
export const KITTY_SEAT_Y = 38;
/** ART-06 贴图 alpha 内容底边（坐垫线）的归一化高度，4 套皮肤共用同一份轮廓底稿 */
const KITTY_CONTENT_BOTTOM = 0.92;

/**
 * 小猫骨架锚点（归一化坐标 0~1，以皮肤贴图的 256×256 绘制矩形为参照系）。
 * 2026-11 ART-06 实机 snapshot 终校值：4 张皮肤左侧都有翘起的尾巴，猫头与身体重心
 * 比画布正中偏右约 4%~5%，所以帽饰 / 围巾 / 握爪三处 x 都比美术初标注右移 ~0.04~0.045。
 *   帽饰接触点 (54%, 17.5%)、围巾中心 (54.5%, 50%)、双手握爪中心 (69.5%, 61%)、坐垫基线 92%。
 * 美术备注：4 张皮肤手绘轮廓与爪部仍有小幅差异（非像素级同骨架），若某套皮肤在实机
 * 偏差超过约 2px，再按 skinId 增加微调，而不是改这张共用表。
 * 只改这一张表，帽子 / 围巾 / 鱼竿握把 / 前爪遮挡会一起重新对齐。
 */
export const KITTY_ANCHORS = {
  /** 头顶两耳正中（像素 138,45）：帽子「帽檐接触边中心」落点 */
  head: { x: 0.54, y: 0.175 },
  /** 脖颈围巾点（像素 140,128）：围巾中心落点 */
  neck: { x: 0.545, y: 0.5 },
  /** 双爪合拢缝隙正中（像素 178,156）：握柄中段 + 前爪遮挡层落点 */
  grip: { x: 0.695, y: 0.61 },
  /** 底部坐垫线（像素 128,236，校图参照，不参与绘制） */
  foot: { x: 0.5, y: 0.92 },
};

/** 帽子基准尺寸（贴图 128×128 透明底） */
const HAT_DRAW_SIZE = 58;

/** @typedef {{ dx: number, dy: number, scale: number, rotation: number, anchorX: number, anchorY: number }} AccessoryFit */

/**
 * 帽子逐件校准表（DEV-05 二次校准，配合 ART-06 拟人化直立坐姿）。
 * anchorX / anchorY = 贴图 alpha 内容框的「帽檐（接触边）中心」（128×128 参照，(左,上,右,下) 右下开区间）：
 *   straw (10,31,119,96) → (0.504, 0.750)
 *   sailor (7,27,116,102) → (0.481, 0.797)
 *   frog (17,21,112,105) → (0.504, 0.820)
 *   beret (11,27,118,104) → (0.504, 0.813)
 *   star_nightcap (14,21,114,107) → (0.500, 0.836)
 * 新皮肤头部端正不偏斜，所以五顶帽子统一 rotation: 0 做到「端正服帖」；
 * 实机终校后帽檐不再往下压（草帽此前压到左耳内侧），统一 dy = 0，让帽檐正落在两耳正中的接触点上；
 * dx 只保留贝雷帽 -1px 的贴图内容框补偿。
 */
/** @type {Record<string, AccessoryFit>} */
export const KITTY_HAT_FIT = {
  straw: { dx: 0, dy: 0, scale: 1, rotation: 0, anchorX: 0.504, anchorY: 0.75 },
  sailor: { dx: 0, dy: 0, scale: 0.96, rotation: 0, anchorX: 0.481, anchorY: 0.797 },
  frog: { dx: 0, dy: 0, scale: 1.04, rotation: 0, anchorX: 0.504, anchorY: 0.82 },
  beret: { dx: -1, dy: 0, scale: 0.98, rotation: 0, anchorX: 0.504, anchorY: 0.813 },
  star_nightcap: { dx: 0, dy: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.836 },
};

const DEFAULT_HAT_FIT = { dx: 0, dy: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.78 };
const PROCEDURAL_HAT_ANCHOR_Y = 30;

/** 围巾基准尺寸（贴图 128×128 透明底） */
const SCARF_DRAW_SIZE = 50;

/**
 * 围巾 / 颈饰逐件校准表。anchorX / anchorY = 贴图 alpha 内容框的「中心」（128×128 参照）：
 *   red_plaid (22,26,105,107) → (0.496, 0.520)
 *   bell_ribbon (18,26,105,103) → (0.480, 0.504)
 *   fish_pendant (18,32,107,95) → (0.488, 0.496)
 * 锚点跟随猫咪颈部骨架（实机终校右移 0.045 到脖颈中心），dx / dy 只做像素级微调。
 */
/** @type {Record<string, AccessoryFit>} */
export const KITTY_SCARF_FIT = {
  red_plaid: { dx: 0, dy: 0, scale: 0.98, rotation: 0, anchorX: 0.496, anchorY: 0.52 },
  bell_ribbon: { dx: 0, dy: -0.6, scale: 0.9, rotation: 0, anchorX: 0.48, anchorY: 0.504 },
  fish_pendant: { dx: 0, dy: 0.6, scale: 0.9, rotation: 0, anchorX: 0.488, anchorY: 0.496 },
};

const DEFAULT_SCARF_FIT = { dx: 0, dy: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 };

/**
 * 前爪握竿遮挡层（DEV-05）：画在鱼竿之上，用当前皮肤毛色压住握柄。
 * 实机终校后收成「小掌心」尺寸：只压住握柄，不覆盖 ART-06 手绘的双前爪轮廓。
 */
const GRIP_PAW = { rx: 3.6, ry: 4.6, stroke: 1.3 };

const DEFAULT_SKIN_ID = 'orange_tabby';

/**
 * @typedef {Object} KittyRig
 * @property {string} skinId
 * @property {{ left: number, top: number, w: number, h: number }} rect 皮肤贴图绘制矩形（小猫局部坐标）
 * @property {{ x: number, y: number, rotation: number, scaleX: number, scaleY: number }} transform 当前帧变换
 * @property {{ x: number, y: number }} headLocal 头顶锚点（局部坐标）
 * @property {{ x: number, y: number }} neckLocal 脖颈锚点（局部坐标）
 * @property {{ x: number, y: number }} gripLocal 握竿手心（局部坐标）
 * @property {{ x: number, y: number }} grip 握竿手心（屏幕坐标，已应用呼吸 / 后仰 / 挤压 / 弹跳）
 */

/**
 * 4 套皮肤的程序化回退配色（贴图未就绪时也能看出皮肤差异）
 * pattern 用于手绘花纹：tabby 虎斑 / calico 三花 / tuxedo 奶牛 / plain 纯色
 */
const SKIN_PALETTES = {
  orange_tabby: {
    head: '#f6c894',
    body: '#fae6cc',
    tail: '#e79e5f',
    ear: '#f6c894',
    muzzle: '#fbe6cf',
    paw: '#fdf0dd',
    eye: INK,
    accent: '#d97634',
    pattern: 'tabby',
  },
  calico: {
    head: '#fdf2e2',
    body: '#fdf6ea',
    tail: '#c99f7e',
    ear: '#f6c1a8',
    muzzle: '#fffaf3',
    paw: '#fffaf2',
    eye: INK,
    accent: '#e08a72',
    pattern: 'calico',
  },
  tuxedo: {
    head: '#4b4149',
    body: '#393139',
    tail: '#393139',
    ear: '#4b4149',
    muzzle: '#f7f2e8',
    paw: '#f7f2e8',
    eye: '#ffe08a',
    accent: '#f7f2e8',
    pattern: 'tuxedo',
  },
  black_cat: {
    head: '#3a333a',
    body: '#2f2930',
    tail: '#2f2930',
    ear: '#3a333a',
    muzzle: '#4a424b',
    paw: '#453d46',
    eye: '#ffd166',
    accent: '#8a7f8c',
    pattern: 'plain',
  },
};

/** @param {string} skinId */
function paletteFor(skinId) {
  return SKIN_PALETTES[/** @type {keyof typeof SKIN_PALETTES} */ (skinId)] || SKIN_PALETTES[DEFAULT_SKIN_ID];
}

/**
 * 推导鱼种体型档（优先读 GPT-04 的 sizeClass，未合入时按 SPECIES_V2.md 规则由 maxCm 推导）
 * @param {{ sizeClass?: string, maxCm?: number } | null | undefined} sp
 * @returns {'tiny'|'small'|'medium'|'large'|'huge'}
 */
export function resolveFishSizeClass(sp) {
  const sc = sp?.sizeClass;
  if (sc === 'tiny' || sc === 'small' || sc === 'medium' || sc === 'large' || sc === 'huge') {
    return sc;
  }
  const maxCm = Number(sp?.maxCm) || 30;
  if (maxCm <= 20) return 'tiny';
  if (maxCm <= 40) return 'small';
  if (maxCm <= 80) return 'medium';
  if (maxCm <= 160) return 'large';
  return 'huge';
}

/** 体型档对应的剪影与生态缸显示倍率 */
// GEM-10：生态缸内鱼整体放大（小/中型约 ×1.3，大型适度收敛避免占满缸；水下剪影比例保持不变）
export const SIZE_CLASS_SCALES = Object.freeze({
  tiny: { shadow: 0.52, tank: 1.04 },
  small: { shadow: 0.72, tank: 1.2 },
  medium: { shadow: 0.96, tank: 1.36 },
  large: { shadow: 1.24, tank: 1.48 },
  huge: { shadow: 1.52, tank: 1.6 },
});

/**
 * 创建跨环境离屏画布（浏览器 / 小游戏 / Node 无 DOM 时安全返回 null）
 * @param {number} w
 * @param {number} h
 * @returns {HTMLCanvasElement | null}
 */
export function createOffscreenCanvas(w, h) {
  const g = /** @type {any} */ (globalThis);
  if (typeof g.document !== 'undefined' && typeof g.document.createElement === 'function') {
    const c = g.document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  const miniApi = g.tt || g.wx || null;
  if (miniApi && typeof miniApi.createCanvas === 'function') {
    const c = miniApi.createCanvas();
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof g.OffscreenCanvas === 'function') {
    return new g.OffscreenCanvas(w, h);
  }
  return null;
}

/** 金色立绘离屏缓存：按 speciesId 缓存暖金染色后的画布，避免每帧重算 @type {Map<string, HTMLCanvasElement | null>} */
const goldenSpriteCache = new Map();

/**
 * 生成暖金色调染色后的鱼立绘（首次调用时离屏渲染并缓存）
 * @param {string} speciesId
 * @param {HTMLImageElement} sprite
 * @returns {HTMLCanvasElement | null}
 */
function getGoldenSprite(speciesId, sprite) {
  if (goldenSpriteCache.has(speciesId)) return goldenSpriteCache.get(speciesId) || null;
  const raw = /** @type {any} */ (sprite);
  const sw = raw.naturalWidth ?? raw.width ?? 0;
  const sh = raw.naturalHeight ?? raw.height ?? 0;
  if (sw <= 0 || sh <= 0) return null;
  const box = 160;
  const aspect = sw / Math.max(1, sh);
  const cw = Math.max(16, Math.round(aspect >= 1 ? box : box * aspect));
  const ch = Math.max(16, Math.round(aspect >= 1 ? box / aspect : box));
  const off = createOffscreenCanvas(cw, ch);
  if (!off) {
    goldenSpriteCache.set(speciesId, null);
    return null;
  }
  const octx = off.getContext('2d');
  if (!octx) {
    goldenSpriteCache.set(speciesId, null);
    return null;
  }
  octx.clearRect(0, 0, cw, ch);
  octx.drawImage(sprite, 0, 0, cw, ch);
  // 叠加暖金色柔光染色，保留原立绘明暗与墨线层次
  octx.globalCompositeOperation = 'source-atop';
  const grad = octx.createLinearGradient(0, 0, cw, ch);
  grad.addColorStop(0, 'rgba(255, 232, 130, 0.52)');
  grad.addColorStop(0.55, 'rgba(255, 198, 66, 0.42)');
  grad.addColorStop(1, 'rgba(224, 152, 24, 0.48)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, cw, ch);
  octx.globalCompositeOperation = 'source-over';
  goldenSpriteCache.set(speciesId, off);
  return off;
}

/**
 * 绘制四角星芒（用于金色个体闪光粒子）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
function drawGoldSparkleStar(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.2, y - r * 0.2, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.2, y + r * 0.2, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.2, y + r * 0.2, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.2, y - r * 0.2, x, y - r);
  ctx.fill();
}

/**
 * 金色个体背光暖金光晕
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {number} time
 */
function drawGoldenAura(ctx, x, y, scale, time) {
  const pulse = 1 + 0.08 * Math.sin(time * 3.4);
  const rad = 42 * scale * pulse;
  ctx.save();
  if (typeof ctx.createRadialGradient === 'function') {
    const glow = ctx.createRadialGradient(x, y, rad * 0.14, x, y, rad);
    glow.addColorStop(0, 'rgba(255, 238, 150, 0.62)');
    glow.addColorStop(0.55, 'rgba(255, 206, 78, 0.28)');
    glow.addColorStop(1, 'rgba(255, 196, 60, 0)');
    ctx.fillStyle = glow;
  } else {
    ctx.fillStyle = 'rgba(255, 220, 110, 0.32)';
  }
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 金色个体前景金粉闪光（优先 IMG-04 fx_gold_sparkle.png，未到时用程序星芒 + 金粉粒子）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {number} time
 */
export function drawGoldenSparkles(ctx, x, y, scale, time) {
  const fxImg = getMiscImage('fx_gold_sparkle');
  ctx.save();
  ctx.translate(x, y);
  if (fxImg) {
    const size = 80 * scale * (0.94 + 0.08 * Math.sin(time * 3.2));
    ctx.globalAlpha = 0.78 + 0.2 * Math.sin(time * 4.5);
    ctx.rotate(Math.sin(time * 1.4) * 0.12);
    ctx.drawImage(fxImg, -size * 0.5, -size * 0.5, size, size);
    ctx.restore();
    return;
  }

  // 程序化金粉闪光：5 颗错峰闪烁星芒 + 细碎金粉点
  const sparks = [
    { a: 0.4, dist: 24, phase: 0.0, size: 5.5 },
    { a: 1.9, dist: 27, phase: 1.3, size: 4.8 },
    { a: 3.3, dist: 22, phase: 2.5, size: 6.0 },
    { a: 4.7, dist: 28, phase: 3.7, size: 4.4 },
    { a: 5.6, dist: 19, phase: 4.9, size: 5.0 },
  ];
  for (const spk of sparks) {
    const tw = 0.5 + 0.5 * Math.sin(time * 4.2 + spk.phase);
    if (tw < 0.12) continue;
    const ang = spk.a + Math.sin(time * 0.9 + spk.phase) * 0.18;
    const px = Math.cos(ang) * spk.dist * scale;
    const py = Math.sin(ang) * spk.dist * 0.72 * scale - tw * 3 * scale;
    ctx.globalAlpha = 0.35 + tw * 0.65;
    ctx.fillStyle = '#fff5c2';
    drawGoldSparkleStar(ctx, px, py, spk.size * scale * (0.65 + tw * 0.5));
    ctx.fillStyle = '#ffd166';
    drawGoldSparkleStar(ctx, px, py, spk.size * scale * (0.38 + tw * 0.3));
  }
  ctx.fillStyle = '#ffe58f';
  for (let i = 0; i < 6; i++) {
    const ph = (time * 0.9 + i * 0.43) % 1;
    const px = Math.cos(i * 1.25 + time * 0.7) * 26 * scale;
    const py = (12 - ph * 34) * scale;
    ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.85;
    ctx.beginPath();
    ctx.arc(px, py, (1.1 + (i % 2) * 0.7) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 绘制一只可爱的猫猫鱼（支持 8 种形态，贴图就绪时优先绘贴图；支持金色个体表现）
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/catfishData.js').CatfishSpecies} sp
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {number} time
 * @param {number} [facing] 1=向右, -1=向左
 * @param {{ golden?: boolean }} [opts]
 */
export function drawCatfish(ctx, sp, x, y, scale, time, facing = 1, opts = {}) {
  const isGolden = Boolean(opts?.golden);
  if (isGolden) {
    drawGoldenAura(ctx, x, y, scale, time);
  }

  const sprite = sp?.id ? getCatfishImage(sp.id) : null;
  if (sprite) {
    ctx.save();
    const bobY = Math.sin(time * 3.6) * 1.8 * scale;
    const breath = 1 + Math.sin(time * 3.0) * 0.025;
    const tilt = Math.sin(time * 4.2) * 0.045;
    ctx.translate(x, y + bobY);
    ctx.scale(facing * scale * breath, scale * breath);
    ctx.rotate(tilt);

    const rawSprite = /** @type {any} */ (sprite);
    const spriteW = rawSprite.naturalWidth ?? rawSprite.width ?? 0;
    const spriteH = rawSprite.naturalHeight ?? rawSprite.height ?? 0;
    const aspect = spriteW / Math.max(1, spriteH);
    const drawW = aspect >= 1 ? CATFISH_SPRITE_BOX : CATFISH_SPRITE_BOX * aspect;
    const drawH = aspect >= 1 ? CATFISH_SPRITE_BOX / aspect : CATFISH_SPRITE_BOX;
    const drawTarget = isGolden ? getGoldenSprite(sp.id, sprite) || sprite : sprite;
    ctx.drawImage(drawTarget, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
    if (isGolden) {
      drawGoldenSparkles(ctx, x, y, scale, time);
    }
    return;
  }

  const bodyColor = isGolden ? '#ffd166' : sp.bodyColor;
  const accentColor = isGolden ? '#d98a12' : sp.accentColor;
  const finColor = isGolden ? '#fff0a8' : sp.finColor;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const wag = Math.sin(time * 6) * 0.22;

  // 尾巴 / 触手
  ctx.save();
  if (sp.shape === 'jelly') {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6, 8);
      ctx.quadraticCurveTo(i * 7 + Math.sin(time * 4 + i) * 5, 22, i * 5, 34);
      ctx.stroke();
    }
  } else {
    ctx.translate(-22, 0);
    ctx.rotate(wag);
    ctx.fillStyle = finColor;
    ctx.strokeStyle = isGolden ? '#9a6510' : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-14, -14, -20, -8);
    ctx.quadraticCurveTo(-13, 0, -20, 9);
    ctx.quadraticCurveTo(-14, 14, 0, 0);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 身体轮廓
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = isGolden ? '#9a6510' : INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (sp.shape === 'puffer') {
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
  } else if (sp.shape === 'eel') {
    ctx.ellipse(0, 0, 30, 12, 0, 0, Math.PI * 2);
  } else if (sp.shape === 'jelly') {
    ctx.arc(0, 2, 20, Math.PI, 0);
    ctx.quadraticCurveTo(20, 12, 0, 10);
    ctx.quadraticCurveTo(-20, 12, -20, 2);
  } else {
    ctx.ellipse(0, 0, 24, 17, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // 猫耳（所有猫猫鱼的灵魂特征！）
  ctx.fillStyle = bodyColor;
  for (const ex of [6, 16]) {
    ctx.beginPath();
    ctx.moveTo(ex - 5, -12);
    ctx.lineTo(ex, -23);
    ctx.lineTo(ex + 5, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 品种特色花纹 / 发光灯笼
  if (sp.shape === 'goldfish' || sp.shape === 'carp') {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    for (const sx of [-6, 0, 6]) {
      ctx.beginPath();
      ctx.moveTo(sx, -13);
      ctx.lineTo(sx - 2, -4);
      ctx.stroke();
    }
  } else if (sp.shape === 'clown' || sp.shape === 'koi') {
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.ellipse(-6, -4, 7, 10, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (sp.shape === 'lantern') {
    ctx.strokeStyle = '#6c626a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, -14);
    ctx.quadraticCurveTo(26, -32, 34, -14);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 224, 118, 0.35)';
    ctx.beginPath();
    ctx.arc(34, -11, 11 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(34, -11, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 猫脸：眼睛 + 腮红 + 小猫嘴
  ctx.fillStyle = sp.shape === 'lantern' ? '#ffd166' : INK;
  ctx.beginPath();
  ctx.arc(13, -3, 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(244, 138, 128, 0.45)';
  ctx.beginPath();
  ctx.ellipse(10, 3, 3.8, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = sp.shape === 'lantern' ? '#ffd166' : INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(17, 1, 2.4, 0, Math.PI);
  ctx.stroke();

  ctx.restore();
  if (isGolden) {
    drawGoldenSparkles(ctx, x, y, scale, time);
  }
}

/**
 * 解析小猫姿态：渲染层弹簧值优先，缺失时按 phase 给安全默认
 * @param {number} time
 * @param {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} phase
 * @param {{ lean?: number, bounce?: number, shake?: number }} [look]
 */
export function resolveKittyPose(time, phase, look = {}) {
  return {
    lean: Number.isFinite(look.lean) ? /** @type {number} */ (look.lean) : defaultLean(phase, time),
    bounce: Number.isFinite(look.bounce) ? /** @type {number} */ (look.bounce) : defaultBounce(phase, time),
    shake: Number.isFinite(look.shake)
      ? /** @type {number} */ (look.shake)
      : phase === 'reeling'
        ? Math.sin(time * 28) * 1.8
        : 0,
  };
}

/**
 * 当前帧小猫变换：呼吸起伏 + 挤压 + 后仰 + 弹跳 + 遛鱼抖动。
 * drawFishingKitty / 鱼竿 / 前爪遮挡层都必须复用这一份，保证三者永远同源。
 * @param {number} x
 * @param {number} y
 * @param {number} time
 * @param {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} phase
 * @param {{ lean?: number, bounce?: number, shake?: number, squash?: number }} [look]
 */
export function computeKittyTransform(x, y, time, phase, look = {}) {
  const pose = resolveKittyPose(time, phase, look);
  const breath = Math.sin(time * 2.8);
  const squash = breath * 0.018 - (look.squash ?? 0);
  return {
    x: x + pose.shake,
    y: y + breath * 1.5 - pose.bounce,
    rotation: pose.lean,
    scaleX: 1 + squash,
    scaleY: 1 - squash,
  };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, rotation: number, scaleX: number, scaleY: number }} tf
 */
function applyKittyTransform(ctx, tf) {
  ctx.translate(tf.x, tf.y);
  ctx.rotate(tf.rotation);
  ctx.scale(tf.scaleX, tf.scaleY);
}

/**
 * 小猫局部坐标 → 屏幕坐标
 * @param {{ x: number, y: number, rotation: number, scaleX: number, scaleY: number }} tf
 * @param {number} lx
 * @param {number} ly
 */
export function kittyLocalToScreen(tf, lx, ly) {
  const sx = lx * tf.scaleX;
  const sy = ly * tf.scaleY;
  const cos = Math.cos(tf.rotation);
  const sin = Math.sin(tf.rotation);
  return { x: tf.x + sx * cos - sy * sin, y: tf.y + sx * sin + sy * cos };
}

/**
 * 皮肤贴图绘制矩形（小猫局部坐标）：保持比例、坐垫线对齐 KITTY_SEAT_Y、水平居中。
 * 锚点按这个矩形的 0~1 比例换算，4 套 256×256 皮肤因此共用同一套坐标。
 * @param {HTMLImageElement | null} img
 */
function kittySpriteRect(img) {
  const raw = img ? /** @type {any} */ (img) : null;
  const iw = raw ? raw.naturalWidth ?? raw.width ?? 0 : 0;
  const ih = raw ? raw.naturalHeight ?? raw.height ?? 0 : 0;
  const ratio = iw > 0 && ih > 0 ? iw / ih : 1;
  const boxH = KITTY_SPRITE_BOX;
  const boxW = boxH * ratio;
  // 坐垫线（alpha 内容底边）对齐 KITTY_SEAT_Y，而不是贴图矩形底边：
  // ART-06 贴图底部约 8% 是透明留白，按底边对齐会让小猫浮在木板上方。
  const top = KITTY_SEAT_Y - boxH * KITTY_CONTENT_BOTTOM;
  return { left: -boxW / 2, top, w: boxW, h: boxH };
}

/**
 * @param {{ left: number, top: number, w: number, h: number }} rect
 * @param {{ x: number, y: number }} anchor
 */
function anchorLocal(rect, anchor) {
  return { x: rect.left + rect.w * anchor.x, y: rect.top + rect.h * anchor.y };
}

/**
 * 解析小猫骨架：锚点 + 当前帧变换，供 drawFishingKitty、鱼竿与前爪遮挡共用。
 * @param {number} x
 * @param {number} y
 * @param {number} time
 * @param {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} phase
 * @param {{ skinId?: string, scarfId?: string | null, lean?: number, bounce?: number, shake?: number, squash?: number }} [look]
 * @returns {KittyRig}
 */
export function getKittyRig(x, y, time, phase, look = {}) {
  const skinId = look.skinId || DEFAULT_SKIN_ID;
  const rect = kittySpriteRect(getKittySkinImage(skinId));
  const transform = computeKittyTransform(x, y, time, phase, look);
  const headLocal = anchorLocal(rect, KITTY_ANCHORS.head);
  const neckLocal = anchorLocal(rect, KITTY_ANCHORS.neck);
  const gripLocal = anchorLocal(rect, KITTY_ANCHORS.grip);
  return {
    skinId,
    rect,
    transform,
    headLocal,
    neckLocal,
    gripLocal,
    grip: kittyLocalToScreen(transform, gripLocal.x, gripLocal.y),
  };
}

/**
 * 绘制岸边垂钓的小猫（皮肤贴图 + 帽子 / 围巾分层叠加 + 2.5D 微动画）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} time
 * @param {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} phase
 * @param {string} hatId
 * @param {{ skinId?: string, scarfId?: string | null, lean?: number, bounce?: number, shake?: number, squash?: number,
 *   flat?: Record<string, HTMLImageElement | null>, tailAngle?: number }} [look]
 *   lean / bounce / shake 由 SceneRenderer 弹簧平滑后传入；不传时按 phase 给一个安全的默认姿态。
 * @returns {KittyRig} 本帧骨架，SceneRenderer 直接用同一份变换绘制鱼竿与前爪
 */
export function drawFishingKitty(ctx, x, y, time, phase, hatId, look = {}) {
  const rig = getKittyRig(x, y, time, phase, look);
  const palette = paletteFor(rig.skinId);

  ctx.save();
  applyKittyTransform(ctx, rig.transform);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const skinImg = getKittySkinImage(rig.skinId);
  const drewSprite = skinImg ? drawKittySprite(ctx, skinImg) : false;

  if (!drewSprite) {
    drawTail(ctx, time, palette);
    drawBody(ctx, palette);
  }

  // 围巾压在身体与头部之间（贴图猫没有手绘头部，直接叠在脖子上）
  drawScarf(ctx, look.scarfId || null, rig.rect);
  if (!drewSprite) drawHead(ctx, time, phase, palette);
  drawHat(ctx, hatId, rig.rect);

  ctx.restore();
  return rig;
}

/** 岸边小猫和竿共用近侧前爪变换，竿绘制后再让这只爪盖住握把。 */
export function drawRiggedKitty(ctx, x, y, pose, rig, skinId, hatId, scarfId, accessories = {}) {
  const skin = kittySkinRig(rig, skinId);
  if (skin?.partsAvailable) {
    const images = kittyRigImages(skinId, hatId, scarfId, undefined, accessories);
    if (images.body && images.head && images.tail && images.arm_front) {
      const frame = placeKittyRig(skin, pose, x, y + KITTY_SEAT_Y);
      setKittyInteractionFrame(pose, frame.layers);
      const draw = (id) => drawKittyLayer(ctx, frame.layers[id], () => {
        if (id === 'face') {
          if (skin.faceEnabled) drawKittyFace(ctx, pose, skin.anchors, skinId, skin.faceColors);
        } else if (id === 'hat' || id === 'scarf') {
          drawRigAccessory(ctx, skin, id, id === 'hat' ? hatId : scarfId, images[id]);
        } else if (images[id]) {
          if (id === 'neck' || id === 'back' || id === 'face_accessory') {
            const slot = id === 'face_accessory' ? 'face' : id;
            const { x, y, size } = kittyAccessoryRect(skin, id, accessories[slot].equipped);
            ctx.drawImage(images[id], x, y, size, size);
          } else {
            ctx.drawImage(images[id], 0, 0, skin.canvasSize, skin.canvasSize);
          }
        }
      });
      const gripLayer = skin.layers.indexOf('arm_front');
      for (const id of skin.layers.slice(0, gripLayer)) draw(id);
      return { grip: frame.grip, drawGrip: () => {
        for (const id of skin.layers.slice(gripLayer)) draw(id);
      } };
    }
  }

  const look = { skinId, scarfId, lean: pose.body, bounce: pose.lift,
    shake: pose.shift, squash: pose.squash };
  const base = drawFishingKitty(ctx, x, y, pose.time, pose.phase, hatId, look);
  const { rect, transform } = base;
  const origin = kittyLocalToScreen(transform, rect.left, rect.top);
  const fallback = { ...origin, angle: transform.rotation, sx: rect.w * transform.scaleX / 512,
    sy: rect.h * transform.scaleY / 512 };
  setKittyInteractionFrame(pose, { head: fallback, body: fallback, tail: fallback });
  return { grip: base.grip, drawGrip: (angle) => drawKittyGripPaws(ctx, base, angle) };
}

function drawRigAccessory(ctx, skin, id, item, image) {
  if (!item || item === 'none') return;
  if (image) {
    const { x, y, size } = kittyAccessoryRect(skin, id, item);
    ctx.drawImage(image, x, y, size, size);
    return;
  }
  // Aligned assets can arrive after the original individual accessory sprites.
  const hat = id === 'hat';
  const legacy = hat ? getKittyHatImage(item) : getKittyScarfImage(item);
  const fit = hat ? KITTY_HAT_FIT[item] || DEFAULT_HAT_FIT : KITTY_SCARF_FIT[item] || DEFAULT_SCARF_FIT;
  const [x, y] = skin.anchors[id];
  const scale = skin.accessoryScale[id] * (hat ? 3.6 : 3.35);
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (legacy && drawAnchoredAccessory(ctx, legacy, hat ? HAT_DRAW_SIZE : SCARF_DRAW_SIZE, { x: 0, y: 0 }, fit)) return;
  if (hat) {
    ctx.translate(0, PROCEDURAL_HAT_ANCHOR_Y);
    drawProceduralHat(ctx, item);
  } else {
    drawProceduralScarf(ctx, item);
  }
}

/** @param {string} phase @param {number} time */
function defaultLean(phase, time) {
  if (phase === 'charging') return -0.05;
  if (phase === 'casting') return 0.06;
  if (phase === 'reeling') return 0.045;
  if (phase === 'escaped') return -0.04;
  return Math.sin(time * 1.6) * 0.012;
}

/** @param {string} phase @param {number} time */
function defaultBounce(phase, time) {
  if (phase === 'caught') return Math.abs(Math.sin(time * 7.5)) * 9;
  if (phase === 'biting') return Math.abs(Math.sin(time * 9)) * 2.5;
  return 0;
}

/**
 * 皮肤贴图：保持比例、坐垫线对齐 KITTY_SEAT_Y、水平居中（与 kittySpriteRect 同源）
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 */
function drawKittySprite(ctx, img) {
  const raw = /** @type {any} */ (img);
  const iw = raw.naturalWidth ?? raw.width ?? 0;
  const ih = raw.naturalHeight ?? raw.height ?? 0;
  if (iw <= 0 || ih <= 0) return false;
  const rect = kittySpriteRect(img);
  ctx.drawImage(img, rect.left, rect.top, rect.w, rect.h);
  return true;
}

/**
 * 前爪握竿遮挡层（DEV-05）：必须在鱼竿之后调用，让爪子压住握柄而不是悬空。
 * 与 drawFishingKitty 共用 rig 变换，呼吸 / 后仰 / 挤压 / 弹跳时爪子与竿同步。
 * 实机终校：ART-06 皮肤已经手绘了精致的双前爪，这里只保留一小块毛色掌心压住握柄，
 * 不再画脚趾块，避免盖掉手绘爪型。填充用当前皮肤毛色（palette.head），与皮肤连成一体。
 * @param {CanvasRenderingContext2D} ctx
 * @param {KittyRig} rig
 * @param {number} rodAngle 竿身在屏幕空间的倾角（弧度）
 */
export function drawKittyGripPaws(ctx, rig, rodAngle) {
  const palette = paletteFor(rig.skinId);
  const localAngle = rodAngle - rig.transform.rotation;

  ctx.save();
  applyKittyTransform(ctx, rig.transform);
  ctx.translate(rig.gripLocal.x, rig.gripLocal.y);
  ctx.rotate(localAngle);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = palette.head;
  ctx.strokeStyle = INK;
  ctx.lineWidth = GRIP_PAW.stroke;

  // 掌心块：只覆盖握柄那一小段，双爪轮廓留给皮肤贴图
  ctx.beginPath();
  ctx.ellipse(0, 0, GRIP_PAW.rx, GRIP_PAW.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 两道浅指缝：交代「手指扣住竿身」的握持感
  ctx.strokeStyle = 'rgba(92, 70, 54, 0.36)';
  ctx.lineWidth = 1;
  for (const fx of [-1.6, 1.4]) {
    ctx.beginPath();
    ctx.moveTo(fx, -2.6);
    ctx.lineTo(fx, 2.8);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 程序化尾巴（带环纹）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} time
 * @param {typeof SKIN_PALETTES.orange_tabby} palette
 */
function drawTail(ctx, time, palette) {
  ctx.save();
  ctx.translate(-24, 16);
  ctx.rotate(Math.sin(time * 3.2) * 0.25);
  ctx.strokeStyle = palette.tail;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-22, -6, -18, -28);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // 尾巴环纹（虎斑 / 三花）
  if (palette.pattern === 'tabby' || palette.pattern === 'calico') {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.6;
    for (const t of [0.4, 0.68]) {
      const px = 2 * (1 - t) * t * -22 + t * t * -18;
      const py = 2 * (1 - t) * t * -6 + t * t * -28;
      ctx.beginPath();
      ctx.moveTo(px - 4, py);
      ctx.lineTo(px + 4, py - 1.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * 程序化身体 + 前爪 + 皮肤花纹
 * @param {CanvasRenderingContext2D} ctx
 * @param {typeof SKIN_PALETTES.orange_tabby} palette
 */
function drawBody(ctx, palette) {
  ctx.fillStyle = palette.body;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 12, 27, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (palette.pattern === 'tuxedo') {
    // 奶牛猫的白色胸口
    ctx.fillStyle = palette.muzzle;
    ctx.beginPath();
    ctx.ellipse(4, 20, 15, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (palette.pattern === 'calico') {
    ctx.fillStyle = 'rgba(226, 138, 114, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-14, 8, 10, 12, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 130, 116, 0.55)';
    ctx.beginPath();
    ctx.ellipse(15, 20, 8, 9, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 前爪：让小猫看起来真的扶着鱼竿
  ctx.fillStyle = palette.muzzle;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  for (const [px, py, rx] of [[6, 31, 6.5], [18, 30, 6]]) {
    ctx.beginPath();
    ctx.ellipse(px, py, rx, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/**
 * 程序化头部：耳朵、花纹、表情、腮红、胡须
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} time
 * @param {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} phase
 * @param {typeof SKIN_PALETTES.orange_tabby} palette
 */
function drawHead(ctx, time, phase, palette) {
  ctx.fillStyle = palette.head;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(2, -16, 24, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 猫耳 + 内侧绒毛
  for (const [ex, dir] of [[-14, -1], [18, 1]]) {
    ctx.fillStyle = palette.ear;
    ctx.beginPath();
    ctx.moveTo(ex - 7 * dir, -28);
    ctx.lineTo(ex + 2 * dir, -44);
    ctx.lineTo(ex + 9 * dir, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(240, 150, 140, 0.4)';
    ctx.beginPath();
    ctx.moveTo(ex - 3 * dir, -29);
    ctx.lineTo(ex + 2 * dir, -39);
    ctx.lineTo(ex + 6 * dir, -28);
    ctx.closePath();
    ctx.fill();
  }

  // 皮肤花纹
  if (palette.pattern === 'tabby') {
    ctx.strokeStyle = 'rgba(217, 118, 52, 0.7)';
    ctx.lineWidth = 2.4;
    for (const sx of [-2, 4, 10]) {
      ctx.beginPath();
      ctx.moveTo(sx, -36);
      ctx.lineTo(sx + 1, -31);
      ctx.stroke();
    }
  } else if (palette.pattern === 'calico') {
    ctx.fillStyle = 'rgba(226, 138, 114, 0.8)';
    ctx.beginPath();
    ctx.ellipse(-12, -26, 9, 7, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 130, 116, 0.65)';
    ctx.beginPath();
    ctx.ellipse(15, -24, 7, 6, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (palette.pattern === 'tuxedo') {
    // 奶牛猫的白口罩
    ctx.fillStyle = palette.muzzle;
    ctx.beginPath();
    ctx.ellipse(3, -5, 13, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 表情切换
  ctx.strokeStyle = INK;
  ctx.fillStyle = palette.eye;
  ctx.lineWidth = 2.2;
  if (phase === 'caught') {
    for (const ex of [-6, 12]) {
      ctx.beginPath();
      ctx.arc(ex, -16, 4, Math.PI, 0);
      ctx.stroke();
    }
  } else if (phase === 'reeling' || phase === 'biting') {
    ctx.beginPath();
    ctx.moveTo(-10, -19); ctx.lineTo(-4, -15); ctx.lineTo(-10, -12);
    ctx.moveTo(15, -19); ctx.lineTo(9, -15); ctx.lineTo(15, -12);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-6, -16, 2.7, 0, Math.PI * 2);
    ctx.arc(12, -16, 2.7, 0, Math.PI * 2);
    ctx.fill();
    // 高光让眼睛更软
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(-5, -17, 0.9, 0, Math.PI * 2);
    ctx.arc(13, -17, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // 腮红与猫嘴
  ctx.fillStyle = 'rgba(240, 134, 120, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-12, -10, 4.5, 2.5, 0, 0, Math.PI * 2);
  ctx.ellipse(17, -10, 4.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(1, -11, 2.8, 0, Math.PI);
  ctx.arc(6.5, -11, 2.8, 0, Math.PI);
  ctx.stroke();

  // 胡须（深色皮肤用浅色胡须）
  ctx.strokeStyle = palette.pattern === 'tuxedo' || palette.pattern === 'plain'
    ? 'rgba(255, 250, 240, 0.55)'
    : 'rgba(92, 70, 54, 0.5)';
  ctx.lineWidth = 1.1;
  for (const [wy, len] of [[-9, 12], [-5, 10]]) {
    ctx.beginPath();
    ctx.moveTo(-15, wy);
    ctx.lineTo(-15 - len, wy - 3);
    ctx.moveTo(19, wy);
    ctx.lineTo(19 + len, wy - 3);
    ctx.stroke();
  }
}

/**
 * 帽子：优先分层贴图，缺失时回退手绘。
 * 每款帽子用自己的贴图接触点对齐头顶，透明画布留白不会再造成帽子漂移。
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} hatId
 * @param {{ left: number, top: number, w: number, h: number }} rect 皮肤贴图绘制矩形（小猫局部坐标）
 */
function drawHat(ctx, hatId, rect) {
  if (!hatId) return;
  const fit = KITTY_HAT_FIT[hatId] || DEFAULT_HAT_FIT;
  const head = anchorLocal(rect, KITTY_ANCHORS.head);
  const img = getKittyHatImage(hatId);
  if (img && drawAnchoredAccessory(ctx, img, HAT_DRAW_SIZE, head, fit)) return;

  // 手绘回退的帽檐约在局部 y=-30，先把它平移到贴图接触锚点。
  ctx.save();
  ctx.translate(head.x + fit.dx, head.y + fit.dy + PROCEDURAL_HAT_ANCHOR_Y);
  ctx.rotate(fit.rotation);
  ctx.scale(fit.scale, fit.scale);
  drawProceduralHat(ctx, hatId);
  ctx.restore();
}

/**
 * 围巾 / 颈饰：优先分层贴图，缺失时回退手绘。贴图中心跟随颈部骨架。
 * @param {CanvasRenderingContext2D} ctx
 * @param {string | null} scarfId
 * @param {{ left: number, top: number, w: number, h: number }} rect 皮肤贴图绘制矩形（小猫局部坐标）
 */
function drawScarf(ctx, scarfId, rect) {
  if (!scarfId || scarfId === 'none') return;
  const fit = KITTY_SCARF_FIT[scarfId] || DEFAULT_SCARF_FIT;
  const neck = anchorLocal(rect, KITTY_ANCHORS.neck);
  const img = getKittyScarfImage(scarfId);
  if (img && drawAnchoredAccessory(ctx, img, SCARF_DRAW_SIZE, neck, fit)) return;

  ctx.save();
  ctx.translate(neck.x + fit.dx, neck.y + fit.dy);
  ctx.rotate(fit.rotation);
  ctx.scale(fit.scale, fit.scale);
  drawProceduralScarf(ctx, scarfId);
  ctx.restore();
}

/**
 * 以附件贴图内部的归一化锚点定位，确保旋转和缩放围绕接触点发生。
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 * @param {number} boxHeight
 * @param {{ x: number, y: number }} anchor
 * @param {AccessoryFit} fit
 */
function drawAnchoredAccessory(ctx, img, boxHeight, anchor, fit) {
  const raw = /** @type {any} */ (img);
  const iw = raw.naturalWidth ?? raw.width ?? 0;
  const ih = raw.naturalHeight ?? raw.height ?? 0;
  if (iw <= 0 || ih <= 0) return false;

  const drawHeight = boxHeight * fit.scale;
  const drawWidth = drawHeight * (iw / ih);
  ctx.save();
  ctx.translate(anchor.x + fit.dx, anchor.y + fit.dy);
  ctx.rotate(fit.rotation);
  ctx.drawImage(
    img,
    -drawWidth * fit.anchorX,
    -drawHeight * fit.anchorY,
    drawWidth,
    drawHeight,
  );
  ctx.restore();
  return true;
}

/** @param {CanvasRenderingContext2D} ctx @param {string} hatId */
function drawProceduralHat(ctx, hatId) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  if (hatId === 'straw') {
    ctx.fillStyle = '#f2d084';
    ctx.beginPath();
    ctx.ellipse(2, -33, 28, 7, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(2, -34, 14, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#e07a5f';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-11, -34); ctx.lineTo(15, -34);
    ctx.stroke();
  } else if (hatId === 'sailor') {
    ctx.fillStyle = '#fefcf7';
    ctx.beginPath();
    ctx.arc(2, -34, 15, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5c94bd';
    ctx.fillRect(-13, -38, 30, 6);
    ctx.strokeRect(-13, -38, 30, 6);
  } else if (hatId === 'frog') {
    ctx.fillStyle = '#8ec07c';
    ctx.beginPath();
    ctx.arc(2, -33, 17, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (const fx of [-8, 12]) {
      ctx.fillStyle = '#8ec07c';
      ctx.beginPath(); ctx.arc(fx, -46, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(fx, -46, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(fx, -46, 1.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (hatId === 'beret') {
    // 画家贝雷帽：软塌帽冠 + 小揪揪 + 帽檐
    ctx.fillStyle = '#c96f6f';
    ctx.beginPath();
    ctx.ellipse(3, -37, 20, 13, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1, -50, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a9545c';
    ctx.beginPath();
    ctx.ellipse(2, -28, 15, 4.4, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'star_nightcap') {
    // 星星睡帽：暖蓝软帽身 + 垂下的小帽尖绒球 + 奶白帽檐 + 星点
    ctx.fillStyle = '#8fb3d9';
    ctx.beginPath();
    ctx.moveTo(-15, -29);
    ctx.quadraticCurveTo(-19, -55, 4, -59);
    ctx.quadraticCurveTo(23, -61, 20, -47);
    ctx.quadraticCurveTo(15, -34, 18, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6e8';
    ctx.beginPath();
    ctx.arc(7, -63, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fdf6ea';
    ctx.beginPath();
    ctx.ellipse(2, -28, 17.5, 5, -0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe4a0';
    for (const [sx, sy, sr] of [[-6, -44, 2], [3, -52, 1.6], [11, -40, 1.8]]) {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {string} scarfId */
function drawProceduralScarf(ctx, scarfId) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  if (scarfId === 'red_plaid') {
    ctx.fillStyle = '#d4574e';
    ctx.beginPath();
    ctx.moveTo(-17, -2);
    ctx.quadraticCurveTo(2, 8, 20, -1);
    ctx.lineTo(20, 8);
    ctx.quadraticCurveTo(2, 17, -17, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 红格纹
    ctx.strokeStyle = 'rgba(255, 235, 220, 0.7)';
    ctx.lineWidth = 1.5;
    for (const gx of [-9, 1, 11]) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx - 2, 11);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120, 40, 40, 0.4)';
    for (const gy of [2, 8]) {
      ctx.beginPath();
      ctx.moveTo(-16, gy);
      ctx.quadraticCurveTo(2, gy + 7, 19, gy + 1);
      ctx.stroke();
    }
    // 垂下的一端
    ctx.fillStyle = '#c94f46';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(14, 6);
    ctx.quadraticCurveTo(21, 17, 14, 24);
    ctx.lineTo(8, 21);
    ctx.quadraticCurveTo(12, 13, 8, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (scarfId === 'bell_ribbon') {
    // 铃铛领结
    ctx.fillStyle = '#7fb3d5';
    ctx.beginPath();
    ctx.moveTo(2, 3); ctx.lineTo(-12, -3); ctx.lineTo(-12, 9); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, 3); ctx.lineTo(16, -3); ctx.lineTo(16, 9); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5c94bd';
    ctx.beginPath();
    ctx.arc(2, 3, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.arc(4, 11, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b07a2a';
    ctx.beginPath();
    ctx.arc(4, 13, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (scarfId === 'fish_pendant') {
    // 细绳 + 小鱼挂坠
    ctx.strokeStyle = '#b98a5e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-15, -1);
    ctx.quadraticCurveTo(2, 11, 19, 0);
    ctx.stroke();
    ctx.fillStyle = '#f4c95d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(4, 11, 6, 3.8, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1, 11);
    ctx.lineTo(-6, 8);
    ctx.lineTo(-6, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(7, 10, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
