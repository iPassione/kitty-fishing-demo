// @ts-check
/**
 * 30 种猫猫鱼立绘的脸部锚点数据（GEM-07）。
 * 坐标系：立绘归一化坐标 [0, 1] × [0, 1]，默认头朝右；
 * - mouth: { x, y } 嘴部中心（喂食张嘴位置）
 * - eyes: Array<{ x, y, r }> 可见眼睛中心与半径（r 为相对画布宽度的比例）
 * - cheek: { x, y } 脸颊腮红中心（被撸时的腮红位置）
 * 全部 30 种鱼均逐张对照 assets/catfish/<id>.png 标定。
 */
import { createOffscreenCanvas } from './catfishDraw.js';

/**
 * @typedef {{ x: number, y: number }} AnchorPoint
 * @typedef {{ x: number, y: number, r: number }} EyeAnchor
 * @typedef {{ mouth: AnchorPoint, eyes: EyeAnchor[], cheek: AnchorPoint }} FishFaceAnchor
 */

/** @type {FishFaceAnchor} */
export const DEFAULT_FISH_FACE_ANCHOR = {
  mouth: { x: 0.86, y: 0.48 },
  eyes: [{ x: 0.78, y: 0.43, r: 0.028 }],
  cheek: { x: 0.75, y: 0.50 },
};

