// @ts-check
/**
 * 13 个绘本风交互音效的纯 JS PCM 配方（AUDIO-02 / DEV-06）
 * - 8 个垂钓核心音效（cast/splash/nibble/bite/catch/coin/meow/escape）
 * - 3 个系统音效（feed 投喂鱼粮 / expand 生态缸扩容 / equip 换皮肤与配饰）
 * - 2 个手感反馈音效（charge 蓄力渐起 / reel_tick 收线木轮轻柔节拍）
 * 统一签名：render(sampleRate) => Float32Array（单声道，[-1, 1]）
 */
import {
  applyCozyReverb,
  Biquad,
  createRng,
  finalizeBuffer,
  removeDcBlock,
  sineTriWave,
  smoothEnv,
  softSaw,
} from '../dsp.js?v=677b0b85';

/**
 * 辅助：向目标缓冲区叠加一个带音高滑变的柔和音符
 * @param {Float32Array} out
 * @param {number} sr
 * @param {number} startSec
 * @param {number} durSec
 * @param {(u: number, t: number) => number} freqFn u ∈ [0, 1]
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

/**
 * 辅助：添加单个水泡共振音（指数上挑，丝滑水感）
 * @param {Float32Array} out
 * @param {number} sr
 * @param {number} startSec
 * @param {number} durSec
 * @param {number} fStart
 * @param {number} fEnd
 * @param {number} peak
 */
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

/**
 * 辅助：添加温暖木琴/小铃音（用于提示音与奖励音效）
 * @param {Float32Array} out
 * @param {number} sr
 * @param {number} startSec
 * @param {number} durSec
 * @param {number} f0
 * @param {number} peak
 * @param {number} decaySec
 * @param {number} [bellRatio=2.756]
 * @param {number} [bellMix=0.22]
 */
function addChimeNote(out, sr, startSec, durSec, f0, peak, decaySec, bellRatio = 2.756, bellMix = 0.22) {
  addVoice(
    out,
    sr,
    startSec,
    durSec,
    () => f0,
    (t) => smoothEnv(t, 0.004, decaySec) * peak,
    (p) => Math.sin(p) * 0.8 + sineTriWave(p) * 0.12 + Math.sin(2 * p) * 0.08
  );
  if (f0 * bellRatio < sr * 0.43 && bellMix > 0) {
    addVoice(
      out,
      sr,
      startSec,
      Math.min(durSec, decaySec * 1.4),
      () => f0 * bellRatio,
      (t) => smoothEnv(t, 0.002, decaySec * 0.3) * (peak * bellMix)
    );
  }
}

/**
 * 1. cast — 甩竿：丝滑破风双层气流 + 竹制逗猫竿弹性轻弹
 * @param {number} sr
 */
export function renderCast(sr = 22050) {
  const dur = 0.26;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(101);
  const bodyBpf = new Biquad('bandpass', sr, 520, 1.3);
  const airBpf = new Biquad('bandpass', sr, 1300, 1.6);

  // 双层空气划破风声（低中频主体 + 轻盈高频气息尾韵）
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const arc = Math.sin(Math.PI * Math.pow(u, 0.82)) * Math.exp(-u * 1.15);
    const bodyFreq = u < 0.42 ? 320 + (u / 0.42) * 720 : 1040 - ((u - 0.42) / 0.58) * 620;
    const airFreq = u < 0.48 ? 920 + (u / 0.48) * 1450 : 2370 - ((u - 0.48) / 0.52) * 1420;
    bodyBpf.tune(bodyFreq, 1.3);
    airBpf.tune(airFreq, 1.6);
    const white = rng() * 2 - 1;
    out[i] += (bodyBpf.process(white) * 0.55 + airBpf.process(white) * 0.36) * arc;
  }

  // 竹竿弹韧基音 + 极轻竹节木感瞬态
  addVoice(
    out,
    sr,
    0.004,
    0.15,
    (u) => 168 * Math.pow(1.85, Math.pow(u, 0.85)),
    (t) => smoothEnv(t, 0.008, 0.048) * 0.28,
    (p) => Math.sin(p) * 0.82 + sineTriWave(p) * 0.18
  );
  addBubble(out, sr, 0.0, 0.045, 340, 560, 0.12);

  // 整体抬高 1.55x 增益，保持破风与竹竿音色平衡并将 22050Hz 峰值稳定落在 0.42~0.55 区间
  for (let i = 0; i < out.length; i++) {
    out[i] *= 1.55;
  }

  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.68, fadeInSec: 0.004, fadeOutSec: 0.016 });
}

