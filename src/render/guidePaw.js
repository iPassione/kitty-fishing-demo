// @ts-check
/**
 * GEM-23 猫爪引导指示器与三段画面示范动画（撸鱼、首次抛竿、首次遛鱼）
 * 遵循 docs/design/GUIDANCE.md：肉垫朝外、悬停/按下/拖动三态、半透明白描边、慢节奏示范。
 */
import { getUiImage } from './assetLoader.js?v=e72585b2';

export const PET_GUIDE_DURATION = 3.35;
export const PET_GUIDE_SHY_DURATION = 3.9;
export const PET_GUIDE_REPLAY_DELAY = 10.0;
export const CAST_GUIDE_CYCLE = 4.6;
export const REEL_GUIDE_CYCLE = 2.6;
export const REEL_GUIDE_MAX_CYCLES = 2;
export const TOY_GUIDE_CYCLE = 3.2;

const INK = '#5c4636';

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** @param {number} t */
function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

/** @param {number} t */
function easeInOutSine(t) {
  return 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
}

/**
 * 计算生态缸撸鱼示范的逐帧状态（无文字）：
 * 落爪 -> 按下 -> 匀速三角波往返轻抚（折返瞬间干脆换向，避免余弦波端点减速被鱼的游速吃掉换向角）
 * -> 达标后腮红亮起 + 飘爱心 -> 抬爪淡出。
 * 接触点 (x, y) 与猫爪视觉中心 (x, pawDrawY) 均严格落在鱼身有效判定内，玩家跟任意一点都能稳定触发 petted。
 * @param {number} elapsed
 * @param {number} targetX 目标鱼中心 X
 * @param {number} targetY 目标鱼中心 Y
 * @param {{ radius?: number, hitRadius?: number, personality?: string }} [fishOpts]
 */
export function computePetGuideFrame(elapsed, targetX, targetY, fishOpts = {}) {
  const baseRadius = Number.isFinite(fishOpts.radius)
    ? Math.max(12, fishOpts.radius)
    : Number.isFinite(fishOpts.hitRadius)
      ? Math.max(12, fishOpts.hitRadius)
      : 18;
  const isShy = fishOpts.personality === 'shy';
  const requiredTurns = isShy ? 4 : 2;
  // 普通鱼 5 程（4 次折返 >= 2），害羞鱼 7 程（6 次折返 >= 4），每程 0.27s，恒速 ~104 px/s
  const sweeps = isShy ? 7 : 5;
  const sweepDur = 0.27;
  const swingAmp = Math.max(12, Math.min(15, Math.round(baseRadius * 0.6)));
  const rubStart = 0.75;
  const rubDur = sweeps * sweepDur;
  const rubEnd = rubStart + rubDur;
  const totalDuration = rubEnd + 1.25;

  /** @param {number} rubTime */
  const sampleRubX = (rubTime) => {
    const u = clamp(rubTime, 0, rubDur) / sweepDur;
    const cycle = u % 2;
    const tri = cycle <= 1 ? cycle : 2 - cycle; // 0 -> 1 -> 0 匀速折返
    return targetX + (tri * 2 - 1) * swingAmp;
  };

  const t = clamp(elapsed, 0, totalDuration);
  const startX = targetX - swingAmp;
  const baseY = targetY + 2;

  /** @type {'approach'|'press'|'rub'|'lift'} */
  let phase = 'approach';
  let x = startX;
  let y = baseY;
  let pressed = false;
  let alpha = 1;
  let tilt = -0.12;
  let ripple = 0;
  /** @type {Array<{ x: number, y: number }>} */
  const trail = [];

  if (t < 0.45) {
    phase = 'approach';
    const p = easeOutCubic(t / 0.45);
    x = startX;
    y = baseY - 20 * (1 - p);
    alpha = clamp(t / 0.3, 0, 1);
    pressed = false;
    tilt = -0.14;
  } else if (t < rubStart) {
    phase = 'press';
    const p = (t - 0.45) / (rubStart - 0.45);
    x = startX;
    y = baseY + 1.5 * Math.sin(p * Math.PI);
    pressed = true;
    alpha = 1;
    tilt = -0.1;
    ripple = p;
  } else if (t < rubEnd) {
    phase = 'rub';
    const rubT = t - rubStart;
    x = sampleRubX(rubT);
    y = baseY;
    pressed = true;
    alpha = 1;
    const dirSign = Math.floor(rubT / sweepDur) % 2 === 0 ? 1 : -1;
    tilt = dirSign * 0.12;
    const samples = 10;
    for (let i = samples; i >= 0; i--) {
      const st = Math.max(0, rubT - i * 0.025);
      trail.push({
        x: sampleRubX(st),
        y: baseY,
      });
    }
  } else {
    phase = 'lift';
    const p = clamp((t - rubEnd) / (totalDuration - rubEnd), 0, 1);
    const liftEase = easeOutCubic(p);
    const endSign = sweeps % 2 === 1 ? 1 : -1;
    x = targetX + endSign * swingAmp;
    y = baseY - 20 * liftEase;
    pressed = false;
    alpha = 1 - clamp((p - 0.15) / 0.85, 0, 1);
    tilt = 0.08 * (1 - liftEase);
  }

  // 严格在完成全部所需换向次数之后才亮起腮红并飘出小爱心
  const rewardStart = rubEnd - 0.04;
  let blushAlpha = 0;
  if (t >= rewardStart && t <= totalDuration - 0.15) {
    const rise = clamp((t - rewardStart) / 0.3, 0, 1);
    const fade = 1 - clamp((t - (totalDuration - 0.65)) / 0.5, 0, 1);
    blushAlpha = Math.min(rise, fade);
  }
  const heartStart = rewardStart + 0.08;
  const heartProgress = t >= heartStart && t <= totalDuration ? clamp((t - heartStart) / Math.max(0.55, totalDuration - heartStart), 0, 1) : 0;

  return {
    phase,
    x,
    y,
    pawDrawY: y + 4,
    pressed,
    alpha,
    tilt,
    ripple,
    trail,
    blushAlpha,
    heartProgress,
    swingAmp,
    requiredTurns,
    totalDuration,
  };
}

