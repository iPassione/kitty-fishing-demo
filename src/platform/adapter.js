// @ts-check
/**
 * 跨平台适配层：统一封装 Web / 微信小程序 (wx) / 抖音小游戏 (tt)
 * 后续上架双端时，只需在此文件补充激励视频广告与云存档逻辑。
 */

import { sharedAudioEngine } from './audio/audioEngine.js?v=e72585b2';

const g = /** @type {any} */ (globalThis);

export const platformName = g.wx ? 'wechat' : g.tt ? 'douyin' : 'web';
export const AUDIO_STORAGE_KEY = 'kitty_fishing_audio_v1';

/** @param {string} key @returns {any} */
export function loadStorage(key) {
  try {
    const api = g.wx || g.tt || null;
    if (api && typeof api.getStorageSync === 'function') {
      const raw = api.getStorageSync(key);
      if (raw === '' || raw === null || raw === undefined) return null;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    }
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** @param {string} key @param {any} value */
export function saveStorage(key, value) {
  try {
    const str = JSON.stringify(value);
    const api = g.wx || g.tt || null;
    if (api && typeof api.setStorageSync === 'function') {
      api.setStorageSync(key, str);
      return;
    }
    globalThis.localStorage?.setItem(key, str);
  } catch {
    // 忽略存储配额或隐私模式异常
  }
}

// 从独立存储键恢复用户的静音偏好（不影响游戏存档 kitty_fishing_save_v1，无存储时默认开启）
sharedAudioEngine.bindStorage({
  loadStorage,
  saveStorage,
  key: AUDIO_STORAGE_KEY,
});

export function vibrateShort() {
  try {
    const api = g.wx || g.tt || null;
    if (api && typeof api.vibrateShort === 'function') {
      api.vibrateShort({ type: 'medium' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
  } catch {
    // ignore
  }
}

// 音效开关与播放：转发至统一的单 AudioContext 音频引擎（AUDIO-01）
export function isSfxEnabled() {
  return sharedAudioEngine.isEnabled();
}

/** @param {boolean} enabled */
export function setSfxEnabled(enabled) {
  sharedAudioEngine.setEnabled(enabled);
}

/** Web Audio 某些浏览器要求在原始手势里 resume。合成和播放由首帧后的启动路径负责。 */
export function resumeWebAudioOnGesture() {
  if (typeof navigator === 'undefined' || navigator.userActivation?.isActive === false) return;
  sharedAudioEngine.resumeOnGesture();
}

/**
 * 播放轻柔的绘本风程序化音效（由 src/platform/audio/recipes/sfxRecipes.js 提供 PCM 配方）
 * @param {'cast'|'splash'|'nibble'|'bite'|'catch'|'coin'|'meow'|'escape'|'feed'|'expand'|'equip'|'charge'|'reel_tick'} type
 */
export function playSfx(type) {
  sharedAudioEngine.playSfx(type);
}

/**
 * 核心逻辑层（GameState / FishingEngine）使用的平台端口。
 * 核心层只依赖这几个方法；测试或其他运行环境可以传入自己的实现。
 * @typedef {Object} PlatformPort
 * @property {(key: string) => any} loadStorage
 * @property {(key: string, value: any) => void} saveStorage
 * @property {() => void} vibrateShort
 * @property {(type: 'cast'|'splash'|'nibble'|'bite'|'catch'|'coin'|'meow'|'escape'|'feed'|'expand'|'equip'|'charge'|'reel_tick') => void} playSfx
 * @property {() => number} now - 当前时间戳（毫秒）
 */

/**
 * 默认平台端口：直接转发到本文件的具名导出，行为与解耦前完全一致。
 * 这只是把现有封装聚合成一个对象，不代表微信 / 抖音分支已经过平台验证。
 * @type {PlatformPort}
 */
export const defaultPlatform = Object.freeze({
  loadStorage,
  saveStorage,
  vibrateShort,
  playSfx,
  now: () => Date.now(),
});
