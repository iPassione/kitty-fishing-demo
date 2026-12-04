// @ts-check
/**
 * 遛鱼难度（M3-02）：由“鱼种 difficulty + 稀有度档案 + 逗猫竿”算出这一次遛鱼的全部参数。
 * 纯函数，不导入平台层、不碰 DOM。数值档案在 catfishData.js 的 RARITY_REEL_PROFILES 和 ROD_UPGRADES。
 *
 * 公式：
 *   有效操控 control  = clamp(竿的操控, -0.5, 0.9)；正值再乘 (1 - controlResist)，负值保留
 *   竿的舒适区加宽 zoneBonus、收线加速 reelSpeed − 1 也一样：正的部分乘 (1 - controlResist)，负的部分（Lv.1）照常生效
 *   （CLAUDE-05：“再好的竿也驯服不了传说和神话”，否则高级竿的收线速度会让传说也变得几乎必中）
 *   有效难度 effD      = difficulty × (1 - control)
 *   舒适区半宽         = clamp(zoneBase - effD × zonePerDifficulty + zoneBonus, 0.07, 0.3)
 *   收线速度（每秒）   = 0.34 × reelSpeed / (0.78 + effD × 0.14) × gainMult
 *   掉进度速度（每秒） = lossRate × (1 - control × 0.5)
 *   鱼游动难度         = effD × speedMult（交给 fishBehavior.stepFishMotion）
 *   挣扎               = 档案里的挣扎按 control 削弱：缩区幅度与加速幅度都乘以 (1 - control)
 *   星级 1~5           = clamp(round(鱼游动难度), 1, 5)
 */
import { RARITY_REEL_PROFILES } from './catfishData.js?v=677b0b85';

/**
 * @typedef {Object} ReelParams
 * @property {number} effectiveDifficulty
 * @property {number} zoneHalfWidth 平时的舒适区半宽
 * @property {number} gainRate 在舒适区内每秒涨的进度（未含节奏奖励）
 * @property {number} lossRate 离开舒适区（缓冲期之后）每秒掉的进度
 * @property {number} motionDifficulty 传给鱼移动行为的难度
 * @property {import('./catfishData.js?v=677b0b85').StruggleProfile | null} struggle 已按逗猫竿削弱后的挣扎参数
 * @property {number} stars 1~5 星
 */

/**
 * @param {{ rarity: string, difficulty: number }} species
 * @param {{ control?: number, zoneBonus?: number, reelSpeed?: number } | null | undefined} rod
 * @returns {ReelParams}
 */
export function getReelParams(species, rod) {
  const profile =
    /** @type {Record<string, import('./catfishData.js?v=677b0b85').ReelProfile>} */ (RARITY_REEL_PROFILES)[species.rarity] ||
    RARITY_REEL_PROFILES.rare;
  const rodControl = clamp(Number(rod?.control) || 0, -0.5, 0.9);
  const control = rodControl > 0 ? rodControl * (1 - profile.controlResist) : rodControl;
  const keep = 1 - profile.controlResist;
  const rawZone = Number(rod?.zoneBonus) || 0;
  const zoneBonus = rawZone > 0 ? rawZone * keep : rawZone;
  const rawSpeed = Number(rod?.reelSpeed) || 1;
  const reelSpeed = rawSpeed > 1 ? 1 + (rawSpeed - 1) * keep : rawSpeed;
  const effD = Math.max(0, Number(species.difficulty) || 0) * (1 - control);

  const zoneHalfWidth = clamp(profile.zoneBase - effD * profile.zonePerDifficulty + zoneBonus, 0.07, 0.3);
  const gainRate = ((0.34 * reelSpeed) / (0.78 + effD * 0.14)) * profile.gainMult;
  const lossRate = profile.lossRate * (1 - control * 0.5);
  const motionDifficulty = effD * profile.speedMult;

  const s = profile.struggle;
  const struggle = s
    ? {
        interval: s.interval,
        warnSeconds: s.warnSeconds,
        duration: s.duration,
        zoneScale: 1 - (1 - s.zoneScale) * (1 - control),
        speedMult: 1 + (s.speedMult - 1) * (1 - control),
      }
    : null;

  return {
    effectiveDifficulty: effD,
    zoneHalfWidth,
    gainRate,
    lossRate,
    motionDifficulty,
    struggle,
    stars: clamp(Math.round(motionDifficulty), 1, 5),
  };
}

/**
 * 只要星级时用（例如图鉴、钓起弹窗显示“难度 ★★★”）。
 * @param {{ rarity: string, difficulty: number }} species
 * @param {{ control?: number } | null | undefined} rod
 */
export function getReelDifficultyStars(species, rod) {
  return getReelParams(species, rod).stars;
}

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