/**
 * 2. splash — 入水：圆润水泡共振 + 柔和飞溅水花 + 3 颗晶莹水珠 + 微空间感
 * @param {number} sr
 */
export function renderSplash(sr = 22050) {
  const dur = 0.34;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(202);
  const bpf = new Biquad('bandpass', sr, 2100, 0.9);

  // 主水泡入水空腔共振
  addBubble(out, sr, 0.0, 0.12, 148, 495, 0.54);

  // 柔和喷溅水幕（2450Hz -> 880Hz）
  const splashLen = Math.min(out.length, Math.floor(sr * 0.24));
  for (let i = 0; i < splashLen; i++) {
    const t = i / sr;
    const u = t / 0.24;
    bpf.tune(2450 - u * 1550, 0.9);
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.006, 0.058) * 0.54;
  }

  // 三颗错开跃起的清澈水珠
  addBubble(out, sr, 0.048, 0.08, 560, 960, 0.22);
  addBubble(out, sr, 0.098, 0.075, 760, 1220, 0.16);
  addBubble(out, sr, 0.15, 0.07, 940, 1420, 0.11);

  applyCozyReverb(out, sr, { wet: 0.14, feedback: 0.2, dampHz: 2400, scale: 0.55 });
  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.74, fadeInSec: 0.003, fadeOutSec: 0.02 });
}

/**
 * 3. nibble — 试探轻啄：双连灵动小水泡“啵咚”轻啄反馈
 * @param {number} sr
 */
export function renderNibble(sr = 22050) {
  const dur = 0.16;
  const out = new Float32Array(Math.floor(sr * dur));

  addBubble(out, sr, 0.0, 0.095, 385, 790, 0.58);
  addBubble(out, sr, 0.044, 0.08, 560, 930, 0.34);

  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.64, fadeInSec: 0.002, fadeOutSec: 0.014 });
}

/**
 * 4. bite — 咬钩提醒：浮漂轻拉水花 + 温暖马林巴小铃铛上行三音（高辨识度不刺耳）
 * @param {number} sr
 */
export function renderBite(sr = 22050) {
  const dur = 0.38;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(404);
  const bpf = new Biquad('bandpass', sr, 2400, 1.05);

  // 浮漂被拉入水面的俏皮水声
  addBubble(out, sr, 0.0, 0.085, 220, 520, 0.34);
  const splashLen = Math.min(out.length, Math.floor(sr * 0.15));
  for (let i = 0; i < splashLen; i++) {
    const t = i / sr;
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.004, 0.04) * 0.24;
  }

  // 温暖马林巴 + 铃铛泛音上行双/三音
  addChimeNote(out, sr, 0.0, 0.24, 659.25, 0.54, 0.08, 2.756, 0.28);   // E5
  addChimeNote(out, sr, 0.072, 0.26, 987.77, 0.62, 0.09, 2.756, 0.26); // B5
  addChimeNote(out, sr, 0.138, 0.22, 1318.5, 0.42, 0.085, 2.0, 0.22);  // E6

  applyCozyReverb(out, sr, { wet: 0.16, feedback: 0.24, dampHz: 2800, scale: 0.65 });
  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.82, fadeInSec: 0.002, fadeOutSec: 0.022 });
}

