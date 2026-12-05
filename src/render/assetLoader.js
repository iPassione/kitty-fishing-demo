// @ts-check
/**
 * 静态美术资源按需异步加载与缓存模块
 * - 不在模块导入时全量预加载，首次绘制某鱼或进入某海域时才触发加载，减少无意义的 404 请求。
 * - 所有图片加载均不阻塞游戏启动；未加载完成或 404 时同步查询安全返回 null，由渲染层回退到程序化绘制。
 * - 加载失败会保留在缓存中，后续查询不会重复请求同一张缺失图片。
 * - OPT-01：场景图优先用 JPG（`assets/scenes/*.jpg`），缺失时回退到旧 PNG；鱼图需要透明通道，始终用 PNG。
 */

/** 图片加载成功时派发的全局事件名，供界面刷新缩略图等轻量重绘 */
export const ASSET_LOADED_EVENT = 'kitty:asset-loaded';

export const SCENE_ASSET_PATHS = {
  bg_dandelion_creek: 'assets/scenes/bg_dandelion_creek.jpg',
  bg_sakura_lake: 'assets/scenes/bg_sakura_lake.jpg',
  bg_starlight_sea: 'assets/scenes/bg_starlight_sea.jpg',
  bg_misty_pool: 'assets/scenes/bg_misty_pool.jpg',
  bg_aurora_fjord: 'assets/scenes/bg_aurora_fjord.jpg',
  bg_yunmeng_marsh: 'assets/scenes/bg_yunmeng_marsh.jpg',
  bg_aquarium: 'assets/scenes/bg_aquarium.jpg',
};

/**
 * OPT-01 之前的 PNG 场景图。JPG 还没生成（压缩脚本未跑）时按顺序回退，
 * 这样切路径和跑 `tools/optimize_assets.py` 的先后顺序不影响游戏可用性。
 */
const SCENE_FALLBACK_PATHS = {
  bg_dandelion_creek: 'assets/scenes/bg_dandelion_creek.png',
  bg_sakura_lake: 'assets/scenes/bg_sakura_lake.png',
  bg_starlight_sea: 'assets/scenes/bg_starlight_sea.png',
  bg_misty_pool: 'assets/scenes/bg_misty_pool.png',
  bg_aquarium: 'assets/scenes/bg_aquarium.png',
};

/**
 * 场景图的加载候选列表：JPG 优先，PNG 兜底。
 * @param {keyof typeof SCENE_ASSET_PATHS} sceneKey
 * @returns {string[]}
 */
function buildSceneCandidates(sceneKey) {
  const primary = SCENE_ASSET_PATHS[sceneKey];
  if (!primary) return [];
  const fallback = SCENE_FALLBACK_PATHS[sceneKey];
  return fallback && fallback !== primary ? [primary, fallback] : [primary];
}

/**
 * @typedef {{ status: 'loading' | 'loaded' | 'error', image: HTMLImageElement | null, url: string }} AssetEntry
 */

/** @type {Map<string, AssetEntry>} */
const cache = new Map();

/** @type {Set<AssetEntry> | null} */
let observedImages = null;

/**
 * 只检查本次同步查询涉及的图片，其他页面的异步请求不会阻塞它。
 * @param {() => void} readImages
 */
export function hasPendingImageLoads(readImages) {
  const previous = observedImages;
  const images = new Set();
  observedImages = images;
  try {
    readImages();
  } finally {
    observedImages = previous;
  }
  for (const image of images) {
    if (image.status === 'loading') return true;
  }
  return false;
}

/** @type {(() => any) | null} */
let customImageFactory = null;

/**
 * 注入自定义图片构造器（供抖音 tt.createImage / 微信 wx.createImage 或测试使用）
 * @param {(() => any) | null} factory
 */
export function setImageFactory(factory) {
  customImageFactory = typeof factory === 'function' ? factory : null;
}

/** 清空贴图缓存（供单元测试隔离使用） */
export function resetAssetCache() {
  cache.clear();
}

