// @ts-check
import {
  getCatfishImage,
  getKittyHatImage,
  getKittyRigImage,
  getKittySkinImage,
  getPierImage,
  getSceneImageForBiome,
  getUiImage,
  getWeatherSkyImage,
  hasPendingImageLoads,
} from '../render/assetLoader.js?v=e72585b2';
import { SAKURA_HAIRPIN_ID } from '../core/seasonalEvents.js?v=e72585b2';
import { kittyRigImages, kittySkinRig, loadKittyRig } from '../render/kittyRig.js?v=e72585b2';

const FISHING_ICONS = /** @type {const} */ ([
  'icon_shell', 'icon_purr', 'icon_map', 'icon_yarn',
  'tab_fishing', 'tab_aquarium', 'tab_book', 'tab_shop',
]);

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h @param {number} elapsed */
function drawLoadingScreen(ctx, w, h, elapsed) {
  const x = w / 2;
  const y = h * 0.45;
  ctx.save();
  ctx.fillStyle = '#fff6df';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5c4636';
  ctx.font = 'bold 27px sans-serif';
  ctx.fillText('小猫垂钓', x, y);
  ctx.font = '14px sans-serif';
  ctx.fillText(elapsed >= 10000 ? '资源加载较慢，请稍候' : '正在加载资源', x, y + 39);

  const active = Math.floor(elapsed / 300) % 3;
  for (let dot = 0; dot < 3; dot++) {
    ctx.fillStyle = dot === active ? '#a6592c' : '#e9c79c';
    ctx.beginPath();
    ctx.arc(x + (dot - 1) * 13, y + 64, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** @param {ReturnType<typeof import('../app/createApp.js?v=e72585b2').createApp>} app */
export function createWechatStartup(app) {
  const state = app.getState();
  const renderer = app.getRenderer();
  let rigPending = true;
  let firstFrameMs = null;
  loadKittyRig().then((rig) => {
    renderer.kittyRig = rig;
    rigPending = false;
  });

  const requestImages = () => {
    const biomeId = state.currentBiomeId;
    getSceneImageForBiome(biomeId);
    getWeatherSkyImage(state.getCurrentWeather().id);
    getPierImage();
    for (const icon of FISHING_ICONS) getUiImage(icon);

    renderer.syncShadowsForBiome(biomeId, renderer.width, renderer.height, renderer.height * 0.44);
    for (const { speciesId } of renderer.shadows) getCatfishImage(speciesId);

    const skinId = state.selectedSkin || 'orange_tabby';
    const hat = state.selectedHat;
    const tail = state.accessories.tail.equipped;
    if (hat === SAKURA_HAIRPIN_ID) getKittyRigImage('accessories', `hat_${hat}.png`);
    if (tail) getKittyRigImage('accessories', `tail_${tail}.png`);
    if (rigPending) return;
    if (kittySkinRig(renderer.kittyRig, skinId)?.partsAvailable) {
      const parts = kittyRigImages(skinId, hat, state.accessories);
      if (parts.body && parts.head && parts.tail && parts.arm_front) return;
    }
    getKittySkinImage(skinId);
    getKittyHatImage(hat);
  };

  /** @param {CanvasRenderingContext2D} ctx @param {{ width: number, height: number }} viewport @param {number} nowMs */
  return (ctx, { width, height }, nowMs) => {
    const imagesPending = hasPendingImageLoads(requestImages);
    if (!rigPending && !imagesPending) return true;
    if (firstFrameMs === null) firstFrameMs = nowMs;
    drawLoadingScreen(ctx, width, height, Math.max(0, nowMs - firstFrameMs));
    return false;
  };
}
