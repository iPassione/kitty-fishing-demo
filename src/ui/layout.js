// @ts-check
/**
 * 竖屏自适应与安全区几何计算（严格对齐 docs/UI_SPEC.md 第 4 节）
 * 支持：网页端（menuButton=null）与抖音小游戏端（safeArea + menuButton 右上角胶囊避让）。
 */

/**
 * @typedef {{ top: number, left: number, right: number, bottom: number, width: number, height: number }} MenuButtonRect
 * @typedef {{
 *   width: number,
 *   height: number,
 *   contentX: number,
 *   contentW: number,
 *   padX: number,
 *   innerX: number,
 *   innerW: number,
 *   safeTop: number,
 *   safeBottom: number,
 *   menuButton: MenuButtonRect | null,
 *   hudTopY: number,
 *   hudRowH: number,
 *   subBarY: number,
 *   subBarH: number,
 *   tabBarH: number,
 *   tabBottom: number,
 *   tabBarY: number,
 *   drawerTop: number,
 *   drawerBottom: number,
 *   drawerRect: { x: number, y: number, w: number, h: number },
 *   hintY: number,
 *   hintH: number,
 * }} UiLayout
 */

/**
 * 归一化安全区与胶囊输入，兼容多种调用方格式
 * @param {{
 *   width?: number,
 *   height?: number,
 *   safeArea?: { top?: number, bottom?: number, bottomInset?: number, height?: number } | null,
 *   menuButton?: MenuButtonRect | null,
 *   systemInfo?: { width?: number, height?: number, safeTop?: number, safeBottom?: number, menuButton?: MenuButtonRect | null } | null,
 * }} input
 * @returns {UiLayout}
 */
export function computeLayout(input) {
  const sys = input.systemInfo || null;
  const width = Math.max(240, Number(input.width ?? sys?.width) || 390);
  const height = Math.max(420, Number(input.height ?? sys?.height) || 680);

  const sa = input.safeArea || null;
  let safeTop = 0;
  let safeBottom = 0;

  if (sa && typeof sa.top === 'number' && Number.isFinite(sa.top)) {
    safeTop = Math.max(0, sa.top);
  } else if (sys && typeof sys.safeTop === 'number' && Number.isFinite(sys.safeTop)) {
    safeTop = Math.max(0, sys.safeTop);
  }

  if (sa && typeof sa.bottomInset === 'number' && Number.isFinite(sa.bottomInset)) {
    safeBottom = Math.max(0, sa.bottomInset);
  } else if (
    sa &&
    typeof sa.top === 'number' &&
    typeof sa.height === 'number' &&
    Number.isFinite(sa.height)
  ) {
    safeBottom = Math.max(0, height - (sa.top + sa.height));
  } else if (sa && typeof sa.bottom === 'number' && Number.isFinite(sa.bottom)) {
    // 兼容两种常见口径：大于半屏高时视为屏幕底坐标（tt/wx），否则视为底部留白 inset
    safeBottom = sa.bottom > height * 0.5 ? Math.max(0, height - sa.bottom) : Math.max(0, sa.bottom);
  } else if (sys && typeof sys.safeBottom === 'number' && Number.isFinite(sys.safeBottom)) {
    safeBottom = Math.max(0, sys.safeBottom);
  }

  const rawMenu = input.menuButton !== undefined ? input.menuButton : sys?.menuButton ?? null;
  /** @type {MenuButtonRect | null} */
  let menuButton = null;
  if (rawMenu && Number.isFinite(rawMenu.top) && Number.isFinite(rawMenu.left)) {
    const mbW = Number.isFinite(rawMenu.width) ? Math.max(0, rawMenu.width) : Math.max(0, (rawMenu.right || 0) - rawMenu.left);
    const mbH = Number.isFinite(rawMenu.height) ? Math.max(0, rawMenu.height) : Math.max(0, (rawMenu.bottom || 0) - rawMenu.top);
    const mbR = Number.isFinite(rawMenu.right) ? rawMenu.right : rawMenu.left + mbW;
    const mbB = Number.isFinite(rawMenu.bottom) ? rawMenu.bottom : rawMenu.top + mbH;
    menuButton = {
      top: rawMenu.top,
      left: rawMenu.left,
      right: mbR,
      bottom: mbB,
      width: mbW,
      height: mbH,
    };
  }

  const contentW = Math.min(width, 430);
  const contentX = (width - contentW) * 0.5;
  const padX = 12;
  const innerX = contentX + padX;
  const innerW = Math.max(120, contentW - padX * 2);

  const hudTopY = menuButton ? Math.max(4, menuButton.top) : safeTop + 12;
  const hudRowH = menuButton ? Math.max(32, menuButton.height) : 34;
  const subBarY = hudTopY + hudRowH + 8;
  const subBarH = 28;

  const tabBarH = 54;
  const tabBottom = Math.max(12, safeBottom + 6);
  const tabBarY = height - tabBottom - tabBarH;

  const drawerTop = hudTopY + hudRowH + 10;
  const drawerBottom = tabBarY - 10;
  const drawerRect = {
    x: innerX,
    y: drawerTop,
    w: innerW,
    h: Math.max(120, drawerBottom - drawerTop),
  };

  const hintH = 32;
  const hintY = tabBarY - 10 - hintH;

  return {
    width,
    height,
    contentX,
    contentW,
    padX,
    innerX,
    innerW,
    safeTop,
    safeBottom,
    menuButton,
    hudTopY,
    hudRowH,
    subBarY,
    subBarH,
    tabBarH,
    tabBottom,
    tabBarY,
    drawerTop,
    drawerBottom,
    drawerRect,
    hintY,
    hintH,
  };
}