/**
 * 计算新存档首次钓鱼「按住蓄力 -> 松开甩竿 -> 毛线球飞出落水」猫爪示范帧状态
 * @param {number} elapsed 累计秒数（循环播放）
 * @param {number} anchorX 蓄力示范点 X
 * @param {number} anchorY 蓄力示范点 Y
 */
export function computeCastGuideFrame(elapsed, anchorX, anchorY) {
  const t = ((elapsed % CAST_GUIDE_CYCLE) + CAST_GUIDE_CYCLE) % CAST_GUIDE_CYCLE;
  /** @type {'approach'|'hold'|'release'|'fade'|'pause'} */
  let phase = 'approach';
  let x = anchorX;
  let y = anchorY;
  let pressed = false;
  let alpha = 1;
  let ripple = 0;
  let chargeFill = 0;
  let castProgress = 0;
  let splashProgress = 0;
  let label = '';

  if (t < 0.45) {
    phase = 'approach';
    const p = easeOutCubic(t / 0.45);
    y = anchorY - 18 * (1 - p);
    alpha = p;
  } else if (t < 2.05) {
    phase = 'hold';
    const p = (t - 0.45) / 1.6;
    y = anchorY + 2;
    pressed = true;
    alpha = 1;
    ripple = (p * 1.8) % 1;
    chargeFill = easeInOutSine(p) * 0.8;
    label = '按住';
  } else if (t < 3.35) {
    phase = 'release';
    const p = (t - 2.05) / 1.3;
    y = anchorY - 14 * easeOutCubic(Math.min(1, p * 2.2));
    pressed = false;
    alpha = 1;
    ripple = Math.min(1, p * 2.0);
    chargeFill = 0;
    castProgress = clamp(p / 0.72, 0, 1);
    splashProgress = p >= 0.72 ? clamp((p - 0.72) / 0.28, 0, 1) : 0;
    label = '松开';
  } else if (t < 3.9) {
    phase = 'fade';
    const p = (t - 3.35) / 0.55;
    y = anchorY - 14 - 8 * p;
    pressed = false;
    alpha = 1 - p;
    castProgress = 1;
    splashProgress = 1;
    label = '松开';
  } else {
    phase = 'pause';
    alpha = 0;
  }

  return {
    phase,
    x,
    y,
    pressed,
    alpha,
    ripple,
    chargeFill,
    castProgress,
    splashProgress,
    label,
  };
}

