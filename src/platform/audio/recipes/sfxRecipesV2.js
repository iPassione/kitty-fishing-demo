// @ts-check
/**
 * GEM-03 扩充音效纯 JS PCM 配方（纯程序合成，零音频文件体积）：
 * - 抛竿与落水：cast_light / cast_heavy / splash_near / splash_far
 * - 遛鱼手感：reel_ratchet / struggle_warn / perfect_hook
 * - 小猫表情叫声：kitty_yawn / kitty_cheer / kitty_sad
 * - 生态缸生命互动：purr_loop（无缝循环）/ fish_eat / fish_bubble / fish_snore / fish_stretch
 * - 稀有度演出：golden_shimmer / catch_legendary / catch_mythic
 * 统一签名：render(sampleRate) => Float32Array（单声道，[-1, 1]）
 */
import {
  applyCozyReverb,
  Biquad,
  createRng,
  finalizeBuffer,
  foldLoopTail,
  padEnv,
  removeDcBlock,
  sineTriWave,
  smoothEnv,
  softSaw,
} from '../dsp.js?v=e72585b2';
import { SFX_RECIPES } from './sfxRecipes.js?v=e72585b2';

/**
 * 辅助：向目标缓冲区叠加带音高滑变的柔和声部
 * @param {Float32Array} out
 * @param {number} sr
 * @param {number} startSec
 * @param {number} durSec
 * @param {(u: number, t: number) => number} freqFn
 * @param {(t: number, dur: number) => number} ampFn
 * @param {(phase: number) => number} [waveFn]
 */
function addVoice(out, sr, startSec, durSec, freqFn, ampFn, waveFn = Math.sin) {
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const len = Math.floor(durSec * sr);
  const i1 = Math.min(out.length, i0 + len);
  let phase = 0;
  for (let i = i0; i < i1; i++) {
    const t = (i - i0) / sr;
    const u = Math.min(1, t / Math.max(0.0001, durSec));
    const freq = Math.min(sr * 0.43, Math.max(20, freqFn(u, t)));
    phase += (2 * Math.PI * freq) / sr;
    out[i] += waveFn(phase) * ampFn(t, durSec);
  }
}

/** 辅助：晶莹水泡音 */
function addBubble(out, sr, startSec, durSec, fStart, fEnd, peak) {
  const ratio = Math.max(0.25, fEnd / Math.max(40, fStart));
  addVoice(
    out,
    sr,
    startSec,
    durSec,
    (u) => fStart * Math.pow(ratio, Math.pow(u, 0.85)),
    (t) => smoothEnv(t, 0.004, durSec * 0.34) * peak,
    (p) => Math.sin(p) * 0.88 + Math.sin(2 * p) * 0.12
  );
}

/** 辅助：温暖钟琴 / 星铃音 */
function addChime(out, sr, startSec, durSec, f0, peak, decaySec, overtoneRatio = 2.756, overtoneMix = 0.22) {
  addVoice(
    out,
    sr,
    startSec,
    durSec,
    () => f0,
    (t) => smoothEnv(t, 0.004, decaySec) * peak,
    (p) => Math.sin(p) * 0.8 + sineTriWave(p) * 0.12 + Math.sin(2 * p) * 0.08
  );
  if (f0 * overtoneRatio < sr * 0.43 && overtoneMix > 0) {
    addVoice(
      out,
      sr,
      startSec,
      Math.min(durSec, decaySec * 1.4),
      () => f0 * overtoneRatio,
      (t) => smoothEnv(t, 0.002, decaySec * 0.32) * (peak * overtoneMix)
    );
  }
}

// ==================== 1. 抛竿与落水 ====================

/** 轻抛破风声：短促轻盈 */
export function renderCastLight(sr = 22050) {
  const dur = 0.19;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2101);
  const airBpf = new Biquad('bandpass', sr, 1300, 1.5);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const arc = Math.sin(Math.PI * Math.pow(u, 0.85)) * Math.exp(-u * 1.3);
    airBpf.tune(980 + Math.sin(u * Math.PI) * 980, 1.5);
    out[i] += airBpf.process(rng() * 2 - 1) * arc * 0.65;
  }
  addVoice(
    out,
    sr,
    0.003,
    0.11,
    (u) => 220 * Math.pow(1.65, u),
    (t) => smoothEnv(t, 0.005, 0.036) * 0.32,
    (p) => Math.sin(p) * 0.85 + sineTriWave(p) * 0.15
  );
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.56, fadeInSec: 0.003, fadeOutSec: 0.014 });
}