/**
 * 5. catch — 钓起成功：跃水微光水花 + 温暖 Cmaj9 舒展琶音 + 丰收星铃余韵
 * @param {number} sr
 */
export function renderCatch(sr = 22050) {
  const dur = 0.92;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(505);
  const bpf = new Biquad('bandpass', sr, 2300, 1.0);

  // 提竿出水轻水花
  addBubble(out, sr, 0.0, 0.09, 260, 620, 0.22);
  const sprayLen = Math.min(out.length, Math.floor(sr * 0.12));
  for (let i = 0; i < sprayLen; i++) {
    const t = i / sr;
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.004, 0.032) * 0.16;
  }

  // 底层温暖毛毡和声垫（C4 + G4 + D5）
  for (const [idx, padFreq] of [261.63, 392.0, 587.33].entries()) {
    addVoice(
      out,
      sr,
      idx * 0.018,
      0.82,
      () => padFreq,
      (t) => smoothEnv(t, 0.035, 0.3) * 0.13,
      (p) => Math.sin(p) * 0.82 + sineTriWave(p) * 0.18
    );
  }

  // 主琶音：C5 -> E5 -> G5 -> B5 -> C6
  const notes = [
    { t: 0.0, f: 523.25, a: 0.4 },
    { t: 0.065, f: 659.25, a: 0.42 },
    { t: 0.135, f: 783.99, a: 0.45 },
    { t: 0.21, f: 987.77, a: 0.42 },
    { t: 0.295, f: 1046.5, a: 0.56 },
  ];

  for (const n of notes) {
    addChimeNote(out, sr, n.t, 0.48, n.f, n.a, 0.17, 2.0, 0.2);
  }

  // 顶部星铃微光尾韵（E6 + G6）
  addChimeNote(out, sr, 0.35, 0.4, 1318.51, 0.2, 0.13, 2.0, 0.15);
  addChimeNote(out, sr, 0.42, 0.38, 1567.98, 0.15, 0.12, 2.0, 0.12);

  applyCozyReverb(out, sr, { wet: 0.22, feedback: 0.3, dampHz: 2700, scale: 0.85 });
  removeDcBlock(out, sr, 30);
  return finalizeBuffer(out, sr, { targetPeak: 0.82, fadeInSec: 0.003, fadeOutSec: 0.035 });
}

/**
 * 6. coin — 贝壳币 / 咕噜币：清脆瓷贝轻碰“叮铃” + 轻暖微光
 * @param {number} sr
 */
export function renderCoin(sr = 22050) {
  const dur = 0.3;
  const out = new Float32Array(Math.floor(sr * dur));

  addChimeNote(out, sr, 0.0, 0.2, 987.77, 0.5, 0.062, 2.5, 0.24);   // B5
  addChimeNote(out, sr, 0.06, 0.22, 1318.51, 0.6, 0.072, 2.5, 0.22); // E6

  applyCozyReverb(out, sr, { wet: 0.12, feedback: 0.18, dampHz: 3000, scale: 0.5 });
  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.72, fadeInSec: 0.002, fadeOutSec: 0.02 });
}

/**
 * 7. meow — 小猫撒娇喵呜：鼻腔闭口起音 + 柔和三共振峰 + 奶猫尾韵轻颤
 * @param {number} sr
 */
