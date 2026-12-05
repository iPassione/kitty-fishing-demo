import { ICE_HOLES, getIceHoleIndex } from '../core/iceFishing.js?v=e72585b2';

function clamp(value, lo = 0, hi = 1) {
  return Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : lo));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOut(t) {
  return 1 - (1 - t) ** 2;
}

export function resolveCastDistance(engine) {
  if (Number.isFinite(engine.castDistance)) return clamp(engine.castDistance);
  // 旧核心将蓄力写成 bobberDepth = 0.48 + power * 0.3；恢复距离后交给同一套投影。
  return clamp(Number.isFinite(engine.bobberDepth) ? (engine.bobberDepth - 0.48) / 0.3 : engine.chargePower);
}

// Guide and auto-cast projections reserve the end of their animation for the ice slide.
export function projectIceCast(progress, distance, flightPortion) {
  const flight = clamp(progress / flightPortion);
  return {
    castIceHole: getIceHoleIndex(distance),
    castEase: 1 - (1 - flight) ** 3,
    iceSlideProgress: clamp((progress - flightPortion) / (1 - flightPortion)),
  };
}

export function getCastTrajectory(engine, width, height, tip = { x: width * 0.45, y: height * 0.28 }) {
  const distance = resolveCastDistance(engine);
  const waterTop = height * 0.44;
  const depth = distance ** 0.8;
  const hole = ICE_HOLES[engine.castIceHole];
  const iceX = width * lerp(0.56, 0.77, depth);
  const iceY = lerp(height * 0.72, height * 0.49, depth);
  const land = hole ? { x: hole.x * width, y: hole.y * height }
    : { x: width * lerp(0.6, 0.68, depth), y: lerp(height * 0.78, waterTop + height * 0.06, depth) };
  const isFlying = engine.phase === 'casting';
  const progress = clamp(Number.isFinite(engine.castEase) ? engine.castEase : engine.castProgress);
  const pull = engine.phase === 'reeling' ? clamp(engine.reelProgress) * 0.88 : 0;
  const scale = lerp(1, 0.45, depth);
  const time = Number.isFinite(engine.time) ? engine.time : 0;
  const nibble = clamp(engine.nibblePulse);
  const wave = engine.phase === 'biting' ? 9 + Math.sin(time * 28) * 3 : nibble * 7 + Math.sin(time * 3.2) * 2.5;
  if (hole && isFlying && progress === 1) {
    const slide = clamp(engine.iceSlideProgress);
    const travel = easeOut(slide);
    const bounce = Math.sin(Math.PI * clamp(slide / 0.58)) * Math.min(width, height) * 0.034;
    return { x: lerp(iceX, land.x, travel), y: lerp(iceY, land.y, travel) - bounce, scale, land, distance, shadow: null };
  }
  if (!isFlying) {
    return {
      x: lerp(land.x, width * 0.56, pull), y: lerp(land.y, height * 0.82, pull) + wave * scale * (hole ? 0.4 : 1),
      scale: lerp(scale, 1, pull), land, distance, shadow: null,
    };
  }
  const apex = Number.isFinite(engine.castApex) ? clamp(engine.castApex) : distance;
  const arch = 4 * progress * (1 - progress) * Math.min(160, height * lerp(0.08, 0.21, apex));
  const flightX = hole ? iceX : land.x;
  const flightY = hole ? iceY : land.y;
  const x = lerp(tip.x, flightX, progress);
  return {
    x, y: lerp(tip.y, flightY, progress) - arch, scale: lerp(1, scale, progress), land, distance,
    shadow: { x: lerp(width * 0.56, flightX, progress), y: lerp(height * 0.83, flightY, progress),
      alpha: lerp(0.09, 0.26, progress), scale: lerp(0.65, scale, progress) },
  };
}

/** 垂直重力下的悬链线近似，端点固定在竿尖与浮漂。 */
export function getFishingLinePoint(t, tip, bobber, sag) {
  const flat = (Math.cosh(1.4) - Math.cosh((2 * t - 1) * 1.4)) / (Math.cosh(1.4) - 1);
  return { x: lerp(tip.x, bobber.x, t), y: lerp(tip.y, bobber.y, t) + sag * flat };
}

export function getLineSag(phase, tension, landingAge, progress) {
  if (phase === 'casting') return 11 + 26 * Math.sin(clamp(progress) * Math.PI);
  if (phase === 'reeling') return lerp(16, 1.2, clamp(tension));
  return 7 + 13 * Math.exp(-Math.max(0, landingAge) * 7);
}

export function getLandingPerspective(distance) {
  return { ripple: lerp(1.35, 0.62, distance), flatten: lerp(0.48, 0.26, distance), splash: lerp(1.22, 0.56, distance) };
}

export class CastCamera {
  constructor() {
    this.zoom = 1;
    this.pan = 0;
    this.zoomSpeed = 0;
    this.panSpeed = 0;
    this.phase = 'idle';
    this.landingAge = Infinity;
  }

  update(engine, dt, width, height) {
    const step = clamp(dt, 0, 0.05);
    const casting = engine.phase === 'casting';
    const justLanded = this.phase === 'casting' && engine.phase === 'waiting';
    this.phase = engine.phase;
    this.landingAge = casting ? Infinity : justLanded ? 0 : this.landingAge + step;
    if (engine.phase === 'waiting' && Number.isFinite(engine.landedAt) && engine.landedAt >= 0 &&
        Number.isFinite(engine.time) && engine.time >= engine.landedAt) {
      this.landingAge = engine.time - engine.landedAt;
    }
    const distance = resolveCastDistance(engine);
    const progress = clamp(engine.castProgress);
    const distanceScale = lerp(0.45, 1, distance);
    let emphasis = 0;
    if (casting) {
      // 出手推近，飞行中略拉远，落水时短暂停住。
      emphasis = 0.48 + 0.52 * Math.sin(Math.PI * Math.sqrt(progress));
    } else if (engine.phase === 'waiting' && this.landingAge < 0.17) {
      emphasis = 0.48;
    }
    const zoomTarget = 1 + 0.085 * distanceScale * emphasis;
    const panTarget = height * 0.023 * distance * emphasis;
    this.zoomSpeed = (this.zoomSpeed + (zoomTarget - this.zoom) * 145 * step) * Math.exp(-18 * step);
    this.panSpeed = (this.panSpeed + (panTarget - this.pan) * 145 * step) * Math.exp(-18 * step);
    this.zoom = clamp(this.zoom + this.zoomSpeed * step, 1, 1.12);
    this.pan += this.panSpeed * step;
    // 相机上移时画面下移，限制在裁切边缘内，让背景始终铺满。
    const x = -width * (this.zoom - 1) / 2;
    const margin = height * (this.zoom - 1);
    const y = -margin / 2 + clamp(this.pan, -margin / 2, margin / 2);
    return { x, y, scale: this.zoom, justLanded, landingAge: this.landingAge };
  }
}