/** 蓄力重抛破风声：宽频呼啸 + 饱满竹竿弹性甩出 */
export function renderCastHeavy(sr = 22050) {
  const dur = 0.36;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2102);
  const lowBpf = new Biquad('bandpass', sr, 360, 1.15);
  const highBpf = new Biquad('bandpass', sr, 1600, 1.45);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const arc = Math.sin(Math.PI * Math.pow(u, 0.72)) * Math.exp(-u * 0.9);
    lowBpf.tune(240 + Math.sin(u * Math.PI) * 680, 1.15);
    highBpf.tune(850 + Math.sin(u * Math.PI) * 1950, 1.45);
    const n = rng() * 2 - 1;
    out[i] += (lowBpf.process(n) * 0.72 + highBpf.process(n) * 0.48) * arc;
  }
  addVoice(
    out,
    sr,
    0.005,
    0.22,
    (u) => 130 * Math.pow(2.3, Math.pow(u, 0.78)),
    (t) => smoothEnv(t, 0.008, 0.07) * 0.42,
    (p) => Math.sin(p) * 0.78 + sineTriWave(p) * 0.22
  );
  addBubble(out, sr, 0.01, 0.06, 260, 520, 0.16);
  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.78, fadeInSec: 0.004, fadeOutSec: 0.02 });
}

/** 近处落水：饱满浑厚水泡 + 丰润水花 */
export function renderSplashNear(sr = 22050) {
  const dur = 0.38;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2103);
  const bpf = new Biquad('bandpass', sr, 1650, 0.85);
  addBubble(out, sr, 0.0, 0.145, 118, 410, 0.66);
  const sprayLen = Math.min(out.length, Math.floor(sr * 0.28));
  for (let i = 0; i < sprayLen; i++) {
    const t = i / sr;
    const u = t / 0.28;
    bpf.tune(1950 - u * 1250, 0.85);
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.006, 0.07) * 0.62;
  }
  addBubble(out, sr, 0.052, 0.085, 420, 780, 0.28);
  addBubble(out, sr, 0.11, 0.08, 620, 980, 0.18);
  applyCozyReverb(out, sr, { wet: 0.16, feedback: 0.22, dampHz: 2100, scale: 0.6 });
  removeDcBlock(out, sr, 30);
  return finalizeBuffer(out, sr, { targetPeak: 0.78, fadeInSec: 0.003, fadeOutSec: 0.022 });
}

/** 远处落水：更轻、更脆、偏高频的远距离水滴入水 */
export function renderSplashFar(sr = 22050) {
  const dur = 0.26;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2104);
  const bpf = new Biquad('bandpass', sr, 2900, 1.35);
  addBubble(out, sr, 0.0, 0.085, 340, 880, 0.44);
  const sprayLen = Math.min(out.length, Math.floor(sr * 0.14));
  for (let i = 0; i < sprayLen; i++) {
    const t = i / sr;
    const u = t / 0.14;
    bpf.tune(3200 - u * 1300, 1.35);
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.003, 0.036) * 0.42;
  }
  addBubble(out, sr, 0.042, 0.06, 980, 1520, 0.22);
  addBubble(out, sr, 0.085, 0.055, 1180, 1740, 0.14);
  applyCozyReverb(out, sr, { wet: 0.22, feedback: 0.26, dampHz: 3200, scale: 0.85 });
  removeDcBlock(out, sr, 50);
  return finalizeBuffer(out, sr, { targetPeak: 0.56, fadeInSec: 0.002, fadeOutSec: 0.02 });
}

// ==================== 2. 遛鱼手感 ====================