/**
 * 计算首次遛鱼「按住 → / 松开 ←」实时状态响应示范帧：
 * 根据真实红球 tensionPos 与绿区中心 targetPos 的相对位置动态示范正确动作：
 * - 红球在绿区左侧（需要右移）-> 示范「按住」+ 右箭头（按住向右加速）
 * - 红球在绿区右侧（需要左移）-> 示范「松开」+ 左箭头（松手向左回落）
 * 彻底避免猫爪动作与真实张力球物理方向相反的问题。
 * @param {number} elapsed 累计秒数
 * @param {number} barCx 遛鱼条中心 X
 * @param {number} barCy 遛鱼张力槽 Y（由 getFishingControlBarY 计算）
 * @param {number} width 画布逻辑宽度
 * @param {{ tensionPos?: number, targetPos?: number, inZone?: boolean }} [reelState]
 */
export function computeReelGuideFrame(elapsed, barCx, barCy, width, reelState = {}) {
  if (elapsed < 0) {
    return { active: false, phase: 'done', x: barCx, y: barCy, pressed: false, alpha: 0, ripple: 0, label: '', arrowDir: 0 };
  }
  const anchorX = Math.min(width - 34, barCx + 86);
  const anchorY = barCy - 58;
  const hasLivePos = Number.isFinite(reelState.tensionPos) && Number.isFinite(reelState.targetPos);
  const needHold = hasLivePos
    ? reelState.tensionPos <= reelState.targetPos
    : (elapsed % REEL_GUIDE_CYCLE) < REEL_GUIDE_CYCLE * 0.5;
  const pulse = (elapsed * 1.15) % 1;
  const bob = needHold ? 2 * Math.sin(pulse * Math.PI) : -6 * Math.sin(pulse * Math.PI);

  return {
    active: true,
    phase: needHold ? 'hold' : 'release',
    x: anchorX,
    y: anchorY + bob,
    pressed: needHold,
    alpha: clamp(elapsed / 0.2, 0.35, 1),
    ripple: pulse,
    label: needHold ? '按住' : '松开',
    arrowDir: needHold ? 1 : -1,
  };
}

/**
 * 计算首次拿出逗猫棒时的猫爪弧线拖动示范帧（GEM-24，无文字）：
 * 落爪 -> 按下 -> 在缸内缓慢拖出一小段柔和弧线（带淡拖尾）-> 抬爪淡出
 * @param {number} elapsed 累计秒数（循环直到玩家实际拖动一次）
 * @param {number} centerX 示范中心 X
 * @param {number} centerY 示范中心 Y
 */
