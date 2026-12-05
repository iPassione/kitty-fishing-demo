// @ts-check
/**
 * 跨端统一应用入口（对齐 docs/PLAN_V1_DOUYIN.md 1.2 节 & M4-01）
 * 网页端（src/main.js）与抖音小游戏端（minigame/game.js）共用同一套核心逻辑、场景渲染与纯 Canvas UI。
 */
import {
  AQUARIUM_AFFECTION,
  AUTO_FISHING,
  BIOMES,
  CATFISH_SPECIES,
  COLLECTION_MILESTONES,
  RARITY_META,
  RETURN_BONUS,
  getSpeciesById,
} from '../core/catfishData.js?v=e72585b2';
import { createAquariumLife } from '../core/aquariumLife.js?v=e72585b2';
import { GameState, todayKey } from '../core/gameState.js?v=e72585b2';
import { drawAchievementModal, drawAchievementNotice } from '../ui/achievementModal.js?v=e72585b2';
import { drawFishingEventCard } from '../ui/fishingEventCard.js?v=e72585b2';
import { FishingEngine } from '../core/fishingEngine.js?v=e72585b2';
import { createOffscreenCanvas } from '../render/catfishDraw.js?v=e72585b2';
import { SceneRenderer, computeAquariumWaterBounds } from '../render/sceneRenderer.js?v=e72585b2';
import { setImageFactory } from '../render/assetLoader.js?v=e72585b2';
import { defaultPlatform, isSfxEnabled, resumeWebAudioOnGesture, setSfxEnabled } from '../platform/adapter.js?v=e72585b2';
import { hasKeyboardInput, requestFishNameInput, shareAquariumPhoto } from '../platform/aquariumPlatform.js?v=e72585b2';
import { stripEmoji, pointInRect } from '../ui/canvasUtils.js?v=e72585b2';
import { computeLayout, computeTopBannerLayout, getFishingControlBarY } from '../ui/layout.js?v=e72585b2';
import { ScrollView, TAP_MOVE_THRESHOLD } from '../ui/scrollView.js?v=e72585b2';
import { drawHudAndBars, shortenFeedbackText } from '../ui/hud.js?v=e72585b2';
import { drawDailyCheckInModal } from '../ui/dailyCheckInModal.js?v=e72585b2';
import { drawAquariumBar, drawReleaseConfirmModal } from '../ui/aquariumBar.js?v=e72585b2';
import { drawBookDrawer } from '../ui/bookDrawer.js?v=e72585b2';
import { drawBookDetailModal, renderDexShareCard } from '../ui/bookDetailModal.js?v=e72585b2';
import { SHOP_TABS, computeShopTabBadges, drawShopDrawer } from '../ui/shopDrawer.js?v=e72585b2';
import { drawCatchModal } from '../ui/catchModal.js?v=e72585b2';
import {
  drawReplaceConfirmModal,
  drawReplaceTankModal,
  getReplaceProtectionReasons,
} from '../ui/replaceModal.js?v=e72585b2';
import { drawGameplayHint, drawHelpModal, GAMEPLAY_HINTS } from '../ui/helpModal.js?v=e72585b2';
import { drawBasketModal } from '../ui/basketModal.js?v=e72585b2';
import { drawAquariumDeployModal } from '../ui/aquariumDeployModal.js?v=e72585b2';
import { drawAdOffers } from '../ui/adOffers.js?v=e72585b2';
import { UNAVAILABLE_ADS, createDevAdPort, normalizeAdPort, normalizePaymentPort } from '../platform/adPort.js?v=e72585b2';

/**
 * 最小测量兜底上下文（仅用于初始化/无 frame 时的 dry-run 热区计算）
 * @returns {any}
 */
