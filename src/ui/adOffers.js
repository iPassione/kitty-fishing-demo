// @ts-check
/**
 * 垂钓页的激励视频入口（M3-05）。只在平台广告可用、奖励今天还有次数、且当下适用时出现：
 * - 离线收益回来后：“看广告 ×3 +N”（倍数读 AD_REWARDS.double_offline.multiplier，N 是额外多拿的部分）
 * - 遛鱼途中脱钩后：“看广告用猫薄荷哄回来”
 * - 广告播放中：一个不可点的“广告播放中…”提示
 * 返回的热区 id 以 hud: 开头，由 createApp 合并进 HUD 层，优先于画布点击处理。
 */
import { AD_REWARDS } from '../core/catfishData.js';
import { THEME, font } from './theme.js';
import { computeTopBannerLayout } from './layout.js';
import { expandHitRect, fitText, measureTextWidth } from './canvasUtils.js';
import { drawButton } from './widgets.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js').GameState,
 *   engine: import('../core/fishingEngine.js').FishingEngine,
 *   layout: import('./layout.js').UiLayout,
 *   topSlots?: ReturnType<typeof computeTopBannerLayout>,
 *   activeTab: string,
 *   adsAvailable: boolean,
 *   adPending: boolean,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: { onAdOffer: (kind: string, arg?: any) => void },
 * }} opts
 */
export function drawAdOffers(ctx, opts) {
  const { state, engine, layout, topSlots, activeTab, adsAvailable, adPending, pressedId, paint = true, actions } = opts;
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

  if (adPending) {
    const rect = centered('广告播放中…', slots.offlineAdY, slots.offlineAdH);
    if (paint) drawButton(ctx, rect, '广告播放中…', { variant: 'neutral', disabled: true, radius: 15, fontSize: 12 });
    return { hitTargets };
  }

  // 离线收益双倍（GEM-11：纵坐标由 layout.computeTopBannerLayout 统一排在回归标签下方）
  if (state.canUseAdReward('double_offline').ok) {
    const mult = Math.max(1, Number(AD_REWARDS.double_offline.multiplier) || 2);
    const amount = Math.floor(state.offlineEarned * (mult - 1));
    const label = mult === 2 ? `▶ 看广告双倍 +${amount}` : `▶ 看广告 ×${mult} +${amount}`;
    const rect = centered(label, slots.offlineAdY, slots.offlineAdH);
    if (paint) {
      drawButton(ctx, rect, fitText(ctx, label, rect.w - 16, 12), {
        variant: 'orange',
        pressed: pressedId === 'hud:ad:double_offline',
        radius: 15,
        fontSize: 12,
      });
    }
    hitTargets.push({
      id: 'hud:ad:double_offline',
      rect: expandHitRect(rect, 40),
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
