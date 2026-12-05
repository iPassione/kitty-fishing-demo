// @ts-check
/**
 * 网页端薄启动入口（M4-01）：
 * 仅负责取 DOM Canvas、包装浏览器平台能力、转发指针/尺寸/前后台事件与驱动 rAF 循环。
 * 全部游戏逻辑与界面绘制已收敛至 src/app/createApp.js 与纯 Canvas UI。
 */
import { createApp } from './app/createApp.js?v=e72585b2';
import { defaultPlatform, isSfxEnabled, playSfx, setSfxEnabled } from './platform/adapter.js?v=e72585b2';
import { CozyBgmPlayer } from './platform/bgmPlayer.js?v=e72585b2';
import { createDevAdPort } from './platform/adPort.js?v=e72585b2';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game-canvas'));
const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
const bgm = new CozyBgmPlayer();

function readCanvasSize() {
  const rect = canvas.parentElement?.getBoundingClientRect() || canvas.getBoundingClientRect();
  return {
    width: Math.max(240, rect?.width || window.innerWidth || 390),
    height: Math.max(420, rect?.height || window.innerHeight || 680),
    dpr: Math.min(window.devicePixelRatio || 1, 2),
  };
}

const webPlatform = {
  name: 'web',
  loadStorage: defaultPlatform.loadStorage,
  saveStorage: defaultPlatform.saveStorage,
  vibrateShort: defaultPlatform.vibrateShort,
  now: defaultPlatform.now,
  // M3-05：网页原型没有真实广告，用开发模拟广告（约 0.6 秒后当作看完）来调试激励视频流程；充值保持关闭
  ads: createDevAdPort(),
  createImage: () => new Image(),
  getSystemInfo: () => {
    const size = readCanvasSize();
    return {
      width: size.width,
      height: size.height,
      dpr: size.dpr,
      safeTop: 0,
      safeBottom: 0,
      menuButton: null,
    };
  },
  audio: {
    available: true,
    playSfx,
    setBgm: (weatherId) => bgm.setWeather(weatherId),
    setEnabled: (enabled) => {
      setSfxEnabled(enabled);
      bgm.setEnabled(enabled);
    },
    isEnabled: () => isSfxEnabled(),
    unlock: () => bgm.startOnGesture(),
    onHide: () => bgm.setHidden(true),
    onShow: () => bgm.setHidden(false),
  },
};

const initial = readCanvasSize();
const app = createApp({
  canvas,
  ctx,
  platform: webPlatform,
  width: initial.width,
  height: initial.height,
  dpr: initial.dpr,
  safeArea: { top: 0, bottom: 0 },
  menuButton: null,
});

function toCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  };
}

window.addEventListener('resize', () => {
  const next = readCanvasSize();
  app.resize(next.width, next.height, next.dpr);
});

canvas.addEventListener('pointerdown', (e) => {
  const pt = toCanvasCoords(e.clientX, e.clientY);
  app.pointerDown(pt.x, pt.y);
});

window.addEventListener('pointermove', (e) => {
  const pt = toCanvasCoords(e.clientX, e.clientY);
  app.pointerMove(pt.x, pt.y);
});

window.addEventListener('pointerup', (e) => {
  const pt = toCanvasCoords(e.clientX, e.clientY);
  app.pointerUp(pt.x, pt.y);
});

window.addEventListener('pointercancel', (e) => {
  const pt = toCanvasCoords(e.clientX, e.clientY);
  app.pointerUp(pt.x, pt.y);
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const pt = toCanvasCoords(e.clientX, e.clientY);
    app.wheel(e.deltaY, pt.x, pt.y);
  },
  { passive: false }
);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) app.onHide();
  else app.onShow();
});

window.addEventListener('pagehide', () => app.onHide());

function loop(now) {
  globalThis.kittyDebug?.recordFrame?.(now);
  app.frame(now);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
