// @ts-check
/**
 * 跨端统一应用入口（对齐 docs/PLAN_V1_DOUYIN.md 1.2 节 & M4-01）
 * 网页端（src/main.js）与抖音小游戏端（minigame/game.js）共用同一套核心逻辑、场景渲染与纯 Canvas UI。
 */
import { AQUARIUM_AFFECTION, RETURN_BONUS, getSpeciesById } from '../core/catfishData.js';
import { createAquariumLife } from '../core/aquariumLife.js';
import { GameState } from '../core/gameState.js';
import { FishingEngine } from '../core/fishingEngine.js';
import { createOffscreenCanvas } from '../render/catfishDraw.js';
import { SceneRenderer, computeAquariumWaterBounds } from '../render/sceneRenderer.js';
import { setImageFactory } from '../render/assetLoader.js';
import { defaultPlatform, isSfxEnabled, setSfxEnabled } from '../platform/adapter.js';
import { hasKeyboardInput, requestFishNameInput, shareAquariumPhoto } from '../platform/aquariumPlatform.js';
import { stripEmoji, pointInRect } from '../ui/canvasUtils.js';
import { computeLayout, computeTopBannerLayout } from '../ui/layout.js';
import { ScrollView, TAP_MOVE_THRESHOLD } from '../ui/scrollView.js';
import { drawHudAndBars } from '../ui/hud.js';
import { drawAquariumBar, drawReleaseConfirmModal } from '../ui/aquariumBar.js';
import { drawBookDrawer } from '../ui/bookDrawer.js';
import { drawShopDrawer } from '../ui/shopDrawer.js';
import { drawCatchModal } from '../ui/catchModal.js';
import { drawHelpModal } from '../ui/helpModal.js';
import { drawAdOffers } from '../ui/adOffers.js';
import { UNAVAILABLE_ADS, createDevAdPort, normalizeAdPort, normalizePaymentPort } from '../platform/adPort.js';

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
 * }} [options]
 */