function createFallbackMeasureCtx() {
  return {
    font: '12px sans-serif',
    measureText(text) {
      const s = String(text ?? '');
      let w = 0;
      for (let i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 12 : 7;
      return { width: w };
    },
  };
}

/**
 * 把任意传入的音频对象（platform.audio / CozyAudioEngine / CozyBgmPlayer）归一化为统一音频端口
 * @param {any} raw
 * @param {any} fallback
 */
function buildAudioMethods(raw, fallback) {
  if (!raw && !fallback) return null;
  const primary = raw || fallback;
  const secondary = raw && fallback && raw !== fallback ? fallback : null;
  return {
    unlock: () => {
      if (typeof primary.unlock === 'function') primary.unlock();
      else if (typeof primary.startOnGesture === 'function') primary.startOnGesture();
      else if (typeof primary.startBgmOnGesture === 'function') primary.startBgmOnGesture();
      else if (secondary && typeof secondary.unlock === 'function') secondary.unlock();
    },
    setBgm: (weatherId) => {
      if (typeof primary.setBgm === 'function') primary.setBgm(weatherId);
      else if (typeof primary.setWeather === 'function') primary.setWeather(weatherId);
      else if (secondary && typeof secondary.setBgm === 'function') secondary.setBgm(weatherId);
    },
    onHide: () => {
      if (typeof primary.onHide === 'function') primary.onHide();
      else if (typeof primary.setHidden === 'function') primary.setHidden(true);
      if (secondary) {
        if (typeof secondary.onHide === 'function') secondary.onHide();
        else if (typeof secondary.setHidden === 'function') secondary.setHidden(true);
      }
    },
    onShow: () => {
      if (typeof primary.onShow === 'function') primary.onShow();
      else if (typeof primary.setHidden === 'function') primary.setHidden(false);
      if (secondary) {
        if (typeof secondary.onShow === 'function') secondary.onShow();
        else if (typeof secondary.setHidden === 'function') secondary.setHidden(false);
      }
    },
    startPurrLoop: () => {
      if (typeof primary.startPurrLoop === 'function') return primary.startPurrLoop();
      if (secondary && typeof secondary.startPurrLoop === 'function') return secondary.startPurrLoop();
      return false;
    },
    stopPurrLoop: () => {
      if (typeof primary.stopPurrLoop === 'function') primary.stopPurrLoop();
      if (secondary && typeof secondary.stopPurrLoop === 'function') secondary.stopPurrLoop();
    },
  };
}

/**
 * 解析平台能力端口，同时兼容：
 * - Web 平台对象（含 audio / createImage / getSystemInfo / storage / vibrate / now）
 * - minigame/platform.js（createDouyinPlatform）
 * - adapter.js 的 defaultPlatform
 * - 独立传入的 options.audio（或单测轻量 mock）
 * @param {any} platform
 * @param {any} [explicitAudio]
 */
function resolvePlatform(platform, explicitAudio) {
  const hasExplicit = Boolean(platform);
  const primaryAudio = explicitAudio || platform?.audio || null;
  const secondaryAudio = explicitAudio && platform?.audio ? platform.audio : null;
  const audioPort = buildAudioMethods(primaryAudio, secondaryAudio);
  let fallbackMuteState = true;

  const isAudioEnabled = () => {
    if (primaryAudio && typeof primaryAudio.isEnabled === 'function') {
      return Boolean(primaryAudio.isEnabled());
    }
    if (secondaryAudio && typeof secondaryAudio.isEnabled === 'function') {
      return Boolean(secondaryAudio.isEnabled());
    }
    if (!hasExplicit || platform === defaultPlatform) {
      return isSfxEnabled();
    }
    return fallbackMuteState;
  };

  /** @param {boolean} enabled */
  const setAudioEnabled = (enabled) => {
    const next = Boolean(enabled);
    let handled = false;
    if (primaryAudio && typeof primaryAudio.setEnabled === 'function') {
      primaryAudio.setEnabled(next);
      handled = true;
    }
    if (secondaryAudio && secondaryAudio !== primaryAudio && typeof secondaryAudio.setEnabled === 'function') {
      secondaryAudio.setEnabled(next);
      handled = true;
    }
    fallbackMuteState = next;
    if (!handled && (!hasExplicit || platform === defaultPlatform)) {
      setSfxEnabled(next);
    }
  };

  /** @param {any} type */
  const playSfx = (type) => {
    if (!isAudioEnabled()) return;
    if (primaryAudio && typeof primaryAudio.playSfx === 'function') {
      primaryAudio.playSfx(type);
      return;
    }
    if (secondaryAudio && typeof secondaryAudio.playSfx === 'function') {
      secondaryAudio.playSfx(type);
      return;
    }
    if (typeof platform?.playSfx === 'function') {
      platform.playSfx(type);
      return;
    }
    if (!hasExplicit) {
      defaultPlatform.playSfx(type);
    }
  };

  const corePlatform = {
    loadStorage:
      typeof platform?.loadStorage === 'function'
        ? platform.loadStorage.bind(platform)
        : defaultPlatform.loadStorage,
    saveStorage:
      typeof platform?.saveStorage === 'function'
        ? platform.saveStorage.bind(platform)
        : defaultPlatform.saveStorage,
    vibrateShort:
      typeof platform?.vibrateShort === 'function'
        ? platform.vibrateShort.bind(platform)
        : hasExplicit
          ? () => {}
          : defaultPlatform.vibrateShort,
    now: typeof platform?.now === 'function' ? platform.now.bind(platform) : defaultPlatform.now,
    playSfx,
  };

  // M3-05 激励视频 / 充值端口：平台给了就用平台的；不传平台（网页默认）时用开发模拟广告；
  // 显式传了平台但没有 ads（例如抖音运行时尚未配置广告位）时视为不可用。
  const ads = platform?.ads ? normalizeAdPort(platform.ads) : hasExplicit ? UNAVAILABLE_ADS : createDevAdPort();
  const payment = normalizePaymentPort(platform?.payment);

  return {
    corePlatform,
    audioPort,
    ads,
    payment,
    isAudioEnabled,
    setAudioEnabled,
    playSfx,
    getSystemInfo: () => (typeof platform?.getSystemInfo === 'function' ? platform.getSystemInfo() : null),
  };
}

/**
 * 归一化安全区参数（同时支持 safeArea 与独立的 safeTop / safeBottom）
 * @param {any} src
 * @param {any} fallback
 */
function normalizeSafeAreaInput(src, fallback) {
  if (!src) return fallback;
  if (src.safeArea !== undefined) return src.safeArea;
  if (src.safeTop !== undefined || src.safeBottom !== undefined) {
    return {
      top: Number(src.safeTop ?? fallback?.top) || 0,
      bottomInset: Number(src.safeBottom ?? fallback?.bottomInset ?? fallback?.bottom) || 0,
    };
  }
  return fallback;
}

/**
 * 创建游戏应用实例
 * @param {{
 *   canvas?: any,
 *   ctx?: CanvasRenderingContext2D | null,
 *   platform?: any,
 *   width?: number,
 *   height?: number,
 *   dpr?: number,
 *   safeTop?: number,
 *   safeBottom?: number,
 *   safeArea?: any,
 *   menuButton?: any,
 *   audio?: any,
 *   lifecycle?: any,
 *   developerBuild?: boolean,
 * }} [options]
 */
export function createApp(options = {}) {
  const canvas = options.canvas || null;
  const ctx = options.ctx || (canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null);
  const resolved = resolvePlatform(options.platform, options.audio);
  const lifecycle = options.lifecycle || null;
  let inLifecycleHook = false;
  const developerBuild = options.developerBuild === true && options.platform?.name === 'wechat';
  let developerToolsEnabled = developerBuild;

  /* WEB_DEBUG_START */
  const browserLocation = globalThis.location;
  if (options.platform?.name === 'web' && browserLocation?.search &&
      new URLSearchParams(browserLocation.search).get('debug') === '1') {
    developerToolsEnabled = ['localhost', '127.0.0.1', '[::1]'].includes(browserLocation.hostname);
    const storeKey = 'kitty_fishing_debug_session_v1';
    const browserNow = resolved.corePlatform.now;
    let sandbox = { save: null, offset: 0, mythicAssist: false };
    try {
      const saved = JSON.parse(globalThis.sessionStorage.getItem(storeKey) || 'null');
      if (saved && Number.isFinite(saved.offset)) sandbox = { ...sandbox, ...saved, mythicAssist: Boolean(saved.mythicAssist) };
    } catch {
      // 禁用存储时仍可在当前页面使用调试面板。
    }
    function persistSandbox() {
      try { globalThis.sessionStorage.setItem(storeKey, JSON.stringify(sandbox)); } catch { /* 当前页仍保留内存存档。 */ }
    }
    let skipSandboxSave = false;
    resolved.corePlatform.now = () => browserNow() + sandbox.offset;
    resolved.corePlatform.loadStorage = () => sandbox.save;
    resolved.corePlatform.saveStorage = (_, save) => {
      if (skipSandboxSave) return;
      sandbox.save = JSON.parse(JSON.stringify(save));
      persistSandbox();
    };
    import('./debugPanel.js?v=e72585b2').then(({ mountDebugPanel }) => {
      engine.setDebugMythicAssist(sandbox.mythicAssist);
      mountDebugPanel({
      state, engine, aquariumLife,
      getMythicAssist: () => sandbox.mythicAssist,
      setMythicAssist(enabled) {
        sandbox.mythicAssist = Boolean(enabled);
        engine.setDebugMythicAssist(sandbox.mythicAssist);
        persistSandbox();
        return sandbox.mythicAssist;
      },
      setTime(now) {
        sandbox.offset = now - browserNow();
        state.refreshDailyQuests(now);
        state.save();
      },
      replaceSave(save) {
        // 阻止刷新前的 pagehide/onHide 自动保存把刚导入或清空的存档覆盖掉
        skipSandboxSave = true;
        sandbox.save = save;
        sandbox.offset = 0;
        globalThis.sessionStorage.setItem(storeKey, JSON.stringify(sandbox));
        globalThis.location.reload();
      },
      openBookStory() {
        const button = hitSnapshot?.modal.find((hit) => hit.id === 'modal:dexStories');
        if (!button) return false;
        button.onClick();
        return true;
      },
      inspectScene() {
        const tankFish = aquariumLife.getFishViews();
        return {
          tab: activeTab,
          shopTab: activeTab === 'shop' ? shopTab : null,
          phase: engine.phase,
          species: engine.caughtResult?.species.id ?? engine.activeSpecies?.id ?? null,
          biome: state.currentBiomeId,
          weather: state.getCurrentWeather().id,
          season: state.getSeasonalEvent()?.id ?? null,
          event: engine.fishingEvents.getActive()?.id ?? null,
          note: Boolean(engine.fishingEvents.getNote()),
          modalHits: hitSnapshot?.modal.map((hit) => hit.id) ?? [],
          bookHits: hitSnapshot?.book.map((hit) => hit.id) ?? [],
          aquariumHits: hitSnapshot?.aquarium.map((hit) => hit.id) ?? [],
          tankFish: tankFish.length,
          sleeping: tankFish.filter((fish) => fish.sleeping).length,
          basketFull: state.fishBasket.length === state.getBasketCapacity(),
          found: state.getDiscoveredCount(),
        };
      },
      navigate(view, value) {
        state.markDailyCheckInPrompted();
        dailyCheckInOpen = false;
        achievementOpen = false;
        basketModalOpen = false;
        developerFishPickerOpen = false;
        bookDetailSpeciesId = null;
        helpTopic = null;
        aquariumExpanded = false;
        engine.resetFishing();
        const tab = view === 'shop' || view === 'book' || view === 'aquarium' ? view : 'fishing';
        actions.onSelectTab(tab);
        if (view === 'shop') {
          selectShopTab(value || 'gear');
          shopTabTransition = 1;
        }
        if (view === 'book') {
          bookScroll.offset = 0;
          renderUiLayers(false);
          if (value === 'end') bookScroll.offset = bookScroll.maxOffset();
          else if (value) actions.onOpenBookDetail(value);
        }
        if (view === 'aquarium' && value) {
          aquariumExpanded = true;
          aquariumScroll.offset = 0;
          renderUiLayers(false);
          if (value === 'showcase') aquariumScroll.offset = aquariumScroll.maxOffset();
          else if (Number.isFinite(value)) aquariumScroll.wheel(value);
        }
        if (view === 'daily') actions.onOpenDailyCheckIn();
        if (view === 'achievements') openAchievements();
        if (view === 'basket') actions.onOpenBasket();
        if (view === 'help') actions.onOpenHelp(value);
        renderUiLayers(false);
      },
      });
    });
  }
  /* WEB_DEBUG_END */

  if (typeof options.platform?.createImage === 'function') {
    setImageFactory(() => options.platform.createImage());
  }

  const hadDeveloperSave = developerBuild && Boolean(resolved.corePlatform.loadStorage?.('kitty_fishing_save_v1'));
  const state = new GameState(resolved.corePlatform);
  if (developerBuild && !hadDeveloperSave) {
    const now = state.now();
    state.encyclopedia = Object.fromEntries(CATFISH_SPECIES.map((species) => [species.id, {
      count: 30,
      maxCm: species.maxCm,
      huge: true,
      giant: true,
      golden: 1,
      firstCaughtAt: now,
    }]));
    state.unlockedBiomes = BIOMES.map((biome) => biome.id);
    state.currentBiomeId = BIOMES[0].id;
    state.aquarium = [];
    state.aquariumCapacity = 8;
    state.showcase = [];
    state.showcaseSlots = 0;
    state.collectionMilestones = COLLECTION_MILESTONES.length;
    resolved.corePlatform.saveStorage?.('kitty_fishing_save_v1', state.getSaveSnapshot());
  }
  const engine = new FishingEngine(state, resolved.corePlatform);
  const aquariumLife = createAquariumLife({
    now: resolved.corePlatform.now,
    rng: typeof options.rng === 'function' ? options.rng : Math.random,
  });
  const resolveHourOfDay = () => {
    if (typeof options.hourOfDay === 'function') return options.hourOfDay();
    if (Number.isFinite(options.hourOfDay)) return options.hourOfDay;
    return new Date(resolved.corePlatform.now()).getHours();
  };
  const keyboardPort = options.keyboard || {
    available: () => hasKeyboardInput(),
    prompt: requestFishNameInput,
  };
  const sharePort = typeof options.share === 'function' ? options.share : shareAquariumPhoto;

  const rendererCanvas =
    canvas && typeof canvas.getContext === 'function'
      ? canvas
      : { width: canvas?.width || 390, height: canvas?.height || 680, getContext: () => ctx };
  const renderer = new SceneRenderer(/** @type {HTMLCanvasElement} */ (rendererCanvas));
  if (ctx) renderer.ctx = ctx;

  /** @type {'fishing'|'aquarium'|'book'|'shop'} */
  let activeTab = 'fishing';
  let aquariumExpanded = false;
  /** 放生挚友前的二次确认目标 uid（GEM-02） @type {string | null} */
  let pendingReleaseUid = null;
  /** @type {import('../ui/helpModal.js?v=e72585b2').HelpTopic | null} */
  let helpTopic = null;
  let helpPage = 0;
  let gameplayHint = '';
  let gameplayHintTimer = 0;
  let catchModalLegendaryNote = '';
  let reelGuideHeld = false;
  let reelGuidePressDuration = 0;
  let reelGuideHoldAccum = 0;
  let reelGuideValidRelease = false;
  let reelGuideInZoneAccum = 0;
  let lastObservedPhase = engine.phase;
  /** GEM-08 一次性提示会话兜底（GPT-08 合并后优先走 state.hasSeenHint / state.markHintSeen） */
  const sessionSeenHints = new Set();
  const hasSeenHint = (id) =>
    typeof state.hasSeenHint === 'function' ? Boolean(state.hasSeenHint(id)) : sessionSeenHints.has(id);
  const markHintSeen = (id) => {
    sessionSeenHints.add(id);
    if (typeof state.markHintSeen === 'function') state.markHintSeen(id);
  };
  function showGameplayHint(id) {
    if (hasSeenHint(id)) return;
    markHintSeen(id);
    gameplayHint = GAMEPLAY_HINTS[id];
    gameplayHintTimer = 4.5;
  }
  /** GEM-13：当离线结算触发回归加成（+35%）时提示一次“欢迎回来！离线收益多给 35%” */
  let lastNotifiedOfflineReturn = 0;
  function maybeNotifyReturnBonus() {
    const bonus = Math.floor(Number(state.offlineReturnBonus) || 0);
    if (bonus > 0 && bonus !== lastNotifiedOfflineReturn) {
      lastNotifiedOfflineReturn = bonus;
      const pct = Math.round((RETURN_BONUS?.offlineBonus ?? 0.35) * 100);
      engine.showFeedback(`欢迎回来！离线 +${pct}%`);
    } else if (bonus === 0) {
      lastNotifiedOfflineReturn = 0;
    }
  }
  maybeNotifyReturnBonus();
  let totalTime = 0;
  /** @type {number | null} */
  let lastFrameMs = null;
  let lastFishingTransition = null;
  let pendingFishingTab = null;
  let lastWeatherId = '';
  let audioStartPending = false;
  let audioStartScheduled = false;
  let audioStarted = false;
  /** 激励视频播放中：期间忽略画面点击，避免玩家点掉脱钩画面等让奖励失效 */
  let adPending = false;

  /**
   * 看激励视频领奖（M3-05）。看之前先确认奖励适用，看完再发；没看完不发。
   * @param {any} kind AD_REWARDS 里的奖励类型
   * @param {any} [arg]
   * @param {{ precheck?: () => boolean, after?: (res: any) => void }} [hooks]
   */
  function watchAd(kind, arg, hooks = {}) {
    if (adPending) return;
    if (!resolved.ads.isAvailable(kind)) {
      engine.showFeedback('广告暂时不可用，稍后再试');
      return;
    }
    if (!state.canUseAdReward(kind, arg).ok || (hooks.precheck && !hooks.precheck())) return;
    adPending = true;
    resolved.audioPort?.onHide?.();
    resolved.ads.show(kind).then((r) => {
      adPending = false;
      resolved.audioPort?.onShow?.();
      if (!r.completed) {
        engine.showFeedback('广告没看完，奖励没有发放');
        return;
      }
      if (hooks.precheck && !hooks.precheck()) return;
      const res = state.applyAdReward(kind, arg);
      if (!res) return;
      resolved.playSfx('coin');
      hooks.after?.(res);
      if (r.simulated) engine.showFeedback('（开发模拟广告）奖励已发放');
    });
  }

  const bookScroll = new ScrollView();
  const bookTabScroll = new ScrollView();
  let bookPageId = 'all';
  /** @type {Record<string, ScrollView>} */
  const shopScrolls = Object.fromEntries(SHOP_TABS.map((t) => [t.id, new ScrollView()]));
  let shopTab = 'gear';
  let shopTabTransition = 1;
  let shopTabDir = 1;
  let hasNewBiomeBadge = false;
  const aquariumScroll = new ScrollView();
  const replaceScroll = new ScrollView();
  let replaceMode = false;
  /** @type {string | null} */
  let pendingReplaceUid = null;
  /** @type {string | null} */
  let bookDetailSpeciesId = null;
  let bookDetailGolden = false;
  let basketModalOpen = false;
  const basketScroll = new ScrollView();
  let developerFishPickerOpen = false;
  const developerFishScroll = new ScrollView();
  let isAppHidden = false;

  /** 切换工坊分区：各自保留滚动位置并播放缓入缓出过渡 @param {string} nextTabId */
  function selectShopTab(nextTabId) {
    const nextIdx = SHOP_TABS.findIndex((t) => t.id === nextTabId);
    if (nextIdx === -1) return;
    const prevIdx = SHOP_TABS.findIndex((t) => t.id === shopTab);
    if (nextTabId !== shopTab) {
      shopTabDir = nextIdx >= prevIdx ? 1 : -1;
      shopTab = nextTabId;
      shopTabTransition = 0;
    }
    if (nextTabId === 'biomes') hasNewBiomeBadge = false;
  }

  // 指针交互状态
  let pointerActive = false;
  let achievementOpen = false;
  let dailyCheckInOpen = false;
  const showDailyCheckInOnLaunch = ['web', 'wechat', 'douyin'].includes(options.platform?.name);
  let achievementGroup = 'fishing';
  let achievementPage = 0;
  let achievementNotice = null;
  let achievementNoticeTimer = 0;

  function openAchievements(group = 'fishing') {
    achievementOpen = true;
    achievementGroup = group;
    achievementPage = 0;
    achievementNotice = null;
  }
  /** GEM-04 / GEM-16：小猫骨骼与互动事件音效（blink/ear_flick 静默；purr 循环停手即停） */
  function drainKittyEvents() {
    if (!renderer.kitty || typeof renderer.kitty.drainEvents !== 'function') return;
    const kittyEvents = renderer.kitty.drainEvents();
    for (const ev of kittyEvents) {
      if (ev === 'meow') resolved.playSfx('meow');
      else if (ev === 'annoyed') resolved.playSfx('kitty_annoyed');
      else if (ev === 'purr_start') {
        resolved.audioPort?.startPurrLoop?.();
        renderer.spawnKittyPetBurst?.();
      } else if (ev === 'purr_end') {
        resolved.audioPort?.stopPurrLoop?.();
      } else if (ev === 'soothed') {
        resolved.playSfx('meow');
        renderer.spawnKittyPetBurst?.();
      } else if (ev === 'yawn') resolved.playSfx('kitty_yawn');
      else if (ev === 'cheer') resolved.playSfx('kitty_cheer');
      else if (ev === 'sad') resolved.playSfx('kitty_sad');
    }
  }

  /** @type {'none'|'modal'|'ui'|'scroll'|'kitty'|'canvas'} */
  let pointerOwner = 'none';
  /** @type {string | null} */
  let pressedId = null;
  /** @type {any} */
  let activeHit = null;
  /** @type {ScrollView | null} */
  let activeScroll = null;
  /** @type {any} */
  let pendingScrollButton = null;

  const initialSys = resolved.getSystemInfo();
  let currentDpr = Math.min(2, Math.max(1, Number(options.dpr ?? initialSys?.dpr) || 1));
  const hasFixedSafeArea =
    options.safeArea !== undefined || options.safeTop !== undefined || options.safeBottom !== undefined;
  const hasFixedMenuButton = options.menuButton !== undefined;
  let currentSafeArea = normalizeSafeAreaInput(options, undefined);
  let currentMenuButton = options.menuButton;

  const initialWidth =
    options.width ?? initialSys?.width ?? (canvas && canvas.width > 0 ? Math.round(canvas.width / currentDpr) : undefined);
  const initialHeight =
    options.height ?? initialSys?.height ?? (canvas && canvas.height > 0 ? Math.round(canvas.height / currentDpr) : undefined);

  let layout = computeLayout({
    width: initialWidth,
    height: initialHeight,
    safeArea: currentSafeArea,
    menuButton: currentMenuButton,
    systemInfo: initialSys,
  });

  /** @type {any} */
  let hitSnapshot = null;

  /** 生态缸可游动逻辑坐标区域（GEM-06：与渲染层摆件、陈列柜共用唯一可用水域计算） */
  function getAquariumBounds() {
    return computeAquariumWaterBounds(layout.width, layout.height, layout);
  }

  /** 消费 aquariumLife 生命事件：结算亲密度、播放 GEM-03 生态缸音效并通知渲染层粒子 */
  function drainAquariumEvents() {
    const evs = aquariumLife.drainEvents();
    for (const ev of evs) {
      if (ev.type === 'petted') {
        if (!hasSeenHint('aquarium_pet')) {
          markHintSeen('aquarium_pet');
          renderer.completeAquariumPetHint?.();
        }
        state.trackAchievement('pets', { save: false });
        const added = state.addAffection(ev.uid, 'pet');
        if (!added) state.save();
        resolved.playSfx('purr_loop');
        renderer.onAquariumEvent(ev, { affectionAdded: added });
      } else if (ev.type === 'ate') {
        const added = state.addAffection(ev.uid, 'eat');
        resolved.playSfx('fish_eat');
        renderer.onAquariumEvent(ev, { affectionAdded: added });
      } else if (ev.type === 'woke') {
        resolved.playSfx('fish_stretch');
        renderer.onAquariumEvent(ev);
      } else if (ev.type === 'startled') {
        resolved.playSfx('splash');
        renderer.onAquariumEvent(ev);
      } else if (ev.type === 'event') {
        resolved.playSfx(ev.event === 'meow' ? 'meow' : 'fish_bubble');
        renderer.onAquariumEvent(ev);
      } else if (ev.type === 'toy_hit') {
        resolved.playSfx('splash');
        renderer.onAquariumEvent(ev);
      } else if (ev.type === 'food_contest' || ev.type === 'interaction') {
        renderer.onAquariumEvent(ev);
      }
    }
  }

  const actions = {
    onSelectBookPage: (id) => {
      if (id === bookPageId) return;
      bookPageId = id;
      bookScroll.offset = 0;
      bookScroll.velocity = 0;
    },
    /** 激励视频入口（M3-05）：kind 见 AD_REWARDS */
    onAdOffer: (/** @type {any} */ kind, /** @type {any} */ arg) => {
      if (kind === 'rescue_fish') {
        watchAd(kind, arg, {
          precheck: () => engine.canRescueEscaped(),
          after: (res) => engine.rescueEscaped(res.resumeProgress),
        });
        return;
      }
      watchAd(kind, arg);
    },
    onToggleMute: () => {
      const next = !resolved.isAudioEnabled();
      resolved.setAudioEnabled(next);
      if (next) {
        if (options.platform?.name === 'web') resumeWebAudioOnGesture();
        audioStartPending = !audioStarted;
        resolved.playSfx('coin');
      }
    },
    onCollectPurr: () => {
      const retBonus = Math.floor(Number(state.offlineReturnBonus) || 0);
      const gained = state.collectPurr();
      if (gained > 0) {
        resolved.playSfx('coin');
        lastNotifiedOfflineReturn = 0;
        engine.showFeedback(
          retBonus > 0
            ? `收获了 ${gained} 枚咕噜币（含回归加成 +${retBonus}）！`
            : `收获了 ${gained} 枚咕噜币！`
        );
      }
    },
    onSelectTab: (tab) => {
      if (tab !== 'aquarium') developerFishPickerOpen = false;
      if (tab !== 'fishing') {
        engine.isHolding = false;
        renderer.kitty?.cancelInteraction?.();
        drainKittyEvents();
      }
      const enteringShop = tab === 'shop' && activeTab !== 'shop';
      activeTab = tab;
      if (enteringShop && computeShopTabBadges(state).quests) {
        selectShopTab('quests');
      }
      if (tab === 'aquarium') {
        state.syncAquariumQuest();
        const inToyMode = aquariumLife.isToyMode();
        if (!inToyMode && !hasSeenHint('aquarium_pet') && state.aquarium.length > 0) {
          renderer.startAquariumPetHint();
        } else {
          renderer.completeAquariumPetHint?.();
        }
        renderer.setAquariumToyGuide?.(inToyMode && !hasSeenHint('aquarium_toy_guide'));
      } else {
        renderer.completeAquariumPetHint?.();
        renderer.setAquariumToyGuide?.(false);
      }
    },
    onSelectShopTab: (tabId) => {
      selectShopTab(tabId);
    },
    onOpenSeasonalQuests: () => {
      selectShopTab('quests');
      shopScrolls.quests.offset = 0;
      shopScrolls.quests.velocity = 0;
    },
    onOpenShopTab: (tabId) => {
      engine.isHolding = false;
      activeTab = 'shop';
      selectShopTab(tabId);
    },
    onOpenDailyCheckIn: () => { dailyCheckInOpen = true; },
    onOpenHelp: (topic) => {
      helpTopic = topic;
      helpPage = 0;
    },
    onOpenBookDetail: (speciesId) => {
      bookDetailSpeciesId = speciesId;
      bookDetailGolden = false;
    },
    onOpenBasket: () => {
      basketModalOpen = true;
      basketScroll.offset = 0;
    },
    onCycleDebugRarity: () => {
      if (!developerToolsEnabled) return;
      const available = new Set(state.getCurrentSpeciesPool().map((species) => species.rarity));
      const rarities = /** @type {Array<keyof typeof RARITY_META>} */ (Object.keys(RARITY_META));
      const choices = [null, ...rarities.filter((rarity) => available.has(rarity))];
      const currentIndex = choices.indexOf(engine.debugRarityFilter);
      engine.setDebugRarityFilter(choices[(currentIndex + 1) % choices.length]);
    },
    onOpenDebugFishPicker: () => {
      if (!developerToolsEnabled) return;
      developerFishPickerOpen = true;
      developerFishScroll.offset = 0;
      developerFishScroll.velocity = 0;
    },
    onToggleToyMode: () => {
      const next = !aquariumLife.isToyMode();
      aquariumLife.setToyMode(next);
      resolved.playSfx('equip');
      renderer.setAquariumToyGuide?.(next && !hasSeenHint('aquarium_toy_guide'));
      if (next) {
        renderer.completeAquariumPetHint?.();
      } else if (activeTab === 'aquarium' && state.aquarium.length > 0 && !hasSeenHint('aquarium_pet')) {
        renderer.startAquariumPetHint();
      }
    },
    onOpenShopFromLoadout: (tabId = 'biomes') => {
      engine.isHolding = false;
      activeTab = 'shop';
      selectShopTab(tabId === 'gear' ? 'gear' : 'biomes');
    },
    onTapWeather: (wInfo) => {
      if (wInfo?.weather) {
        engine.showFeedback(`${wInfo.weather.name}：${wInfo.weather.desc}`);
      }
    },
    onToggleExpand: () => {
      aquariumExpanded = !aquariumExpanded;
      if (!aquariumExpanded) aquariumScroll.offset = 0;
    },
    onFeedFish: (uid) => {
      // M3-03：单独喂一条鱼，让它长大；GEM-02：从缸顶撒下 2 颗鱼粮给它吃
      if (state.feedFish(uid)) {
        resolved.playSfx('feed');
        const bounds = getAquariumBounds();
        aquariumLife.sync(state.aquarium, bounds);
        const view = aquariumLife.getFishView(uid);
        const dropX = view ? view.x : bounds.x + bounds.width * 0.5;
        aquariumLife.dropFood(dropX, bounds.y + 8, 2);
      }
    },
    onReleaseFish: (uid) => {
      if (state.getAffectionLevel(uid) >= AQUARIUM_AFFECTION.bestFriendLevel) {
        pendingReleaseUid = uid;
        return;
      }
      const gained = state.releaseFromAquarium(uid);
      if (gained > 0) resolved.playSfx('coin');
    },
    onRandomNameFish: (uid) => {
      const fish = state.aquarium.find((f) => f.uid === uid) || state.showcase.find((f) => f.uid === uid);
      if (!fish) return;
      let next = state.randomFishName();
      for (let i = 0; i < 4 && next === fish.name; i++) next = state.randomFishName();
      if (state.setFishName(uid, next)) {
        resolved.playSfx('meow');
        engine.showFeedback(`已改名为「${next}」`);
      }
    },
    onCustomNameFish: (uid) => {
      const fish = state.aquarium.find((f) => f.uid === uid) || state.showcase.find((f) => f.uid === uid);
      if (!fish) return;
      Promise.resolve(keyboardPort.prompt({ defaultValue: fish.name || '', maxLength: 6 })).then((input) => {
        if (input === null || input === undefined) return;
        if (state.setFishName(uid, input)) {
          resolved.playSfx('meow');
          engine.showFeedback(`已改名为「${fish.name}」`);
        } else {
          engine.showFeedback('名字需为 1~6 个非空白字符');
        }
      });
    },
    onTakeAquariumPhoto: () => {
      const bounds = getAquariumBounds();
      aquariumLife.sync(state.aquarium, bounds);
      const hourOfDay = resolveHourOfDay();
      const photoW = Math.round(layout.width * currentDpr);
      const photoH = Math.round(layout.height * currentDpr);
      const off = createOffscreenCanvas(photoW, photoH);
      let targetCanvas = canvas;
      if (off) {
        const pctx = off.getContext('2d');
        if (pctx) {
          if (typeof pctx.setTransform === 'function') pctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
          const prevCtx = renderer.ctx;
          renderer.ctx = /** @type {CanvasRenderingContext2D} */ (pctx);
          try {
            renderer.renderAquarium(state, 0, totalTime, {
              aquariumLife,
              hourOfDay,
              waterBounds: bounds,
              photoWatermark: true,
            });
          } finally {
            renderer.ctx = prevCtx;
          }
          targetCanvas = off;
        }
      }
      renderer.triggerPhotoFlash();
      resolved.playSfx('equip');
      Promise.resolve(sharePort(targetCanvas, { title: '我的喵鱼缸', filename: 'kitty-aquarium.png' })).then((res) => {
        if (res?.mode === 'douyin_share') {
          engine.showFeedback(res.ok ? '已打开生态缸分享~' : '分享已取消');
        } else if (res?.ok) {
          engine.showFeedback('已保存「我的喵鱼缸」照片~');
        } else {
          engine.showFeedback('已拍下「我的喵鱼缸」~');
        }
      });
    },
    onUpgradeRod: () => {
      if (state.upgradeRod()) {
        resolved.playSfx('catch');
        if (state.rodLevel === AUTO_FISHING.rodLevel) renderer.revealDockBasket();
      }
    },
    onUpgradeBasket: () => {
      if (state.upgradeBasket()) resolved.playSfx('catch');
    },
    onSwitchBiome: (id) => {
      if (state.switchBiome(id)) {
        engine.setDebugRarityFilter(null);
        resolved.playSfx('splash');
      }
    },
    onUnlockBiome: (id) => {
      if (state.unlockBiomeWithShells(id)) {
        resolved.playSfx('catch');
      }
    },
    onBuyBait: (id) => {
      if (state.buyBait(id)) resolved.playSfx('coin');
    },
    onBuyLegendaryIncense: () => {
      if (state.buyLegendaryIncense()) {
        resolved.playSfx('coin');
      }
    },
    onRodCharmAction: (id) => {
      const changed = state.accessories.rod_charm.equipped === id
        ? state.unequipAccessory('rod_charm')
        : state.buyOrEquipAccessory('rod_charm', id);
      if (changed) resolved.playSfx('equip');
    },
    onSelectBait: (id) => {
      if (state.selectBait(id)) resolved.playSfx('meow');
    },
    onEquipDecor: (id) => {
      if (state.buyOrEquipDecor(id)) resolved.playSfx('catch');
    },
    onUnequipDecor: () => {
      if (state.unequipDecor()) resolved.playSfx('coin');
    },
    onHatAction: (id) => {
      if (state.buyOrEquipHat(id)) resolved.playSfx('equip');
    },
    onBuySkin: (id) => {
      if (state.buyOrEquipSkin(id)) resolved.playSfx('equip');
    },
    onBuyTailAccessory: (id) => {
      if (state.buyOrEquipTailAccessory(id)) resolved.playSfx('equip');
    },
    onUpgradeAquarium: () => {
      if (state.upgradeAquariumCapacity()) resolved.playSfx('expand');
    },
    // M3-08 收藏陈列柜
    onShowcaseFish: (uid) => {
      if (state.moveToShowcase(uid)) resolved.playSfx('equip');
    },
    onReturnShowcaseFish: (uid) => {
      if (state.returnFromShowcase(uid)) resolved.playSfx('splash');
    },
    onBuyShowcaseSlot: () => {
      if (state.buyShowcaseSlot()) resolved.playSfx('expand');
    },
    onBuyFishFood: (packId) => {
      if (state.buyFishFood(packId)) resolved.playSfx('coin');
    },
    onFeedAquarium: () => {
      if (state.feedAquarium()) {
        resolved.playSfx('feed');
        const bounds = getAquariumBounds();
        aquariumLife.sync(state.aquarium, bounds);
        const count = Math.min(8, Math.max(4, state.aquarium.length + 2));
        aquariumLife.dropFood(bounds.x + bounds.width * 0.5, bounds.y + 8, count);
      }
    },
    onClaimQuest: (id) => {
      if (state.claimQuest(id)) resolved.playSfx('coin');
    },
    onKeepTank: () => {
      if (!engine.caughtResult) return;
      if (state.addToAquarium(engine.caughtResult.species.id, engine.caughtResult.cm, { golden: engine.caughtResult.golden })) {
        resolved.playSfx('meow');
        engine.dismissResult();
      }
    },
    onStartReplaceTank: () => {
      if (!engine.caughtResult) return;
      if (state.aquarium.length < state.getAquariumCapacity()) return;
      replaceMode = true;
      pendingReplaceUid = null;
      replaceScroll.offset = 0;
    },
    onReleaseShells: () => {
      if (!engine.caughtResult) return;
      const { food } = state.releaseCatchWithFood(engine.caughtResult);
      resolved.playSfx('coin');
      replaceMode = false;
      pendingReplaceUid = null;
      engine.dismissResult();
      if (food > 0) engine.showFeedback(`温柔放生，返还 ${food} 份猫猫鱼粮`);
    },
  };

  /**
   * 执行生态缸替换：放生旧鱼（返还贝壳与鱼粮并计入放生委托）+ 放入新钓起的鱼
   * @param {string} uid
   */
  function executeReplaceFish(uid) {
    if (!engine.caughtResult) return;
    const res = engine.caughtResult;
    const oldFish = state.aquarium.find((f) => f.uid === uid);
    if (!oldFish) return;
    const oldSp = getSpeciesById(oldFish.speciesId);
    const oldName = oldFish.name || oldSp.name;
    const shellsGained = state.releaseFromAquarium(uid);
    const added = state.addToAquarium(res.species.id, res.cm, { golden: res.golden });
    replaceMode = false;
    pendingReplaceUid = null;
    replaceScroll.offset = 0;
    if (added) {
      resolved.playSfx('meow');
      engine.dismissResult();
      engine.showFeedback(
        `已用 ${res.species.name} 替换 ${oldName}${shellsGained > 0 ? `（返还 +${shellsGained} 贝壳）` : ''}`
      );
    }
  }

  /**
   * 将受保护的鱼移入陈列柜腾出位置，再放入新钓起的鱼
   * @param {string} uid
   */
  function executeShowcaseAndKeep(uid) {
    if (!engine.caughtResult) return;
    const res = engine.caughtResult;
    if (!state.moveToShowcase(uid)) return;
    const added = state.addToAquarium(res.species.id, res.cm, { golden: res.golden });
    replaceMode = false;
    pendingReplaceUid = null;
    replaceScroll.offset = 0;
    if (added) {
      resolved.playSfx('equip');
      engine.dismissResult();
      engine.showFeedback(`已将原鱼移入陈列柜，${res.species.name} 已放入生态缸`);
    }
  }

  /**
   * 渲染或 dry-run 计算当前帧全部 UI 与交互热区
   * @param {boolean} paint
   */
  function renderUiLayers(paint, weatherInfo = null) {
    const drawCtx = ctx || createFallbackMeasureCtx();
    const hasOfflineReturnBonus =
      (Number(state.offlineEarned) || 0) > 0 && (Number(state.offlineReturnBonus) || 0) > 0;
    const hasFeedback = Boolean(engine.feedbackTimer > 0 && engine.feedbackText);
    const topSlots = computeTopBannerLayout(layout, { activeTab, hasOfflineReturnBonus, hasFeedback });
    const drawerLayout =
      topSlots.drawerTop !== layout.drawerTop
        ? { ...layout, drawerTop: topSlots.drawerTop, drawerRect: topSlots.drawerRect }
        : layout;

    let aquariumBar = null;
    if (activeTab === 'aquarium') {
      aquariumBar = drawAquariumBar(drawCtx, {
        state,
        layout: drawerLayout,
        expanded: aquariumExpanded,
        scrollView: aquariumScroll,
        pressedId,
        paint,
        debugToolsEnabled: developerToolsEnabled,
        actions,
        adsAvailable: !adPending && resolved.ads.isAvailable('any'),
        keyboardAvailable: Boolean(keyboardPort.available?.()),
      });
    }

    let bookDrawer = null;
    let shopDrawer = null;
    if (activeTab === 'book') {
      bookDrawer = drawBookDrawer(drawCtx, {
        state,
        layout: drawerLayout,
        scrollView: bookScroll,
        tabScroll: bookTabScroll,
        selectedPageId: bookPageId,
        getSilhouette: (species) => renderer.getSilhouetteCanvas(species, '#8c7a68'),
        totalTime,
        pressedId,
        paint,
        actions: { ...actions, onOpenAchievements: () => openAchievements() },
      });
    } else if (activeTab === 'shop') {
      shopDrawer = drawShopDrawer(drawCtx, {
        state,
        layout: drawerLayout,
        scrollView: shopScrolls[shopTab],
        pressedId,
        paint,
        actions,
        adsAvailable: !adPending && resolved.ads.isAvailable('any'),
        shopTab,
        transitionProgress: shopTabTransition,
        transitionDir: shopTabDir,
        hasNewBiome: hasNewBiomeBadge,
      });
    }

    const fishingHit = activeTab === 'fishing' ? drawFishingEventCard(drawCtx, layout, engine.fishingEvents, paint, (id) => {
      const reward = engine.fishingEvents.interact(id);
      if (reward?.id === 'bottle') {
        state.shells += reward.shells;
        state.fishFood += reward.food;
        state.save();
      }
    }, state.currentBiomeId) : null;

    const hudRes = drawHudAndBars(drawCtx, {
      state,
      engine,
      layout,
      activeTab,
      audioEnabled: resolved.isAudioEnabled(),
      adsAvailable: resolved.ads.isAvailable('any'),
      adPending,
      legendaryAdAvailable: !adPending && resolved.ads.isAvailable('legendary_boost'),
      debugToolsEnabled: developerToolsEnabled,
      debugRarityFilter: engine.debugRarityFilter,
      hasAchievementNotice: Boolean(
        activeTab === 'fishing' &&
          achievementNotice &&
          !dailyCheckInOpen &&
          !achievementOpen &&
          !basketModalOpen &&
          engine.phase !== 'caught'
      ),
      showCastGuide: Boolean(
        activeTab === 'fishing' &&
          engine.phase === 'idle' &&
          !hasSeenHint('fishing_cast_guide') &&
          !dailyCheckInOpen &&
          !achievementOpen &&
          !helpTopic &&
          !bookDetailSpeciesId &&
          !basketModalOpen
      ),
      showReelGuide: Boolean(
        activeTab === 'fishing' &&
          engine.phase === 'reeling' &&
          !hasSeenHint('fishing_reel_guide') &&
          !dailyCheckInOpen &&
          !achievementOpen &&
          !helpTopic &&
          !bookDetailSpeciesId &&
          !basketModalOpen
      ),
      toyMode: aquariumLife.isToyMode(),
      topSlots,
      weatherInfo,
      totalTime,
      pressedId: pendingFishingTab?.id ?? pressedId,
      paint,
      actions,
    });

    const modalRes = drawCatchModal(drawCtx, {
      state,
      engine,
      layout,
      totalTime,
      firstLegendaryNote: catchModalLegendaryNote,
      pressedId,
      paint,
      actions,
    });

    if (!modalRes.active && (replaceMode || pendingReplaceUid)) {
      replaceMode = false;
      pendingReplaceUid = null;
      replaceScroll.offset = 0;
    }

    const replaceModalRes = drawReplaceTankModal(drawCtx, {
      active: modalRes.active && replaceMode,
      state,
      caughtResult: engine.caughtResult,
      layout,
      scrollView: replaceScroll,
      pressedId,
      paint,
      actions: {
        onSelectFish: (uid) => {
          const targetFish = state.aquarium.find((f) => f.uid === uid);
          if (!targetFish) return;
          const reasons = getReplaceProtectionReasons(state, targetFish);
          if (reasons.length > 0) {
            pendingReplaceUid = uid;
            return;
          }
          executeReplaceFish(uid);
        },
        onCancel: () => {
          replaceMode = false;
          pendingReplaceUid = null;
          replaceScroll.offset = 0;
        },
      },
    });

    const pendingReplaceFish =
      modalRes.active && replaceMode && pendingReplaceUid
        ? state.aquarium.find((f) => f.uid === pendingReplaceUid) || null
        : null;
    if (!pendingReplaceFish && pendingReplaceUid) pendingReplaceUid = null;
    const replaceConfirmRes = drawReplaceConfirmModal(drawCtx, {
      fish: pendingReplaceFish,
      reasons: pendingReplaceFish ? getReplaceProtectionReasons(state, pendingReplaceFish) : [],
      canShowcase: Boolean(
        pendingReplaceFish && typeof state.canShowcase === 'function' && state.canShowcase(pendingReplaceFish.uid).ok
      ),
      layout,
      pressedId,
      paint,
      actions: {
        onCancel: () => {
          pendingReplaceUid = null;
        },
        onConfirm: () => {
          if (!pendingReplaceUid) return;
          executeReplaceFish(pendingReplaceUid);
        },
        onMoveToShowcase: () => {
          if (!pendingReplaceUid) return;
          executeShowcaseAndKeep(pendingReplaceUid);
        },
      },
    });

    const pendingFish = pendingReleaseUid ? state.aquarium.find((f) => f.uid === pendingReleaseUid) || null : null;
    if (!pendingFish && pendingReleaseUid) pendingReleaseUid = null;
    const releaseModalRes = drawReleaseConfirmModal(drawCtx, {
      fish: modalRes.active ? null : pendingFish,
      layout,
      pressedId,
      paint,
      actions: {
        onCancel: () => {
          pendingReleaseUid = null;
        },
        onConfirm: () => {
          if (!pendingReleaseUid) return;
          const uid = pendingReleaseUid;
          pendingReleaseUid = null;
          const gained = state.releaseFromAquarium(uid);
          if (gained > 0) resolved.playSfx('coin');
        },
      },
    });

    const helpModalRes = drawHelpModal(drawCtx, {
      topic: modalRes.active || releaseModalRes.active ? null : helpTopic,
      page: helpPage,
      onPage: (page) => { helpPage = page; },
      layout,
      pressedId,
      paint,
      onClose: () => {
        helpTopic = null;
      },
    });

    const bookDetailRes = drawBookDetailModal(drawCtx, {
      speciesId: modalRes.active || releaseModalRes.active || helpModalRes.active ? null : bookDetailSpeciesId,
      goldenPreview: bookDetailGolden,
      state,
      layout,
      totalTime,
      pressedId,
      paint,
      actions: {
        onClose: () => {
          bookDetailSpeciesId = null;
          bookDetailGolden = false;
        },
        onToggleGolden: () => {
          bookDetailGolden = !bookDetailGolden;
        },
        onShare: (spId, golden) => {
          const sp = getSpeciesById(spId);
          const off = createOffscreenCanvas(360, 460);
          let targetCanvas = canvas;
          if (off) {
            const pctx = off.getContext('2d');
            if (pctx) {
              renderDexShareCard(/** @type {CanvasRenderingContext2D} */ (pctx), {
                speciesId: spId,
                golden,
                state,
                width: 360,
                height: 460,
                totalTime,
              });
              targetCanvas = off;
            }
          }
          resolved.playSfx('equip');
          const title = sp ? `图鉴收藏·${golden ? '金色' : ''}${sp.name}` : '猫猫鱼图鉴';
          Promise.resolve(sharePort(targetCanvas, { title, filename: `kitty-dex-${spId}.png` })).then((res) => {
            if (res?.mode === 'douyin_share') {
              engine.showFeedback(res.ok ? '已打开图鉴分享~' : '分享已取消');
            } else if (res?.ok) {
              engine.showFeedback(`已保存「${title}」分享卡~`);
            } else {
              engine.showFeedback(`已生成「${title}」分享卡~`);
            }
          });
        },
      },
    });

    const basketModalRes = drawBasketModal(drawCtx, {
      active:
        !(modalRes.active || releaseModalRes.active || helpModalRes.active || bookDetailRes.active) &&
        basketModalOpen,
      state,
      layout,
      scrollView: basketScroll,
      pressedId,
      paint,
      actions: {
        onClose: () => {
          basketModalOpen = false;
        },
        onKeepFish: (uid) => {
          if (state.moveBasketFishToAquarium(uid)) {
            resolved.playSfx('meow');
            engine.showFeedback('已将鱼篓里的喵鱼放入生态缸~');
          } else {
            engine.showFeedback('生态缸已满，先放生或扩容再放入吧');
          }
        },
        onReleaseFish: (uid) => {
          const res = state.releaseBasketFish(uid);
          if (res.count > 0) {
            resolved.playSfx('coin');
            engine.showFeedback(
              `温柔放生，获得 +${res.shells} 贝壳${res.food > 0 ? ` +${res.food} 鱼粮` : ''}`
            );
          }
        },
        onReleaseAll: () => {
          const res = state.releaseAllBasketFish();
          if (res.count > 0) {
            resolved.playSfx('coin');
            engine.showFeedback(
              `已放生鱼篓全部 ${res.count} 条喵鱼，获得 +${res.shells} 贝壳${res.food > 0 ? ` +${res.food} 鱼粮` : ''}`
            );
          }
        },
      },
    });

    const developerFishModalRes = drawAquariumDeployModal(drawCtx, {
      active: developerToolsEnabled && activeTab === 'aquarium' && developerFishPickerOpen &&
        !(dailyCheckInOpen || achievementOpen || modalRes.active || releaseModalRes.active || helpModalRes.active ||
          bookDetailRes.active || basketModalRes.active || replaceConfirmRes.active || replaceModalRes.active),
      state,
      layout,
      scrollView: developerFishScroll,
      totalTime,
      pressedId,
      paint,
      actions: {
        onClose: () => { developerFishPickerOpen = false; },
        onDeploy: (speciesId) => {
          if (!developerToolsEnabled) return;
          const species = getSpeciesById(speciesId);
          if (!species) return;
          const cm = Math.round(((species.minCm + species.maxCm) * 0.5) * 10) / 10;
          if (state.addToAquarium(species.id, cm)) {
            resolved.playSfx('meow');
            engine.showFeedback(`已投放「${species.name}」`);
          } else {
            engine.showFeedback('生态缸已满，先腾出位置再投放');
          }
        },
      },
    });

    const adRes = drawAdOffers(drawCtx, {
      state,
      engine,
      layout,
      topSlots,
      actionRects: hudRes.fishingActionRects,
      activeTab,
      adsAvailable: resolved.ads.isAvailable('any'),
      adPending,
      pressedId,
      paint,
      actions,
    });

    const achievementHits = achievementOpen ? drawAchievementModal(drawCtx, {
      state, layout, group: achievementGroup, page: achievementPage, paint, pressedId,
      actions: {
        close: () => { achievementOpen = false; },
        group: (id) => { achievementGroup = id; achievementPage = 0; },
        page: (page) => { achievementPage = page; },
        claim: (id) => state.claimAchievement(id),
        title: (id) => state.equipAchievementTitle(id),
      },
    }) : [];
    const checkInHits = dailyCheckInOpen ? drawDailyCheckInModal(drawCtx, {
      state, layout, time: totalTime, pressedId, paint,
      actions: {
        close: () => { dailyCheckInOpen = false; },
        claim: () => { if (state.claimDailyCheckIn()) resolved.playSfx('coin'); },
      },
    }) : [];
    const canShowNotice = (activeTab === 'fishing' || (activeTab === 'aquarium' && !aquariumExpanded)) &&
      !(dailyCheckInOpen || achievementOpen || modalRes.active || releaseModalRes.active || helpModalRes.active ||
      bookDetailRes.active || basketModalRes.active || developerFishModalRes.active);
    const noticeHit = canShowNotice ? drawAchievementNotice(drawCtx, layout, achievementNotice, paint,
      () => openAchievements(achievementNotice?.group), activeTab === 'fishing') : null;
    if (paint && gameplayHintTimer > 0 && !dailyCheckInOpen && !helpModalRes.active && !developerFishModalRes.active) {
      drawGameplayHint(drawCtx, layout, gameplayHint, gameplayHintTimer);
    }

    const hudHits = [...(noticeHit ? [noticeHit] : []), ...adRes.hitTargets, ...hudRes.hitTargets.filter((t) => t.id.startsWith('hud:'))];
    const tabHits = hudRes.hitTargets.filter((t) => t.id.startsWith('tab:'));
    const subBarHits = hudRes.hitTargets.filter((t) => t.id.startsWith('fishing:'));
    const activeModalHits = dailyCheckInOpen ? checkInHits : achievementOpen ? achievementHits : replaceConfirmRes.active
      ? replaceConfirmRes.hitTargets
      : replaceModalRes.active
        ? replaceModalRes.hitTargets
        : modalRes.active
          ? modalRes.hitTargets
          : releaseModalRes.active
            ? releaseModalRes.hitTargets
            : helpModalRes.active
              ? helpModalRes.hitTargets
              : bookDetailRes.active
                ? bookDetailRes.hitTargets
                : developerFishModalRes.active
                  ? developerFishModalRes.hitTargets
                  : basketModalRes.active
                    ? basketModalRes.hitTargets
                    : [];

    hitSnapshot = {
      fishingHit,
      dockBasket: activeTab === 'fishing' && renderer.dockBasketHit
        ? { id: 'fishing:dockBasket', rect: renderer.dockBasketHit, onClick: actions.onOpenBasket }
        : null,
      modalActive:
        dailyCheckInOpen || achievementOpen ||
        modalRes.active ||
        replaceModalRes.active ||
        replaceConfirmRes.active ||
        releaseModalRes.active ||
        helpModalRes.active ||
        bookDetailRes.active ||
        basketModalRes.active ||
        developerFishModalRes.active,
      modalViewportRect: dailyCheckInOpen || achievementOpen || replaceConfirmRes.active
        ? null
        : replaceModalRes.active
          ? replaceModalRes.viewportRect || null
          : developerFishModalRes.active
            ? developerFishModalRes.viewportRect || null
          : basketModalRes.active
            ? basketModalRes.viewportRect || null
            : null,
      modalScrollKind: replaceModalRes.active ? 'replace' : developerFishModalRes.active ? 'deploy' : basketModalRes.active ? 'basket' : null,
      modal: activeModalHits,
      hud: hudHits,
      tabs: tabHits,
      subBar: subBarHits,
      drawerRect: activeTab === 'book' ? bookDrawer?.drawerRect : activeTab === 'shop' ? shopDrawer?.drawerRect : null,
      returnTagRect: hudRes.returnTagRect || null,
      bookViewportRect: bookDrawer?.viewportRect || null,
      bookTabRect: bookDrawer?.tabRect || null,
      book: bookDrawer?.hitTargets || [],
      shopViewportRect: shopDrawer?.viewportRect || null,
      shopTab: activeTab === 'shop' ? shopTab : null,
      shop: shopDrawer?.hitTargets || [],
      aquariumBarRect: aquariumBar?.barRect || null,
      aquariumViewportRect: aquariumBar?.viewportRect || null,
      aquarium: aquariumBar?.hitTargets || [],
    };
  }

  /**
   * 调整视口与画布物理分辨率
   * @param {number} width
   * @param {number} height
   * @param {number} [dpr]
   * @param {{ safeArea?: any, safeTop?: number, safeBottom?: number, menuButton?: any }} [extra]
   */
  function resize(width, height, dpr, extra) {
    const sys = resolved.getSystemInfo();
    if (extra && (extra.safeArea !== undefined || extra.safeTop !== undefined || extra.safeBottom !== undefined)) {
      currentSafeArea = normalizeSafeAreaInput(extra, currentSafeArea);
    } else if (!hasFixedSafeArea && sys) {
      currentSafeArea = undefined;
    }

    if (extra && extra.menuButton !== undefined) currentMenuButton = extra.menuButton;
    else if (!hasFixedMenuButton && sys) currentMenuButton = undefined;

    currentDpr = Math.min(2, Math.max(1, Number(dpr ?? sys?.dpr ?? currentDpr) || 1));
    layout = computeLayout({
      width,
      height,
      safeArea: currentSafeArea,
      menuButton: currentMenuButton,
      systemInfo: sys,
    });

    if (canvas) {
      canvas.width = Math.round(layout.width * currentDpr);
      canvas.height = Math.round(layout.height * currentDpr);
    }
    if (ctx) {
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      } else if (typeof ctx.scale === 'function') {
        ctx.scale(currentDpr, currentDpr);
      }
    }
    renderer.width = layout.width;
    renderer.height = layout.height;
    renderer.dockBasketHit = null;
    renderUiLayers(false);
  }

  // 初始化尺寸与热区快照（options.dpr 为空时允许从 platform.getSystemInfo() 读取）
  resize(layout.width, layout.height, options.dpr);

  /** @param {number} x @param {number} y */
  function pointerDown(x, y) {
    if (pendingFishingTab) return;
    if (!audioStarted) audioStartPending = true;
    if (options.platform?.name === 'web' && resolved.isAudioEnabled()) resumeWebAudioOnGesture();
    const interruptedAuto = engine.interruptAutoFishing();
    // 点小猫时需要先保留睡姿，等画布命中确认后再惊醒。
    if (!interruptedAuto && engine.kittyIdle?.phase !== 'doze') engine.resetAutoFishing();
    const modalShouldBeActive =
      (engine.phase === 'caught' && Boolean(engine.caughtResult)) ||
      Boolean(pendingReleaseUid) ||
      Boolean(helpTopic) ||
      Boolean(bookDetailSpeciesId) ||
      basketModalOpen || developerFishPickerOpen || achievementOpen || dailyCheckInOpen;
    if (!hitSnapshot || hitSnapshot.modalActive !== modalShouldBeActive) {
      renderUiLayers(false);
    }

    if (adPending) return; // 广告播放中不响应点击
    pointerActive = true;
    pressedId = null;
    activeHit = null;
    activeScroll = null;
    pendingScrollButton = null;

    // 1. 钓起结算弹窗 / 替换弹窗 / 确认弹窗拦截全屏一切底层点击
    if (hitSnapshot.modalActive) {
      engine.resetAutoFishing();
      if (hitSnapshot.modalViewportRect && pointInRect(x, y, hitSnapshot.modalViewportRect)) {
        pointerOwner = 'scroll';
        activeScroll = hitSnapshot.modalScrollKind === 'basket'
          ? basketScroll
          : hitSnapshot.modalScrollKind === 'deploy'
            ? developerFishScroll
            : replaceScroll;
        activeScroll.beginDrag(y, resolved.corePlatform.now());
        const hit = hitSnapshot.modal.find((t) => pointInRect(x, y, t.rect));
        if (hit) {
          pendingScrollButton = hit;
          pressedId = hit.id;
        }
        return;
      }
      pointerOwner = 'modal';
      const hit = hitSnapshot.modal.find((t) => pointInRect(x, y, t.rect));
      if (hit) pressedId = hit.id;
      return;
    }

    // 峡湾咬钩时，浮漂和感叹号先于活动卡和其他浮层处理点击。
    if (activeTab === 'fishing' && engine.phase === 'biting' && pointInRect(x, y, renderer.fjordBiteHit)) {
      pointerOwner = 'canvas';
      engine.onPointerDown();
      return;
    }

    // 2. 顶部 HUD
    const hudHit = hitSnapshot.hud.find((t) => pointInRect(x, y, t.rect));
    if (hudHit) {
      if (!interruptedAuto) engine.resetAutoFishing();
      pointerOwner = 'ui';
      activeHit = hudHit;
      pressedId = hudHit.id;
      return;
    }

    // 3. 底部 Tab 栏
    const tabHit = hitSnapshot.tabs.find((t) => pointInRect(x, y, t.rect));
    if (tabHit) {
      if (!interruptedAuto) engine.resetAutoFishing();
      pointerOwner = 'ui';
      activeHit = tabHit;
      pressedId = tabHit.id;
      return;
    }

    // 4. 抽屉面板（图鉴 / 工坊）
    if (activeTab === 'book' || activeTab === 'shop') {
      if (pointInRect(x, y, hitSnapshot.drawerRect)) {
        // 图鉴标题栏上的“？”说明按钮优先于滚动区域
        if (activeTab === 'book' && Array.isArray(hitSnapshot.book)) {
          const bookHelpHit = hitSnapshot.book.find((t) => (t.id === 'book:starsHelp' || t.id === 'book:achievements') && pointInRect(x, y, t.rect));
          if (bookHelpHit) {
            pointerOwner = 'ui';
            activeHit = bookHelpHit;
            pressedId = bookHelpHit.id;
            return;
          }
          if (pointInRect(x, y, hitSnapshot.bookTabRect)) {
            pointerOwner = 'scroll';
            activeScroll = bookTabScroll;
            bookTabScroll.beginDrag(x, resolved.corePlatform.now());
            pendingScrollButton = hitSnapshot.book.find(t =>
              t.id.startsWith('book:biome:') && pointInRect(x, y, t.rect));
            pressedId = pendingScrollButton?.id ?? null;
            return;
          }
        }
        // 工坊活动横幅和分区标签位于滚动区上方。
        if (activeTab === 'shop' && Array.isArray(hitSnapshot.shop)) {
          const fixedHit = hitSnapshot.shop.find((t) =>
            (t.id === 'shop:seasonal' || t.id.startsWith('shop:tab:')) && pointInRect(x, y, t.rect));
          if (fixedHit) {
            pointerOwner = 'ui';
            activeHit = fixedHit;
            pressedId = fixedHit.id;
            return;
          }
        }
        const vp = activeTab === 'book' ? hitSnapshot.bookViewportRect : hitSnapshot.shopViewportRect;
        if (pointInRect(x, y, vp)) {
          pointerOwner = 'scroll';
          activeScroll = activeTab === 'book' ? bookScroll : shopScrolls[shopTab];
          activeScroll.beginDrag(y, resolved.corePlatform.now());
          if (activeTab === 'shop') {
            const btnHit = hitSnapshot.shop.find((t) => !t.id.startsWith('shop:tab:') && pointInRect(x, y, t.rect));
            if (btnHit) {
              pendingScrollButton = btnHit;
              pressedId = btnHit.id;
            }
          } else if (activeTab === 'book') {
            const cardHit = hitSnapshot.book.find((t) => t.id.startsWith('book:card:') && pointInRect(x, y, t.rect));
            if (cardHit) {
              pendingScrollButton = cardHit;
              pressedId = cardHit.id;
            }
          }
        } else {
          pointerOwner = 'none';
        }
      } else {
        pointerOwner = 'none';
      }
      return;
    }

    // 5. 当前页专属浮层
    if (activeTab === 'fishing') {
      const subHit = hitSnapshot.subBar.find((t) => pointInRect(x, y, t.rect));
      if (subHit) {
        if (!interruptedAuto) engine.resetAutoFishing();
        pointerOwner = 'ui';
        activeHit = subHit;
        pressedId = subHit.id;
        return;
      }

      const eventHit = hitSnapshot.fishingHit;
      if (eventHit && pointInRect(x, y, eventHit.rect)) {
        if (!interruptedAuto) engine.resetAutoFishing();
        pointerOwner = 'ui';
        activeHit = eventHit;
        pressedId = eventHit.id;
        return;
      }

      const dockBasket = hitSnapshot.dockBasket;
      if (dockBasket && pointInRect(x, y, dockBasket.rect)) {
        if (!interruptedAuto) engine.resetAutoFishing();
        pointerOwner = 'ui';
        activeHit = dockBasket;
        pressedId = dockBasket.id;
        return;
      }

      if (interruptedAuto) {
        pointerOwner = 'none';
        return;
      }

      // 6. 垂钓主画布：优先把点在小猫身上的指针交给 GPT-13 互动接口（蓄力/甩竿/遛鱼阶段内部自动拒绝，照旧按钓鱼处理）
      if (
        renderer.kitty &&
        typeof renderer.kitty.pointerDown === 'function' &&
        renderer.kitty.pointerDown(x, y, engine.phase)
      ) {
        if (!engine.wakeKitty()) engine.resetAutoFishing();
        pointerOwner = 'kitty';
        drainKittyEvents();
        return;
      }

      pointerOwner = 'canvas';
      if (engine.phase === 'escaped') {
        engine.dismissResult();
      } else {
        if (engine.phase === 'reeling') {
          reelGuideHeld = true;
          reelGuidePressDuration = 0;
        }
        engine.onPointerDown();
      }
      return;
    }

    if (activeTab === 'aquarium') {
      if (aquariumExpanded && pointInRect(x, y, hitSnapshot.aquariumViewportRect)) {
        pointerOwner = 'scroll';
        activeScroll = aquariumScroll;
        activeScroll.beginDrag(y, resolved.corePlatform.now());
        const relHit = hitSnapshot.aquarium.find((t) => t.id !== 'aq:toggle' && pointInRect(x, y, t.rect));
        if (relHit) {
          pendingScrollButton = relHit;
          pressedId = relHit.id;
        }
        return;
      }
      const aqHit = hitSnapshot.aquarium.find((t) => pointInRect(x, y, t.rect));
      if (aqHit) {
        pointerOwner = 'ui';
        activeHit = aqHit;
        pressedId = aqHit.id;
        return;
      }
      if (pointInRect(x, y, hitSnapshot.aquariumBarRect)) {
        pointerOwner = 'none';
        return;
      }

      // 6. 生态缸主画布：手势交给 core/aquariumLife（好奇/跟随/撸鱼/受惊/唤醒）
      pointerOwner = 'canvas';
      aquariumLife.sync(state.aquarium, getAquariumBounds());
      aquariumLife.pointerDown(x, y);
      renderer.setAquariumPointer(x, y, true);
      drainAquariumEvents();
    }
  }

  /** @param {number} x @param {number} y */
  function pointerMove(x, y) {
    if (!pointerActive) return;

    if (pointerOwner === 'modal') {
      if (pressedId) {
        const hit = hitSnapshot?.modal.find((t) => t.id === pressedId);
        if (!hit || !pointInRect(x, y, hit.rect)) pressedId = null;
      }
      return;
    }

    if (pointerOwner === 'ui' && activeHit) {
      pressedId = pointInRect(x, y, activeHit.rect) ? activeHit.id : null;
      return;
    }

    if (pointerOwner === 'scroll' && activeScroll) {
      activeScroll.moveDrag(activeScroll === bookTabScroll ? x : y, resolved.corePlatform.now());
      if (activeScroll.dragDist > TAP_MOVE_THRESHOLD) {
        pressedId = null;
        pendingScrollButton = null;
      } else if (pendingScrollButton && !pointInRect(x, y, pendingScrollButton.rect)) {
        pressedId = null;
      }
      return;
    }

    if (pointerOwner === 'kitty' && activeTab === 'fishing') {
      renderer.kitty?.pointerMove?.(x, y, engine.phase);
      drainKittyEvents();
      return;
    }

    if (pointerOwner === 'canvas' && activeTab === 'aquarium') {
      aquariumLife.pointerMove(x, y);
      renderer.setAquariumPointer(x, y, true);
      drainAquariumEvents();
    }
  }

  /** @param {number} x @param {number} y */
  function pointerUp(x, y) {
    if (!pointerActive && pointerOwner !== 'canvas') return;
    if (options.platform?.name === 'web' && resolved.isAudioEnabled()) resumeWebAudioOnGesture();

    if (pointerOwner === 'modal') {
      if (pressedId) {
        const hit = hitSnapshot?.modal.find((t) => t.id === pressedId);
        if (hit && pointInRect(x, y, hit.rect)) {
          hit.onClick();
        }
      }
    } else if (pointerOwner === 'ui' && activeHit) {
      if (pointInRect(x, y, activeHit.rect)) {
        if (activeTab === 'fishing' && engine.autoFishingRetraction &&
            activeHit.id.startsWith('tab:') && activeHit.id !== 'tab:fishing') {
          pendingFishingTab = activeHit;
        } else {
          activeHit.onClick();
        }
      }
    } else if (pointerOwner === 'scroll' && activeScroll) {
      const { wasTap } = activeScroll.endDrag();
      if (wasTap && pendingScrollButton && pointInRect(x, y, pendingScrollButton.rect)) {
        pendingScrollButton.onClick();
      }
    } else if (pointerOwner === 'kitty' && activeTab === 'fishing') {
      renderer.kitty?.pointerUp?.(x, y, engine.phase);
      state.trackAchievement('kittyTouches');
      drainKittyEvents();
    } else if (pointerOwner === 'canvas' && activeTab === 'fishing') {
      if (engine.phase === 'reeling' && reelGuideHeld) {
        // 仅当本次按住持续 >= 0.22s（排除 40ms 轻点误触）才计为一次有效收放
        if (reelGuidePressDuration >= 0.22) {
          reelGuideValidRelease = true;
        }
        reelGuideHeld = false;
        reelGuidePressDuration = 0;
      }
      engine.onPointerUp();
    } else if (pointerOwner === 'canvas' && activeTab === 'aquarium') {
      aquariumLife.pointerUp(x, y);
      renderer.setAquariumPointer(x, y, false);
      drainAquariumEvents();
    }

    pointerActive = false;
    pointerOwner = 'none';
    pressedId = null;
    activeHit = null;
    activeScroll = null;
    pendingScrollButton = null;
    renderUiLayers(false);
  }

  /** 桌面鼠标滚轮辅助（可选，不影响小游戏端） @param {number} deltaY @param {number} [x] @param {number} [y] */
  function wheel(deltaY, x, y) {
    if (pendingFishingTab) return;
    if (hitSnapshot?.modalActive) {
      if (hitSnapshot.modalViewportRect) {
        const modalSv = hitSnapshot.modalScrollKind === 'basket'
          ? basketScroll
          : hitSnapshot.modalScrollKind === 'deploy'
            ? developerFishScroll
            : replaceScroll;
        modalSv.wheel(deltaY);
        renderUiLayers(false);
      }
      return;
    }
    if (activeTab === 'fishing') {
      if (!engine.interruptAutoFishing()) engine.resetAutoFishing();
    } else if (activeTab === 'book') {
      if (pointInRect(x, y, hitSnapshot?.bookTabRect)) bookTabScroll.wheel(deltaY);
      else bookScroll.wheel(deltaY);
      renderUiLayers(false);
    } else if (activeTab === 'shop') {
      shopScrolls[shopTab].wheel(deltaY);
      renderUiLayers(false);
    } else if (
      activeTab === 'aquarium' &&
      aquariumExpanded &&
      (x === undefined || y === undefined || pointInRect(x, y, hitSnapshot?.aquariumViewportRect))
    ) {
      aquariumScroll.wheel(deltaY);
      renderUiLayers(false);
    }
  }

  /** @param {number} nowMs */
  function frame(nowMs) {
    let dt = 0;
    let idleDt = 0;
    if (typeof nowMs === 'number' && Number.isFinite(nowMs)) {
      if (lastFrameMs !== null) {
        idleDt = Math.max(0, (nowMs - lastFrameMs) / 1000);
        dt = Math.min(0.05, idleDt);
      }
      lastFrameMs = nowMs;
    }
    totalTime += dt;
    gameplayHintTimer = Math.max(0, gameplayHintTimer - dt);

    if (showDailyCheckInOnLaunch && totalTime >= 0.6 && !isAppHidden && activeTab === 'fishing' &&
        engine.phase === 'idle' && !pointerActive && !hitSnapshot?.modalActive && state.markDailyCheckInPrompted()) {
      dailyCheckInOpen = true;
    }
    state.tickPassivePurr(dt);
    const weatherInfo = state.getCurrentWeatherInfo();
    const weatherId = weatherInfo.weather.id;
    engine.updateFishingEvents(dt, {
      online: !isAppHidden && activeTab === 'fishing',
      weather: weatherId,
      date: todayKey(state.now()),
    });
    const bob = renderer.getBobberCoords(engine);
    engine.update(dt, bob.x, bob.y);

    // 只在前台且没有弹窗的钓鱼页推进瞌睡和挂机。
    if (typeof engine.updateAutoFishing === 'function') {
      const transition = engine.kittyIdle?.phase === 'wake' ? engine.kittyIdle : engine.autoFishingRetraction;
      const autoCaught = engine.updateAutoFishing(idleDt, {
        foreground: !isAppHidden,
        fishingPage: activeTab === 'fishing' && !hitSnapshot?.modalActive && !dailyCheckInOpen && !adPending,
        pointerActive,
        // 触摸解锁音频可能阻塞首帧，短动作从首次可见帧开始计时。
        visualDt: transition === lastFishingTransition ? dt : 0,
      });
      lastFishingTransition = transition;
      if (autoCaught) {
        resolved.playSfx('catch');
        renderer.markDockBasketCatch();
      }
    }

    // GEM-05：改用 CLAUDE-01 手感事件队列驱动抛竿/落水/打结/Perfect/预警/稀有度/逃脱音效
    // 每帧仅在 createApp 里 drainFeelEvents() 一次，避免重复清空；直接改 engine.phase 不会误触发。
    const feelEvents = typeof engine.drainFeelEvents === 'function' ? engine.drainFeelEvents() : [];
    for (const ev of feelEvents) {
      if (ev.type === 'cast_release') {
        const dist = Number.isFinite(ev.distance) ? ev.distance : Number(ev.power) || 0;
        resolved.playSfx(dist >= 0.55 ? 'cast_heavy' : 'cast_light');
      } else if (ev.type === 'splash') {
        const dist = Number.isFinite(ev.distance) ? ev.distance : 0;
        resolved.playSfx(dist >= 0.55 ? 'splash_far' : 'splash_near');
      } else if (ev.type === 'line_tangle') {
        resolved.playSfx('kitty_sad');
      } else if (ev.type === 'perfect_hook') {
        state.trackAchievement('perfect');
        resolved.playSfx('perfect_hook');
      } else if (ev.type === 'struggle_warn') {
        resolved.playSfx('struggle_warn');
      } else if (ev.type === 'catch') {
        const sp = engine.caughtResult?.species || (ev.speciesId ? getSpeciesById(ev.speciesId) : null);
        const rarity = sp?.rarity;
        if (rarity === 'mythic') {
          resolved.playSfx('catch_mythic');
          catchModalLegendaryNote = '';
        } else if (rarity === 'legendary') {
          resolved.playSfx('catch_legendary');
          if (!hasSeenHint('first_legendary_catch')) {
            markHintSeen('first_legendary_catch');
            catchModalLegendaryNote = '传说喵鱼只会咬住有人在等它的鱼线';
          } else {
            catchModalLegendaryNote = '';
          }
        } else {
          catchModalLegendaryNote = '';
        }
        if (ev.golden || engine.caughtResult?.golden) resolved.playSfx('golden_shimmer');
      } else if (ev.type === 'fishing_event') {
        const metric = ev.id === 'bottle_collected' ? 'bottles' : ev.id;
        state.trackAchievement(metric);
      } else if (ev.type === 'escape') {
        resolved.playSfx('kitty_sad');
      }
    }

    if (engine.phase !== 'caught' && catchModalLegendaryNote) {
      catchModalLegendaryNote = '';
    }

    if (engine.feedbackText) {
      engine.feedbackText = shortenFeedbackText(stripEmoji(engine.feedbackText));
    }

    if (weatherId !== lastWeatherId) {
      lastWeatherId = weatherId;
      resolved.audioPort?.setBgm?.(weatherId);
    }

    if (engine.caughtResult?.newlyUnlockedBiomes?.length > 0) {
      hasNewBiomeBadge = true;
    }

    bookScroll.step(dt);
    bookTabScroll.step(dt);
    shopScrolls[shopTab].step(dt);
    aquariumScroll.step(dt);
    replaceScroll.step(dt);
    basketScroll.step(dt);
    developerFishScroll.step(dt);
    if (shopTabTransition < 1) {
      shopTabTransition = Math.min(1, shopTabTransition + (dt > 0 ? dt / 0.18 : 1));
    }

    const waterBounds = activeTab === 'aquarium' ? getAquariumBounds() : null;
    const hourOfDay = waterBounds ? resolveHourOfDay() : null;
    const activeBonds = waterBounds ? state.getActiveBonds() : null;
    if (waterBounds) {
      aquariumLife.sync(state.aquarium, waterBounds);
      aquariumLife.update(dt, {
        hourOfDay,
        activeBonds,
        decor: renderer.getAquariumDecorAnchor(state.equippedDecorId, layout.width, layout.height, waterBounds),
      });
      drainAquariumEvents();
    }

    if (engine.phase === 'casting' && !hasSeenHint('fishing_cast_guide')) {
      markHintSeen('fishing_cast_guide');
    }
    if (lastObservedPhase !== 'reeling' && engine.phase === 'reeling') {
      reelGuideHeld = false;
      reelGuidePressDuration = 0;
      reelGuideHoldAccum = 0;
      reelGuideValidRelease = false;
      reelGuideInZoneAccum = 0;
    }
    if (engine.phase === 'reeling' && !hasSeenHint('fishing_reel_guide')) {
      if (reelGuideHeld && engine.isHolding) {
        reelGuidePressDuration += dt;
        reelGuideHoldAccum += dt;
      }
      if (reelGuideHoldAccum > 0 && engine.inZone) {
        reelGuideInZoneAccum += dt;
      }
      if (reelGuideHoldAccum >= 0.35 && reelGuideValidRelease && reelGuideInZoneAccum >= 0.35) {
        markHintSeen('fishing_reel_guide');
      }
    }
    if (lastObservedPhase === 'reeling' && engine.phase !== 'reeling') {
      reelGuideHeld = false;
      reelGuidePressDuration = 0;
      // GEM-23：仅当玩家实际完成有效收放控制或成功钓起（caught）才标记遛鱼教学完成；
      // 完全没操作或仅轻点一下导致脱钩，下一竿继续保留猫爪示范
      if (engine.phase === 'caught' && !hasSeenHint('fishing_reel_guide')) {
        markHintSeen('fishing_reel_guide');
      }
    }
    lastObservedPhase = engine.phase;

    if (activeTab === 'aquarium') {
      const inToyMode = aquariumLife.isToyMode();
      if (inToyMode && !hasSeenHint('aquarium_toy_guide')) {
        if (aquariumLife.getToyView()) {
          markHintSeen('aquarium_toy_guide');
          renderer.setAquariumToyGuide?.(false);
        } else {
          renderer.setAquariumToyGuide?.(true);
        }
      } else {
        renderer.setAquariumToyGuide?.(false);
      }
      if (!inToyMode && state.aquarium.length > 0 && !hasSeenHint('aquarium_pet') && !renderer.petGuideActive) {
        renderer.startAquariumPetHint();
      } else if ((inToyMode || state.aquarium.length === 0) && renderer.petGuideActive) {
        renderer.completeAquariumPetHint?.();
      }
    }

    const anyGuideModal = Boolean(
      dailyCheckInOpen ||
        achievementOpen ||
        helpTopic ||
        bookDetailSpeciesId ||
        basketModalOpen ||
        replaceMode ||
        pendingReleaseUid ||
        engine.phase === 'caught'
    );
    renderer.setFishingGuideState?.({
      showCastGuide: activeTab === 'fishing' && !anyGuideModal && !hasSeenHint('fishing_cast_guide') && engine.phase === 'idle',
      showReelGuide: activeTab === 'fishing' && !anyGuideModal && !hasSeenHint('fishing_reel_guide') && engine.phase === 'reeling',
      controlBarY: getFishingControlBarY(layout),
    });

    if (ctx) {
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      }
      if (activeTab === 'aquarium') {
        renderer.renderAquarium(state, dt, totalTime, { aquariumLife, hourOfDay, waterBounds, weatherId, activeBonds });
      } else {
        // GEM-22：垂钓页临时飘字统一由 HUD 层画在码头小猫下方开阔水面，避免与顶部回归条/快捷按钮打架
        const savedFeedbackTimer = engine.feedbackTimer;
        engine.feedbackTimer = 0;
        try {
          const fishingVisible = activeTab === 'fishing' && !isAppHidden;
          renderer.renderFishing(engine, state, dt, fishingVisible, weatherId,
            fishingVisible && !anyGuideModal && !adPending && !pendingFishingTab);
        } finally {
          engine.feedbackTimer = savedFeedbackTimer;
        }
      }
      const guideEvs = renderer.drainGuideEvents?.() || [];
      for (let i = 0; i < guideEvs.length; i++) {
        resolved.playSfx(guideEvs[i]);
      }
    }

    const canQueueNotice = activeTab === 'fishing' || (activeTab === 'aquarium' && !aquariumExpanded);
    if (achievementNotice && canQueueNotice) {
      achievementNoticeTimer -= dt;
      if (achievementNoticeTimer <= 0) achievementNotice = null;
    }
    if (!achievementNotice && canQueueNotice && state.achievementNotices.length && !achievementOpen &&
        !(engine.phase === 'caught' && engine.caughtResult) && !hitSnapshot?.modalActive) {
      achievementNotice = state.achievementNotices.shift();
      achievementNoticeTimer = 4.5;
    }

    // GEM-04 / GEM-16：小猫骨骼与互动事件音效
    drainKittyEvents();

    renderUiLayers(Boolean(ctx), weatherInfo);
    if (audioStartPending && !audioStartScheduled && !isAppHidden && !adPending && resolved.isAudioEnabled()) {
      audioStartScheduled = true;
      // rAF 中画完反馈后交还控制权，让首触画面先显示。
      setTimeout(() => {
        audioStartScheduled = false;
        if (isAppHidden || adPending || !resolved.isAudioEnabled()) return;
        audioStartPending = false;
        audioStarted = true;
        resolved.audioPort?.unlock?.();
      }, 0);
    }
    if (pendingFishingTab && !engine.autoFishingRetraction && !isAppHidden) {
      // 先画完浮漂收回的那一帧，再兑现已松手的 Tab 点击。
      const tab = pendingFishingTab;
      pendingFishingTab = null;
      tab.onClick();
      renderUiLayers(false, weatherInfo);
    }
  }

  function onShow() {
    isAppHidden = false;
    lastFrameMs = null;
    // 结算后台期间的生态缸收益、跨天刷新委托（只结算 onHide 之后的时段）
    state.resumeFromBackground();
    state.syncAquariumQuest();
    maybeNotifyReturnBonus();
    resolved.audioPort?.onShow?.();
    if (!inLifecycleHook && lifecycle && typeof lifecycle.onShow === 'function') {
      inLifecycleHook = true;
      try {
        lifecycle.onShow();
      } finally {
        inLifecycleHook = false;
      }
    }
  }

  function onHide() {
    isAppHidden = true;
    engine.updateFishingEvents(0, { online: false });
    pointerActive = false;
    pointerOwner = 'none';
    engine.resetAutoFishing?.();
    renderer.kitty?.cancelInteraction?.();
    drainKittyEvents();
    pressedId = null;
    activeHit = null;
    activeScroll?.endDrag();
    activeScroll = null;
    pendingScrollButton = null;
    engine.isHolding = false;
    aquariumLife.pointerCancel();
    renderer.setAquariumPointer(0, 0, false);
    state.suspend();
    resolved.audioPort?.onHide?.();
    if (!inLifecycleHook && lifecycle && typeof lifecycle.onHide === 'function') {
      inLifecycleHook = true;
      try {
        lifecycle.onHide();
      } finally {
        inLifecycleHook = false;
      }
    }
  }

  return {
    resize,
    pointerDown,
    pointerMove,
    pointerUp,
    frame,
    onShow,
    onHide,
    wheel,
    // 供单测与调试只读查询状态
    getState: () => state,
    getEngine: () => engine,
    getRenderer: () => renderer,
    getAquariumLife: () => aquariumLife,
    getPendingReleaseUid: () => pendingReleaseUid,
    getHelpTopic: () => helpTopic,
    getActiveTab: () => activeTab,
    isAquariumExpanded: () => aquariumExpanded,
    getLayout: () => layout,
    getHitSnapshot: () => hitSnapshot,
    getLifecycle: () => lifecycle,
  };
}
