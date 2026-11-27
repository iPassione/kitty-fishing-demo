// @ts-check
/**
 * 遛鱼阶段喵鱼舒适区的移动行为（纯逻辑：不导入平台层、不碰 DOM，可直接在 Node 中测试）。
 *
 * 行为只决定舒适区中心 `pos`（0~1）怎么动；张力、进度、结算仍由 FishingEngine 负责。
 * 鱼种在 catfishData.js 中通过可选的 `behavior` 字段选用行为，未配置时为 'glide'，
 * 与 M1 原型的移动逻辑逐帧一致（相同的随机数调用顺序）。
 *
 * 行为类型：
 * - glide     平稳游动：隔一段时间挑一个新目标点，平滑游过去（M1 原有逻辑）。
 * - dart      短促冲刺：平时慢慢游；冲刺前先往反方向缩一下作预警，然后快速冲一段距离。
 * - pauseTurn 停顿后变向：游到目标点后停住发呆，然后掉头往反方向游。
 */

/** 舒适区中心允许的范围，与 M1 随机目标点的范围一致 */
export const POS_MIN = 0.16;
export const POS_MAX = 0.84;

/**
 * @typedef {Object} GlideBehavior
 * @property {'glide'} type
 *
 * @typedef {Object} DartBehavior
 * @property {'dart'} type
 * @property {number} cruiseSpeedScale - 平时游动速度相对 glide 的倍率（<1 更悠闲）
 * @property {[number, number]} dashInterval - 两次冲刺之间的间隔秒数范围
 * @property {number} telegraph - 冲刺前预警（反向回缩）的秒数
 * @property {number} windupDistance - 预警阶段反向回缩的距离（0~1 刻度）
 * @property {[number, number]} dashDistance - 冲刺距离范围（0~1 刻度）
 * @property {number} dashRate - 冲刺时逼近终点的指数速率（越大越猛）
 *
 * @typedef {Object} PauseTurnBehavior
 * @property {'pauseTurn'} type
 * @property {number} moveSpeedScale - 游动速度相对 glide 的倍率
 * @property {[number, number]} travel - 每段游动的距离范围（0~1 刻度）
 * @property {[number, number]} pause - 每次停顿的秒数范围
 * @property {number} maxMoveTime - 单段游动的最长秒数，防止慢速逼近时迟迟不停
 *
 * @typedef {GlideBehavior | DartBehavior | PauseTurnBehavior} FishBehavior
 */

/** 各行为的默认参数；鱼种配置只需写想覆盖的字段 */
export const BEHAVIOR_DEFAULTS = {
  glide: { type: 'glide' },
  dart: {
    type: 'dart',
    cruiseSpeedScale: 0.6,
    dashInterval: [1.8, 2.8],
    telegraph: 0.4,
    windupDistance: 0.05,
    dashDistance: [0.26, 0.38],
    dashRate: 7,
  },
  pauseTurn: {
    type: 'pauseTurn',
    moveSpeedScale: 1.1,
    travel: [0.26, 0.44],
    pause: [0.5, 0.85],
    maxMoveTime: 1.6,
  },
};

/**
 * 把鱼种上的 behavior 配置补全为完整参数；缺失或未知类型回退为 glide。
 * @param {{ behavior?: Partial<FishBehavior> & { type?: string } } | null | undefined} species
 * @returns {FishBehavior}
 */
export function resolveBehavior(species) {
  const cfg = species?.behavior;
  const type = cfg?.type;
  if (type === 'dart' || type === 'pauseTurn') {
    return /** @type {FishBehavior} */ ({ ...BEHAVIOR_DEFAULTS[type], ...cfg, type });
  }
  return { type: 'glide' };
}

/**
 * @typedef {Object} FishMotion
 * @property {FishBehavior} behavior
 * @property {number} pos - 舒适区中心
 * @property {number} goal - 当前游向的目标点
 * @property {number} timer - glide/cruise：距离挑选下一个目标点的秒数
 * @property {'move'|'windup'|'dash'|'pause'} mode - 当前子阶段（glide 恒为 move）
 * @property {number} modeTimer - dart：距下次冲刺 / 预警剩余 / 冲刺已用时；pauseTurn：停顿剩余 / 游动已用时
 * @property {number} dir - 冲刺或游动方向 +1 / -1
 * @property {number} dashGoal - dart 冲刺终点
 */

/**
 * @param {{ behavior?: any } | null | undefined} species
 * @param {() => number} [rng]
 * @returns {FishMotion}
 */
export function createFishMotion(species, rng = Math.random) {
  const behavior = resolveBehavior(species);
  /** @type {FishMotion} */
  const m = {
    behavior,
    pos: 0.5,
    goal: 0.5,
    timer: 0.4, // 与 M1 一致：上钩 0.4 秒后第一次换目标
    mode: 'move',
    modeTimer: 0,
    dir: 1,
    dashGoal: 0.5,
  };
  if (behavior.type === 'dart') {
    // 上钩后先给玩家一段适应时间，再进入第一次冲刺
    m.modeTimer = between(behavior.dashInterval, rng) + 0.4;
  } else if (behavior.type === 'pauseTurn') {
    m.dir = rng() < 0.5 ? -1 : 1;
    m.goal = clampPos(m.pos + m.dir * between(behavior.travel, rng));
  }
  return m;
}

