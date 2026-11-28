// @ts-check
/**
 * 激励视频与充值的平台端口（M3-05）。这里只定义接口和开发用的模拟实现，没有接入任何真实广告 / 支付 SDK。
 *
 * 广告端口（platform.ads）：
 *   isAvailable(placement) → boolean        当前能不能看这个广告位
 *   show(placement) → Promise<{ completed: boolean, reason?: string, simulated?: boolean }>
 *     completed 为 true 才发奖励；用户中途关掉、加载失败都返回 false。
 *
 * 支付端口（platform.payment）：
 *   isEnabled() → boolean
 *   purchase(productId) → Promise<{ ok: boolean, reason?: string }>
 *
 * 平台没有提供 ads / payment 时，createApp 使用这里的“不可用”实现：界面不显示广告按钮、不显示价格。
 * 真实接入（抖音 tt.createRewardedVideoAd、虚拟支付）需要广告位 id、支付资质与服务端校验，另立任务，
 * 并在开发者工具和真机验证后才能标记为可用。
 */

/** 没有广告能力时的端口 */
export const UNAVAILABLE_ADS = Object.freeze({
  isAvailable: () => false,
  /** @returns {Promise<{ completed: boolean, reason?: string }>} */
  show: () => Promise.resolve({ completed: false, reason: 'unavailable' }),
});

/** 充值关闭时的端口 */
export const DISABLED_PAYMENT = Object.freeze({
  isEnabled: () => false,
  /** @returns {Promise<{ ok: boolean, reason?: string }>} */
  purchase: () => Promise.resolve({ ok: false, reason: 'disabled' }),
});

/**
 * 开发用的模拟广告：延迟一会儿后当作看完。只用于网页原型调试，界面会提示“开发模拟”。
 * @param {{ delayMs?: number, schedule?: (fn: () => void, ms: number) => any }} [options]
 */
export function createDevAdPort(options = {}) {
  const delayMs = options.delayMs ?? 600;
  const schedule = options.schedule || ((fn, ms) => setTimeout(fn, ms));
  return {
    simulated: true,
    isAvailable: () => true,
    /** @param {string} _placement */
    show: (_placement) =>
      new Promise((resolve) => {
        schedule(() => resolve({ completed: true, simulated: true }), delayMs);
      }),
  };
}

/**
 * 把平台传入的 ads 规范成完整端口；缺方法时视为不可用。
 * @param {any} ads
 */
export function normalizeAdPort(ads) {
  if (!ads || typeof ads.show !== 'function') return UNAVAILABLE_ADS;
  return {
    simulated: Boolean(ads.simulated),
    isAvailable: (/** @type {string} */ p) => (typeof ads.isAvailable === 'function' ? Boolean(ads.isAvailable(p)) : true),
    show: (/** @type {string} */ p) =>
      Promise.resolve()
        .then(() => ads.show(p))
        .then((r) => ({ completed: Boolean(r && r.completed), reason: r?.reason, simulated: Boolean(r?.simulated) }))
        .catch((err) => ({ completed: false, reason: String(err?.message || err || 'error'), simulated: false })),
  };
}

/**
 * 把平台传入的 payment 规范成完整端口；缺方法时视为关闭。
 * @param {any} payment
 */
export function normalizePaymentPort(payment) {
  if (!payment || typeof payment.purchase !== 'function') return DISABLED_PAYMENT;
  return {
    isEnabled: () => (typeof payment.isEnabled === 'function' ? Boolean(payment.isEnabled()) : false),
    purchase: (/** @type {string} */ id) =>
      Promise.resolve()
        .then(() => payment.purchase(id))
        .then((r) => ({ ok: Boolean(r && r.ok), reason: r?.reason }))
        .catch((err) => ({ ok: false, reason: String(err?.message || err || 'error') })),
  };
}
