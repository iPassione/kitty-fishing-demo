// @ts-check
/**
 * 猫猫鱼立绘的脸部锚点数据（GEM-07）。
 * 坐标系：立绘归一化坐标 [0, 1] × [0, 1]，默认头朝右；
 * - mouth: { x, y } 嘴部中心（喂食张嘴位置）
 * - eyes: Array<{ x, y, r }> 可见眼睛中心与半径（r 为相对画布宽度的比例）
 * - cheek: { x, y } 脸颊腮红中心（被撸时的腮红位置）
 * 逐张对照 assets/catfish/<id>.png 标定。
 */
import { createOffscreenCanvas } from './catfishDraw.js?v=e72585b2';

/**
 * @typedef {{ x: number, y: number }} AnchorPoint
 * @typedef {{ x: number, y: number, r: number }} EyeAnchor
 * @typedef {{ mouth: AnchorPoint, eyes: EyeAnchor[], cheek: AnchorPoint, lidColor?: string }} FishFaceAnchor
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
  // GEM-21：云梦泽 10 种新鱼
  shorthair_cloud_crucian: {
    mouth: { x: 0.838, y: 0.548 },
    eyes: [
      { x: 0.748, y: 0.494, r: 0.036 },
      { x: 0.874, y: 0.482, r: 0.028 },
    ],
    cheek: { x: 0.728, y: 0.556 },
  },
  munchkin_bitterling: {
    mouth: { x: 0.836, y: 0.536 },
    eyes: [
      { x: 0.73, y: 0.482, r: 0.038 },
      { x: 0.864, y: 0.456, r: 0.03 },
    ],
    cheek: { x: 0.715, y: 0.546 },
  },
  russianblue_mist_perch: {
    mouth: { x: 0.858, y: 0.538 },
    eyes: [
      { x: 0.762, y: 0.47, r: 0.036 },
      { x: 0.878, y: 0.46, r: 0.026 },
    ],
    cheek: { x: 0.742, y: 0.534 },
  },
  lioncat_redfin: {
    mouth: { x: 0.84, y: 0.506 },
    eyes: [
      { x: 0.758, y: 0.454, r: 0.032 },
      { x: 0.86, y: 0.44, r: 0.024 },
    ],
    cheek: { x: 0.744, y: 0.512 },
  },
  mau_lotus_lantern: {
    mouth: { x: 0.866, y: 0.568 },
    eyes: [
      { x: 0.772, y: 0.498, r: 0.036 },
      { x: 0.882, y: 0.486, r: 0.024 },
    ],
    cheek: { x: 0.754, y: 0.562 },
  },
  laperm_whisker_fish: {
    mouth: { x: 0.81, y: 0.526 },
    eyes: [
      { x: 0.74, y: 0.474, r: 0.032 },
      { x: 0.816, y: 0.458, r: 0.022 },
    ],
    cheek: { x: 0.726, y: 0.528 },
    // 眼周有深色描边与卷毛阴影，自动取样偏灰；手动指定眼周浅奶油毛色
    lidColor: '#f2d9b8',
  },
  exotic_dragongate_carp: {
    mouth: { x: 0.862, y: 0.34 },
    eyes: [
      { x: 0.798, y: 0.312, r: 0.028 },
      { x: 0.88, y: 0.296, r: 0.022 },
    ],
    cheek: { x: 0.784, y: 0.362 },
  },
  angora_moonpalace_bream: {
    mouth: { x: 0.874, y: 0.488 },
    eyes: [
      { x: 0.802, y: 0.442, r: 0.03 },
      { x: 0.88, y: 0.432, r: 0.022 },
    ],
    cheek: { x: 0.788, y: 0.496 },
  },
  somali_wenyao: {
    mouth: { x: 0.896, y: 0.452 },
    eyes: [
      { x: 0.826, y: 0.412, r: 0.028 },
      { x: 0.896, y: 0.398, r: 0.02 },
    ],
    cheek: { x: 0.814, y: 0.464 },
    // 眼周深棕虎斑易让自动取样发黑（像戴墨镜）；手动指定暖橘金毛色
    lidColor: '#e69c52',
  },
  siberian_kun: {
    // 按 IMG-15 第二次返工定稿（#132，art_src/catfish/siberian_kun.png）重新标定
    mouth: { x: 0.902, y: 0.502 },
    eyes: [
      { x: 0.838, y: 0.474, r: 0.022 },
      { x: 0.896, y: 0.469, r: 0.014 },
    ],
    cheek: { x: 0.824, y: 0.506 },
    // 眼上方有深青蓝虎斑，手动指定眼周浅雪奶油毛色
    lidColor: '#e8ddd2',
  },
  // GPT-37 极光峡湾。鱼群与双猫只驱动一张领游猫脸。
  snowshoe_cod: {
    mouth: { x: 0.821, y: 0.509 },
    eyes: [{ x: 0.750, y: 0.461, r: 0.025 }, { x: 0.833, y: 0.461, r: 0.017 }],
    cheek: { x: 0.733, y: 0.530 },
  },
  himalayan_char: {
    mouth: { x: 0.887, y: 0.526 },
    eyes: [{ x: 0.800, y: 0.478, r: 0.025 }, { x: 0.892, y: 0.465, r: 0.017 }],
    cheek: { x: 0.779, y: 0.535 },
  },
  eurasian_herring: {
    mouth: { x: 0.758, y: 0.570 },
    eyes: [{ x: 0.717, y: 0.548, r: 0.013 }],
    cheek: { x: 0.696, y: 0.574 },
  },
  pallas_wolffish: {
    mouth: { x: 0.700, y: 0.522 },
    eyes: [{ x: 0.629, y: 0.478, r: 0.021 }, { x: 0.738, y: 0.465, r: 0.017 }],
    cheek: { x: 0.604, y: 0.517 },
  },
  curl_flounder: {
    mouth: { x: 0.771, y: 0.522 },
    eyes: [{ x: 0.717, y: 0.487, r: 0.021 }, { x: 0.771, y: 0.474, r: 0.013 }],
    cheek: { x: 0.696, y: 0.522 },
  },
  lynx_icefish: {
    mouth: { x: 0.829, y: 0.552 },
    eyes: [{ x: 0.779, y: 0.517, r: 0.013 }],
    cheek: { x: 0.750, y: 0.561 },
  },
  rex_anglerfish: {
    mouth: { x: 0.771, y: 0.522 },
    eyes: [{ x: 0.704, y: 0.487, r: 0.021 }, { x: 0.779, y: 0.474, r: 0.013 }],
    cheek: { x: 0.688, y: 0.530 },
  },
  freya_twin_salmon: {
    mouth: { x: 0.846, y: 0.561 },
    eyes: [{ x: 0.796, y: 0.526, r: 0.017 }],
    cheek: { x: 0.779, y: 0.570 },
  },
  yule_black_cat: {
    mouth: { x: 0.833, y: 0.557 },
    eyes: [{ x: 0.750, y: 0.522, r: 0.021 }, { x: 0.829, y: 0.500, r: 0.013 }],
    cheek: { x: 0.738, y: 0.565 },
  },
  narwhal_cat: {
    mouth: { x: 0.767, y: 0.548 },
    eyes: [{ x: 0.696, y: 0.491, r: 0.025 }, { x: 0.808, y: 0.496, r: 0.017 }],
    cheek: { x: 0.675, y: 0.552 },
  },
  jormungandr: {
    mouth: { x: 0.562, y: 0.196 },
    eyes: [{ x: 0.537, y: 0.139, r: 0.017 }, { x: 0.625, y: 0.165, r: 0.021 }],
    cheek: { x: 0.662, y: 0.213 },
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
 * 将手动配置的 lidColor（支持 #rgb / #rrggbb / rgb(...)）归一化为 rgb(r, g, b)，
 * 以便渲染层统一用正则计算亮度并决定眼皮闭眼描边色。
 * @param {string} raw
 * @returns {string}
 */