/** @type {Record<string, FishFaceAnchor>} */
export const FISH_FACE_ANCHORS = {
  orange_goldfish: {
    mouth: { x: 0.838, y: 0.456 },
    eyes: [
      { x: 0.748, y: 0.422, r: 0.022 },
      { x: 0.87, y: 0.405, r: 0.02 },
    ],
    cheek: { x: 0.748, y: 0.468 },
  },
  tuxedo_clown: {
    mouth: { x: 0.896, y: 0.504 },
    eyes: [
      { x: 0.818, y: 0.464, r: 0.032 },
      { x: 0.914, y: 0.448, r: 0.024 },
    ],
    cheek: { x: 0.8, y: 0.52 },
  },
  tabby_carp: {
    mouth: { x: 0.91, y: 0.51 },
    eyes: [
      { x: 0.83, y: 0.46, r: 0.032 },
      { x: 0.93, y: 0.44, r: 0.022 },
    ],
    cheek: { x: 0.8, y: 0.53 },
  },
  calico_koi: {
    mouth: { x: 0.93, y: 0.46 },
    eyes: [
      { x: 0.85, y: 0.42, r: 0.024 },
      { x: 0.93, y: 0.4, r: 0.018 },
    ],
    cheek: { x: 0.82, y: 0.48 },
  },
  sphynx_puffer: {
    mouth: { x: 0.865, y: 0.424 },
    eyes: [
      { x: 0.758, y: 0.354, r: 0.044 },
      { x: 0.846, y: 0.332, r: 0.024 },
    ],
    cheek: { x: 0.728, y: 0.418 },
  },
  siamese_eel: {
    mouth: { x: 0.875, y: 0.54 },
    eyes: [
      { x: 0.8, y: 0.495, r: 0.032 },
      { x: 0.89, y: 0.48, r: 0.024 },
    ],
    cheek: { x: 0.77, y: 0.555 },
  },
  ragdoll_jelly: {
    mouth: { x: 0.64, y: 0.305 },
    eyes: [
      { x: 0.555, y: 0.245, r: 0.036 },
      { x: 0.665, y: 0.238, r: 0.028 },
    ],
    cheek: { x: 0.525, y: 0.31 },
  },
  blackcat_lantern: {
    mouth: { x: 0.764, y: 0.506 },
    eyes: [
      { x: 0.672, y: 0.466, r: 0.042 },
      { x: 0.794, y: 0.448, r: 0.032 },
    ],
    cheek: { x: 0.656, y: 0.524 },
  },
  bluecat_trout: {
    mouth: { x: 0.865, y: 0.535 },
    eyes: [
      { x: 0.785, y: 0.47, r: 0.038 },
      { x: 0.895, y: 0.46, r: 0.028 },
    ],
    cheek: { x: 0.76, y: 0.55 },
  },
  mainecoon_catfish: {
    mouth: { x: 0.9, y: 0.53 },
    eyes: [
      { x: 0.836, y: 0.482, r: 0.026 },
      { x: 0.908, y: 0.474, r: 0.018 },
    ],
    cheek: { x: 0.816, y: 0.52 },
  },
  persian_angelfish: {
    mouth: { x: 0.91, y: 0.42 },
    eyes: [
      { x: 0.83, y: 0.38, r: 0.03 },
      { x: 0.92, y: 0.37, r: 0.02 },
    ],
    cheek: { x: 0.8, y: 0.45 },
  },
  fold_moonfish: {
    mouth: { x: 0.94, y: 0.46 },
    eyes: [{ x: 0.87, y: 0.41, r: 0.03 }],
    cheek: { x: 0.84, y: 0.49 },
  },
  abyssinian_comet: {
    mouth: { x: 0.93, y: 0.44 },
    eyes: [{ x: 0.88, y: 0.39, r: 0.025 }],
    cheek: { x: 0.85, y: 0.45 },
  },
  silver_star_whale: {
    mouth: { x: 0.94, y: 0.49 },
    eyes: [{ x: 0.87, y: 0.44, r: 0.028 }],
    cheek: { x: 0.84, y: 0.51 },
  },
  frog_raincoat_cat: {
    mouth: { x: 0.94, y: 0.48 },
    eyes: [{ x: 0.88, y: 0.43, r: 0.028 }],
    cheek: { x: 0.84, y: 0.5 },
  },
  sunflower_ginger: {
    mouth: { x: 0.94, y: 0.46 },
    eyes: [{ x: 0.88, y: 0.41, r: 0.028 }],
    cheek: { x: 0.85, y: 0.48 },
  },
  milktea_sunset_carp: {
    mouth: { x: 0.942, y: 0.474 },
    eyes: [
      { x: 0.878, y: 0.432, r: 0.03 },
      { x: 0.938, y: 0.418, r: 0.018 },
    ],
    cheek: { x: 0.878, y: 0.476 },
  },
  nebula_bombay: {
    mouth: { x: 0.942, y: 0.494 },
    eyes: [
      { x: 0.888, y: 0.44, r: 0.028 },
      { x: 0.945, y: 0.432, r: 0.016 },
    ],
    cheek: { x: 0.865, y: 0.484 },
  },
  tabby_loach: {
    mouth: { x: 0.9, y: 0.52 },
    eyes: [
      { x: 0.81, y: 0.48, r: 0.026 },
      { x: 0.92, y: 0.47, r: 0.02 },
    ],
    cheek: { x: 0.8, y: 0.54 },
  },
  silver_minnow: {
    mouth: { x: 0.85, y: 0.54 },
    eyes: [
      { x: 0.76, y: 0.49, r: 0.03 },
      { x: 0.9, y: 0.48, r: 0.025 },
    ],
    cheek: { x: 0.74, y: 0.55 },
  },
  mandarin_tabby: {
    mouth: { x: 0.87, y: 0.55 },
    eyes: [
      { x: 0.78, y: 0.49, r: 0.032 },
      { x: 0.89, y: 0.48, r: 0.024 },
    ],
    cheek: { x: 0.76, y: 0.56 },
  },
  british_pomfret: {
    mouth: { x: 0.86, y: 0.47 },
    eyes: [
      { x: 0.76, y: 0.42, r: 0.028 },
      { x: 0.88, y: 0.42, r: 0.024 },
    ],
    cheek: { x: 0.74, y: 0.49 },
  },
  chinchilla_butterfly: {
    mouth: { x: 0.88, y: 0.42 },
    eyes: [
      { x: 0.81, y: 0.38, r: 0.028 },
      { x: 0.9, y: 0.37, r: 0.02 },
    ],
    cheek: { x: 0.79, y: 0.45 },
  },
  devon_seahorse: {
    mouth: { x: 0.7, y: 0.28 },
    eyes: [
      { x: 0.63, y: 0.24, r: 0.026 },
      { x: 0.71, y: 0.23, r: 0.018 },
    ],
    cheek: { x: 0.61, y: 0.3 },
  },
  forest_pike: {
    mouth: { x: 0.92, y: 0.48 },
    eyes: [
      { x: 0.86, y: 0.42, r: 0.026 },
      { x: 0.94, y: 0.42, r: 0.018 },
    ],
    cheek: { x: 0.83, y: 0.49 },
  },
  bengal_catfish: {
    mouth: { x: 0.91, y: 0.51 },
    eyes: [{ x: 0.79, y: 0.44, r: 0.026 }],
    cheek: { x: 0.77, y: 0.5 },
  },
  chinchilla_sturgeon: {
    mouth: { x: 0.92, y: 0.49 },
    eyes: [{ x: 0.85, y: 0.43, r: 0.026 }],
    cheek: { x: 0.82, y: 0.5 },
  },
  van_arowana: {
    mouth: { x: 0.89, y: 0.46 },
    eyes: [{ x: 0.82, y: 0.41, r: 0.024 }],
    cheek: { x: 0.8, y: 0.47 },
  },
  ninelives_dragon: {
    mouth: { x: 0.93, y: 0.41 },
    eyes: [
      { x: 0.85, y: 0.37, r: 0.026 },
      { x: 0.93, y: 0.36, r: 0.018 },
    ],
    cheek: { x: 0.82, y: 0.43 },
  },
  aurora_leopard_ray: {
    mouth: { x: 0.89, y: 0.46 },
    eyes: [
      { x: 0.83, y: 0.41, r: 0.024 },
      { x: 0.89, y: 0.4, r: 0.018 },
    ],
    cheek: { x: 0.81, y: 0.47 },
  },
};