/**
 * 统一管理顶部横排浮层槽位（GEM-11 / GEM-13）：
 * 离线回归明细横幅、离线翻倍广告按钮、生态缸右上按钮与抽屉顶边均由这里按优先级排开，绝不重叠。
 * @param {UiLayout} layout
 * @param {{
 *   activeTab?: string,
 *   hasOfflineReturnBonus?: boolean,
 *   hasFeedback?: boolean,
 * }} [opts]
 */
export function computeTopBannerLayout(layout, opts = {}) {
  const activeTab = opts.activeTab || 'fishing';
  const hasOfflineReturnBonus = Boolean(opts.hasOfflineReturnBonus);
  const hasFeedback = Boolean(opts.hasFeedback);
  const menuBottom = layout.menuButton ? layout.menuButton.bottom : 0;
  const belowHudY = Math.max(layout.hudTopY + layout.hudRowH + 8, menuBottom > 0 ? menuBottom + 8 : 0);
  const returnTagH = 26;
  const offlineAdH = 30;
  const aqActionSize = 34;

  /** @type {{ x: number, y: number, maxW: number, h: number } | null} */
  let returnTagSlot = null;
  let offlineAdY = layout.subBarY + layout.subBarH + 8;
  let drawerTop = layout.drawerTop;

  if (activeTab === 'fishing') {
    let cursorY = layout.subBarY + layout.subBarH + 8;
    if (hasOfflineReturnBonus) {
      returnTagSlot = {
        x: layout.innerX,
        y: cursorY,
        maxW: layout.innerW,
        h: returnTagH,
      };
      cursorY += returnTagH + 6;
    }
    // GEM-13：当回来飘字提示正在显示时（sceneRenderer 画在 h * 0.2，高 34），广告按钮自动避开提示区
    if (hasFeedback) {
      const feedbackTop = Math.floor(layout.height * 0.2);
      const feedbackBottom = feedbackTop + 34;
      if (cursorY + offlineAdH > feedbackTop - 4 && cursorY < feedbackBottom + 6) {
        cursorY = feedbackBottom + 8;
      }
    }
    offlineAdY = cursorY;
  } else if (activeTab === 'aquarium') {
    if (hasOfflineReturnBonus) {
      returnTagSlot = {
        x: layout.innerX,
        y: belowHudY + Math.round((aqActionSize - returnTagH) * 0.5),
        maxW: Math.max(120, layout.innerW - 86),
        h: returnTagH,
      };
    }
  } else if (hasOfflineReturnBonus) {
    returnTagSlot = {
      x: layout.innerX,
      y: belowHudY,
      maxW: layout.innerW,
      h: returnTagH,
    };
    drawerTop = belowHudY + returnTagH + 8;
  }

  const drawerRect = {
    x: layout.innerX,
    y: drawerTop,
    w: layout.innerW,
    h: Math.max(120, layout.drawerBottom - drawerTop),
  };

  return {
    returnTagSlot,
    offlineAdY,
    offlineAdH,
    drawerTop,
    drawerRect,
    aquariumActionY: belowHudY,
  };
}