/** glide 基础速度，沿用 M1 的难度公式 @param {number} difficulty */
export function baseFishSpeed(difficulty) {
  return 0.45 + difficulty * 0.2;
}

/**
 * 推进一帧，返回新的舒适区中心。
 * @param {FishMotion} m
 * @param {number} difficulty
 * @param {number} dt
 * @param {() => number} [rng]
 * @returns {number}
 */
export function stepFishMotion(m, difficulty, dt, rng = Math.random) {
  const b = m.behavior;
  if (b.type === 'dart') stepDart(m, b, difficulty, dt, rng);
  else if (b.type === 'pauseTurn') stepPauseTurn(m, b, difficulty, dt, rng);
  else stepWander(m, difficulty, dt, rng, 1);
  m.pos = clampPos(m.pos);
  return m.pos;
}

/**
 * M1 原有的随机游动；speedScale = 1 时与旧逻辑完全一致。
 * @param {FishMotion} m @param {number} difficulty @param {number} dt @param {() => number} rng @param {number} speedScale
 */
function stepWander(m, difficulty, dt, rng, speedScale) {
  m.timer -= dt;
  if (m.timer <= 0) {
    m.timer = Math.max(0.45, 1.35 - difficulty * 0.16) + rng() * 0.45;
    m.goal = POS_MIN + rng() * (POS_MAX - POS_MIN);
  }
  approach(m, m.goal, dt * baseFishSpeed(difficulty) * 2.2 * speedScale);
}

/** @param {FishMotion} m @param {DartBehavior} b @param {number} difficulty @param {number} dt @param {() => number} rng */
function stepDart(m, b, difficulty, dt, rng) {
  if (m.mode === 'move') {
    stepWander(m, difficulty, dt, rng, b.cruiseSpeedScale);
    m.modeTimer -= dt;
    if (m.modeTimer <= 0) {
      // 往空间更大的一侧冲；两侧都够宽时随机
      const dist = between(b.dashDistance, rng);
      const roomUp = POS_MAX - m.pos;
      const roomDown = m.pos - POS_MIN;
      if (roomUp >= dist && roomDown >= dist) m.dir = rng() < 0.5 ? -1 : 1;
      else m.dir = roomUp >= roomDown ? 1 : -1;
      m.dashGoal = clampPos(m.pos + m.dir * dist);
      m.mode = 'windup';
      m.modeTimer = b.telegraph;
    }
    return;
  }
  if (m.mode === 'windup') {
    // 预警：匀速往冲刺的反方向回缩一小段
    const step = Math.min(dt, m.modeTimer);
    m.pos -= m.dir * (b.windupDistance / Math.max(0.01, b.telegraph)) * step;
    m.modeTimer -= dt;
    if (m.modeTimer <= 0) {
      m.mode = 'dash';
      m.modeTimer = 0;
    }
    return;
  }
  if (m.mode === 'dash') {
    approach(m, m.dashGoal, dt * b.dashRate);
    m.modeTimer += dt;
    if (Math.abs(m.dashGoal - m.pos) < 0.012 || m.modeTimer > 1) {
      // 冲完后在终点附近继续慢游
      m.mode = 'move';
      m.goal = m.pos;
      m.timer = 0.5;
      m.modeTimer = between(b.dashInterval, rng);
    }
  }
}

/** @param {FishMotion} m @param {PauseTurnBehavior} b @param {number} difficulty @param {number} dt @param {() => number} rng */
function stepPauseTurn(m, b, difficulty, dt, rng) {
  if (m.mode === 'pause') {
    m.modeTimer -= dt;
    if (m.modeTimer <= 0) {
      // 掉头；反方向空间不够一段最短距离时，改回原方向
      let dir = -m.dir;
      const room = dir > 0 ? POS_MAX - m.pos : m.pos - POS_MIN;
      if (room < b.travel[0]) dir = -dir;
      m.dir = dir;
      m.goal = clampPos(m.pos + dir * between(b.travel, rng));
      m.mode = 'move';
      m.modeTimer = 0;
    }
    return;
  }
  approach(m, m.goal, dt * baseFishSpeed(difficulty) * 2.2 * b.moveSpeedScale);
  m.modeTimer += dt;
  if (Math.abs(m.goal - m.pos) < 0.015 || m.modeTimer > b.maxMoveTime) {
    m.mode = 'pause';
    m.modeTimer = between(b.pause, rng);
  }
}

/** @param {FishMotion} m @param {number} target @param {number} rate */
function approach(m, target, rate) {
  m.pos += (target - m.pos) * Math.min(1, rate);
}

/** @param {[number, number]} range @param {() => number} rng */
function between(range, rng) {
  return range[0] + rng() * (range[1] - range[0]);
}

/** @param {number} v */
function clampPos(v) {
  return Math.min(POS_MAX, Math.max(POS_MIN, v));
}
