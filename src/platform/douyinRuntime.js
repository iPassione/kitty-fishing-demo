// @ts-check
/**
 * 抖音小游戏运行时启动层（M4-02）。
 *
 * 职责只有一件：把 tt 平台能力翻译成 createApp 的标准入口，并驱动主循环。
 *
 *   tt.createCanvas() ──► canvas / ctx
 *   tt.getSystemInfoSync() ──► width / height / dpr / safeTop / safeBottom / menuButton
 *   tt.onTouchStart/Move/End ──► app.pointerDown / pointerMove / pointerUp
 *   tt.onShow/onHide ──► createDouyinLifecycle ──► app.onShow / app.onHide
 *   requestAnimationFrame ──► app.frame(nowMs)
 *
 * 正式入口（minigame/game.js）按下面这样组合即可：
 *
 *   import { sharedAudioEngine } from '../src/platform/audio/audioEngine.js';
 *   import { createDouyinRuntime } from '../src/platform/douyinRuntime.js';
 *
 *   const runtime = createDouyinRuntime(tt, { audio: sharedAudioEngine });
 *   runtime.start();
 *
 * 设计约束：
 * - 前后台存档与音频暂停由 createApp 的 onHide / onShow 统一负责，
 *   所以桥接层不再给 lifecycle 传 saveState / audio，避免同一件事做两遍。
 * - 所有平台调用都包 try/catch：任何一步失败（缺 API、抛错）都不能让游戏主循环崩掉。
 * - 尚未在抖音开发者工具或真机验证（M4-00 探针仍未有人跑），本文件是待验证代码；
 *   真机行为以实测为准。音频能否出声取决于 audioEngine 对 tt Web Audio 的支持。
 */

import { createApp } from '../app/createApp.js';
import { createDouyinLifecycle } from './douyinLifecycle.js';