/** 收线棘轮声：清脆温润木质双齿轻叩（支持随收线速度变调） */
export function renderReelRatchet(sr = 22050) {
  const dur = 0.11;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2201);
  const bpf = new Biquad('bandpass', sr, 1850, 2.0);
  for (const offset of [0.0, 0.028]) {
    const i0 = Math.floor(offset * sr);
    const len = Math.floor(0.014 * sr);
    for (let i = i0; i < Math.min(out.length, i0 + len); i++) {
      const t = (i - i0) / sr;
      out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.001, 0.0035) * 0.34;
    }
    addVoice(
      out,
      sr,
      offset + 0.001,
      0.032,
      (u) => (offset === 0 ? 780 : 860) - 290 * u,
      (t) => smoothEnv(t, 0.0015, 0.0085) * 0.52,
      (p) => Math.sin(p) * 0.82 + sineTriWave(p) * 0.18
    );
  }
  removeDcBlock(out, sr, 50);
  return finalizeBuffer(out, sr, { targetPeak: 0.5, fadeInSec: 0.0015, fadeOutSec: 0.014 });
}

/** 挣扎预警音：低频水面翻涌 + 紧凑两声柔和警示 */
export function renderStruggleWarn(sr = 22050) {
  const dur = 0.34;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2202);
  const lowBpf = new Biquad('bandpass', sr, 240, 1.3);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] += lowBpf.process(rng() * 2 - 1) * smoothEnv(t, 0.015, 0.11) * 0.34;
  }
  // 两声紧凑提醒音（D5 -> F5，辨识度高但温润不刺耳）
  addVoice(
    out,
    sr,
    0.0,
    0.13,
    (u) => 587.33 + 18 * Math.sin(u * Math.PI),
    (t) => smoothEnv(t, 0.006, 0.048) * 0.48,
    (p) => Math.sin(p) * 0.78 + sineTriWave(p) * 0.22
  );
  addVoice(
    out,
    sr,
    0.115,
    0.18,
    (u) => 698.46 + 24 * Math.sin(u * Math.PI),
    (t) => smoothEnv(t, 0.006, 0.068) * 0.56,
    (p) => Math.sin(p) * 0.78 + sineTriWave(p) * 0.22
  );
  addBubble(out, sr, 0.02, 0.09, 180, 340, 0.24);
  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.72, fadeInSec: 0.003, fadeOutSec: 0.02 });
}

/** Perfect 提竿：爽脆清亮的星铃三连上行 */
export function renderPerfectHook(sr = 22050) {
  const dur = 0.44;
  const out = new Float32Array(Math.floor(sr * dur));
  addBubble(out, sr, 0.0, 0.07, 420, 920, 0.24);
  addChime(out, sr, 0.0, 0.22, 783.99, 0.46, 0.075, 2.0, 0.26);   // G5
  addChime(out, sr, 0.058, 0.24, 1046.5, 0.54, 0.088, 2.0, 0.26); // C6
  addChime(out, sr, 0.118, 0.3, 1567.98, 0.6, 0.12, 2.0, 0.22);   // G6
  applyCozyReverb(out, sr, { wet: 0.18, feedback: 0.24, dampHz: 3200, scale: 0.65 });
  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.78, fadeInSec: 0.002, fadeOutSec: 0.022 });
}

// ==================== 3. 小猫可爱小叫声 ====================

/** 小猫打哈欠：软绵绵上扬再舒展回落的轻柔哈欠声 */
export function renderKittyYawn(sr = 22050) {
  const dur = 0.48;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2301);
  const f1 = new Biquad('bandpass', sr, 520, 2.1);
  const f2 = new Biquad('bandpass', sr, 1350, 2.5);
  const air = new Biquad('bandpass', sr, 1900, 1.3);
  const warmth = new Biquad('lowpass', sr, 2400, 0.7);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const freq = u < 0.35 ? 410 + (u / 0.35) * 145 : 555 - ((u - 0.35) / 0.65) * 235;
    phase += (2 * Math.PI * freq) / sr;
    f1.tune(460 + Math.sin(u * Math.PI) * 280, 2.1);
    f2.tune(1250 + Math.sin(u * Math.PI) * 340, 2.5);
    const src = softSaw(phase);
    const breath = air.process(rng() * 2 - 1) * 0.12 * Math.sin(u * Math.PI);
    const env = padEnv(t, 0.07, 0.18, 0.14) * Math.max(0, 1 - Math.pow(u, 2.4));
    out[i] = warmth.process(f1.process(src) * 0.9 + f2.process(src) * 0.35 + Math.sin(phase) * 0.32 + breath) * env * 0.72;
  }
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.52, fadeInSec: 0.01, fadeOutSec: 0.03 });
}

