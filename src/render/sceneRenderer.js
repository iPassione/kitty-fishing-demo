// @ts-check
import { eventFade } from '../core/fishingEvents.js?v=e72585b2';
import { AUTO_FISHING, CATFISH_SPECIES, ROD_UPGRADES, getSpeciesById, getSpeciesForBiome } from '../core/catfishData.js?v=e72585b2';
import { createAquariumLife } from '../core/aquariumLife.js?v=e72585b2';
import {
  getBobberImage,
  getCatfishImage,
  getDecorImage,
  getDockBasketImages,
  getIceHoleImages,
  getLoadedImage,
  preloadImage,
  getMiscImage,
  getPierImage,
  getSceneImage,
  getSceneImageForBiome,
  getWeatherSkyImage,
} from './assetLoader.js?v=e72585b2';
import {
  KITTY_SEAT_Y,
  SIZE_CLASS_SCALES,
  createOffscreenCanvas,
  drawCatfish,
  drawRiggedKitty,
  resolveFishSizeClass,
} from './catfishDraw.js?v=e72585b2';
import { drawHollySprig, KittyAnimator, loadKittyRig } from './kittyRig.js?v=e72585b2';
import { FISH_PET_LINES, KITTY_LINES } from '../core/dialogue.js?v=e72585b2';
import { resolveFishFacePoints, sampleEyelidColor } from './fishFaceAnchors.js?v=e72585b2';
import { CastCamera, getCastTrajectory, getFishingLinePoint, getLandingPerspective, getLineSag, projectIceCast } from './castCamera.js?v=e72585b2';
import { FJORD_ID, ICE_HOLES, getIceLevel } from '../core/iceFishing.js?v=e72585b2';
import { YULE_EVENT_ID } from '../core/seasonalEvents.js?v=e72585b2';
import { KITTY_IDLE } from '../core/fishingEngine.js?v=e72585b2';
import {
  DOCK_BASKET_CATCH_SECONDS, DOCK_BASKET_DROP_SECONDS, drawDockBasket, drawDockBasketCatch,
  drawDockBasketForeground, getDockBasketFill, getDockBasketPose,
} from './dockBasket.js?v=e72585b2';
import {
  PET_GUIDE_DURATION,
  PET_GUIDE_REPLAY_DELAY,
  computeCastGuideFrame,
  computePetGuideFrame,
  computeReelGuideFrame,
  computeToyGuideFrame,
  drawCastGhostChargeBar,
  drawGuidePaw,
  drawPawTrail,
  drawPetRewardOverlay,
} from './guidePaw.js?v=e72585b2';
import {
  JORMUNGANDR_ID,
  drawAquariumJormungandrBody,
  drawAquariumJormungandrHead,
  drawJormungandrFishingCoils,
} from './jormungandr.js?v=e72585b2';

const AUTO_FISH_RELEASE = 0.28;

const INK = '#5c4636';

/**
 * ART-06 绘本木码头贴图参数。
 * - PIER_DECK_TOP：贴图内「小猫落座线」的归一化高度。美术实测甲板上沿在 0.238（y=38/160）；
 *   这里取 0.34，等于让小猫坐在甲板靠后的板面中段（比上沿低约 11px 的视觉深度），
 *   而不是骑在最上沿的板缝上。0.34 已通过 127.0.0.1:8080 实机 snapshot 视觉验收；
 *   换成 0.238 会让猫退到甲板最上沿，属于「落座深度」选择而非 bug，勿当成算错改回去。
 * - PIER_LEFT / PIER_WIDTH：靠左延伸，宽度按画面宽度比例，避免压到右侧浮漂区。
 */
const PIER_DECK_TOP = 0.34;
const PIER_LEFT = -14;
const PIER_WIDTH = 0.56;

/**
 * 兼容无原生 ctx.roundRect 环境（如部分抖音/低版本 iOS 基础库）的圆角矩形路径
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const rad = Math.max(0, Math.min(r, safeW * 0.5, safeH * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
  ctx.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
  ctx.arcTo(x, y + safeH, x, y, rad);
  ctx.arcTo(x, y, x + safeW, y, rad);
  ctx.closePath();
}

/** 不同海域水下剪影的色调，让四片水域一眼可辨（含 SPECIES_V2 雾林深潭的深青绿） */
export const SHADOW_COLORS = {
  dandelion_creek: 'rgba(38, 86, 92, 0.28)',
  sakura_lake: 'rgba(104, 61, 76, 0.24)',
  starlight_sea: 'rgba(178, 222, 255, 0.22)',
  misty_pool: 'rgba(18, 68, 66, 0.34)',
  yunmeng_marsh: 'rgba(41, 95, 103, 0.28)',
};

/**
 * 计算生态缸“可用水域”（GEM-06 唯一数据源）：
 * 顶部 HUD + 相机按钮下沿 到 底部生态缸折叠栏上沿之间，所有摆件、陈列柜、鱼的活动范围均以此为准。
 * @param {number} w
 * @param {number} h
 * @param {{ innerX?: number, innerW?: number, hudTopY?: number, hudRowH?: number, tabBarY?: number, menuButton?: { bottom?: number } | null } | null} [layout]
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function computeAquariumWaterBounds(w, h, layout = null) {
  const safeW = Math.max(240, Number(w) || 390);
  const safeH = Math.max(420, Number(h) || 680);
  const x = Number.isFinite(layout?.innerX) ? /** @type {number} */ (layout.innerX) : 12;
  const width = Math.max(120, Number.isFinite(layout?.innerW) ? /** @type {number} */ (layout.innerW) : safeW - x * 2);
  const hudBottom = layout && Number.isFinite(layout.hudTopY) && Number.isFinite(layout.hudRowH)
    ? layout.hudTopY + layout.hudRowH
    : 46;
  const menuBottom = layout?.menuButton && Number.isFinite(layout.menuButton.bottom)
    ? /** @type {number} */ (layout.menuButton.bottom)
    : 0;
  // 留出顶部 HUD 下方拍照按钮（高 34 + 间距 8 + 留白 10）
  const top = Math.max(hudBottom + 52, menuBottom > 0 ? menuBottom + 52 : 0, 96);
  // 底部折叠栏高 44 + 与 Tab 栏间距 10 + 水域底边距 8 = 62
  const tabBarY = Number.isFinite(layout?.tabBarY) ? /** @type {number} */ (layout.tabBarY) : safeH - 66;
  const bottom = Math.max(top + 140, tabBarY - 62);
  return { x, y: top, width, height: bottom - top };
}

/** 稀有度对应的水下深度区间（0=水面, 1=水底）与剪影抽取权重因子 */
const SHADOW_DEPTH_BY_RARITY = {
  common: { minDepth: 0.14, maxDepth: 0.56, alpha: 0.92 },
  rare: { minDepth: 0.26, maxDepth: 0.68, alpha: 0.86 },
  epic: { minDepth: 0.46, maxDepth: 0.82, alpha: 0.78 },
  legendary: { minDepth: 0.6, maxDepth: 0.9, alpha: 0.72 },
  mythic: { minDepth: 0.66, maxDepth: 0.92, alpha: 0.68 },
};

/** 各级逗猫竿的材质配色与竿尖挂件 */
const ROD_STYLES = {
  1: { grip: '#8d6e5a', body: '#b5835a', tip: '#d9a878', trim: '#7f5539', trinket: 'yarn' },
  2: { grip: '#7d5b41', body: '#a9714b', tip: '#d7a06e', trim: '#e3b23c', trinket: 'bell' },
  3: { grip: '#a06d84', body: '#c98aa3', tip: '#e8b3c4', trim: '#f3c6d0', trinket: 'petal' },
  4: { grip: '#4f4b78', body: '#6d689c', tip: '#9b95c9', trim: '#ffe4a0', trinket: 'star' },
  6: { grip: '#436d72', body: '#70a4a3', tip: '#bde5d9', trim: '#f9fff3', trinket: 'cloud' },
  7: { grip: '#3a315e', body: '#655295', tip: '#bcb3ee', trim: '#ffe59b', trinket: 'galaxy' },
};

/**
 * 鱼竿握把中段在竿身曲线上的参数位置（0~1）。
 * drawRod 会把该点锁定到 kittyRig.grip，t 小于该值的部分即「竿尾沿反切线伸出」的一小截。
 */
const ROD_GRIP_T = 0.12;

// Traced just inside the Aurora Fjord artwork's open sky, in source-image coordinates.
const FJORD_SKY_EDGE = [
  [0.13, 0], [0.99, 0], [0.99, 0.095], [0.90, 0.119], [0.83, 0.151],
  [0.77, 0.188], [0.70, 0.204], [0.63, 0.204], [0.56, 0.228], [0.46, 0.245],
  [0.34, 0.246], [0.27, 0.229], [0.23, 0.195], [0.195, 0.143], [0.16, 0.089],
];
const FJORD_AURORA_CURTAINS = [
  { color: '139,242,198', points: [[0.28, 0.151], [0.41, 0.131], [0.54, 0.098], [0.67, 0.069], [0.80, 0.073]] },
  { color: '202,158,249', points: [[0.37, 0.202], [0.49, 0.178], [0.60, 0.159], [0.71, 0.129], [0.82, 0.099]] },
];

/**
 * 计算等比铺满画布时的源图裁切，使叠层与背景使用同一坐标系。
 * @param {HTMLImageElement} img
 * @param {number} w
 * @param {number} h
 */
function getImageCoverCrop(img, w, h) {
  const raw = /** @type {any} */ (img);
  const iw = raw.naturalWidth ?? raw.width ?? 0;
  const ih = raw.naturalHeight ?? raw.height ?? 0;
  if (iw <= 0 || ih <= 0) return;
  const imgRatio = iw / Math.max(1, ih);
  const canvasRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (imgRatio > canvasRatio) {
    sw = ih * canvasRatio;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / canvasRatio;
    sy = (ih - sh) * 0.5;
  }
  return { sx, sy, sw, sh, iw, ih };
}

