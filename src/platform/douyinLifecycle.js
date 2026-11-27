// @ts-check
/**
 * 抖音小游戏生命周期与交互封装（M4-01 工程骨架）。
 *
 * 只做「tt 生命周期 → 游戏回调」的转换，不 import 任何游戏代码，
 * 入口（minigame/game.js）负责把存档函数、音频引擎和 UI 回调传进来：
 *
 *   const lifecycle = createDouyinLifecycle(tt, {
 *     saveState: () => state.save(),
 *     audio: boundAudio,          // 有 setHidden()，或有 onHide()/onShow()
 *     onShow: () => app.onShow(),
 *     onHide: () => app.onHide(),
 *     adUnitId: '<抖音激励视频广告位>',
 *   });
 *   lifecycle.start();
 *
 * 设计约束：
 * - 前后台切换的存档、音频暂停恢复、分享、激励视频都必须「失败就降级」，
 *   任何一步抛错都不能中断游戏主循环。所以这里所有平台调用都包了 try/catch。
 * - 不创建定时器、不轮询，纯事件驱动；showRewardedAd() 的 Promise 只由
 *   onClose / onError / 调用失败三处结算，不会悬挂。
 * - 本文件尚未在抖音开发者工具或真机上验证（M4-00 探针还没人跑），
 *   真机行为以实测为准，不能当成已经跑通的平台能力。
 */

const DEFAULT_SHARE_TITLE = 'Kitty Fishing! 小猫垂钓';

/**
 * 取平台方法并绑定 this，缺失或类型不对时返回 null。
 * @param {any} api
 * @param {string} name
 * @returns {((...args: any[]) => any) | null}
 */
function methodOf(api, name) {
  if (!api || typeof api[name] !== 'function') return null;
  return api[name].bind(api);
}

/**
 * @typedef {Object} LifecycleOptions
 * @property {() => void} [saveState] 存档回调，显式保存一次（例如 state.save()）
 * @property {(info: { wasHidden: boolean }) => void} [onShow] 回到前台后调用
 * @property {(info: { saved: boolean }) => void} [onHide] 切到后台存档后调用
 * @property {any} [audio] 音频引擎或包装层：有 setHidden(bool)，或有 onHide()/onShow()
 * @property {{ title?: string, imageUrl?: string, query?: string }} [share] 分享默认参数
 * @property {string} [adUnitId] 激励视频广告位 id；不填则激励视频直接降级
 */

/**
 * 创建抖音生命周期封装。
 * @param {any} api 抖音的 tt 全局对象（测试里可传同形状的假对象）
 * @param {LifecycleOptions} [options]
 */
