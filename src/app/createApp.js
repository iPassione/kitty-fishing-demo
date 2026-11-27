// @ts-check
/**
 * 跨端统一应用入口（对齐 docs/PLAN_V1_DOUYIN.md 1.2 节 & M4-01）
 * 网页端（src/main.js）与抖音小游戏端（minigame/game.js）共用同一套核心逻辑、场景渲染与纯 Canvas UI。
 */
import { GameState } from '../core/gameState.js';
import { FishingEngine } from '../core/fishingEngine.js';
import { SceneRenderer } from '../render/sceneRenderer.js';
import { setImageFactory } from '../render/assetLoader.js';
import { defaultPlatform, isSfxEnabled, setSfxEnabled } from '../platform/adapter.js';
import { stripEmoji, pointInRect } from '../ui/canvasUtils.js';
import { computeLayout } from '../ui/layout.js';
import { ScrollView, TAP_MOVE_THRESHOLD } from '../ui/scrollView.js';
import { drawHudAndBars } from '../ui/hud.js';
import { drawAquariumBar } from '../ui/aquariumBar.js';
import { drawBookDrawer } from '../ui/bookDrawer.js';
import { drawShopDrawer } from '../ui/shopDrawer.js';
import { drawCatchModal } from '../ui/catchModal.js';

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

  return {
    corePlatform,
    audioPort,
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

  const rendererCanvas =
    canvas && typeof canvas.getContext === 'function'
      ? canvas
      : { width: canvas?.width || 390, height: canvas?.height || 680, getContext: () => ctx };
  const renderer = new SceneRenderer(/** @type {HTMLCanvasElement} */ (rendererCanvas));
  if (ctx) renderer.ctx = ctx;

  /** @type {'fishing'|'aquarium'|'book'|'shop'} */
  let activeTab = 'fishing';
  let aquariumExpanded = false;
  let totalTime = 0;
  /** @type {number | null} */
  let lastFrameMs = null;
  let lastWeatherId = '';
  let audioUnlocked = false;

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

  const actions = {
    onToggleMute: () => {
      const next = !resolved.isAudioEnabled();
      resolved.setAudioEnabled(next);
      if (next) {
        resolved.audioPort?.unlock?.();
        resolved.playSfx('coin');
      }
    },
    onCollectPurr: () => {
      const gained = state.collectPurr();
      if (gained > 0) {
        resolved.playSfx('coin');
        engine.showFeedback(`收获了 ${gained} 枚咕噜币！`);
      }
    },
    onSelectTab: (tab) => {
      if (tab !== 'fishing') engine.isHolding = false;
      activeTab = tab;
      if (tab === 'aquarium') state.syncAquariumQuest();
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
    onReleaseFish: (uid) => {
      const gained = state.releaseFromAquarium(uid);
      if (gained > 0) resolved.playSfx('coin');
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
    onBuyFishFood: () => {
      if (state.buyFishFood()) resolved.playSfx('coin');
    },
    onFeedAquarium: () => {
      if (state.feedAquarium()) resolved.playSfx('feed');
    },
    onClaimQuest: (id) => {
      if (state.claimQuest(id)) resolved.playSfx('coin');
    },
    onKeepTank: () => {
      if (!engine.caughtResult) return;
      if (state.addToAquarium(engine.caughtResult.species.id, engine.caughtResult.cm)) {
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

    let aquariumBar = null;
    if (activeTab === 'aquarium') {
      aquariumBar = drawAquariumBar(drawCtx, {
        state,
        layout,
        expanded: aquariumExpanded,
        scrollView: aquariumScroll,
        pressedId,
        paint,
        actions,
      });
    }

    let bookDrawer = null;
    let shopDrawer = null;
    if (activeTab === 'book') {
      bookDrawer = drawBookDrawer(drawCtx, {
        state,
        layout,
        scrollView: bookScroll,
        totalTime,
        paint,
      });
    } else if (activeTab === 'shop') {
      shopDrawer = drawShopDrawer(drawCtx, {
        state,
        layout,
        scrollView: shopScroll,
        pressedId,
        paint,
        actions,
      });
    }

    const hudRes = drawHudAndBars(drawCtx, {
      state,
      engine,
      layout,
      activeTab,
      audioEnabled: resolved.isAudioEnabled(),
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

    const hudHits = hudRes.hitTargets.filter((t) => t.id.startsWith('hud:'));
    const tabHits = hudRes.hitTargets.filter((t) => t.id.startsWith('tab:'));
    const subBarHits = hudRes.hitTargets.filter((t) => t.id.startsWith('fishing:'));

    hitSnapshot = {
      modalActive: modalRes.active,
      modal: modalRes.hitTargets,
      hud: hudHits,
      tabs: tabHits,
      subBar: subBarHits,
      drawerRect: activeTab === 'book' ? bookDrawer?.drawerRect : activeTab === 'shop' ? shopDrawer?.drawerRect : null,
      bookViewportRect: bookDrawer?.viewportRect || null,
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
    const modalShouldBeActive = engine.phase === 'caught' && Boolean(engine.caughtResult);
    if (!hitSnapshot || hitSnapshot.modalActive !== modalShouldBeActive) {
      renderUiLayers(false);
    }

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

      // 6. 生态缸主画布：戳喵鱼
      pointerOwner = 'canvas';
      if (renderer.pokeAquarium(x, y)) {
        resolved.playSfx('meow');
      }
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

    if (engine.feedbackText) {
      engine.feedbackText = stripEmoji(engine.feedbackText);
    }

    const weatherId = state.getCurrentWeather().id;
    if (weatherId !== lastWeatherId) {
      lastWeatherId = weatherId;
      resolved.audioPort?.setBgm?.(weatherId);
    }

    bookScroll.step(dt);
    shopScroll.step(dt);
    aquariumScroll.step(dt);

    if (ctx) {
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      }
      if (activeTab === 'aquarium') {
        renderer.renderAquarium(state, dt, totalTime);
      } else {
        renderer.renderFishing(engine, state, dt);
      }
    }

    renderUiLayers(Boolean(ctx));
  }

  function onShow() {
    lastFrameMs = null;
    state.syncAquariumQuest();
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
    state.save();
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
    getActiveTab: () => activeTab,
    isAquariumExpanded: () => aquariumExpanded,
    getLayout: () => layout,
    getHitSnapshot: () => hitSnapshot,
    getLifecycle: () => lifecycle,
  };
}
