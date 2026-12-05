// @ts-check
import {
  AUTO_FISHING,
  CATFISH_SPECIES,
  FISHING_LUCK,
  MYTHIC_ENCOUNTER,
  SIZE_TIERS,
  getGoldenChance,
  getReleaseFoodReward,
  getSizeTier,
  getHugePity,
  getSpeciesForBiome,
  getWeatherWeightMult,
  getAutoFishingProfile,
} from './catfishData.js?v=e72585b2';
import { createFishingEvents } from './fishingEvents.js?v=e72585b2';
import { FJORD_ID, ICE_SLIDE_SECONDS, chillIceHole, getIceHoleIndex, getIceSpeciesMultiplier, getIceWaitMultiplier } from './iceFishing.js?v=e72585b2';
import { seasonalSpeciesMultiplier } from './seasonalEvents.js?v=e72585b2';
import { createFishMotion, stepFishMotion } from './fishBehavior.js?v=e72585b2';
import { getReelParams } from './reelDifficulty.js?v=e72585b2';

const BASE_BITE_WINDOW = 1.9;
const RARE_WEIGHT_SCALE = 2.2;
export const KITTY_IDLE = Object.freeze({ dozeSeconds: 30, wakeSeconds: 0.7 });
const AUTO_CAST = Object.freeze({ power: 0.52, castSeconds: 1.45, biteSeconds: 1.15, liftSeconds: 2.6, retractSeconds: 0.28 });

/**
 * @param {import('./catfishData.js?v=e72585b2').CatfishSpecies} species
 * @param {number} rareBonus
 * @param {number} legendaryBonus
 * @param {number} weatherMult
 */
export function getFishLuckMultiplier(species, rareBonus, legendaryBonus, weatherMult = 1) {
  if (species.rarity === 'common') return weatherMult;
  // 天气偏好不进运气上限，最后单独乘（CLAUDE-05 验收补丁）。原来把天气折算成稀有加成一起封顶，
  // 运气越好天气越没用：叠满时偏好天气只剩 ×1.02，“趁天气钓”的委托和图鉴里的偏好天气都失去意义。
  const rareMult = 1 + Math.min(FISHING_LUCK.rareCap, rareBonus) * RARE_WEIGHT_SCALE;
  const mult = rareMult * weatherMult;
  return species.rarity === 'legendary' ? mult * (1 + legendaryBonus) : mult;
}

/**
 * M3-01 手感参数。集中放在这里方便调；改动后请跑 tests/fishBehavior.test.mjs 与 tests/m3GameplayAndFeel.test.mjs。
 */
export const FEEL = Object.freeze({
  /** 蓄力条：相位 u 每秒走多少（0→1 为一次单程）。功率按 easeInOutSine(u) 映射，两端慢、中间快。 */
  chargeSweepRate: 1.0,
  /** 遛鱼：按住上升 / 松手下落的加速度，与 M1 相同 */
  holdAccel: 2.8,
  releaseAccel: -2.2,
  /** 常规阻尼：每秒速度保留比例，与 M1 相同 */
  damping: 0.18,
  /** 变向反打：输入方向与当前速度相反时，加速度乘以这个倍数（松手立刻往回拉，减少变向漂移） */
  reverseAccelMult: 2,
  /** 离开舒适区后的缓冲秒数：这段时间内进度不涨也不掉 */
  graceSeconds: 0.12,
  /** 稳定在绿区的节奏奖励：连续在区内每秒 +rampPerSec，最多 +maxBonus（1 秒后达到 +5%） */
  streakRampPerSec: 0.05,
  streakMaxBonus: 0.05,
  /** 鱼竿弹簧：刚度与阻尼比（阻尼比 < 1 会有一点回弹） */
  rodStiffness: 140,
  rodDampingRatio: 0.55,
  /** 抛竿瞬间给鱼竿的前甩速度 */
  castFlick: 12,
  /** 脱钩瞬间鱼线一松，竿子往回弹的速度 */
  escapeSnap: -4,
  /** 鱼线绷紧度的跟随速率（每秒） */
  lineFollowRate: 10,
});

/**
 * CLAUDE-01 抛竿距离手感。接口约定见 docs/design/CAST_FEEL.md。
 * 蓄力功率 chargePower（0.08~1，来回扫）→ 落点远近 castDistance（0~1，越大越远）：
 *   - 功率 ≤ goldenMax：距离从 minDistance 线性涨到 1；金色区（goldenMin~goldenMax）就是最远的那一段。
 *   - goldenMax ~ overshootStart：最远，但不算金色。
 *   - 超过 overshootStart：“用力过猛”，落点反而变近（功率 1 时只有 overshootDistanceAtMax），
 *     鱼线还会打个结，落水后要多等 tangleSeconds 秒才开始有鱼来。
 * 距离对玩法的影响（线性插值，近 → 远）：等鱼时间 × waitMult、稀有加成 + rareBonus、飞行时长 flightTime、弧高 apex。
 * 数值经 tools/sim/economySim.mjs 30 天模拟确认，主线节奏与改动前相差在 ±2 天以内；改动后请重跑。
 */
export const CAST_FEEL = Object.freeze({
  goldenMin: 0.72,
  goldenMax: 0.9,
  minDistance: 0.12,
  overshootStart: 0.94,
  overshootDistanceAtMax: 0.6,
  tangleSeconds: 0.9,
  flightTimeNear: 0.32,
  flightTimeFar: 0.62,
  apexNear: 0.35,
  apexFar: 1,
  waitMultNear: 0.7,
  waitMultFar: 1.15,
  rareBonusNear: -0.06,
  rareBonusFar: 0.03,
  /** bobberDepth（兼容字段）= lerp(depthNear, depthFar, castDistance)，范围落在旧渲染层能画的 0.35~0.82 之内 */
  depthNear: 0.45,
  depthFar: 0.8,
});

/**
 * @typedef {Object} CastProfile
 * @property {number} distance 落点远近 0~1
 * @property {boolean} golden 是否金色抛竿
 * @property {boolean} overshoot 是否用力过猛（落点变近、鱼线打结）
 * @property {number} flightTime 飞行秒数
 * @property {number} apex 弧线相对高度 0~1
 * @property {number} waitMult 等鱼时间倍率
 * @property {number} rareBonus 稀有加成（加到 rareBoost 上，可为负）
 * @property {number} tangleSeconds 打结额外等待秒数
 * @property {number} depth 兼容字段 bobberDepth 的值
 */

/**
 * 由蓄力功率算出这一竿的全部抛竿参数（纯函数）。
 * @param {number} chargePower
 * @returns {CastProfile}
 */