export function createDouyinLifecycle(api, options) {
  const opts = options || {};
  const shareBase = opts.share || {};
  const audio = opts.audio || null;
  const saveState = typeof opts.saveState === 'function' ? opts.saveState : null;
  const adUnitId = typeof opts.adUnitId === 'string' ? opts.adUnitId : '';

  const stats = {
    saves: 0,
    saveFailures: 0,
    shows: 0,
    hides: 0,
    shares: 0,
    shareFailures: 0,
    ads: 0,
  };

  let hidden = false;
  let started = false;
  let boundShow = false;
  let boundHide = false;

  /** @type {any} */
  let ad = null;
  /** @type {string} */
  let adUnavailableReason = '';
  /** @type {((result: { rewarded: boolean, reason: string }) => void) | null} */
  let pendingAdResolve = null;
  /** @type {any} */
  let lastError = null;

  /**
   * 音频暂停 / 恢复。优先用包装层的 onHide/onShow，其次用引擎的 setHidden。
   * @param {boolean} isHidden
   */
  function setAudioHidden(isHidden) {
    if (!audio) return;
    try {
      if (isHidden) {
        if (typeof audio.onHide === 'function') {
          audio.onHide();
          return;
        }
        if (typeof audio.setHidden === 'function') audio.setHidden(true);
        return;
      }
      if (typeof audio.onShow === 'function') {
        audio.onShow();
        return;
      }
      if (typeof audio.setHidden === 'function') audio.setHidden(false);
    } catch (err) {
      lastError = err;
    }
  }

  /** 立即存档一次。成功返回 true；没有回调或回调抛错返回 false。 */
  function saveNow() {
    if (!saveState) return false;
    try {
      saveState();
      stats.saves++;
      return true;
    } catch (err) {
      lastError = err;
      stats.saveFailures++;
      return false;
    }
  }

  /** 切后台：存档 → 暂停音频 → 通知入口。重复调用不重复写档。 */
  function handleHide() {
    if (hidden) return { saved: false, duplicate: true };
    hidden = true;
    stats.hides++;

    const saved = saveNow();
    setAudioHidden(true);
    if (typeof opts.onHide === 'function') {
      try {
        opts.onHide({ saved });
      } catch (err) {
        lastError = err;
      }
    }
    return { saved };
  }

  /** 回前台：恢复音频 → 通知入口。首次启动时 wasHidden 为 false。 */
  function handleShow() {
    const wasHidden = hidden;
    hidden = false;
    stats.shows++;

    setAudioHidden(false);
    if (typeof opts.onShow === 'function') {
      try {
        opts.onShow({ wasHidden });
      } catch (err) {
        lastError = err;
      }
    }
    return { wasHidden };
  }

  /** 注册 tt.onShow / tt.onHide。重复调用无副作用；平台缺回调时只做手动驱动。 */
  function start() {
    if (started) return;
    started = true;
    const onShow = methodOf(api, 'onShow');
    const onHide = methodOf(api, 'onHide');
    if (onShow) {
      try {
        onShow(handleShow);
        boundShow = true;
      } catch (err) {
        lastError = err;
      }
    }
    if (onHide) {
      try {
        onHide(handleHide);
        boundHide = true;
      } catch (err) {
        lastError = err;
      }
    }
  }

  /**
   * 反注册。抖音基础库部分版本没有 offShow/offHide，缺了就只断开自己的标记，
   * 已经注册的回调继续存在（对退出游戏没有实际影响）。
   */
  function stop() {
    if (!started) return;
    started = false;
    const offShow = methodOf(api, 'offShow');
    const offHide = methodOf(api, 'offHide');
    if (boundShow && offShow) {
      try {
        offShow(handleShow);
      } catch (err) {
        lastError = err;
      }
    }
    if (boundHide && offHide) {
      try {
        offHide(handleHide);
      } catch (err) {
        lastError = err;
      }
    }
    boundShow = false;
    boundHide = false;
  }

  /**
   * 拼分享参数，去掉空字符串字段（抖音收到空 imageUrl 会退回截图，显式删更稳）。
   * @param {{ title?: string, imageUrl?: string, query?: string }} [overrides]
   */
  function buildShareConfig(overrides) {
    const merged = Object.assign({}, shareBase, overrides || {});
    /** @type {{ title: string, imageUrl?: string, query?: string }} */
    const config = { title: merged.title || DEFAULT_SHARE_TITLE };
    if (merged.imageUrl) config.imageUrl = merged.imageUrl;
    if (merged.query) config.query = merged.query;
    return config;
  }

  /**
   * 主动调起分享面板。
   * 返回值 ok 只表示「请求已发出」，不代表用户真的分享成功；抖音没有可靠的
   * 分享成功回调，这里不假装有。
   * @param {{ title?: string, imageUrl?: string, query?: string }} [overrides]
   */
  function share(overrides) {
    const config = buildShareConfig(overrides);
    const shareAppMessage = methodOf(api, 'shareAppMessage');
    if (!shareAppMessage) {
      stats.shareFailures++;
      return { ok: false, reason: 'unavailable', config };
    }
    stats.shares++;
    try {
      shareAppMessage(config);
      return { ok: true, reason: 'requested', config };
    } catch (err) {
      lastError = err;
      stats.shareFailures++;
      return { ok: false, reason: 'threw', error: err, config };
    }
  }

  /**
   * 结算当前等待中的激励视频 Promise（重复结算自动忽略）。
   * @param {boolean} rewarded
   * @param {string} reason
   */
  function resolvePendingAd(rewarded, reason) {
    const resolve = pendingAdResolve;
    pendingAdResolve = null;
    if (resolve) resolve({ rewarded, reason });
  }

  /**
   * 懒创建并缓存激励视频实例。不可用时返回 null，并把原因记在 adUnavailableReason。
   * 只绑一次 onClose / onError，避免多次 show 叠加监听。
   */
  function ensureAd() {
    if (ad) return ad;
    if (!adUnitId) {
      adUnavailableReason = 'no-ad-unit';
      return null;
    }
    const createAd = methodOf(api, 'createRewardedVideoAd');
    if (!createAd) {
      adUnavailableReason = 'unavailable';
      return null;
    }
    let instance = null;
    try {
      instance = createAd({ adUnitId });
    } catch (err) {
      lastError = err;
      adUnavailableReason = 'create-failed';
      return null;
    }
    if (!instance) {
      adUnavailableReason = 'create-failed';
      return null;
    }
    try {
      if (typeof instance.onClose === 'function') {
        instance.onClose((res) => {
          const ended = Boolean(res && res.isEnded);
          resolvePendingAd(ended, ended ? 'completed' : 'skipped');
        });
      }
    } catch (err) {
      lastError = err;
    }
    try {
      if (typeof instance.onError === 'function') {
        instance.onError((err) => {
          lastError = err;
          resolvePendingAd(false, 'error');
        });
      }
    } catch (err) {
      lastError = err;
    }
    ad = instance;
    return ad;
  }

  /**
   * 播激励视频。永远返回 Promise，永不 reject：
   *   { rewarded: true,  reason: 'completed' }  完整看完，可以发奖
   *   { rewarded: false, reason: 'skipped' | 'error' | 'busy' | 'unavailable' |
   *                            'no-ad-unit' | 'create-failed' | 'show-threw' |
   *                            'show-missing' | 'load-failed' }
   * 调用方只需判断 rewarded，其余情况按「没看广告」处理。
   */
  function showRewardedAd() {
    if (pendingAdResolve) return Promise.resolve({ rewarded: false, reason: 'busy' });
    const instance = ensureAd();
    if (!instance) {
      return Promise.resolve({
        rewarded: false,
        reason: adUnavailableReason || 'unavailable',
      });
    }
    if (typeof instance.show !== 'function') {
      return Promise.resolve({ rewarded: false, reason: 'show-missing' });
    }

    stats.ads++;
    return new Promise((resolve) => {
      pendingAdResolve = resolve;

      /** @param {string} reason */
      const fail = (reason) => resolvePendingAd(false, reason);

      try {
        const shown = instance.show();
        // 首次播放常见「未加载」失败：补一次 load + show，再失败就降级。
        if (shown && typeof shown.catch === 'function') {
          shown.catch(() => {
            const reload =
              typeof instance.load === 'function'
                ? Promise.resolve().then(() => instance.load())
                : Promise.reject(new Error('no-load'));
            reload
              .then(() => instance.show())
              .catch(() => fail('load-failed'));
          });
        }
      } catch (err) {
        lastError = err;
        fail('show-threw');
      }
    });
  }

  return {
    start,
    stop,
    /** 手动驱动，供入口或测试调用 */
    handleShow,
    handleHide,
    saveNow,
    share,
    showRewardedAd,
    /** 激励视频是否具备调用条件（不创建实例） */
    canShowRewardedAd: () => Boolean(adUnitId) && Boolean(methodOf(api, 'createRewardedVideoAd')),
    isHidden: () => hidden,
    isStarted: () => started,
    /** 只读日志用途，测试与调试读这个对象 */
    stats,
    getLastError: () => lastError,
  };
}