/** 小猫欢呼：短促雀跃的奶猫双音上挑 */
export function renderKittyCheer(sr = 22050) {
  const dur = 0.34;
  const out = new Float32Array(Math.floor(sr * dur));
  const f1 = new Biquad('bandpass', sr, 720, 2.3);
  const f2 = new Biquad('bandpass', sr, 2050, 2.8);
  const warmth = new Biquad('lowpass', sr, 3000, 0.7);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const freq = u < 0.45 ? 540 + (u / 0.45) * 290 : 830 - ((u - 0.45) / 0.55) * 110;
    const vib = 1 + 0.016 * Math.sin(2 * Math.PI * 7 * t);
    phase += (2 * Math.PI * freq * vib) / sr;
    f1.tune(620 + u * 260, 2.3);
    f2.tune(1850 + u * 420, 2.8);
    const src = softSaw(phase);
    const env = smoothEnv(t, 0.025, 0.16) * Math.max(0, 1 - Math.pow(u, 2.2));
    out[i] = warmth.process(f1.process(src) * 1.05 + f2.process(src) * 0.46 + Math.sin(phase) * 0.35) * env * 0.75;
  }
  addChime(out, sr, 0.09, 0.18, 1046.5, 0.16, 0.065, 2.0, 0.14);
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.58, fadeInSec: 0.006, fadeOutSec: 0.024 });
}

/** 小猫失落：软萌委屈下行短叫声 */
export function renderKittySad(sr = 22050) {
  const dur = 0.36;
  const out = new Float32Array(Math.floor(sr * dur));
  const f1 = new Biquad('bandpass', sr, 540, 2.2);
  const f2 = new Biquad('bandpass', sr, 1520, 2.7);
  const warmth = new Biquad('lowpass', sr, 2500, 0.7);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const freq = 520 - 175 * Math.pow(u, 0.85);
    phase += (2 * Math.PI * freq) / sr;
    f1.tune(600 - u * 210, 2.2);
    f2.tune(1720 - u * 420, 2.7);
    const src = softSaw(phase);
    const env = smoothEnv(t, 0.032, 0.18) * Math.max(0, 1 - Math.pow(u, 2.0));
    out[i] = warmth.process(f1.process(src) * 1.0 + f2.process(src) * 0.38 + Math.sin(phase) * 0.38) * env * 0.68;
  }
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.54, fadeInSec: 0.008, fadeOutSec: 0.026 });
}

// ==================== 4. 生态缸生命互动 ====================

/** 撸鱼呼噜声（无缝循环 ~1.5s，温暖 26Hz 呼吸节律胸腔呼噜） */
export function renderPurrLoop(sr = 22050) {
  const dur = 1.5;
  const loopLen = Math.floor(sr * dur);
  const fullLen = loopLen + Math.floor(sr * 0.15);
  const full = new Float32Array(fullLen);
  const rng = createRng(2401);
  const lpf = new Biquad('lowpass', sr, 280, 0.9);
  const bodyBpf = new Biquad('bandpass', sr, 130, 1.8);

  // 整数周期频率确保首尾相位无缝对接
  const breathHz = 2 / dur; // 2 个呼吸周期 / 1.5s
  const purrHz = 39 / dur;  // 26 Hz 呼噜脉动
  const fundHz = 120 / dur; // 80 Hz 温暖低频胸腔共振

  for (let i = 0; i < fullLen; i++) {
    const t = i / sr;
    const breath = 0.55 + 0.45 * Math.sin(2 * Math.PI * breathHz * t);
    const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * purrHz * t);
    const rattle = Math.pow(pulse, 1.35);
    const tone =
      Math.sin(2 * Math.PI * fundHz * t) * 0.58 +
      Math.sin(2 * Math.PI * fundHz * 2 * t) * 0.24 +
      Math.sin(2 * Math.PI * fundHz * 3 * t) * 0.1;
    const texture = bodyBpf.process(rng() * 2 - 1) * 0.35;
    full[i] = lpf.process((tone + texture) * (0.35 + 0.65 * rattle)) * breath * 0.85;
  }

  const out = foldLoopTail(full, loopLen);
  removeDcBlock(out, sr, 22);
  // 循环缓冲保留首尾无缝平滑，不做硬归零淡出破坏循环感，只做轻度限幅
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const scale = 0.48 / peak;
    for (let i = 0; i < out.length; i++) out[i] *= scale;
  }
  return out;
}

