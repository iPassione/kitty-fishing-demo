// @ts-check
/**
 * 顶部 HUD（货币/静音/待领咕噜币）、次级垂钓信息条、垂钓提示条、底部 4 Tab 导航栏
 * 严格遵循 docs/UI_SPEC.md 第 4.2 & 5 节的胶囊避让与零 Emoji 约束。
 */
import { THEME, font } from './theme.js';
import { AUTO_FISHING, LEGENDARY_INCENSE } from '../core/catfishData.js';
import { computeTopBannerLayout } from './layout.js';
import {
  drawStickerRect,
  expandHitRect,
  fitText,
  fmtCountdown,
  fmtNum,
  measureTextWidth,
} from './canvasUtils.js';
import { drawUiIcon } from './icons.js';
import { drawCheckInCalendarIcon } from './dailyCheckInModal.js';
import { drawButton } from './widgets.js';

/** @typedef {'fishing'|'aquarium'|'book'|'shop'} TabId */

const TABS = /** @type {const} */ ([
  { id: 'fishing', label: '垂钓', icon: 'tab_fishing' },
  { id: 'aquarium', label: '生态缸', icon: 'tab_aquarium' },
  { id: 'book', label: '图鉴', icon: 'tab_book' },
  { id: 'shop', label: '工坊', icon: 'tab_shop' },
]);

/** @type {Record<string, string>} */
const PHASE_HINTS = {
  idle: '按住画面蓄力 · 甩出毛线球',
  charging: '松手抛竿！（完美区稀有概率 UP）',
  casting: '毛线球飞出去了~',
  waiting: '嘘…等贪玩的喵鱼过来试探',
  biting: '快点击屏幕提竿！',
  reeling: '按住收线 / 松手放线 · 保持在绿区内',
  caught: '太棒啦！哄起一只猫猫鱼！',
  escaped: '点击屏幕重新甩竿',
};

/**
 * 绘制顶部货币胶囊
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} h
 * @param {string} iconId
 * @param {string} text
 * @param {number} padX
 * @param {boolean} paint
 */
function drawCurrencyPill(ctx, x, y, h, iconId, text, padX, paint) {
  ctx.font = font(13, 700);
  const iconSize = 18;
  const gap = 4;
  const tw = measureTextWidth(ctx, text, 13);
  const w = Math.ceil(padX * 2 + iconSize + gap + tw);

  if (paint) {
    const oy = drawStickerRect(ctx, {
      x,
      y,
      w,
      h,
      r: h * 0.5,
      fill: THEME.paperAlpha,
      stroke: THEME.ink,
      lineWidth: 2,
      shadowOffset: 2,
    });
    const cy = oy + h * 0.5;
    drawUiIcon(ctx, iconId, x + padX + iconSize * 0.5, cy, iconSize);
    ctx.font = font(13, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX + iconSize + gap, cy + THEME.textYOffset);
  }
  return w;
}

/**
 * 计算并可选绘制 HUD 与底部 Tab 栏
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js').GameState,
 *   engine: import('../core/fishingEngine.js').FishingEngine,
 *   layout: import('./layout.js').UiLayout,
 *   activeTab: TabId,
 *   audioEnabled: boolean,
 *   legendaryAdAvailable?: boolean,
 *   toyMode?: boolean,
 *   topSlots?: ReturnType<typeof computeTopBannerLayout>,
 *   totalTime: number,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onToggleMute: () => void,
 *     onCollectPurr: () => void,
 *     onSelectTab: (tab: TabId) => void,
 *     onOpenShopFromLoadout: () => void,
 *     onTapWeather?: (info: any) => void,
 *     onAdOffer?: (kind: 'legendary_boost') => void,
 *     onTakeAquariumPhoto?: () => void,
 *     onToggleToyMode?: () => void,
 *     onOpenHelp?: (topic: 'currency' | 'affection' | 'collection_stars') => void,
 *   }
 * }} opts
 */