function drawImageCover(ctx, img, w, h) {
  const crop = getImageCoverCrop(img, w, h);
  if (!crop) return;
  const { sx, sy, sw, sh } = crop;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/**
 * 垂钓主场景 + 喵鱼生态缸 Canvas 2D 渲染器（风格 A 暖色调绘本风）
 */
const AQUARIUM_LIGHT_KEYS = [
  { h: 0.0, r: 16, g: 30, b: 62, a: 0.36, glow: 1.0 },   // 深夜暗蓝
  { h: 5.0, r: 34, g: 48, b: 82, a: 0.28, glow: 0.72 },  // 拂晓前
  { h: 7.2, r: 255, g: 214, b: 158, a: 0.22, glow: 0.08 }, // 清晨偏暖
  { h: 10.5, r: 255, g: 250, b: 238, a: 0.04, glow: 0.0 }, // 白天明亮
  { h: 15.5, r: 255, g: 245, b: 224, a: 0.06, glow: 0.0 }, // 午后明亮
  { h: 18.2, r: 246, g: 148, b: 128, a: 0.26, glow: 0.32 }, // 黄昏橙粉
  { h: 20.5, r: 36, g: 46, b: 86, a: 0.30, glow: 0.85 },  // 入夜
  { h: 22.5, r: 16, g: 30, b: 62, a: 0.36, glow: 1.0 },   // 夜里暗蓝
];

/**
 * GEM-14：按连续本地小时（含分钟小数）与当前天气平滑插值生态缸光线参数
 * @param {number} hourFloat 0..24 连续小时（如 6.5 表示 06:30）
 * @param {string} [weatherId='sunny']
 */
export function computeAquariumLighting(hourFloat, weatherId = 'sunny') {
  const h = Number.isFinite(hourFloat) ? ((hourFloat % 24) + 24) % 24 : 12;
  let k0 = AQUARIUM_LIGHT_KEYS[AQUARIUM_LIGHT_KEYS.length - 1];
  let k1 = AQUARIUM_LIGHT_KEYS[0];
  let span = 24 - k0.h + k1.h;
  let offset = h >= k0.h ? h - k0.h : 24 - k0.h + h;

  for (let i = 0; i < AQUARIUM_LIGHT_KEYS.length - 1; i++) {
    const a = AQUARIUM_LIGHT_KEYS[i];
    const b = AQUARIUM_LIGHT_KEYS[i + 1];
    if (h >= a.h && h <= b.h) {
      k0 = a;
      k1 = b;
      span = Math.max(0.001, b.h - a.h);
      offset = h - a.h;
      break;
    }
  }
  const t = Math.max(0, Math.min(1, offset / span));
  const s = t * t * (3 - 2 * t);
  let r = k0.r + (k1.r - k0.r) * s;
  let g = k0.g + (k1.g - k0.g) * s;
  let b = k0.b + (k1.b - k0.b) * s;
  let alpha = k0.a + (k1.a - k0.a) * s;
  let nightGlow = k0.glow + (k1.glow - k0.glow) * s;

  const rainyFactor = weatherId === 'rainy' ? 1 : 0;
  const starryFactor = weatherId === 'starry' ? 1 : 0;

  if (rainyFactor > 0) {
    r = r * 0.55 + 118 * 0.45;
    g = g * 0.55 + 132 * 0.45;
    b = b * 0.55 + 146 * 0.45;
    alpha = Math.min(0.46, Math.max(alpha, 0.2) + 0.08);
  } else if (starryFactor > 0) {
    r = r * 0.72 + 24 * 0.28;
    g = g * 0.72 + 36 * 0.28;
    b = b * 0.72 + 76 * 0.28;
    alpha = Math.min(0.44, Math.max(alpha, 0.16) + 0.06);
    nightGlow = Math.max(nightGlow, 0.55);
  }

  const ri = Math.round(r);
  const gi = Math.round(g);
  const bi = Math.round(b);
  return {
    r: ri,
    g: gi,
    b: bi,
    alpha,
    nightGlow,
    rainyFactor,
    starryFactor,
    topRgba: `rgba(${ri}, ${gi}, ${bi}, ${(alpha * 1.05).toFixed(3)})`,
    midRgba: `rgba(${ri}, ${gi}, ${bi}, ${(alpha * 0.72).toFixed(3)})`,
    botRgba: `rgba(${ri}, ${gi}, ${bi}, ${(alpha * 1.12).toFixed(3)})`,
  };
}

/**
 * GEM-21：根据升级前后两级鱼竿的数值差，挑选变化最明显的一项作为首次遛鱼飘字文案
 * @param {any} prevRod
 * @param {any} nextRod
 * @returns {{ metric: 'zone' | 'speed' | 'control', text: string }}
 */
export function computeRodUpgradeHighlight(prevRod, nextRod) {
  const prevControl = Number(prevRod?.control) || 0;
  const nextControl = Number(nextRod?.control) || 0;
  const prevZone = Number(prevRod?.zoneBonus) || 0;
  const nextZone = Number(nextRod?.zoneBonus) || 0;
  const prevSpeed = Number(prevRod?.reelSpeed) || 1;
  const nextSpeed = Number(nextRod?.reelSpeed) || 1;

  const zoneScore = Math.max(0, (nextZone - prevZone) / 0.025);
  const speedScore = Math.max(0, (nextSpeed / Math.max(0.05, prevSpeed) - 1) / 0.14);
  const controlScore = Math.max(0, (nextControl - prevControl) / 0.22);

  if (zoneScore >= speedScore && zoneScore > 0) {
    return { metric: 'zone', text: '舒适区变宽了' };
  }
  if (speedScore > 0) {
    return { metric: 'speed', text: '收线更快了' };
  }
  if (controlScore > 0) {
    return { metric: 'control', text: '遛鱼更轻松了' };
  }
  return { metric: 'zone', text: '舒适区变宽了' };
}

export class SceneRenderer {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.width = 390;
    this.height = 680;
    // 水下漫游的猫猫鱼剪影（按当前海域鱼种立绘实时生成并缓存）
    /** @type {Array<{ speciesId: string, x: number, y: number, depthRatio: number, vx: number, scale: number, alpha: number, phase: number }>} */
    this.shadows = [];
    this.shadowBiomeId = '';
    /** 剪影离屏缓存：key=`${speciesId}:${tint}` -> { canvas, hasSprite } @type {Map<string, { canvas: HTMLCanvasElement | null, hasSprite: boolean }>} */
    this.silhouetteCache = new Map();
    /** 天空羽化离屏缓存（GEM-05）：key=`${weatherId}:${w}:${destH}` -> { canvas, img } @type {Map<string, { canvas: HTMLCanvasElement | null, img: any }>} */
    this.weatherSkyCache = new Map();
    // 生态缸互动视觉粒子与触控波纹（GEM-02：位置与行为统一由 core/aquariumLife 驱动）
    this.fallbackAquariumLife = null;
    /** @type {Array<{ kind: string, x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number, text?: string }>} */
    this.aquariumEffects = [];
    this.aquariumPointer = { x: 0, y: 0, active: false, pulse: 0 };
    this.photoFlashTimer = 0;
    // GEM-08 / GEM-23：猫爪引导示范状态（撸鱼 10 秒重播、首次抛竿与首次遛鱼示范）
    this.petHintTimer = 0;
    this.petGuideActive = false;
    this.petGuideElapsed = 0;
    this.petGuideCooldown = 0;
    this.petGuidePressFired = false;
    this.toyGuideActive = false;
    this.toyGuideElapsed = 0;
    this.toyGuidePrevPhase = '';
    this.showCastGuide = false;
    this.showReelGuide = false;
    this.controlBarY = null;
    this.castGuideElapsed = 0;
    this.reelGuideElapsed = 0;
    this.castGuidePrevPhase = '';
    this.reelGuidePrevPhase = '';
    /** @type {string[]} */
    this.guideEvents = [];
    this.fishPetCount = 0;
    this.fishPetLines = new Map();
    this.fishPetLineCooldown = 0;
    this.kittySpeech = null;
    this.kittySpeechPurring = false;
    this.kittySpeechSubject = null;
    this.kittySpeechPendingLegendary = false;
    this.kittySpeechCounts = { pet: 0, legendary: 0, escape: 0 };
    this.foodHintTimer = 0;
    // GEM-10：每条鱼的平滑过渡视觉状态（缓入缓出，无瞬跳）与逗猫棒羽毛缓动状态
    /** @type {Map<string, { tilt: number, sx: number, sy: number, offsetY: number, alpha: number, pushX: number, pushY: number, blushAlpha: number, eyeSquint: number }>} */
    this.fishVisuals = new Map();
    this.toyVisual = { x: 0, y: 0, prevX: 0, sway: 0, alpha: 0 };
    // 星光海背景的确定性星点（相对坐标，随画面尺寸缩放）
    this.stars = Array.from({ length: 34 }, (_, i) => ({
      fx: ((i * 73 + 19) % 100) / 100,
      fy: ((i * 41 + 7) % 100) / 100,
      phase: (i * 1.73) % (Math.PI * 2),
      size: 0.9 + (i % 3) * 0.55,
    }));
    // 生态缸羁绊微光粒子
    /** @type {Array<{x:number, y:number, vy:number, phase:number, life:number, maxLife:number, size:number, kind:'heart'|'star'}>} */
    this.bondParticles = [];
    this.bondSpawnTimer = 0;
    // DEV-04：猫猫鱼粮饱腹增产 Buff 的暖光气泡
    /** @type {Array<{x:number, y:number, vy:number, drift:number, life:number, maxLife:number, r:number}>} */
    this.feedBubbles = [];
    this.feedSpawnTimer = 0;
    // DEV-03：竿身弹簧阻尼与小猫姿态的渲染层平滑状态（核心层 rodBend 缺失时兜底）
    this.rodBendDamped = 0;
    this.rodBendVel = 0;
    this.kitty = new KittyAnimator();
    this.kittyRig = null;
    /** GEM-16：摸小猫头时的爱心 / 呼噜泡泡粒子 @type {Array<{ kind: 'heart'|'purr_bubble', x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number }>} */
    this.kittyEffects = [];
    this.kittyPetEmitTimer = 0;
    this.lastKittyHeadPos = { x: 80, y: 210 };
    this.autoCatchFlight = null;
    this.dockBasketDropAge = DOCK_BASKET_DROP_SECONDS;
    this.dockBasketCatchAge = DOCK_BASKET_CATCH_SECONDS;
    this.dockBasketHit = null;
    this.dockBasketImages = null;
    /** GEM-21：鱼竿升级后首次遛鱼的舒适区闪光与飘字状态 */
    this.lastSeenRodLevel = null;
    /** @type {{ fromLevel: number, toLevel: number, metric: string, text: string } | null} */
    this.pendingRodUpgradeFeedback = null;
    /** @type {{ fromLevel: number, toLevel: number, metric: string, text: string, elapsed: number, duration: number } | null} */
    this.activeRodUpgradeFlash = null;
    this.lastReelPhase = '';
    this.castCamera = new CastCamera();
    this.fjordIntroAge = 0;
    this.fjordBiteHit = null;
    this.fjordNeutralBackdrop = null;
    this.landingEffects = new WeakMap();
  }

  resize(w, h, explicitDpr) {
    const g = /** @type {any} */ (globalThis);
    const rawDpr = Number.isFinite(explicitDpr) && explicitDpr > 0 ? explicitDpr : (g.devicePixelRatio || 1);
    const dpr = Math.min(rawDpr, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.aquariumTint = null;
  }

  drawFishingEvent(event, width, waterTop, fjordEngine = null) {
    if (!event || event.id === 'bottle') return;
    const { ctx } = this;
    const { elapsed, duration, id } = event;
    ctx.save();
    ctx.globalAlpha = eventFade(event);
    if (id === 'school' && fjordEngine) {
      this.drawFjordFishSchool(fjordEngine, elapsed, width, this.height);
    } else if (id === 'school') {
      ctx.fillStyle = 'rgba(40,105,113,0.6)';
      for (let i = 0; i < 24; i++) {
        const x = ((width * 1.4 - elapsed * 35 + i * 29) % (width * 1.4) + width * 1.4) % (width * 1.4) - width * 0.2;
        const swim = Math.sin(elapsed * 2.4 + i * 2.1);
        const leap = i % 5 === 0 ? Math.max(0, Math.sin(elapsed * 1.3 + i)) ** 6 * 36 : 0;
        const y = waterTop + 31 + (i % 4) * 11 + swim * 5 - leap;
        ctx.beginPath();
        ctx.ellipse(x, y, 8, 3.6, swim * 0.2, 0, Math.PI * 2);
        ctx.moveTo(x + 5, y);
        ctx.lineTo(x + 13, y - 5);
        ctx.lineTo(x + 13, y + 4);
        ctx.closePath();
        ctx.fill();
      }
    } else if (id === 'rainbow') {
      const colors = ['#ffa690', '#fbc682', '#f9e5a2', '#acd8b7', '#aacfeb', '#d5bfe9'];
      for (let i = 0; i < colors.length; i++) {
        ctx.strokeStyle = colors[i];
        ctx.lineWidth = 4;
        ctx.globalAlpha = eventFade(event) * 0.68;
        ctx.beginPath();
        ctx.ellipse(width * 0.63, waterTop - 14, width * 0.38 - i * 4, waterTop * 0.53 - i * 4, -0.09, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= 0.28;
        ctx.beginPath();
        ctx.ellipse(width * 0.63, waterTop + 20, width * 0.38 - i * 4, 32 - i * 3, 0.04, 0, Math.PI);
        ctx.stroke();
      }
    } else {
      const p = Math.min(1, elapsed / (duration * 0.7));
      const x = width * (0.18 + p * 0.58);
      const y = waterTop * (0.25 + p * 0.21);
      const trail = ctx.createLinearGradient(x - 66, y - 20, x, y);
      trail.addColorStop(0, 'rgba(255,231,171,0)');
      trail.addColorStop(1, '#fff5c9');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 66, y - 20);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#fff4ca';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFjordFishSchool(engine, elapsed, w, h) {
    const { ctx } = this;
    for (const [index, hole] of ICE_HOLES.entries()) {
      const level = getIceLevel(engine.iceHoles[index], engine.time);
      const radius = hole.width * w * (0.32 - level * 0.075);
      const x = hole.x * w;
      const y = hole.y * h;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * 0.46, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(160,221,238,.8)';
      for (let i = 0; i < 3; i++) {
        const travel = (elapsed * 0.82 + i * 0.31 + index * 0.4) % 1;
        const px = x + (travel * 2.8 - 1.4) * radius;
        const py = y + (i - 1) * radius * 0.22;
        ctx.beginPath();
        ctx.ellipse(px, py, radius * 0.29, radius * 0.12, 0, 0, Math.PI * 2);
        ctx.moveTo(px - radius * 0.21, py);
        ctx.lineTo(px - radius * 0.48, py - radius * 0.14);
        ctx.lineTo(px - radius * 0.48, py + radius * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  getBobberCoords(engine) {
    const rodTipX = this.width * 0.45;
    const rodTipY = this.height * 0.28;
    return { ...getCastTrajectory(engine, this.width, this.height), rodTipX, rodTipY };
  }

  revealDockBasket() {
    this.dockBasketDropAge = 0;
  }

  markDockBasketCatch() {
    this.dockBasketCatchAge = 0;
  }

  /** @param {import('../core/fishingEngine.js?v=e72585b2').FishingEngine} engine @param {import('../core/gameState.js?v=e72585b2').GameState} state @param {number} dt */
  renderFishing(engine, state, dt, showFishingEvents = true, frameWeatherId = null, showFjordIntro = showFishingEvents) {
    const { ctx, width: w, height: h } = this;
    const waterTop = h * 0.44;
    const biomeId = state?.currentBiomeId || 'dandelion_creek';
    const fjord = biomeId === FJORD_ID;
    this.fjordBiteHit = null;
    const bgImg = getSceneImageForBiome(biomeId);
    const weatherId = frameWeatherId ?? state?.getCurrentWeather?.()?.id ?? 'sunny';
    const camera = this.castCamera.update(engine, dt, w, h);
    const sweepingFjord = fjord && showFjordIntro && this.updateFjordIntro(camera, engine, dt, w, h);
    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.scale, camera.scale);

    if (bgImg) {
      const neutral = fjord && weatherId !== 'starry' ? this.getFjordNeutralBackdrop(bgImg) : null;
      drawImageCover(ctx, neutral || bgImg, w, h);
    } else if (biomeId === 'sakura_lake') {
      // 夕阳樱花湖：暖橘粉晚霞 + 粉青湖水 + 轻飘樱花瓣（花瓣在天空层之后绘制）
      this.drawSakuraBackdrop(engine.time, w, h, waterTop);
    } else if (biomeId === 'starlight_sea') {
      // 午夜星光海：深蓝星夜 + 闪烁星点 + 幽蓝微光海面
      this.drawStarlightBackdrop(engine.time, w, h, waterTop);
      this.drawStarlightPlankton(w, h, waterTop, engine.time);
    } else if (biomeId === 'misty_pool') {
      // 雾林深潭（GEM-01 程序化兜底背景）：晨雾森林 + 深青绿潭水 + 萤火微光
      this.drawMistyPoolBackdrop(engine.time, w, h, waterTop);
      this.drawMistyPoolFireflies(w, h, waterTop, engine.time);
    } else if (fjord) {
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, '#162947');
      gradient.addColorStop(0.44, '#385d83');
      gradient.addColorStop(1, '#809ab9');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    } else if (biomeId === 'yunmeng_marsh') {
      this.drawYunmengBackdrop(w, h, waterTop);
    } else {
      // 晴日蒲公英溪：保持现有暖阳青绿绘本氛围
      this.drawCreekBackdrop(engine.time, w, h, waterTop);
      this.drawCreekDecor(w, waterTop);
    }

    // 天气天空分层：雨 / 晚霞 / 星夜用独立天空图羽化融入上半部（缺失时保持原背景）
    // 樱花湖远山、蒲公英溪远岸属于前景剪影，天空只铺到它们上方，避免把岸线盖掉
    // 云梦泽保留原图的月亮和云海，天气仍用水面叠层表现。
    if (!fjord && biomeId !== 'yunmeng_marsh' && (weatherId === 'rainy' || weatherId === 'sunset' || weatherId === 'starry')) {
      const skyInset = biomeId === 'sakura_lake' ? 44 : biomeId === 'starlight_sea' ? 0 : 36;
      this.drawWeatherSky(weatherId, w, h, waterTop - skyInset);
    }

    // 樱花瓣飘在天气天空层之上（仅在程序化背景回退时绘制，保持原有触发条件）
    const season = state?.getSeasonalEvent?.();
    this.drawSeasonalDecor(season, w, h, waterTop, engine.time);
    if (!season?.petals && !bgImg && biomeId === 'sakura_lake') {
      this.drawSakuraPetals(w, h, waterTop, engine.time);
    }

    // 水下猫猫鱼剪影（按当前海域鱼种立绘缓存生成、按体型缩放、稀有鱼在更深处）
    if (fjord) {
      this.drawFjordAtmosphere(weatherId, w, h, engine.time, bgImg);
      this.drawFjordIceHoles(engine, w, h);
    } else {
      this.drawUnderwaterShadows(biomeId, dt, engine.time, w, h, waterTop);
    }

    if (showFishingEvents) this.drawFishingEvent(engine.fishingEvents?.getActive(), w, waterTop, fjord ? engine : null);

    // 3. 绘本风木质码头（ART-06）：优先 assets/scenes/pier_wood.png，缺失时回退带木纹的手绘码头。
    //    甲板顶面 deckY 就是小猫坐垫线，木纹和码头前沿都按这条线定位，小猫因此不悬空。
    const deckY = waterTop + 16;
    this.drawPier(deckY, w, fjord);
    if (fjord && season?.id === YULE_EVENT_ID) this.drawYuleDock(w, deckY, engine.time);
    if (weatherId === 'rainy') this.drawRainStreaks(engine.time, w, h);
    this.dockBasketHit = null;
    const autoCast = engine.autoFishingCast;
    const lift = autoCast?.phase === 'lift' ? autoCast : null;
    if (!this.dockBasketImages && state.rodLevel >= AUTO_FISHING.rodLevel - 1) {
      const images = getDockBasketImages();
      // Keep one look through the first drop and any in-progress catch.
      if (!lift && this.dockBasketDropAge >= DOCK_BASKET_DROP_SECONDS &&
        this.dockBasketCatchAge >= DOCK_BASKET_CATCH_SECONDS) {
        this.dockBasketImages = images;
      }
    }
    const showBasket = state.rodLevel >= AUTO_FISHING.rodLevel && showFishingEvents;
    const basketFill = showBasket ? getDockBasketFill(state.fishBasket.length, state.getBasketCapacity()) : 'empty';
    const basketImage = this.dockBasketImages?.[basketFill];
    const dockBasket = showBasket
      ? getDockBasketPose(w, PIER_LEFT + w * PIER_WIDTH, deckY, this.dockBasketDropAge, this.dockBasketCatchAge, basketImage)
      : null;
    if (dockBasket) {
      drawDockBasket(ctx, dockBasket, basketFill);
      const { x, y, size } = dockBasket;
      this.dockBasketHit = {
        x: camera.x + (x - size * 0.56) * camera.scale,
        y: camera.y + (y - size * (basketImage ? 1.09 : 0.84)) * camera.scale,
        w: size * 1.12 * camera.scale,
        h: Math.max(40, size * (basketImage ? 1.15 : 0.9)) * camera.scale,
      };
    }

    // 4. 岸边小猫 + 逗猫竿（皮肤 / 配饰分层 + 2.5D 微动画）
    const kittyX = w * 0.22;
    const kittyY = deckY - KITTY_SEAT_Y + 2;
    // 坐垫接触阴影：把小猫「压」在木板面上，进一步消除贴图透明边的悬浮感
    ctx.save();
    ctx.fillStyle = 'rgba(92, 70, 54, 0.18)';
    ctx.beginPath();
    ctx.ellipse(kittyX, deckY + 1.5, 30, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const controlBarY = Number.isFinite(this.controlBarY) ? this.controlBarY : Math.round(h * 0.78);
    const retraction = engine.autoFishingRetraction;
    const autoVisual = engine.getAutoCastVisual?.();
    const kittyBusy = Boolean(this.kitty && (this.kitty.pointer || this.kitty.purring));
    const castDemo =
      showFishingEvents && !sweepingFjord && this.showCastGuide && engine.phase === 'idle' && !autoCast && !kittyBusy
        ? computeCastGuideFrame(this.castGuideElapsed, w * 0.5, controlBarY - 34)
        : null;
    let demoVisual = null;
    if (castDemo && castDemo.phase === 'hold') {
      demoVisual = {
        ...engine,
        phase: 'charging',
        chargePower: castDemo.chargeFill,
        castDistance: castDemo.chargeFill,
        isHolding: true,
      };
    } else if (castDemo && (castDemo.phase === 'release' || castDemo.phase === 'fade')) {
      const distance = 0.78;
      demoVisual = {
        ...engine,
        phase: castDemo.castProgress < 1 ? 'casting' : 'waiting',
        castProgress: castDemo.castProgress,
        castEase: castDemo.castProgress,
        castDistance: distance,
        chargePower: distance,
        bobberDepth: 0.48 + distance * 0.3,
        isHolding: false,
        // The guide's throw takes about 0.94 s. Reserve the last 30% for the 0.28 s ice slide.
        ...(fjord ? projectIceCast(castDemo.castProgress, distance, 0.7) : {}),
      };
    }
    const activeVisual = autoCast ? autoVisual : demoVisual || engine;
    const pose = this.updateKittyPose(autoCast ? {
      ...autoVisual, autoFishing: true, autoLift: lift, gameState: engine.gameState,
    } : demoVisual || engine, dt);
    const kittyRig = drawRiggedKitty(ctx, kittyX, kittyY, pose, this.kittyRig,
      state.selectedSkin || 'orange_tabby', state.selectedHat, state.accessories);

    const { rodTipX, rodTipY } = this.getBobberCoords(activeVisual);
    const pull = lift ? Math.sin(Math.PI * Math.min(1, lift.progress * 1.25)) : 0;
    const rod = this.resolveRod(activeVisual, dt, rodTipX - 26 * pull, rodTipY - 38 * pull);
    const rodGrip = this.drawRod(ctx, kittyRig.grip, rod, state.rodLevel || 1, engine.time,
      state.accessories?.rod_charm?.equipped);
    // 前爪握竿遮挡层：必须在鱼竿之后绘制，让爪子真正压住握柄，避免竿子悬空（DEV-05）
    kittyRig.drawGrip(rodGrip.gripAngle);
    this.lastKittyHeadPos = { x: kittyX, y: kittyY - 26 };
    this.updateAndDrawKittyEffects(dt, engine.time, kittyX, kittyY - 26, pose);
    this.drawKittyIdleSymbols(engine.kittyIdle, kittyX, kittyY - 38 - pose.lift);

    const tip = { x: rod.tipX, y: rod.tipY };
    const bobberSource = autoVisual ? {
      ...autoVisual, phase: autoVisual.phase === 'biting' ? 'waiting' : autoVisual.phase,
      ...(fjord ? projectIceCast(autoVisual.castProgress, autoVisual.castDistance, 0.8) : {}),
    } : demoVisual || engine;
    const bobber = getCastTrajectory(bobberSource, w, h, tip);
    const cycle = autoCast || retraction;
    const bite = cycle?.phase === 'bite' ? cycle.progress : cycle?.phase === 'lift' ? 1 : 0;
    bobber.y += 16 * (1 - (1 - bite) ** 3);
    const liftProgress = cycle?.phase === 'lift' ? cycle.progress : 0;
    const rise = Math.min(1, liftProgress / AUTO_FISH_RELEASE);
    const liftHeight = Math.min(68, h * 0.105);
    const releasePoint = { x: bobber.x - 12, y: bobber.y - liftHeight };
    bobber.x += (releasePoint.x - bobber.x) * rise;
    bobber.y += (releasePoint.y - bobber.y) * rise;
    const liftReel = Math.max(0, Math.min(1, (liftProgress - AUTO_FISH_RELEASE) / 0.23));
    const reel = retraction ? liftReel + (1 - liftReel) * retraction.elapsed : liftReel;
    if (reel > 0) {
      const pullBack = reel * (2 - reel);
      bobber.x += (tip.x - bobber.x) * pullBack;
      bobber.y += (tip.y - bobber.y) * pullBack;
    }
    const { x: bobX, y: bobY, shadow, scale } = bobber;
    if (shadow && !retraction) {
      ctx.save();
      ctx.fillStyle = '#123b42';
      ctx.globalAlpha = shadow.alpha;
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, 14 * shadow.scale, 5 * shadow.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (camera.justLanded) this.alignCastSplash(engine, bobber);

    // 待机与蓄力时鱼线收起，竿尖只保留挂件。
    // 鱼线：飞行时放松，落水后平滑收紧，遛鱼时跟随实时张力。
    const showDemoFlight = Boolean(demoVisual && (demoVisual.phase === 'casting' || demoVisual.phase === 'waiting'));
    if (reel < 1 && (autoVisual || showDemoFlight || (engine.phase !== 'idle' && engine.phase !== 'charging'))) {
      const sag = reel > 0 ? 4 : getLineSag(activeVisual.phase, rod.tension, camera.landingAge, activeVisual.castProgress);
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
      ctx.lineWidth = 1.7 - rod.tension * 0.3;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      for (let i = 1; i <= 12; i++) {
        const point = getFishingLinePoint(i / 12, tip, bobber, sag);
        ctx.lineTo(point.x, point.y);
      }
      ctx.stroke();

      // 冰层挡住水面涟漪，越冻窄的洞露出的水面越小。
      const ice = fjord ? ICE_HOLES[bobberSource.castIceHole] : null;
      if (ice) {
        const level = getIceLevel(engine.iceHoles[bobberSource.castIceHole], engine.time);
        const radius = ice.width * w * (0.32 - level * 0.075);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(bobber.land.x, bobber.land.y, radius, radius * 0.46, 0, 0, Math.PI * 2);
        ctx.clip();
        if (!autoVisual && demoVisual?.phase === 'waiting') {
          this.drawCastGuideRipple(bobber.land.x, bobber.land.y, castDemo.splashProgress, radius);
        }
      }
      for (const rp of engine.ripples) {
        const landing = this.landingEffects.get(rp);
        const radius = rp.r * (landing?.ripple ?? 1);
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = Math.max(0, rp.alpha);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(landing?.x ?? rp.x, landing?.y ?? rp.y, radius, radius * (landing?.flatten ?? 0.45), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (ice) ctx.restore();

      // GEM-26：世界蛇咬钩/遛鱼时在冰洞周围露出弯曲蛇身，随遛鱼进度一圈圈收紧盘绕
      const jormBiting =
        engine.phase === 'biting' &&
        (engine.activeSpecies?.id === JORMUNGANDR_ID || engine.nextCatchOverride?.species?.id === JORMUNGANDR_ID);
      const jormReeling = engine.phase === 'reeling' && engine.activeSpecies?.id === JORMUNGANDR_ID;
      if (!autoVisual && (jormBiting || jormReeling)) {
        const coilCenter = bobber.land || { x: bobX, y: bobY };
        const holeRadius = ice ? ice.width * w * 0.42 : 36;
        drawJormungandrFishingCoils(ctx, {
          cx: coilCenter.x,
          cy: coilCenter.y,
          holeRadius,
          phase: engine.phase,
          reelProgress: engine.reelProgress || 0,
          struggleLevel: engine.struggleLevel || 0,
          time: engine.time,
          golden: Boolean(engine.activeCatchOverride?.golden || engine.nextCatchOverride?.golden),
        });
      }

      // 浮漂：优先按本竿锁定的鱼饵绘制贴图，无图时差异化手绘
      const baitId = (!autoVisual && engine.castBait?.id) || state.selectedBaitId || 'yarn_ball';
      this.drawBobber(bobX, bobY, baitId, activeVisual, scale);
      if (lift?.catchData && rise > 0.26 && rise < 0.82) {
        this.drawAutoLiftSplash(bobber.land.x, bobber.land.y, (rise - 0.26) / 0.56);
      }

      // 钓起瞬间的水面鱼跃表现（含金色个体的暖金光晕与闪光粒子；世界蛇由全屏绕屏演出接管）
      if (engine.phase === 'caught' && engine.caughtResult?.species && engine.caughtResult.species.id !== JORMUNGANDR_ID) {
        const leapY = bobY - 22 - Math.abs(Math.sin(engine.time * 4.8)) * 10;
        drawCatfish(ctx, engine.caughtResult.species, bobX, leapY, 1.05, engine.time, 1, {
          golden: Boolean(engine.caughtResult.golden),
        });
      }
    }

    // 咬钩感叹号
    if (engine.phase === 'biting') {
      if (fjord) {
        const x = camera.x + bobX * camera.scale;
        const y = camera.y + bobY * camera.scale;
        this.fjordBiteHit = { x: x - 24, y: y - 56, w: 48, h: 80 };
      }
      ctx.save();
      ctx.translate(bobX, bobY - 34);
      ctx.fillStyle = '#ffbe5c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
      ctx.restore();
    }

    // 水花粒子
    for (const pt of engine.particles) {
      const landing = this.landingEffects.get(pt);
      const x = landing ? landing.x + (pt.x - landing.startX) * landing.splash : pt.x;
      const y = landing ? landing.y + (pt.y - landing.startY) * landing.splash : pt.y;
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, pt.life * 1.4);
      ctx.beginPath();
      ctx.arc(x, y, pt.size * (landing?.splash ?? 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (this.autoCatchFlight?.catchData !== lift?.catchData) this.autoCatchFlight = null;
    if (lift?.catchData && dockBasket) {
      if (!this.autoCatchFlight) {
        this.autoCatchFlight = { catchData: lift.catchData, procedural: null };
        getCatfishImage(lift.catchData.species.id);
      }
      Object.assign(this.autoCatchFlight, {
        progress: lift.progress,
        startX: releasePoint.x,
        startY: releasePoint.y + 14,
        hookX: bobX,
        hookY: bobY + 14,
        time: engine.time,
      });
      this.drawAutoCatchFlight(dockBasket.mouth, dockBasket.inside);
      if (lift.progress > 0.76) drawDockBasketForeground(ctx, dockBasket, basketFill);
    }
    if (dockBasket) {
      drawDockBasketCatch(ctx, dockBasket, this.dockBasketCatchAge);
      this.dockBasketDropAge = Math.min(DOCK_BASKET_DROP_SECONDS, this.dockBasketDropAge + dt);
      this.dockBasketCatchAge = Math.min(DOCK_BASKET_CATCH_SECONDS, this.dockBasketCatchAge + dt);
    }

    // 4.5 天气整体氛围滤镜 + 水面细节（雨点涟漪 / 金色水波 / 星芒倒影）
    if (!fjord) this.drawWeatherOverlay(weatherId, engine.time, w, h, waterTop);
    ctx.restore();

    // 5. 蓄力条 / 遛鱼张力条 / 提示语（GEM-21 跟踪鱼竿升级后首次遛鱼的闪光与飘字）
    this.drawKittySpeech(engine, dt, kittyX, kittyY, w, showFishingEvents);
    this.updateRodUpgradeFeedback(engine, state, dt);
    if (engine.phase === 'charging') {
      this.drawChargeBar(ctx, w * 0.5, controlBarY, engine.chargePower);
    } else if (engine.phase === 'reeling') {
      this.drawReelingHud(ctx, w * 0.5, controlBarY, engine);
    }

    // GEM-23：首次钓鱼「按住蓄力 -> 松开甩竿 -> 毛线球飞出落水」与首次遛鱼「按住 / 松开」猫爪示范
    if (castDemo) {
      const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
      if (castDemo.phase === 'hold' && this.castGuidePrevPhase !== 'hold') {
        this.guideEvents.push('paw_press');
      }
      this.castGuidePrevPhase = castDemo.phase;
      // 落水瞬间的示范涟漪（配合毛线球落水）
      if (!fjord) this.drawCastGuideRipple(bobX, bobY, castDemo.splashProgress);
      // 蓄力阶段使用与实操完全同位置、同样式的真实蓄力条
      if (castDemo.phase === 'hold' && castDemo.chargeFill > 0.01) {
        this.drawChargeBar(ctx, w * 0.5, controlBarY, castDemo.chargeFill);
      }
      if (castDemo.alpha > 0.01) {
        drawGuidePaw(ctx, {
          x: castDemo.x,
          y: castDemo.y,
          size: 44,
          pressed: castDemo.pressed,
          alpha: castDemo.alpha,
          ripple: castDemo.ripple,
          label: castDemo.label,
          labelPos: 'above',
        });
      }
      this.castGuideElapsed += safeDt;
    } else if (showFishingEvents && this.showReelGuide && engine.phase === 'reeling') {
      const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
      const frame = computeReelGuideFrame(this.reelGuideElapsed, w * 0.5, controlBarY, w, {
        tensionPos: engine.tensionPos,
        targetPos: engine.targetPos,
        inZone: engine.inZone,
      });
      if (frame.active) {
        if (frame.phase === 'hold' && this.reelGuidePrevPhase !== 'hold') {
          this.guideEvents.push('paw_press');
        }
        this.reelGuidePrevPhase = frame.phase;
        drawGuidePaw(ctx, {
          x: frame.x,
          y: frame.y,
          size: 40,
          pressed: frame.pressed,
          alpha: frame.alpha,
          ripple: frame.ripple,
          label: frame.label,
          labelPos: 'above',
          arrowDir: frame.arrowDir,
        });
        this.reelGuideElapsed += safeDt;
      }
    }

    if (engine.feedbackTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.feedbackTimer * 1.5);
      ctx.fillStyle = 'rgba(92, 70, 54, 0.86)';
      roundRectPath(ctx, w * 0.5 - 115, h * 0.2, 230, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#fff9ee';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(engine.feedbackText, w * 0.5, h * 0.2 + 17);
      ctx.restore();
    }
  }

  drawKittySpeech(engine, dt, kittyX, kittyY, w, onFishingPage) {
    const purring = Boolean(this.kitty?.purring);
    const subject = engine.phase === 'caught' ? engine.caughtResult : engine.phase;
    let kind = null;
    if (subject !== this.kittySpeechSubject && engine.phase === 'escaped') kind = 'escape';
    if (subject !== this.kittySpeechSubject && engine.phase === 'caught') {
      this.kittySpeechPendingLegendary = engine.caughtResult?.species.rarity === 'legendary';
    }
    if (purring && !this.kittySpeechPurring) kind = 'pet';
    if (this.kittySpeechPendingLegendary && engine.phase === 'idle' && onFishingPage) {
      this.kittySpeechPendingLegendary = false;
      kind = 'legendary';
    }
    this.kittySpeechPurring = purring;
    this.kittySpeechSubject = subject;
    if (this.kittySpeech) {
      this.kittySpeech.remaining -= dt;
      if (this.kittySpeech.remaining <= 0) this.kittySpeech = null;
    }
    if (kind) {
      const count = this.kittySpeechCounts[kind]++;
      const lines = KITTY_LINES[kind];
      const every = kind === 'legendary' ? 2 : 3;
      if ((!this.kittySpeech || kind === 'legendary') && count % every === 0) {
        this.kittySpeech = { text: lines[Math.floor(count / every) % lines.length], remaining: 3 };
      }
    }
    if (!this.kittySpeech || engine.phase === 'caught' || !onFishingPage) return;
    const { ctx } = this;
    const { text, remaining } = this.kittySpeech;
    ctx.save();
    ctx.globalAlpha = Math.min(1, remaining * 2);
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const half = Math.min(w / 2 - 12, ctx.measureText(text).width / 2 + 5);
    const x = Math.min(w - half - 8, Math.max(half + 8, kittyX + 20));
    const y = kittyY - 69 - (3 - remaining) * 5;
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#fff9ee';
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y, w - 24);
    ctx.fillText(text, x, y, w - 24);
    ctx.restore();
  }

  /** 云梦泽场景图加载前，保留月、云海和水面位置。 */
  drawYunmengBackdrop(w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#a1bbc7');
    sky.addColorStop(1, '#ecd9b1');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);
    ctx.fillStyle = '#fff1d0';
    ctx.beginPath();
    ctx.arc(w * 0.72, waterTop * 0.30, w * 0.084, 0, Math.PI * 2);
    ctx.fill();

    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#b2cdc4');
    water.addColorStop(1, '#54908d');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);
    for (const [ratio, color] of [[0.95, '#f2e7cb'], [1.08, '#d9e1ce'], [1.29, '#a9c8bb']]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(w * 0.45, waterTop * ratio, w * 0.67, h * 0.027, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 核心用上一帧的浮漂坐标生成水花，在绘制时把本次溅水移到真实落点。 */
  alignCastSplash(engine, bobber) {
    const ripple = engine.ripples[engine.ripples.length - 1];
    if (!ripple || ripple.r !== 4) return;
    const landing = { ...bobber.land, ...getLandingPerspective(bobber.distance), startX: ripple.x, startY: ripple.y };
    this.landingEffects.set(ripple, landing);
    for (const particle of engine.particles) {
      if (particle.x === ripple.x && particle.y === ripple.y) this.landingEffects.set(particle, landing);
    }
  }

  updateFjordIntro(camera, engine, dt, w, h) {
    const duration = 2.3;
    if (this.fjordIntroAge >= duration || engine.phase !== 'idle' || engine.autoFishingCast) return false;
    this.fjordIntroAge = Math.min(duration, this.fjordIntroAge + dt);
    const progress = this.fjordIntroAge / duration;
    const envelope = Math.sin(Math.PI * progress);
    const zoom = 0.19 * envelope;
    camera.scale += zoom;
    camera.x -= w * zoom * (0.46 + progress * 0.44);
    camera.y -= h * zoom * (0.82 - progress * 0.46);
    return true;
  }

  drawCastGuideRipple(x, y, progress, iceRadius = null) {
    if (progress <= 0.01 || progress >= 0.99) return;
    const { ctx } = this;
    const radius = iceRadius === null ? 8 + progress * 26 : iceRadius * (0.25 + progress * 0.7);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
    ctx.globalAlpha = (1 - progress) * 0.85;
    ctx.lineWidth = iceRadius === null ? 2 : 1.35;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  getFjordNeutralBackdrop(image) {
    if (this.fjordNeutralBackdrop?.source === image) return this.fjordNeutralBackdrop.canvas;
    this.fjordNeutralBackdrop = { source: image, canvas: null };
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    if (!iw || !ih) return null;
    const scale = Math.min(1, 1200 / Math.max(iw, ih));
    const w = Math.round(iw * scale);
    const h = Math.round(ih * scale);
    try {
      const canvas = createOffscreenCanvas(w, h);
      const ctx = canvas?.getContext('2d');
      if (!ctx?.getImageData || !ctx?.putImageData) return null;
      ctx.drawImage(image, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h);
      const { data } = pixels;
      // The original artwork stays in the aurora slot. Remove the painted green/purple
      // highlights from the sky and ice for other weather, leaving windows and snow intact.
      for (let y = 0, i = 0; y < h; y++) {
        const sky = Math.max(0, Math.min(1, (0.34 - y / h) / 0.09));
        const ice = Math.max(0, Math.min(1, (y / h - 0.35) / 0.04, (0.78 - y / h) / 0.16));
        for (let x = 0; x < w; x++, i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const chroma = Math.max(g - 0.82 * b - 0.08 * r, r - 0.79 * g - 0.12 * b);
          const weight = Math.min(1, Math.max(0, chroma) / 12) *
            Math.min(1, Math.max(0, (b - r + 6) / 16)) * Math.max(sky, ice);
          const light = r * 0.28 + g * 0.43 + b * 0.29;
          // Flatten the bright curtains in the sky, while keeping the ice grain.
          const muted = light - (light - 64) * sky * 0.42 - ice * 15;
          data[i] += (muted * 0.74 - r) * weight;
          data[i + 1] += (muted * 0.94 - g) * weight;
          data[i + 2] += (muted * 1.20 + 15 - b) * weight;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      this.fjordNeutralBackdrop.canvas = canvas;
      return canvas;
    } catch {
      // Some mini-game canvases do not provide a readable bitmap.
      return null;
    }
  }

  drawFjordAtmosphere(weatherId, w, h, time, backdrop) {
    const { ctx } = this;
    if (weatherId !== 'starry') {
      const wash = ctx.createLinearGradient(0, 0, 0, h);
      const tint = weatherId === 'rainy' ? ['71,93,118', 'rgba(87,108,129,.42)', 'rgba(53,75,102,.18)']
        : weatherId === 'sunset' ? ['117,102,141', 'rgba(238,162,147,.29)', 'rgba(103,90,139,.14)']
          : ['82,127,169', 'rgba(198,222,241,.30)', 'rgba(132,177,213,.09)'];
      // Feather the weather down through the mountains to the ice.
      const hasNeutral = Boolean(this.fjordNeutralBackdrop?.canvas);
      wash.addColorStop(0, `rgba(${tint[0]},${hasNeutral ? 0.74 : 0.90})`);
      wash.addColorStop(0.20, `rgba(${tint[0]},${hasNeutral ? 0.70 : 0.81})`);
      wash.addColorStop(0.34, tint[1]);
      wash.addColorStop(1, tint[2]);
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);
      if (weatherId === 'rainy') {
        ctx.strokeStyle = 'rgba(216,234,246,.46)';
        ctx.lineWidth = 1.15;
        for (let i = 0; i < 14; i++) {
          const phase = (time * (0.75 + (i % 3) * 0.1) + i * 0.27) % 1;
          const x = w * ((i * 0.236 + 0.04) % 1);
          const y = h * (0.42 + (i * 0.073 % 0.38));
          const radius = 2 + phase * 12;
          ctx.globalAlpha = (1 - phase) * 0.8;
          ctx.beginPath();
          ctx.ellipse(x, y, radius, radius * 0.23, 0, 0, 2 * Math.PI);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      return;
    }
    const crop = backdrop ? getImageCoverCrop(backdrop, w, h) : null;
    const art = crop ? { x: -crop.sx * w / crop.sw, y: -crop.sy * h / crop.sh,
      w: crop.iw * w / crop.sw, h: crop.ih * h / crop.sh } : { x: 0, y: 0, w, h };
    this.drawFjordSkyLight(time, art);

    ctx.save();
    const iceTop = art.y + art.h * 0.374;
    ctx.beginPath();
    ctx.rect(0, iceTop, w, Math.max(0, h - iceTop));
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 2; i++) {
      const x = w * (0.37 + i * 0.36 + 0.06 * Math.sin(time * 0.51 + i));
      const y = h * (0.43 + i * 0.09);
      const radius = w * 0.34;
      const sheen = ctx.createRadialGradient(x, y, 0, x, y, radius);
      sheen.addColorStop(0, i === 0 ? 'rgba(114,228,183,.29)' : 'rgba(185,158,255,.23)');
      sheen.addColorStop(1, 'rgba(132,204,226,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      // The reflected light breaks into short strokes along the grain of the ice.
      ctx.strokeStyle = i ? '#c4a7ff' : '#96efc9';
      ctx.lineWidth = 1.25;
      for (let j = 0; j < 7; j++) {
        const wave = Math.sin(time * 1.4 + j * 0.85 + i);
        const rx = x + w * (wave * 0.036 + (j % 3 - 1) * 0.044);
        const ry = y + j * h * 0.019;
        const half = w * (0.03 + j * 0.003 + 0.008 * wave);
        ctx.globalAlpha = (0.11 + wave * 0.07) * (1 - j / 9);
        ctx.beginPath();
        ctx.moveTo(rx - half, ry);
        ctx.lineTo(rx + half, ry);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawFjordSkyLight(time, art) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(art.x, art.y);
    ctx.scale(art.w, art.h);
    ctx.beginPath();
    FJORD_SKY_EDGE.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.closePath();
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    for (const { color, points } of FJORD_AURORA_CURTAINS) {
      points.forEach(([x, y], i) => {
        const wave = Math.sin(time * 1.15 + i * 0.8 + y * 12);
        ctx.save();
        ctx.translate(x + wave * 0.014, y - wave * 0.009);
        ctx.rotate(-0.21 + i * 0.045);
        ctx.scale(0.10, 0.034);
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, `rgba(${color},${0.20 + wave * 0.075})`);
        glow.addColorStop(0.42, `rgba(${color},.10)`);
        glow.addColorStop(1, `rgba(${color},0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      });
    }
    ctx.restore();
  }

  drawFjordIceHoles(engine, w, h) {
    const { ctx } = this;
    const sprites = getIceHoleImages();
    for (const [index, hole] of ICE_HOLES.entries()) {
      const state = engine.iceHoles?.[index];
      const level = getIceLevel(state, engine.time);
      const x = w * hole.x;
      const y = h * hole.y;
      const width = w * hole.width;
      const upper = sprites[level];
      const lower = sprites[state?.previousLevel ?? 0];
      const age = engine.time - (state?.lastCast ?? -Infinity);
      const blend = Math.min(1, age / 0.68);
      if (upper) {
        if (lower && lower !== upper && blend < 1) {
          ctx.drawImage(lower, x - width / 2, y - width / 4, width, width / 2);
          ctx.save();
          ctx.globalAlpha *= blend;
        }
        ctx.drawImage(upper, x - width / 2, y - width / 4, width, width / 2);
        if (lower && lower !== upper && blend < 1) ctx.restore();
      } else {
        for (const [r, color] of [[0.43, '#c1d9eb'], [0.36 - level * 0.086, '#254768']]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(x, y, width * r, width * r * 0.48, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      this.drawFjordFrost(x, y, width, level, state?.previousLevel, age);
    }
  }

  drawFjordFrost(x, y, width, level, previousLevel, age) {
    if (!level) return;
    const { ctx } = this;
    const growing = level > previousLevel && age < 0.85;
    const progress = growing ? Math.max(0, age / 0.85) : 1;
    ctx.save();
    ctx.lineCap = 'round';
    for (let ring = 0; ring < level; ring++) {
      const edge = growing && ring === level - 1;
      const radius = width * (0.45 - 0.054 * ring + (edge ? 0.115 * (1 - progress) : 0));
      const sweep = (edge ? 0.35 + progress * 0.72 : 1.07);
      for (const angle of [0.36, Math.PI + 0.36]) {
        ctx.beginPath();
        ctx.ellipse(x, y, radius, radius * 0.48, 0, angle - sweep / 2, angle + sweep / 2);
        ctx.strokeStyle = 'rgba(33,72,106,.79)';
        ctx.lineWidth = Math.max(2.6, width * 0.078);
        ctx.stroke();
        ctx.strokeStyle = edge ? '#f1fdff' : '#bfe9fa';
        ctx.lineWidth = Math.max(1.4, width * 0.04);
        ctx.stroke();
      }
      if (edge) {
        ctx.globalAlpha = Math.sin(Math.PI * progress) * 0.94;
        ctx.strokeStyle = '#f8feff';
        ctx.lineWidth = 1.5;
        for (const angle of [0.32, 0.78, Math.PI + 0.43, Math.PI + 0.92]) {
          const px = x + Math.cos(angle) * radius * 1.18;
          const py = y + Math.sin(angle) * radius * 0.64;
          ctx.beginPath();
          ctx.moveTo(px - 2.6, py);
          ctx.lineTo(px + 2.6, py);
          ctx.moveTo(px, py - 2.6);
          ctx.lineTo(px, py + 2.6);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  drawYuleDock(w, deckY, time) {
    const { ctx } = this;
    const left = w * 0.075;
    const right = w * 0.46;
    const y = deckY + w * 0.064;
    ctx.save();
    ctx.strokeStyle = '#47654c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.quadraticCurveTo((left + right) / 2, y + 21, right, y);
    ctx.stroke();
    for (const [index, x] of [left, (left + right) / 2, right].entries()) {
      drawHollySprig(ctx, x, y + (index === 1 ? 10 : 0), w / 960);
    }
    ctx.fillStyle = 'rgba(251,243,255,.76)';
    for (let i = 0; i < 27; i++) {
      const x = (w * (i * 0.618 % 1) + 9 * Math.sin(time + i) + w) % w;
      const y = (i * 97 + time * (8 + i % 4)) % (this.height * 0.59);
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + (i % 4) * 0.23, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- ART-06：绘本风木质码头 ----------

  /**
   * 垂钓场景的木质码头。
   * 优先绘制 assets/scenes/pier_wood.png：按 PIER_DECK_TOP 把贴图里的甲板顶面对齐 deckY，
   * 小猫坐垫线也落在 deckY，所以贴图透明边不会让小猫悬空。贴图未就绪时回退手绘码头。
   * @param {number} deckY 甲板顶面 y（= 小猫坐垫线）
   * @param {number} w
   */
  drawPier(deckY, w, fjord = false) {
    const { ctx } = this;
    const img = getPierImage(fjord);
    if (img) {
      const raw = /** @type {any} */ (img);
      const iw = raw.naturalWidth ?? raw.width ?? 0;
      const ih = raw.naturalHeight ?? raw.height ?? 0;
      if (iw > 0 && ih > 0) {
        const destW = w * PIER_WIDTH;
        const destH = destW * (ih / Math.max(1, iw));
        ctx.drawImage(img, PIER_LEFT, deckY - destH * (fjord ? 0.46 : PIER_DECK_TOP), destW, destH);
        return;
      }
    }
    this.drawProceduralPier(deckY, w);
  }

  /**
   * 手绘回退码头：暖棕渐变板面 + 板缝 + 木纹弧线 + 木桩 + 水下投影，
   * 和彩铅绘本背景同一套暖棕描边语言，不再是纯色扁平矩形。坐标与贴图版完全一致。
   * @param {number} deckY 甲板顶面 y（= 小猫坐垫线）
   * @param {number} w
   */
  drawProceduralPier(deckY, w) {
    const { ctx } = this;
    const left = PIER_LEFT;
    const span = w * PIER_WIDTH;
    const right = left + span;
    const rimY = deckY - 9;
    const frontH = 30;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 水下投影：码头「浮」在水面上，而不是贴在画面上
    ctx.fillStyle = 'rgba(38, 86, 92, 0.16)';
    ctx.beginPath();
    ctx.ellipse(left + span * 0.5, deckY + frontH * 0.8, span * 0.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // 木桩（先画，被板面压住上半截）
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    for (const px of [left + span * 0.2, left + span * 0.68]) {
      const postGrad = ctx.createLinearGradient(px - 5, 0, px + 6, 0);
      postGrad.addColorStop(0, '#8a6141');
      postGrad.addColorStop(0.45, '#a97b52');
      postGrad.addColorStop(1, '#7a5438');
      ctx.fillStyle = postGrad;
      roundRectPath(ctx, px - 5, rimY + 12, 11, 46, 3.5);
      ctx.fill();
      ctx.stroke();
    }

    // 板面：上缘受光、前立面渐暗
    const deck = ctx.createLinearGradient(0, rimY, 0, deckY + frontH);
    deck.addColorStop(0, '#e5bb8f');
    deck.addColorStop(0.26, '#d3a578');
    deck.addColorStop(0.34, '#c39668');
    deck.addColorStop(1, '#9a6f49');
    ctx.fillStyle = deck;
    roundRectPath(ctx, left, rimY, span, frontH + 9, 8);
    ctx.fill();

    // 板缝：略带透视，从前沿向左收一点
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.3)';
    ctx.lineWidth = 1.3;
    for (let i = 1; i < 5; i++) {
      const px = left + (span * i) / 5 + Math.sin(i * 2.1) * 2;
      ctx.beginPath();
      ctx.moveTo(px, rimY + 1.5);
      ctx.lineTo(px - 1.5, deckY + frontH - 1);
      ctx.stroke();
    }

    // 木纹：每块板上两道手绘弧线
    ctx.strokeStyle = 'rgba(122, 82, 50, 0.24)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 5; i++) {
      const px = left + (span * (i + 0.5)) / 5;
      for (const [gy, gl] of [[deckY + 5, 12], [deckY + 16, 15]]) {
        ctx.beginPath();
        ctx.moveTo(px - gl, gy);
        ctx.quadraticCurveTo(px, gy - 2.6, px + gl * 0.8, gy + 0.8);
        ctx.stroke();
      }
    }

    // 甲板顶面高光 + 整块描边
    ctx.strokeStyle = 'rgba(255, 240, 214, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 6, rimY + 3);
    ctx.lineTo(right - 6, rimY + 3);
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, left, rimY, span, frontH + 9, 8);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 海域背景（贴图未就绪时的程序化绘本回退） ----------

  /**
   * 晴日蒲公英溪：暖阳天空、柔和云朵、远岸草坡与青绿湖水
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawCreekBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#cfe8e3');
    sky.addColorStop(0.65, '#f6ebd4');
    sky.addColorStop(1, '#fbe6c4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    ctx.fillStyle = 'rgba(255, 252, 244, 0.85)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * 8 + i * 155) % (w + 120)) - 60;
      const cy = 78 + i * 32;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.arc(cx + 22, cy - 6, 26, 0, Math.PI * 2);
      ctx.arc(cx + 46, cy + 2, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#b9d4a6';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    ctx.quadraticCurveTo(w * 0.3, waterTop - 36, w * 0.65, waterTop - 10);
    ctx.quadraticCurveTo(w * 0.85, waterTop - 28, w, waterTop - 14);
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#8ec9c2');
    water.addColorStop(0.5, '#69b1ad');
    water.addColorStop(1, '#4c8e90');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);
  }

  /** 蒲公英溪的睡莲叶点缀（仅程序化回退时绘制） */
  drawCreekDecor(w, waterTop) {
    const { ctx } = this;
    for (const [lx, ly, r] of [[w * 0.82, waterTop + 55, 22], [w * 0.16, waterTop + 145, 18]]) {
      ctx.fillStyle = '#89b87c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0.2, Math.PI * 1.9);
      ctx.lineTo(lx, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  /**
   * 夕阳樱花湖：暖橘粉晚霞、低垂夕阳、远山剪影与粉青湖水
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawSakuraBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#f2b3bb');
    sky.addColorStop(0.5, '#f9cbb6');
    sky.addColorStop(1, '#ffe4c4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    // 低垂的夕阳与暖光晕
    const sunX = w * 0.76;
    const sunY = waterTop * 0.6;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 96);
    sunGlow.addColorStop(0, 'rgba(255, 242, 208, 0.95)');
    sunGlow.addColorStop(0.4, 'rgba(255, 214, 172, 0.5)');
    sunGlow.addColorStop(1, 'rgba(255, 198, 160, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(sunX - 96, sunY - 96, 192, 192);
    ctx.fillStyle = '#fff1d2';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 25, 0, Math.PI * 2);
    ctx.fill();

    // 粉橘晚霞云带
    ctx.fillStyle = 'rgba(255, 248, 240, 0.5)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * 6 + i * 180) % (w + 160)) - 80;
      const cy = 54 + i * 36;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 远山剪影
    ctx.fillStyle = '#c98f9e';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    ctx.quadraticCurveTo(w * 0.28, waterTop - 44, w * 0.55, waterTop - 12);
    ctx.quadraticCurveTo(w * 0.8, waterTop - 34, w, waterTop - 8);
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    // 粉青湖水
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#b7dcd4');
    water.addColorStop(0.45, '#8ac4bc');
    water.addColorStop(1, '#5c9ba0');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);

    // 湖面晚霞倒影
    const reflect = ctx.createLinearGradient(0, waterTop, 0, h * 0.72);
    reflect.addColorStop(0, 'rgba(255, 205, 190, 0.5)');
    reflect.addColorStop(1, 'rgba(255, 205, 190, 0)');
    ctx.fillStyle = reflect;
    ctx.fillRect(0, waterTop, w, h * 0.72 - waterTop);

    // 落樱湖岸的粉色花瓣堆
    ctx.fillStyle = 'rgba(255, 214, 224, 0.5)';
    for (const [px, py, rx, ry] of [
      [w * 0.09, waterTop + 24, 30, 7],
      [w * 0.9, waterTop + 58, 24, 6],
      [w * 0.68, waterTop + 140, 18, 5],
    ]) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * 轻飘樱花瓣（按时间确定性循环，切换海域立即稳定可见）
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   * @param {number} time
   */
  drawSakuraPetals(w, h, waterTop, time, count = 10, illustrated = false) {
    const { ctx } = this;
    const sprites = illustrated
      ? [getMiscImage('fx_sakura_petal_1'), getMiscImage('fx_sakura_petal_2'), getMiscImage('fx_sakura_petal_3')]
      : [];
    for (let i = 0; i < count; i++) {
      const speed = 16 + (i % 4) * 7;
      const y = ((time * speed + i * 97) % (h + 80)) - 40;
      const sway = Math.sin(time * 1.1 + i * 1.7) * 18;
      const x = ((i * 61 + time * (10 + (i % 3) * 6)) % (w + 80)) - 40 + sway;
      const size = 2.6 + (i % 3) * 0.9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(time * 1.6 + i) * 1.1 + i * 0.6);
      ctx.globalAlpha = y > waterTop ? 0.55 : 0.9;
      const sprite = sprites[i % 3];
      if (sprite) {
        ctx.drawImage(sprite, -size * 1.5, -size * 1.5, size * 3, size * 3);
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#ffdbe4' : '#ffeef2';
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawSeasonalDecor(season, w, h, waterTop, time) {
    if (!season) return;
    if (season.decorTint) {
      this.ctx.save();
      this.ctx.fillStyle = season.decorTint;
      this.ctx.fillRect(0, 0, w, h);
      this.ctx.restore();
    }
    if (season.petals) this.drawSakuraPetals(w, h, waterTop, time, 24, true);
  }

  /**
   * 午夜星光海：深蓝星夜、闪烁星点、月亮与幽蓝微光海面
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawStarlightBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#141f36');
    sky.addColorStop(0.6, '#1e3354');
    sky.addColorStop(1, '#2c4a6b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    // 月亮与月晕
    const moonX = w * 0.74;
    const moonY = waterTop * 0.42;
    const halo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 108);
    halo.addColorStop(0, 'rgba(255, 244, 214, 0.5)');
    halo.addColorStop(0.4, 'rgba(215, 232, 255, 0.16)');
    halo.addColorStop(1, 'rgba(180, 210, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(moonX - 108, moonY - 108, 216, 216);
    ctx.fillStyle = '#fff4d8';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(214, 200, 168, 0.32)';
    ctx.beginPath();
    ctx.arc(moonX - 7, moonY - 4, 5, 0, Math.PI * 2);
    ctx.arc(moonX + 8, moonY + 7, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 闪烁星点
    for (const st of this.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(time * 2.4 + st.phase);
      ctx.globalAlpha = 0.35 + twinkle * 0.65;
      ctx.fillStyle = '#eaf4ff';
      ctx.beginPath();
      ctx.arc(st.fx * w, st.fy * Math.max(40, waterTop - 16), st.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 幽蓝微光海面
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#245a74');
    water.addColorStop(0.5, '#1a4059');
    water.addColorStop(1, '#102a41');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);

    // 月光海面倒影
    const beam = ctx.createLinearGradient(0, waterTop, 0, h);
    beam.addColorStop(0, 'rgba(214, 238, 255, 0.3)');
    beam.addColorStop(1, 'rgba(214, 238, 255, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(moonX - 16, waterTop);
    ctx.lineTo(moonX + 16, waterTop);
    ctx.lineTo(moonX + 74, h);
    ctx.lineTo(moonX - 74, h);
    ctx.closePath();
    ctx.fill();

    // 海面微光波纹
    ctx.strokeStyle = 'rgba(190, 228, 255, 0.22)';
    ctx.lineWidth = 1.4;
    const step = (h - waterTop) / 7;
    for (let i = 0; i < 7; i++) {
      const baseY = waterTop + 18 + i * step;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const y = baseY + Math.sin(x * 0.045 + time * 1.6 + i) * (1.4 + (i % 3));
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  /**
   * 星光海水中微光浮游
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   * @param {number} time
   */
  drawStarlightPlankton(w, h, waterTop, time) {
    const { ctx } = this;
    const waterH = h - waterTop;
    for (let i = 0; i < 9; i++) {
      const x = ((i * 97 + time * (10 + (i % 3) * 5)) % (w + 50)) - 25;
      const y = waterTop + 34 + ((i * 71) % Math.max(40, waterH - 70));
      const twinkle = 0.5 + 0.5 * Math.sin(time * 2.2 + i * 1.3);
      ctx.fillStyle = `rgba(178, 229, 255, ${0.16 + twinkle * 0.34})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.4 + (i % 3) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * 雾林深潭（GEM-01 程序化兜底背景）：晨雾深林、深青绿潭水与水雾带
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawMistyPoolBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#628382');
    sky.addColorStop(0.55, '#8eafa8');
    sky.addColorStop(1, '#c3d7cf');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    // 远林剪影（两层柔和松林轮廓）
    ctx.fillStyle = '#4e6f6e';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    for (let x = 0; x <= w + 24; x += 24) {
      const peak = 26 + ((x * 13) % 28);
      ctx.lineTo(x, waterTop - peak);
      ctx.lineTo(x + 12, waterTop - peak * 0.42);
    }
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#365555';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    for (let x = -12; x <= w + 32; x += 32) {
      const peak = 18 + ((x * 19 + 7) % 22);
      ctx.lineTo(x, waterTop - peak);
      ctx.lineTo(x + 16, waterTop - peak * 0.35);
    }
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    // 飘动的晨雾带
    ctx.fillStyle = 'rgba(226, 240, 234, 0.28)';
    for (let i = 0; i < 3; i++) {
      const mx = ((time * (5 + i * 2) + i * 160) % (w + 180)) - 90;
      const my = waterTop - 16 - i * 22;
      ctx.beginPath();
      ctx.ellipse(mx, my, 86, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 深青绿潭水
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#3a6f6c');
    water.addColorStop(0.45, '#255252');
    water.addColorStop(1, '#143336');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);

    // 水面轻雾倒影
    const mistWash = ctx.createLinearGradient(0, waterTop, 0, waterTop + 68);
    mistWash.addColorStop(0, 'rgba(205, 230, 222, 0.26)');
    mistWash.addColorStop(1, 'rgba(205, 230, 222, 0)');
    ctx.fillStyle = mistWash;
    ctx.fillRect(0, waterTop, w, 68);
  }

  /**
   * 雾林深潭的萤火微光
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   * @param {number} time
   */
  drawMistyPoolFireflies(w, h, waterTop, time) {
    const { ctx } = this;
    for (let i = 0; i < 11; i++) {
      const fx = ((i * 83 + 29 + Math.sin(time * 0.7 + i * 1.4) * 26) % Math.max(1, w - 30)) + 15;
      const fy =
        i < 7
          ? 56 + ((i * 47) % Math.max(40, waterTop - 70)) + Math.cos(time * 0.9 + i) * 10
          : waterTop + 26 + ((i * 59) % Math.max(40, h - waterTop - 100));
      const pulse = 0.45 + 0.55 * Math.sin(time * 2.5 + i * 1.7);
      ctx.save();
      ctx.globalAlpha = 0.16 + pulse * 0.28;
      ctx.fillStyle = '#d9f99d';
      ctx.beginPath();
      ctx.arc(fx, fy, 5 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.6 + pulse * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------- GEM-01：水下鱼种立绘剪影（离屏缓存 + 体型缩放 + 稀有度深度 + 水波扭曲） ----------

  /**
   * 按当前海域的鱼池同步水下剪影列表（稀有鱼出现得少且游在更深处）
   * @param {string} biomeId
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  syncShadowsForBiome(biomeId, w, h, waterTop) {
    if (this.shadowBiomeId === biomeId && this.shadows.length > 0) return;
    this.shadowBiomeId = biomeId;
    const pool = getSpeciesForBiome(biomeId);
    const speciesList = pool.length > 0 ? pool : CATFISH_SPECIES;
    const totalWeight = speciesList.reduce((acc, s) => acc + Math.max(0.5, Number(s.weight) || 1), 0);

    const pickWeighted = (seed) => {
      // 使用确定性分布 + 少量随机，保证普通鱼占多数、偶尔出现一条深水稀有鱼
      let r = ((Math.sin(seed * 91.7) * 43758.5453) % 1 + 1) % 1;
      r *= totalWeight;
      for (const sp of speciesList) {
        r -= Math.max(0.5, Number(sp.weight) || 1);
        if (r <= 0) return sp;
      }
      return speciesList[0];
    };

    const count = 5;
    const waterH = Math.max(120, h - waterTop);
    this.shadows = Array.from({ length: count }, (_, i) => {
      const sp = pickWeighted(i + 1 + biomeId.length * 7);
      const sizeClass = resolveFishSizeClass(sp);
      const sizeScale = SIZE_CLASS_SCALES[sizeClass].shadow;
      const depthRule =
        /** @type {any} */ (SHADOW_DEPTH_BY_RARITY)[sp.rarity] || SHADOW_DEPTH_BY_RARITY.common;
      const t = count > 1 ? i / (count - 1) : 0.5;
      const depthRatio = depthRule.minDepth + (depthRule.maxDepth - depthRule.minDepth) * ((t * 1.37) % 1);
      const speedBase = sp.rarity === 'legendary' || sp.rarity === 'mythic' ? 11 : 15;
      return {
        speciesId: sp.id,
        x: 45 + ((i * 78 + 30) % Math.max(80, w - 90)),
        y: waterTop + waterH * depthRatio,
        depthRatio,
        vx: (i % 2 === 0 ? 1 : -1) * (speedBase + (i % 3) * 4.5),
        scale: sizeScale,
        alpha: depthRule.alpha,
        phase: i * 1.45,
      };
    });
  }

  /**
   * 获取（或离屏生成并缓存）某鱼种在指定海域色调下的纯色剪影画布。
   * 贴图加载完成后自动升级一次缓存，绝不每帧重绘离屏画布。
   * @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp
   * @param {string} tint
   * @returns {HTMLCanvasElement | null}
   */
  getSilhouetteCanvas(sp, tint) {
    const key = `${sp.id}:${tint}`;
    const sprite = getCatfishImage(sp.id);
    const hasSprite = Boolean(sprite);
    const cached = this.silhouetteCache.get(key);
    if (cached && cached.hasSprite === hasSprite) {
      return cached.canvas;
    }

    const size = 96;
    const off = createOffscreenCanvas(size, size);
    if (!off) {
      this.silhouetteCache.set(key, { canvas: null, hasSprite });
      return null;
    }
    const octx = off.getContext('2d');
    if (!octx) {
      this.silhouetteCache.set(key, { canvas: null, hasSprite });
      return null;
    }

    octx.clearRect(0, 0, size, size);
    octx.save();
    if ('filter' in octx) {
      octx.filter = 'blur(1.2px)';
    }
    if (sprite) {
      const raw = /** @type {any} */ (sprite);
      const iw = raw.naturalWidth ?? raw.width ?? size;
      const ih = raw.naturalHeight ?? raw.height ?? size;
      const aspect = iw / Math.max(1, ih);
      const box = 74;
      const dw = aspect >= 1 ? box : box * aspect;
      const dh = aspect >= 1 ? box / aspect : box;
      octx.drawImage(sprite, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
    } else {
      drawCatfish(octx, sp, size * 0.5, size * 0.5, 0.95, 0, 1);
    }
    octx.restore();

    // 保留透明度通道，统一染成该海域的剪影纯色
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = tint;
    octx.fillRect(0, 0, size, size);
    octx.globalCompositeOperation = 'source-over';

    this.silhouetteCache.set(key, { canvas: off, hasSprite });
    return off;
  }

  /**
   * 绘制水下鱼影：读取缓存剪影，叠加轻柔水波扭曲与纵深透明度
   * @param {string} biomeId
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawUnderwaterShadows(biomeId, dt, time, w, h, waterTop) {
    this.syncShadowsForBiome(biomeId, w, h, waterTop);
    const { ctx } = this;
    const tint = /** @type {any} */ (SHADOW_COLORS)[biomeId] || SHADOW_COLORS.dandelion_creek;
    const waterH = Math.max(120, h - waterTop);

    for (const sh of this.shadows) {
      sh.x += sh.vx * dt;
      if (sh.x < 35 || sh.x > w - 35) {
        sh.vx *= -1;
        sh.x = Math.max(35, Math.min(w - 35, sh.x));
      }
      sh.y = waterTop + waterH * sh.depthRatio + Math.sin(time * 1.4 + sh.phase) * 3.5;

      const sp = getSpeciesById(sh.speciesId);
      const sil = this.getSilhouetteCanvas(sp, tint);
      const dir = sh.vx >= 0 ? 1 : -1;
      // 轻柔水波切变与摆动（零离屏开销）
      const waveSkew = Math.sin(time * 2.2 + sh.phase) * 0.085;
      const waveStretch = 1 + Math.sin(time * 2.8 + sh.phase) * 0.04;

      ctx.save();
      ctx.globalAlpha = sh.alpha;
      ctx.translate(sh.x, sh.y);
      if (typeof ctx.transform === 'function') {
        ctx.transform(1, 0, waveSkew, 1, 0, 0);
      }
      ctx.scale(dir * sh.scale * waveStretch, sh.scale);
      if (sil) {
        ctx.drawImage(sil, -42, -42, 84, 84);
      } else {
        // 无离屏画布环境（Node 测试）回退为简笔剪影
        ctx.fillStyle = tint;
        ctx.beginPath();
        ctx.ellipse(0, 0, 22, 12, 0, 0, Math.PI * 2);
        ctx.moveTo(-19, 0);
        ctx.lineTo(-31, -8);
        ctx.lineTo(-31, 8);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawChargeBar(ctx, cx, cy, power) {
    const bw = 210, bh = 18;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, cx - bw / 2, cy, bw, bh, 9);
    ctx.fill();
    // 金色最佳区间
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - bw / 2 + bw * 0.72, cy + 2, bw * 0.18, bh - 4);
    // 当前蓄力
    ctx.fillStyle = '#f28482';
    roundRectPath(ctx, cx - bw / 2 + 2, cy + 2, Math.max(8, (bw - 4) * power), bh - 4, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** GEM-21：检测鱼竿升级并在升级后第一次进入 reeling 时触发舒适区闪光、飘字与短音效 */
  updateRodUpgradeFeedback(engine, state, dt) {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    const curLevel = Number(state?.rodLevel) || 1;
    if (this.lastSeenRodLevel === null) {
      this.lastSeenRodLevel = curLevel;
    } else if (curLevel > this.lastSeenRodLevel) {
      const prevRod = ROD_UPGRADES.find((r) => r.level === this.lastSeenRodLevel) || ROD_UPGRADES[0];
      const nextRod = ROD_UPGRADES.find((r) => r.level === curLevel) || ROD_UPGRADES[ROD_UPGRADES.length - 1];
      const hl = computeRodUpgradeHighlight(prevRod, nextRod);
      this.pendingRodUpgradeFeedback = {
        fromLevel: this.lastSeenRodLevel,
        toLevel: curLevel,
        metric: hl.metric,
        text: hl.text,
      };
      this.lastSeenRodLevel = curLevel;
    } else if (curLevel < this.lastSeenRodLevel) {
      this.lastSeenRodLevel = curLevel;
      this.pendingRodUpgradeFeedback = null;
    }

    const phase = engine?.phase || '';
    if (phase === 'reeling' && this.lastReelPhase !== 'reeling' && this.pendingRodUpgradeFeedback) {
      this.activeRodUpgradeFlash = {
        ...this.pendingRodUpgradeFeedback,
        elapsed: 0,
        duration: 1.65,
      };
      this.pendingRodUpgradeFeedback = null;
      engine?.platform?.playSfx?.('rod_upgrade_shimmer');
    }
    this.lastReelPhase = phase;

    if (this.activeRodUpgradeFlash) {
      this.activeRodUpgradeFlash.elapsed += safeDt;
      if (phase !== 'reeling' || this.activeRodUpgradeFlash.elapsed >= this.activeRodUpgradeFlash.duration) {
        this.activeRodUpgradeFlash = null;
      }
    }
  }

  drawReelingHud(ctx, cx, cy, engine) {
    const bw = 236, bh = 24;
    ctx.save();
    // 进度条
    ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRectPath(ctx, cx - bw / 2, cy - 28, bw, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#84c38e';
    roundRectPath(ctx, cx - bw / 2 + 1, cy - 27, (bw - 2) * engine.reelProgress, 10, 5);
    ctx.fill();
    ctx.stroke();

    // 张力主槽
    ctx.fillStyle = 'rgba(255, 249, 238, 0.95)';
    roundRectPath(ctx, cx - bw / 2, cy, bw, bh, 12);
    ctx.fill();
    // 绿色舒适区
    const zx = cx - bw / 2 + (engine.targetPos - engine.zoneHalfWidth) * bw;
    const zw = engine.zoneHalfWidth * 2 * bw;
    ctx.fillStyle = engine.inZone ? 'rgba(132, 195, 142, 0.85)' : 'rgba(244, 162, 97, 0.55)';
    roundRectPath(ctx, zx, cy + 3, zw, bh - 6, 8);
    ctx.fill();
    ctx.stroke();

    // GEM-21：鱼竿升级后首次遛鱼——舒适区边缘闪两下 + 飘字提示变化最大的一项
    const upFlash = this.activeRodUpgradeFlash;
    if (upFlash) {
      if (upFlash.elapsed < 0.9) {
        // 0.9s 内完成 2 次柔和脉冲闪烁（每次 0.45s）
        const pulse = Math.max(0, Math.sin((upFlash.elapsed / 0.45) * Math.PI));
        ctx.save();
        ctx.strokeStyle = `rgba(255, 234, 138, ${(0.35 + pulse * 0.65).toFixed(3)})`;
        ctx.lineWidth = 2.6 + pulse * 2.0;
        roundRectPath(ctx, zx - 1.5, cy + 1.5, zw + 3, bh - 3, 9);
        ctx.stroke();
        // 左右边缘加亮强调舒适区变宽/手感提升
        ctx.fillStyle = `rgba(255, 246, 186, ${(pulse * 0.95).toFixed(3)})`;
        ctx.fillRect(zx - 1.5, cy + 2, 3.2, bh - 4);
        ctx.fillRect(zx + zw - 1.7, cy + 2, 3.2, bh - 4);
        ctx.restore();
      }
      const p = Math.min(1, upFlash.elapsed / upFlash.duration);
      const alpha = p < 0.15 ? p / 0.15 : p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;
      const riseY = p * 14;
      const pillW = 132;
      const pillH = 24;
      const pillY = cy - 58 - riseY;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(255, 248, 224, 0.95)';
      ctx.strokeStyle = '#d98c2b';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, cx - pillW * 0.5, pillY, pillW, pillH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(upFlash.text, cx, pillY + pillH * 0.5 + 0.5);
      ctx.restore();
    }

    // 玩家毛线球指示标
    const px = cx - bw / 2 + engine.tensionPos * bw;
    ctx.fillStyle = '#f28482';
    ctx.beginPath();
    ctx.arc(px, cy + bh / 2, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 渲染「喵鱼生态缸」场景（GEM-02：由 core/aquariumLife 驱动位置、行为与互动表现）
   * @param {import('../core/gameState.js?v=e72585b2').GameState} state
   * @param {number} dt
   * @param {number} time
   * @param {{
   *   aquariumLife?: ReturnType<typeof createAquariumLife> | null,
   *   hourOfDay?: number,
   *   weatherId?: string,
   *   activeBonds?: ReturnType<import('../core/gameState.js?v=e72585b2').GameState['getActiveBonds']>,
   *   photoWatermark?: boolean,
   * }} [opts]
   */
  renderAquarium(state, dt, time, opts = {}) {
    const { ctx, width: w, height: h } = this;
    const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    const nowDate = Number.isFinite(opts.hourOfDay) ? null : new Date();
    const hourOfDay = Number.isFinite(opts.hourOfDay)
      ? /** @type {number} */ (opts.hourOfDay)
      : nowDate.getHours() + nowDate.getMinutes() / 60;
    const weatherId =
      typeof opts.weatherId === 'string' && opts.weatherId
        ? opts.weatherId
        : typeof state?.getCurrentWeather === 'function'
          ? state.getCurrentWeather().id
          : 'sunny';
    const waterBounds = opts.waterBounds || computeAquariumWaterBounds(w, h);
    const activeBonds = opts.activeBonds ?? state.getActiveBonds?.() ?? [];

    // 独立调用 renderAquarium（如单测或预览）未传 aquariumLife 时，自动使用内置兜底实例
    let life = opts.aquariumLife || null;
    if (!life) {
      if (!this.fallbackAquariumLife) this.fallbackAquariumLife = createAquariumLife();
      life = this.fallbackAquariumLife;
      life.sync(state.aquarium, waterBounds);
      life.update(safeDt, {
        hourOfDay,
        activeBonds,
        decor: this.getAquariumDecorAnchor(state.equippedDecorId, w, h, waterBounds),
      });
    }

    const bgImg = getSceneImage('bg_aquarium');

    if (bgImg) {
      drawImageCover(ctx, bgImg, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#c6e9e4');
      bg.addColorStop(0.75, '#7cbdb8');
      bg.addColorStop(1, '#e6d3a7');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 水草与底部细沙
      ctx.fillStyle = '#e8d5ac';
      ctx.beginPath();
      ctx.moveTo(0, h - 78);
      ctx.quadraticCurveTo(w * 0.5, h - 98, w, h - 72);
      ctx.lineTo(w, h); ctx.lineTo(0, h);
      ctx.fill();

      ctx.strokeStyle = '#6da67b';
      ctx.lineWidth = 6;
      for (const sx of [48, 72, w - 60, w - 82]) {
        ctx.beginPath();
        ctx.moveTo(sx, h - 74);
        ctx.quadraticCurveTo(sx + Math.sin(time * 2 + sx) * 12, h - 130, sx + 4, h - 180);
        ctx.stroke();
      }
    }

    // GEM-14：生态缸昼夜与天气平滑光线滤镜（按分钟插值，清晨暖/白天亮/黄昏橙粉/夜里暗蓝，雨天偏灰，星夜偏深蓝）
    let tint = this.aquariumTint;
    if (!tint || tint.hour !== hourOfDay || tint.weather !== weatherId || tint.height !== h) {
      const lighting = computeAquariumLighting(hourOfDay, weatherId);
      const gradient = lighting.alpha > 0.01 ? ctx.createLinearGradient(0, 0, 0, h) : null;
      if (gradient) {
        gradient.addColorStop(0, lighting.topRgba);
        gradient.addColorStop(0.65, lighting.midRgba);
        gradient.addColorStop(1, lighting.botRgba);
      }
      tint = this.aquariumTint = { hour: hourOfDay, weather: weatherId, height: h, gradient, nightGlow: lighting.nightGlow };
    }
    if (tint.gradient) {
      ctx.fillStyle = tint.gradient;
      ctx.fillRect(0, 0, w, h);
    }

    // GEM-14：雨天水面涟漪 / 星夜水面洒下的星光束与星尘
    this.drawAquariumWeatherOverlay(weatherId, time, w, h, waterBounds);
    const season = state.getSeasonalEvent?.();
    this.drawSeasonalDecor(season, w, h, waterBounds.y, time);

    // GEM-26：生态缸存在世界蛇时，先沿四边绘制绕缸蛇身，把其他鱼“抱在怀里”
    const jormungandrEntries = [];
    for (const fish of state.aquarium) {
      if (fish.speciesId === JORMUNGANDR_ID) {
        const view = life.getFishView(fish.uid);
        if (view) jormungandrEntries.push({ fish, view });
      }
    }
    if (jormungandrEntries.length > 0) {
      const primaryJorm = jormungandrEntries[0];
      drawAquariumJormungandrBody(ctx, waterBounds, {
        time,
        golden: Boolean(primaryJorm.fish.golden),
        inset: primaryJorm.view.tankInset || 26,
        headX: primaryJorm.view.x,
        headY: primaryJorm.view.y,
      });
    }

    // 生态缸已装备摆件（睡莲小叶 / 纸灯笼 / 贝壳城堡），按可用水域定位不与底栏或陈列柜重叠
    this.drawAquariumDecor(state.equippedDecorId, time, w, h, waterBounds);
    if (season?.id === 'sakura_festival_2027') this.drawAquariumDecor('sakura_branch', time, w, h, waterBounds);

    // GEM-14：夜里纸灯笼柔和发光，照亮周围一小圈水域
    if (state.equippedDecorId === 'paper_lantern' && tint.nightGlow > 0.05) {
      this.drawAquariumLanternGlow(tint.nightGlow, time, w, h, waterBounds);
    }

    // GEM-01 / GEM-06 收藏陈列柜（在可用水域右上角展示，与所有摆件和底栏互不遮挡）
    this.drawShowcaseCabinet(state, time, w, h, waterBounds);

    // 羁绊激活时，水里周期飘出轻柔星光与小爱心
    this.renderBondBubbles(activeBonds, safeDt, time, w, h);

    // 投喂 Buff 生效时，叠加暖金色饱腹增产光点 / 气泡
    this.renderFeedBuffVisual(state, safeDt, time, w, h);

    // 投喂落下的猫猫鱼粮颗粒
    this.drawAquariumFood(life.getFood(), time);

    // 手指按在水里的柔和水波圈
    if (this.aquariumPointer.active) {
      this.aquariumPointer.pulse = (this.aquariumPointer.pulse + safeDt * 1.4) % 1;
      const r = 10 + this.aquariumPointer.pulse * 22;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 252, 240, ${(1 - this.aquariumPointer.pulse) * 0.55})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(this.aquariumPointer.x, this.aquariumPointer.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 读取 aquariumLife.getFishView(uid) 逐条绘制猫猫鱼与平滑过渡行为表现（世界蛇单独绘在角落猫头层）
    const liveUids = new Set();
    for (const fish of state.aquarium) {
      liveUids.add(fish.uid);
      if (fish.speciesId === JORMUNGANDR_ID) continue;
      const view = life.getFishView(fish.uid);
      if (!view) continue;
      this.drawAquariumFishWithBehavior(fish, view, time, safeDt);
    }
    for (const entry of jormungandrEntries) {
      const { fish, view } = entry;
      const rawEnjoy = Number.isFinite(view.enjoyment) ? Math.max(0, Math.min(1, view.enjoyment)) : view.state === 'petted' ? 0.85 : 0;
      const isPetting = view.state === 'petted' || rawEnjoy > 0.04;
      const speedFactor = Math.min(1, (Number(view.petSpeed) || 0) / 160);
      const targetTilt = isPetting ? (view.facing >= 0 ? 1 : -1) * (0.05 + 0.08 * rawEnjoy) : 0;
      const targetSx = isPetting ? 1 + (0.015 + 0.03 * rawEnjoy) * Math.sin(time * 8) : 1;
      const targetSy = isPetting ? 1 - (0.015 + 0.03 * rawEnjoy) * Math.sin(time * 8) : 1;
      const targetPushX = isPetting && Number.isFinite(view.petDirection) ? Math.cos(view.petDirection) * (1.8 + 2.6 * rawEnjoy) * (0.5 + 0.5 * speedFactor) : 0;
      const targetPushY = isPetting && Number.isFinite(view.petDirection) ? Math.sin(view.petDirection) * (1.4 + 2.0 * rawEnjoy) * (0.5 + 0.5 * speedFactor) : 0;
      const targetBlush = isPetting ? Math.min(0.72, 0.14 + rawEnjoy * 0.58) : 0;
      const targetSquint = isPetting && rawEnjoy > 0.2 ? Math.min(1, (rawEnjoy - 0.2) / 0.45) : 0;

      let vis = this.fishVisuals.get(fish.uid);
      if (!vis) {
        vis = {
          tilt: targetTilt,
          sx: targetSx,
          sy: targetSy,
          offsetY: 0,
          alpha: 1,
          pushX: targetPushX,
          pushY: targetPushY,
          blushAlpha: targetBlush,
          eyeSquint: targetSquint,
        };
        this.fishVisuals.set(fish.uid, vis);
      } else if (safeDt > 0) {
        const k = 1 - Math.exp(-safeDt * 9);
        vis.tilt += (targetTilt - vis.tilt) * k;
        vis.sx += (targetSx - vis.sx) * k;
        vis.sy += (targetSy - vis.sy) * k;
        vis.pushX += (targetPushX - vis.pushX) * k;
        vis.pushY += (targetPushY - vis.pushY) * k;
        vis.blushAlpha += (targetBlush - vis.blushAlpha) * k;
        vis.eyeSquint += (targetSquint - vis.eyeSquint) * k;
      }
      drawAquariumJormungandrHead(ctx, fish, view, waterBounds, time, vis);
    }
    for (const uid of this.fishVisuals.keys()) {
      if (!liveUids.has(uid)) this.fishVisuals.delete(uid);
    }

    // GEM-10 / GEM-24：逗猫棒羽毛（真实拖动直接绘在鱼层之上；首次示范放在示教猫爪之后绘制，确保彩羽与金铃全程不被爪遮挡）
    const realToy = typeof life.getToyView === 'function' ? life.getToyView() : null;
    const showDemoToy = !realToy && !opts.photoWatermark && this.toyGuideActive;
    let demoToy = null;
    if (showDemoToy) {
      const preview = computeToyGuideFrame(this.toyGuideElapsed, w * 0.5, h * 0.46);
      if (preview.featherVisible) {
        demoToy = { x: preview.featherX, y: preview.featherY, alpha: preview.featherAlpha };
      }
    } else {
      this.drawAquariumToy(realToy, safeDt, time, w, h);
    }

    // 互动粒子（呼噜泡泡、爱心、进食星芒、泡泡圈、喵~气泡、逗猫棒水花）
    this.drawAquariumEffects(safeDt, time);

    // GEM-08：一次性生态缸手势/鱼粮提示动画（非拍照模式下绘制）
    if (!opts.photoWatermark) {
      this.drawAquariumHints(safeDt, time, w, h, life);
    }

    if (showDemoToy) {
      this.drawAquariumToy(demoToy, safeDt, time, w, h);
    }

    // 拍照模式水印（隐藏 HUD 时叠上绘本相框与“我的喵鱼缸”字样）
    if (opts.photoWatermark) {
      this.drawAquariumPhotoWatermark(w, h);
    }

    // 拍照快门短暂白闪
    if (this.photoFlashTimer > 0) {
      this.photoFlashTimer = Math.max(0, this.photoFlashTimer - safeDt);
      ctx.save();
      ctx.fillStyle = `rgba(255, 252, 245, ${Math.min(0.85, (this.photoFlashTimer / 0.24) * 0.78)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  /** GEM-14：夜里纸灯笼照亮周围一小圈水域的暖色径向光晕 */
  drawAquariumLanternGlow(nightGlow, time, w, h, waterBounds) {
    const anchor = this.getAquariumDecorAnchor('paper_lantern', w, h, waterBounds);
    if (!anchor) return;
    const { ctx } = this;
    const breath = 1 + 0.045 * Math.sin(time * 2.1);
    const radius = 82 * breath;
    const gx = anchor.x;
    const gy = anchor.y;
    ctx.save();
    if (typeof ctx.createRadialGradient === 'function') {
      const glow = ctx.createRadialGradient(gx, gy, 6, gx, gy, radius);
      glow.addColorStop(0, `rgba(255, 226, 148, ${(0.42 * nightGlow).toFixed(3)})`);
      glow.addColorStop(0.45, `rgba(255, 198, 102, ${(0.18 * nightGlow).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(255, 198, 102, 0)');
      ctx.fillStyle = glow;
    } else {
      ctx.fillStyle = `rgba(255, 214, 128, ${(0.22 * nightGlow).toFixed(3)})`;
    }
    ctx.beginPath();
    ctx.arc(gx, gy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** GEM-14：生态缸天气表现（雨天水面雨点涟漪；星夜从水面洒下的柔和星光） */
  drawAquariumWeatherOverlay(weatherId, time, w, h, waterBounds) {
    if (weatherId !== 'rainy' && weatherId !== 'starry') return;
    const { ctx } = this;
    const topY = waterBounds ? waterBounds.y : 68;
    const usableW = Math.max(120, w - 32);

    ctx.save();
    if (weatherId === 'rainy') {
      // 水面附近周期性扩散的雨点涟漪圈（7 个相位错开的轻量椭圆，零分配）
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 7; i++) {
        const phase = (time * 0.72 + i * 0.143) % 1;
        const rx = 24 + (((i * 113 + Math.floor(time * 0.72 + i * 0.143) * 47) % 100) / 100) * (usableW - 24);
        const ry = topY + 6 + (i % 3) * 7;
        const rad = 4 + phase * 18;
        ctx.strokeStyle = `rgba(232, 244, 248, ${((1 - phase) * 0.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rx, ry, rad, rad * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (weatherId === 'starry') {
      // 星夜从水面斜洒下来的柔和星光束 + 轻盈星光微粒
      const beamH = Math.min(260, h * 0.42);
      for (let b = 0; b < 3; b++) {
        const bx = w * (0.2 + b * 0.3) + Math.sin(time * 0.5 + b) * 8;
        const topW = 18 + (b % 2) * 8;
        const botW = topW * 2.4;
        const alpha = 0.08 + 0.03 * Math.sin(time * 1.4 + b * 1.7);
        if (typeof ctx.createLinearGradient === 'function') {
          const g = ctx.createLinearGradient(bx, topY, bx + 24, topY + beamH);
          g.addColorStop(0, `rgba(224, 236, 255, ${(alpha * 1.4).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(196, 218, 255, ${alpha.toFixed(3)})`);
          g.addColorStop(1, 'rgba(196, 218, 255, 0)');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = `rgba(216, 232, 255, ${alpha.toFixed(3)})`;
        }
        ctx.beginPath();
        ctx.moveTo(bx - topW * 0.5, topY);
        ctx.lineTo(bx + topW * 0.5, topY);
        ctx.lineTo(bx + 26 + botW * 0.5, topY + beamH);
        ctx.lineTo(bx + 26 - botW * 0.5, topY + beamH);
        ctx.closePath();
        ctx.fill();
      }
      for (let s = 0; s < 12; s++) {
        const sx = 20 + ((s * 83 + 17) % Math.max(40, Math.floor(w - 40))) + Math.sin(time * 0.9 + s) * 6;
        const sy = topY + 10 + ((time * (10 + (s % 4) * 3) + s * 37) % Math.max(80, beamH * 0.85));
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 3.1 + s * 1.4));
        ctx.fillStyle = `rgba(255, 248, 214, ${(tw * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.2 + (s % 3) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** 绘制从顶部撒落的猫猫鱼粮颗粒 @param {Array<{ id: number, x: number, y: number }>} pellets @param {number} time */
  drawAquariumFood(pellets, time) {
    if (!pellets || pellets.length === 0) return;
    const { ctx } = this;
    ctx.save();
    for (const p of pellets) {
      const wobble = Math.sin(time * 4.5 + p.id * 1.7) * 2.2;
      const px = p.x + wobble;
      const py = p.y;
      ctx.fillStyle = '#e6a15c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(px, py, 4.2, 3.1, Math.sin(time * 2 + p.id) * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath();
      ctx.arc(px - 1.2, py - 0.9, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 按 aquariumLife 的实时状态绘制单条鱼的肢体姿态、表情覆盖与名字标签（GEM-10：全状态指数缓动过渡）
   * @param {any} fish
   * @param {any} view
   * @param {number} time
   * @param {number} [dt=0.016]
   */
  drawAquariumFishWithBehavior(fish, view, time, dt = 0.016) {
    const { ctx } = this;
    const sp = getSpeciesById(fish.speciesId);
    const sizeScale = SIZE_CLASS_SCALES[resolveFishSizeClass(sp)].tank;
    const growthBoost = Math.max(0.92, Math.min(1.18, (Number(fish.cm) || sp.maxCm) / Math.max(1, sp.maxCm)));
    const scale = sizeScale * growthBoost;
    const dir = view.facing >= 0 ? 1 : -1;
    const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));

    // GPT-10 撸鱼享受程度（0~1）与手指方向/速度
    const rawEnjoy = Number.isFinite(view.enjoyment) ? Math.max(0, Math.min(1, view.enjoyment)) : view.state === 'petted' ? 0.85 : 0;
    const isPetting = view.state === 'petted' || rawEnjoy > 0.04;
    const interaction = view.interaction || null;

    // 计算目标姿态（随后与上一帧平滑插值，避免状态切换瞬跳）
    let targetTilt = 0;
    let targetSx = 1;
    let targetSy = 1;
    let targetOffsetY = 0;
    let targetAlpha = 1;
    let targetPushX = 0;
    let targetPushY = 0;
    let targetBlush = 0;
    let targetSquint = 0;

    if (view.state === 'startled' || view.touch === 'fast') {
      targetTilt = Math.sin(time * 38) * 0.12;
      targetSx = 0.84;
      targetSy = 1.14;
    } else if (interaction === 'toy_pounce') {
      targetTilt = dir * 0.14;
      targetSx = 1.13;
      targetSy = 0.89;
      targetOffsetY = -3;
    } else if (interaction === 'toy_chase') {
      targetTilt = dir * (0.07 + Math.sin(time * 12) * 0.04);
      targetSx = 1.05;
      targetSy = 0.96;
    } else if (isPetting) {
      // 渐进式撸鱼反馈：轻触微倾 -> 享受加深时弹性揉压、深腮红、眯眼与高频呼噜泡泡
      const speedFactor = Math.min(1, (Number(view.petSpeed) || 0) / 160);
      const rub = Math.sin(time * (6 + speedFactor * 6)) * (0.025 + 0.035 * rawEnjoy);
      targetTilt = dir * (0.08 + 0.12 * rawEnjoy + rub);
      targetSx = 1 + (0.02 + 0.045 * rawEnjoy) * Math.sin(time * 9);
      targetSy = 1 - (0.018 + 0.038 * rawEnjoy) * Math.sin(time * 9);
      if (Number.isFinite(view.petDirection)) {
        const pushMag = (2.2 + 3.4 * rawEnjoy) * (0.5 + 0.5 * speedFactor);
        targetPushX = Math.cos(view.petDirection) * pushMag;
        targetPushY = Math.sin(view.petDirection) * pushMag * 0.7;
      }
      targetBlush = Math.min(0.75, 0.14 + rawEnjoy * 0.6);
      targetSquint = rawEnjoy > 0.25 ? Math.min(1, (rawEnjoy - 0.25) / 0.45) : 0;
    } else if (view.state === 'eating') {
      targetTilt = dir * 0.08;
      targetSx = 1.05 + Math.sin(time * 16) * 0.04;
      targetSy = 0.96;
    } else if (view.sleeping) {
      targetTilt = Math.sin(time * 0.9 + view.x * 0.02) * 0.05;
      targetOffsetY = Math.sin(time * 1.2 + view.x * 0.03) * 2.5;
    } else if (view.event === 'chase_tail') {
      targetTilt = Math.sin(time * 8) * 0.32;
    } else if (view.event === 'cuddle') {
      targetOffsetY = -Math.abs(Math.sin(time * 6.5)) * 6;
      targetTilt = Math.sin(time * 11) * 0.14;
      targetBlush = 0.45;
    } else if (view.hidden) {
      targetAlpha = 0.72;
      targetSx = 0.88;
      targetSy = 0.88;
    } else if (interaction === 'lantern_orbit') {
      targetTilt = Math.sin(time * 2.6) * 0.08;
    }

    let vis = this.fishVisuals.get(fish.uid);
    if (!vis) {
      vis = {
        tilt: targetTilt,
        sx: targetSx,
        sy: targetSy,
        offsetY: targetOffsetY,
        alpha: targetAlpha,
        pushX: targetPushX,
        pushY: targetPushY,
        blushAlpha: targetBlush,
        eyeSquint: targetSquint,
      };
      this.fishVisuals.set(fish.uid, vis);
    } else if (safeDt > 0) {
      // 恢复期用较柔的阻尼，受惊/扑中响应更快，保证丝滑无瞬跳
      const rate = view.state === 'startled' || interaction === 'toy_pounce' ? 16 : isPetting ? 10 : 7;
      const k = 1 - Math.exp(-safeDt * rate);
      vis.tilt += (targetTilt - vis.tilt) * k;
      vis.sx += (targetSx - vis.sx) * k;
      vis.sy += (targetSy - vis.sy) * k;
      vis.offsetY += (targetOffsetY - vis.offsetY) * k;
      vis.alpha += (targetAlpha - vis.alpha) * k;
      vis.pushX += (targetPushX - vis.pushX) * k;
      vis.pushY += (targetPushY - vis.pushY) * k;
      vis.blushAlpha += (targetBlush - vis.blushAlpha) * k;
      vis.eyeSquint += (targetSquint - vis.eyeSquint) * k;
    }

    ctx.save();
    ctx.globalAlpha = vis.alpha;
    ctx.translate(view.x + vis.pushX, view.y + vis.offsetY + vis.pushY);
    if (Math.abs(vis.tilt) > 0.001) ctx.rotate(vis.tilt);
    if (Math.abs(vis.sx - 1) > 0.001 || Math.abs(vis.sy - 1) > 0.001) ctx.scale(vis.sx, vis.sy);

    // 挤在一起打盹 / 绕灯笼时的柔和氛围底光
    if (interaction === 'sleep_together' || interaction === 'lantern_orbit') {
      ctx.save();
      const glowColor = interaction === 'lantern_orbit' ? 'rgba(255, 224, 138, 0.24)' : 'rgba(255, 210, 224, 0.22)';
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(0, 0, 26 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawCatfish(ctx, sp, 0, 0, scale, time, dir, {
      golden: Boolean(fish.golden),
    });

    // GEM-07：按每种鱼的立绘脸部锚点绘制张嘴、睡觉眼皮、被撸腮红（跟随 drawCatfish 的呼吸与摆动，朝左自动镜像）
    const sprite = sp?.id ? getCatfishImage(sp.id) : null;
    const rawSprite = /** @type {any} */ (sprite);
    const spriteW = rawSprite ? (rawSprite.naturalWidth ?? rawSprite.width ?? 0) : 0;
    const spriteH = rawSprite ? (rawSprite.naturalHeight ?? rawSprite.height ?? 0) : 0;
    const aspect = spriteW > 0 && spriteH > 0 ? spriteW / spriteH : 1;
    const drawW = aspect >= 1 ? 72 : 72 * aspect;
    const drawH = aspect >= 1 ? 72 / aspect : 72;
    const face = resolveFishFacePoints(sp?.id, { drawW, drawH, facing: dir });

    // 与 drawCatfish 中 sprite 变换对齐（bobY / breath / tilt），保证贴合不漂移
    ctx.save();
    if (sprite) {
      const bobY = Math.sin(time * 3.6) * 1.8 * scale;
      const breath = 1 + Math.sin(time * 3.0) * 0.025;
      const spriteTilt = Math.sin(time * 4.2) * 0.045 * dir;
      ctx.translate(0, bobY);
      ctx.scale(scale * breath, scale * breath);
      ctx.rotate(spriteTilt);
    } else {
      ctx.scale(scale, scale);
    }

    if (vis.blushAlpha > 0.02 || vis.eyeSquint > 0.05) {
      // 渐进式眯眼（随享受程度淡入）+ 随享受程度加深的暖粉腮红 + 呼噜泡泡（越享受泡泡越多）
      if (vis.eyeSquint > 0.05) {
        const eyelidColor = sampleEyelidColor(sp?.id, sprite);
        if (eyelidColor) {
          const m = eyelidColor.match(/\d+/g);
          const lum = m ? Number(m[0]) * 0.299 + Number(m[1]) * 0.587 + Number(m[2]) * 0.114 : 200;
          const lidStroke = lum < 75 ? '#e8d5c0' : INK;
          ctx.save();
          ctx.globalAlpha *= vis.eyeSquint;
          for (let ei = 0; ei < face.eyes.length; ei++) {
            const eye = face.eyes[ei];
            ctx.fillStyle = eyelidColor;
            ctx.beginPath();
            ctx.ellipse(eye.x, eye.y, eye.r * 1.32, eye.r * 1.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = lidStroke;
            ctx.lineWidth = Math.max(1.1, eye.r * 0.65);
            ctx.beginPath();
            ctx.arc(eye.x, eye.y + eye.r * 0.15, eye.r * 0.85, Math.PI * 1.12, Math.PI * 1.88);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      if (vis.blushAlpha > 0.02) {
        ctx.fillStyle = `rgba(246, 128, 150, ${vis.blushAlpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(face.cheek.x, face.cheek.y, face.cheekRx, face.cheekRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (isPetting) {
        const bubbleCount = rawEnjoy > 0.7 ? 4 : rawEnjoy > 0.35 ? 2 : 1;
        const speedMult = 1.2 + rawEnjoy * 1.1;
        for (let i = 0; i < bubbleCount; i++) {
          const p = (time * speedMult + i / bubbleCount) % 1;
          ctx.strokeStyle = `rgba(255, 250, 240, ${(1 - p) * (0.55 + rawEnjoy * 0.4)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(
            face.mouth.x + dir * (3 + i * 4.2) + Math.sin(time * 4 + i) * 1.5,
            face.mouth.y - 8 - p * (14 + rawEnjoy * 10),
            1.8 + p * (1.8 + rawEnjoy * 1.2),
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      }
    } else if (view.state === 'eating') {
      // 张嘴吃鱼粮：按嘴部锚点绘制，大小按眼睛尺寸换算
      const chomp = 0.55 + 0.45 * Math.sin(time * 18);
      ctx.fillStyle = '#e07a7a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(0.9, face.mouthR * 0.45);
      ctx.beginPath();
      ctx.ellipse(face.mouth.x, face.mouth.y, face.mouthR * 0.9, face.mouthR * (0.62 + chomp * 0.58), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (view.sleeping) {
      // 睡觉：用从眼睛周围取样的鱼脸毛色盖住睁开的眼睛，再画闭眼弧线；无法取样时只保留 Zzz
      const eyelidColor = sampleEyelidColor(sp?.id, sprite);
      if (eyelidColor) {
        const m = eyelidColor.match(/\d+/g);
        const lum = m ? Number(m[0]) * 0.299 + Number(m[1]) * 0.587 + Number(m[2]) * 0.114 : 200;
        const lidStroke = lum < 75 ? '#e8d5c0' : INK;
        for (let ei = 0; ei < face.eyes.length; ei++) {
          const eye = face.eyes[ei];
          ctx.fillStyle = eyelidColor;
          ctx.beginPath();
          ctx.ellipse(eye.x, eye.y, eye.r * 1.32, eye.r * 1.25, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = lidStroke;
          ctx.lineWidth = Math.max(1.1, eye.r * 0.65);
          ctx.beginPath();
          ctx.arc(eye.x, eye.y - eye.r * 0.1, eye.r * 0.85, Math.PI * 0.12, Math.PI * 0.88);
          ctx.stroke();
        }
      }
    } else if (view.state === 'startled') {
      // 受惊放射线
      ctx.strokeStyle = '#ffcb77';
      ctx.lineWidth = 1.8;
      for (let i = -1; i <= 1; i++) {
        const ang = -Math.PI * 0.5 + i * 0.55;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 18, Math.sin(ang) * 18);
        ctx.lineTo(Math.cos(ang) * 25, Math.sin(ang) * 25);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();

    // 不随鱼身旋转的浮标（Zzz、结伴爱心、小事件表现、鱼名字；GEM-10 随鱼放大同步缩放偏移并避开海马等高头鱼）
    let minEyeLocalY = -6;
    for (let ei = 0; ei < face.eyes.length; ei++) {
      if (face.eyes[ei].y < minEyeLocalY) minEyeLocalY = face.eyes[ei].y;
    }
    const badgeLift = Math.max(22, -minEyeLocalY + 14) * scale;
    ctx.save();
    if (view.sleeping) {
      const zPhase = (time * 0.65 + view.x * 0.01) % 1;
      const isSeahorse = fish.speciesId === 'devon_seahorse';
      ctx.fillStyle = `rgba(232, 242, 255, ${0.45 + Math.sin(Math.PI * zPhase) * 0.5})`;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        'Zzz',
        view.x + dir * Math.round((isSeahorse ? -18 : 10) * scale) + Math.sin(time * 1.8) * 3,
        view.y - badgeLift - (isSeahorse ? 10 * scale : 0) - zPhase * (14 * Math.min(1.25, scale))
      );
      if (interaction === 'sleep_together') {
        ctx.save();
        ctx.translate(view.x - dir * 8, view.y - badgeLift * 0.9 - Math.sin(time * 2.2) * 2);
        this.drawMiniHeart(ctx, 3.6, '#f6a6b7');
        ctx.restore();
      }
    } else if (interaction === 'gaze') {
      // 玻璃前对视：头顶交替冒小爱心或小问号
      const showHeart = (String(fish.uid).charCodeAt(0) + Math.floor(time * 0.7)) % 2 === 0;
      const gy = view.y - badgeLift - Math.sin(time * 3.5) * 2.5;
      if (showHeart) {
        ctx.save();
        ctx.translate(view.x, gy);
        this.drawMiniHeart(ctx, 4.4, '#f6a6b7');
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(view.x, gy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', view.x, gy + 0.5);
      }
    } else if (interaction === 'food_redirect') {
      ctx.fillStyle = '#fff9ee';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText('?', view.x, view.y - badgeLift);
      ctx.fillText('?', view.x, view.y - badgeLift);
    } else if (view.state === 'pair' || view.event === 'cuddle') {
      ctx.save();
      ctx.translate(view.x, view.y - badgeLift - Math.sin(time * 4) * 3);
      this.drawMiniHeart(ctx, (view.event === 'cuddle' ? 5.4 : 4.2) * Math.min(1.2, Math.max(0.95, scale * 0.85)), '#f6a6b7');
      ctx.restore();
    } else if (view.event === 'lotus_shade' || interaction === 'lotus_shade') {
      ctx.fillStyle = 'rgba(218, 246, 206, 0.6)';
      ctx.beginPath();
      ctx.arc(view.x, view.y - badgeLift * 0.85, 3.6 + Math.sin(time * 3) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (interaction === 'lantern_orbit') {
      ctx.fillStyle = 'rgba(255, 228, 150, 0.72)';
      this.drawSparkle(ctx, view.x + Math.sin(time * 3) * 8, view.y - badgeLift * 0.85, 3.6);
    } else if (interaction === 'trail') {
      ctx.fillStyle = 'rgba(255, 252, 244, 0.5)';
      ctx.beginPath();
      ctx.arc(view.x - dir * 18 * scale, view.y + 4, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (view.name) {
      const label = view.name;
      ctx.font = '600 11px sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + (view.bestFriend ? 19 : 11);
      const pillH = 17;
      const py = view.y + Math.round(25 * scale) + 3;
      ctx.fillStyle = 'rgba(255, 250, 240, 0.84)';
      ctx.strokeStyle = 'rgba(92, 70, 54, 0.45)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, view.x - pillW * 0.5, py, pillW, pillH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, view.x + (view.bestFriend ? 4 : 0), py + pillH * 0.5 + 0.5);
      if (view.bestFriend) {
        ctx.save();
        ctx.translate(view.x - pillW * 0.5 + 7, py + pillH * 0.5);
        this.drawMiniHeart(ctx, 3.2, '#f28482');
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** 更新并绘制生态缸互动反馈粒子 @param {number} dt @param {number} time */
  drawAquariumEffects(dt, time) {
    this.fishPetLineCooldown = Math.max(0, this.fishPetLineCooldown - dt);
    if (this.aquariumEffects.length === 0) return;
    const { ctx } = this;
    for (let i = this.aquariumEffects.length - 1; i >= 0; i--) {
      const fx = this.aquariumEffects[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) {
        this.aquariumEffects.splice(i, 1);
        continue;
      }
      fx.x += fx.vx * dt;
      fx.y += fx.vy * dt;
      const t = fx.life / fx.maxLife;
      const alpha = Math.sin(Math.PI * Math.min(1, t));

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      if (fx.kind === 'heart') {
        ctx.translate(fx.x, fx.y);
        this.drawMiniHeart(ctx, fx.size, '#f28482');
      } else if (fx.kind === 'purr_bubble') {
        ctx.strokeStyle = 'rgba(255, 250, 240, 0.95)';
        ctx.fillStyle = 'rgba(255, 232, 236, 0.45)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(fx.x + Math.sin(time * 4 + i) * 2, fx.y, fx.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (fx.kind === 'sparkle') {
        ctx.fillStyle = '#ffe082';
        this.drawSparkle(ctx, fx.x, fx.y, fx.size);
      } else if (fx.kind === 'bubble_ring') {
        const r = fx.size + t * 8;
        ctx.strokeStyle = 'rgba(240, 252, 255, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(fx.x, fx.y, r, r * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'meow_bubble') {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.94)';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, fx.x - 20, fx.y - 11, 40, 22, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fx.text || '喵~', fx.x, fx.y + 0.5);
      } else if (fx.kind === 'float_text') {
        ctx.fillStyle = '#fff9ee';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.6;
        ctx.font = `bold ${fx.size}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText(fx.text || '', fx.x, fx.y);
        ctx.fillText(fx.text || '', fx.x, fx.y);
      } else if (fx.kind === 'fish_speech') {
        ctx.fillStyle = '#fff9ee';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const half = Math.min(this.width / 2 - 12, ctx.measureText(fx.text).width / 2);
        const x = Math.min(this.width - half - 8, Math.max(half + 8, fx.x));
        ctx.strokeText(fx.text, x, fx.y, this.width - 24);
        ctx.fillText(fx.text, x, fx.y, this.width - 24);
      } else if (fx.kind === 'shock') {
        ctx.fillStyle = '#ffbe5c';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', fx.x, fx.y + 0.5);
      }
      ctx.restore();
    }
  }

  /** 拍照模式绘本水印（隐藏界面后叠加游戏 logo 与“我的喵鱼缸”字样） */
  drawAquariumPhotoWatermark(w, h) {
    const { ctx } = this;
    ctx.save();
    // 柔暖相纸边框
    ctx.strokeStyle = 'rgba(255, 249, 238, 0.9)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // 左下角标题铭牌
    const badgeW = 166;
    const badgeH = 44;
    const bx = 18;
    const by = h - badgeH - 18;
    ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRectPath(ctx, bx, by, badgeW, badgeH, 12);
    ctx.fill();
    ctx.stroke();

    // 小猫耳徽章点缀
    ctx.fillStyle = '#f28482';
    ctx.beginPath();
    ctx.arc(bx + 20, by + 22, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff9ee';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('喵', bx + 20, by + 22.5);

    ctx.fillStyle = INK;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('我的喵鱼缸', bx + 36, by + 16);
    ctx.fillStyle = '#8b6f5c';
    ctx.font = '600 10px sans-serif';
    ctx.fillText('Kitty Fishing!', bx + 36, by + 32);
    ctx.restore();
  }

  /**
   * 计算生态缸收藏陈列柜的外框与三层鱼位布局（GEM-05 / GEM-06）：
   * - 以可用水域 waterBounds 右上角为锚定，保证整个陈列柜在可用水域内且不与左侧摆件重叠。
   * - 贴图模式：保持原图宽高比（不拉伸正方形贴图），鱼严格摆在玻璃内腔三层隔板上方。
   * @param {number} w
   * @param {number} h
   * @param {HTMLImageElement | null} [img]
   * @param {{ x: number, y: number, width: number, height: number } | null} [waterBounds]
   */
  getShowcaseCabinetLayout(w, h, img = null, waterBounds = null) {
    const wb = waterBounds || computeAquariumWaterBounds(w, h);
    if (img) {
      const raw = /** @type {any} */ (img);
      const iw = raw.naturalWidth || raw.width || 1;
      const ih = raw.naturalHeight || raw.height || 1;
      const cabW = Math.min(144, Math.max(112, Math.round(wb.width * 0.37)));
      const cabH = Math.round(cabW * (ih / Math.max(1, iw)));
      const cabX = wb.x + wb.width - cabW;
      const cabY = wb.y + 4;
      const inX = cabX + cabW * 0.255;
      const inY = cabY + cabH * 0.30;
      const inW = cabW * 0.43;
      const inH = cabH * 0.46;
      return {
        textured: true,
        cabX,
        cabY,
        cabW,
        cabH,
        inX,
        inY,
        inW,
        inH,
        shelfYs: [cabY + cabH * 0.37, cabY + cabH * 0.51, cabY + cabH * 0.65],
      };
    }

    const cabW = Math.min(144, Math.max(112, Math.round(wb.width * 0.37)));
    const cabH = Math.min(152, Math.round(cabW * 1.06));
    const cabX = wb.x + wb.width - cabW;
    const cabY = wb.y + 4;
    const inX = cabX + 8;
    const inY = cabY + 19;
    const inW = cabW - 16;
    const inH = cabH - 27;
    const shelfH = inH / 3;
    return {
      textured: false,
      cabX,
      cabY,
      cabW,
      cabH,
      inX,
      inY,
      inW,
      inH,
      shelfYs: [inY + shelfH * 0.54, inY + shelfH * 1.54, inY + shelfH * 2.54],
    };
  }

  /**
   * GEM-01 / GEM-05 / GEM-06 生态缸收藏陈列柜
   * @param {import('../core/gameState.js?v=e72585b2').GameState} state
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {{ x: number, y: number, width: number, height: number } | null} [waterBounds]
   */
  drawShowcaseCabinet(state, time, w, h, waterBounds = null) {
    const showcase = Array.isArray(state?.showcase) ? state.showcase : [];
    const slots = Math.max(showcase.length, Number(state?.showcaseSlots) || 0);
    if (slots <= 0) return;

    const { ctx } = this;
    const img = getMiscImage('showcase_cabinet');
    const lay = this.getShowcaseCabinetLayout(w, h, img, waterBounds);
    const { cabX, cabY, cabW, cabH, inX, inY, inW, shelfYs } = lay;

    ctx.save();
    if (img) {
      ctx.drawImage(img, cabX, cabY, cabW, cabH);
    } else {
      // 柔和投影
      ctx.fillStyle = 'rgba(42, 68, 72, 0.22)';
      roundRectPath(ctx, cabX + 3, cabY + 4, cabW, cabH, 12);
      ctx.fill();

      // 外木框
      const woodGrad = ctx.createLinearGradient(cabX, cabY, cabX + cabW, cabY + cabH);
      woodGrad.addColorStop(0, '#d8ab7c');
      woodGrad.addColorStop(0.5, '#c29060');
      woodGrad.addColorStop(1, '#a67448');
      ctx.fillStyle = woodGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      roundRectPath(ctx, cabX, cabY, cabW, cabH, 12);
      ctx.fill();
      ctx.stroke();

      // 玻璃内腔
      const pad = 7;
      const pInX = cabX + pad;
      const pInY = cabY + 18;
      const pInW = cabW - pad * 2;
      const pInH = cabH - 25;
      const glassGrad = ctx.createLinearGradient(pInX, pInY, pInX, pInY + pInH);
      glassGrad.addColorStop(0, 'rgba(232, 248, 246, 0.86)');
      glassGrad.addColorStop(1, 'rgba(196, 228, 226, 0.78)');
      ctx.fillStyle = glassGrad;
      roundRectPath(ctx, pInX, pInY, pInW, pInH, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(92, 70, 54, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 顶部小铭牌文字
      ctx.fillStyle = '#fff8ea';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`陈列柜 ${showcase.length}/${slots}`, cabX + cabW * 0.5, cabY + 10);

      // 3 层木隔板
      const shelfH = pInH / 3;
      ctx.fillStyle = '#b98657';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      for (let row = 1; row <= 2; row++) {
        const sy = pInY + shelfH * row - 2;
        roundRectPath(ctx, pInX - 1, sy, pInW + 2, 4.5, 2);
        ctx.fill();
        ctx.stroke();
      }

      // 玻璃斜向高光
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pInX + 8, pInY + 14);
      ctx.lineTo(pInX + 22, pInY + 4);
      ctx.moveTo(pInX + 8, pInY + 28);
      ctx.lineTo(pInX + 34, pInY + 4);
      ctx.stroke();
    }

    // 把展出的鱼分布到 3 层隔板上（最多 10 条：每层 3~4 条）
    const rowCaps = showcase.length > 9 ? [4, 3, 3] : [3, 3, 4];
    let idx = 0;
    for (let row = 0; row < 3 && idx < showcase.length; row++) {
      const cap = rowCaps[row];
      const rowItems = showcase.slice(idx, idx + cap);
      idx += rowItems.length;
      const count = rowItems.length;
      const cellW = inW / Math.max(1, count);
      const baseY = shelfYs[row];
      for (let col = 0; col < count; col++) {
        const fish = rowItems[col];
        const sp = getSpeciesById(fish.speciesId);
        const fx = inX + cellW * (col + 0.5);
        const bob = Math.sin(time * 2.4 + row * 1.7 + col * 1.1) * (lay.textured ? 1.2 : 1.8);
        const isJorm = fish.speciesId === JORMUNGANDR_ID;
        const fishScale = (lay.textured ? (count >= 4 ? 0.24 : 0.29) : (count >= 4 ? 0.34 : 0.4)) * (isJorm ? 1.15 : 1);
        drawCatfish(ctx, sp, fx, baseY + bob, fishScale, time + col * 0.7, isJorm ? 1 : (col % 2 === 0 ? 1 : -1), {
          golden: Boolean(fish.golden),
        });
      }
    }
    ctx.restore();
  }

  /**
   * 生态缸羁绊微表现：有激活羁绊时，水里周期飘出轻柔星光与小爱心
   * @param {Array<{id: string, name: string}>} bonds
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  renderBondBubbles(bonds, dt, time, w, h) {
    const { ctx } = this;
    if (bonds.length > 0) {
      this.bondSpawnTimer -= dt;
      if (this.bondSpawnTimer <= 0) {
        this.bondSpawnTimer = 0.7 + Math.random() * 0.55;
        this.bondParticles.push({
          x: 46 + Math.random() * Math.max(1, w - 92),
          y: h - 96 - Math.random() * 70,
          vy: -(13 + Math.random() * 9),
          phase: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 3.0 + Math.random() * 1.5,
          size: 2.6 + Math.random() * 1.8,
          kind: Math.random() < 0.5 ? 'heart' : 'star',
        });
      }
    }

    for (const p of this.bondParticles) {
      p.life += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(time * 1.3 + p.phase) * 7 * dt;
    }
    this.bondParticles = this.bondParticles.filter((p) => p.life < p.maxLife && p.y > 92);

    for (const p of this.bondParticles) {
      const t = Math.min(1, Math.max(0, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * t) * 0.8;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(time + p.phase) * 0.2);
      if (p.kind === 'heart') this.drawMiniHeart(ctx, p.size, '#f6a6b7');
      else this.drawMiniStar(ctx, p.size, '#ffe4a0');
      ctx.restore();
    }
  }

  /**
   * 投喂 Buff（咕噜币 +35%）生效期间：缸底泛起暖金色柔光，并周期飘起饱腹光点气泡。
   * 未投喂时完全不绘制，与 M3-01 之前的生态缸画面一致。
   * @param {import('../core/gameState.js?v=e72585b2').GameState} state
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  renderFeedBuffVisual(state, dt, time, w, h) {
    const active =
      typeof state.isFeedBuffActive === 'function' ? state.isFeedBuffActive() : false;
    const { ctx } = this;

    if (active) {
      // 缸底柔和暖光，提示「吃饱饱」状态
      const glow = ctx.createLinearGradient(0, h - 170, 0, h);
      glow.addColorStop(0, 'rgba(255, 214, 138, 0)');
      glow.addColorStop(1, 'rgba(255, 206, 120, 0.14)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, h - 170, w, 170);

      this.feedSpawnTimer -= dt;
      if (this.feedSpawnTimer <= 0) {
        this.feedSpawnTimer = 0.26 + Math.random() * 0.24;
        this.feedBubbles.push({
          x: 42 + Math.random() * Math.max(1, w - 84),
          y: h - 88 - Math.random() * 20,
          vy: -(15 + Math.random() * 13),
          drift: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 2.4 + Math.random() * 1.4,
          r: 2 + Math.random() * 2.6,
        });
      }
    }

    for (const b of this.feedBubbles) {
      b.life += dt;
      b.y += b.vy * dt;
      b.x += Math.sin(time * 1.8 + b.drift) * 9 * dt;
    }
    this.feedBubbles = this.feedBubbles.filter((b) => b.life < b.maxLife && b.y > 100);

    for (const b of this.feedBubbles) {
      const t = Math.min(1, Math.max(0, b.life / b.maxLife));
      const alpha = Math.sin(Math.PI * t);
      ctx.save();
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = '#ffe0a0';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 1.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.34, Math.max(0.6, b.r * 0.26), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} r @param {string} color */
  drawMiniHeart(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.95);
    ctx.bezierCurveTo(-r * 1.7, -r * 0.15, -r * 0.65, -r * 1.35, 0, -r * 0.42);
    ctx.bezierCurveTo(r * 0.65, -r * 1.35, r * 1.7, -r * 0.15, 0, r * 0.95);
    ctx.fill();
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} r @param {string} color */
  drawMiniStar(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 === 0 ? r : r * 0.36;
      const angle = -Math.PI / 2 + (i * Math.PI) / 4;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  /**
   * 获取（或离屏生成并缓存）单次渐变羽化后的天气天空画布（GEM-05）。
   * 用 destination-in 线性渐变遮罩替代旧的 18 条横带切片，彻底消除横向条纹，并按“天气 + 尺寸”缓存。
   * @param {'rainy'|'sunset'|'starry'} weatherId
   * @param {HTMLImageElement} img
   * @param {number} w
   * @param {number} destH
   * @returns {HTMLCanvasElement | null}
   */
  getWeatherSkyCanvas(weatherId, img, w, destH) {
    const cw = Math.max(1, Math.round(w));
    const ch = Math.max(1, Math.round(destH));
    const key = `${weatherId}:${cw}:${ch}`;
    const cached = this.weatherSkyCache.get(key);
    if (cached && cached.img === img) {
      return cached.canvas;
    }

    const raw = /** @type {any} */ (img);
    const iw = raw.naturalWidth ?? raw.width ?? 0;
    const ih = raw.naturalHeight ?? raw.height ?? 0;
    if (iw <= 0 || ih <= 0) return null;

    const off = createOffscreenCanvas(cw, ch);
    if (!off) {
      this.weatherSkyCache.set(key, { canvas: null, img });
      return null;
    }
    const octx = off.getContext('2d');
    if (!octx) {
      this.weatherSkyCache.set(key, { canvas: null, img });
      return null;
    }

    const scale = cw / iw;
    const srcH = Math.min(ih, ch / scale);
    octx.clearRect(0, 0, cw, ch);
    octx.globalCompositeOperation = 'source-over';
    octx.drawImage(img, 0, 0, iw, srcH, 0, 0, cw, ch);

    // 上 62% 接近不透明，底部 38% 连续平滑羽化到 0（无分段横纹）
    octx.globalCompositeOperation = 'destination-in';
    const mask = octx.createLinearGradient(0, 0, 0, ch);
    mask.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
    mask.addColorStop(0.62, 'rgba(0, 0, 0, 0.95)');
    mask.addColorStop(0.84, 'rgba(0, 0, 0, 0.44)');
    mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    octx.fillStyle = mask;
    octx.fillRect(0, 0, cw, ch);
    octx.globalCompositeOperation = 'source-over';

    if (this.weatherSkyCache.size >= 12) this.weatherSkyCache.clear();
    this.weatherSkyCache.set(key, { canvas: off, img });
    return off;
  }

  /**
   * 天气天空分层（GEM-05）：把离屏羽化后的 sky_<weather>.jpg 一次绘到 0 ~ waterTop 天空区，
   * 再补一层海平线轻霭柔化接缝。无离屏画布环境时单次绘制兜底。
   * @param {'rainy'|'sunset'|'starry'} weatherId
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawWeatherSky(weatherId, w, h, waterTop) {
    const img = getWeatherSkyImage(weatherId);
    if (!img) return false;
    const raw = /** @type {any} */ (img);
    const iw = raw.naturalWidth ?? raw.width ?? 0;
    const ih = raw.naturalHeight ?? raw.height ?? 0;
    if (iw <= 0 || ih <= 0) return false;

    const { ctx } = this;
    const destH = Math.max(1, waterTop);
    const skyCanvas = this.getWeatherSkyCanvas(weatherId, img, w, destH);
    ctx.save();
    if (skyCanvas) {
      ctx.drawImage(skyCanvas, 0, 0, w, destH);
    } else {
      const scale = w / iw;
      const srcH = Math.min(ih, destH / scale);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(img, 0, 0, iw, srcH, 0, 0, w, destH);
      ctx.globalAlpha = 1;
    }
    // 海平线轻霭，把天空与海面接缝再柔化一次
    const haze = ctx.createLinearGradient(0, destH - 34, 0, destH + 12);
    haze.addColorStop(0, 'rgba(255, 250, 242, 0)');
    haze.addColorStop(0.6, 'rgba(255, 250, 242, 0.16)');
    haze.addColorStop(1, 'rgba(255, 250, 242, 0.05)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, destH - 34, w, 46);
    ctx.restore();
    return true;
  }

  drawKittyIdleSymbols(idle, headX, headY) {
    if (!idle) return;
    const { ctx } = this;
    const wake = idle.phase === 'wake';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    if (wake) {
      const progress = idle.elapsed / KITTY_IDLE.wakeSeconds;
      const y = headY - 46 - progress * 8;
      ctx.globalAlpha = Math.min(1, idle.elapsed * 24, (1 - progress) * 4);
      ctx.font = 'bold 21px sans-serif';
      ctx.fillStyle = '#ffbe5c';
      ctx.strokeText('!', headX + 12, y);
      ctx.fillText('!', headX + 12, y);
    } else {
      const labels = ['z', 'Z', 'Z'];
      for (let i = 0; i < labels.length; i++) {
        const phase = (idle.elapsed * 0.45 + i / labels.length) % 1;
        const x = headX + 22 + phase * 22 + Math.sin(idle.elapsed * 2 + i) * 3;
        const y = headY - 10 - phase * 24;
        ctx.globalAlpha = Math.sin(Math.PI * phase) * Math.min(1, idle.elapsed);
        ctx.font = `bold ${11 + i * 2}px sans-serif`;
        ctx.fillStyle = '#fff9ee';
        ctx.strokeText(labels[i], x, y);
        ctx.fillText(labels[i], x, y);
      }
    }
    ctx.restore();
  }

  drawAutoLiftSplash(x, y, progress) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha *= 1 - progress;
    ctx.strokeStyle = '#effcff';
    ctx.fillStyle = '#effcff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y, 7 + progress * 22, 2 + progress * 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + side * (5 + 15 * progress), y - 5 - 12 * Math.sin(Math.PI * progress),
        1.6, 3.4, side * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawAutoCatchFlight(mouth, inside) {
    const flight = this.autoCatchFlight;
    if (!flight || !mouth) return;
    const { ctx } = this;
    const { catchData: { species, golden }, progress: p, startX, startY, hookX, hookY, time } = flight;
    const rise = p / AUTO_FISH_RELEASE;
    if (rise < 0.29) return;
    // 提竿初段先预取立绘，出水后锁定画法，避免鱼飞到半空才换图。
    if (flight.procedural === null) flight.procedural = !getCatfishImage(species.id);
    let x = hookX;
    let y = hookY;
    let scale = 0.69;
    let rotation = -0.98;
    const alpha = Math.min(1, (rise - 0.29) * 4);
    const { x: endX, y: endY } = mouth;
    if (rise >= 1) {
      const t = (p - AUTO_FISH_RELEASE) / (1 - AUTO_FISH_RELEASE);
      const u = 1 - t;
      x = u ** 3 * startX + 3 * u ** 2 * t * (startX - 8) + (3 * u * t ** 2 + t ** 3) * endX;
      y = u ** 3 * startY + 3 * u ** 2 * t * (endY - 66) + 3 * u * t ** 2 * (endY - 53) + t ** 3 * endY;
      const descent = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
      const sink = descent ** 2 * (3 - 2 * descent);
      x += (inside.x - endX) * sink;
      y += (inside.y - endY) * sink;
      scale -= 0.52 * Math.max(0, (t - 0.78) / 0.22);
      rotation += 1.5 * t;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    drawCatfish(ctx, species, 0, 0, scale, time, endX >= startX ? 1 : -1, { golden, procedural: flight.procedural });
    ctx.restore();
  }

  /** GEM-16：摸小猫时立刻冒出一小簇爱心和呼噜泡泡（与生态缸撸鱼统一） */
  spawnKittyPetBurst(x = this.lastKittyHeadPos.x, y = this.lastKittyHeadPos.y) {
    for (let i = 0; i < 3; i++) {
      if (this.kittyEffects.length >= 24) this.kittyEffects.shift();
      this.kittyEffects.push({
        kind: i === 0 ? 'heart' : 'purr_bubble',
        x: x + (i - 1) * 11,
        y: y - 4 - i * 4,
        vx: (i - 1) * 7,
        vy: -(18 + i * 5),
        life: 0,
        maxLife: 0.95 + i * 0.14,
        size: i === 0 ? 5.5 : 3.2 + (i % 2) * 1.3,
      });
    }
  }

  /** GEM-16：更新并绘制主角猫摸头粒子 */
  updateAndDrawKittyEffects(dt, time, headX, headY, pose) {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    const enjoy = Number(pose?.enjoyment) || 0;
    if (pose?.purring || enjoy > 0.25) {
      this.kittyPetEmitTimer += safeDt;
      const interval = pose?.purring ? 0.28 : 0.48;
      if (this.kittyPetEmitTimer >= interval) {
        this.kittyPetEmitTimer = 0;
        if (this.kittyEffects.length >= 24) this.kittyEffects.shift();
        const isHeart = pose?.purring ? this.kittyEffects.length % 2 === 0 : this.kittyEffects.length % 3 === 0;
        const spread = Math.sin(time * 5.7 + this.kittyEffects.length) * 14;
        this.kittyEffects.push({
          kind: isHeart ? 'heart' : 'purr_bubble',
          x: headX + spread,
          y: headY - 4,
          vx: spread * 0.35,
          vy: -(16 + enjoy * 10),
          life: 0,
          maxLife: 0.95 + (isHeart ? 0.18 : 0.08),
          size: isHeart ? 5.2 : 3.2 + enjoy * 1.4,
        });
      }
    } else {
      this.kittyPetEmitTimer = 0;
    }
    if (this.kittyEffects.length === 0) return;
    const { ctx } = this;
    for (let i = this.kittyEffects.length - 1; i >= 0; i--) {
      const fx = this.kittyEffects[i];
      fx.life += safeDt;
      if (fx.life >= fx.maxLife) {
        this.kittyEffects.splice(i, 1);
        continue;
      }
      fx.x += fx.vx * safeDt;
      fx.y += fx.vy * safeDt;
      const t = fx.life / fx.maxLife;
      const alpha = Math.sin(Math.PI * Math.min(1, t));
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      if (fx.kind === 'heart') {
        ctx.translate(fx.x, fx.y);
        this.drawMiniHeart(ctx, fx.size, '#f28482');
      } else {
        ctx.strokeStyle = 'rgba(255, 250, 240, 0.95)';
        ctx.fillStyle = 'rgba(255, 232, 236, 0.45)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(fx.x + Math.sin(time * 4 + i) * 2, fx.y, fx.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * 2.5D 小猫姿态：弹簧平滑，消除 phase 切换时的瞬跳
   * @param {import('../core/fishingEngine.js?v=e72585b2').FishingEngine} engine
   * @param {number} dt
   */
  updateKittyPose(engine, dt) {
    if (!this.kittyRigRequested) {
      this.kittyRigRequested = true;
      if (!this.kittyRig) loadKittyRig().then((rig) => { if (this.kittyRig == null) this.kittyRig = rig; });
    }
    return this.kitty.update(engine, dt);
  }

  /**
   * 竿身弯曲与鱼线张力。
   * 优先读取核心层 engine.rodBend（M3-01），缺失时用内部弹簧阻尼推导，避免瞬切。
   * 量纲兼容：|rodBend| ≤ 1.5 视为归一化弯曲，更大视为像素偏移。
   * @param {import('../core/fishingEngine.js?v=e72585b2').FishingEngine} engine
   * @param {number} dt
   * @param {number} rodTipX
   * @param {number} rodTipY
   */
  resolveRod(engine, dt, rodTipX, rodTipY) {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    const core = /** @type {any} */ (engine);
    const ext = Number(core?.rodBend);
    if (Number.isFinite(ext)) {
      const normalized = Math.abs(ext) <= 1.5 ? ext : Math.max(-1.5, Math.min(1.5, ext / 24));
      this.rodBendDamped += (normalized - this.rodBendDamped) * (1 - Math.exp(-20 * safeDt));
      this.rodBendVel = 0;
    } else {
      const target = this.getPhaseBendTarget(engine);
      this.rodBendVel += (target - this.rodBendDamped) * 110 * safeDt;
      this.rodBendVel *= Math.exp(-10 * safeDt);
      this.rodBendDamped += this.rodBendVel * safeDt;
      this.rodBendDamped = Math.max(-1.4, Math.min(1.4, this.rodBendDamped));
    }

    return {
      tipX: rodTipX + this.rodBendDamped * 4,
      tipY: rodTipY + this.rodBendDamped * 26,
      bend: this.rodBendDamped,
      tension: this.resolveLineTension(engine),
    };
  }

  /** 核心层没有 rodBend 时，按 phase 推导的弯曲目标 */
  getPhaseBendTarget(engine) {
    const t = engine?.time || 0;
    switch (engine?.phase) {
      case 'charging':
        return -0.7 * Math.max(0, Math.min(1, engine.chargePower || 0));
      case 'casting':
        return 0.9 * Math.sin(Math.PI * Math.max(0, Math.min(1, engine.castProgress || 0)));
      case 'waiting':
        return Math.sin(t * 2.1) * 0.05;
      case 'biting':
        return 0.2 + Math.sin(t * 22) * 0.08;
      case 'reeling':
        return 0.6 + (engine.inZone ? 0 : 0.2) + Math.sin(t * 9) * 0.05;
      case 'caught':
        return 0.35;
      case 'escaped':
        return -0.15;
      default:
        return 0;
    }
  }

  /**
   * 鱼线张力 0~1：优先读 engine.lineTension（M3-01），否则按 phase 推导。
   * @param {import('../core/fishingEngine.js?v=e72585b2').FishingEngine} engine
   */
  resolveLineTension(engine) {
    const ext = Number(/** @type {any} */ (engine)?.lineTension);
    if (Number.isFinite(ext)) return Math.max(0, Math.min(1, ext > 1.5 ? ext / 100 : ext));
    switch (engine?.phase) {
      case 'reeling':
        return 0.85;
      case 'biting':
        return 0.6;
      case 'casting':
        return 0.35;
      case 'waiting':
        return 0.18;
      default:
        return 0.08;
    }
  }

  /**
   * 逗猫竿：材质分层 + 竿身节点细节 + 竿尖挂件。
   * 握把中段锁定小猫骨架的握竿点 kittyRig.grip：竿尾沿反切线方向略微伸出，
   * 因此小猫呼吸 / 后仰 / 抛竿前倾 / 弹跳 / 遛鱼抖动时，小猫、鱼竿、前爪三者同源联动。
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x: number, y: number }} grip 握竿手心（屏幕坐标，来自 kittyRig.grip）
   * @param {{ tipX: number, tipY: number, bend: number }} rod
   * @param {number} rodLevel
   * @param {number} time
   * @param {string | null} [charmId]
   * @returns {{ gripAngle: number }} 握把处竿身切线方向（屏幕空间弧度），供前爪遮挡层沿竿握持
   */
  drawRod(ctx, grip, rod, rodLevel, time, charmId) {
    const style = ROD_STYLES[rodLevel] || ROD_STYLES[1];
    // 名义竿形以握点为参照：起点在握点后下方（竿尾），控制点在握点前上方
    let startX = grip.x - 11;
    let startY = grip.y + 7;
    let midX = grip.x + 40;
    let midY = grip.y - 62 + rod.bend * 10;
    const tipX = rod.tipX;
    const tipY = rod.tipY;

    /** @param {number} t */
    const qp = (t) => {
      const mt = 1 - t;
      return {
        x: mt * mt * startX + 2 * mt * t * midX + t * t * tipX,
        y: mt * mt * startY + 2 * mt * t * midY + t * t * tipY,
      };
    };
    /** @param {number} t */
    const dq = (t) => {
      const mt = 1 - t;
      return {
        x: 2 * mt * (midX - startX) + 2 * t * (tipX - midX),
        y: 2 * mt * (midY - startY) + 2 * t * (tipY - midY),
      };
    };

    // 锁定握把：同时平移起点与控制点，使 t=ROD_GRIP_T 处精确落在握竿手心（竿尖仍指向竿尖坐标）
    const lockAt = qp(ROD_GRIP_T);
    const mtG = 1 - ROD_GRIP_T;
    const lockK = mtG * mtG + 2 * mtG * ROD_GRIP_T;
    const shiftX = (grip.x - lockAt.x) / lockK;
    const shiftY = (grip.y - lockAt.y) / lockK;
    startX += shiftX;
    startY += shiftY;
    midX += shiftX;
    midY += shiftY;

    // 柔和投影
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.3)';
    ctx.lineWidth = 6.6;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY, tipX, tipY);
    ctx.stroke();

    // 主杆身
    ctx.strokeStyle = style.body;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY, tipX, tipY);
    ctx.stroke();

    // 竿尖细段（更轻盈）
    const p55 = qp(0.55);
    const p78 = qp(0.78);
    ctx.strokeStyle = style.tip;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p55.x, p55.y);
    ctx.quadraticCurveTo(p78.x, p78.y, tipX, tipY);
    ctx.stroke();

    // 握把：以握竿手心为中心覆盖握把中段，两端各留一小截竿尾 / 竿身
    const gA = qp(Math.max(0, ROD_GRIP_T - 0.09));
    const gCenter = qp(ROD_GRIP_T);
    const gB = qp(ROD_GRIP_T + 0.09);
    ctx.strokeStyle = style.grip;
    ctx.lineWidth = 6.4;
    ctx.beginPath();
    ctx.moveTo(gA.x, gA.y);
    ctx.quadraticCurveTo(gCenter.x, gCenter.y, gB.x, gB.y);
    ctx.stroke();

    // 材质细节
    if (rodLevel === 1) {
      // 竹节
      ctx.strokeStyle = style.trim;
      ctx.lineWidth = 2;
      for (const t of [0.32, 0.5, 0.68]) {
        const pt = qp(t);
        const d = dq(t);
        const len = Math.hypot(d.x, d.y) || 1;
        const nx = -d.y / len;
        const ny = d.x / len;
        ctx.beginPath();
        ctx.moveTo(pt.x - nx * 3.2, pt.y - ny * 3.2);
        ctx.lineTo(pt.x + nx * 3.2, pt.y + ny * 3.2);
        ctx.stroke();
      }
    } else if (rodLevel === 2) {
      // 枫木金环
      ctx.fillStyle = style.trim;
      for (const t of [0.3, 0.5, 0.7]) {
        const pt = qp(t);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (rodLevel === 3) {
      // 樱花瓣缠绕
      ctx.fillStyle = 'rgba(255, 214, 224, 0.92)';
      for (const t of [0.26, 0.4, 0.54]) {
        const pt = qp(t);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 3.4, 2.2, -0.5 + t, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style.trinket === 'cloud') {
      ctx.fillStyle = style.trim;
      for (const t of [0.35, 0.53, 0.71]) {
        const pt = qp(t);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 4, 2, -0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 星光微粒
      ctx.fillStyle = style.trim;
      for (let i = 0; i < 4; i++) {
        const pt = qp(0.32 + i * 0.13);
        ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * 3 + i * 1.7));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    this.drawRodTrinket(ctx, style.trinket, tipX, tipY, time, charmId);

    // 握把处竿身切线方向（取握点处导数），供前爪遮挡层沿竿身握持（DEV-05）
    const gDir = dq(ROD_GRIP_T);
    return { gripAngle: Math.atan2(gDir.y, gDir.x) };
  }

  /**
   * 竿尖挂件随鱼竿变化，装配独立竿饰时优先显示贴图。
   * @param {CanvasRenderingContext2D} ctx
   * @param {'yarn'|'bell'|'petal'|'star'|'cloud'|'galaxy'} kind
   * @param {number} x
   * @param {number} y
   * @param {number} time
   * @param {string | null} [charmId]
   */
  drawRodTrinket(ctx, kind, x, y, time, charmId = null) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(time * 3.1) * 0.18);
    if (charmId && /^[a-z0-9_]+$/.test(charmId)) {
      const key = `rod_charm:${charmId}`;
      preloadImage(key, `assets/gear/rod_charm_${charmId}.png`);
      const image = getLoadedImage(key);
      if (image) {
        ctx.drawImage(image, -11, 0, 22, 22);
        ctx.restore();
        return;
      }
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    if (kind === 'bell') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 5);
      ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.quadraticCurveTo(-5, 5, 0, 5);
      ctx.quadraticCurveTo(5, 5, 5, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath();
      ctx.arc(0, 13, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'petal') {
      ctx.fillStyle = '#ffd7e2';
      ctx.beginPath();
      ctx.ellipse(0, 7, 4.4, 7, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(0, 13);
      ctx.stroke();
    } else if (kind === 'cloud') {
      ctx.fillStyle = '#f4fff7';
      ctx.strokeStyle = '#547c80';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-5, 11);
      ctx.bezierCurveTo(-11, 11, -10, 4, -5, 5);
      ctx.bezierCurveTo(-3, -1, 3, 1, 4, 5);
      ctx.bezierCurveTo(10, 4, 11, 11, 5, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'galaxy') {
      ctx.fillStyle = '#fff2be';
      this.drawSparkle(ctx, 0, 8, 7);
      ctx.strokeStyle = '#8577ba';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 8, 10, 3.5, -0.48, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 'star') {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffe4a0';
      this.drawSparkle(ctx, 0, 8, 10);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff4d0';
      this.drawSparkle(ctx, 0, 8, 6.5);
    } else {
      // 毛线球
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 4);
      ctx.stroke();
      ctx.fillStyle = '#f28482';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 11, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3e6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 11, 3.6, 0.4, 2.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 四角星芒（填充使用当前 fillStyle）
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   */
  drawSparkle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
    ctx.fill();
  }

  /**
   * 浮漂：优先按鱼饵贴图绘制，无图时回退差异化手绘
   * @param {number} x
   * @param {number} y
   * @param {string} baitId
   * @param {import('../core/fishingEngine.js?v=e72585b2').FishingEngine} engine
   */
  drawBobber(x, y, baitId, engine, scale = 1) {
    const { ctx } = this;
    const time = engine.time;
    const wobble = Math.sin(time * 2.6) * 0.12 + (engine.phase === 'biting' ? Math.sin(time * 26) * 0.3 : 0);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.rotate(wobble);

    const img = getBobberImage(baitId);
    if (img) {
      const raw = /** @type {any} */ (img);
      const iw = raw.naturalWidth ?? raw.width ?? 0;
      const ih = raw.naturalHeight ?? raw.height ?? 0;
      if (iw > 0 && ih > 0) {
        const size = 30;
        const drawW = size * (iw / ih);
        ctx.drawImage(img, -drawW / 2, -size / 2, drawW, size);
        ctx.restore();
        return;
      }
    }

    if (baitId === 'catnip_bell') {
      // 猫薄荷铃铛饵：金铃 + 薄荷叶
      ctx.fillStyle = '#8ec07c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -12, 3.4, 5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f4c95d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, 1);
      ctx.quadraticCurveTo(0, -12, 7, 1);
      ctx.quadraticCurveTo(7, 5, 0, 5);
      ctx.quadraticCurveTo(-7, 5, -7, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b07a2a';
      ctx.beginPath();
      ctx.arc(0, 7, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-2.2, -2.4, 3.6, 3.5, 5.1);
      ctx.stroke();
    } else if (baitId === 'starlight_feather') {
      // 星光羽毛饵：柔光 + 羽毛 + 星芒
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      glow.addColorStop(0, 'rgba(255, 244, 214, 0.55)');
      glow.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff4d0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(2, 0, 4.6, 11, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 222, 160, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-1, 8);
      ctx.quadraticCurveTo(3, 0, 5, -8);
      ctx.stroke();
      ctx.fillStyle = '#ffe4a0';
      this.drawSparkle(ctx, 6, -10, 3.4);
    } else if (baitId === 'golden_lure') {
      // GEM-01 金粉小鱼干饵：暖金柔光 + 金色小鱼干 + 闪烁金粉星芒
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      glow.addColorStop(0, 'rgba(255, 228, 128, 0.62)');
      glow.addColorStop(1, 'rgba(255, 214, 96, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      // 小鱼干身体
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(2, 1, 9.5, 5.2, -0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 小鱼尾
      ctx.fillStyle = '#f4b942';
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.lineTo(-12, -1);
      ctx.lineTo(-11, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 小鱼眼睛与鱼鳞高光
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(6.5, -0.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff7cc';
      this.drawSparkle(ctx, 8, -8, 3.6 + Math.sin(time * 5) * 0.8);
      this.drawSparkle(ctx, -7, -6, 2.5 + Math.cos(time * 4.2) * 0.6);
    } else {
      // 普通毛线球：红球 + 螺旋线 + 小线头
      ctx.fillStyle = '#f28482';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3e6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0.3, 2.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-1, 1, 2.6, 2.6, 4.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 243, 230, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.quadraticCurveTo(-13, -12, -9, -17);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-3, -4, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 两层雨线画在小猫和鱼竿身后，避免白线掠过五官。
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  drawRainStreaks(time, w, h) {
    const { ctx } = this;
    ctx.save();
    for (let layer = 0; layer < 2; layer++) {
      ctx.strokeStyle = layer === 0 ? 'rgba(235, 246, 252, 0.5)' : 'rgba(235, 246, 252, 0.26)';
      ctx.lineWidth = layer === 0 ? 1.3 : 1;
      const count = layer === 0 ? 22 : 16;
      const speed = layer === 0 ? 55 : 38;
      for (let i = 0; i < count; i++) {
        const x = ((i * 53 + layer * 29 + time * speed) % (w + 40)) - 20;
        const y = ((i * 89 + layer * 41 + time * 290) % (h + 40)) - 20;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 5, y + 14);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * 天气整体氛围滤镜 + 水面细节（纯 Canvas 渐变，不依赖 ctx.filter，兼容小游戏）
   * 雨天冷调 + 雨点涟漪 / 晚霞暖调 + 金色水波 / 星夜深蓝 + 星芒倒影
   */
  drawWeatherOverlay(weatherId, time, w, h, waterTop) {
    const { ctx } = this;
    ctx.save();
    if (weatherId === 'rainy') {
      // 冷调薄雾
      ctx.fillStyle = 'rgba(124, 164, 188, 0.12)';
      ctx.fillRect(0, 0, w, h);
      // 水面雨点涟漪
      for (let i = 0; i < 16; i++) {
        const cycle = (time * 0.85 + i * 0.37) % 1;
        const rx = ((i * 71 + 31) % Math.max(1, w - 40)) + 20;
        const ry = waterTop + 26 + ((i * 53) % Math.max(40, h - waterTop - 70));
        const r = 2.5 + cycle * 12;
        ctx.strokeStyle = `rgba(238, 249, 255, ${(1 - cycle) * 0.4})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(rx, ry, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (weatherId === 'sunset') {
      // 橘子晚霞整体暖调
      const wash = ctx.createLinearGradient(0, 0, 0, h);
      wash.addColorStop(0, 'rgba(255, 156, 104, 0.2)');
      wash.addColorStop(0.45, 'rgba(255, 188, 136, 0.12)');
      wash.addColorStop(1, 'rgba(255, 138, 96, 0.09)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);
      // 金色水波
      ctx.strokeStyle = 'rgba(255, 216, 146, 0.32)';
      ctx.lineWidth = 1.6;
      const rows = 6;
      const waterH = Math.max(30, h - waterTop);
      for (let i = 0; i < rows; i++) {
        const baseY = waterTop + 20 + (i * waterH) / rows;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 12) {
          const y = baseY + Math.sin(x * 0.05 + time * 1.4 + i * 1.2) * (1.2 + (i % 3) * 0.8);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (weatherId === 'starry') {
      // 深蓝夜调
      ctx.fillStyle = 'rgba(22, 34, 66, 0.18)';
      ctx.fillRect(0, 0, w, h);
      // 天空星点
      for (let i = 0; i < 12; i++) {
        const x = ((i * 83 + 29) % Math.max(1, w - 40)) + 20;
        const y = 64 + ((i * 47) % Math.max(60, waterTop - 50));
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.6 + i));
        ctx.fillStyle = `rgba(255, 245, 204, ${a})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // 水面星芒倒影
      const waterH = Math.max(30, h - waterTop);
      for (let i = 0; i < 8; i++) {
        const x = ((i * 97 + 13) % Math.max(1, w - 50)) + 25;
        const y = waterTop + 34 + ((i * 67) % Math.max(30, waterH - 70));
        const tw = 0.5 + 0.5 * Math.sin(time * 3.1 + i * 1.4);
        ctx.globalAlpha = 0.25 + tw * 0.55;
        ctx.fillStyle = '#fff6d8';
        this.drawSparkle(ctx, x, y, 2.6 + tw * 1.6);
        ctx.globalAlpha = 0.1 + tw * 0.18;
        ctx.strokeStyle = '#fff6d8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + 3);
        ctx.lineTo(x, y + 10 + tw * 6);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else {
      // 晴日：右上柔光，保持通透
      const warm = ctx.createLinearGradient(w * 0.55, 0, w, waterTop * 1.2);
      warm.addColorStop(0, 'rgba(255, 240, 190, 0)');
      warm.addColorStop(1, 'rgba(255, 236, 170, 0.12)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, w, waterTop);
    }
    ctx.restore();
  }

  /**
   * 计算生态缸摆件在可用水域内的精确包围盒（GEM-06 唯一数据源）：
   * - 睡莲：水域左上角
   * - 纸灯笼：水域左侧偏中（睡莲下方、城堡上方）
   * - 贝壳城堡：水域底部偏左，整体完全在折叠底栏上方
   * @param {string | null | undefined} decorId
   * @param {number} [w]
   * @param {number} [h]
   * @param {{ x: number, y: number, width: number, height: number } | null} [waterBounds]
   * @returns {{ id: string, x: number, y: number, w: number, h: number, cx: number, cy: number } | null}
   */
  getAquariumDecorRect(decorId, w = this.width, h = this.height, waterBounds = null) {
    if (!decorId) return null;
    const wb = waterBounds || computeAquariumWaterBounds(w, h);
    if (decorId === 'lotus') {
      const size = Math.min(84, Math.max(58, Math.round(wb.width * 0.22)));
      const x = wb.x + 6;
      const y = wb.y + 4;
      return { id: 'lotus', x, y, w: size, h: size, cx: x + size * 0.5, cy: y + size * 0.5 };
    }
    if (decorId === 'paper_lantern') {
      const size = Math.min(80, Math.max(56, Math.round(wb.width * 0.21)));
      const lotusSize = Math.min(84, Math.max(58, Math.round(wb.width * 0.22)));
      const x = wb.x + 6;
      const y = wb.y + lotusSize + 14;
      return { id: 'paper_lantern', x, y, w: size, h: size, cx: x + size * 0.5, cy: y + size * 0.5 };
    }
    if (decorId === 'shell_castle') {
      const size = Math.min(118, Math.max(84, Math.round(wb.width * 0.31)));
      const x = wb.x + Math.round(wb.width * 0.14);
      const y = wb.y + wb.height - size - 4;
      return { id: 'shell_castle', x, y, w: size, h: size, cx: x + size * 0.5, cy: y + size * 0.5 };
    }
    if (decorId === 'sakura_branch') {
      const size = Math.min(104, wb.width * 0.27);
      const x = wb.x + wb.width - size - 12;
      const y = wb.y + wb.height - size - 10;
      return { id: decorId, x, y, w: size, h: size, cx: x + size * 0.5, cy: y + size * 0.5 };
    }
    const size = 72;
    const x = wb.x + Math.round(wb.width * 0.5 - size * 0.5);
    const y = wb.y + wb.height - size - 4;
    return { id: decorId, x, y, w: size, h: size, cx: x + size * 0.5, cy: y + size * 0.5 };
  }

  /** 生态缸摆件绘制（优先使用绘本贴图，未就绪时回退程序化绘制；统一按 getAquariumDecorRect 定位） */
  drawAquariumDecor(decorId, time, w, h, waterBounds = null) {
    if (!decorId) return;
    const wb = waterBounds || computeAquariumWaterBounds(w, h);
    const rect = this.getAquariumDecorRect(decorId, w, h, wb);
    if (!rect) return;
    const { ctx } = this;
    const decorImg = getDecorImage(decorId);
    ctx.save();
    if (decorImg) {
      if (decorId === 'lotus') {
        const lx = rect.cx + Math.sin(time * 1.4) * 3;
        const ly = rect.cy + Math.cos(time * 1.1) * 1.5;
        ctx.drawImage(decorImg, lx - rect.w / 2, ly - rect.h / 2, rect.w, rect.h);
      } else if (decorId === 'paper_lantern') {
        const lx = rect.cx;
        const ly = rect.cy + Math.sin(time * 1.8) * 2.5;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, wb.y);
        ctx.lineTo(lx, ly - rect.h * 0.36);
        ctx.stroke();
        const glow = ctx.createRadialGradient(lx, ly, 6, lx, ly, rect.w * 0.65);
        glow.addColorStop(0, 'rgba(255, 224, 138, 0.5)');
        glow.addColorStop(1, 'rgba(255, 224, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, ly, rect.w * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(lx, ly);
        ctx.rotate(Math.sin(time * 1.3) * 0.04);
        ctx.drawImage(decorImg, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
      } else {
        ctx.drawImage(decorImg, rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    if (decorId === 'sakura_branch') {
      ctx.translate(rect.x, rect.y);
      ctx.scale(rect.w / 100, rect.h / 100);
      ctx.fillStyle = '#b9aa8f';
      ctx.beginPath();
      ctx.ellipse(48, 88, 24, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#986850';
      ctx.beginPath();
      ctx.moveTo(48, 83);
      ctx.quadraticCurveTo(35, 65, 69, 30);
      ctx.moveTo(48, 65);
      ctx.quadraticCurveTo(42, 55, 26, 50);
      ctx.stroke();
      ctx.fillStyle = '#eda4b9';
      for (const [x, y] of [[69, 29], [26, 50]]) {
        for (let i = 0; i < 5; i++) {
          const angle = i * Math.PI * 0.4;
          ctx.beginPath();
          ctx.arc(x + 6 * Math.cos(angle), y + 6 * Math.sin(angle), 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (decorId === 'lotus') {
      const lx = rect.cx + Math.sin(time * 1.4) * 3;
      const ly = rect.cy;
      const r = rect.w * 0.3;
      ctx.fillStyle = '#89b87c';
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0.3, Math.PI * 1.9);
      ctx.lineTo(lx, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8c4d0';
      for (const a of [-0.6, 0, 0.6]) {
        ctx.beginPath();
        ctx.ellipse(lx - 4 + a * 8, ly - 8, 6, 11, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (decorId === 'paper_lantern') {
      const lx = rect.cx;
      const ly = rect.cy + Math.sin(time * 1.8) * 2.5;
      ctx.beginPath();
      ctx.moveTo(lx, wb.y); ctx.lineTo(lx, ly - 16);
      ctx.stroke();
      const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 44);
      glow.addColorStop(0, 'rgba(255, 224, 138, 0.55)');
      glow.addColorStop(1, 'rgba(255, 224, 138, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffcb77';
      ctx.beginPath(); ctx.ellipse(lx, ly, 15, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (decorId === 'shell_castle') {
      const cx = rect.cx;
      const cy = rect.cy + 10;
      ctx.fillStyle = '#f7e1d7';
      roundRectPath(ctx, cx - 32, cy - 28, 64, 34, 8);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4b8c5';
      for (const dx of [-22, 0, 22]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx - 11, cy - 28);
        ctx.lineTo(cx + dx, cy - 48);
        ctx.lineTo(cx + dx + 11, cy - 28);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#8b6f5c';
      ctx.beginPath(); ctx.arc(cx, cy + 6, 10, Math.PI, 0); ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 生态缸摆件在画布中的中心锚点（供 core/aquariumLife 的躲藏/乘凉目标与绘制严格同源）
   * @param {string | null | undefined} decorId
   * @param {number} [w]
   * @param {number} [h]
   * @param {{ x: number, y: number, width: number, height: number } | null} [waterBounds]
   * @returns {{ id: string, x: number, y: number } | null}
   */
  getAquariumDecorAnchor(decorId, w = this.width, h = this.height, waterBounds = null) {
    const rect = this.getAquariumDecorRect(decorId, w, h, waterBounds);
    if (!rect) return null;
    return { id: rect.id, x: rect.cx, y: rect.cy };
  }

  /** 更新手指在生态缸水域中的位置（用于轻柔水波反馈） */
  setAquariumPointer(x, y, active) {
    this.aquariumPointer.active = Boolean(active);
    if (active && Number.isFinite(x) && Number.isFinite(y)) {
      this.aquariumPointer.x = x;
      this.aquariumPointer.y = y;
    }
  }

  /** 触发拍照快门白闪 */
  triggerPhotoFlash() {
    this.photoFlashTimer = 0.24;
  }

  /** GEM-23：开启生态缸猫爪撸鱼示范（无文字；播完 10 秒未摸重播，摸成功一次永久消失） */
  startAquariumPetHint() {
    this.petGuideActive = true;
    this.petGuideElapsed = 0;
    this.petGuideCooldown = 0;
    this.petGuidePressFired = false;
    this.petHintTimer = PET_GUIDE_DURATION;
  }

  /** GEM-23：玩家成功撸鱼一次后，永久结束猫爪撸鱼示范 */
  completeAquariumPetHint() {
    this.petGuideActive = false;
    this.petGuideElapsed = 0;
    this.petGuideCooldown = 0;
    this.petGuidePressFired = false;
    this.petHintTimer = 0;
  }

  /** GEM-23：同步钓鱼页首次抛竿、首次遛鱼的猫爪示范显隐态与统一蓄力/遛鱼条纵坐标 */
  setFishingGuideState(opts = {}) {
    const nextCast = Boolean(opts.showCastGuide);
    const nextReel = Boolean(opts.showReelGuide);
    if (Number.isFinite(opts.controlBarY)) {
      this.controlBarY = opts.controlBarY;
    }
    if (nextCast && !this.showCastGuide) {
      this.castGuideElapsed = 0;
      this.castGuidePrevPhase = '';
    }
    if (nextReel && !this.showReelGuide) {
      this.reelGuideElapsed = 0;
      this.reelGuidePrevPhase = '';
    }
    this.showCastGuide = nextCast;
    this.showReelGuide = nextReel;
  }

  /** 消费猫爪引导音效事件（如 paw_press） */
  drainGuideEvents() {
    if (this.guideEvents.length === 0) return [];
    const out = this.guideEvents;
    this.guideEvents = [];
    return out;
  }

  /** GEM-24：同步生态缸逗猫棒猫爪弧线示范显隐态（无文字，首次拖过羽毛一次后永久消失） */
  setAquariumToyGuide(active) {
    const next = Boolean(active);
    if (next && !this.toyGuideActive) {
      this.toyGuideElapsed = 0;
      this.toyGuidePrevPhase = '';
    }
    this.toyGuideActive = next;
  }

  /** GEM-24：撒鱼粮/喂大已改由按钮常驻副标表达，不再弹出文字横幅（保留空方法兼容） */
  startAquariumFoodHint() {
    this.foodHintTimer = 0;
  }

  /** 绘制 GEM-23 / GEM-24 生态缸猫爪示范（逗猫棒弧线拖动 / 撸鱼来回轻抚，均无文字） */
  drawAquariumHints(dt, time, w, h, life) {
    const { ctx } = this;
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    if (this.toyGuideActive) {
      const frame = computeToyGuideFrame(this.toyGuideElapsed, w * 0.5, h * 0.46);
      if (frame.phase === 'press' && this.toyGuidePrevPhase !== 'press') {
        this.guideEvents.push('paw_press');
      }
      this.toyGuidePrevPhase = frame.phase;
      if (frame.alpha > 0.01) {
        drawPawTrail(ctx, frame.trail, frame.alpha);
        drawGuidePaw(ctx, {
          x: frame.x,
          y: frame.y,
          size: 40,
          pressed: frame.pressed,
          alpha: frame.alpha,
          tilt: frame.tilt,
          ripple: frame.ripple,
        });
      }
      this.toyGuideElapsed += safeDt;
      return;
    }
    if (typeof life?.isToyMode === 'function' && life.isToyMode()) {
      return;
    }
    if (this.petGuideActive) {
      if (this.petGuideCooldown > 0) {
        this.petGuideCooldown = Math.max(0, this.petGuideCooldown - safeDt);
        this.petHintTimer = 0;
        if (this.petGuideCooldown <= 0) {
          this.petGuideElapsed = 0;
          this.petGuidePressFired = false;
          this.petHintTimer = PET_GUIDE_DURATION;
        }
      } else {
        const views = typeof life?.getFishViews === 'function' ? life.getFishViews() : [];
        if (views.length === 0) {
          this.petHintTimer = 0;
          return;
        }
        const target = views[0];
        const frame = computePetGuideFrame(this.petGuideElapsed, target.x, target.y, {
          radius: target.radius,
          personality: target.personality,
        });
        if (frame.phase === 'press' && !this.petGuidePressFired) {
          this.petGuidePressFired = true;
          this.guideEvents.push('paw_press');
        }
        drawPawTrail(ctx, frame.trail, frame.alpha);
        drawGuidePaw(ctx, {
          x: frame.x,
          y: frame.pawDrawY,
          size: 40,
          pressed: frame.pressed,
          alpha: frame.alpha,
          tilt: frame.tilt,
          ripple: frame.ripple,
        });
        drawPetRewardOverlay(ctx, target.x, target.y, frame.blushAlpha, frame.heartProgress);
        this.petGuideElapsed += safeDt;
        this.petHintTimer = Math.max(0, frame.totalDuration - this.petGuideElapsed);
        if (this.petGuideElapsed >= frame.totalDuration) {
          this.petGuideCooldown = PET_GUIDE_REPLAY_DELAY;
          this.petHintTimer = 0;
        }
      }
    }
  }

  /**
   * 响应 aquariumLife.drainEvents() 发出的生命事件，生成对应的治愈表现粒子
   * @param {{ type: string, x?: number, y?: number, event?: string, personality?: string }} ev
   * @param {{ affectionAdded?: number }} [extra]
   */
  onAquariumEvent(ev, extra = {}) {
    if (!ev) return;
    const x = Number.isFinite(ev.x) ? ev.x : this.width * 0.5;
    const y = Number.isFinite(ev.y) ? ev.y : this.height * 0.5;
    const pushFx = (item) => {
      if (this.aquariumEffects.length >= 64) this.aquariumEffects.shift();
      this.aquariumEffects.push(item);
    };

    if (ev.type === 'petted') {
      for (let i = 0; i < 4; i++) {
        pushFx({
          kind: i === 0 ? 'heart' : 'purr_bubble',
          x: x + (i - 1.5) * 10,
          y: y - 14 - i * 4,
          vx: (i - 1.5) * 6,
          vy: -(18 + i * 5),
          life: 0,
          maxLife: 1.05 + i * 0.14,
          size: i === 0 ? 5.5 : 3.2 + (i % 2) * 1.4,
        });
      }
      if ((extra.affectionAdded || 0) > 0) {
        pushFx({
          kind: 'float_text',
          x,
          y: y - 28,
          vx: 0,
          vy: -20,
          life: 0,
          maxLife: 1.15,
          size: 12,
          text: `亲密 +${extra.affectionAdded}`,
        });
      }
      this.fishPetCount += 1;
      const lines = FISH_PET_LINES[ev.personality];
      if (lines && this.fishPetCount % 4 === 0 && this.fishPetLineCooldown === 0) {
        const index = this.fishPetLines.get(ev.personality) ?? 0;
        this.fishPetLines.set(ev.personality, (index + 1) % lines.length);
        this.fishPetLineCooldown = 2.6;
        pushFx({ kind: 'fish_speech', x, y: Math.max(110, y - 51), vx: 0, vy: -12,
          life: 0, maxLife: 2.6, size: 12, text: lines[index] });
      }
    } else if (ev.type === 'ate') {
      for (let i = 0; i < 3; i++) {
        pushFx({
          kind: 'sparkle',
          x: x + (i - 1) * 10,
          y: y - 10,
          vx: (i - 1) * 12,
          vy: -(16 + i * 4),
          life: 0,
          maxLife: 0.75,
          size: 4 + (i % 2),
        });
      }
    } else if (ev.type === 'woke') {
      pushFx({
        kind: 'float_text',
        x,
        y: y - 24,
        vx: 0,
        vy: -14,
        life: 0,
        maxLife: 1.0,
        size: 11,
        text: '伸个懒腰~',
      });
    } else if (ev.type === 'startled') {
      pushFx({
        kind: 'shock',
        x,
        y: y - 22,
        vx: 0,
        vy: -8,
        life: 0,
        maxLife: 0.55,
        size: 10,
      });
    } else if (ev.type === 'event') {
      if (ev.event === 'bubble_ring') {
        for (let i = 0; i < 2; i++) {
          pushFx({
            kind: 'bubble_ring',
            x: x + i * 6,
            y: y - 10 - i * 8,
            vx: (i === 0 ? -4 : 4),
            vy: -(20 + i * 4),
            life: 0,
            maxLife: 1.4 + i * 0.25,
            size: 4 + i * 2,
          });
        }
      } else if (ev.event === 'meow') {
        pushFx({
          kind: 'meow_bubble',
          x,
          y: y - 30,
          vx: 0,
          vy: -8,
          life: 0,
          maxLife: 1.5,
          size: 12,
          text: '喵~',
        });
      }
    } else if (ev.type === 'toy_hit') {
      // GEM-10：鱼扑中逗猫棒羽毛时，在羽毛处溅起小水花与涟漪圈
      const tx = Number.isFinite(ev.toyX) ? ev.toyX : x;
      const ty = Number.isFinite(ev.toyY) ? ev.toyY : y;
      pushFx({ kind: 'bubble_ring', x: tx, y: ty, vx: 0, vy: 0, life: 0, maxLife: 0.65, size: 7 });
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI + (i / 4) * Math.PI;
        pushFx({
          kind: 'purr_bubble',
          x: tx,
          y: ty,
          vx: Math.cos(ang) * (24 + (i % 2) * 14),
          vy: Math.sin(ang) * 26 - 12,
          life: 0,
          maxLife: 0.55 + (i % 2) * 0.15,
          size: 2.5 + (i % 2),
        });
      }
      pushFx({ kind: 'sparkle', x: tx, y: ty - 8, vx: 0, vy: -14, life: 0, maxLife: 0.6, size: 5.5 });
    } else if (ev.type === 'food_contest') {
      pushFx({ kind: 'sparkle', x, y: y - 14, vx: 0, vy: -14, life: 0, maxLife: 0.6, size: 4.5 });
    } else if (ev.type === 'interaction' && ev.interaction === 'gaze') {
      pushFx({ kind: 'heart', x, y: y - 24, vx: 0, vy: -12, life: 0, maxLife: 1.0, size: 4.5 });
    }
  }

  /**
   * GEM-10：绘制生态缸逗猫棒的绳子与飘动彩羽（缓入缓出，拖动时顺势摆动）
   * @param {{ x: number, y: number } | null} toy
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  drawAquariumToy(toy, dt, time, w, h) {
    const tv = this.toyVisual;
    const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));
    const targetAlpha = toy ? (Number.isFinite(toy.alpha) ? toy.alpha : 1) : 0;
    const kAlpha = 1 - Math.exp(-safeDt * 12);
    tv.alpha += (targetAlpha - tv.alpha) * kAlpha;
    if (toy) {
      const kPos = tv.alpha < 0.08 ? 1 : 1 - Math.exp(-safeDt * 22);
      tv.prevX = tv.x;
      tv.x += (toy.x - tv.x) * kPos;
      tv.y += (toy.y - tv.y) * kPos;
      const vx = (tv.x - tv.prevX) / Math.max(0.016, safeDt);
      const targetSway = Math.max(-0.55, Math.min(0.55, -vx * 0.0022)) + Math.sin(time * 5.2) * 0.14;
      tv.sway += (targetSway - tv.sway) * (1 - Math.exp(-safeDt * 10));
    }
    if (tv.alpha < 0.02) return;

    const { ctx } = this;
    const anchorX = Math.min(w - 18, tv.x + 52);
    const anchorY = Math.max(46, Math.min(tv.y - 78, h * 0.25));
    const ctrlX = (anchorX + tv.x) * 0.5 + tv.sway * 22;
    const ctrlY = (anchorY + tv.y) * 0.5 + 16;

    ctx.save();
    ctx.globalAlpha = tv.alpha;
    // 柔软的逗猫绳
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tv.x, tv.y);
    ctx.stroke();

    // 绳端小金铃 + 三片彩羽
    ctx.translate(tv.x, tv.y);
    ctx.rotate(tv.sway);
    const feathers = [
      { ang: -0.32, color: '#f6a6b7', len: 15, wid: 5.2 },
      { ang: 0.28, color: '#a8dadc', len: 14, wid: 4.8 },
      { ang: 0.0, color: '#ffd166', len: 17, wid: 5.5 },
    ];
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    for (const f of feathers) {
      ctx.save();
      ctx.rotate(f.ang);
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.ellipse(0, f.len * 0.55, f.wid, f.len * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // 小金铃
    ctx.fillStyle = '#f4c95d';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
