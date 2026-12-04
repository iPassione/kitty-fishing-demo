// @ts-check
/**
 * 垂钓页的激励视频入口（M3-05）。只在平台广告可用、奖励今天还有次数、且当下适用时出现：
 * - 离线收益回来后：“看广告 ×3 +N”（倍数读 AD_REWARDS.double_offline.multiplier，N 是额外多拿的部分）
 * - 遛鱼途中脱钩后：“看广告用猫薄荷哄回来”
 * - 广告播放中：一个不可点的“广告播放中…”提示
 * 返回的热区 id 以 hud: 开头，由 createApp 合并进 HUD 层，优先于画布点击处理。
 */
import { AD_REWARDS } from '../core/catfishData.js?v=677b0b85';
import { THEME, font } from './theme.js?v=677b0b85';
import { computeTopBannerLayout, layoutRightActionButtons } from './layout.js?v=677b0b85';
import { expandHitRect, fitText, fmtNum, measureTextWidth } from './canvasUtils.js?v=677b0b85';
import { drawButton } from './widgets.js?v=677b0b85';

/**
 * 格式化离线翻倍广告按钮文案（GEM-22：大额收益使用与顶部货币一致的 w 缩写）
 * @param {number} offlineEarned
 * @param {number} [multiplier]
 * @returns {string}
 */
export function formatOfflineAdLabel(offlineEarned, multiplier) {
  const mult = Math.max(1, Number(multiplier != null ? multiplier : AD_REWARDS.double_offline.multiplier) || 2);
  const amount = Math.max(0, Math.floor((Number(offlineEarned) || 0) * (mult - 1)));
  const amountText = fmtNum(amount);
  return mult === 2 ? `▶ 看广告双倍 +${amountText}` : `▶ 看广告 ×${mult} +${amountText}`;
}

/**
 * 计算垂钓页右上角离线翻倍广告按钮的尺寸规格（供统一排布使用）
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/gameState.js?v=677b0b85').GameState} state
 * @param {{ adsAvailable: boolean, adPending: boolean, maxWidth?: number }} opts
 * @returns {{ id: 'hud:ad:pending' | 'hud:ad:double_offline', label: string, w: number, h: number } | null}
 */
export function getOfflineAdOfferSpec(ctx, state, opts) {
  if (!opts || !opts.adsAvailable) return null;
  const maxW = opts.maxWidth != null ? opts.maxWidth : Infinity;
  if (opts.adPending) {
    const label = '广告播放中…';
    ctx.font = font(12, 700);
    const w = Math.min(maxW, Math.ceil(measureTextWidth(ctx, label, 12) + 24));
    return { id: 'hud:ad:pending', label, w, h: 30 };
  }
  if (state.canUseAdReward('double_offline').ok) {
    const label = formatOfflineAdLabel(state.offlineEarned, AD_REWARDS.double_offline.multiplier);
    ctx.font = font(12, 700);
    const w = Math.min(maxW, Math.ceil(measureTextWidth(ctx, label, 12) + 24));
    return { id: 'hud:ad:double_offline', label, w, h: 30 };
  }
  return null;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js?v=677b0b85').GameState,
 *   engine: import('../core/fishingEngine.js?v=677b0b85').FishingEngine,
 *   layout: import('./layout.js?v=677b0b85').UiLayout,
 *   topSlots?: ReturnType<typeof computeTopBannerLayout>,
 *   actionRects?: Record<string, { x: number, y: number, w: number, h: number }>,
 *   activeTab: string,
 *   adsAvailable: boolean,
 *   adPending: boolean,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: { onAdOffer: (kind: string, arg?: any) => void },
 * }} opts
 */