/** @type {((path: string) => string | null | Promise<string | null>) | null} */
let imagePathResolver = null;

/** 抖音入口注入分包路径解析；网页继续使用原始路径。 */
export function setImagePathResolver(resolver) {
  imagePathResolver = typeof resolver === 'function' ? resolver : null;
}

/** 创建跨平台图片对象：优先注入工厂，其次浏览器 Image，再次 tt/wx.createImage */
function createPlatformImage() {
  if (customImageFactory) return customImageFactory();
  const g = /** @type {any} */ (globalThis);
  const miniApi = g.tt || g.wx || null;
  if (miniApi && typeof miniApi.createImage === 'function') {
    return miniApi.createImage();
  }
  if (typeof Image !== 'undefined') {
    return new Image();
  }
  return null;
}

/**
 * 通知界面某张图片已就绪（非浏览器环境静默跳过）
 * @param {string} key
 */
function notifyAssetLoaded(key) {
  const g = /** @type {any} */ (globalThis);
  if (typeof g.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return;
  try {
    g.dispatchEvent(new CustomEvent(ASSET_LOADED_EVENT, { detail: { key } }));
  } catch {
    // 自定义事件不可用时忽略，不影响贴图缓存本身
  }
}

/**
 * 生成猫猫鱼立绘缓存键
 * @param {string} speciesId
 */
export function getCatfishAssetKey(speciesId) {
  return `catfish:${speciesId}`;
}

/**
 * 生成猫猫鱼立绘相对路径
 * @param {string} speciesId
 */
export function getCatfishAssetUrl(speciesId) {
  return `assets/catfish/${speciesId}.png`;
}

/**
 * 异步预加载单张图片并缓存（幂等，永不抛出异常）
 * @param {string} key
 * @param {string | string[]} url 单个地址，或按优先级排列的候选地址列表
 */
export function preloadImage(key, url) {
  const candidates = Array.isArray(url) ? url.filter(Boolean) : url ? [url] : [];
  if (!key || candidates.length === 0 || cache.has(key)) return;
  const g = /** @type {any} */ (globalThis);
  const miniApi = g.tt || g.wx || null;
  const canCreate =
    Boolean(customImageFactory) ||
    typeof Image !== 'undefined' ||
    Boolean(miniApi && typeof miniApi.createImage === 'function');
  if (!canCreate) {
    cache.set(key, { status: 'error', image: null, url: candidates[0] });
    return;
  }

  /** @type {AssetEntry} */
  const entry = { status: 'loading', image: null, url: candidates[0] };
  cache.set(key, entry);

  const resolvePath = imagePathResolver;
  let index = 0;
  const tryNext = () => {
    if (index >= candidates.length) {
      entry.status = 'error';
      entry.image = null;
      return;
    }
    const candidate = candidates[index];
    index += 1;
    const loadCandidate = (path) => {
      if (!path) {
        tryNext();
        return;
      }
      entry.url = path;
      try {
        const img = createPlatformImage();
        if (!img) {
          tryNext();
          return;
        }
        if ('decoding' in img) img.decoding = 'async';
        img.onload = () => {
          const w = img.naturalWidth ?? img.width ?? 0;
          const h = img.naturalHeight ?? img.height ?? 0;
          if (w > 0 && h > 0 && (!('complete' in img) || img.complete)) {
            entry.status = 'loaded';
            entry.image = img;
            notifyAssetLoaded(key);
          } else {
            tryNext();
          }
        };
        img.onerror = tryNext;
        const versionedPath = path.startsWith('assets/') && !/[?&]v=/.test(path)
          ? `${path}${path.includes('?') ? '&' : '?'}v=e72585b2`
          : path;
        img.src = versionedPath;
      } catch {
        tryNext();
      }
    };
    let resolved;
    try {
      resolved = resolvePath ? resolvePath(candidate) : candidate;
    } catch {
      tryNext();
      return;
    }
    if (typeof resolved === 'string' || resolved === null) loadCandidate(resolved);
    else Promise.resolve(resolved).then(loadCandidate, tryNext);
  };
  tryNext();
}

/**
 * 同步查询已加载完成的图片；未就绪或加载失败时返回 null
 * @param {string} key
 * @returns {HTMLImageElement | null}
 */
export function getLoadedImage(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  observedImages?.add(entry);
  return entry.status === 'loaded' ? entry.image : null;
}

/**
 * 查询猫猫鱼立绘贴图（若未预加载会自动触发异步加载）
 * @param {string} speciesId
 * @returns {HTMLImageElement | null}
 */
export function getCatfishImage(speciesId) {
  if (!speciesId) return null;
  const key = getCatfishAssetKey(speciesId);
  if (!cache.has(key)) {
    preloadImage(key, getCatfishAssetUrl(speciesId));
  }
  return getLoadedImage(key);
}

/**
 * 查询世界蛇单独猫头贴图（assets/catfish/jormungandr_head.png，走 collection 分包）
 * @returns {HTMLImageElement | null}
 */
export function getJormungandrHeadImage() {
  return getCatfishImage('jormungandr_head');
}

/** GEM-26 / DS-18：世界蛇模块化身体部件路径表（全部走 collection 分包） */
export const JORMUNGANDR_PART_PATHS = Object.freeze({
  body_straight: 'assets/catfish/jormungandr_parts/body_straight.png',
  body_corner: 'assets/catfish/jormungandr_parts/body_corner.png',
  body_tail: 'assets/catfish/jormungandr_parts/body_tail.png',
  body_arc_ice: 'assets/catfish/jormungandr_parts/body_arc_ice.png',
  head_bite: 'assets/catfish/jormungandr_parts/head_bite.png',
  paw_raised: 'assets/catfish/jormungandr_parts/paw_raised.png',
  ring_arc_large: 'assets/catfish/jormungandr_parts/ring_arc_large.png',
  ring_head_bite_large: 'assets/catfish/jormungandr_parts/ring_head_bite_large.png',
});

/**
 * 按名称查询世界蛇模块化身体部件贴图（首次调用触发异步加载，走 collection 分包）
 * @param {keyof typeof JORMUNGANDR_PART_PATHS} partName
 * @returns {HTMLImageElement | null}
 */
export function getJormungandrPartImage(partName) {
  if (!partName || !(partName in JORMUNGANDR_PART_PATHS)) return null;
  const key = `jormungandr_part:${partName}`;
  if (!cache.has(key)) {
    preloadImage(key, JORMUNGANDR_PART_PATHS[partName]);
  }
  return getLoadedImage(key);
}

/** 预热全部世界蛇身体部件贴图 */
export function preloadJormungandrParts() {
  for (const name of Object.keys(JORMUNGANDR_PART_PATHS)) {
    getJormungandrPartImage(/** @type {keyof typeof JORMUNGANDR_PART_PATHS} */ (name));
  }
}

/**
 * 查询场景背景贴图（若未预加载会自动触发异步加载）
 * @param {keyof typeof SCENE_ASSET_PATHS} sceneKey
 * @returns {HTMLImageElement | null}
 */
export function getSceneImage(sceneKey) {
  const candidates = buildSceneCandidates(sceneKey);
  if (candidates.length === 0) return null;
  if (!cache.has(sceneKey)) {
    preloadImage(sceneKey, candidates);
  }
  return getLoadedImage(sceneKey);
}

/** 生态缸摆件贴图路径（透明 PNG） */
export const DECOR_ASSET_PATHS = {
  lotus: 'assets/decor/lotus.png',
  igloo_lamp: 'assets/decor/igloo_lamp.png',
  paper_lantern: 'assets/decor/paper_lantern.png',
  shell_castle: 'assets/decor/shell_castle.png',
  sakura_branch: 'assets/decor/sakura_branch.png',
};

/** 绘本风 UI 图标与标题字标路径（供 DOM 与后续纯 Canvas UI 复用） */
export const UI_ASSET_PATHS = {
  icon_shell: 'assets/ui/icon_shell.png',
  icon_purr: 'assets/ui/icon_purr.png',
  tab_fishing: 'assets/ui/tab_fishing.png',
  tab_aquarium: 'assets/ui/tab_aquarium.png',
  tab_book: 'assets/ui/tab_book.png',
  tab_shop: 'assets/ui/tab_shop.png',
  icon_yarn: 'assets/ui/icon_yarn.png',
  icon_map: 'assets/ui/icon_map.png',
  icon_fish_food: 'assets/ui/icon_fish_food.png',
  title_logo: 'assets/ui/title_logo.png',
  // GEM-01 / IMG-04：图鉴收藏星 4 个图标（贴图未到时由 icons.js 回退矢量图标）
  mark_caught: 'assets/ui/mark_caught.png',
  mark_huge: 'assets/ui/mark_huge.png',
  mark_giant: 'assets/ui/mark_giant.png',
  mark_golden: 'assets/ui/mark_golden.png',
  icon_calendar: 'assets/ui/icon_calendar.png',
  icon_trophy: 'assets/ui/icon_trophy.png',
  badge_aquarium: 'assets/ui/badge_aquarium.png',
  badge_collection: 'assets/ui/badge_collection.png',
  badge_events: 'assets/ui/badge_events.png',
  badge_fishing: 'assets/ui/badge_fishing.png',
  badge_kitty: 'assets/ui/badge_kitty.png',
  badge_locked: 'assets/ui/badge_locked.png',
  trait_clingy: 'assets/ui/trait_clingy.png',
  trait_curious: 'assets/ui/trait_curious.png',
  trait_greedy: 'assets/ui/trait_greedy.png',
  trait_lazy: 'assets/ui/trait_lazy.png',
  trait_playful: 'assets/ui/trait_playful.png',
  trait_shy: 'assets/ui/trait_shy.png',
  // GEM-21 / DS-14：GPT-25 运气图标与新竿饰缩略图
  legendary_incense: 'assets/ui/icon_legend_incense.png',
  legendary_video: 'assets/ui/icon_legend_ad_boost.png',
  charm_bell: 'assets/gear/rod_charm_bell_tassel.png',
  charm_fish: 'assets/gear/rod_charm_glass_fish.png',
  charm_pearl: 'assets/gear/rod_charm_moon_pearl.png',
  // GEM-23 / DS-16：猫爪引导指示器（张开 / 按下）
  guide_paw_open: 'assets/ui/guide_paw_open.png',
  guide_paw_press: 'assets/ui/guide_paw_press.png',
};

/**
 * 按海域 id 查询对应背景贴图（首次调用触发按需异步加载）
 * @param {string} biomeId
 * @returns {HTMLImageElement | null}
 */
export function getSceneImageForBiome(biomeId) {
  if (!biomeId) return null;
  const sceneKey = `bg_${biomeId}`;
  if (!(sceneKey in SCENE_ASSET_PATHS)) return null;
  return getSceneImage(/** @type {keyof typeof SCENE_ASSET_PATHS} */ (sceneKey));
}

/**
 * 查询生态缸摆件贴图（首次调用触发按需异步加载）
 * @param {string | null | undefined} decorId
 * @returns {HTMLImageElement | null}
 */
export function getDecorImage(decorId) {
  if (!decorId || !(decorId in DECOR_ASSET_PATHS)) return null;
  const key = `decor:${decorId}`;
  if (!cache.has(key)) {
    preloadImage(key, DECOR_ASSET_PATHS[/** @type {keyof typeof DECOR_ASSET_PATHS} */ (decorId)]);
  }
  return getLoadedImage(key);
}

/**
 * 查询绘本风 UI 图标 / 字标贴图（首次调用触发按需异步加载）
 * @param {keyof typeof UI_ASSET_PATHS} uiKey
 * @returns {HTMLImageElement | null}
 */
export function getUiImage(uiKey) {
  if (!uiKey || !(uiKey in UI_ASSET_PATHS)) return null;
  const key = `ui:${uiKey}`;
  if (!cache.has(key)) {
    preloadImage(key, UI_ASSET_PATHS[uiKey]);
  }
  return getLoadedImage(key);
}

// ---------- M3 / DEV-03：钓鱼小猫分层贴图、浮漂与天气天空图 ----------
// 以下资源全部按需加载：贴图缺失时渲染层逐层回退到手绘，不影响游戏启动与测试。

/** 钓鱼小猫皮肤贴图（256×256 透明底，居中坐姿） */
export const KITTY_SKIN_PATHS = {
  orange_tabby: 'assets/kitty/skin_orange_tabby.png',
  calico: 'assets/kitty/skin_calico.png',
  tuxedo: 'assets/kitty/skin_tuxedo.png',
  black_cat: 'assets/kitty/skin_black_cat.png',
};

export const KITTY_RIG_JSON = 'assets/kitty/rig/rig.json';

/** 分件与预对齐的饰品使用相同的透明画布。 */
export function getKittyRigImage(folder, file) {
  if (!/^[a-z0-9_]+$/.test(folder) || !/^[a-z0-9_]+\.png$/.test(file)) return null;
  return getLazyImage(`kitty_rig:${folder}/${file}`, `assets/kitty/rig/${folder}/${file}`);
}

/** 小猫帽子分层贴图（128×128 透明底，锚点约定为贴图底部中心） */
export const KITTY_HAT_PATHS = {
  straw: 'assets/kitty/hat_straw.png',
  sailor: 'assets/kitty/hat_sailor.png',
  frog: 'assets/kitty/hat_frog.png',
  beret: 'assets/kitty/hat_beret.png',
  star_nightcap: 'assets/kitty/hat_star_nightcap.png',
};

/** 浮漂贴图（与鱼饵 id 一一对应，96×96 透明底） */
export const BOBBER_ASSET_PATHS = {
  yarn_ball: 'assets/gear/bobber_yarn_ball.png',
  catnip_bell: 'assets/gear/bobber_catnip_bell.png',
  starlight_feather: 'assets/gear/bobber_starlight_feather.png',
  golden_lure: 'assets/gear/bobber_golden_lure.png',
};

/** GEM-01 / IMG-04 杂项视觉贴图（金粉闪光、生态缸陈列柜） */
export const MISC_ASSET_PATHS = {
  fx_gold_sparkle: 'assets/misc/fx_gold_sparkle.png',
  showcase_cabinet: 'assets/misc/showcase_cabinet.png',
  prop_drift_bottle: 'assets/misc/prop_drift_bottle.png',
  prop_drift_note: 'assets/misc/prop_drift_note.png',
  prop_checkin_gift: 'assets/misc/prop_checkin_gift.png',
  prop_checkin_stamp: 'assets/misc/prop_checkin_stamp.png',
  event_sakura_banner: 'assets/misc/event_sakura_banner.png',
  fx_sakura_petal_1: 'assets/misc/fx_sakura_petal_1.png',
  fx_sakura_petal_2: 'assets/misc/fx_sakura_petal_2.png',
  fx_sakura_petal_3: 'assets/misc/fx_sakura_petal_3.png',
};

/** 天气天空分层图（720×640 JPEG，与海域背景上半部融合；sunny 沿用原背景） */
export const WEATHER_SKY_PATHS = {
  rainy: 'assets/scenes/sky_rainy.jpg',
  sunset: 'assets/scenes/sky_sunset.jpg',
  starry: 'assets/scenes/sky_starry.jpg',
};

/**
 * 通用按需加载查询：首次查询触发异步加载，未就绪或失败时返回 null。
 * 失败结果会留在缓存里，后续查询不会重复请求同一张缺失图片。
 * @param {string} key
 * @param {string} url
 * @returns {HTMLImageElement | null}
 */
function getLazyImage(key, url) {
  if (!key || !url) return null;
  if (!cache.has(key)) preloadImage(key, url);
  return getLoadedImage(key);
}

/**
 * 小猫皮肤贴图（未就绪时返回 null，由 catfishDraw 回退手绘配色）
 * @param {string | null | undefined} skinId
 * @returns {HTMLImageElement | null}
 */
export function getKittySkinImage(skinId) {
  if (!skinId || !(skinId in KITTY_SKIN_PATHS)) return null;
  return getLazyImage(`kitty_skin:${skinId}`, KITTY_SKIN_PATHS[/** @type {keyof typeof KITTY_SKIN_PATHS} */ (skinId)]);
}

/**
 * 小猫帽子分层贴图
 * @param {string | null | undefined} hatId
 * @returns {HTMLImageElement | null}
 */
export function getKittyHatImage(hatId) {
  if (!hatId || !(hatId in KITTY_HAT_PATHS)) return null;
  return getLazyImage(`kitty_hat:${hatId}`, KITTY_HAT_PATHS[/** @type {keyof typeof KITTY_HAT_PATHS} */ (hatId)]);
}

/**
 * ART-06 绘本风木质码头贴图（约 320×160 RGBA 透明底，靠左延伸）。
 * 垂钓场景在岸线处叠加这张图，替换旧版纯色扁平矩形码头。
 */
export const PIER_ASSET_PATH = 'assets/scenes/pier_wood.png';

/**
 * 木码头贴图（未就绪时返回 null，由 sceneRenderer 回退到带木纹的手绘码头）
 * @returns {HTMLImageElement | null}
 */
export function getPierImage(ice = false) {
  if (ice) return getLazyImage('scene:pier_ice_walkway', 'assets/scenes/pier_ice_walkway.png');
  return getLazyImage('scene:pier_wood', PIER_ASSET_PATH);
}

const ICE_HOLE_SPRITES = ['ice_hole', 'ice_hole_freeze_1', 'ice_hole_freeze_2', 'ice_hole_freeze_3'];

export function getIceHoleImages() {
  return ICE_HOLE_SPRITES.map(name => getLazyImage('scene:' + name, 'assets/scenes/' + name + '.png'));
}

/** 码头鱼篓共用同一张画布和对齐位置，由 DS-16 提供贴图。 */
export function getDockBasketImages() {
  const empty = getLazyImage('scene:basket_empty', 'assets/scenes/basket_empty.png');
  const half = getLazyImage('scene:basket_half', 'assets/scenes/basket_half.png');
  const full = getLazyImage('scene:basket_full', 'assets/scenes/basket_full.png');
  return empty && half && full ? { empty, half, full } : null;
}

/**
 * 浮漂贴图（按鱼饵 id）
 * @param {string | null | undefined} baitId
 * @returns {HTMLImageElement | null}
 */
export function getBobberImage(baitId) {
  if (!baitId || !(baitId in BOBBER_ASSET_PATHS)) return null;
  return getLazyImage(`bobber:${baitId}`, BOBBER_ASSET_PATHS[/** @type {keyof typeof BOBBER_ASSET_PATHS} */ (baitId)]);
}

/**
 * 天气天空分层图（仅 rainy / sunset / starry 有独立天空图）
 * @param {string | null | undefined} weatherId
 * @returns {HTMLImageElement | null}
 */
export function getWeatherSkyImage(weatherId) {
  if (!weatherId || !(weatherId in WEATHER_SKY_PATHS)) return null;
  return getLazyImage(`weather_sky:${weatherId}`, WEATHER_SKY_PATHS[/** @type {keyof typeof WEATHER_SKY_PATHS} */ (weatherId)]);
}

/**
 * GEM-01 / IMG-04 杂项视觉贴图（金粉闪光 / 生态缸陈列柜；未就绪时返回 null，由渲染层回退程序化效果）
 * @param {keyof typeof MISC_ASSET_PATHS} miscKey
 * @returns {HTMLImageElement | null}
 */
export function getMiscImage(miscKey) {
  if (!miscKey || !(miscKey in MISC_ASSET_PATHS)) return null;
  return getLazyImage(`misc:${miscKey}`, MISC_ASSET_PATHS[miscKey]);
}
