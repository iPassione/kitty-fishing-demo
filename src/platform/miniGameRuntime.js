// @ts-check
/**
 * 微信和抖音小游戏复用的 Canvas 运行时。
 *
 * 将宿主画布、视口、触摸、前后台事件和帧调度接到 createApp。
 * 存档和音频暂停由 createApp 的 onHide / onShow 统一处理。
 */

import { createApp } from '../app/createApp.js?v=e72585b2';
import { createDouyinLifecycle } from './douyinLifecycle.js?v=e72585b2';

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
export function readMiniGameSystemInfo(api) {
  let info = {};
  for (const method of ['getWindowInfo', 'getSystemInfoSync']) {
    try {
      if (typeof api?.[method] !== 'function') continue;
      const windowInfo = api[method]();
      if (windowInfo && (asNumber(windowInfo.windowWidth) || asNumber(windowInfo.screenWidth))) {
        info = windowInfo;
        break;
      }
    } catch {
      // 旧版基础库可能暴露方法，但不支持调用。
    }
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
    const safeEdge = asNumber(safeArea.bottom) ?? (safeArea.top + (asNumber(safeArea.height) || Math.max(0, screenHeight - safeTop)));
    safeBottom = Math.max(0, screenHeight - safeEdge);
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

  /** @template T @param {() => T} fn */
  function safe(fn) {
    try {
      return fn();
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
    startPurrLoop: () => Boolean(safe(() => engine.startPurrLoop?.())),
    stopPurrLoop: () => { safe(() => engine.stopPurrLoop?.()); },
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
 * 构建 createApp 使用的存储、触觉、音频、图片与视口端口。
 *
 * @param {any} api 小游戏平台 API
 * @param {{ audio?: any, name?: string }} [options]
 */
export function createMiniGamePlatformPort(api, options) {
  const opts = options || {};
  const audio = createAudioPort(opts.audio);

  return {
    name: opts.name || 'douyin',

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

    /** 图片构造失败时由渲染层回退到程序化绘制。 */
    createImage: function () {
      try {
        return api && typeof api.createImage === 'function' ? api.createImage() : null;
      } catch (err) {
        return null;
      }
    },

    /** 每次读取最新系统信息，供 createApp.resize 重新计算安全区 */
    getSystemInfo: function () {
      return readMiniGameSystemInfo(api);
    },

    audio: audio,
  };
}

/**
 * @typedef {{ width?: number, height?: number, dpr?: number }} TouchView
 */

/**
 * 把宿主触摸点映射到 Canvas 逻辑坐标。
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
  const animationHost = typeof g.requestAnimationFrame === 'function' ? g : g.GameGlobal;
  if (typeof animationHost?.requestAnimationFrame === 'function') {
    return {
      name: 'requestAnimationFrame',
      request: function (cb) {
        return animationHost.requestAnimationFrame(cb);
      },
      cancel: function (id) {
        if (typeof animationHost.cancelAnimationFrame === 'function') animationHost.cancelAnimationFrame(id);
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
 * 创建小游戏运行时，使用同一套 Canvas 和应用入口。
 *
 * @param {any} api 小游戏平台 API
 * @param {{
 *   canvas?: any,
 *   ctx?: any,
 *   platform?: any,
 *   audio?: any,
 *   host?: 'douyin' | 'wechat',
 *   keyboard?: { available: () => boolean, prompt: (options: any) => Promise<string | null> },
 *   sharePhoto?: (canvas: any) => Promise<any>,
 *   createApp?: (options: any) => any,
 *   createStartup?: (app: any) => (ctx: any, viewport: { width: number, height: number }, nowMs: number) => boolean,
 *   raf?: { request: (cb: (now?: number) => void) => any, cancel?: (id: any) => void },
 *   adUnitId?: string,
 *   developerBuild?: boolean,
 *   share?: { title?: string, imageUrl?: string, query?: string },
 *   onError?: (err: any) => void,
 * }} [options]
 */
export function createMiniGameRuntime(api, options) {
  const opts = options || {};
  const host = opts.host || 'douyin';
  const isWechat = host === 'wechat';
  const apiName = isWechat ? 'wx' : 'tt';

  if (!api || (typeof api !== 'object' && typeof api !== 'function')) {
    throw new Error(`[${host}Runtime] 缺少 ${apiName} 平台对象`);
  }

  let canvas = opts.canvas || null;
  if (!canvas) {
    if (typeof api.createCanvas !== 'function') {
      throw new Error(`[${host}Runtime] ${apiName}.createCanvas 不可用`);
    }
    canvas = api.createCanvas();
  }
  if (!canvas) throw new Error(`[${host}Runtime] ${apiName}.createCanvas 返回了空画布`);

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

  const sysInfo = readMiniGameSystemInfo(api);
  const basePlatform = opts.platform || createMiniGamePlatformPort(api, { audio: opts.audio, name: host });
  const developerBuild = isWechat && opts.developerBuild === true;
  const platform = developerBuild ? {
    ...basePlatform,
    loadStorage: (key) => basePlatform.loadStorage?.(`kitty_fishing_developer_v1:${key}`) ?? null,
    saveStorage: (key, value) => basePlatform.saveStorage?.(`kitty_fishing_developer_v1:${key}`, value),
  } : basePlatform;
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
    ...(opts.keyboard ? { keyboard: opts.keyboard } : {}),
    ...(opts.sharePhoto ? { share: opts.sharePhoto } : {}),
    ...(developerBuild ? { developerBuild: true } : {}),
  });
  let startupFrame = opts.createStartup?.(app) ?? null;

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
  let touchIdentifier = null;
  let backgrounded = false;

  /** @param {any} event */
  function handleTouchStart(event) {
    if (startupFrame || backgrounded || (isWechat && lastPoint)) return;
    const touch = firstTouch(event, false);
    const point = mapTouchPoint(touch, touchView);
    if (!point) {
      stats.ignoredTouches++;
      return;
    }
    lastPoint = point;
    touchIdentifier = touch.identifier ?? null;
    stats.touches++;
    callApp('pointerDown', point.x, point.y);
  }

  /** @param {any} touchList */
  function findActiveTouch(touchList) {
    return Array.prototype.find.call(touchList || [], (touch) => touch.identifier === touchIdentifier);
  }

  /** @param {any} event */
  function handleTouchMove(event) {
    if (backgrounded || (isWechat && !lastPoint)) return;
    const touch = isWechat && touchIdentifier !== null ? findActiveTouch(event?.touches) : firstTouch(event, false);
    const point = mapTouchPoint(touch, touchView);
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
    if (backgrounded || (isWechat && !lastPoint)) return;
    const touch = isWechat && touchIdentifier !== null ? findActiveTouch(event?.changedTouches) : firstTouch(event, true);
    if (isWechat && touchIdentifier !== null && event?.changedTouches?.length && !touch) return;
    const point = mapTouchPoint(touch, touchView) || lastPoint;
    lastPoint = null;
    touchIdentifier = null;
    if (!point) {
      stats.ignoredTouches++;
      return;
    }
    callApp('pointerUp', point.x, point.y);
  }

  /** @type {{ offName: string, handler: (event: any) => void }[]} */
  const boundEvents = [];

  /** @param {string} name @param {(event: any) => void} handler */
  function bindHostEvent(name, handler) {
    if (typeof api[name] !== 'function') return false;
    try {
      api[name](handler);
      boundEvents.push({ offName: 'off' + name.slice(2), handler: handler });
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  /** @param {any} event */
  function handleTouchCancel(event) {
    if (backgrounded || !lastPoint) return;
    if (touchIdentifier !== null && event?.changedTouches?.length && !findActiveTouch(event.changedTouches)) return;
    lastPoint = null;
    touchIdentifier = null;
    // 结束游戏手势，取消坐标落在界面按钮的命中。
    callApp('pointerUp', -1, -1);
  }

  const touchBound = bindHostEvent('onTouchStart', handleTouchStart);
  bindHostEvent('onTouchMove', handleTouchMove);
  bindHostEvent('onTouchEnd', handleTouchEnd);
  if (isWechat) {
    bindHostEvent('onTouchCancel', handleTouchCancel);
    bindHostEvent('onWindowResize', refreshViewport);
  }
  if (!touchBound) stats.touchUnavailable = true;

  function refreshViewport() {
    const next = readMiniGameSystemInfo(api);
    const { width, height, dpr, safeTop, safeBottom, menuButton } = next;
    if (width === sysInfo.width && height === sysInfo.height && dpr === sysInfo.dpr &&
        safeTop === sysInfo.safeTop && safeBottom === sysInfo.safeBottom &&
        JSON.stringify(menuButton) === JSON.stringify(sysInfo.menuButton)) return;
    Object.assign(sysInfo, next);
    Object.assign(touchView, { width, height, dpr });
    callApp('resize', width, height, dpr, { safeArea: { top: safeTop, bottom: safeBottom }, menuButton });
  }

  function unbindHostEvents() {
    for (let i = 0; i < boundEvents.length; i += 1) {
      const item = boundEvents[i];
      if (typeof api[item.offName] === 'function') {
        try {
          api[item.offName](item.handler);
        } catch (err) {
          lastError = err;
        }
      }
    }
    boundEvents.length = 0;
  }

  const lifecycle = createDouyinLifecycle(api, {
    adUnitId: opts.adUnitId,
    share: opts.share,
    onShow: function () {
      if (isWechat) {
        backgrounded = false;
        refreshViewport();
      }
      callApp('onShow');
      if (isWechat) scheduleNext();
    },
    onHide: function () {
      if (isWechat) {
        backgrounded = true;
        lastPoint = null;
        touchIdentifier = null;
        cancelFrame();
      }
      callApp('onHide');
    },
  });

  const driver = resolveFrameDriver(canvas, opts);
  let running = false;
  /** @type {any} */
  let frameToken = null;

  function scheduleNext() {
    if (!running || backgrounded || frameToken !== null) return;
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
    if (!running || backgrounded) return;
    const nowMs = typeof now === 'number' && isFinite(now) ? now : Date.now();
    stats.frames++;
    try {
      if (startupFrame?.(ctx, sysInfo, nowMs)) startupFrame = null;
      if (!startupFrame) app.frame(nowMs);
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

  function cancelFrame() {
    if (frameToken !== null) {
      try {
        driver.cancel(frameToken);
      } catch (err) {
        lastError = err;
      }
      frameToken = null;
    }
  }

  function stop() {
    running = false;
    cancelFrame();
  }

  function destroy() {
    stop();
    unbindHostEvents();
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
