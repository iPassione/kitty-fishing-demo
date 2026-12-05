// @ts-check
/**
 * 舒缓绘本风背景音乐与轻柔环境音模块（AUDIO-01）
 * 现已转发至统一的单 AudioContext 音频引擎（src/platform/audio/audioEngine.js），
 * 保留 CozyBgmPlayer 原有公开接口以兼容浏览器入口与测试。
 */
import { sharedAudioEngine } from './audio/audioEngine.js?v=e72585b2';

export class CozyBgmPlayer {
  /** @param {import('./audio/audioEngine.js?v=e72585b2').CozyAudioEngine} [engine] */
  constructor(engine = sharedAudioEngine) {
    this.engine = engine;
  }

  /** 首次用户交互后启动柔和 BGM 与雨声循环 */
  startOnGesture() {
    this.engine.startBgmOnGesture();
  }

  /** @param {boolean} enabled */
  setEnabled(enabled) {
    this.engine.setEnabled(enabled);
  }

  /** @param {string} weatherId */
  setWeather(weatherId) {
    this.engine.setWeather(weatherId);
  }

  /** @param {boolean} hidden 供小游戏 onHide / onShow 调用 */
  setHidden(hidden) {
    this.engine.setHidden(hidden);
  }
}
