// @ts-check
/**
 * 统一音频引擎（AUDIO-02）：
 * - 合并 SFX 与 BGM/雨声为单一 AudioContext（兼容 Web / tt / wx）+ 软限幅主总线；
 * - 固定以 22050Hz 渲染纯 JS PCM（支持 prewarm 预热全部 13 种音效、当前天气 BGM 与雨声）；
 * - 切天气时 BGM 240ms 平滑淡入淡出并自动释放旧节点，无硬切咔哒；
 * - 全面防护 resume/suspend 非 Promise 返回值与异常降级，绝不阻塞或崩溃游戏逻辑。
 */
import { SFX_RECIPES } from './recipes/sfxRecipes.js?v=e72585b2';
import { ALL_SFX_RECIPES } from './recipes/sfxRecipesV2.js?v=e72585b2';
import { renderBgm, renderBgmSteps, renderRain } from './recipes/bgmRecipes.js?v=e72585b2';

export const AUDIO_PREF_STORAGE_KEY = 'kitty_fishing_audio_v1';

const RECIPE_SAMPLE_RATE = 22050;
const MASTER_VOLUME = 0.85;
const BGM_VOLUME = 0.58;
const RAIN_VOLUME = 0.28;
const SFX_VOLUME = 0.9;
const BGM_FADE_SEC = 0.24;
const PURR_FADE_SEC = 0.14;
const BGM_SLICE_MS = 3;
const audioClock = () => globalThis.performance?.now?.() ?? Date.now();

/** 同一音效短时间内重复触发的最小间隔（毫秒），防止高频事件叠音发吵（GEM-03） */
export const SFX_THROTTLE_MS = Object.freeze({
  default: 45,
  reel_tick: 65,
  reel_ratchet: 60,
  nibble: 110,
  fish_eat: 120,
  fish_bubble: 140,
  fish_snore: 450,
  fish_stretch: 350,
  kitty_yawn: 400,
  kitty_cheer: 260,
  kitty_sad: 260,
  kitty_annoyed: 240,
  meow: 220,
  struggle_warn: 300,
  golden_shimmer: 200,
  rod_upgrade_shimmer: 300,
  catch_legendary: 400,
  catch_mythic: 500,
});

/** 保持精准和声音高、不做随机音高抖动的音效集合 */
const EXACT_PITCH_SFX = new Set([
  'catch',
  'expand',
  'perfect_hook',
  'golden_shimmer',
  'rod_upgrade_shimmer',
  'catch_legendary',
  'catch_mythic',
  'purr_loop',
]);

/** @typedef {keyof typeof ALL_SFX_RECIPES} SfxType */
/** @typedef {'sunny'|'rainy'|'sunset'|'starry'} WeatherId */

/**
 * 解析存储中的静音开关偏好；缺失或格式无效时返回 null（调用方保持默认开启）
 * @param {any} raw
 * @returns {boolean | null}
 */
function parseAudioEnabled(raw) {
  if (typeof raw === 'boolean') return raw;
  if (raw && typeof raw === 'object' && typeof raw.enabled === 'boolean') {
    return raw.enabled;
  }
  return null;
}

/**
 * 归一化天气 ID，未知天气安全回落 sunny
 * @param {string} weatherId
 * @returns {WeatherId}
 */
function normalizeWeather(weatherId) {
  return weatherId === 'rainy' || weatherId === 'sunset' || weatherId === 'starry' ? weatherId : 'sunny';
}

/** 安全吞掉可能返回的 Promise 拒绝，兼容返回 undefined 的小游戏实现 */
function safeCatch(maybePromise) {
  if (maybePromise && typeof maybePromise.catch === 'function') {
    maybePromise.catch(() => {});
  }
}

