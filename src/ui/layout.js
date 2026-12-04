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
    // GEM-22：临时飘字已移至独立水域中段（getFishingFeedbackRect），顶部快捷按钮纵坐标保持稳定不瞬移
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

/**
 * 计算垂钓页蓄力条与遛鱼张力槽的纵坐标（GEM-23）：
 * 默认位于 height * 0.78；当底部安全区抬高 hintY（如 320×640 抖音安全区）时自动上移，
 * 确保张力槽底部（cy + 24）始终在底部提示条（layout.hintY）上方留出至少 12px 间距，绝不互遮。
 * @param {UiLayout} layout
 * @returns {number}
 */
export function getFishingControlBarY(layout) {
  return Math.min(Math.round(layout.height * 0.78), layout.hintY - 36);
}

/**
 * 计算垂钓页临时飘字提示的独立矩形（GEM-22 / GEM-23）：
 * 默认落在底部提示条正上方（layout.hintY - 38）；当下方存在遛鱼读数（reeling）、首次遛鱼猫爪示范（showReelGuide）、
 * 蓄力条（charging）、成就达成横幅（hasAchievementNotice）或脱钩救鱼按钮（aboveRescueButton）时，
 * 自动让位到所有活动控件上方 8px；若与抛竿/等鱼落点水花区冲突，继续上移到水花上方 4px。
 * @param {UiLayout} layout
 * @param {number} [preferredW]
 * @param {{
 *   phase?: string,
 *   aboveRescueButton?: boolean,
 *   hasAchievementNotice?: boolean,
 *   showReelGuide?: boolean,
 *   avoidBobberY?: number | null,
 * }} [opts]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function getFishingFeedbackRect(layout, preferredW = 230, opts = {}) {
  const h = 32;
  const w = Math.min(layout.innerW, Math.max(160, Math.ceil(preferredW)));
  const x = layout.contentX + (layout.contentW - w) * 0.5;
  let ceilingY = layout.hintY - 6;
  const phase = opts && opts.phase;
  const controlBarY = getFishingControlBarY(layout);
  if (phase === 'reeling') {
    // 遛鱼控件画在 controlBarY，上方进度条到 cy - 30；首次遛鱼猫爪与置顶字牌到 cy - 102
    const reelTop = opts && opts.showReelGuide ? controlBarY - 106 : controlBarY - 30 - 8;
    ceilingY = Math.min(ceilingY, reelTop);
  } else if (phase === 'charging') {
    ceilingY = Math.min(ceilingY, controlBarY - 4 - 8);
  }
  if (opts && opts.hasAchievementNotice) {
    // 垂钓页成就横幅固定在 tabBarY - 82，高 40
    ceilingY = Math.min(ceilingY, layout.tabBarY - 82 - 8);
  }
  if (opts && opts.aboveRescueButton) {
    // 脱钩救鱼按钮在 hintY - 46，上方剩余次数文字到 hintY - 62
    ceilingY = Math.min(ceilingY, layout.hintY - 62 - 8);
  }
  let y = ceilingY - h;
  if (opts && Number.isFinite(opts.avoidBobberY)) {
    const splashHalf = 28;
    const bobberTop = opts.avoidBobberY - splashHalf;
    const bobberBottom = opts.avoidBobberY + splashHalf;
    if (y + h > bobberTop && y < bobberBottom) {
      y = Math.floor(bobberTop) - h - 4;
    }
  }
  return { x, y, w, h };
}

/**
 * 垂钓页左侧小猫立绘与木码头的右侧安全边界（GEM-22）：
 * 顶部状态条（挂机中 / 诱鱼香）落在右侧安全区，避免在窄屏组合状态下压到小猫脸和身体。
 * @param {UiLayout} layout
 * @returns {number}
 */
export function getFishingKittySafeRight(layout) {
  return Math.ceil(layout.width * 0.22 + 54);
}

/**
 * 统一排布垂钓页右上角快捷按钮组（GEM-22）：
 * 按列表顺序从右往左依次排列，依据实际宽度定位；若当前行剩余宽度不足则自动折到下一行（仍右对齐）。
 * 自动避开 avoidBands（如飘字反馈区），保证任何屏幕宽度和按钮组合下均不重叠。
 *
 * @param {Array<{ id: string, w: number, h?: number }>} items
 * @param {{
 *   left: number,
 *   right: number,
 *   startY: number,
 *   rowHeight?: number,
 *   gapX?: number,
 *   gapY?: number,
 *   avoidBands?: Array<{ top: number, bottom: number }>,
 * }} opts
 * @returns {{
 *   rects: Record<string, { x: number, y: number, w: number, h: number }>,
 *   rows: Array<{ y: number, h: number, leftX: number, rightX: number, ids: string[] }>,
 *   bottomY: number,
 * }}
 */
export function layoutRightActionButtons(items, opts) {
  const left = opts.left;
  const right = opts.right;
  const maxW = Math.max(0, right - left);
  const defaultH = opts.rowHeight || 30;
  const gapX = opts.gapX != null ? opts.gapX : 8;
  const gapY = opts.gapY != null ? opts.gapY : 8;
  const avoidBands = Array.isArray(opts.avoidBands) ? opts.avoidBands : [];

  /** @param {number} y @param {number} h */
  const skipAvoidBands = (y, h) => {
    let curY = y;
    let shifted = true;
    while (shifted) {
      shifted = false;
      for (let i = 0; i < avoidBands.length; i++) {
        const band = avoidBands[i];
        if (curY + h > band.top && curY < band.bottom) {
          curY = band.bottom + 2;
          shifted = true;
        }
      }
    }
    return curY;
  };

  /** @type {Record<string, { x: number, y: number, w: number, h: number }>} */
  const rects = {};
  /** @type {Array<{ y: number, h: number, leftX: number, rightX: number, ids: string[] }>} */
  const rows = [];

  if (!Array.isArray(items) || items.length === 0) {
    return { rects, rows, bottomY: opts.startY };
  }

  let rowY = skipAvoidBands(opts.startY, defaultH);
  let rowH = defaultH;
  let cursorRight = right;
  /** @type {{ y: number, h: number, leftX: number, rightX: number, ids: string[] } | null} */
  let currentRow = null;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const h = item.h || defaultH;
    const w = Math.max(0, Math.min(maxW, Math.ceil(item.w)));

    const candidateX = currentRow ? cursorRight - gapX - w : cursorRight - w;
    if (currentRow && candidateX < left) {
      rowY = skipAvoidBands(currentRow.y + currentRow.h + gapY, h);
      rowH = Math.max(defaultH, h);
      cursorRight = right;
      currentRow = null;
    }

    if (!currentRow) {
      rowY = skipAvoidBands(rowY, h);
      rowH = Math.max(defaultH, h);
      currentRow = { y: rowY, h: rowH, leftX: right, rightX: right, ids: [] };
      rows.push(currentRow);
    } else if (h > currentRow.h) {
      currentRow.h = h;
      rowH = h;
    }

    const x = currentRow.ids.length > 0 ? cursorRight - gapX - w : cursorRight - w;
    const clampedX = Math.max(left, x);
    const y = currentRow.y + (currentRow.h - h) * 0.5;
    rects[item.id] = { x: clampedX, y, w, h };
    currentRow.ids.push(item.id);
    currentRow.leftX = Math.min(currentRow.leftX, clampedX);
    cursorRight = clampedX;
  }

  const lastRow = rows[rows.length - 1];
  const bottomY = lastRow ? lastRow.y + lastRow.h : opts.startY;
  return { rects, rows, bottomY };
}