export function drawAdOffers(ctx, opts) {
  const {
    state,
    engine,
    layout,
    topSlots,
    actionRects,
    activeTab,
    adsAvailable,
    adPending,
    pressedId,
    paint = true,
    actions,
  } = opts;
  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];
  if (activeTab !== 'fishing' || !adsAvailable) return { hitTargets };

  const hasOfflineReturnBonus = (Number(state.offlineEarned) || 0) > 0 && (Number(state.offlineReturnBonus) || 0) > 0;
  const hasFeedback = Boolean(engine?.feedbackTimer > 0 && engine?.feedbackText);
  const slots = topSlots || computeTopBannerLayout(layout, { activeTab, hasOfflineReturnBonus, hasFeedback });

  const centered = (/** @type {string} */ text, /** @type {number} */ y, /** @type {number} */ h) => {
    ctx.font = font(12, 700);
    const w = Math.min(layout.innerW, measureTextWidth(ctx, text, 12) + 32);
    return { x: layout.contentX + (layout.contentW - w) * 0.5, y, w, h };
  };

  const resolveTopRightRect = (/** @type {{ id: string, w: number, h: number }} */ spec) => {
    if (actionRects && actionRects[spec.id]) return actionRects[spec.id];
    const startY = slots.returnTagSlot ? slots.returnTagSlot.y + slots.returnTagSlot.h + 6 : layout.subBarY + layout.subBarH + 8;
    const laid = layoutRightActionButtons([spec], {
      left: layout.innerX,
      right: layout.innerX + layout.innerW,
      startY,
      rowHeight: slots.offlineAdH,
      gapX: 8,
      gapY: 6,
    });
    return laid.rects[spec.id];
  };

  const offlineSpec = getOfflineAdOfferSpec(ctx, state, {
    adsAvailable,
    adPending,
    maxWidth: layout.innerW,
  });

  if (adPending && offlineSpec) {
    const rect = resolveTopRightRect(offlineSpec);
    if (paint) {
      drawButton(ctx, rect, fitText(ctx, offlineSpec.label, Math.max(24, rect.w - 14), 12), {
        variant: 'neutral',
        disabled: true,
        radius: 15,
        fontSize: 12,
      });
    }
    return { hitTargets };
  }

  // 离线收益翻倍（GEM-22：纳入垂钓页右上角统一排布，不与传说/鱼篓重叠）
  if (offlineSpec && offlineSpec.id === 'hud:ad:double_offline') {
    const rect = resolveTopRightRect(offlineSpec);
    if (paint) {
      drawButton(ctx, rect, fitText(ctx, offlineSpec.label, Math.max(24, rect.w - 14), 12), {
        variant: 'orange',
        pressed: pressedId === 'hud:ad:double_offline',
        radius: 15,
        fontSize: 12,
      });
    }
    const menuBtn = layout.menuButton;
    const minTop = Math.max(layout.subBarY + layout.subBarH + 2, menuBtn ? menuBtn.bottom + 2 : 0);
    const clamp = { x: 0, y: minTop, w: layout.width, h: Math.max(0, layout.height - minTop) };
    hitTargets.push({
      id: 'hud:ad:double_offline',
      rect: expandHitRect(rect, 40, clamp),
      visualRect: rect,
      onClick: () => actions.onAdOffer('double_offline'),
    });
  }

  // 脱钩后救回来（放在提示条上方）
  if (engine.canRescueEscaped() && state.canUseAdReward('rescue_fish').ok) {
    const label = '▶ 看广告用猫薄荷哄回来';
    const rect = centered(label, layout.hintY - 46, 36);
    if (paint) {
      drawButton(ctx, rect, label, {
        variant: 'orange',
        pressed: pressedId === 'hud:ad:rescue_fish',
        radius: 18,
        fontSize: 13,
      });
      const { used, cap } = state.getAdRewardUsage('rescue_fish');
      ctx.font = font(10, 600);
      ctx.fillStyle = THEME.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`今天还能救 ${cap - used} 次`, rect.x + rect.w * 0.5, rect.y - 8 + THEME.textYOffset);
    }
    hitTargets.push({
      id: 'hud:ad:rescue_fish',
      rect: expandHitRect(rect, 40),
      visualRect: rect,
      onClick: () => actions.onAdOffer('rescue_fish'),
    });
  }

  return { hitTargets };
}