/** 安全设置 AudioParam（兼容缺少 setTargetAtTime / linearRampToValueAtTime 的精简实现） */
function rampGain(gainParam, target, now, durationSec, mode = 'linear') {
  if (!gainParam) return;
  try {
    if (mode === 'target' && typeof gainParam.setTargetAtTime === 'function') {
      gainParam.setTargetAtTime(target, now, Math.max(0.01, durationSec));
      return;
    }
    if (typeof gainParam.linearRampToValueAtTime === 'function') {
      if (typeof gainParam.setValueAtTime === 'function') {
        gainParam.setValueAtTime(gainParam.value, now);
      }
      gainParam.linearRampToValueAtTime(target, now + Math.max(0.01, durationSec));
      return;
    }
  } catch {
    // fallback below
  }
  gainParam.value = target;
}

export class CozyAudioEngine {
  /**
   * @param {{
   *   storage?: { loadStorage?: (key: string) => any, saveStorage?: (key: string, value: any) => void, key?: string } | null,
   *   storageKey?: string,
   *   deferredStartup?: boolean,
   * }} [options]
   */
  constructor(options = {}) {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {GainNode | null} */
    this.masterGain = null;
    /** @type {GainNode | null} */
    this.bgmGain = null;
    /** @type {GainNode | null} */
    this.rainGain = null;
    /** @type {GainNode | null} */
    this.sfxGain = null;

    /** 纯 JS PCM 缓存（可在无 AudioContext 时预热） @type {Map<string, Float32Array>} */
    this.sfxPcmCache = new Map();
    /** @type {Map<string, Float32Array>} */
    this.bgmPcmCache = new Map();
    /** @type {Float32Array | null} */
    this.rainPcmCache = null;

    /** @type {Map<string, AudioBuffer>} */
    this.sfxBuffers = new Map();
    /** @type {Map<string, AudioBuffer>} */
    this.bgmBuffers = new Map();
    /** @type {AudioBuffer | null} */
    this.rainBuffer = null;

    /** @type {{ src: AudioBufferSourceNode, gain: GainNode, weather: WeatherId } | null} */
    this.activeBgm = null;
    /** @type {AudioBufferSourceNode | null} */
    this.rainSource = null;
    /** 生态缸撸鱼呼噜循环节点（GEM-03：手指停就停） @type {{ src: AudioBufferSourceNode, gain: GainNode } | null} */
    this.activePurr = null;
    /** 同类音效节流时间戳表（毫秒） @type {Map<string, number>} */
    this.lastSfxAt = new Map();
    /** @type {() => number} */
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();

    this.enabled = true;
    this.hidden = false;
    this.bgmStarted = false;
    this.weatherId = 'sunny';
    this.prewarmScheduled = false;
    this.deferredStartup = Boolean(options.deferredStartup);
    this.pendingFirstSfx = null;
    this.pendingBgm = new Set();
    /** @type {{ loadStorage?: (key: string) => any, saveStorage?: (key: string, value: any) => void, key?: string } | null} */
    this.storage = null;
    this.storageKey =
      typeof options.storageKey === 'string' && options.storageKey ? options.storageKey : AUDIO_PREF_STORAGE_KEY;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.setHidden(Boolean(document.hidden));
      });
    }

    if (options.storage) {
      this.bindStorage(options.storage);
    }

    if (!this.deferredStartup) this.schedulePrewarm();
  }

  /**
   * 绑定本地存储端口（如 adapter.js 的 loadStorage / saveStorage），并立即恢复开关偏好
   * @param {{ loadStorage?: (key: string) => any, saveStorage?: (key: string, value: any) => void, key?: string } | null} storage
   */
  bindStorage(storage) {
    if (storage && (typeof storage.loadStorage === 'function' || typeof storage.saveStorage === 'function')) {
      this.storage = storage;
      if (typeof storage.key === 'string' && storage.key) {
        this.storageKey = storage.key;
      }
    } else {
      this.storage = null;
    }
    this.loadEnabledPreference();
  }

  /**
   * 从独立存储键读取音频开关偏好；无存储或数据无效时保持默认开启
   * @returns {boolean}
   */
  loadEnabledPreference() {
    if (!this.storage || typeof this.storage.loadStorage !== 'function') return this.enabled;
    try {
      const parsed = parseAudioEnabled(this.storage.loadStorage(this.storageKey));
      if (parsed !== null) {
        this.enabled = parsed;
        this.syncGain();
      }
    } catch {
      // 存储异常时静默降级，不中断音频与游戏逻辑
    }
    return this.enabled;
  }

  /** 将当前音效/BGM 开关偏好写入独立存储键 */
  saveEnabledPreference() {
    if (!this.storage || typeof this.storage.saveStorage !== 'function') return;
    try {
      this.storage.saveStorage(this.storageKey, { enabled: this.enabled });
    } catch {
      // 忽略存储配额或隐私模式异常
    }
  }

  /** 在浏览器或小游戏环境的空闲时机自动预热全部音效、当前天气 BGM 与雨声 PCM（Node 测试环境不创建定时器） */
  schedulePrewarm() {
    if (this.prewarmScheduled) return;
    const g = /** @type {any} */ (globalThis);
    const isRuntime = typeof window !== 'undefined' || Boolean(g.tt) || Boolean(g.wx);
    if (!isRuntime) return;
    this.prewarmScheduled = true;
    const run = () => {
      this.prewarm(normalizeWeather(this.weatherId));
    };
    if (typeof g.requestIdleCallback === 'function') {
      g.requestIdleCallback(run, { timeout: 600 });
    } else if (typeof g.setTimeout === 'function') {
      g.setTimeout(run, 80);
    }
  }

  /**
   * 预热：提前算好全部 13 个音效、当前天气 BGM 与雨声的纯 JS PCM，避免首次点击卡顿。
   * 其余天气的 BGM 在首次切换到时再按需渲染并缓存。
   * @param {WeatherId} [weather='sunny']
   */
  prewarm(weather = 'sunny') {
    const key = normalizeWeather(weather);
    try {
      for (const [id, recipe] of Object.entries(SFX_RECIPES)) {
        if (!this.sfxPcmCache.has(id)) {
          this.sfxPcmCache.set(id, recipe(RECIPE_SAMPLE_RATE));
        }
      }
      if (!this.bgmPcmCache.has(key)) {
        this.bgmPcmCache.set(key, renderBgm(RECIPE_SAMPLE_RATE, { weather: key }));
      }
      if (!this.rainPcmCache) {
        this.rainPcmCache = renderRain(RECIPE_SAMPLE_RATE);
      }
    } catch {
      // 预热失败不影响后续按需渲染
    }
  }

  /** @returns {AudioContext | null} */
  createNativeContext() {
    const g = /** @type {any} */ (globalThis);
    const Ctx = g.AudioContext || g.webkitAudioContext;
    if (Ctx) return new Ctx();
    if (g.tt && typeof g.tt.createWebAudioContext === 'function') {
      return g.tt.createWebAudioContext();
    }
    if (g.wx && typeof g.wx.createWebAudioContext === 'function') {
      return g.wx.createWebAudioContext();
    }
    return null;
  }

  /** @returns {AudioContext | null} */
  ensureContext() {
    try {
      if (!this.ctx) {
        const ctx = this.createNativeContext();
        if (!ctx || typeof ctx.createGain !== 'function') return null;
        this.ctx = ctx;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled && !this.hidden ? MASTER_VOLUME : 0;

        // 软限幅防削波（优先使用 DynamicsCompressorNode）
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const limiter = this.ctx.createDynamicsCompressor();
          limiter.threshold.value = -6;
          limiter.knee.value = 12;
          limiter.ratio.value = 6;
          limiter.attack.value = 0.004;
          limiter.release.value = 0.12;
          this.masterGain.connect(limiter);
          limiter.connect(this.ctx.destination);
        } else {
          this.masterGain.connect(this.ctx.destination);
        }

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = BGM_VOLUME;
        this.bgmGain.connect(this.masterGain);

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0;
        this.rainGain.connect(this.masterGain);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = SFX_VOLUME;
        this.sfxGain.connect(this.masterGain);
      }

      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        safeCatch(this.ctx.resume());
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  resumeOnGesture() {
    if (this.enabled && !this.hidden && this.ctx?.state !== 'running') this.ensureContext();
  }

  /**
   * 将 22050Hz Float32Array PCM 转为 AudioBuffer（由底层硬件/引擎自动重采样）
   * @param {AudioContext} ctx
   * @param {Float32Array} pcm
   */
  toAudioBuffer(ctx, pcm) {
    if (typeof ctx.createBuffer !== 'function') return null;
    const buf = ctx.createBuffer(1, pcm.length, RECIPE_SAMPLE_RATE);
    buf.getChannelData(0).set(pcm);
    return buf;
  }

  /** @param {SfxType} type */
  getSfxBuffer(type) {
    const ctx = this.ctx;
    if (!ctx) return null;
    let buf = this.sfxBuffers.get(type);
    if (!buf) {
      let pcm = this.sfxPcmCache.get(type);
      if (!pcm) {
        const recipe = /** @type {any} */ (ALL_SFX_RECIPES)[type];
        if (!recipe) return null;
        pcm = recipe(RECIPE_SAMPLE_RATE);
        this.sfxPcmCache.set(type, pcm);
      }
      buf = this.toAudioBuffer(ctx, pcm);
      if (!buf) return null;
      this.sfxBuffers.set(type, buf);
    }
    return buf;
  }

  /**
   * 根据调用参数解析实际音效名与播放速率/增益（兼容原有无参调用）
   * @param {string} type
   * @param {{ power?: number, distance?: number, speed?: number, rate?: number, gain?: number, throttleMs?: number } | null | undefined} opts
   */
  resolveSfxPlayback(type, opts) {
    let resolvedType = type;
    let rate = Number.isFinite(opts?.rate) ? /** @type {number} */ (opts.rate) : null;
    let gain = Number.isFinite(opts?.gain) ? Math.max(0.05, Math.min(1.4, /** @type {number} */ (opts.gain))) : 1;
    let throttleMs =
      Number.isFinite(opts?.throttleMs) && /** @type {number} */ (opts.throttleMs) >= 0
        ? /** @type {number} */ (opts.throttleMs)
        : /** @type {any} */ (SFX_THROTTLE_MS)[type] ?? SFX_THROTTLE_MS.default;

    if (type === 'cast' && Number.isFinite(opts?.power)) {
      const p = Math.max(0, Math.min(1, /** @type {number} */ (opts.power)));
      if (p < 0.42) resolvedType = 'cast_light';
      else if (p > 0.72) resolvedType = 'cast_heavy';
      if (rate === null) rate = 0.92 + p * 0.22;
    } else if (type === 'splash' && Number.isFinite(opts?.distance)) {
      const d = Math.max(0, Math.min(1, /** @type {number} */ (opts.distance)));
      if (d > 0.62) {
        resolvedType = 'splash_far';
        gain *= 0.85 - (d - 0.62) * 0.4;
      } else if (d < 0.35) {
        resolvedType = 'splash_near';
      }
      if (rate === null) rate = 0.94 + d * 0.2;
    } else if ((type === 'reel_ratchet' || type === 'reel_tick') && Number.isFinite(opts?.speed)) {
      const sp = Math.max(0.2, Math.min(2.5, /** @type {number} */ (opts.speed)));
      if (rate === null) rate = 0.82 + Math.min(1.5, sp) * 0.38;
      throttleMs = Math.max(38, Math.round(105 / Math.max(0.5, sp)));
    }

    return { resolvedType, rate, gain, throttleMs };
  }

  /**
   * 播放音效（支持静音拦截、同类节流与按力度/距离/速度区分的参数化变体）
   * @param {SfxType} type
   * @param {{ power?: number, distance?: number, speed?: number, rate?: number, gain?: number, throttleMs?: number }} [opts]
   */
  playSfx(type, opts) {
    if (!this.enabled || this.hidden) return false;
    if (this.deferredStartup && !this.bgmStarted) {
      this.pendingFirstSfx = { type, opts };
      return false;
    }
    try {
      const { resolvedType, rate, gain, throttleMs } = this.resolveSfxPlayback(type, opts);
      const nowMs = this.now();
      const last = this.lastSfxAt.get(resolvedType);
      if (throttleMs > 0 && last !== undefined && nowMs - last < throttleMs) {
        return false;
      }

      const ctx = this.ensureContext();
      if (!ctx || !this.sfxGain || typeof ctx.createBufferSource !== 'function') return false;
      const buf = this.getSfxBuffer(/** @type {SfxType} */ (resolvedType));
      if (!buf) return false;

      this.lastSfxAt.set(resolvedType, nowMs);

      const src = ctx.createBufferSource();
      src.buffer = buf;

      if (src.playbackRate) {
        if (rate !== null) {
          src.playbackRate.value = Math.max(0.5, Math.min(2.2, rate));
        } else if (!EXACT_PITCH_SFX.has(resolvedType)) {
          // 轻度随机音高抖动，避免高频垂钓动作听觉疲劳
          const jitter =
            resolvedType === 'nibble'
              ? 0.06
              : resolvedType === 'reel_tick' || resolvedType === 'reel_ratchet'
                ? 0.045
                : resolvedType === 'feed' ||
                    resolvedType === 'equip' ||
                    resolvedType === 'coin' ||
                    resolvedType === 'bite' ||
                    resolvedType === 'charge'
                  ? 0.024
                  : 0.038;
          src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
        }
      }

      if (Math.abs(gain - 1) > 0.01 && typeof ctx.createGain === 'function') {
        const gNode = ctx.createGain();
        gNode.gain.value = gain;
        src.connect(gNode);
        gNode.connect(this.sfxGain);
      } else {
        src.connect(this.sfxGain);
      }
      src.start();
      return true;
    } catch {
      // 音频环境异常时静默降级，不中断游戏逻辑
      return false;
    }
  }

  /** 开始生态缸撸鱼呼噜循环声（幂等；静音或隐藏时不启动） */
  startPurrLoop() {
    if (!this.enabled || this.hidden || this.activePurr) return false;
    if (this.deferredStartup && !this.bgmStarted) return false;
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxGain || typeof ctx.createBufferSource !== 'function' || typeof ctx.createGain !== 'function') {
        return false;
      }
      const buf = this.getSfxBuffer('purr_loop');
      if (!buf) return false;
      const now = ctx.currentTime || 0;
      const purrGain = ctx.createGain();
      purrGain.gain.value = 0.0001;
      purrGain.connect(this.sfxGain);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(purrGain);
      src.start();
      rampGain(purrGain.gain, 0.72, now, PURR_FADE_SEC, 'linear');
      this.activePurr = { src, gain: purrGain };
      return true;
    } catch {
      return false;
    }
  }

  /** 停止生态缸撸鱼呼噜循环声（手指离开或静音时平滑淡出） */
  stopPurrLoop() {
    if (!this.activePurr) return;
    const prev = this.activePurr;
    this.activePurr = null;
    try {
      const now = this.ctx?.currentTime || 0;
      rampGain(prev.gain.gain, 0.0001, now, PURR_FADE_SEC, 'linear');
      prev.src.onended = () => {
        try { prev.src.disconnect(); } catch { /* ignore */ }
        try { prev.gain.disconnect(); } catch { /* ignore */ }
      };
      try {
        prev.src.stop(now + PURR_FADE_SEC + 0.02);
      } catch {
        try { prev.src.stop(); } catch { /* ignore */ }
      }
    } catch {
      // ignore
    }
  }

  isPurring() {
    return Boolean(this.activePurr);
  }

  startBgmOnGesture() {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (!this.bgmStarted) {
        this.bgmStarted = true;
        this.startBgmLoop(false);
        if (!this.deferredStartup || this.weatherId === 'rainy') this.startRainLoop();
        const firstSfx = this.pendingFirstSfx;
        this.pendingFirstSfx = null;
        if (firstSfx) this.playSfx(firstSfx.type, firstSfx.opts);
      }
      this.syncGain();
    } catch {
      // 静默降级
    }
  }

  /** 网页交给 Worker，小游戏和无法打开 Worker 的网页使用小批次合成。 @param {WeatherId} key */
  prepareBgm(key) {
    if (this.pendingBgm.has(key)) return;
    this.pendingBgm.add(key);
    const finish = (pcm) => {
      this.pendingBgm.delete(key);
      this.bgmPcmCache.set(key, pcm);
      if (normalizeWeather(this.weatherId) === key && this.enabled && !this.hidden) {
        this.startBgmLoop(Boolean(this.activeBgm));
      }
    };

    if (this.prepareBgmInWorker(key, finish, () => this.prepareBgmInSlices(key, finish))) return;
    this.prepareBgmInSlices(key, finish);
  }

  /** @param {WeatherId} key @param {(pcm: Float32Array) => void} finish @param {() => void} fallback */
  prepareBgmInWorker(key, finish, fallback) {
    const g = /** @type {any} */ (globalThis);
    if (typeof document === 'undefined' || g.wx || g.tt || typeof Worker !== 'function') return false;
    let worker;
    try {
      worker = new Worker(new URL('./bgmWorker.js', import.meta.url), { type: 'module' });
      const onFailure = () => {
        worker.terminate();
        fallback();
      };
      worker.onerror = (event) => {
        event.preventDefault();
        onFailure();
      };
      worker.onmessageerror = onFailure;
      worker.onmessage = ({ data }) => {
        worker.terminate();
        finish(data);
      };
      worker.postMessage({ sampleRate: RECIPE_SAMPLE_RATE, weather: key });
      return true;
    } catch {
      worker?.terminate();
      return false;
    }
  }

  /** @param {WeatherId} key @param {(pcm: Float32Array) => void} finish */
  prepareBgmInSlices(key, finish) {
    const steps = renderBgmSteps(RECIPE_SAMPLE_RATE, { weather: key });
    const advance = () => {
      try {
        if (this.hidden || !this.enabled || normalizeWeather(this.weatherId) !== key) {
          this.pendingBgm.delete(key);
          return;
        }
        const start = audioClock();
        let step = steps.next();
        while (!step.done && audioClock() - start < BGM_SLICE_MS) step = steps.next();
        if (!step.done) {
          setTimeout(advance, 0);
          return;
        }
        finish(step.value);
      } catch {
        this.pendingBgm.delete(key);
      }
    };
    setTimeout(advance, 0);
  }

  /** @param {boolean} [crossfade=true] */
  startBgmLoop(crossfade = true) {
    try {
      const ctx = this.ctx;
      if (!ctx || !this.bgmGain || typeof ctx.createBufferSource !== 'function') return;
      const key = normalizeWeather(this.weatherId);
      if (this.deferredStartup && !this.bgmBuffers.has(key) && !this.bgmPcmCache.has(key)) {
        this.prepareBgm(key);
        return;
      }
      const now = ctx.currentTime || 0;

      // 旧 BGM 轨平滑淡出后再 stop 与断连，消除切天气硬切咔哒并释放节点
      if (this.activeBgm) {
        const prev = this.activeBgm;
        this.activeBgm = null;
        if (crossfade) {
          rampGain(prev.gain.gain, 0.0001, now, BGM_FADE_SEC, 'linear');
          prev.src.onended = () => {
            try { prev.src.disconnect(); } catch { /* ignore */ }
            try { prev.gain.disconnect(); } catch { /* ignore */ }
          };
          try { prev.src.stop(now + BGM_FADE_SEC + 0.03); } catch {
            try { prev.src.stop(); } catch { /* ignore */ }
          }
        } else {
          try { prev.src.stop(); } catch { /* ignore */ }
          try { prev.src.disconnect(); } catch { /* ignore */ }
          try { prev.gain.disconnect(); } catch { /* ignore */ }
        }
      }

      let buf = this.bgmBuffers.get(key);
      if (!buf) {
        let pcm = this.bgmPcmCache.get(key);
        if (!pcm) {
          pcm = renderBgm(RECIPE_SAMPLE_RATE, { weather: key });
          this.bgmPcmCache.set(key, pcm);
        }
        buf = this.toAudioBuffer(ctx, pcm);
        if (!buf) return;
        this.bgmBuffers.set(key, buf);
      }

      const trackGain = ctx.createGain();
      trackGain.gain.value = crossfade ? 0.0001 : 1;
      trackGain.connect(this.bgmGain);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(trackGain);
      src.start();

      if (crossfade) {
        rampGain(trackGain.gain, 1, now, BGM_FADE_SEC, 'linear');
      }
      this.activeBgm = { src, gain: trackGain, weather: key };
    } catch {
      // 音频环境异常时静默降级
    }
  }

  startRainLoop() {
    try {
      const ctx = this.ctx;
      if (!ctx || !this.rainGain || this.rainSource || typeof ctx.createBufferSource !== 'function') return;
      if (!this.rainBuffer) {
        if (!this.rainPcmCache) {
          this.rainPcmCache = renderRain(RECIPE_SAMPLE_RATE);
        }
        this.rainBuffer = this.toAudioBuffer(ctx, this.rainPcmCache);
        if (!this.rainBuffer) return;
      }
      const src = ctx.createBufferSource();
      src.buffer = this.rainBuffer;
      src.loop = true;
      src.connect(this.rainGain);
      src.start();
      this.rainSource = src;
    } catch {
      // 音频环境异常时静默降级
    }
  }

  /** @param {boolean} enabled */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.stopPurrLoop();
      this.pendingFirstSfx = null;
    } else {
      this.resumePreparedBgm();
    }
    this.saveEnabledPreference();
    this.syncGain();
  }

  isEnabled() {
    return this.enabled;
  }

  /** @param {boolean} hidden */
  setHidden(hidden) {
    this.hidden = Boolean(hidden);
    if (this.hidden) {
      this.stopPurrLoop();
      this.pendingFirstSfx = null;
    } else {
      this.resumePreparedBgm();
    }
    this.syncGain();
    try {
      if (this.ctx) {
        if (this.hidden && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
          safeCatch(this.ctx.suspend());
        } else if (!this.hidden && this.enabled && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
          safeCatch(this.ctx.resume());
        }
      }
    } catch {
      // 静默降级
    }
  }

  resumePreparedBgm() {
    if (!this.deferredStartup || !this.bgmStarted || !this.enabled || this.hidden) return;
    if (this.activeBgm?.weather !== normalizeWeather(this.weatherId)) {
      this.startBgmLoop(Boolean(this.activeBgm));
    }
    if (this.weatherId === 'rainy') this.startRainLoop();
  }

  /** @param {string} weatherId */
  setWeather(weatherId) {
    if (this.weatherId === weatherId) return;
    this.weatherId = weatherId;
    if (this.bgmStarted && this.ctx) {
      this.startBgmLoop(true);
      if (this.deferredStartup && weatherId === 'rainy' && this.enabled && !this.hidden) this.startRainLoop();
    }
    this.syncGain();
  }

  syncGain() {
    try {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime || 0;
      const masterTarget = this.enabled && !this.hidden ? MASTER_VOLUME : 0;
      rampGain(this.masterGain.gain, masterTarget, now, BGM_FADE_SEC, 'linear');
      if (this.rainGain) {
        const rainTarget = this.weatherId === 'rainy' ? RAIN_VOLUME : 0;
        rampGain(this.rainGain.gain, rainTarget, now, 0.35, 'target');
      }
    } catch {
      // 静默降级
    }
  }
}

export const sharedAudioEngine = new CozyAudioEngine({ deferredStartup: true });
