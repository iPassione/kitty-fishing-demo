// @ts-check
// 保留抖音入口及测试使用的公开接口。
export {
  createAudioPort,
  createMiniGamePlatformPort as createDouyinPlatformPort,
  createMiniGameRuntime as createDouyinRuntime,
  mapTouchPoint,
  readMiniGameSystemInfo as readDouyinSystemInfo,
} from './miniGameRuntime.js?v=489f6f6b';