/** @param {string | null | undefined} speciesId @returns {FishFaceAnchor} */
export function getFishFaceAnchor(speciesId) {
  if (speciesId && Object.prototype.hasOwnProperty.call(FISH_FACE_ANCHORS, speciesId)) {
    return FISH_FACE_ANCHORS[speciesId];
  }
  return DEFAULT_FISH_FACE_ANCHOR;
}

/**
 * 朝左游时沿立绘中轴水平镜像归一化坐标
 * @param {number} x
 * @param {number} facing
 */
export function mirrorNormalizedX(x, facing) {
  return facing < 0 ? 1 - x : x;
}

/**
 * 将归一化脸部锚点换算为以立绘中心为原点的绘制坐标（已按 facing 镜像）
 * @param {string | null | undefined} speciesId
 * @param {{ drawW?: number, drawH?: number, facing?: number }} [opts]
 */
export function resolveFishFacePoints(speciesId, opts = {}) {
  const drawW = Number.isFinite(opts.drawW) ? /** @type {number} */ (opts.drawW) : 72;
  const drawH = Number.isFinite(opts.drawH) ? /** @type {number} */ (opts.drawH) : 72;
  const facing = opts.facing !== undefined && opts.facing < 0 ? -1 : 1;
  const anchor = getFishFaceAnchor(speciesId);
  const toLocal = (pt) => ({
    x: (mirrorNormalizedX(pt.x, facing) - 0.5) * drawW,
    y: (pt.y - 0.5) * drawH,
  });
  const eyes = anchor.eyes.map((eye) => ({
    ...toLocal(eye),
    r: eye.r * drawW,
  }));
  const primaryEyeR = eyes.length > 0 ? eyes[0].r : 0.028 * drawW;
  return {
    mouth: toLocal(anchor.mouth),
    mouthR: Math.max(1.4, primaryEyeR * 0.95),
    eyes,
    cheek: toLocal(anchor.cheek),
    cheekRx: Math.max(2.4, primaryEyeR * 1.45),
    cheekRy: Math.max(1.5, primaryEyeR * 0.85),
  };
}

/** @type {Map<string, string | null>} */
const eyelidColorCache = new Map();

/**
 * 从立绘眼睛周围一圈取样鱼脸毛色（用于睡觉时画眼皮盖住睁开的眼睛），结果按 speciesId 缓存。
 * 无法读取像素（无离屏画布或画布受跨域限制）时返回 null，调用方自动退回只画 Zzz。
 * @param {string} speciesId
 * @param {HTMLImageElement | null} sprite
 * @returns {string | null}
 */
export function sampleEyelidColor(speciesId, sprite) {
  if (!speciesId || !sprite) return null;
  if (eyelidColorCache.has(speciesId)) return eyelidColorCache.get(speciesId) ?? null;

  const anchor = getFishFaceAnchor(speciesId);
  const primaryEye = anchor.eyes[0];
  if (!primaryEye) {
    eyelidColorCache.set(speciesId, null);
    return null;
  }

  const size = 96;
  const off = createOffscreenCanvas(size, size);
  if (!off) return null;
  const octx = off.getContext('2d');
  if (!octx || typeof octx.getImageData !== 'function') return null;

  try {
    octx.clearRect(0, 0, size, size);
    octx.drawImage(sprite, 0, 0, size, size);
    const imgData = octx.getImageData(0, 0, size, size).data;
    const cx = primaryEye.x * size;
    const cy = primaryEye.y * size;
    const ringR = Math.max(3, primaryEye.r * size * 1.75);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    // 在眼睛上方与后方取样（避开眼球中心和轮廓外透明像素）
    const angles = [-2.5, -2.0, -1.5, -1.0, 2.8, 3.1, 2.2];
    for (let i = 0; i < angles.length; i++) {
      const sx = Math.max(0, Math.min(size - 1, Math.round(cx + Math.cos(angles[i]) * ringR)));
      const sy = Math.max(0, Math.min(size - 1, Math.round(cy + Math.sin(angles[i]) * ringR)));
      const idx = (sy * size + sx) * 4;
      const a = imgData[idx + 3];
      if (a < 180) continue;
      rSum += imgData[idx];
      gSum += imgData[idx + 1];
      bSum += imgData[idx + 2];
      count += 1;
    }

    const color = count > 0
      ? `rgb(${Math.round(rSum / count)}, ${Math.round(gSum / count)}, ${Math.round(bSum / count)})`
      : null;
    eyelidColorCache.set(speciesId, color);
    return color;
  } catch {
    eyelidColorCache.set(speciesId, null);
    return null;
  }
}
