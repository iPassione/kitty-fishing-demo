// @ts-check
/**
 * 纯 JS 音频 DSP 基础工具（零 DOM、零 Web Audio、零外部依赖）。
 * 同一套工具既供浏览器/小游戏运行时的 Web Audio AudioBuffer 使用，
 * 也供 Node 离线导出脚本（tools/audio/export_audio.mjs）生成音频文件。
 */

/**
 * 确定性伪随机数生成器（Mulberry32），保证导出 PCM 与回归测试可复现。
 * @param {number} seed
 * @returns {() => number} 返回 [0, 1) 之间的浮点数
 */
export function createRng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 软限幅函数（温和双曲正切），防止叠加音轨削波失真。
 * @param {number} x
 * @param {number} [drive=1.0]
 */
export function softClip(x, drive = 1.0) {
  return Math.tanh(x * drive);
}

/**
 * 原地做温和限幅 + 去直流偏置 + 首尾防咔哒淡入淡出。
 * @param {Float32Array} buf
 * @param {number} sampleRate
 * @param {{ targetPeak?: number, fadeInSec?: number, fadeOutSec?: number }} [opts]
 */
export function finalizeBuffer(buf, sampleRate, opts = {}) {
  return completePcm(finalizeBufferSteps(buf, sampleRate, opts));
}

/** 原地处理长缓冲区时可按采样数暂停。 @returns {Generator<void, Float32Array, void>} */
export function* finalizeBufferSteps(buf, sampleRate, opts = {}) {
  const { targetPeak = 0.85, fadeInSec = 0.003, fadeOutSec = 0.008 } = opts;
  const n = buf.length;
  if (n === 0) return buf;

  // 去直流偏置（DC offset）
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += buf[i];
    if (i % 4096 === 4095) yield;
  }
  mean /= n;

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const v = softClip(buf[i] - mean, 1.0);
    buf[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (i % 4096 === 4095) yield;
  }

  if (peak > targetPeak && peak > 1e-6) {
    const scale = targetPeak / peak;
    for (let i = 0; i < n; i++) {
      buf[i] *= scale;
      if (i % 4096 === 4095) yield;
    }
  }

  const fadeIn = Math.min(n, Math.max(1, Math.floor(fadeInSec * sampleRate)));
  const fadeOut = Math.min(n, Math.max(1, Math.floor(fadeOutSec * sampleRate)));
  for (let i = 0; i < fadeIn; i++) {
    buf[i] *= i / fadeIn;
  }
  for (let i = 0; i < fadeOut; i++) {
    buf[n - 1 - i] *= i / fadeOut;
  }
  return buf;
}

/**
 * 二阶双二元滤波器（Biquad: lowpass / highpass / bandpass），支持逐采样实时调频。
 */
export class Biquad {
  /**
   * @param {'lowpass'|'highpass'|'bandpass'} type
   * @param {number} sampleRate
   * @param {number} freq
   * @param {number} [q=0.707]
   */
  constructor(type, sampleRate, freq, q = 0.707) {
    this.type = type;
    this.sampleRate = sampleRate;
    this.x1 = 0;
    this.x2 = 0;
    this.y1 = 0;
    this.y2 = 0;
    this.b0 = 1;
    this.b1 = 0;
    this.b2 = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.tune(freq, q);
  }