export function renderMeow(sr = 22050) {
  const dur = 0.42;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(707);
  const f1Filter = new Biquad('bandpass', sr, 650, 2.3);
  const f2Filter = new Biquad('bandpass', sr, 1900, 3.0);
  const breathFilter = new Biquad('bandpass', sr, 2250, 1.4);
  const warmth = new Biquad('lowpass', sr, 3050, 0.68);

  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;

    // 幼猫撒娇音高曲线：轻柔起音(465) → 扬起抬头(685) → 撒娇回落(425)
    let baseFreq;
    if (u < 0.34) {
      const k = u / 0.34;
      baseFreq = 465 + (685 - 465) * Math.sin(k * Math.PI * 0.5);
    } else {
      const k = (u - 0.34) / 0.66;
      baseFreq = 685 - (685 - 425) * Math.pow(k, 1.55);
    }
    const vibrato = 1 + 0.013 * Math.sin(2 * Math.PI * 5.4 * t);
    phase += (2 * Math.PI * baseFreq * vibrato) / sr;

    // 前 50ms 鼻腔过渡，随后自然张开到 "i-a-o"
    const mouthOpen = Math.min(1, Math.max(0, (t - 0.028) / 0.078));
    const f1 = 430 + mouthOpen * (470 * Math.sin(Math.PI * Math.min(1, u * 1.1)));
    const f2 = 1580 + mouthOpen * (680 * (1 - u * 0.62));
    f1Filter.tune(f1, 2.3);
    f2Filter.tune(f2, 3.0);

    const src = softSaw(phase);
    const breath = breathFilter.process(rng() * 2 - 1) * 0.045 * mouthOpen;
    const voice = f1Filter.process(src) * 1.2 + f2Filter.process(src) * 0.52 + Math.sin(phase) * 0.38 + breath;

    const env = smoothEnv(t, 0.045, 0.24) * Math.pow(Math.max(0, 1 - Math.max(0, u - 0.32) / 0.68), 1.3);
    out[i] = warmth.process(voice) * env * 0.72;
  }

  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.58, fadeInSec: 0.008, fadeOutSec: 0.028 });
}

/**
 * 8. escape — 跑鱼：俏皮温和的下行双音 + 摆尾滑水气泡（不刺耳、无挫败感）
 * @param {number} sr
 */
export function renderEscape(sr = 22050) {
  const dur = 0.38;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(808);
  const bpf = new Biquad('bandpass', sr, 1350, 1.0);

  // 第一音：G4 → E4 轻滑
  addVoice(
    out,
    sr,
    0.0,
    0.15,
    (u) => 392.0 - 62.4 * Math.pow(u, 0.9),
    (t) => smoothEnv(t, 0.008, 0.068) * 0.44,
    (p) => Math.sin(p) * 0.84 + sineTriWave(p) * 0.16
  );
  // 第二音：E4 → C4 温柔落下
  addVoice(
    out,
    sr,
    0.11,
    0.22,
    (u) => 329.63 - 68.0 * Math.pow(u, 0.9),
    (t) => smoothEnv(t, 0.008, 0.098) * 0.42,
    (p) => Math.sin(p) * 0.86 + sineTriWave(p) * 0.14
  );
  // 摆尾水花与溜走小气泡
  for (let i = Math.floor(sr * 0.055); i < Math.floor(sr * 0.24); i++) {
    const t = i / sr - 0.055;
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.006, 0.048) * 0.22;
  }
  addBubble(out, sr, 0.12, 0.07, 480, 320, 0.14);

  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.68, fadeInSec: 0.004, fadeOutSec: 0.022 });
}

/**
 * 9. feed — 投喂猫猫鱼粮：轻撒鱼粮颗粒落水声 + 饱腹增产开心双音叮咚
 * @param {number} sr
 */
export function renderFeed(sr = 22050) {
  const dur = 0.42;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(919);
  const bpf = new Biquad('bandpass', sr, 1450, 1.4);

  const pellets = [
    { t: 0.0, noiseHz: 1250, f0: 520, f1: 880, a: 0.28 },
    { t: 0.044, noiseHz: 1480, f0: 640, f1: 1040, a: 0.3 },
    { t: 0.088, noiseHz: 1680, f0: 760, f1: 1180, a: 0.26 },
  ];
  for (const p of pellets) {
    const i0 = Math.floor(p.t * sr);
    const len = Math.floor(0.025 * sr);
    bpf.tune(p.noiseHz, 1.4);
    for (let i = i0; i < Math.min(out.length, i0 + len); i++) {
      const t = (i - i0) / sr;
      out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.002, 0.007) * 0.24;
    }
    addBubble(out, sr, p.t + 0.006, 0.065, p.f0, p.f1, p.a);
  }

  // 触发猫猫鱼粮加成的愉悦上行双音（G5 -> C6）
  addChimeNote(out, sr, 0.13, 0.22, 783.99, 0.44, 0.08, 2.0, 0.22);
  addChimeNote(out, sr, 0.205, 0.2, 1046.5, 0.54, 0.095, 2.0, 0.24);

  applyCozyReverb(out, sr, { wet: 0.15, feedback: 0.22, dampHz: 2600, scale: 0.65 });
  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.78, fadeInSec: 0.002, fadeOutSec: 0.022 });
}