/** 吃鱼粮：两口小鱼咀嚼轻啵 + 微小水珠 */
export function renderFishEat(sr = 22050) {
  const dur = 0.28;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2402);
  const bpf = new Biquad('bandpass', sr, 1500, 1.6);
  for (const [offset, f0, f1] of [[0.0, 440, 860], [0.095, 520, 980]]) {
    const i0 = Math.floor(offset * sr);
    const len = Math.floor(0.022 * sr);
    for (let i = i0; i < Math.min(out.length, i0 + len); i++) {
      const t = (i - i0) / sr;
      out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.002, 0.006) * 0.26;
    }
    addBubble(out, sr, offset + 0.005, 0.075, f0, f1, 0.5);
  }
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.62, fadeInSec: 0.002, fadeOutSec: 0.016 });
}

/** 吐泡泡：3 颗晶莹上升泡泡连珠 */
export function renderFishBubble(sr = 22050) {
  const dur = 0.34;
  const out = new Float32Array(Math.floor(sr * dur));
  addBubble(out, sr, 0.0, 0.085, 360, 740, 0.42);
  addBubble(out, sr, 0.072, 0.085, 490, 960, 0.5);
  addBubble(out, sr, 0.148, 0.095, 640, 1220, 0.46);
  applyCozyReverb(out, sr, { wet: 0.14, feedback: 0.2, dampHz: 2600, scale: 0.55 });
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.6, fadeInSec: 0.002, fadeOutSec: 0.018 });
}

/** 打盹轻鼾：柔和睡梦小呼吸起伏 */
export function renderFishSnore(sr = 22050) {
  const dur = 0.52;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(2404);
  const bpf = new Biquad('bandpass', sr, 380, 1.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const breath = Math.sin(Math.PI * u);
    const flutter = 0.72 + 0.28 * Math.sin(2 * Math.PI * 19 * t);
    bpf.tune(320 + 140 * Math.sin(Math.PI * u), 1.7);
    out[i] += bpf.process(rng() * 2 - 1) * breath * flutter * 0.42;
  }
  addVoice(
    out,
    sr,
    0.04,
    0.42,
    (u) => 210 + 45 * Math.sin(Math.PI * u),
    (t, d) => Math.sin((Math.PI * t) / d) * 0.36,
    (p) => Math.sin(p) * 0.88 + sineTriWave(p) * 0.12
  );
  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.46, fadeInSec: 0.015, fadeOutSec: 0.035 });
}

/** 醒来伸懒腰：慵懒上扬舒展小滑音 + 轻水波 */
export function renderFishStretch(sr = 22050) {
  const dur = 0.44;
  const out = new Float32Array(Math.floor(sr * dur));
  addVoice(
    out,
    sr,
    0.01,
    0.34,
    (u) => 310 + 270 * Math.sin(u * Math.PI * 0.55),
    (t) => padEnv(t, 0.05, 0.14, 0.12) * 0.48,
    (p) => Math.sin(p) * 0.82 + sineTriWave(p) * 0.18
  );
  addBubble(out, sr, 0.12, 0.1, 440, 820, 0.26);
  addChime(out, sr, 0.2, 0.22, 880.0, 0.22, 0.08, 2.0, 0.16);
  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.56, fadeInSec: 0.008, fadeOutSec: 0.028 });
}

// ==================== 5. 稀有度专属音效 ====================

/** 金色个体闪光音：晶莹高频星尘闪烁连音 */
export function renderGoldenShimmer(sr = 22050) {
  const dur = 0.62;
  const out = new Float32Array(Math.floor(sr * dur));
  const notes = [
    { t: 0.0, f: 1046.5, a: 0.36 },   // C6
    { t: 0.048, f: 1318.51, a: 0.42 }, // E6
    { t: 0.098, f: 1567.98, a: 0.46 }, // G6
    { t: 0.15, f: 1975.53, a: 0.44 },  // B6
    { t: 0.205, f: 2093.0, a: 0.52 },  // C7
  ];
  for (const n of notes) {
    addChime(out, sr, n.t, 0.34, n.f, n.a, 0.12, 2.0, 0.18);
  }
  applyCozyReverb(out, sr, { wet: 0.26, feedback: 0.34, dampHz: 3600, scale: 0.9 });
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.78, fadeInSec: 0.002, fadeOutSec: 0.032 });
}