/** @param {any} value @returns {number | null} */
function asNumber(value) {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

/**
 * 取第一个有限数字，用于兼容 clientX / x / pageX 等不同字段。
 * @param {...any} values
 * @returns {number | null}
 */
function firstNumber(...values) {
  for (let i = 0; i < values.length; i += 1) {
    if (typeof values[i] === 'number' && isFinite(values[i])) return values[i];
  }
  return null;
}

/**
 * 读取右上角系统胶囊。读不到返回 null，UI 按网页端规则布局。
 * @param {any} api
 * @returns {{ top: number, left: number, right: number, bottom: number, width: number, height: number } | null}
 */
function readMenuButton(api) {
  if (!api || typeof api.getMenuButtonBoundingClientRect !== 'function') return null;
  try {
    const rect = api.getMenuButtonBoundingClientRect();
    if (!rect || typeof rect.top !== 'number' || typeof rect.right !== 'number') return null;
    const left = asNumber(rect.left) !== null ? rect.left : rect.right - (asNumber(rect.width) || 0);
    const width = asNumber(rect.width) || Math.max(0, rect.right - left);
    const height = asNumber(rect.height) || Math.max(0, (asNumber(rect.bottom) || rect.top) - rect.top);
    const bottom = asNumber(rect.bottom) !== null ? rect.bottom : rect.top + height;
    return { top: rect.top, left: left, right: rect.right, bottom: bottom, width: width, height: height };
  } catch (err) {
    return null;
  }
}

/**
 * 读取设备逻辑尺寸、dpr 与安全区（UI_SPEC 4.2 约定形状）。
 *
 * - dpr 原样上报（最多 3），createApp 内部再把渲染分辨率压到 2；
 *   触摸坐标疑似设备像素时要用原始 dpr 除回去，所以这里不能先裁成 2。
 * - 老基础库没有 safeArea 时至少避开状态栏（statusBarHeight）。
 *
 * @param {any} api
 * @returns {{ width: number, height: number, dpr: number, safeTop: number, safeBottom: number, menuButton: ReturnType<typeof readMenuButton> }}
 */
export function readDouyinSystemInfo(api) {
  let info = {};
  try {
    if (api && typeof api.getSystemInfoSync === 'function') info = api.getSystemInfoSync() || {};
  } catch (err) {
    info = {};
  }

  const width = Math.max(1, asNumber(info.windowWidth) || asNumber(info.screenWidth) || 375);
  const height = Math.max(1, asNumber(info.windowHeight) || asNumber(info.screenHeight) || 667);
  const screenHeight = asNumber(info.screenHeight) || height;
  const dpr = Math.min(3, Math.max(1, asNumber(info.pixelRatio) || 1));

  let safeTop = 0;
  let safeBottom = 0;
  const safeArea = info.safeArea;
  if (safeArea && asNumber(safeArea.top) !== null) {
    safeTop = Math.max(0, safeArea.top);
    const safeHeight = asNumber(safeArea.height) || Math.max(0, screenHeight - safeTop);
    safeBottom = Math.max(0, screenHeight - (safeArea.top + safeHeight));
  } else {
    safeTop = Math.max(0, asNumber(info.statusBarHeight) || 0);
  }

  return {
    width: width,
    height: height,
    dpr: dpr,
    safeTop: safeTop,
    safeBottom: safeBottom,
    menuButton: readMenuButton(api),
  };
}

/**
 * 把音频引擎适配成 createApp 期待的 platform.audio 小接口。
 * 方法名沿用 src/platform/audio/audioEngine.js 的现状（setWeather / setHidden / startBgmOnGesture）。
 * 没有引擎时返回 available:false 的安全空实现，createApp 会显示为静音。
 * @param {any} engine
 */
export function createAudioPort(engine) {
  const noop = function () {};

  if (!engine) {
    return {
      available: false,
      playSfx: noop,
      setBgm: noop,
      setEnabled: noop,
      isEnabled: function () {
        return false;
      },
      unlock: noop,
      onHide: noop,
      onShow: noop,
    };
  }

  /** @param {() => void} fn */
  function safe(fn) {
    try {
      fn();
    } catch (err) {
      // 音频失败只影响听感，不能打断游戏
    }
  }

  return {
    available: true,
    playSfx: function (type) {
      if (typeof engine.playSfx === 'function') {
        safe(function () {
          engine.playSfx(type);
        });
      }
    },
    setBgm: function (weatherId) {
      if (typeof engine.setWeather === 'function') {
        safe(function () {
          engine.setWeather(weatherId);
        });
      }
    },
    setEnabled: function (enabled) {
      if (typeof engine.setEnabled === 'function') {
        safe(function () {
          engine.setEnabled(enabled);
        });
      }
    },
    isEnabled: function () {
      try {
        return typeof engine.isEnabled === 'function' ? Boolean(engine.isEnabled()) : true;
      } catch (err) {
        return false;
      }
    },
    unlock: function () {
      if (typeof engine.startBgmOnGesture === 'function') {
        safe(function () {
          engine.startBgmOnGesture();
        });
      }
    },
    onHide: function () {
      if (typeof engine.setHidden === 'function') {
        safe(function () {
          engine.setHidden(true);
        });
      }
    },
    onShow: function () {
      if (typeof engine.setHidden === 'function') {
        safe(function () {
          engine.setHidden(false);
        });
      }
    },
  };
}

/**
 * 构建 createApp 需要的平台端口。只依赖 tt API 与注入的音频引擎，不 import 游戏逻辑。
 *
 * 注意：minigame/platform.js 里还有一份探路阶段的 createDouyinPlatform，
 * 两者口径一致；正式入口统一用本文件，后续由主管合并时删掉旧的一份即可。
 *
 * @param {any} api 抖音的 tt 全局对象
 * @param {{ audio?: any }} [options]
 */
export function createDouyinPlatformPort(api, options) {
  const opts = options || {};
  const audio = createAudioPort(opts.audio);

  return {
    name: 'douyin',

    /** 存储值与 web adapter 一致：字符串 JSON；读损坏数据返回 null，不抛错。 */
    loadStorage: function (key) {
      try {
        if (!api || typeof api.getStorageSync !== 'function') return null;
        const raw = api.getStorageSync(key);
        if (raw === '' || raw === null || raw === undefined) return null;
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch (err) {
        return null;
      }
    },

    saveStorage: function (key, value) {
      try {
        if (api && typeof api.setStorageSync === 'function') {
          api.setStorageSync(key, JSON.stringify(value));
        }
      } catch (err) {
        // 存储配额或隐私限制时静默降级，游戏照常运行
      }
    },

    vibrateShort: function () {
      try {
        if (api && typeof api.vibrateShort === 'function') api.vibrateShort({ type: 'medium' });
      } catch (err) {
        // 部分机型不支持震动
      }
    },

    now: function () {
      return Date.now();
    },

    playSfx: function (type) {
      audio.playSfx(type);
    },

    /** 抖音端图片加载；失败返回 null，由渲染层回退到程序化绘制 */
    createImage: function () {
      try {
        return api && typeof api.createImage === 'function' ? api.createImage() : null;
      } catch (err) {
        return null;
      }
    },

    /** 每次读取最新系统信息，供 createApp.resize 重新计算安全区 */
    getSystemInfo: function () {
      return readDouyinSystemInfo(api);
    },

    audio: audio,
  };
}

/**
 * @typedef {{ width?: number, height?: number, dpr?: number }} TouchView
 */

/**
 * 把 tt 触摸点映射到 Canvas 逻辑坐标。
 *
 * 坐标字段按 clientX/clientY → x/y → pageX/pageY 顺序读取。
 * M4-00 探针提示：个别版本回报的是设备像素。这里做保守兜底——
 * 只有坐标明显超出逻辑尺寸时才除以 dpr，正常情况保持原值，避免误缩放。
 *
 * @param {any} touch
 * @param {TouchView} [view]
 * @returns {{ x: number, y: number } | null}
 */
export function mapTouchPoint(touch, view) {
  if (!touch) return null;

  const rawX = firstNumber(touch.clientX, touch.x, touch.pageX);
  const rawY = firstNumber(touch.clientY, touch.y, touch.pageY);
  if (rawX === null || rawY === null) return null;

  let x = rawX;
  let y = rawY;

  const viewLike = view || {};
  const width = asNumber(viewLike.width) || 0;
  const height = asNumber(viewLike.height) || 0;
  const dpr = Math.max(1, asNumber(viewLike.dpr) || 1);
  if (dpr > 1 && ((width > 0 && x > width + 1) || (height > 0 && y > height + 1))) {
    x /= dpr;
    y /= dpr;
  }
  return { x: x, y: y };
}

/**
 * 取事件里的第一个触点。开始/移动优先 touches，抬手优先 changedTouches。
 * @param {any} event
 * @param {boolean} preferChanged
 */
function firstTouch(event, preferChanged) {
  if (!event) return null;
  const changed = event.changedTouches;
  const touches = event.touches;
  const primary = preferChanged ? changed : touches;
  const secondary = preferChanged ? touches : changed;
  if (primary && primary.length) return primary[0];
  if (secondary && secondary.length) return secondary[0];
  return null;
}

/**
 * rAF 优先，退到 canvas.requestAnimationFrame，再退到 setTimeout(16ms)。
 * 测试可通过 options.raf = { request, cancel } 注入手动时钟。
 * @param {any} canvas
 * @param {{ raf?: { request: (cb: (now?: number) => void) => any, cancel?: (id: any) => void } }} [options]
 */
function resolveFrameDriver(canvas, options) {
  const opts = options || {};
  if (opts.raf && typeof opts.raf.request === 'function') {
    return {
      name: 'injected',
      request: function (cb) {
        return opts.raf.request(cb);
      },
      cancel: function (id) {
        if (opts.raf && typeof opts.raf.cancel === 'function') opts.raf.cancel(id);
      },
    };
  }

  const g = /** @type {any} */ (globalThis);
  if (typeof g.requestAnimationFrame === 'function') {
    return {
      name: 'requestAnimationFrame',
      request: function (cb) {
        return g.requestAnimationFrame(cb);
      },
      cancel: function (id) {
        if (typeof g.cancelAnimationFrame === 'function') g.cancelAnimationFrame(id);
      },
    };
  }

  if (canvas && typeof canvas.requestAnimationFrame === 'function') {
    return {
      name: 'canvas.requestAnimationFrame',
      request: function (cb) {
        return canvas.requestAnimationFrame(cb);
      },
      cancel: function (id) {
        if (typeof canvas.cancelAnimationFrame === 'function') canvas.cancelAnimationFrame(id);
      },
    };
  }

  return {
    name: 'setTimeout',
    request: function (cb) {
      return setTimeout(function () {
        cb(Date.now());
      }, 16);
    },
    cancel: function (id) {
      clearTimeout(id);
    },
  };
}

/**
 * 创建抖音运行时。只做平台 → createApp 的桥接；游戏状态、存档、音频恢复都在 createApp 内。
 *
 * @param {any} api 抖音的 tt 全局对象
 * @param {{
 *   canvas?: any,
 *   ctx?: any,
 *   platform?: any,
 *   audio?: any,
 *   createApp?: (options: any) => any,
 *   raf?: { request: (cb: (now?: number) => void) => any, cancel?: (id: any) => void },
 *   adUnitId?: string,
 *   share?: { title?: string, imageUrl?: string, query?: string },
 *   onError?: (err: any) => void,
 * }} [options]
 */
export function createDouyinRuntime(api, options) {
  const opts = options || {};

  if (!api || (typeof api !== 'object' && typeof api !== 'function')) {
    throw new Error('[douyinRuntime] 缺少 tt 平台对象：请在抖音小游戏环境运行');
  }

  let canvas = opts.canvas || null;
  if (!canvas) {
    if (typeof api.createCanvas !== 'function') {
      throw new Error('[douyinRuntime] tt.createCanvas 不可用：请在抖音小游戏环境运行，或通过 options.canvas 注入画布');
    }
    canvas = api.createCanvas();
  }
  if (!canvas) throw new Error('[douyinRuntime] tt.createCanvas 返回了空画布');

  let ctx = opts.ctx || null;
  if (!ctx) {
    if (typeof canvas.getContext !== 'function') {
      throw new Error('[douyinRuntime] 画布没有 getContext，无法取得 2D 上下文');
    }
    try {
      ctx = canvas.getContext('2d');
    } catch (err) {
      ctx = null;
    }
    if (!ctx) throw new Error('[douyinRuntime] 画布没有可用的 2D 上下文');
  }

  const sysInfo = readDouyinSystemInfo(api);
  const platform = opts.platform || createDouyinPlatformPort(api, { audio: opts.audio });
  const appFactory = typeof opts.createApp === 'function' ? opts.createApp : createApp;

  const app = appFactory({
    canvas: canvas,
    ctx: ctx,
    platform: platform,
    width: sysInfo.width,
    height: sysInfo.height,
    dpr: sysInfo.dpr,
    safeArea: { top: sysInfo.safeTop, bottom: sysInfo.safeBottom },
    menuButton: sysInfo.menuButton,
  });

  /** @type {{ frames: number, frameErrors: number, touches: number, ignoredTouches: number, touchUnavailable: boolean }} */
  const stats = {
    frames: 0,
    frameErrors: 0,
    touches: 0,
    ignoredTouches: 0,
    touchUnavailable: false,
  };

  /** @type {any} */
  let lastError = null;

  /** @param {string} name @param {...any} args */
  function callApp(name, ...args) {
    const fn = app ? app[name] : null;
    if (typeof fn !== 'function') return false;
    try {
      fn.apply(app, args);
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  const touchView = { width: sysInfo.width, height: sysInfo.height, dpr: sysInfo.dpr };
  /** @type {{ x: number, y: number } | null} */
  let lastPoint = null;

  /** @param {any} event */
  function handleTouchStart(event) {
    const point = mapTouchPoint(firstTouch(event, false), touchView);
    if (!point) {
      stats.ignoredTouches++;
      return;
    }
    lastPoint = point;
    stats.touches++;
    callApp('pointerDown', point.x, point.y);
  }

  /** @param {any} event */
  function handleTouchMove(event) {
    const point = mapTouchPoint(firstTouch(event, false), touchView);
    if (!point) {
      stats.ignoredTouches++;
      return;
    }
    lastPoint = point;
    callApp('pointerMove', point.x, point.y);
  }

  /** @param {any} event */
  function handleTouchEnd(event) {
    // 抬手事件偶尔只有空 touches；优先 changedTouches，再退到最近一次坐标
    const point = mapTouchPoint(firstTouch(event, true), touchView) || lastPoint;
    lastPoint = null;
    if (!point) {
      stats.ignoredTouches++;
      return;
    }
    callApp('pointerUp', point.x, point.y);
  }

  /** @type {{ offName: string, handler: (event: any) => void }[]} */
  const boundTouches = [];

  /** @param {string} name @param {(event: any) => void} handler */
  function bindTouch(name, handler) {
    if (typeof api[name] !== 'function') return false;
    try {
      api[name](handler);
      boundTouches.push({ offName: 'off' + name.slice(2), handler: handler });
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  const touchBound = bindTouch('onTouchStart', handleTouchStart);
  bindTouch('onTouchMove', handleTouchMove);
  bindTouch('onTouchEnd', handleTouchEnd);
  if (!touchBound) stats.touchUnavailable = true;

  function unbindTouches() {
    for (let i = 0; i < boundTouches.length; i += 1) {
      const item = boundTouches[i];
      if (typeof api[item.offName] === 'function') {
        try {
          api[item.offName](item.handler);
        } catch (err) {
          lastError = err;
        }
      }
    }
    boundTouches.length = 0;
  }

  const lifecycle = createDouyinLifecycle(api, {
    adUnitId: opts.adUnitId,
    share: opts.share,
    onShow: function () {
      callApp('onShow');
    },
    onHide: function () {
      callApp('onHide');
    },
  });

  const driver = resolveFrameDriver(canvas, opts);
  let running = false;
  /** @type {any} */
  let frameToken = null;

  function scheduleNext() {
    if (!running) return;
    try {
      frameToken = driver.request(tick);
    } catch (err) {
      lastError = err;
      stats.frameErrors++;
      running = false;
      frameToken = null;
    }
  }

  /** @param {number} [now] */
  function tick(now) {
    frameToken = null;
    if (!running) return;
    const nowMs = typeof now === 'number' && isFinite(now) ? now : Date.now();
    stats.frames++;
    try {
      app.frame(nowMs);
    } catch (err) {
      lastError = err;
      stats.frameErrors++;
      if (typeof opts.onError === 'function') {
        try {
          opts.onError(err);
        } catch (callbackErr) {
          lastError = callbackErr;
        }
      }
    }
    scheduleNext();
  }

  function start() {
    if (running) return;
    running = true;
    lifecycle.start();
    scheduleNext();
  }

  function stop() {
    running = false;
    if (frameToken !== null) {
      try {
        driver.cancel(frameToken);
      } catch (err) {
        lastError = err;
      }
      frameToken = null;
    }
  }

  function destroy() {
    stop();
    unbindTouches();
    try {
      lifecycle.stop();
    } catch (err) {
      lastError = err;
    }
  }

  return {
    app: app,
    canvas: canvas,
    ctx: ctx,
    platform: platform,
    lifecycle: lifecycle,
    sysInfo: sysInfo,
    start: start,
    stop: stop,
    destroy: destroy,
    isRunning: function () {
      return running;
    },
    /** 调试用：当前主循环调度器名称（requestAnimationFrame / canvas.requestAnimationFrame / setTimeout / injected） */
    getFrameDriver: function () {
      return driver.name;
    },
    getLastError: function () {
      return lastError;
    },
    /** 调试用：按当前视口手动映射一个触摸点 */
    mapTouch: function (touch) {
      return mapTouchPoint(touch, touchView);
    },
    /** 手动驱动触摸（测试或无事件环境） */
    handleTouchStart: handleTouchStart,
    handleTouchMove: handleTouchMove,
    handleTouchEnd: handleTouchEnd,
    stats: stats,
  };
}
