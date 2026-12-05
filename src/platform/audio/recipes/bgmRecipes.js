// @ts-check
/**
 * 治愈绘本风 4 天气 BGM 与毛毛雨环境音的纯 JS PCM 配方（AUDIO-02）
 * - 4 套独立编曲（晴日暖阳 / 治愈毛毛雨 / 橘子晚霞 / 温柔星夜），统一调性以保证切天气丝滑交叉淡化
 * - 柔和木琴、温暖电钢琴（滚奏和弦）、尼龙拨弦竖琴、星夜钢片琴与毛毡低音多织体融合
 * - 房间混响 + 温暖回声 + 低通柔化高频 + 隔直 + 尾音折返，确保无缝循环零爆音
 */
import {
  applyCozyReverbSteps,
  applyWarmEchoSteps,
  Biquad,
  completePcm,
  createRng,
  finalizeBufferSteps,
  finalizeBuffer,
  foldLoopTailSteps,
  padEnv,
  removeDcBlockSteps,
  removeDcBlock,
  sineTriWave,
  smoothEnv,
} from '../dsp.js?v=e72585b2';

// C 大调 / A 自然小调绘本音阶表（Hz，A4 = 440）
const NOTES = {
  A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

/** @typedef {keyof typeof NOTES} NoteName */

/** 温暖木琴/马林巴：圆润木质基音 + 柔和倍频 + 极轻棒槌触感 */
function* addMarimba(out, sr, startSec, freq, peak, decaySec, brightness = 0.72) {
  const nyq = sr * 0.43;
  const dur = decaySec * 4.5;
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const i1 = Math.min(out.length, i0 + Math.floor(dur * sr));
  const w = (2 * Math.PI * freq) / sr;
  const hasH2 = freq * 2 < nyq;
  const hasH4 = freq * 3.98 < nyq;
  for (let i = i0; i < i1; i++) {
    const k = i - i0;
    if (k && k % 1024 === 0) yield;
    const t = k / sr;
    const p = k * w;
    const env = smoothEnv(t, 0.005, decaySec);
    let sample = Math.sin(p) * 0.84;
    if (hasH2) sample += Math.sin(2 * p) * 0.14 * Math.exp(-t / Math.max(0.01, decaySec * 0.35)) * brightness;
    if (hasH4) sample += Math.sin(3.98 * p) * 0.045 * Math.exp(-t / 0.024) * brightness;
    out[i] += sample * env * peak;
  }
}

/** 温暖电钢琴 / 毛毡 Rhodes：轻微双音微调合唱感 + 柔亮音叉起音 */
function* addElectricPiano(out, sr, startSec, freq, peak, holdSec, releaseSec, brightness = 0.65) {
  const nyq = sr * 0.43;
  const dur = 0.02 + holdSec + releaseSec * 4.2;
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const i1 = Math.min(out.length, i0 + Math.floor(dur * sr));
  const w1 = (2 * Math.PI * freq) / sr;
  const w2 = (2 * Math.PI * (freq + 0.42)) / sr;
  const hasH2 = freq * 2 < nyq;
  const hasTine = freq * 4 < nyq;
  for (let i = i0; i < i1; i++) {
    const k = i - i0;
    if (k && k % 1024 === 0) yield;
    const t = k / sr;
    const p1 = k * w1;
    const p2 = k * w2;
    const env = padEnv(t, 0.014, holdSec, releaseSec);
    let sample = (Math.sin(p1) + Math.sin(p2)) * 0.42;
    if (hasH2) sample += Math.sin(2 * p1) * 0.14 * Math.exp(-t / 0.32);
    if (hasTine) sample += Math.sin(4 * p1) * 0.038 * Math.exp(-t / 0.045) * brightness;
    out[i] += sample * env * peak;
  }
}

/** 轻柔尼龙/卡林巴拨弦：高次谐波按频率阶梯快速衰减 */
function* addPluckedHarp(out, sr, startSec, freq, peak, decaySec, brightness = 0.7) {
  const nyq = sr * 0.43;
  const dur = decaySec * 4.4;
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const i1 = Math.min(out.length, i0 + Math.floor(dur * sr));
  const w = (2 * Math.PI * freq) / sr;
  const hasH2 = freq * 2 < nyq;
  const hasH3 = freq * 3 < nyq;
  for (let i = i0; i < i1; i++) {
    const k = i - i0;
    if (k && k % 1024 === 0) yield;
    const t = k / sr;
    const p = k * w;
    const env = smoothEnv(t, 0.005, decaySec);
    let sample = Math.sin(p) * 0.76;
    if (hasH2) sample += Math.sin(2 * p) * 0.19 * Math.exp(-t / Math.max(0.01, decaySec * 0.45)) * brightness;
    if (hasH3) sample += Math.sin(3 * p) * 0.07 * Math.exp(-t / Math.max(0.01, decaySec * 0.22)) * brightness;
    out[i] += sample * env * peak;
  }
}

/** 柔和星夜钢片琴 / 铃音 */
function* addSoftBell(out, sr, startSec, freq, peak, decaySec) {
  const nyq = sr * 0.43;
  const dur = decaySec * 4.5;
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const i1 = Math.min(out.length, i0 + Math.floor(dur * sr));
  const w = (2 * Math.PI * freq) / sr;
  const hasH2 = freq * 2 < nyq;
  const hasH3 = freq * 3 < nyq;
  for (let i = i0; i < i1; i++) {
    const k = i - i0;
    if (k && k % 1024 === 0) yield;
    const t = k / sr;
    const p = k * w;
    const env = smoothEnv(t, 0.006, decaySec);
    let sample = Math.sin(p) * 0.84;
    if (hasH2) sample += Math.sin(2 * p) * 0.12 * Math.exp(-t / Math.max(0.01, decaySec * 0.42));
    if (hasH3) sample += Math.sin(3 * p) * 0.04 * Math.exp(-t / Math.max(0.01, decaySec * 0.2));
    out[i] += sample * env * peak;
  }
}

/** 温暖毛毡低音：与 sin 同相位的柔和三角泛音，小手机扬声器也能听清 */
function* addFeltBass(out, sr, startSec, freq, peak, decaySec) {
  const dur = decaySec * 3.8;
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const i1 = Math.min(out.length, i0 + Math.floor(dur * sr));
  const w = (2 * Math.PI * freq) / sr;
  for (let i = i0; i < i1; i++) {
    const k = i - i0;
    if (k && k % 1024 === 0) yield;
    const t = k / sr;
    const p = k * w;
    const env = smoothEnv(t, 0.024, decaySec);
    const sample = Math.sin(p) * 0.78 + sineTriWave(p) * 0.22 * Math.exp(-t / Math.max(0.05, decaySec * 0.65));
    out[i] += sample * env * peak;
  }
}

/** 滚奏和弦垫底 */
function* addChordRoll(out, sr, startSec, notes, peak, holdSec, releaseSec, brightness, rollSec = 0.022) {
  for (let n = 0; n < notes.length; n++) {
    const key = notes[n];
    yield* addElectricPiano(out, sr, startSec + n * rollSec, NOTES[key], peak, holdSec, releaseSec, brightness);
  }
}

/**
 * 4 套天气专属编曲配置表（支持数据驱动渲染）
 * @type {Record<'sunny'|'rainy'|'sunset'|'starry', {
 *   stepSec: number,
 *   lpfHz: number,
 *   brightness: number,
 *   rollSec: number,
 *   echo: { delayMult: number, wet: number, fb: number },
 *   reverb: { wet: number, feedback: number, dampHz: number, scale: number },
 *   bass: Array<NoteName | null>,
 *   chords: Array<NoteName[] | null>,
 *   arp: Array<NoteName | null>,
 *   melody: Array<NoteName | null>,
 *   leadStyle: 'marimba' | 'ep_kalimba' | 'sunset_blend' | 'celesta_harp',
 * }>}
 */
const WEATHER_SCORES = {
  // 1. 晴日暖阳（C 大调，轻快明亮的午后木琴 + 竖琴拨弦）
  sunny: {
    stepSec: 0.27,
    lpfHz: 3500,
    brightness: 0.78,
    rollSec: 0.018,
    echo: { delayMult: 1.0, wet: 0.15, fb: 0.2 },
    reverb: { wet: 0.2, feedback: 0.32, dampHz: 2500, scale: 0.92 },
    leadStyle: 'marimba',
    bass: [
      'C3', null, null, null, 'G3', null, null, null,
      'B2', null, null, null, 'G3', null, null, null,
      'A2', null, null, null, 'E3', null, null, null,
      'F3', null, null, null, 'C3', null, null, null,
      'D3', null, null, null, 'A3', null, null, null,
      'G3', null, null, null, 'D3', null, null, null,
      'E3', null, null, null, 'A3', null, null, null,
      'F3', null, 'G3', null, 'C3', null, null, null,
    ],
    chords: [
      ['E4', 'G4', 'B4', 'D5'], null, null, null, null, null, null, null,
      ['D4', 'G4', 'B4', 'E5'], null, null, null, null, null, null, null,
      ['C4', 'E4', 'G4', 'B4'], null, null, null, null, null, null, null,
      ['A3', 'C4', 'E4', 'G4'], null, null, null, null, null, null, null,
      ['F4', 'A4', 'C5', 'E5'], null, null, null, null, null, null, null,
      ['F4', 'A4', 'B4', 'D5'], null, null, null, null, null, null, null,
      ['G4', 'B4', 'D5'], null, null, null, ['G4', 'C5', 'E5'], null, null, null,
      ['A3', 'C4', 'E4'], null, ['B3', 'D4', 'G4'], null, ['E4', 'G4', 'B4'], null, null, null,
    ],
    arp: [
      null, 'G4', null, 'B4', null, 'E5', null, 'G4',
      null, 'G4', null, 'D5', null, 'B4', null, 'G4',
      null, 'E4', null, 'C5', null, 'B4', null, 'E4',
      null, 'C4', null, 'A4', null, 'G4', null, 'C4',
      null, 'A4', null, 'E5', null, 'C5', null, 'A4',
      null, 'D4', null, 'B4', null, 'A4', null, 'D4',
      null, 'B4', null, 'G4', null, 'E5', null, 'C5',
      null, 'C4', null, 'D4', null, 'G4', null, null,
    ],
    melody: [
      'E5', null, 'G5', 'E5', 'D5', null, 'C5', null,
      'D5', null, 'E5', 'G5', 'E5', null, null, null,
      'C5', null, 'E5', 'G5', 'A5', null, 'G5', 'E5',
      'E5', null, 'D5', 'C5', 'A4', null, null, null,
      'A4', 'C5', 'E5', null, 'D5', null, 'C5', null,
      'B4', 'D5', 'G5', null, 'E5', null, 'D5', null,
      'E5', null, 'G5', 'E5', 'C5', null, 'A4', null,
      'D5', null, 'E5', 'D5', 'C5', null, null, null,
    ],
  },

  // 2. 治愈毛毛雨（A 小调/Fmaj9 室内 Lo-Fi 毛毡电钢 + 低音留白，避开雨声高频频段）
  rainy: {
    stepSec: 0.29,
    lpfHz: 2150,
    brightness: 0.48,
    rollSec: 0.028,
    echo: { delayMult: 1.5, wet: 0.18, fb: 0.24 },
    reverb: { wet: 0.24, feedback: 0.36, dampHz: 1850, scale: 0.9 },
    leadStyle: 'ep_kalimba',
    bass: [
      'F3', null, null, null, null, null, 'C3', null,
      'G3', null, null, null, null, null, 'D3', null,
      'E3', null, null, null, null, null, 'B2', null,
      'A2', null, null, null, 'E3', null, null, null,
      'D3', null, null, null, 'A3', null, null, null,
      'G3', null, null, null, 'D3', null, null, null,
      'C3', null, null, null, 'G3', null, null, null,
      'C3', null, null, null, 'G3', null, null, null,
    ],
    chords: [
      ['A3', 'C4', 'E4', 'G4'], null, null, null, null, null, null, null,
      ['B3', 'D4', 'E4', 'A4'], null, null, null, null, null, null, null,
      ['G3', 'B3', 'D4', 'G4'], null, null, null, null, null, null, null,
      ['C4', 'E4', 'G4', 'B4'], null, null, null, null, null, null, null,
      ['F3', 'A3', 'C4', 'E4'], null, null, null, null, null, null, null,
      ['F3', 'A3', 'C4', 'D4'], null, null, null, ['F3', 'G3', 'B3', 'D4'], null, null, null,
      ['E3', 'G3', 'B3', 'D4'], null, null, null, null, null, null, null,
      ['E3', 'G3', 'A3', 'D4'], null, null, null, null, null, null, null,
    ],
    arp: [
      null, null, 'C4', null, 'G4', null, null, null,
      null, null, 'D4', null, 'A4', null, null, null,
      null, null, 'B3', null, 'G4', null, null, null,
      null, null, 'E4', null, 'B4', null, null, null,
      null, null, 'A3', null, 'E4', null, null, null,
      null, null, 'C4', null, 'D4', null, null, null,
      null, null, 'G3', null, 'D4', null, null, null,
      null, null, 'A3', null, null, null, null, null,
    ],
    melody: [
      'A4', null, null, 'C5', 'E5', null, 'D5', null,
      'B4', null, null, null, 'A4', null, null, null,
      'G4', null, null, 'B4', 'D5', null, 'C5', null,
      'B4', null, null, 'A4', 'E4', null, null, null,
      'F4', null, 'A4', 'C5', 'E5', null, 'D5', null,
      'C5', null, null, 'A4', 'B4', null, null, null,
      'E4', null, 'G4', 'B4', 'D5', null, 'C5', null,
      'A4', null, null, 'G4', null, null, null, null,
    ],
  },


  // 3. 橘子晚霞（6/8 温柔摇摆圆舞曲：流动竖琴琶音 + 暖金电钢与木琴二重奏）
  sunset: {
    stepSec: 0.36,
    lpfHz: 2950,
    brightness: 0.66,
    rollSec: 0.024,
    echo: { delayMult: 1.0, wet: 0.2, fb: 0.25 },
    reverb: { wet: 0.26, feedback: 0.38, dampHz: 2200, scale: 1.05 },
    leadStyle: 'sunset_blend',
    bass: [
      'F3', null, null, null, null, null,
      'F3', null, null, null, null, null,
      'E3', null, null, null, null, null,
      'A2', null, null, null, null, null,
      'D3', null, null, null, null, null,
      'G3', null, null, null, null, null,
      'C3', null, null, null, null, null,
      'C3', null, null, 'G3', null, null,
    ],
    chords: [
      ['A3', 'C4', 'E4', 'G4'], null, null, null, null, null,
      ['B3', 'D4', 'E4', 'G4'], null, null, null, null, null,
      ['G3', 'B3', 'D4', 'G4'], null, null, null, null, null,
      ['C4', 'E4', 'G4', 'B4'], null, null, null, null, null,
      ['F3', 'A3', 'C4', 'E4'], null, null, null, null, null,
      ['F3', 'A3', 'C4', 'D4'], null, null, null, null, null,
      ['E3', 'G3', 'B3', 'D4'], null, null, null, null, null,
      ['E3', 'G3', 'A3', 'D4'], null, null, null, null, null,
    ],
    arp: [
      null, 'C4', 'A4', 'E4', 'C5', 'A4',
      null, 'D4', 'B4', 'E4', 'D5', 'B4',
      null, 'B3', 'G4', 'D4', 'B4', 'G4',
      null, 'E4', 'C5', 'G4', 'E5', 'C5',
      null, 'A3', 'F4', 'C4', 'A4', 'F4',
      null, 'D4', 'A4', 'F4', 'C5', 'A4',
      null, 'G3', 'E4', 'B3', 'G4', 'E4',
      null, 'G3', 'E4', 'A4', null, null,
    ],
    melody: [
      'A4', null, null, 'C5', 'E5', 'D5',
      'D5', null, null, 'B4', 'G4', null,
      'B4', null, null, 'D5', 'E5', 'G5',
      'E5', null, null, 'C5', null, null,
      'F5', null, 'E5', 'D5', null, 'C5',
      'D5', null, null, 'A4', 'B4', null,
      'C5', null, null, 'G4', 'E4', null,
      'G4', null, null, null, null, null,
    ],
  },

  // 4. 温柔星夜（夜曲摇篮曲：清澈钢片琴 + 轻柔竖琴泛音 + 梦幻空间混响）
  starry: {
    stepSec: 0.28,
    lpfHz: 3850,
    brightness: 0.85,
    rollSec: 0.03,
    echo: { delayMult: 1.5, wet: 0.24, fb: 0.28 },
    reverb: { wet: 0.3, feedback: 0.42, dampHz: 2600, scale: 1.15 },
    leadStyle: 'celesta_harp',
    bass: [
      'A2', null, null, null, 'E3', null, null, null,
      'F3', null, null, null, 'C3', null, null, null,
      'C3', null, null, null, 'G3', null, null, null,
      'G3', null, null, null, 'D3', null, null, null,
      'D3', null, null, null, 'A3', null, null, null,
      'E3', null, null, null, 'B2', null, null, null,
      'F3', null, null, null, 'C3', null, null, null,
      'G3', null, null, null, 'E3', null, null, null,
    ],
    chords: [
      ['C4', 'E4', 'G4', 'B4'], null, null, null, null, null, null, null,
      ['A3', 'C4', 'E4', 'G4'], null, null, null, null, null, null, null,
      ['E3', 'G3', 'B3', 'D4'], null, null, null, null, null, null, null,
      ['B3', 'D4', 'E4', 'A4'], null, null, null, null, null, null, null,
      ['F3', 'A3', 'C4', 'E4'], null, null, null, null, null, null, null,
      ['G3', 'B3', 'D4', 'G4'], null, null, null, null, null, null, null,
      ['A3', 'C4', 'E4', 'A4'], null, null, null, null, null, null, null,
      ['B3', 'D4', 'E4', 'G4'], null, null, null, null, null, null, null,
    ],
    arp: [
      null, 'E4', null, 'B4', null, 'G5', null, 'E5',
      null, 'C4', null, 'G4', null, 'E5', null, 'C5',
      null, 'G4', null, 'D5', null, 'B4', null, 'G4',
      null, 'D4', null, 'A4', null, 'E5', null, 'B4',
      null, 'A4', null, 'E5', null, 'C5', null, 'A4',
      null, 'B3', null, 'G4', null, 'D5', null, 'B4',
      null, 'C4', null, 'A4', null, 'E5', null, 'C5',
      null, 'D4', null, 'G4', null, 'B4', null, null,
    ],
    melody: [
      'E5', null, 'B5', null, 'A5', null, 'G5', null,
      'E5', null, 'C5', null, 'G5', null, null, null,
      'D5', null, 'E5', null, 'G5', null, 'B5', null,
      'A5', null, 'G5', null, 'E5', null, null, null,
      'F5', null, 'E5', null, 'D5', null, 'C5', null,
      'B4', null, 'D5', null, 'G5', null, null, null,
      'A5', null, 'G5', null, 'E5', null, 'C5', null,
      'D5', null, 'B4', null, 'E5', null, null, null,
    ],
  },
};

/** 按天气渲染主旋律单音 */
function* addLeadNote(out, sr, startSec, freq, accent, score) {
  const b = score.brightness;
  switch (score.leadStyle) {
    case 'marimba':
      yield* addMarimba(out, sr, startSec, freq, 0.21 * accent, 0.44, b);
      break;
    case 'ep_kalimba':
      yield* addElectricPiano(out, sr, startSec, freq, 0.13 * accent, 0.1, 0.48, b);
      yield* addPluckedHarp(out, sr, startSec, freq, 0.08 * accent, 0.42, b * 0.85);
      break;
    case 'sunset_blend':
      yield* addElectricPiano(out, sr, startSec, freq, 0.11 * accent, 0.14, 0.52, b);
      yield* addMarimba(out, sr, startSec, freq, 0.13 * accent, 0.46, b);
      break;
    case 'celesta_harp':
      yield* addSoftBell(out, sr, startSec, freq, 0.15 * accent, 0.52);
      yield* addPluckedHarp(out, sr, startSec + 0.006, freq, 0.09 * accent, 0.46, b);
      break;
  }
}

/**
 * 渲染无缝循环的绘本风治愈 BGM（约 17~18.5 秒，4 套天气独立编曲）
 * @param {number} [sr=22050]
 * @param {{ weather?: 'sunny'|'rainy'|'sunset'|'starry' }} [options]
 * @returns {Float32Array}
 */
export function renderBgm(sr = 22050, options = {}) {
  return completePcm(renderBgmSteps(sr, options));
}

/** @param {number} sr @param {{ weather?: 'sunny'|'rainy'|'sunset'|'starry' }} options
 * @returns {Generator<void, Float32Array, void>} */
export function* renderBgmSteps(sr, options) {
  const weather = options.weather || 'sunny';
  const score = WEATHER_SCORES[weather] || WEATHER_SCORES.sunny;
  const totalSteps = score.melody.length;
  const loopSec = totalSteps * score.stepSec;
  const loopLen = Math.floor(loopSec * sr);
  const tailLen = Math.floor(3.4 * sr);
  const full = new Float32Array(loopLen + tailLen);

  for (let s = 0; s < totalSteps; s++) {
    const t = 0.02 + s * score.stepSec;

    const bassKey = score.bass[s];
    if (bassKey) {
      yield* addFeltBass(full, sr, t, NOTES[bassKey], 0.17, 0.7);
    }

    const chord = score.chords[s];
    if (chord) {
      const isTailBar = s >= totalSteps - 8;
      yield* addChordRoll(
        full,
        sr,
        t,
        chord,
        0.068,
        isTailBar ? score.stepSec * 1.4 : score.stepSec * 2.2,
        isTailBar ? 0.5 : 0.72,
        score.brightness,
        score.rollSec
      );
    }

    const arpKey = score.arp[s];
    if (arpKey) {
      const arpPeak = score.leadStyle === 'sunset_blend' ? 0.078 : 0.062;
      yield* addPluckedHarp(full, sr, t, NOTES[arpKey], arpPeak, 0.36, score.brightness * 0.9);
    }

    const melKey = score.melody[s];
    if (melKey) {
      const accent = s % 4 === 0 ? 1.0 : 0.86;
      yield* addLeadNote(full, sr, t, NOTES[melKey], accent, score);
      // 星夜长音点缀极轻高八度星铃
      if (weather === 'starry' && s % 8 === 0 && NOTES[melKey] * 2 < sr * 0.42) {
        yield* addSoftBell(full, sr, t + 0.024, NOTES[melKey] * 2, 0.042, 0.42);
      }
    }
    yield;
  }

  // 绘本房间混响 + 温暖回声 + 低通柔化 + 隔直
  yield* applyCozyReverbSteps(full, sr, score.reverb);
  yield* applyWarmEchoSteps(full, sr, score.stepSec * score.echo.delayMult, score.echo.wet, score.echo.fb);

  const lpf = new Biquad('lowpass', sr, score.lpfHz, 0.68);
  for (let i = 0; i < full.length; i++) {
    full[i] = lpf.process(full[i]);
    if (i % 4096 === 4095) yield;
  }
  yield* removeDcBlockSteps(full, sr, 28);

  const looped = yield* foldLoopTailSteps(full, loopLen);
  return yield* finalizeBufferSteps(looped, sr, { targetPeak: 0.5, fadeInSec: 0.003, fadeOutSec: 0.003 });
}

/**
 * 渲染 6.5 秒无缝循环的治愈毛毛雨环境音（温和微风细雨幕 + 柔润自然落滴）
 * @param {number} [sr=22050]
 * @returns {Float32Array}
 */
export function renderRain(sr = 22050) {
  const loopSec = 6.5;
  const crossSec = 0.55;
  const loopLen = Math.floor(loopSec * sr);
  const crossLen = Math.floor(crossSec * sr);
  const rawLen = loopLen + crossLen;

  const raw = new Float32Array(rawLen);
  const rng = createRng(909);

  // Layer 1：粉红/棕噪细雨幕 + 1 周期呼吸微风律动（完全匹配 loopLen）
  const lpf = new Biquad('lowpass', sr, 1800, 0.62);
  const hpf = new Biquad('highpass', sr, 230, 0.68);
  let brown = 0;
  for (let i = 0; i < rawLen; i++) {
    const white = rng() * 2 - 1;
    brown = (brown + 0.042 * white) / 1.042;
    const breeze = 0.88 + 0.12 * Math.sin((2 * Math.PI * i) / loopLen);
    const mix = brown * 1.65 + white * 0.2;
    raw[i] = hpf.process(lpf.process(mix)) * 0.62 * breeze;
  }

  // Layer 2：稀疏细碎的雨滴轻落树叶与水面（柔和自然，绝无电子感）
  const dropFilter = new Biquad('bandpass', sr, 2200, 1.5);
  for (let d = 0; d < 28; d++) {
    const startSec = rng() * (loopSec - 0.16) + 0.05;
    const f0 = 1350 + rng() * 1400;
    const peak = 0.024 + rng() * 0.03;
    const dur = 0.016 + rng() * 0.012;
    const i0 = Math.floor(startSec * sr);
    const i1 = Math.min(rawLen, i0 + Math.floor(dur * sr));
    dropFilter.tune(f0 * 1.15, 1.5);
    let phase = 0;
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / sr;
      const u = t / dur;
      phase += (2 * Math.PI * f0 * (1 + 0.22 * u)) / sr;
      const noiseHit = dropFilter.process(rng() * 2 - 1) * 0.65;
      const waterTone = Math.sin(phase) * 0.35;
      raw[i] += (noiseHit + waterTone) * smoothEnv(t, 0.002, 0.005) * peak;
    }
  }

  // 首尾等功率交叉淡化 + 隔直
  const out = new Float32Array(loopLen);
  for (let i = 0; i < loopLen; i++) {
    if (i < crossLen) {
      const u = i / crossLen;
      const fadeIn = Math.sin(u * Math.PI * 0.5);
      const fadeOut = Math.cos(u * Math.PI * 0.5);
      out[i] = raw[i] * fadeIn + raw[loopLen + i] * fadeOut;
    } else {
      out[i] = raw[i];
    }
  }
  removeDcBlock(out, sr, 40);

  return finalizeBuffer(out, sr, { targetPeak: 0.34, fadeInSec: 0.003, fadeOutSec: 0.003 });
}