/** 传说钓起和弦：温暖辉煌的 Fmaj9 -> Cmaj9 丰收竖琴和弦 */
export function renderCatchLegendary(sr = 22050) {
  const dur = 1.18;
  const out = new Float32Array(Math.floor(sr * dur));
  // 温暖低音垫
  for (const [idx, f] of [174.61, 261.63, 329.63, 392.0].entries()) {
    addVoice(
      out,
      sr,
      idx * 0.025,
      1.05,
      () => f,
      (t) => padEnv(t, 0.04, 0.38, 0.38) * 0.16,
      (p) => Math.sin(p) * 0.8 + sineTriWave(p) * 0.2
    );
  }
  // 辉煌上行琶音：F4 -> A4 -> C5 -> E5 -> G5 -> B5 -> C6 -> E6
  const arp = [
    { t: 0.0, f: 349.23, a: 0.32 },
    { t: 0.06, f: 440.0, a: 0.36 },
    { t: 0.12, f: 523.25, a: 0.4 },
    { t: 0.185, f: 659.25, a: 0.44 },
    { t: 0.255, f: 783.99, a: 0.48 },
    { t: 0.33, f: 987.77, a: 0.46 },
    { t: 0.41, f: 1046.5, a: 0.56 },
    { t: 0.495, f: 1318.51, a: 0.44 },
  ];
  for (const n of arp) {
    addChime(out, sr, n.t, 0.56, n.f, n.a, 0.22, 2.0, 0.22);
  }
  applyCozyReverb(out, sr, { wet: 0.28, feedback: 0.36, dampHz: 3000, scale: 1.0 });
  removeDcBlock(out, sr, 28);
  return finalizeBuffer(out, sr, { targetPeak: 0.84, fadeInSec: 0.004, fadeOutSec: 0.045 });
}

/** 神话钓起专属乐句：空灵奇幻的利底亚上行乐句 + 深邃星云和声垫 + 高频星尘尾韵 */
export function renderCatchMythic(sr = 22050) {
  const dur = 1.48;
  const out = new Float32Array(Math.floor(sr * dur));
  // 深邃空灵和声垫（C3 + G3 + D4 + F#4 + B4，梦幻利底亚色彩）
  for (const [idx, f] of [130.81, 196.0, 293.66, 369.99, 493.88].entries()) {
    addVoice(
      out,
      sr,
      idx * 0.03,
      1.35,
      (u) => f * (1 + 0.003 * Math.sin(u * Math.PI * 4)),
      (t) => padEnv(t, 0.08, 0.55, 0.48) * 0.14,
      (p) => Math.sin(p) * 0.78 + sineTriWave(p) * 0.22
    );
  }
  // 神话专属上行乐句：C5 -> D5 -> F#5 -> G5 -> B5 -> C6 -> D6 -> G6
  const phrase = [
    { t: 0.04, f: 523.25, a: 0.34 },
    { t: 0.14, f: 587.33, a: 0.36 },
    { t: 0.24, f: 739.99, a: 0.44 },
    { t: 0.35, f: 783.99, a: 0.46 },
    { t: 0.47, f: 987.77, a: 0.48 },
    { t: 0.58, f: 1046.5, a: 0.52 },
    { t: 0.72, f: 1174.66, a: 0.48 },
    { t: 0.86, f: 1567.98, a: 0.58 },
  ];
  for (const n of phrase) {
    addChime(out, sr, n.t, 0.58, n.f, n.a, 0.24, 2.0, 0.24);
  }
  // 顶部星尘尾韵
  addChime(out, sr, 0.96, 0.46, 1975.53, 0.26, 0.18, 2.0, 0.16);
  addChime(out, sr, 1.04, 0.42, 2093.0, 0.28, 0.18, 2.0, 0.16);

  applyCozyReverb(out, sr, { wet: 0.32, feedback: 0.42, dampHz: 3400, scale: 1.15 });
  removeDcBlock(out, sr, 25);
  return finalizeBuffer(out, sr, { targetPeak: 0.85, fadeInSec: 0.005, fadeOutSec: 0.05 });
}