export function createApp(options = {}) {
  const canvas = options.canvas || null;
  const ctx = options.ctx || (canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null);
  const resolved = resolvePlatform(options.platform, options.audio);
  const lifecycle = options.lifecycle || null;
  let inLifecycleHook = false;

  if (typeof options.platform?.createImage === 'function') {
    setImageFactory(() => options.platform.createImage());
  }

  const state = new GameState(resolved.corePlatform);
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
  /** GEM-08 说明弹窗主题（亲密度 / 双货币 / 图鉴收藏星） @type {'affection'|'currency'|'collection_stars'|null} */
  let helpTopic = null;
  /** GEM-08 一次性提示会话兜底（GPT-08 合并后优先走 state.hasSeenHint / state.markHintSeen） */
  const sessionSeenHints = new Set();
  const hasSeenHint = (id) =>
    typeof state.hasSeenHint === 'function' ? Boolean(state.hasSeenHint(id)) : sessionSeenHints.has(id);
  const markHintSeen = (id) => {
    sessionSeenHints.add(id);
    if (typeof state.markHintSeen === 'function') state.markHintSeen(id);
  };
  /** GEM-13：当离线结算触发回归加成（+35%）时提示一次“欢迎回来！离线收益多给 35%” */
  let lastNotifiedOfflineReturn = 0;
  function maybeNotifyReturnBonus() {
    const bonus = Math.floor(Number(state.offlineReturnBonus) || 0);
    if (bonus > 0 && bonus !== lastNotifiedOfflineReturn) {
      lastNotifiedOfflineReturn = bonus;
      const pct = Math.round((RETURN_BONUS?.offlineBonus ?? 0.35) * 100);
      engine.showFeedback(`欢迎回来！离线收益多给 ${pct}%`);
    } else if (bonus === 0) {
      lastNotifiedOfflineReturn = 0;
    }
  }
  maybeNotifyReturnBonus();
  let totalTime = 0;
  /** @type {number | null} */
  let lastFrameMs = null;
  let lastWeatherId = '';
  let audioUnlocked = false;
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
  const shopScroll = new ScrollView();
  const aquariumScroll = new ScrollView();

  // 指针交互状态
  let pointerActive = false;
  /** @type {'none'|'modal'|'ui'|'scroll'|'canvas'} */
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
        const added = state.addAffection(ev.uid, 'pet');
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
        resolved.audioPort?.unlock?.();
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
      if (tab !== 'fishing') engine.isHolding = false;
      activeTab = tab;
      if (tab === 'aquarium') {
        state.syncAquariumQuest();
        if (!hasSeenHint('aquarium_pet')) {
          markHintSeen('aquarium_pet');
          renderer.startAquariumPetHint();
        }
      }
    },
    onOpenHelp: (topic) => {
      helpTopic = topic;
    },
    onToggleToyMode: () => {
      const next = !aquariumLife.isToyMode();
      aquariumLife.setToyMode(next);
      resolved.playSfx('equip');
      engine.showFeedback(next ? '逗猫棒已拿出：长按并拖动挥动羽毛逗鱼~' : '已收起逗猫棒');
    },
    onOpenShopFromLoadout: () => {
      engine.isHolding = false;
      activeTab = 'shop';
      shopScroll.offset = 0;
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
      if (state.upgradeRod()) resolved.playSfx('catch');
    },
    onSwitchBiome: (id) => {
      if (state.switchBiome(id)) resolved.playSfx('splash');
    },
    onUnlockBiome: (id) => {
      if (state.unlockBiomeWithShells(id)) resolved.playSfx('catch');
    },
    onBuyBait: (id) => {
      if (state.buyBait(id)) resolved.playSfx('coin');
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
    onBuyScarf: (id) => {
      if (state.buyOrEquipScarf(id)) resolved.playSfx('equip');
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
    onReleaseShells: () => {
      if (!engine.caughtResult) return;
      const { food } = state.releaseCatchWithFood(engine.caughtResult);
      resolved.playSfx('coin');
      engine.dismissResult();
      if (food > 0) engine.showFeedback(`温柔放生，返还 ${food} 份猫猫鱼粮`);
    },
  };

  /**
   * 渲染或 dry-run 计算当前帧全部 UI 与交互热区
   * @param {boolean} paint
   */
  function renderUiLayers(paint) {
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
        totalTime,
        pressedId,
        paint,
        actions,
      });
    } else if (activeTab === 'shop') {
      shopDrawer = drawShopDrawer(drawCtx, {
        state,
        layout: drawerLayout,
        scrollView: shopScroll,
        pressedId,
        paint,
        actions,
        adsAvailable: !adPending && resolved.ads.isAvailable('any'),
      });
    }

    const hudRes = drawHudAndBars(drawCtx, {
      state,
      engine,
      layout,
      activeTab,
      audioEnabled: resolved.isAudioEnabled(),
      toyMode: aquariumLife.isToyMode(),
      topSlots,
      totalTime,
      pressedId,
      paint,
      actions,
    });

    const modalRes = drawCatchModal(drawCtx, {
      state,
      engine,
      layout,
      totalTime,
      pressedId,
      paint,
      actions,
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
      layout,
      pressedId,
      paint,
      onClose: () => {
        helpTopic = null;
      },
    });

    const adRes = drawAdOffers(drawCtx, {
      state,
      engine,
      layout,
      topSlots,
      activeTab,
      adsAvailable: resolved.ads.isAvailable('any'),
      adPending,
      pressedId,
      paint,
      actions,
    });

    const hudHits = [...adRes.hitTargets, ...hudRes.hitTargets.filter((t) => t.id.startsWith('hud:'))];
    const tabHits = hudRes.hitTargets.filter((t) => t.id.startsWith('tab:'));
    const subBarHits = hudRes.hitTargets.filter((t) => t.id.startsWith('fishing:'));
    const activeModalHits = modalRes.active
      ? modalRes.hitTargets
      : releaseModalRes.active
        ? releaseModalRes.hitTargets
        : helpModalRes.active
          ? helpModalRes.hitTargets
          : [];

    hitSnapshot = {
      modalActive: modalRes.active || releaseModalRes.active || helpModalRes.active,
      modal: activeModalHits,
      hud: hudHits,
      tabs: tabHits,
      subBar: subBarHits,
      drawerRect: activeTab === 'book' ? bookDrawer?.drawerRect : activeTab === 'shop' ? shopDrawer?.drawerRect : null,
      returnTagRect: hudRes.returnTagRect || null,
      bookViewportRect: bookDrawer?.viewportRect || null,
      book: bookDrawer?.hitTargets || [],
      shopViewportRect: shopDrawer?.viewportRect || null,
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
    renderUiLayers(false);
  }

  // 初始化尺寸与热区快照（options.dpr 为空时允许从 platform.getSystemInfo() 读取）
  resize(layout.width, layout.height, options.dpr);

  /** @param {number} x @param {number} y */
  function pointerDown(x, y) {
    if (!audioUnlocked) {
      audioUnlocked = true;
      resolved.audioPort?.unlock?.();
    }
    const modalShouldBeActive =
      (engine.phase === 'caught' && Boolean(engine.caughtResult)) || Boolean(pendingReleaseUid) || Boolean(helpTopic);
    if (!hitSnapshot || hitSnapshot.modalActive !== modalShouldBeActive) {
      renderUiLayers(false);
    }

    if (adPending) return; // 广告播放中不响应点击
    pointerActive = true;
    pressedId = null;
    activeHit = null;
    activeScroll = null;
    pendingScrollButton = null;

    // 1. 钓起结算弹窗拦截全屏一切底层点击
    if (hitSnapshot.modalActive) {
      pointerOwner = 'modal';
      const hit = hitSnapshot.modal.find((t) => pointInRect(x, y, t.rect));
      if (hit) pressedId = hit.id;
      return;
    }

    // 2. 顶部 HUD
    const hudHit = hitSnapshot.hud.find((t) => pointInRect(x, y, t.rect));
    if (hudHit) {
      pointerOwner = 'ui';
      activeHit = hudHit;
      pressedId = hudHit.id;
      return;
    }

    // 3. 底部 Tab 栏
    const tabHit = hitSnapshot.tabs.find((t) => pointInRect(x, y, t.rect));
    if (tabHit) {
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
          const bookHit = hitSnapshot.book.find((t) => pointInRect(x, y, t.rect));
          if (bookHit) {
            pointerOwner = 'ui';
            activeHit = bookHit;
            pressedId = bookHit.id;
            return;
          }
        }
        const vp = activeTab === 'book' ? hitSnapshot.bookViewportRect : hitSnapshot.shopViewportRect;
        if (pointInRect(x, y, vp)) {
          pointerOwner = 'scroll';
          activeScroll = activeTab === 'book' ? bookScroll : shopScroll;
          activeScroll.beginDrag(y, resolved.corePlatform.now());
          if (activeTab === 'shop') {
            const btnHit = hitSnapshot.shop.find((t) => pointInRect(x, y, t.rect));
            if (btnHit) {
              pendingScrollButton = btnHit;
              pressedId = btnHit.id;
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
        pointerOwner = 'ui';
        activeHit = subHit;
        pressedId = subHit.id;
        return;
      }

      // 6. 垂钓主画布
      pointerOwner = 'canvas';
      if (engine.phase === 'escaped') {
        engine.dismissResult();
      } else {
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
      activeScroll.moveDrag(y, resolved.corePlatform.now());
      if (activeScroll.dragDist > TAP_MOVE_THRESHOLD) {
        pressedId = null;
        pendingScrollButton = null;
      } else if (pendingScrollButton && !pointInRect(x, y, pendingScrollButton.rect)) {
        pressedId = null;
      }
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

    if (pointerOwner === 'modal') {
      if (pressedId) {
        const hit = hitSnapshot?.modal.find((t) => t.id === pressedId);
        if (hit && pointInRect(x, y, hit.rect)) {
          hit.onClick();
        }
      }
    } else if (pointerOwner === 'ui' && activeHit) {
      if (pointInRect(x, y, activeHit.rect)) {
        activeHit.onClick();
      }
    } else if (pointerOwner === 'scroll' && activeScroll) {
      const { wasTap } = activeScroll.endDrag();
      if (wasTap && pendingScrollButton && pointInRect(x, y, pendingScrollButton.rect)) {
        pendingScrollButton.onClick();
      }
    } else if (pointerOwner === 'canvas' && activeTab === 'fishing') {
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
    if (hitSnapshot?.modalActive) return;
    if (activeTab === 'book') {
      bookScroll.wheel(deltaY);
      renderUiLayers(false);
    } else if (activeTab === 'shop') {
      shopScroll.wheel(deltaY);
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
    if (typeof nowMs === 'number' && Number.isFinite(nowMs)) {
      if (lastFrameMs !== null) {
        dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      }
      lastFrameMs = nowMs;
    }
    totalTime += dt;

    state.tickPassivePurr(dt);
    const bob = renderer.getBobberCoords(engine);
    engine.update(dt, bob.x, bob.y);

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
        resolved.playSfx('perfect_hook');
      } else if (ev.type === 'struggle_warn') {
        resolved.playSfx('struggle_warn');
      } else if (ev.type === 'catch') {
        const sp = engine.caughtResult?.species || (ev.speciesId ? getSpeciesById(ev.speciesId) : null);
        const rarity = sp?.rarity;
        if (rarity === 'mythic') resolved.playSfx('catch_mythic');
        else if (rarity === 'legendary') resolved.playSfx('catch_legendary');
        if (ev.golden || engine.caughtResult?.golden) resolved.playSfx('golden_shimmer');
      } else if (ev.type === 'escape') {
        resolved.playSfx('kitty_sad');
      }
    }

    if (engine.feedbackText) {
      engine.feedbackText = stripEmoji(engine.feedbackText);
    }

    // GEM-08：首次获得鱼粮时弹出一次性区分提示（“撒鱼粮” vs “喂大”）
    if (state.fishFood > 0 && !hasSeenHint('fish_food_diff')) {
      markHintSeen('fish_food_diff');
      if (activeTab === 'aquarium') {
        renderer.startAquariumFoodHint();
      } else {
        engine.showFeedback('提示：「撒鱼粮」让整缸产出 +35%，「喂大」只让单条鱼长大');
      }
    }

    const weatherId = state.getCurrentWeather().id;
    if (weatherId !== lastWeatherId) {
      lastWeatherId = weatherId;
      resolved.audioPort?.setBgm?.(weatherId);
    }

    bookScroll.step(dt);
    shopScroll.step(dt);
    aquariumScroll.step(dt);

    const hourOfDay = resolveHourOfDay();
    const waterBounds = activeTab === 'aquarium' ? getAquariumBounds() : null;
    if (activeTab === 'aquarium' && waterBounds) {
      aquariumLife.sync(state.aquarium, waterBounds);
      aquariumLife.update(dt, {
        hourOfDay,
        activeBonds: state.getActiveBonds(),
        decor: renderer.getAquariumDecorAnchor(state.equippedDecorId, layout.width, layout.height, waterBounds),
      });
      drainAquariumEvents();
    }

    if (ctx) {
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      }
      if (activeTab === 'aquarium') {
        renderer.renderAquarium(state, dt, totalTime, { aquariumLife, hourOfDay, waterBounds });
      } else {
        renderer.renderFishing(engine, state, dt);
      }
    }

    // GEM-04：小猫骨骼事件音效（blink/ear_flick 静默；yawn/cheer/sad 播放对应音效）
    if (renderer.kitty && typeof renderer.kitty.drainEvents === 'function') {
      const kittyEvents = renderer.kitty.drainEvents();
      for (const ev of kittyEvents) {
        if (ev === 'yawn') resolved.playSfx('kitty_yawn');
        else if (ev === 'cheer') resolved.playSfx('kitty_cheer');
        else if (ev === 'sad') resolved.playSfx('kitty_sad');
      }
    }

    renderUiLayers(Boolean(ctx));
  }

  function onShow() {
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
    pointerActive = false;
    pointerOwner = 'none';
    pressedId = null;
    activeHit = null;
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