export function normalizeLidColor(raw) {
  const s = String(raw).trim();
  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  }
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const h = hex3[1];
    return `rgb(${parseInt(h[0] + h[0], 16)}, ${parseInt(h[1] + h[1], 16)}, ${parseInt(h[2] + h[2], 16)})`;
  }
  return s;
}

/**
 * 获取睡觉/被撸时的眼皮填充色：
 * 1. 若锚点配置了 lidColor（眼周有深色条纹或描边、自动取样不准的鱼），直接返回归一化后的手动颜色；
 * 2. 否则从立绘眼睛周围一圈取样鱼脸毛色，结果按 speciesId 缓存。
 * 无法读取像素（无离屏画布或画布受跨域限制）时返回 null，调用方自动退回只画 Zzz。
 * @param {string} speciesId
 * @param {HTMLImageElement | null} sprite
 * @returns {string | null}
 */
export function sampleEyelidColor(speciesId, sprite) {
  if (!speciesId) return null;
  const anchor = getFishFaceAnchor(speciesId);
  if (typeof anchor.lidColor === 'string' && anchor.lidColor.trim()) {
    return normalizeLidColor(anchor.lidColor);
  }
  if (!sprite) return null;
  if (eyelidColorCache.has(speciesId)) return eyelidColorCache.get(speciesId) ?? null;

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