/** 不耐烦的短叫（GEM-16：连点主角猫触发）：短促略带鼻音的上挑急收“喵！” */
export function renderKittyAnnoyed(sr = 22050) {
  const dur = 0.22;
  const out = new Float32Array(Math.floor(sr * dur));
  addVoice(
    out,
    sr,
    0.0,
    0.19,
    (u) => {
      const base = u < 0.35 ? 620 + (u / 0.35) * 260 : 880 - ((u - 0.35) / 0.65) * 320;
      return base * (1 + 0.03 * Math.sin(u * Math.PI * 10));
    },
    (t) => padEnv(t, 0.008, 0.085, 0.08) * 0.58,
    (p) => Math.sin(p) * 0.62 + Math.sin(p * 2) * 0.28 + Math.sin(p * 3) * 0.14
  );
  applyCozyReverb(out, sr, { wet: 0.12, feedback: 0.2, dampHz: 2400, scale: 0.6 });
  removeDcBlock(out, sr, 50);
  return finalizeBuffer(out, sr, { targetPeak: 0.76, fadeInSec: 0.003, fadeOutSec: 0.018 });
}

/** GEM-03 新增的 18 个扩充音效配方 */
export const SFX_RECIPES_V2 = {
  cast_light: renderCastLight,
  cast_heavy: renderCastHeavy,
  splash_near: renderSplashNear,
  splash_far: renderSplashFar,
  reel_ratchet: renderReelRatchet,
  struggle_warn: renderStruggleWarn,
  perfect_hook: renderPerfectHook,
  kitty_yawn: renderKittyYawn,
  kitty_cheer: renderKittyCheer,
  kitty_sad: renderKittySad,
  purr_loop: renderPurrLoop,
  fish_eat: renderFishEat,
  fish_bubble: renderFishBubble,
  fish_snore: renderFishSnore,
  fish_stretch: renderFishStretch,
  golden_shimmer: renderGoldenShimmer,
  catch_legendary: renderCatchLegendary,
  catch_mythic: renderCatchMythic,
};

/** 鱼竿升级后首次遛鱼闪光短音效（GEM-21）：清亮短促的二连风铃泛音 */
export function renderRodUpgradeShimmer(sr = 22050) {
  const dur = 0.34;
  const out = new Float32Array(Math.floor(sr * dur));
  addChime(out, sr, 0.0, 0.22, 1046.5, 0.44, 0.14, 2.0, 0.18);   // C6
  addChime(out, sr, 0.075, 0.24, 1567.98, 0.52, 0.16, 2.0, 0.2); // G6
  applyCozyReverb(out, sr, { wet: 0.2, feedback: 0.24, dampHz: 3400, scale: 0.75 });
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.76, fadeInSec: 0.002, fadeOutSec: 0.024 });
}

/** 引导猫爪轻按音效（GEM-23）：极轻柔的肉垫轻触声 */
export function renderPawPress(sr = 22050) {
  const dur = 0.095;
  const out = new Float32Array(Math.floor(sr * dur));
  addVoice(
    out,
    sr,
    0.0,
    0.075,
    (u) => 380 - 140 * Math.pow(u, 0.7),
    (t) => smoothEnv(t, 0.004, 0.022) * 0.28,
    (p) => Math.sin(p) * 0.92 + sineTriWave(p) * 0.08
  );
  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.28, fadeInSec: 0.003, fadeOutSec: 0.018 });
}

/** 全部音效配方（原有 13 个核心音效 + GEM-03 18 个扩充音效 + GEM-16 不耐烦短叫 + GEM-21 鱼竿升级闪光 + GEM-23 猫爪轻按 = 34 个） */
export const ALL_SFX_RECIPES = {
  ...SFX_RECIPES,
  ...SFX_RECIPES_V2,
  kitty_annoyed: renderKittyAnnoyed,
  rod_upgrade_shimmer: renderRodUpgradeShimmer,
  paw_press: renderPawPress,
};
