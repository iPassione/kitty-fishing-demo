// @ts-check
import { CATFISH_SPECIES, getSpeciesForBiome, getWeatherWeightMult } from './catfishData.js';
import { createFishMotion, stepFishMotion } from './fishBehavior.js';
import { defaultPlatform } from '../platform/adapter.js';

const BASE_BITE_WINDOW = 1.9;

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

/** @param {number} t 0~1 */
const easeOutCubic = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/**
 * 垂钓核心状态机（零 DOM 依赖，直接复用至微信/抖音小游戏）
 * 状态流转：idle -> charging -> casting -> waiting -> biting -> reeling -> caught / escaped -> idle
 */
export class FishingEngine {
  /**
   * @param {import('./gameState.js').GameState} gameState
   * @param {Partial<Pick<import('../platform/adapter.js').PlatformPort, 'playSfx' | 'vibrateShort'>>} [platform]
   *   不传时使用默认平台端口；只提供其中一个方法也可以，缺的那个视为静默。
   */
  constructor(gameState, platform = defaultPlatform) {
    this.gameState = gameState;
    this.platform = platform;
    /** @type {'idle'|'charging'|'casting'|'waiting'|'biting'|'reeling'|'caught'|'escaped'} */
    this.phase = 'idle';
    this.time = 0;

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
    this.bobberDepth = 0.65; // 0.35 ~ 0.82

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
    /** @type {import('./catfishData.js').Bait | null} */
    this.castBait = null;
    /** 本竿出手时的天气（M2-04）；gameState 不提供天气时为 null，不影响抽鱼 */
    /** @type {string | null} */
    this.castWeatherId = null;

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
    /** 喵鱼舒适区的移动行为状态，见 fishBehavior.js；targetPos / targetGoal / targetTimer 由它同步 */
    /** @type {import('./fishBehavior.js').FishMotion | null} */
    this.fishMotion = null;

    /** @type {import('./catfishData.js').CatfishSpecies | null} */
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

  /** @param {Parameters<import('../platform/adapter.js').PlatformPort['playSfx']>[0]} type */
  sfx(type) {
    this.platform.playSfx?.(type);
  }

  vibrate() {
    this.platform.vibrateShort?.();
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
    this.isHolding = true;
    if (this.phase === 'idle') {
      this.phase = 'charging';
      this.chargeU = 0;
      this.chargePower = 0.08;
      this.chargeDir = 1;
      return;
    }
    if (this.phase === 'biting') {
      const fast = this.biteTimer < 0.75;
      this.startReeling(fast);
      return;
    }
  }

  onPointerUp() {
    this.isHolding = false;
    if (this.phase === 'charging') {
      this.launchCast();
    }
  }

  launchCast() {
    this.phase = 'casting';
    this.castProgress = 0;
    this.castEase = 0;
    this.rodBendVel += FEEL.castFlick; // 前甩
    this.isGoldenCast = this.chargePower >= 0.72 && this.chargePower <= 0.9;
    this.bobberDepth = 0.48 + this.chargePower * 0.3;
    // 出手即锁定海域并扣除 1 个消耗型鱼饵（不论之后是否钓起）
    const gs = /** @type {any} */ (this.gameState);
    this.castBiomeId = typeof gs.currentBiomeId === 'string' ? gs.currentBiomeId : null;
    this.castBait = typeof gs.consumeBaitForCast === 'function' ? gs.consumeBaitForCast() : null;
    this.castWeatherId = typeof gs.getCurrentWeather === 'function' ? gs.getCurrentWeather()?.id ?? null : null;
    this.sfx('cast');
    if (this.isGoldenCast) {
      this.showFeedback('✨ 金色波纹抛竿！稀有概率 UP');
    }
  }

  /** 本竿可钓的喵鱼池：按出手时的海域筛选；未知海域或空池回退到全部鱼种 */
  getCastPool() {
    if (!this.castBiomeId) return CATFISH_SPECIES;
    const pool = getSpeciesForBiome(this.castBiomeId);
    return pool.length ? pool : CATFISH_SPECIES;
  }

  pickCatfish() {
    const rareBoost =
      this.gameState.getRareChanceBonus() + (this.isGoldenCast ? 0.18 : 0) + (this.castBait?.rareBonus || 0);
    const pool = this.getCastPool();
    const weighted = pool.map((sp) => {
      let w = sp.weight * getWeatherWeightMult(sp, this.castWeatherId);
      if (sp.rarity !== 'common') w *= 1 + rareBoost * 2.2;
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
    this.activeSpecies = this.pickCatfish();
    const rod = this.gameState.getCurrentRod();
    this.reelProgress = isPerfect ? 0.38 : 0.24;
    this.tensionPos = 0.5;
    this.tensionVel = 0;
    this.outOfZoneTime = 0;
    this.zoneStreak = 0;
    this.inZone = true;
    this.fishMotion = createFishMotion(this.activeSpecies);
    this.syncTargetFromMotion();
    this.zoneHalfWidth = Math.max(0.11, 0.19 - this.activeSpecies.difficulty * 0.014 + rod.zoneBonus);
    this.vibrate();
    if (isPerfect) {
      this.showFeedback('🌟 Perfect 提竿！+15% 进度');
    }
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
    }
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
      this.castProgress += dt * 2.2;
      this.castEase = easeOutCubic(this.castProgress);
      if (this.castProgress >= 1) {
        this.castProgress = 1;
        this.castEase = 1;
        this.phase = 'waiting';
        this.nibblesLeft = 1 + Math.floor(Math.random() * 2);
        this.waitTimer = 1.1 + Math.random() * 1.1;
        this.sfx('splash');
        this.spawnRipple(bobberX, bobberY, this.isGoldenCast ? 'rgba(255,214,102,0.95)' : 'rgba(255,255,255,0.85)');
        this.spawnSplash(bobberX, bobberY, 10, '#f4fbff');
      }
      return;
    }

    if (this.phase === 'waiting') {
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        if (this.nibblesLeft > 0) {
          this.nibblesLeft -= 1;
          this.nibblePulse = 1;
          this.waitTimer = 0.85 + Math.random() * 0.9;
          this.sfx('nibble');
          this.spawnRipple(bobberX, bobberY, 'rgba(255,255,255,0.75)');
        } else {
          this.phase = 'biting';
          this.biteTimer = 0;
          this.biteWindow = BASE_BITE_WINDOW + (this.castBait?.biteWindowBonus || 0);
          this.sfx('bite');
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
        this.rodBendVel += FEEL.escapeSnap;
        this.sfx('escape');
        this.showFeedback('喵鱼摇着尾巴溜走啦~');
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

      // 喵鱼目标区间游动
      // 节奏由鱼种的 behavior 配置决定（未配置时为 M1 的平稳游动）
      if (!this.fishMotion) this.fishMotion = createFishMotion(sp);
      stepFishMotion(this.fishMotion, sp.difficulty, dt);
      this.syncTargetFromMotion();

      this.inZone = Math.abs(this.tensionPos - this.targetPos) <= this.zoneHalfWidth;
      if (this.inZone) {
        this.outOfZoneTime = 0;
        this.zoneStreak += dt;
        // 稳定在绿区越久收线越顺，最多 +5%
        const streakBonus = Math.min(FEEL.streakMaxBonus, this.zoneStreak * FEEL.streakRampPerSec);
        const gainRate = ((0.34 * rod.reelSpeed) / (0.78 + sp.difficulty * 0.14)) * (1 + streakBonus);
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
        this.reelProgress -= 0.17 * penalized;
      }

      if (this.reelProgress >= 1) {
        this.reelProgress = 1;
        const cm = Math.round((sp.minCm + Math.random() * (sp.maxCm - sp.minCm)) * 10) / 10;
        const meta = this.gameState.recordCatch(sp.id, cm);
        this.caughtResult = { species: sp, cm, ...meta };
        this.phase = 'caught';
        this.sfx('catch');
        this.vibrate();
        this.spawnSplash(bobberX, bobberY, 22, '#ffe8a3');
      } else if (this.reelProgress <= 0) {
        this.reelProgress = 0;
        this.phase = 'escaped';
        this.rodBendVel += FEEL.escapeSnap;
        this.sfx('escape');
        this.showFeedback('毛线球松开啦，下次一定哄上来！');
      }
    }
  }
}