/**
 * 10. expand — 生态缸扩容：玻璃空间澄澈微光 + 五度上扬解锁和弦
 * @param {number} sr
 */
export function renderExpand(sr = 22050) {
  const dur = 0.58;
  const out = new Float32Array(Math.floor(sr * dur));

  // 柔和玻璃水波扩展铺底（C4 + G4）
  for (const [idx, freq] of [261.63, 392.0].entries()) {
    addVoice(
      out,
      sr,
      idx * 0.02,
      0.5,
      () => freq,
      (t) => smoothEnv(t, 0.028, 0.19) * 0.15,
      (p) => Math.sin(p) * 0.82 + sineTriWave(p) * 0.18
    );
  }
  addBubble(out, sr, 0.01, 0.12, 320, 760, 0.18);

  // 扩容解锁上行四音（G4 -> C5 -> G5 -> C6）
  const chimes = [
    { t: 0.0, f: 392.0, a: 0.34 },
    { t: 0.065, f: 523.25, a: 0.42 },
    { t: 0.135, f: 783.99, a: 0.46 },
    { t: 0.215, f: 1046.5, a: 0.55 },
  ];
  for (const c of chimes) {
    addChimeNote(out, sr, c.t, 0.34, c.f, c.a, 0.13, 3.0, 0.16);
  }

  applyCozyReverb(out, sr, { wet: 0.22, feedback: 0.28, dampHz: 2800, scale: 0.85 });
  removeDcBlock(out, sr, 35);
  return finalizeBuffer(out, sr, { targetPeak: 0.8, fadeInSec: 0.003, fadeOutSec: 0.028 });
}

/**
 * 11. equip — 换皮肤/帽子/围巾：轻柔织物摩挲 + 可爱小铃铛搭扣声
 * @param {number} sr
 */
export function renderEquip(sr = 22050) {
  const dur = 0.24;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(1103);
  const bpf = new Biquad('bandpass', sr, 1500, 1.2);

  // 轻柔布料/毛线刷过声
  const rustleLen = Math.min(out.length, Math.floor(sr * 0.085));
  for (let i = 0; i < rustleLen; i++) {
    const t = i / sr;
    const u = t / 0.085;
    bpf.tune(1150 + u * 1150, 1.2);
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.008, 0.028) * 0.24;
  }

  // 小铃铛搭扣双音（E5 -> A5）
  addChimeNote(out, sr, 0.018, 0.14, 659.25, 0.46, 0.048, 2.0, 0.22);
  addChimeNote(out, sr, 0.072, 0.15, 880.0, 0.56, 0.058, 2.0, 0.26);

  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.72, fadeInSec: 0.002, fadeOutSec: 0.018 });
}

/**
 * 12. charge — 抛竿蓄力渐起：温暖竹木张力渐升 + 轻柔毛线滑动气息（轻量、低干扰）
 * @param {number} sr
 */