export function computeToyGuideFrame(elapsed, centerX, centerY) {
  const t = ((elapsed % TOY_GUIDE_CYCLE) + TOY_GUIDE_CYCLE) % TOY_GUIDE_CYCLE;
  const arcHalfW = 44;
  const arcRise = 26;
  const baseY = centerY + 8;

  /** @param {number} p 0..1 */
  const arcPoint = (p) => {
    const u = easeInOutSine(p);
    return {
      x: centerX - arcHalfW + arcHalfW * 2 * u,
      y: baseY - Math.sin(u * Math.PI) * arcRise,
    };
  };

  /** @type {'approach'|'press'|'drag'|'lift'|'pause'} */
  let phase = 'approach';
  let x = centerX - arcHalfW;
  let y = baseY;
  let pressed = false;
  let alpha = 1;
  let tilt = -0.14;
  let ripple = 0;
  /** @type {Array<{ x: number, y: number }>} */
  const trail = [];

  // 绳端金铃与三色羽毛位于猫爪外缘（猫爪 size=40，半径 ~20px），避免被爪体与白光晕遮挡
  const FEATHER_OFFSET_X = 24;
  const FEATHER_OFFSET_Y = -16;
  let featherAlpha = 0;
  let featherX = x + FEATHER_OFFSET_X;
  let featherY = y + FEATHER_OFFSET_Y;

  if (t < 0.4) {
    phase = 'approach';
    const p = easeOutCubic(t / 0.4);
    y = baseY - 20 * (1 - p);
    alpha = p;
    featherAlpha = 0;
  } else if (t < 0.7) {
    phase = 'press';
    const p = (t - 0.4) / 0.3;
    y = baseY + 1.5 * Math.sin(p * Math.PI);
    pressed = true;
    ripple = p;
    featherAlpha = clamp(0.45 + p * 0.75, 0, 1);
    featherX = x + FEATHER_OFFSET_X;
    featherY = y + FEATHER_OFFSET_Y;
  } else if (t < 2.25) {
    phase = 'drag';
    const p = (t - 0.7) / 1.55;
    const pt = arcPoint(p);
    x = pt.x;
    y = pt.y;
    pressed = true;
    tilt = 0.12 - 0.24 * p;
    featherAlpha = 1;
    featherX = x + FEATHER_OFFSET_X;
    featherY = y + FEATHER_OFFSET_Y;
    const samples = 12;
    for (let i = samples; i >= 0; i--) {
      const sp = Math.max(0, p - i * 0.032);
      trail.push(arcPoint(sp));
    }
  } else if (t < 2.85) {
    phase = 'lift';
    const p = (t - 2.25) / 0.6;
    const endPt = arcPoint(1);
    x = endPt.x;
    y = endPt.y - 18 * easeOutCubic(p);
    pressed = false;
    alpha = 1 - p;
    tilt = -0.1 * (1 - p);
    featherAlpha = 1 - p;
    featherX = endPt.x + FEATHER_OFFSET_X;
    featherY = endPt.y + FEATHER_OFFSET_Y - 6 * easeOutCubic(p);
  } else {
    phase = 'pause';
    alpha = 0;
    featherAlpha = 0;
  }

  return {
    phase,
    x,
    y,
    pressed,
    alpha,
    tilt,
    ripple,
    trail,
    featherVisible: featherAlpha > 0.02,
    featherAlpha,
    featherX,
    featherY,
  };
}

/**
 * 绘制拖动时的柔和浅色拖尾
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x: number, y: number }>} points
 * @param {number} [alpha]
 */
export function drawPawTrail(ctx, points, alpha = 1) {
  if (!points || points.length < 2 || alpha <= 0.01) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 先画一层淡深棕底边，再叠浅奶油细轨迹，浅色鱼身与深色水面均清晰且不发白吞没爪尖
  for (let i = 1; i < points.length; i++) {
    const t = i / (points.length - 1);
    const w = 1.8 + t * 4.4;
    ctx.strokeStyle = `rgba(78, 54, 38, ${(t * 0.24 * alpha).toFixed(3)})`;
    ctx.lineWidth = w + 2;
    ctx.beginPath();
    ctx.moveTo(points[i - 1].x, points[i - 1].y);
    ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 248, 232, ${(t * 0.42 * alpha).toFixed(3)})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(points[i - 1].x, points[i - 1].y);
    ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 程序化绘本猫爪兜底（当贴图未加载或测试环境无真实 Image 时使用）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} size
 * @param {boolean} pressed
 */