export function getCastProfile(chargePower) {
  const C = CAST_FEEL;
  const p = Math.min(1, Math.max(0, Number(chargePower) || 0));
  const golden = p >= C.goldenMin && p <= C.goldenMax;
  const overshoot = p > C.overshootStart;
  let distance;
  if (p <= C.goldenMax) {
    distance = lerp(C.minDistance, 1, Math.max(0, p - 0.08) / (C.goldenMax - 0.08));
  } else if (!overshoot) {
    distance = 1;
  } else {
    distance = lerp(1, C.overshootDistanceAtMax, (p - C.overshootStart) / (1 - C.overshootStart));
  }
  distance = Math.min(1, Math.max(0, distance));
  return {
    distance,
    golden,
    overshoot,
    flightTime: lerp(C.flightTimeNear, C.flightTimeFar, distance),
    apex: lerp(C.apexNear, C.apexFar, distance),
    waitMult: lerp(C.waitMultNear, C.waitMultFar, distance),
    rareBonus: lerp(C.rareBonusNear, C.rareBonusFar, distance),
    tangleSeconds: overshoot ? C.tangleSeconds : 0,
    depth: lerp(C.depthNear, C.depthFar, distance),
  };
}

/**
 * 手感事件（CLAUDE-01）。渲染层 / 音效层每帧调用 engine.drainFeelEvents() 取走，用来挂动作、镜头和音效。
 * 每条事件形如 { type, time, ...data }，time 是 engine.time。
 *   charge_start                                   开始蓄力
 *   cast_release   { power, distance, golden, overshoot, flightTime }  出手
 *   splash         { distance, golden }             浮漂落水（landedAt 同一刻）
 *   line_tangle    { seconds }                      用力过猛，鱼线打结（紧跟 splash）
 *   nibble                                          浮漂轻动（试探）
 *   bite           { window }                       咬钩，开始计提竿窗口
 *   hook           { perfect }                      提竿成功，进入遛鱼
 *   perfect_hook                                    完美提竿（紧跟 hook）
 *   struggle_warn  { lead }                         挣扎预警开始，lead 秒后挣扎
 *   struggle_start { duration }                     挣扎开始
 *   struggle_end                                    挣扎结束
 *   zone_exit / zone_enter                          浮标离开 / 回到舒适区
 *   catch          { speciesId, golden }            钓起
 *   escape         { from: 'biting' | 'reeling' }   脱钩
 *   rescue                                          看广告救回
 * 没人取的时候队列最多保留 FEEL_EVENT_QUEUE_MAX 条（丢最早的），不会无限增长。
 */
export const FEEL_EVENT_TYPES = Object.freeze([
  'charge_start',
  'cast_release',
  'splash',
  'line_tangle',
  'nibble',
  'bite',
  'hook',
  'perfect_hook',
  'struggle_warn',
  'struggle_start',
  'struggle_end',
  'zone_exit',
  'zone_enter',
  'catch',
  'escape',
  'rescue',
]);
export const FEEL_EVENT_QUEUE_MAX = 64;