export function renderCharge(sr = 22050) {
  const dur = 0.42;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(1201);
  const airBpf = new Biquad('bandpass', sr, 680, 1.4);

  /** @param {number} t */
  const swellEnv = (t) => {
    const u = Math.min(1, Math.max(0, t / dur));
    if (u < 0.76) {
      const s = Math.sin((u / 0.76) * Math.PI * 0.5);
      return s * s;
    }
    const r = (u - 0.76) / 0.24;
    return 0.5 * (1 + Math.cos(Math.PI * r));
  };

  // 轻柔毛线张力滑动气息
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / dur;
    airBpf.tune(440 + u * 520, 1.4);
    out[i] += airBpf.process(rng() * 2 - 1) * swellEnv(t) * 0.24;
  }

  // 主暖音上行滑音：C4 (261.63Hz) -> G4 (392Hz)
  addVoice(
    out,
    sr,
    0.0,
    dur,
    (u) => 261.63 * Math.pow(1.5, Math.pow(u, 0.92)),
    (t) => swellEnv(t) * 0.62,
    (p) => Math.sin(p) * 0.84 + sineTriWave(p) * 0.16
  );

  // 柔和五度泛音：G4 (392Hz) -> D5 (587.33Hz)，随蓄力后段轻柔展开
  addVoice(
    out,
    sr,
    0.04,
    dur - 0.04,
    (u) => 392.0 * Math.pow(1.5, u),
    (t, d) => {
      const u = t / Math.max(0.001, d);
      const late = Math.sin(u * Math.PI * 0.5);
      return swellEnv(t + 0.04) * late * 0.24;
    }
  );

  removeDcBlock(out, sr, 40);
  return finalizeBuffer(out, sr, { targetPeak: 0.5, fadeInSec: 0.012, fadeOutSec: 0.028 });
}

/**
 * 13. reel_tick — 收线木轮轻柔节拍：温润木质棘爪轻叩 + 竹木线轴短促共鸣（轻量、低干扰）
 * @param {number} sr
 */
export function renderReelTick(sr = 22050) {
  const dur = 0.115;
  const out = new Float32Array(Math.floor(sr * dur));
  const rng = createRng(1307);
  const bpf = new Biquad('bandpass', sr, 1380, 1.6);

  // 极轻木轮棘爪触碰瞬态
  const clickLen = Math.min(out.length, Math.floor(sr * 0.018));
  for (let i = 0; i < clickLen; i++) {
    const t = i / sr;
    out[i] += bpf.process(rng() * 2 - 1) * smoothEnv(t, 0.001, 0.004) * 0.24;
  }

  // 木轮棘爪敲击主音（640Hz -> 390Hz 柔和木质下落）
  addVoice(
    out,
    sr,
    0.001,
    0.045,
    (u) => 640 - 250 * Math.pow(u, 0.75),
    (t) => smoothEnv(t, 0.0018, 0.011) * 0.54,
    (p) => Math.sin(p) * 0.85 + sineTriWave(p) * 0.15
  );

  // 竹木线轴腔体轻共鸣（310Hz -> 275Hz）
  addVoice(
    out,
    sr,
    0.002,
    0.075,
    (u) => 310 - 35 * u,
    (t) => smoothEnv(t, 0.0025, 0.019) * 0.34,
    (p) => Math.sin(p) * 0.9 + sineTriWave(p) * 0.1
  );

  removeDcBlock(out, sr, 45);
  return finalizeBuffer(out, sr, { targetPeak: 0.46, fadeInSec: 0.0015, fadeOutSec: 0.016 });
}

/** @type {Record<'cast'|'splash'|'nibble'|'bite'|'catch'|'coin'|'meow'|'escape'|'feed'|'expand'|'equip'|'charge'|'reel_tick', (sampleRate?: number) => Float32Array>} */
export const SFX_RECIPES = {
  cast: renderCast,
  splash: renderSplash,
  nibble: renderNibble,
  bite: renderBite,
  catch: renderCatch,
  coin: renderCoin,
  meow: renderMeow,
  escape: renderEscape,
  feed: renderFeed,
  expand: renderExpand,
  equip: renderEquip,
  charge: renderCharge,
  reel_tick: renderReelTick,
};