function drawFallbackPaw(ctx, size, pressed) {
  const s = size * 0.5;
  ctx.save();
  if (pressed) ctx.scale(1.06, 0.92);

  // 半透明白外描边保证深浅背景均清晰
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.14, s * 0.72, s * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  // 奶油毛掌体
  ctx.fillStyle = '#fff0d8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.16, s * 0.62, s * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 四个粉色小肉垫 + 中央大肉垫
  ctx.fillStyle = '#f6a5a5';
  const toes = [
    { x: -s * 0.44, y: -s * 0.24, rx: s * 0.17, ry: s * 0.21, rot: -0.25 },
    { x: -s * 0.16, y: -s * 0.44, rx: s * 0.17, ry: s * 0.22, rot: -0.08 },
    { x: s * 0.16, y: -s * 0.44, rx: s * 0.17, ry: s * 0.22, rot: 0.08 },
    { x: s * 0.44, y: -s * 0.24, rx: s * 0.17, ry: s * 0.21, rot: 0.25 },
  ];
  for (let i = 0; i < toes.length; i++) {
    const toe = toes[i];
    ctx.save();
    ctx.translate(toe.x, toe.y);
    ctx.rotate(toe.rot);
    ctx.fillStyle = '#fff0d8';
    ctx.beginPath();
    ctx.ellipse(0, 0, toe.rx * 1.28, toe.ry * 1.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f6a5a5';
    ctx.beginPath();
    ctx.ellipse(0, 0, toe.rx * 0.85, toe.ry * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.ellipse(0, s * 0.14, s * 0.34, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 绘制猫爪指示器（优先用 DS-16 贴图，未加载时回退程序猫爪）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   x: number,
 *   y: number,
 *   size?: number,
 *   pressed?: boolean,
 *   alpha?: number,
 *   tilt?: number,
 *   ripple?: number,
 *   label?: string,
 * }} opts
 */
export function drawGuidePaw(ctx, opts) {
  const alpha = opts.alpha != null ? opts.alpha : 1;
  if (alpha <= 0.01) return;
  const size = opts.size || 46;
  const pressed = Boolean(opts.pressed);
  const tilt = opts.tilt || 0;
  const ripple = opts.ripple || 0;
  const label = opts.label || '';
  const labelPos = opts.labelPos || 'below';
  const arrowDir = opts.arrowDir || 0;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // 按下/松开双色紧致波纹（深棕外缘 + 暖白内环，收住白亮范围，在浅色鱼身上清晰不吞没爪尖）
  if (ripple > 0.01 && ripple < 0.99) {
    const r = size * (0.18 + ripple * 0.30);
    const fade = 1 - ripple;
    ctx.strokeStyle = `rgba(74, 50, 34, ${(fade * 0.56).toFixed(3)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(opts.x, opts.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 248, 224, ${(fade * 0.72).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(opts.x, opts.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 贴地深棕阴影（悬停下移更柔和，按下贴紧更浓重，让悬停 / 按下 / 拖动轮廓分明）
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.rotate(tilt);
  ctx.fillStyle = pressed ? 'rgba(42, 26, 16, 0.38)' : 'rgba(42, 26, 16, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, pressed ? size * 0.06 : size * 0.14, size * (pressed ? 0.33 : 0.30), size * (pressed ? 0.20 : 0.16), 0, 0, Math.PI * 2);
  ctx.fill();

  const img = getUiImage(pressed ? 'guide_paw_press' : 'guide_paw_open');
  if (img && img.width > 0) {
    const sx = pressed ? 1.07 : 1.0;
    const sy = pressed ? 0.90 : 1.0;
    ctx.scale(sx, sy);
    ctx.shadowColor = 'rgba(42, 26, 16, 0.46)';
    ctx.shadowBlur = pressed ? 3 : 6;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = pressed ? 1 : 3;
    ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
  } else {
    drawFallbackPaw(ctx, size, pressed);
  }
  ctx.restore();

  // 可选两字动词标签（支持置顶避免压蓄力条/进度条；遛鱼时可附带方向箭头）
  if (label) {
    const displayLabel = arrowDir > 0 ? `${label} →` : arrowDir < 0 ? `← ${label}` : label;
    const pillW = arrowDir !== 0 ? 58 : 46;
    const pillH = 20;
    const px = opts.x - pillW * 0.5;
    const py = labelPos === 'above' ? opts.y - size * 0.5 - pillH - 4 : opts.y + size * 0.5 + 4;
    ctx.fillStyle = 'rgba(92, 70, 54, 0.86)';
    ctx.beginPath();
    const r = 10;
    ctx.moveTo(px + r, py);
    ctx.arcTo(px + pillW, py, px + pillW, py + pillH, r);
    ctx.arcTo(px + pillW, py + pillH, px, py + pillH, r);
    ctx.arcTo(px, py + pillH, px, py, r);
    ctx.arcTo(px, py, px + pillW, py, r);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff9ee';
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayLabel, opts.x, py + pillH * 0.5 + 0.5);
  }

  ctx.restore();
}

/**
 * 绘制撸鱼示范时的腮红亮起与飘出小爱心（绘制在鱼脸中上方，避免被下方猫爪遮住）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} targetX
 * @param {number} targetY
 * @param {number} blushAlpha
 * @param {number} heartProgress
 */
export function drawPetRewardOverlay(ctx, targetX, targetY, blushAlpha, heartProgress) {
  if (blushAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp(blushAlpha * 0.72, 0, 1);
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath();
    ctx.ellipse(targetX - 11, targetY - 2, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.ellipse(targetX + 11, targetY - 2, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (heartProgress > 0.01 && heartProgress < 0.99) {
    const hx = targetX + Math.sin(heartProgress * Math.PI * 2) * 5;
    const hy = targetY - 18 - heartProgress * 28;
    const hAlpha = heartProgress < 0.2 ? heartProgress / 0.2 : 1 - clamp((heartProgress - 0.55) / 0.45, 0, 1);
    const scale = 0.7 + 0.4 * Math.sin(Math.min(1, heartProgress * 2.2) * Math.PI * 0.5);
    ctx.save();
    ctx.globalAlpha = clamp(hAlpha, 0, 1);
    ctx.translate(hx, hy);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ff6b8b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.bezierCurveTo(-8, -2, -8, -9, -3.5, -9);
    ctx.bezierCurveTo(-1, -9, 0, -6.5, 0, -5.5);
    ctx.bezierCurveTo(0, -6.5, 1, -9, 3.5, -9);
    ctx.bezierCurveTo(8, -9, 8, -2, 0, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * 绘制首次抛竿示范用的迷你蓄力示意条（放在猫爪正上方，直观表达按住蓄力）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} fill 0..1
 * @param {number} alpha
 */
export function drawCastGhostChargeBar(ctx, cx, cy, fill, alpha) {
  if (alpha <= 0.01 || fill <= 0.01) return;
  const bw = 96;
  const bh = 10;
  const x = cx - bw * 0.5;
  const y = cy;
  const r = 5;
  ctx.save();
  ctx.globalAlpha = clamp(alpha * 0.92, 0, 1);
  ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + bw, y, x + bw, y + bh, r);
  ctx.arcTo(x + bw, y + bh, x, y + bh, r);
  ctx.arcTo(x, y + bh, x, y, r);
  ctx.arcTo(x, y, x + bw, y, r);
  ctx.closePath();
  ctx.fill();
  // 金色完美区
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(x + bw * 0.72, y + 1.5, bw * 0.18, bh - 3);
  // 蓄力条填充
  const fw = Math.max(6, (bw - 3) * clamp(fill, 0, 1));
  ctx.fillStyle = '#f28482';
  ctx.beginPath();
  ctx.moveTo(x + 1.5 + 3.5, y + 1.5);
  ctx.arcTo(x + 1.5 + fw, y + 1.5, x + 1.5 + fw, y + bh - 1.5, 3.5);
  ctx.arcTo(x + 1.5 + fw, y + bh - 1.5, x + 1.5, y + bh - 1.5, 3.5);
  ctx.arcTo(x + 1.5, y + bh - 1.5, x + 1.5, y + 1.5, 3.5);
  ctx.arcTo(x + 1.5, y + 1.5, x + 1.5 + fw, y + 1.5, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