  /** @param {number} freq @param {number} [q=0.707] */
  tune(freq, q = 0.707) {
    const f = Math.max(20, Math.min(this.sampleRate * 0.45, freq));
    const w0 = (2 * Math.PI * f) / this.sampleRate;
    const cosW = Math.cos(w0);
    const sinW = Math.sin(w0);
    const alpha = sinW / (2 * Math.max(0.1, q));

    let b0 = 1;
    let b1 = 0;
    let b2 = 0;
    let a0 = 1 + alpha;
    let a1 = -2 * cosW;
    let a2 = 1 - alpha;

    if (this.type === 'lowpass') {
      b0 = (1 - cosW) * 0.5;
      b1 = 1 - cosW;
      b2 = (1 - cosW) * 0.5;
    } else if (this.type === 'highpass') {
      b0 = (1 + cosW) * 0.5;
      b1 = -(1 + cosW);
      b2 = (1 + cosW) * 0.5;
    } else if (this.type === 'bandpass') {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }

    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  /** @param {number} x */
  process(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/**
 * 柔和的三角波（-1 ~ 1）
 * @param {number} phase 弧度
 */
export function triWave(phase) {
  const t = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
  return 4 * Math.abs(t - 0.5) - 1;
}

/**
 * 限带宽柔化锯齿波（前 5 次谐波累加，温暖无混叠，适合猫叫共振峰激励源）
 * @param {number} phase 弧度
 */
export function softSaw(phase) {
  return (
    0.58 * Math.sin(phase) +
    0.26 * Math.sin(2 * phase) +
    0.14 * Math.sin(3 * phase) +
    0.07 * Math.sin(4 * phase) +
    0.035 * Math.sin(5 * phase)
  );
}

/**
 * 指数平滑包络：快起音 + 指数衰减
 * @param {number} t 当前秒数
 * @param {number} attack 起音秒数
 * @param {number} decay 衰减时间常数（秒）
 */
export function expEnv(t, attack, decay) {
  if (t < 0) return 0;
  const a = attack > 0 ? Math.min(1, t / attack) : 1;
  const d = Math.exp(-Math.max(0, t - attack) / Math.max(0.001, decay));
  return a * d;
}

/**
 * 余弦平滑起音 + 指数衰减包络（起音零折角，消除音头细微咔哒）
 * @param {number} t 当前秒数
 * @param {number} attack 起音秒数
 * @param {number} decay 衰减时间常数（秒）
 */
export function smoothEnv(t, attack, decay) {
  if (t < 0) return 0;
  const a = attack > 0 && t < attack ? 0.5 * (1 - Math.cos((Math.PI * t) / attack)) : 1;
  const d = Math.exp(-Math.max(0, t - attack) / Math.max(0.001, decay));
  return a * d;
}

/**
 * 和声铺底用平滑包络：余弦起音 + 保持 + 柔和释放
 * @param {number} t 当前秒数
 * @param {number} attack
 * @param {number} hold
 * @param {number} release
 */
export function padEnv(t, attack, hold, release) {
  if (t < 0) return 0;
  if (attack > 0 && t < attack) {
    return 0.5 * (1 - Math.cos((Math.PI * t) / attack));
  }
  if (t < attack + hold) return 1;
  return Math.exp(-(t - attack - hold) / Math.max(0.001, release));
}

/**
 * 与 sin 同相位的柔和三角波（phase = 0 时为 0）
 * @param {number} phase 弧度
 */
export function sineTriWave(phase) {
  return triWave(phase - Math.PI * 0.5);
}

/**
 * 给循环缓冲区做尾音折返（把超出 loopLen 的余韵叠加到开头，实现无缝循环）
 * @param {Float32Array} fullBuf 长度 >= loopLen
 * @param {number} loopLen
 * @returns {Float32Array}
 */
export function foldLoopTail(fullBuf, loopLen) {
  return completePcm(foldLoopTailSteps(fullBuf, loopLen));
}

/** @returns {Generator<void, Float32Array, void>} */
export function* foldLoopTailSteps(fullBuf, loopLen) {
  const out = new Float32Array(loopLen);
  for (let i = 0; i < loopLen; i++) {
    out[i] = fullBuf[i];
    if (i % 4096 === 4095) yield;
  }
  for (let i = loopLen; i < fullBuf.length; i++) {
    out[i % loopLen] += fullBuf[i];
    if (i % 4096 === 4095) yield;
  }
  return out;
}

/**
 * 一阶高通隔直滤波器（消除超低频隆隆声与直流偏置）
 * @param {Float32Array} buf 原地滤波
 * @param {number} sampleRate
 * @param {number} [cutoffHz=28]
 */
export function removeDcBlock(buf, sampleRate, cutoffHz = 28) {
  return completePcm(removeDcBlockSteps(buf, sampleRate, cutoffHz));
}

/** @returns {Generator<void, Float32Array, void>} */
export function* removeDcBlockSteps(buf, sampleRate, cutoffHz = 28) {
  const r = Math.exp((-2 * Math.PI * cutoffHz) / Math.max(1000, sampleRate));
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = x - prevX + r * prevY;
    prevX = x;
    prevY = y;
    buf[i] = y;
    if (i % 4096 === 4095) yield;
  }
  return buf;
}

/**
 * 绘本风温暖房间混响（4 抽头质数延迟 + 低通阻尼吸收高频毛刺，严格 BIBO 稳定）
 * @param {Float32Array} buf 原地叠加混响
 * @param {number} sampleRate
 * @param {{ wet?: number, feedback?: number, dampHz?: number, scale?: number }} [opts]
 */
export function applyCozyReverb(buf, sampleRate, opts = {}) {
  return completePcm(applyCozyReverbSteps(buf, sampleRate, opts));
}

/** @returns {Generator<void, Float32Array, void>} */
export function* applyCozyReverbSteps(buf, sampleRate, opts = {}) {
  const { wet = 0.24, feedback = 0.38, dampHz = 2300, scale = 1.0 } = opts;
  const fb = Math.max(0, Math.min(0.82, feedback));
  const tapSec = [0.037, 0.067, 0.109, 0.163];
  const weights = [0.32, 0.27, 0.23, 0.18];
  const delays = tapSec.map((s) => Math.max(1, Math.floor(s * scale * sampleRate)));
  const lpf = new Biquad('lowpass', sampleRate, dampHz, 0.65);
  const rev = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    let acc = 0;
    for (let t = 0; t < delays.length; t++) {
      const idx = i - delays[t];
      if (idx >= 0) {
        acc += (buf[idx] + rev[idx] * fb) * weights[t];
      }
    }
    rev[i] = lpf.process(acc);
    if (i % 4096 === 4095) yield;
  }
  for (let i = 0; i < buf.length; i++) {
    buf[i] += rev[i] * wet;
    if (i % 4096 === 4095) yield;
  }
  return buf;
}

/**
 * 简易绘本风轻回声（单声道双抽头延迟，柔化高频）
 * @param {Float32Array} buf 原地叠加回声
 * @param {number} sampleRate
 * @param {number} [delaySec=0.28]
 * @param {number} [wet=0.22]
 * @param {number} [feedback=0.26]
 */
export function applyWarmEcho(buf, sampleRate, delaySec = 0.28, wet = 0.22, feedback = 0.26) {
  return completePcm(applyWarmEchoSteps(buf, sampleRate, delaySec, wet, feedback));
}

/** @returns {Generator<void, Float32Array, void>} */
export function* applyWarmEchoSteps(buf, sampleRate, delaySec = 0.28, wet = 0.22, feedback = 0.26) {
  const d1 = Math.max(1, Math.floor(delaySec * sampleRate));
  const d2 = Math.max(1, Math.floor(delaySec * 1.5 * sampleRate));
  const lpf = new Biquad('lowpass', sampleRate, 2400, 0.7);
  const wetBuf = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const tap1 = i >= d1 ? buf[i - d1] + wetBuf[i - d1] * feedback : 0;
    const tap2 = i >= d2 ? buf[i - d2] * 0.55 : 0;
    wetBuf[i] = lpf.process(tap1 * 0.7 + tap2 * 0.45);
    if (i % 4096 === 4095) yield;
  }
  for (let i = 0; i < buf.length; i++) {
    buf[i] += wetBuf[i] * wet;
    if (i % 4096 === 4095) yield;
  }
  return buf;
}


/** 离线导出和短音效沿用同步入口。 @param {Generator<void, Float32Array, void>} steps */
export function completePcm(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