/** @param {number} a @param {number} b @param {number} t */
function lerp(a, b, t) {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

/** @param {number} t 0~1 */
const easeOutCubic = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const AUTO_CAST_PROFILE = getCastProfile(AUTO_CAST.power);

/**
 * 垂钓核心状态机（零 DOM 依赖，直接复用至微信/抖音小游戏）
 * 状态流转：idle -> charging -> casting -> waiting -> biting -> reeling -> caught / escaped -> idle
 */
export class FishingEngine {
  /**
   * @param {import('./gameState.js?v=e72585b2').GameState} gameState
   * @param {{ playSfx?: (type: string) => void, vibrateShort?: () => void }} [platform]
   *   不传时使用默认平台端口；只提供其中一个方法也可以，缺的那个视为静默。
   */
  constructor(gameState, platform = {}, eventRng) {
    this.gameState = gameState;
    this.platform = platform;
    /** @type {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} */
    this.phase = 'idle';
    this.time = 0;
    this.resetAutoFishing();
    // Standalone simulations use the unchanged fishing loop unless an event clock is driven.
    this.fishingEvents = createFishingEvents({
      rng: eventRng,
      announce: (message) => this.showFeedback(message),
      onEvent: (id) => {
        if (gameState.applyQuestEvent?.({ type: 'fishing_event', id })) gameState.save();
        this.emitFeel('fishing_event', { id });
      },
    });
    this.eventsOnline = false;
    this.castFinished = true;
    this.castWish = false;
    this.castEventRareBonus = 0;

    // 甩竿蓄力
    this.chargePower = 0;
    this.chargeDir = 1;
    /** 蓄力相位 0~1（M3-01）；chargePower 由它经缓动曲线得出 */
    this.chargeU = 0;
    this.isGoldenCast = false;

    // 抛竿动画
    this.castProgress = 0;
    /** 抛竿轨迹的缓动进度 0~1（easeOutCubic(castProgress)），供渲染层画更自然的抛物线（M3-01） */
    this.castEase = 0;
    /** 兼容字段：离镜头的远近，和 castDistance 同向（越大越远），范围约 0.45~0.8（CLAUDE-01 起含义反转） */
    this.bobberDepth = 0.65;
    /** CLAUDE-01 抛竿距离：出手时确定，到下一次出手前保持不变（等鱼、遛鱼时渲染层仍可读） */
    this.castDistance = 0.6;
    this.castFlightTime = 0.5;
    this.castApex = 0.6;
    /** 落水时刻（engine.time），没落过水为 -1 */
    this.landedAt = -1;
    /** 这一竿是否用力过猛（落点变近、鱼线打结） */
    this.castOvershoot = false;
    /** 这一竿的等鱼时间倍率与稀有加成（由 castDistance 决定） */
    this.castWaitMult = 1;
    this.castRareBonus = 0;

    // 等待与试探咬钩
    this.waitTimer = 0;
    this.nibblesLeft = 0;
    this.nibblePulse = 0;

    // 咬钩窗口
    this.biteTimer = 0;
    this.biteWindow = BASE_BITE_WINDOW;

    // 本竿出手时锁定的海域与鱼饵（M2-02），出手后切换海域或鱼饵不影响这一竿
    /** @type {string | null} */
    this.castBiomeId = null;
    /** 本地网页调试稀有度筛选；只作用于手动钓鱼，且在每竿出手时锁定 */
    /** @type {import('./catfishData.js?v=e72585b2').Rarity | null} */
    this.debugRarityFilter = null;
    /** @type {import('./catfishData.js?v=e72585b2').Rarity | null} */
    this.castDebugRarityFilter = null;
    /** 仅本机网页调试可开；只降低神话鱼遛鱼难度，不改鱼种数据 */
    this.debugMythicAssist = false;
    /** @type {import('./catfishData.js?v=e72585b2').Bait | null} */
    this.castBait = null;
    /** 本竿出手时的天气（M2-04）；gameState 不提供天气时为 null，不影响抽鱼 */
    /** @type {string | null} */
    this.castWeatherId = null;
    this.castSeasonalEvent = null;
    this.iceHoles = [];
    this.castIceHole = null;
    this.iceSlideProgress = 0;

    // 遛鱼博弈
    this.isHolding = false;
    this.reelProgress = 0.25; // 0 ~ 1
    this.tensionPos = 0.5;    // 玩家浮标位置 0 ~ 1
    this.tensionVel = 0;
    this.targetPos = 0.5;     // 喵鱼舒适区中心 0 ~ 1
    this.targetGoal = 0.5;
    this.targetTimer = 0;
    this.zoneHalfWidth = 0.16;
    this.inZone = true;
    /**
     * 本次遛鱼的难度参数（M3-02，见 reelDifficulty.js）
     * @type {import('./reelDifficulty.js?v=e72585b2').ReelParams | null}
     */
    this.reelParams = null;
    /** 不挣扎时的舒适区半宽；zoneHalfWidth 是挣扎缩小后的实时值，渲染层直接画它 */
    this.zoneBaseHalfWidth = 0.16;
    /** 挣扎（M3-02，仅珍稀与传说）：距下次挣扎的秒数、本次挣扎剩余秒数、平滑后的挣扎强度 0~1、是否在预警、本次遛鱼挣扎次数 */
    this.struggleTimer = 0;
    this.struggleRemaining = 0;
    this.struggleLevel = 0;
    this.struggleWarning = false;
    this.struggleCount = 0;
    /** 上一次脱逃发生在哪个阶段（M3-05）：遛鱼中脱钩的鱼可以看广告救回来，没提竿错过的不行 */
    /** @type {'biting' | 'reeling' | null} */
    this.escapedFrom = null;
    /** 连续离开舒适区的秒数；不超过 FEEL.graceSeconds 时不扣进度（M3-01） */
    this.outOfZoneTime = 0;
    /** 连续待在舒适区的秒数，用于节奏奖励（M3-01） */
    this.zoneStreak = 0;

    // M3-01 持续物理状态，供渲染层读取，每帧都会更新
    /** 鱼竿弯曲 -1~1：负值是蓄力时往后拉，正值是往水面方向弯（受力） */
    this.rodBend = 0;
    this.rodBendVel = 0;
    /** 鱼线绷紧度 0~1 */
    this.lineTension = 0;
    /**
     * CLAUDE-01 遛鱼拉力，供小猫跟着晃（只读，平滑过）。
     * pullDir -1~1：鱼往哪边拉。取自舒适区的移动方向，正值 = 舒适区往 1 那头（张力条上方）跑；屏幕上对应哪边由渲染层定。
     * pullForce 0~1：拉力大小。挣扎、离开舒适区、舒适区跑得快时更大；咬钩瞬间也会猛拽一下。
     */
    this.pullDir = 0;
    this.pullForce = 0;
    /** @type {number | null} */
    this._pullPrevTarget = null;
    /** @type {Array<{ type: string, time: number, [key: string]: unknown }>} */
    this.feelEvents = [];
    /** 喵鱼舒适区的移动行为状态，见 fishBehavior.js；targetPos / targetGoal / targetTimer 由它同步 */
    /** @type {import('./fishBehavior.js?v=e72585b2').FishMotion | null} */
    this.fishMotion = null;

    /** @type {import('./catfishData.js?v=e72585b2').CatfishSpecies | null} */
    this.activeSpecies = null;
    this.caughtResult = null;
    this.feedbackText = '';
    this.feedbackTimer = 0;

    // 粒子与涟漪
    /** @type {Array<{x: number, y: number, r: number, maxR: number, alpha: number, color: string}>} */
    this.ripples = [];
    /** @type {Array<{x: number, y: number, vx: number, vy: number, life: number, color: string, size: number}>} */
    this.particles = [];
  }

  /** @param {string} type */
  sfx(type) {
    this.platform.playSfx?.(type);
  }

  vibrate() {
    this.platform.vibrateShort?.();
  }

  /**
   * 记一条手感事件（见 FEEL_EVENT_TYPES）
   * @param {string} type @param {Record<string, unknown>} [data]
   */
  emitFeel(type, data) {
    this.feelEvents.push({ type, time: this.time, ...(data || {}) });
    if (this.feelEvents.length > FEEL_EVENT_QUEUE_MAX) this.feelEvents.splice(0, this.feelEvents.length - FEEL_EVENT_QUEUE_MAX);
  }

  /** 取走并清空积攒的手感事件，按发生顺序 */
  drainFeelEvents() {
    const out = this.feelEvents;
    this.feelEvents = [];
    return out;
  }

  /** @param {string} text */
  showFeedback(text) {
    this.feedbackText = text;
    this.feedbackTimer = 1.4;
  }

  /** @param {number} x @param {number} y @param {string} color */
  spawnRipple(x, y, color = 'rgba(255,255,255,0.75)') {
    this.ripples.push({ x, y, r: 4, maxR: 48, alpha: 0.9, color });
  }

  /** @param {number} x @param {number} y @param {number} count @param {string} color */
  spawnSplash(x, y, count = 10, color = '#ffffff') {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 45 + Math.random() * 95;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: 0.45 + Math.random() * 0.35,
        color,
        size: 2.5 + Math.random() * 3,
      });
    }
  }

  onPointerDown() {
    this.resetAutoFishing();
    this.isHolding = true;
    if (this.phase === 'idle') {
      this.phase = 'charging';
      this.chargeU = 0;
      this.chargePower = 0.08;
      this.chargeDir = 1;
      this.emitFeel('charge_start');
      return;
    }
    if (this.phase === 'biting') {
      const fast = this.biteTimer < 0.75;
      this.startReeling(fast);
      return;
    }
  }

  onPointerUp() {
    this.resetAutoFishing();
    this.isHolding = false;
    if (this.phase === 'charging') {
      this.launchCast();
    }
  }

  updateFishingEvents(dt, context) {
    this.eventsOnline = context.online;
    this.fishingEvents.update(dt, context);
  }

  finishCastEventRoll() {
    if (this.castFinished) return;
    this.castFinished = true;
    if (this.eventsOnline) this.fishingEvents.finishCast();
  }

  launchCast() {
    this.castFinished = false;
    this.castWish = this.eventsOnline && this.fishingEvents.takeWish();
    this.castEventRareBonus = this.eventsOnline ? this.fishingEvents.rareBonus() : 0;
    this.phase = 'casting';
    this.castProgress = 0;
    this.castEase = 0;
    const cast = getCastProfile(this.chargePower);
    // 前甩力度随距离略增，远竿甩得更狠
    this.rodBendVel += FEEL.castFlick * (0.8 + 0.4 * cast.distance);
    this.isGoldenCast = cast.golden;
    this.castDistance = cast.distance;
    this.castFlightTime = cast.flightTime;
    this.castApex = cast.apex;
    this.castOvershoot = cast.overshoot;
    this.castWaitMult = cast.waitMult;
    this.castRareBonus = cast.rareBonus;
    this.bobberDepth = cast.depth;
    // 出手即锁定海域并扣除 1 个消耗型鱼饵（不论之后是否钓起）
    const gs = /** @type {any} */ (this.gameState);
    this.castBiomeId = typeof gs.currentBiomeId === 'string' ? gs.currentBiomeId : null;
    this.castDebugRarityFilter = this.debugRarityFilter;
    this.castIceHole = this.castBiomeId === FJORD_ID ? getIceHoleIndex(cast.distance) : null;
    this.iceSlideProgress = 0;
    this.castBait = typeof gs.consumeBaitForCast === 'function' ? gs.consumeBaitForCast() : null;
    this.castWeatherId = typeof gs.getCurrentWeather === 'function' ? gs.getCurrentWeather()?.id ?? null : null;
    this.castSeasonalEvent = gs.getSeasonalEvent?.() || null;
    this.sfx('cast');
    this.emitFeel('cast_release', {
      power: this.chargePower,
      distance: cast.distance,
      golden: cast.golden,
      overshoot: cast.overshoot,
      flightTime: cast.flightTime,
    });
    if (this.isGoldenCast) {
      this.showFeedback('✨ 完美抛竿！稀有概率 UP');
    } else if (cast.overshoot) {
      this.showFeedback('用力过猛，鱼线打了个结……');
    }
  }

  /**
   * 本竿可钓的喵鱼池：先按出手时的海域筛选，再应用本竿锁定的本地调试等级。
   * @returns {import('./catfishData.js?v=e72585b2').CatfishSpecies[]}
   */
  getCastPool() {
    const pool = this.castBiomeId ? getSpeciesForBiome(this.castBiomeId) : CATFISH_SPECIES;
    const biomePool = pool.length ? pool : CATFISH_SPECIES;
    return this.castDebugRarityFilter
      ? biomePool.filter((species) => species.rarity === this.castDebugRarityFilter)
      : biomePool;
  }

  /** @param {import('./catfishData.js?v=e72585b2').Rarity | null} rarity */
  setDebugRarityFilter(rarity) {
    if (rarity === null) {
      this.debugRarityFilter = null;
      return true;
    }
    const currentBiomeId = this.gameState.currentBiomeId;
    const currentPool = currentBiomeId ? getSpeciesForBiome(currentBiomeId) : CATFISH_SPECIES;
    const availablePool = currentPool.length ? currentPool : CATFISH_SPECIES;
    if (!availablePool.some((species) => species.rarity === rarity)) return false;
    this.debugRarityFilter = rarity;
    return true;
  }

  /** @param {boolean} enabled */
  setDebugMythicAssist(enabled) {
    this.debugMythicAssist = Boolean(enabled);
    return this.debugMythicAssist;
  }

  /** @param {{ rarity: string, difficulty: number }} species @param {any} rod */
  getDebugReelParams(species, rod) {
    const params = getReelParams(species, rod);
    if (!this.debugMythicAssist || species.rarity !== 'mythic') return params;
    const struggle = params.struggle && {
      ...params.struggle,
      interval: params.struggle.interval.map((seconds) => seconds * 1.4),
      warnSeconds: params.struggle.warnSeconds + 0.3,
      duration: params.struggle.duration * 0.65,
      zoneScale: 1 - (1 - params.struggle.zoneScale) * 0.5,
      speedMult: 1 + (params.struggle.speedMult - 1) * 0.5,
    };
    return {
      ...params,
      effectiveDifficulty: params.effectiveDifficulty * 0.5,
      zoneHalfWidth: Math.min(0.3, params.zoneHalfWidth + 0.08),
      gainRate: params.gainRate * 1.5,
      lossRate: params.lossRate * 0.5,
      motionDifficulty: params.motionDifficulty * 0.5,
      struggle,
    };
  }

  pickCatfish() {
    const rareBoost =
      this.gameState.getRareChanceBonus() +
      (this.isGoldenCast ? 0.18 : 0) +
      (this.castBait?.rareBonus || 0) +
      (Number(this.castRareBonus) || 0) + this.castEventRareBonus;
    const legendaryBonus = this.gameState.getLegendaryChanceBonus?.() || 0;
    const all = this.getCastPool();
    const uncommon = this.castWish ? all.filter((species) => species.rarity !== 'common') : [];
    const pool = uncommon.length ? uncommon : all;
    const gs = /** @type {any} */ (this.gameState);
    // CLAUDE-03 神话鱼初遇：还没发现的神话鱼越钓越容易遇见
    const encounterMult = 1 + Math.max(0, Number(gs.totalCaught) || 0) / MYTHIC_ENCOUNTER.rampCatches;
    const weighted = pool.map((sp) => {
      let w = sp.weight * getIceSpeciesMultiplier(this.castIceHole, sp.rarity) * seasonalSpeciesMultiplier(this.castSeasonalEvent, this.castBiomeId, sp.id) *
        getFishLuckMultiplier(sp, rareBoost, legendaryBonus, getWeatherWeightMult(sp, this.castWeatherId));
      if (sp.rarity === 'mythic' && !gs.encyclopedia?.[sp.id]) w *= encounterMult;
      return { sp, w };
    });
    const total = weighted.reduce((sum, item) => sum + item.w, 0);
    let roll = Math.random() * total;
    for (const item of weighted) {
      roll -= item.w;
      if (roll <= 0) return item.sp;
    }
    return pool[pool.length - 1];
  }

  /** @param {boolean} isPerfect */
  startReeling(isPerfect) {
    this.phase = 'reeling';
    const override = this.nextCatchOverride;
    this.activeCatchOverride = override && (!this.castDebugRarityFilter || this.getCastPool().includes(override.species))
      ? override
      : null;
    this.nextCatchOverride = null;
    this.activeSpecies = this.activeCatchOverride?.species ?? this.pickCatfish();
    const rod = this.gameState.getCurrentRod();
    this.reelProgress = isPerfect ? 0.38 : 0.24;
    this.tensionPos = 0.5;
    this.tensionVel = 0;
    this.outOfZoneTime = 0;
    this.zoneStreak = 0;
    this.inZone = true;
    this.fishMotion = createFishMotion(this.activeSpecies);
    this.syncTargetFromMotion();
    // 难度由稀有度档案 + 鱼种 difficulty + 逗猫竿操控共同决定（M3-02）
    this.reelParams = this.getDebugReelParams(this.activeSpecies, rod);
    this.zoneBaseHalfWidth = this.reelParams.zoneHalfWidth;
    this.zoneHalfWidth = this.zoneBaseHalfWidth;
    this.struggleRemaining = 0;
    this.struggleLevel = 0;
    this.struggleWarning = false;
    this.struggleCount = 0;
    const st = this.reelParams.struggle;
    // 第一次挣扎至少晚 1 秒，给玩家先稳住的时间
    this.struggleTimer = st ? st.interval[0] + 1 + Math.random() * (st.interval[1] - st.interval[0]) : 0;
    this.vibrate();
    this._pullPrevTarget = null;
    this.emitFeel('hook', { perfect: isPerfect });
    if (isPerfect) {
      this.emitFeel('perfect_hook');
      this.showFeedback('🌟 完美提竿！+15% 进度');
    }
  }

  /**
   * 推进挣扎状态（M3-02）。返回鱼速倍率；同时更新实时舒适区半宽 zoneHalfWidth。
   * 挣扎开始时震动一次；挣扎前 warnSeconds 秒内 struggleWarning 为 true，供界面做预警。
   * 不挣扎的鱼（普通、稀有）不改 zoneHalfWidth。
   * @param {number} dt
   * @param {import('./reelDifficulty.js?v=e72585b2').ReelParams} params
   */
  updateStruggle(dt, params) {
    const st = params.struggle;
    if (!st) {
      this.struggleWarning = false;
      return 1;
    }
    if (this.struggleRemaining > 0) {
      this.struggleRemaining -= dt;
      if (this.struggleRemaining <= 0) {
        this.struggleRemaining = 0;
        this.struggleTimer = st.interval[0] + Math.random() * (st.interval[1] - st.interval[0]);
        this.emitFeel('struggle_end');
      }
    } else {
      this.struggleTimer -= dt;
      if (this.struggleTimer <= 0) {
        this.struggleRemaining = st.duration;
        this.struggleCount += 1;
        this.vibrate();
        this.emitFeel('struggle_start', { duration: st.duration });
      }
    }
    const warning = this.struggleRemaining <= 0 && this.struggleTimer <= st.warnSeconds;
    if (warning && !this.struggleWarning) this.emitFeel('struggle_warn', { lead: Math.max(0, this.struggleTimer) });
    this.struggleWarning = warning;
    const target = this.struggleRemaining > 0 ? 1 : 0;
    this.struggleLevel += (target - this.struggleLevel) * Math.min(1, dt * 8);
    if (this.struggleRemaining > 0 || this.struggleLevel > 0.001) {
      this.zoneHalfWidth = this.zoneBaseHalfWidth * (1 - (1 - st.zoneScale) * this.struggleLevel);
    } else if (this.struggleLevel !== 0) {
      this.struggleLevel = 0;
      this.zoneHalfWidth = this.zoneBaseHalfWidth;
    }
    return 1 + (st.speedMult - 1) * this.struggleLevel;
  }

  /** 当前阶段下鱼线绷紧度的目标值 0~1 */
  lineTensionTarget() {
    switch (this.phase) {
      case 'casting':
        return 0.05;
      case 'waiting':
        return 0.12 + 0.4 * this.nibblePulse;
      case 'biting':
        return 0.72 + 0.1 * Math.sin(this.time * 30);
      case 'reeling': {
        let t = this.isHolding ? 0.55 : 0.3;
        if (!this.inZone) t += 0.35; // 鱼在挣扎
        t += 0.3 * this.struggleLevel; // 珍稀/传说鱼周期性挣扎时鱼线更紧
        t += 0.15 * Math.min(1, Math.abs(this.tensionVel) / 1.5);
        return Math.min(1, Math.max(0, t));
      }
      default:
        return 0;
    }
  }

  /** 当前阶段下鱼竿弯曲的目标值 -1~1 */
  rodBendTarget() {
    switch (this.phase) {
      case 'charging':
        return -this.chargePower;
      case 'casting':
        return 0.15;
      case 'waiting':
        return 0.1 + 0.25 * this.nibblePulse;
      case 'biting':
        return 0.45 + 0.15 * Math.sin(this.time * 30);
      case 'reeling':
        return 0.25 + 0.75 * this.lineTension;
      case 'caught':
        return 0.2;
      default:
        return 0;
    }
  }

  /**
   * 每帧更新鱼线绷紧度（指数跟随）与鱼竿弯曲（弹簧阻尼，按 1/120 秒细分步长保证大 dt 下也稳定）。
   * @param {number} dt
   */
  updateFeel(dt) {
    if (!(dt > 0)) return;
    this.updatePull(dt);
    this.lineTension += (this.lineTensionTarget() - this.lineTension) * Math.min(1, dt * FEEL.lineFollowRate);
    this.lineTension = Math.min(1, Math.max(0, this.lineTension));

    const target = this.rodBendTarget();
    const k = FEEL.rodStiffness;
    const c = 2 * FEEL.rodDampingRatio * Math.sqrt(k);
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = k * (target - this.rodBend) - c * this.rodBendVel;
      this.rodBendVel += a * h;
      this.rodBend += this.rodBendVel * h;
    }
    if (this.rodBend > 1.2) {
      this.rodBend = 1.2;
      this.rodBendVel = Math.min(0, this.rodBendVel);
    } else if (this.rodBend < -1.2) {
      this.rodBend = -1.2;
      this.rodBendVel = Math.max(0, this.rodBendVel);
    }
  }

  /**
   * 遛鱼拉力（CLAUDE-01）：pullDir 跟舒适区的移动方向，pullForce 跟挣扎、离区和咬钩。指数平滑，不会瞬切。
   * @param {number} dt
   */
  updatePull(dt) {
    let dirTarget = 0;
    let forceTarget = 0;
    if (this.phase === 'reeling') {
      const prev = this._pullPrevTarget;
      const vel = prev === null ? 0 : (this.targetPos - prev) / dt;
      this._pullPrevTarget = this.targetPos;
      dirTarget = Math.tanh(vel / 0.5);
      forceTarget = 0.25 + 0.45 * this.struggleLevel + (this.inZone ? 0 : 0.25) + 0.2 * Math.abs(dirTarget);
    } else {
      this._pullPrevTarget = null;
      if (this.phase === 'biting') {
        // 咬钩：鱼一下一下往下拽
        dirTarget = 0.4 * Math.sin(this.time * 11);
        forceTarget = 0.6 + 0.15 * Math.sin(this.time * 30);
      } else if (this.phase === 'waiting') {
        forceTarget = 0.2 * this.nibblePulse;
      }
    }
    const k = Math.min(1, dt * 8);
    this.pullDir += (Math.max(-1, Math.min(1, dirTarget)) - this.pullDir) * k;
    this.pullForce += (Math.max(0, Math.min(1, forceTarget)) - this.pullForce) * k;
  }

  syncTargetFromMotion() {
    const m = this.fishMotion;
    if (!m) return;
    this.targetPos = m.pos;
    this.targetGoal = m.mode === 'windup' || m.mode === 'dash' ? m.dashGoal : m.goal;
    this.targetTimer = m.timer;
  }

  dismissResult() {
    if (this.phase === 'caught' || this.phase === 'escaped') {
      this.phase = 'idle';
      this.caughtResult = null;
      this.activeSpecies = null;
      this.fishMotion = null;
      this.escapedFrom = null;
    }
  }

  setNextCatch(speciesId, { golden = false, huge = false } = {}) {
    const species = CATFISH_SPECIES.find((item) => item.id === speciesId);
    if (!species) return false;
    this.nextCatchOverride = { species, golden: golden === true, huge: huge === true };
    return true;
  }

  showCatchPreview(speciesId, { golden = false, huge = false } = {}) {
    const species = CATFISH_SPECIES.find((item) => item.id === speciesId);
    if (!species) return false;
    const cm = huge ? species.maxCm : Math.round((species.minCm + species.maxCm) * 5) / 10;
    this.resetFishing();
    this.phase = 'caught';
    this.caughtResult = { species, cm, golden, sizeTier: getSizeTier(species, cm).id,
      shellValue: species.baseShells, foodValue: getReleaseFoodReward(species.rarity), isNew: false, isRecord: false };
    return true;
  }

  resetFishing() {
    this.phase = 'idle';
    this.isHolding = false;
    this.activeSpecies = null;
    this.activeCatchOverride = null;
    this.caughtResult = null;
    this.escapedFrom = null;
    this.castDebugRarityFilter = null;
    this.resetAutoFishing();
  }

  skipAutoFishingWait() {
    if (this.phase !== 'idle' || !this.gameState.canAutoFish()) return false;
    this.autoFishingSeconds = AUTO_FISHING.idleSeconds;
    return true;
  }

  /** 点击屏幕、离开钓鱼页、切到后台时调用。 */
  resetAutoFishing() {
    this.autoFishingActive = false;
    this.autoFishingSeconds = 0;
    this.autoFishingCast = null;
    this.autoFishingRetraction = null;
    this.kittyIdle = null;
    this.kittyIdleSeconds = 0;
  }

  /** 主画布按钮与小猫命中由应用层决定，挂机半竿只保留收线画面。 */
  interruptAutoFishing() {
    if (!this.autoFishingCast) return false;
    const { phase, progress } = this.autoFishingCast;
    this.resetAutoFishing();
    this.autoFishingRetraction = { phase, progress, elapsed: 0 };
    return true;
  }

  wakeKitty() {
    if (this.kittyIdle?.phase !== 'doze') return false;
    this.resetAutoFishing();
    this.kittyIdle = { phase: 'wake', elapsed: 0 };
    return true;
  }

  /**
   * 仅推进前台钓鱼页的挂机计时。每帧跟在 update() 后调用一次；
   * fishingPage 应在弹窗、抽屉等覆盖钓鱼页时传 false。
   * 返回本帧入篓的捕获结果，方便画面播放反馈。
   * @param {number} dt 前台帧间隔（秒，超过 1 秒按中断处理）
   * @param {{ foreground?: boolean, fishingPage?: boolean, pointerActive?: boolean, visualDt?: number }} [context]
   */
  updateAutoFishing(dt, { foreground = false, fishingPage = false, pointerActive = false, visualDt = dt } = {}) {
    const rodLevel = this.gameState.rodLevel;
    const profile = getAutoFishingProfile(rodLevel);
    if (!foreground || !fishingPage || this.phase !== 'idle') {
      this.resetAutoFishing();
      return null;
    }
    const visualStep = Number.isFinite(visualDt) ? Math.max(0, visualDt) : 0;
    if (!profile && this.kittyIdle?.phase === 'wake') {
      this.kittyIdle.elapsed += visualStep;
      if (this.kittyIdle.elapsed + 1e-9 >= KITTY_IDLE.wakeSeconds) this.kittyIdle = null;
      return null;
    }
    if (this.autoFishingRetraction) {
      this.autoFishingRetraction.elapsed += visualStep / AUTO_CAST.retractSeconds;
      if (this.autoFishingRetraction.elapsed >= 1) this.autoFishingRetraction = null;
      return null;
    }
    if (dt > 1) {
      this.resetAutoFishing();
      return null;
    }
    if (!Number.isFinite(dt) || dt <= 0) return null;
    if (!profile) {
      this.updateKittyIdle(dt, pointerActive);
      return null;
    }
    this.kittyIdle = null;
    this.kittyIdleSeconds = 0;
    if (pointerActive) return null;
    if (!this.gameState.canAutoFish()) {
      this.resetAutoFishing();
      return null;
    }
    this.autoFishingSeconds += dt;
    // 避免帧时间累计的浮点误差使整秒边界推迟一帧。
    if (this.autoFishingSeconds + 1e-9 < AUTO_FISHING.idleSeconds) return null;
    this.autoFishingActive = true;
    const duration = 60 / profile.catchesPerMinute;
    const elapsed = Math.max(0, this.autoFishingSeconds - AUTO_FISHING.idleSeconds);
    const liftAt = duration - AUTO_CAST.liftSeconds;
    const biteAt = liftAt - AUTO_CAST.biteSeconds;
    if (elapsed + 1e-9 >= duration) {
      const catchData = this.autoFishingCast?.phase === 'lift' ? this.autoFishingCast.catchData : this.rollAutoCatch();
      this.autoFishingSeconds -= duration;
      this.autoFishingCast = null;
      this.advanceAutoCast(Math.max(0, elapsed - duration), biteAt, liftAt);
      if (!catchData) return null;
      const { species, cm, golden, now } = catchData;
      const result = this.gameState.recordAutoCatch(species.id, cm, { golden }, now);
      if (!this.gameState.canAutoFish()) this.resetAutoFishing();
      return result;
    }
    this.advanceAutoCast(elapsed, biteAt, liftAt);
    return null;
  }

  updateKittyIdle(dt, pointerActive) {
    if (pointerActive) {
      this.kittyIdleSeconds = 0;
      this.kittyIdle = null;
      return;
    }
    this.kittyIdleSeconds += dt;
    if (this.kittyIdleSeconds + 1e-9 >= KITTY_IDLE.dozeSeconds) {
      this.kittyIdle = { phase: 'doze', elapsed: Math.max(0, this.kittyIdleSeconds - KITTY_IDLE.dozeSeconds) };
    }
  }

  advanceAutoCast(elapsed, biteAt, liftAt) {
    const previous = this.autoFishingCast;
    const phase = elapsed >= liftAt ? 'lift' : elapsed >= biteAt ? 'bite'
      : elapsed >= AUTO_CAST.castSeconds ? 'wait' : 'cast';
    const progress = phase === 'cast' ? elapsed / AUTO_CAST.castSeconds
      : phase === 'bite' ? (elapsed - biteAt) / AUTO_CAST.biteSeconds
      : phase === 'lift' ? (elapsed - liftAt) / AUTO_CAST.liftSeconds : 1;
    const catchData = phase === 'lift' ? (previous?.phase === 'lift' ? previous.catchData : this.rollAutoCatch()) : null;
    this.autoFishingCast = { phase, progress, catchData };
    if (previous?.phase !== phase) {
      if (phase === 'cast') this.sfx(AUTO_CAST_PROFILE.distance >= 0.55 ? 'cast_heavy' : 'cast_light');
      if (phase === 'wait') this.sfx(AUTO_CAST_PROFILE.distance >= 0.55 ? 'splash_far' : 'splash_near');
      if (phase === 'bite') this.sfx('bite');
      if (phase === 'lift') this.sfx('reel_tick');
    }
  }

  /** 画面复用手动轨迹所需的参数，挂机过程不占用手动状态。 */
  getAutoCastVisual() {
    const cast = this.autoFishingCast || this.autoFishingRetraction;
    if (!cast) return null;
    const { phase, progress } = cast;
    return {
      phase: { cast: 'casting', wait: 'waiting', bite: 'biting', lift: 'caught' }[phase],
      chargePower: AUTO_CAST.power,
      castProgress: phase === 'cast' ? progress : 1,
      castEase: phase === 'cast' ? easeOutCubic(progress) : 1,
      castDistance: AUTO_CAST_PROFILE.distance,
      castApex: AUTO_CAST_PROFILE.apex,
      time: this.time,
      nibblePulse: 0,
    };
  }

  rollAutoCatch() {
    const gs = this.gameState;
    const now = gs.now();
    const seasonalEvent = gs.getSeasonalEvent();
    const weatherId = gs.getCurrentWeather().id;
    const rareBonus = gs.getRareChanceBonus();
    const legendaryBonus = gs.getLegendaryChanceBonus(now);
    const pool = gs.getCurrentSpeciesPool().map(species => {
      let weight = species.weight * gs.getAutoFishingSpeciesWeight(species, now) *
        seasonalSpeciesMultiplier(seasonalEvent, gs.currentBiomeId, species.id);
      if (species.rarity === 'legendary') {
        weight *= getFishLuckMultiplier(species, rareBonus, legendaryBonus, getWeatherWeightMult(species, weatherId));
      }
      return { species, weight };
    }).filter(entry => entry.weight > 0);
    if (!pool.length) return null;
    let roll = Math.random() * pool.reduce((total, entry) => total + entry.weight, 0);
    const { species } = pool.find(entry => (roll -= entry.weight) < 0) || pool[pool.length - 1];
    const cm = this.rollCatchCm(species);
    const golden = Math.random() < getGoldenChance(species.rarity);
    return { species, cm, golden, now };
  }

  /**
   * 掷这条鱼的体长。CLAUDE-02 特大保底：这种鱼还没钓到过特大、这一条又是第 HUGE_PITY 条及以后时，
   * 只在特大档里掷（仍然随机，不是固定取最大值）。保留 1 位小数。
   * @param {import('./catfishData.js?v=e72585b2').CatfishSpecies} sp
   */
  rollCatchCm(sp) {
    const span = sp.maxCm - sp.minCm;
    const ent = /** @type {any} */ (this.gameState).encyclopedia?.[sp.id];
    const count = (Number(ent?.count) || 0) + 1;
    const hugeRatio = SIZE_TIERS.find((t) => t.id === 'huge')?.minRatio ?? 0.95;
    const pity = !ent?.huge && count >= getHugePity(sp.rarity);
    const ratio = pity ? hugeRatio + Math.random() * (1 - hugeRatio) : Math.random();
    // 向上取整到 0.1，保证保底那一条不会因为舍入掉出特大档
    const cm = sp.minCm + ratio * span;
    return pity ? Math.min(sp.maxCm, Math.ceil(cm * 10) / 10) : Math.round(cm * 10) / 10;
  }

  /** 能否把刚脱钩的鱼救回来（M3-05）：只有遛鱼途中脱钩、还没离开结果画面时可以 */
  canRescueEscaped() {
    return this.phase === 'escaped' && this.escapedFrom === 'reeling' && Boolean(this.activeSpecies && this.reelParams);
  }

  /**
   * 把刚脱钩的鱼救回来，从 progress 的进度继续遛（同一条鱼、同样的难度）。
   * 由界面在玩家看完激励视频、GameState.applyAdReward('rescue_fish') 成功后调用。
   * @param {number} progress
   * @returns {boolean}
   */
  rescueEscaped(progress) {
    if (!this.canRescueEscaped()) return false;
    this.phase = 'reeling';
    this.escapedFrom = null;
    this.reelProgress = Math.min(0.95, Math.max(0.05, progress));
    this.tensionPos = this.targetPos;
    this.tensionVel = 0;
    this.outOfZoneTime = 0;
    this.zoneStreak = 0;
    this.inZone = true;
    this.isHolding = false;
    this.struggleRemaining = 0;
    this.struggleLevel = 0;
    this.zoneHalfWidth = this.zoneBaseHalfWidth;
    const st = this.reelParams?.struggle;
    if (st) this.struggleTimer = st.interval[0] + 1;
    this.showFeedback('用猫薄荷把它哄回来了！');
    this.vibrate();
    this._pullPrevTarget = null;
    this.emitFeel('rescue');
    return true;
  }

  /** @param {number} dt @param {number} bobberX @param {number} bobberY */
  update(dt, bobberX, bobberY) {
    this.time += dt;
    if (this.feedbackTimer > 0) this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
    if (this.nibblePulse > 0) this.nibblePulse = Math.max(0, this.nibblePulse - dt * 3);

    // 更新涟漪与粒子
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 42;
      rp.alpha -= dt * 0.85;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) this.ripples.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    this.updatePhase(dt, bobberX, bobberY);
    this.updateFeel(dt);
  }

  /**
   * 各阶段的状态推进（M3-01 从 update 中拆出，逻辑顺序不变）。
   * @param {number} dt @param {number} bobberX @param {number} bobberY
   */
  updatePhase(dt, bobberX, bobberY) {
    if (this.phase === 'charging') {
      // 相位在 0~1 之间来回走，功率按 easeInOutSine 映射：两端停留稍久、中间扫得快。
      // chargeSweepRate=1.0 时金色区（0.72~0.9）每次经过约 0.16 秒，与 M1 的线性蓄力基本相同。
      this.chargeU += this.chargeDir * dt * FEEL.chargeSweepRate;
      if (this.chargeU >= 1) {
        this.chargeU = 2 - this.chargeU;
        this.chargeDir = -1;
      } else if (this.chargeU <= 0) {
        this.chargeU = -this.chargeU;
        this.chargeDir = 1;
      }
      this.chargeU = Math.min(1, Math.max(0, this.chargeU));
      this.chargePower = 0.08 + 0.92 * (1 - Math.cos(Math.PI * this.chargeU)) / 2;
      return;
    }

    if (this.phase === 'casting') {
      const flight = this.castFlightTime > 0 ? this.castFlightTime : 1 / 2.2;
      this.castProgress += dt / flight;
      this.castEase = easeOutCubic(this.castProgress);
      if (this.castProgress >= 1) {
        this.castProgress = 1;
        this.castEase = 1;
        if (this.castIceHole !== null) {
          this.iceSlideProgress = Math.min(1, this.iceSlideProgress + dt / ICE_SLIDE_SECONDS);
          if (this.iceSlideProgress < 1) return;
          const hole = chillIceHole(this.iceHoles[this.castIceHole], this.time);
          this.iceHoles[this.castIceHole] = hole;
          // CLAUDE-06：按落水那一刻洞口已经冻了几级算（新洞不罚），这一竿钓完洞口再多冻一级
          this.castWaitMult *= getIceWaitMultiplier(hole.previousLevel);
        }
        this.phase = 'waiting';
        this.landedAt = this.time;
        this.nibblesLeft = 1 + Math.floor(Math.random() * 2);
        // 远竿等得久、近竿咬得快（CLAUDE-01）；用力过猛时鱼线打结，额外多等一会儿
        const tangle = this.castOvershoot ? CAST_FEEL.tangleSeconds : 0;
        this.waitTimer = (1.1 + Math.random() * 1.1) * this.castWaitMult + tangle;
        this.sfx('splash');
        this.emitFeel('splash', { distance: this.castDistance, golden: this.isGoldenCast });
        if (tangle > 0) this.emitFeel('line_tangle', { seconds: tangle });
        this.spawnRipple(bobberX, bobberY, this.isGoldenCast ? 'rgba(255,214,102,0.95)' : 'rgba(255,255,255,0.85)');
        this.spawnSplash(bobberX, bobberY, 10, '#f4fbff');
      }
      return;
    }

    if (this.phase === 'waiting') {
      this.waitTimer -= this.eventsOnline ? dt / this.fishingEvents.waitMult() : dt;
      if (this.waitTimer <= 0) {
        if (this.nibblesLeft > 0) {
          this.nibblesLeft -= 1;
          this.nibblePulse = 1;
          this.waitTimer = (0.85 + Math.random() * 0.9) * this.castWaitMult;
          this.sfx('nibble');
          this.emitFeel('nibble');
          this.spawnRipple(bobberX, bobberY, 'rgba(255,255,255,0.75)');
        } else {
          this.phase = 'biting';
          this.biteTimer = 0;
          this.biteWindow = BASE_BITE_WINDOW + (this.castBait?.biteWindowBonus || 0);
          this.sfx('bite');
          this.emitFeel('bite', { window: this.biteWindow });
          this.vibrate();
          this.spawnRipple(bobberX, bobberY, 'rgba(255,190,92,0.95)');
          this.spawnSplash(bobberX, bobberY, 14, '#fff8e7');
        }
      }
      return;
    }

    if (this.phase === 'biting') {
      this.biteTimer += dt;
      if (this.biteTimer >= this.biteWindow) {
        this.phase = 'escaped';
        this.escapedFrom = 'biting';
        this.rodBendVel += FEEL.escapeSnap;
        this.sfx('escape');
        this.emitFeel('escape', { from: 'biting' });
        this.showFeedback('喵鱼摇着尾巴溜走啦~');
        this.finishCastEventRoll();
      }
      return;
    }

    if (this.phase === 'reeling' && this.activeSpecies) {
      const sp = this.activeSpecies;
      const rod = this.gameState.getCurrentRod();

      // 玩家按住上升，松手自然回落。输入方向与速度相反时额外制动，减少变向时的漂移（M3-01）
      const accel = this.isHolding ? FEEL.holdAccel : FEEL.releaseAccel;
      const reversing = accel * this.tensionVel < 0;
      this.tensionVel = (this.tensionVel + accel * (reversing ? FEEL.reverseAccelMult : 1) * dt) * Math.pow(FEEL.damping, dt);
      this.tensionPos += this.tensionVel * dt;
      if (this.tensionPos < 0.06) {
        this.tensionPos = 0.06;
        this.tensionVel = Math.max(0, this.tensionVel);
      } else if (this.tensionPos > 0.94) {
        this.tensionPos = 0.94;
        this.tensionVel = Math.min(0, this.tensionVel);
      }

      const params = this.reelParams || (this.reelParams = this.getDebugReelParams(sp, rod));
      const speedFactor = this.updateStruggle(dt, params);

      // 喵鱼目标区间游动
      // 节奏由鱼种的 behavior 配置决定（未配置时为 M1 的平稳游动）；速度用 M3-02 的游动难度，挣扎时加速
      if (!this.fishMotion) this.fishMotion = createFishMotion(sp);
      stepFishMotion(this.fishMotion, params.motionDifficulty * speedFactor, dt);
      this.syncTargetFromMotion();

      const wasInZone = this.inZone;
      this.inZone = Math.abs(this.tensionPos - this.targetPos) <= this.zoneHalfWidth;
      if (wasInZone !== this.inZone) this.emitFeel(this.inZone ? 'zone_enter' : 'zone_exit');
      if (this.inZone) {
        this.outOfZoneTime = 0;
        this.zoneStreak += dt;
        // 稳定在绿区越久收线越顺，最多 +5%
        const streakBonus = Math.min(FEEL.streakMaxBonus, this.zoneStreak * FEEL.streakRampPerSec);
        const gainRate = params.gainRate * (1 + streakBonus);
        this.reelProgress += gainRate * dt;
        if (Math.random() < dt * 7) {
          this.spawnSplash(bobberX, bobberY, 2, '#eef9ff');
        }
      } else {
        this.zoneStreak = 0;
        // 离区缓冲：刚滑出去的 graceSeconds 内不扣进度，只扣超出缓冲的那一段
        const before = this.outOfZoneTime;
        this.outOfZoneTime += dt;
        const penalized = Math.max(0, this.outOfZoneTime - Math.max(before, FEEL.graceSeconds));
        this.reelProgress -= params.lossRate * penalized;
      }

      if (this.reelProgress >= 1) {
        this.reelProgress = 1;
        const cm = this.activeCatchOverride?.huge ? sp.maxCm : this.rollCatchCm(sp);
        // M3-07 金色个体：按稀有度掷一次；金粉小鱼干饵等鱼饵可以提高倍数
        const golden = this.activeCatchOverride?.golden ||
          Math.random() < getGoldenChance(sp.rarity) * (this.castBait?.goldenMult || 1);
        this.activeCatchOverride = null;
        const meta = this.gameState.recordCatch(sp.id, cm, { golden, biomeId: this.castBiomeId });
        this.caughtResult = { species: sp, cm, ...meta };
        this.phase = 'caught';
        // M3-07 收藏里程碑到账提示
        const ms = Array.isArray(meta?.milestones) ? meta.milestones : [];
        if (ms.length) {
          const last = ms[ms.length - 1];
          const purr = ms.reduce((a, m) => a + m.rewardPurr, 0);
          const food = ms.reduce((a, m) => a + m.rewardFood, 0);
          this.showFeedback(`收藏 ${last.stars} 星达成！+${purr} 咕噜币、+${food} 鱼粮`);
        }
        this.sfx('catch');
        this.emitFeel('catch', { speciesId: sp.id, golden });
        this.vibrate();
        this.spawnSplash(bobberX, bobberY, 22, '#ffe8a3');
        this.finishCastEventRoll();
      } else if (this.reelProgress <= 0) {
        this.reelProgress = 0;
        this.phase = 'escaped';
        this.escapedFrom = 'reeling';
        this.rodBendVel += FEEL.escapeSnap;
        this.sfx('escape');
        this.emitFeel('escape', { from: 'reeling' });
        this.showFeedback('毛线球松开啦，下次一定哄上来！');
        this.finishCastEventRoll();
      }
    }
  }
}