export function drawHudAndBars(ctx, opts) {
  const {
    state,
    engine,
    layout,
    activeTab,
    audioEnabled,
    toyMode = false,
    topSlots,
    totalTime,
    pressedId,
    paint = true,
    actions,
  } = opts;

  const offlineBonus = Math.floor(Number(state.offlineReturnBonus) || 0);
  const offlineTotal = Math.floor(Number(state.offlineEarned) || 0);
  const hasOfflineReturnBonus = offlineTotal > 0 && offlineBonus > 0;
  const slots = topSlots || computeTopBannerLayout(layout, { activeTab, hasOfflineReturnBonus });

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];

  const menuBtn = layout.menuButton;
  const row1H = 32;
  const row1Y = layout.hudTopY + (layout.hudRowH - row1H) * 0.5;

  // 右侧静音按钮：抖音端严格避让 menuButton.left - 8 禁区
  const muteRight = menuBtn
    ? Math.min(layout.innerX + layout.innerW, menuBtn.left - 8)
    : layout.innerX + layout.innerW;
  const muteRect = { x: muteRight - 32, y: row1Y, w: 32, h: row1H };
  const muteClamp = {
    x: 0,
    y: 0,
    w: menuBtn ? Math.max(0, menuBtn.left - 8) : layout.width,
    h: layout.height,
  };
  const muteHit = expandHitRect(muteRect, 40, muteClamp);

  if (paint) {
    const oy = drawStickerRect(ctx, {
      x: muteRect.x,
      y: muteRect.y,
      w: muteRect.w,
      h: muteRect.h,
      r: 16,
      fill: THEME.paperAlpha,
      stroke: THEME.ink,
      lineWidth: 2,
      shadowOffset: 2,
      pressed: pressedId === 'hud:mute',
    });
    drawUiIcon(
      ctx,
      audioEnabled ? 'sound_on' : 'sound_off',
      muteRect.x + muteRect.w * 0.5,
      oy + muteRect.h * 0.5,
      18
    );
  }
  hitTargets.push({
    id: 'hud:mute',
    rect: muteHit,
    visualRect: muteRect,
    onClick: actions.onToggleMute,
  });

  // 待领咕噜币胶囊
  const pending = Math.floor(state.pendingPurr);
  const showCollectOnDouyin = activeTab === 'fishing' || activeTab === 'aquarium';
  const showCollect = pending > 0 && (!menuBtn || showCollectOnDouyin);
  let collectWebLeft = muteRect.x;

  if (showCollect) {
    const isOffline = state.offlineEarned > 0;
    const label = isOffline ? `离线 +${fmtNum(pending)}` : `领 +${fmtNum(pending)}`;
    const iconId = isOffline ? 'sparkle' : 'icon_purr';
    const iconSize = 16;
    const cPadX = 10;
    ctx.font = font(12, 700);
    const cW = Math.ceil(cPadX * 2 + iconSize + 4 + measureTextWidth(ctx, label, 12));
    const cH = menuBtn ? 30 : 32;

    let cx;
    let cy;
    if (!menuBtn) {
      cx = muteRect.x - 6 - cW;
      cy = row1Y;
      collectWebLeft = cx;
    } else if (activeTab === 'fishing') {
      cx = layout.innerX + layout.innerW - cW;
      cy = layout.subBarY + layout.subBarH + 8;
    } else {
      cx = layout.innerX;
      cy = layout.hudTopY + layout.hudRowH + 8;
    }

    const cRect = { x: cx, y: cy, w: cW, h: cH };
    // 网页端在第一行需避让胶囊禁区；抖音端已下移到第二行，仅需避开胶囊下缘以上区域
    const cClamp = !menuBtn
      ? muteClamp
      : {
          x: 0,
          y: menuBtn.bottom + 2,
          w: layout.width,
          h: Math.max(0, layout.height - (menuBtn.bottom + 2)),
        };
    const cHit = expandHitRect(cRect, 40, cClamp);

    if (paint) {
      // 轻柔呼吸缩放（纯视觉缩放，不改变点击热区）
      const pulse = 1 + 0.032 * (0.5 + 0.5 * Math.sin((totalTime * Math.PI * 2) / 1.6));
      const midX = cRect.x + cRect.w * 0.5;
      const midY = cRect.y + cRect.h * 0.5;
      ctx.save();
      ctx.translate(midX, midY);
      ctx.scale(pulse, pulse);
      ctx.translate(-midX, -midY);

      const oy = drawStickerRect(ctx, {
        x: cRect.x,
        y: cRect.y,
        w: cRect.w,
        h: cRect.h,
        r: cH * 0.5,
        fill: pressedId === 'hud:collect' ? THEME.accentGoldPress : THEME.accentGold,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 2,
        pressed: pressedId === 'hud:collect',
      });
      const iconY = oy + cH * 0.5;
      drawUiIcon(ctx, iconId, cRect.x + cPadX + iconSize * 0.5, iconY, iconSize);
      ctx.font = font(12, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cRect.x + cPadX + iconSize + 4, iconY + THEME.textYOffset);
      ctx.restore();
    }

    hitTargets.push({
      id: 'hud:collect',
      rect: cHit,
      visualRect: cRect,
      onClick: actions.onCollectPurr,
    });
  }

  // 左侧双货币胶囊（超窄屏自动收紧内边距避免与右侧按钮碰撞）
  const shellText = fmtNum(state.shells);
  const purrText = fmtNum(state.purrCoins);
  const availLeftW = Math.max(120, collectWebLeft - 6 - layout.innerX);
  ctx.font = font(13, 700);
  const roughTotalW =
    18 * 2 + 4 * 2 + measureTextWidth(ctx, shellText, 13) + measureTextWidth(ctx, purrText, 13) + 6 + 40;
  const currencyPad = roughTotalW > availLeftW ? 7 : 10;
  const shellW = drawCurrencyPill(ctx, layout.innerX, row1Y, row1H, 'icon_shell', shellText, currencyPad, paint);
  const purrW = drawCurrencyPill(
    ctx,
    layout.innerX + shellW + 6,
    row1Y,
    row1H,
    'icon_purr',
    purrText,
    currencyPad,
    paint
  );
  // GEM-08：点击顶部贝壳币 / 咕噜币胶囊，弹出双货币说明
  const currencyRect = { x: layout.innerX, y: row1Y, w: shellW + 6 + purrW, h: row1H };
  const calendarX = currencyRect.x + currencyRect.w + 7;
  const calendarFits = calendarX + 32 <= collectWebLeft - 4;
  const currencyClamp = { x: 0, y: 0, w: Math.max(0, collectWebLeft - 2), h: layout.height };
  hitTargets.push({
    id: 'hud:helpCurrency',
    rect: expandHitRect(currencyRect, 36, currencyClamp),
    visualRect: currencyRect,
    onClick: () => actions.onOpenHelp?.('currency'),
  });

  function addCalendar(rect) {
    if (!actions.onOpenDailyCheckIn) return;
    if (paint) {
      const oy = drawStickerRect(ctx, { ...rect, r: rect.h / 2, fill: THEME.paperSoft,
        stroke: THEME.ink, lineWidth: 2, shadowOffset: 1.5, pressed: pressedId === 'hud:dailyCheckIn' });
      drawCheckInCalendarIcon(ctx, rect.x + rect.w / 2, oy + rect.h / 2, state.getDailyCheckInStatus().canClaim);
    }
    hitTargets.push({ id: 'hud:dailyCheckIn', rect, visualRect: rect, onClick: actions.onOpenDailyCheckIn });
  }
  if (calendarFits) addCalendar({ x: calendarX, y: row1Y, w: 32, h: row1H });

  // 垂钓页次级信息条（海域+鱼饵胶囊、天气+倒计时胶囊）
  if (activeTab === 'fishing') {
    const subY = layout.subBarY;
    const subH = layout.subBarH;
    const wInfo = state.getCurrentWeatherInfo();
    const wText = `${wInfo.weather.name} ${fmtCountdown(wInfo.secondsUntilNext)}`;
    ctx.font = font(11, 600);
    const wIconSize = 15;
    const wPadX = 9;
    const wPillW = Math.ceil(wPadX * 2 + wIconSize + 4 + measureTextWidth(ctx, wText, 11));
    const wRect = {
      x: layout.innerX + layout.innerW - wPillW,
      y: subY,
      w: wPillW,
      h: subH,
    };

    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: wRect.x,
        y: wRect.y,
        w: wRect.w,
        h: wRect.h,
        r: subH * 0.5,
        fill: THEME.paperSoft,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 1.5,
        pressed: pressedId === 'fishing:weather',
      });
      const cy = oy + subH * 0.5;
      drawUiIcon(ctx, wInfo.weather.id, wRect.x + wPadX + wIconSize * 0.5, cy, wIconSize);
      ctx.font = font(11, 600);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(wText, wRect.x + wPadX + wIconSize + 4, cy + THEME.textYOffset);
    }

    // 左侧：海域 + 鱼饵胶囊（maxW 58% 且避免贴上天气胶囊）
    const bait = state.getSelectedBait();
    const baitCount = state.getBaitCount(bait.id);
    const biomeName = state.getCurrentBiome().name;
    const baitStr = `${bait.name}${bait.consumable ? ` ×${baitCount}` : ''}`;
    const maxLoadoutW = Math.min(layout.innerW * 0.58, Math.max(68, wRect.x - (calendarFits ? 6 : 37) - layout.innerX));
    const lPadX = 9;
    const lIconSize = 14;
    ctx.font = font(11, 600);
    const fixedPartsW = lPadX * 2 + lIconSize * 2 + 4 * 2 + measureTextWidth(ctx, ' · ', 11);
    const biomeW = measureTextWidth(ctx, biomeName, 11);
    const baitFit = fitText(ctx, baitStr, Math.max(24, maxLoadoutW - fixedPartsW - biomeW), 11);
    const finalLoadoutW = Math.min(
      maxLoadoutW,
      Math.ceil(fixedPartsW + biomeW + measureTextWidth(ctx, baitFit, 11))
    );
    const lRect = { x: layout.innerX, y: subY, w: finalLoadoutW, h: subH };
    if (!calendarFits) addCalendar({ x: wRect.x - 31, y: subY, w: 25, h: subH });

    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: lRect.x,
        y: lRect.y,
        w: lRect.w,
        h: lRect.h,
        r: subH * 0.5,
        fill: THEME.paperSoft,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 1.5,
        pressed: pressedId === 'fishing:loadout',
      });
      const cy = oy + subH * 0.5;
      let cursor = lRect.x + lPadX;
      drawUiIcon(ctx, 'icon_map', cursor + lIconSize * 0.5, cy, lIconSize);
      cursor += lIconSize + 4;
      ctx.font = font(11, 600);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const sepText = `${biomeName} · `;
      ctx.fillText(sepText, cursor, cy + THEME.textYOffset);
      cursor += measureTextWidth(ctx, sepText, 11);
      drawUiIcon(ctx, 'icon_yarn', cursor + lIconSize * 0.5, cy, lIconSize);
      cursor += lIconSize + 4;
      const remW = Math.max(12, lRect.x + lRect.w - lPadX - cursor);
      ctx.fillText(fitText(ctx, baitStr, remW, 11), cursor, cy + THEME.textYOffset);
    }

    const minSubTop = Math.max(row1Y + row1H + 2, menuBtn ? menuBtn.bottom + 2 : 0);
    const subClamp = { x: 0, y: minSubTop, w: layout.width, h: Math.max(0, layout.height - minSubTop) };
    hitTargets.push({
      id: 'fishing:loadout',
      rect: expandHitRect(lRect, 40, subClamp),
      visualRect: lRect,
      onClick: actions.onOpenShopFromLoadout,
    });
    hitTargets.push({
      id: 'fishing:weather',
      rect: expandHitRect(wRect, 40, subClamp),
      visualRect: wRect,
      onClick: () => actions.onTapWeather?.(wInfo),
    });

    // 挂机标签与钓鱼页鱼篓按钮（有鱼时显示角标，刚自动钓起时冒 "+1"）
    const basketCount = Array.isArray(state.fishBasket) ? state.fishBasket.length : 0;
    const showBasketBtn = (state.rodLevel || 1) >= AUTO_FISHING.rodLevel || basketCount > 0;
    const utilityY = hasOfflineReturnBonus ? slots.offlineAdY + slots.offlineAdH + 8 : subY + subH + 8;
    const adSeconds = state.getLegendaryAdSeconds();
    const showLegendaryAd = opts.legendaryAdAvailable || adSeconds > 0;
    const adW = adSeconds > 0 ? 64 : 53;
    const basketSpace = showBasketBtn ? 76 : 0;
    if (showLegendaryAd) {
      const ready = opts.legendaryAdAvailable && state.canUseAdReward('legendary_boost').ok;
      const rect = { x: layout.innerX + layout.innerW - basketSpace - adW, y: utilityY, w: adW, h: 30 };
      drawButton(ctx, rect, [
        { type: 'icon', id: 'legendary_video', size: 14 },
        { type: 'text', text: adSeconds > 0 ? fmtCountdown(adSeconds) : '传说' },
      ], {
        variant: adSeconds > 0 ? 'green' : 'gold',
        pressed: pressedId === 'hud:ad:legendary_boost',
        disabled: !ready && adSeconds === 0,
        radius: 15,
        lineWidth: 1.8,
        shadowOffset: 1.5,
        fontSize: 10,
        paint,
      });
      if (ready) {
        hitTargets.push({
          id: 'hud:ad:legendary_boost',
          rect: expandHitRect(rect, 40, subClamp),
          visualRect: rect,
          onClick: () => actions.onAdOffer?.('legendary_boost'),
        });
      }
    }

    if (showBasketBtn) {
      const bW = 68;
      const bH = 30;
      const bX = layout.innerX + layout.innerW - bW;
      const bY = utilityY;
      const bRect = { x: bX, y: bY, w: bW, h: bH };
      if (paint) {
        const oy = drawStickerRect(ctx, {
          x: bRect.x,
          y: bRect.y,
          w: bRect.w,
          h: bRect.h,
          r: 15,
          fill: pressedId === 'hud:basket' ? THEME.accentGoldPress || THEME.accentOrange : THEME.accentGold,
          stroke: THEME.ink,
          lineWidth: 2,
          shadowOffset: 1.8,
          pressed: pressedId === 'hud:basket',
        });
        ctx.font = font(11.5, 700);
        ctx.fillStyle = THEME.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('鱼篓', bRect.x + bRect.w * 0.5, oy + bRect.h * 0.5 + THEME.textYOffset);

        if (basketCount > 0) {
          const badgeR = 9;
          const bx = bRect.x + bRect.w - 3;
          const by = oy + 3;
          ctx.save();
          ctx.fillStyle = '#e5534b';
          ctx.strokeStyle = THEME.paper;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.font = font(9.5, 700);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(String(basketCount), bx, by + 0.5);
          ctx.restore();
        }
        if ((opts.autoCatchPopupTimer || 0) > 0) {
          const popP = Math.max(0, Math.min(1, 1 - (opts.autoCatchPopupTimer || 0) / 1.4));
          ctx.save();
          ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, popP));
          ctx.font = font(13, 700);
          ctx.fillStyle = '#d96b27';
          ctx.textAlign = 'center';
          ctx.fillText('+1', bRect.x + bRect.w * 0.5, bRect.y - 6 - popP * 16);
          ctx.restore();
        }
      }
      hitTargets.push({
        id: 'hud:basket',
        rect: expandHitRect(bRect, 40, subClamp),
        visualRect: bRect,
        onClick: () => actions.onOpenBasket?.(),
      });
    }

    const utilityTextW = layout.innerW - basketSpace - (showLegendaryAd ? adW + 8 : 0);
    let incenseY = utilityY + 3;
    if (engine.autoFishingActive && paint) {
      const autoLabel = `${state.getCurrentRod().name} · 挂机中 · 鱼篓 ${basketCount}/${state.getBasketCapacity()}`;
      ctx.font = font(11, 700);
      const aW = Math.min(layout.innerW, Math.ceil(measureTextWidth(ctx, autoLabel, 11) + 22));
      const aH = 26;
      const aY = aW > utilityTextW ? utilityY + 36 : utilityY;
      incenseY = aY + 36;
      const oy = drawStickerRect(ctx, {
        x: layout.innerX,
        y: aY,
        w: aW,
        h: aH,
        r: 13,
        fill: THEME.paperAlpha,
        stroke: THEME.ink,
        lineWidth: 1.8,
        shadowOffset: 1.5,
      });
      ctx.font = font(11, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, autoLabel, aW - 18, 11), layout.innerX + 10, oy + aH * 0.5 + THEME.textYOffset);
    }

    const incenseSeconds = state.getLegendaryIncenseSeconds();
    if (incenseSeconds > 0 && paint) {
      const label = `${LEGENDARY_INCENSE.name} ${fmtCountdown(incenseSeconds)}`;
      ctx.font = font(11, 700);
      const w = Math.ceil(measureTextWidth(ctx, label, 11) + 33);
      const y = !engine.autoFishingActive && w > utilityTextW ? utilityY + 36 : incenseY;
      drawButton(ctx, { x: layout.innerX, y, w, h: 24 },
        [{ type: 'icon', id: 'legendary_incense', size: 14 }, { type: 'text', text: label }],
        { variant: 'gold', radius: 12, fontSize: 11, lineWidth: 1.6, shadowOffset: 1.5 });
    }

    // 底部垂钓提示条
    const hintText = PHASE_HINTS[engine.phase] || '';
    if (hintText && paint) {
      const isBiting = engine.phase === 'biting';
      ctx.font = font(13, 600);
      const iconSpace = isBiting ? 20 : 0;
      const hintMaxW = layout.innerW;
      const displayHint = fitText(ctx, hintText, hintMaxW - 32 - iconSpace, 13);
      const hintW = Math.min(
        hintMaxW,
        Math.ceil(32 + iconSpace + measureTextWidth(ctx, displayHint, 13))
      );
      const hintX = layout.contentX + (layout.contentW - hintW) * 0.5;
      const oy = drawStickerRect(ctx, {
        x: hintX,
        y: layout.hintY,
        w: hintW,
        h: layout.hintH,
        r: layout.hintH * 0.5,
        fill: THEME.paperAlpha,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 2,
      });
      const cy = oy + layout.hintH * 0.5;
      let tx = hintX + 16;
      if (isBiting) {
        drawUiIcon(ctx, 'exclamation', tx + 7, cy, 15);
        tx += iconSpace;
      }
      ctx.font = font(13, 600);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayHint, tx, cy + THEME.textYOffset);
    }
  }

  // 生态缸右上角拍照按钮与逗猫棒切换按钮（统一从 layout.computeTopBannerLayout 取纵坐标）
  if (activeTab === 'aquarium') {
    const camSize = 34;
    const camX = layout.innerX + layout.innerW - camSize;
    const camY = slots.aquariumActionY;
    const camRect = { x: camX, y: camY, w: camSize, h: camSize };
    const camMinY = Math.max(row1Y + row1H + 2, menuBtn ? menuBtn.bottom + 2 : 0);
    const camClamp = {
      x: 0,
      y: camMinY,
      w: layout.width,
      h: Math.max(0, layout.height - camMinY),
    };
    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: camRect.x,
        y: camRect.y,
        w: camRect.w,
        h: camRect.h,
        r: 17,
        fill: THEME.paperAlpha,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 2,
        pressed: pressedId === 'hud:photo',
      });
      drawUiIcon(ctx, 'camera', camRect.x + camRect.w * 0.5, oy + camRect.h * 0.5, 19);
    }
    hitTargets.push({
      id: 'hud:photo',
      rect: expandHitRect(camRect, 40, camClamp),
      visualRect: camRect,
      onClick: () => actions.onTakeAquariumPhoto?.(),
    });

    // GEM-10：生态缸逗猫棒模式切换按钮（位于拍照按钮左侧）
    const toyRect = { x: camRect.x - 42, y: camRect.y, w: camSize, h: camSize };
    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: toyRect.x,
        y: toyRect.y,
        w: toyRect.w,
        h: toyRect.h,
        r: 17,
        fill: toyMode
          ? pressedId === 'hud:toyMode'
            ? THEME.accentOrangePress
            : THEME.accentOrange
          : THEME.paperAlpha,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 2,
        pressed: pressedId === 'hud:toyMode',
      });
      drawUiIcon(ctx, 'wand', toyRect.x + toyRect.w * 0.5, oy + toyRect.h * 0.5, 19, { active: toyMode });
    }
    hitTargets.push({
      id: 'hud:toyMode',
      rect: expandHitRect(toyRect, 40, camClamp),
      visualRect: toyRect,
      onClick: () => actions.onToggleToyMode?.(),
    });
  }

  // GEM-13：触发离线回归加成时，在领取离线收益旁注明“离线收益 +N（含回归加成 +M）”；未触发时不显示
  /** @type {{ x: number, y: number, w: number, h: number } | null} */
  let returnTagRect = null;
  if (hasOfflineReturnBonus && slots.returnTagSlot) {
    const slot = slots.returnTagSlot;
    const label = `离线收益 +${fmtNum(offlineTotal)}（含回归加成 +${fmtNum(offlineBonus)}）`;
    const rH = slot.h;
    const rPadX = 9;
    const iconSize = 13;
    ctx.font = font(11, 700);
    const rW = Math.min(slot.maxW, Math.ceil(rPadX * 2 + iconSize + 4 + measureTextWidth(ctx, label, 11)));
    const rX = slot.x;
    const rY = slot.y;
    returnTagRect = { x: rX, y: rY, w: rW, h: rH };
    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: rX,
        y: rY,
        w: rW,
        h: rH,
        r: rH * 0.5,
        fill: THEME.accentGold,
        stroke: THEME.ink,
        lineWidth: 1.8,
        shadowOffset: 1.5,
      });
      const cy = oy + rH * 0.5;
      drawUiIcon(ctx, 'sparkle', rX + rPadX + iconSize * 0.5, cy, iconSize);
      ctx.font = font(11, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, label, rW - rPadX * 2 - iconSize - 4, 11), rX + rPadX + iconSize + 4, cy + THEME.textYOffset);
    }
  }

  // 底部 4 Tab 导航栏（上图标 22×22 + 下文字 11px 700）
  const tabGap = 6;
  const tabW = (layout.innerW - tabGap * 3) / 4;
  for (let i = 0; i < TABS.length; i++) {
    const tab = TABS[i];
    const tx = layout.innerX + i * (tabW + tabGap);
    const isActive = activeTab === tab.id;
    const isPressed = pressedId === `tab:${tab.id}`;
    const visualY = isActive ? layout.tabBarY - 2 : layout.tabBarY;
    const tRect = { x: tx, y: layout.tabBarY, w: tabW, h: layout.tabBarH };

    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: tx,
        y: visualY,
        w: tabW,
        h: layout.tabBarH,
        r: 14,
        fill: isActive ? (isPressed ? THEME.accentOrangePress : THEME.accentOrange) : THEME.paperAlpha,
        stroke: THEME.ink,
        lineWidth: 2,
        shadowOffset: 2.5,
        pressed: isPressed && !isActive,
      });
      const centerX = tx + tabW * 0.5;
      const iconCy = oy + 19;
      drawUiIcon(ctx, tab.icon, centerX, iconCy, 22, { active: isActive });

      // 生态缸有待领咕噜币时显示金色圆点；工坊有可领取委托时显示红色圆点
      if (tab.id === 'aquarium' && pending > 0) {
        ctx.save();
        ctx.fillStyle = THEME.accentGold;
        ctx.strokeStyle = THEME.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(centerX + 12, iconCy - 9, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (tab.id === 'shop') {
        const daily = Array.isArray(state.dailyQuests) ? state.dailyQuests : [];
        const weekly = Array.isArray(state.weeklyQuests) ? state.weeklyQuests : [];
        const hasClaimableQuest = [...daily, ...weekly].some((q) => !q.claimed && q.progress >= q.target);
        if (hasClaimableQuest) {
          ctx.save();
          ctx.fillStyle = '#e5534b';
          ctx.strokeStyle = THEME.paper;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(centerX + 12, iconCy - 9, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.font = font(11, 700);
      ctx.fillStyle = isActive ? THEME.btnTextLight : THEME.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tab.label, centerX, oy + 41 + THEME.textYOffset);
    }

    hitTargets.push({
      id: `tab:${tab.id}`,
      rect: tRect,
      visualRect: tRect,
      onClick: () => actions.onSelectTab(tab.id),
    });
  }

  return { hitTargets, muteClamp, returnTagRect };
}
