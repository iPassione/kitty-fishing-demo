// @ts-check
import { createDouyinLifecycle } from './douyinLifecycle.js?v=e72585b2';
import { createMiniGamePlatformPort, createMiniGameRuntime } from './miniGameRuntime.js?v=e72585b2';
import { hasKeyboardInput, requestFishNameInput, shareAquariumPhoto } from './aquariumPlatform.js?v=e72585b2';

/** @param {any} api @param {string} adUnitId */
function createWechatAds(api, adUnitId) {
  if (!adUnitId || typeof api?.createRewardedVideoAd !== 'function') return undefined;
  const lifecycle = createDouyinLifecycle(api, { adUnitId });
  return {
    isAvailable: () => true,
    show: async () => {
      const result = await lifecycle.showRewardedAd();
      return { completed: result.rewarded, reason: result.reason };
    },
  };
}

/**
 * @param {any} api
 * @param {NonNullable<Parameters<typeof createMiniGameRuntime>[1]>} [options]
 */
export function createWechatRuntime(api, options = {}) {
  const { adUnitId, ...runtimeOptions } = options;
  const env = { wx: api };
  const platform = options.platform || {
    ...createMiniGamePlatformPort(api, { audio: options.audio, name: 'wechat' }),
    ads: createWechatAds(api, adUnitId || ''),
  };
  return createMiniGameRuntime(api, {
    ...runtimeOptions,
    host: 'wechat',
    platform,
    keyboard: options.keyboard || {
      available: () => hasKeyboardInput(env),
      prompt: (params) => requestFishNameInput({ ...params, env }),
    },
    sharePhoto: options.sharePhoto || ((canvas) => shareAquariumPhoto(canvas, { env })),
  });
}
