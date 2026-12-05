// @ts-check
/**
 * GEM-19：生态缸已满时的“替换”选择弹窗与保护确认弹窗
 * 对齐 docs/WORKSTREAMS.md 待办 10：
 * - 列出缸里每条鱼的名字、稀有度、体长、每分钟产出、亲密度，以及金色 / 巨型标记
 * - 替换挚友（亲密度 5 级）、金色或巨型个体时二次确认；若够格且陈列柜有空位，提示也可移入陈列柜
 */
import { AQUARIUM_AFFECTION, GOLDEN_PURR_MULTIPLIER, getSpeciesById } from '../core/catfishData.js?v=e72585b2';
import { affectionLevel } from '../core/aquariumLife.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import {
  drawDashedLine,
  drawStickerRect,
  expandHitRect,
  fitText,
  intersectRect,
  measureTextWidth,
  roundRectPath,
  wrapText,
} from './canvasUtils.js?v=e72585b2';
import { drawUiIcon } from './icons.js?v=e72585b2';
import { drawBadge, drawButton, drawRarityBadge } from './widgets.js?v=e72585b2';

const GOLDEN_BADGE_BG = '#ffe08a';
const GOLDEN_BADGE_TEXT = '#7a4a00';
const GIANT_BADGE_BG = '#d8f3dc';
const GIANT_BADGE_TEXT = '#2d6a4f';
const ROW_H = 62;

/** @param {number} v */
function oneDecimal(v) {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * 判断一条缸内鱼是否触发替换保护（挚友 / 金色 / 巨型），返回中文标签列表
 * @param {import('../core/gameState.js?v=e72585b2').GameState} state
 * @param {any} fish
 * @returns {string[]}
 */
export function getReplaceProtectionReasons(state, fish) {
  if (!fish) return [];
  /** @type {string[]} */
  const reasons = [];
  const affLvl = typeof state.getAffectionLevel === 'function' ? state.getAffectionLevel(fish.uid) : affectionLevel(fish.affection);
  if (affLvl >= AQUARIUM_AFFECTION.bestFriendLevel) reasons.push('挚友');
  if (fish.golden) reasons.push('金色');
  const growth = typeof state.getFishGrowthInfo === 'function' ? state.getFishGrowthInfo(fish.uid) : null;
  if (growth && growth.isGiant) reasons.push('巨型');
  return reasons;
}

/**
 * 绘制“选择要替换的缸内鱼”弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   active: boolean,
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   caughtResult: any,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onSelectFish: (uid: string) => void,
 *     onCancel: () => void,
 *   }
 * }} opts
 */
export function drawReplaceTankModal(ctx, opts) {
  const { active, state, caughtResult, layout, scrollView, pressedId, paint = true, actions } = opts;
  if (!active || !caughtResult) {
    return { active: false, modalRect: null, viewportRect: null, hitTargets: [] };
  }

  const cardW = Math.min(layout.contentW - 28, 348);
  const pad = 14;
  const innerW = cardW - pad * 2;
  const headerH = 66;
  const footerH = 48;
  const maxListH = Math.max(124, Math.min(310, layout.height - 120 - headerH - footerH - pad * 2));
  const fishList = Array.isArray(state.aquarium) ? state.aquarium : [];
  const contentH = Math.max(ROW_H, fishList.length * ROW_H);
  const listH = Math.min(maxListH, contentH);
  const cardH = pad + headerH + listH + footerH + pad;
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = Math.max(16, (layout.height - cardH) * 0.5);
  const modalRect = { x: cardX, y: cardY, w: cardW, h: cardH };
  const viewportRect = { x: cardX + pad, y: cardY + pad + headerH, w: innerW, h: listH };

  scrollView.setMetrics(listH, contentH);

  const breakdown = typeof state.getAquariumPurrBreakdown === 'function' ? state.getAquariumPurrBreakdown() : [];
  const newSp = caughtResult.species;
  const newPurr = Math.round(newSp.purrPerMin * (caughtResult.golden ? GOLDEN_PURR_MULTIPLIER : 1) * 10) / 10;

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];

  if (paint) {
    ctx.save();
    ctx.fillStyle = THEME.scrim;
    ctx.fillRect(0, 0, layout.width, layout.height);

    drawStickerRect(ctx, {
      x: cardX,
      y: cardY,
      w: cardW,
      h: cardH,
      r: 20,
      fill: THEME.paper,
      stroke: THEME.ink,
      lineWidth: 2.5,
      shadowOffset: 4,
    });

    // 标题 + 新鱼摘要，方便对比
    ctx.font = font(15, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('选择要替换的喵鱼', cardX + pad, cardY + pad + 12 + THEME.textYOffset);

    ctx.font = font(11, 500);
    ctx.fillStyle = THEME.inkMuted;
    ctx.textAlign = 'right';
    ctx.fillText('被替换的鱼会温柔放生并返还奖励', cardX + cardW - pad, cardY + pad + 12 + THEME.textYOffset);

    // 新鱼对比条
    const newBoxY = cardY + pad + 28;
    const newBoxH = 30;
    roundRectPath(ctx, cardX + pad, newBoxY, innerW, newBoxH, 10);
    ctx.fillStyle = THEME.cardHighlightBg;
    ctx.fill();
    ctx.strokeStyle = THEME.borderSubtle;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const newBadge = drawRarityBadge(ctx, 0, 0, newSp.rarity, { compact: true, paint: false });
    const newSummary = `新鱼：${caughtResult.golden ? '金色 ' : ''}${newSp.name} ${caughtResult.cm}cm · 基础 ${newPurr}/分`;
    ctx.font = font(11.5, 600);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    const fittedNew = fitText(ctx, newSummary, Math.max(40, innerW - 16 - newBadge.w - 6), 11.5);
    ctx.fillText(fittedNew, cardX + pad + 8, newBoxY + newBoxH * 0.5 + THEME.textYOffset);
    drawRarityBadge(
      ctx,
      cardX + pad + 8 + measureTextWidth(ctx, fittedNew, 11.5) + 6,
      newBoxY + (newBoxH - newBadge.h) * 0.5,
      newSp.rarity,
      { compact: true }
    );

    ctx.save();
    roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
    ctx.clip();
  }

  for (let i = 0; i < fishList.length; i++) {
    const fish = fishList[i];
    const rowY = viewportRect.y + i * ROW_H - scrollView.offset;
    if (rowY + ROW_H < viewportRect.y || rowY > viewportRect.y + viewportRect.h) continue;

    const btnW = 56;
    const btnH = 28;
    const btnRect = {
      x: viewportRect.x + viewportRect.w - btnW,
      y: rowY + (ROW_H - btnH) * 0.5,
      w: btnW,
      h: btnH,
    };
    const hitId = `modal:replacePick:${fish.uid}`;

    if (paint) {
      if (i > 0) {
        drawDashedLine(ctx, viewportRect.x, rowY, viewportRect.x + viewportRect.w, rowY, THEME.divider, 1.2);
      }
      const sp = getSpeciesById(fish.speciesId);
      const growth = typeof state.getFishGrowthInfo === 'function' ? state.getFishGrowthInfo(fish.uid) : null;
      const info = breakdown.find((b) => b.uid === fish.uid);
      const affLvl = affectionLevel(fish.affection);
      const affLabel =
        AQUARIUM_AFFECTION.labels[Math.max(0, Math.min(AQUARIUM_AFFECTION.labels.length - 1, affLvl - 1))] || '陌生';

      const maxLeftW = Math.max(60, btnRect.x - 8 - viewportRect.x);
      const raritySize = drawRarityBadge(ctx, 0, 0, sp.rarity, { compact: true, paint: false });
      const titleBase = fish.name ? `${fish.name}·${sp.name} (${fish.cm}cm)` : `${sp.name} (${fish.cm}cm)`;
      ctx.font = font(12, 600);
      const fittedTitle = fitText(ctx, titleBase, Math.max(40, maxLeftW - raritySize.w - 5), 12);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fittedTitle, viewportRect.x, rowY + 18 + THEME.textYOffset);

      let tagX = viewportRect.x + measureTextWidth(ctx, fittedTitle, 12) + 5;
      if (tagX + raritySize.w <= viewportRect.x + maxLeftW + 2) {
        drawRarityBadge(ctx, tagX, rowY + 18 - raritySize.h * 0.5, sp.rarity, { compact: true });
        tagX += raritySize.w + 4;
      }

      // 第二行：亲密度 + 产出 + 金色/巨型标记
      const line2Y = rowY + 44;
      const heartGap = 10;
      for (let hIdx = 0; hIdx < AQUARIUM_AFFECTION.thresholds.length; hIdx++) {
        const lit = hIdx < affLvl;
        drawUiIcon(ctx, lit ? 'heart' : 'heart_outline', viewportRect.x + 5 + hIdx * heartGap, line2Y, 9.5, {
          color: lit ? '#f28482' : '#c9baa6',
          active: lit,
        });
      }
      let metaX = viewportRect.x + AQUARIUM_AFFECTION.thresholds.length * heartGap + 4;
      const purrStr = info ? `+${oneDecimal(info.perMinute)}/分` : '';
      const metaText = `${affLabel}${purrStr ? ` · ${purrStr}` : ''}`;
      ctx.font = font(10.5, 600);
      ctx.fillStyle = affLvl >= AQUARIUM_AFFECTION.bestFriendLevel ? '#c95c68' : THEME.inkSoft;
      ctx.fillText(metaText, metaX, line2Y + THEME.textYOffset);
      metaX += measureTextWidth(ctx, metaText, 10.5) + 5;

      if (fish.golden) {
        const gSize = drawBadge(ctx, 0, 0, '金色', { bg: GOLDEN_BADGE_BG, color: GOLDEN_BADGE_TEXT, paint: false });
        if (metaX + gSize.w <= viewportRect.x + maxLeftW) {
          drawBadge(ctx, metaX, line2Y - gSize.h * 0.5, '金色', { bg: GOLDEN_BADGE_BG, color: GOLDEN_BADGE_TEXT });
          metaX += gSize.w + 4;
        }
      }
      if (growth && growth.isGiant) {
        const jSize = drawBadge(ctx, 0, 0, '巨型', { bg: GIANT_BADGE_BG, color: GIANT_BADGE_TEXT, paint: false });
        if (metaX + jSize.w <= viewportRect.x + maxLeftW) {
          drawBadge(ctx, metaX, line2Y - jSize.h * 0.5, '巨型', { bg: GIANT_BADGE_BG, color: GIANT_BADGE_TEXT });
        }
      }

      drawButton(ctx, btnRect, '替换', {
        variant: 'orange',
        pressed: pressedId === hitId,
        radius: 10,
        fontSize: 11,
        shadowOffset: 1.5,
        lineWidth: 1.6,
      });
    }

    const clipped = intersectRect(expandHitRect(btnRect, 38), viewportRect);
    if (clipped) {
      hitTargets.push({
        id: hitId,
        rect: clipped,
        visualRect: btnRect,
        onClick: () => actions.onSelectFish(fish.uid),
      });
    }
  }

  const cancelRect = {
    x: cardX + pad,
    y: cardY + cardH - pad - 38,
    w: innerW,
    h: 38,
  };

  if (paint) {
    ctx.restore();
    scrollView.drawScrollbar(ctx, { x: cardX, y: viewportRect.y, w: cardW, h: viewportRect.h });
    drawButton(ctx, cancelRect, '取消，返回结算页', {
      variant: 'neutral',
      pressed: pressedId === 'modal:replaceCancel',
      radius: 12,
      fontSize: 12.5,
      shadowOffset: 2,
    });
    ctx.restore();
  }

  hitTargets.push({
    id: 'modal:replaceCancel',
    rect: cancelRect,
    visualRect: cancelRect,
    onClick: actions.onCancel,
  });

  return { active: true, modalRect, viewportRect, hitTargets };
}

/**
 * 替换受保护鱼（挚友 / 金色 / 巨型）前的二次确认弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   fish: any | null,
 *   reasons: string[],
 *   canShowcase: boolean,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onCancel: () => void,
 *     onConfirm: () => void,
 *     onMoveToShowcase?: () => void,
 *   }
 * }} opts
 */
export function drawReplaceConfirmModal(ctx, opts) {
  const { fish, reasons, canShowcase, layout, pressedId, paint = true, actions } = opts;
  if (!fish) return { active: false, hitTargets: [] };

  const cardW = Math.min(316, layout.innerW - 10);
  const pad = 16;
  const innerW = cardW - pad * 2;
  const sp = getSpeciesById(fish.speciesId);
  const nameText = fish.name ? `「${fish.name}」（${sp.name}）` : sp.name;
  const reasonLabel = reasons.length > 0 ? reasons.join('、') : '珍贵喵鱼';
  const msg = `${nameText} 是你的${reasonLabel}，替换后会温柔放生并返还奖励，确定要替换吗？`;
  ctx.font = font(12, 500);
  const msgLines = wrapText(ctx, msg, innerW, 3, 12);

  const showcaseTipH = canShowcase ? 28 : 0;
  const showcaseBtnH = canShowcase ? 36 + 10 : 0;
  const cardH = pad + 26 + 10 + msgLines.length * 18 + (canShowcase ? 10 + showcaseTipH : 0) + 14 + showcaseBtnH + 36 + pad;
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = (layout.height - cardH) * 0.5;

  const gap = 10;
  const btnW = (innerW - gap) * 0.5;
  const btnH = 36;
  const bottomBtnY = cardY + cardH - pad - btnH;
  const cancelRect = { x: cardX + pad, y: bottomBtnY, w: btnW, h: btnH };
  const confirmRect = { x: cardX + pad + btnW + gap, y: bottomBtnY, w: btnW, h: btnH };
  const showcaseRect = canShowcase
    ? { x: cardX + pad, y: bottomBtnY - 10 - btnH, w: innerW, h: btnH }
    : null;

  if (paint) {
    ctx.save();
    ctx.fillStyle = 'rgba(54, 42, 34, 0.52)';
    ctx.fillRect(0, 0, layout.width, layout.height);

    drawStickerRect(ctx, {
      x: cardX,
      y: cardY,
      w: cardW,
      h: cardH,
      r: 18,
      fill: THEME.paper,
      stroke: THEME.ink,
      lineWidth: 2.2,
      shadowOffset: 3,
    });

    drawUiIcon(ctx, 'sparkle', cardX + pad + 10, cardY + pad + 13, 16, { color: '#e08e26' });
    ctx.font = font(15, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`确认替换${reasonLabel}？`, cardX + pad + 24, cardY + pad + 13 + THEME.textYOffset);

    let cy = cardY + pad + 36;
    ctx.font = font(12, 500);
    ctx.fillStyle = THEME.inkSoft;
    for (let i = 0; i < msgLines.length; i++) {
      ctx.fillText(msgLines[i], cardX + pad, cy + i * 18 + THEME.textYOffset);
    }
    cy += msgLines.length * 18;

    if (canShowcase && showcaseRect) {
      cy += 8;
      roundRectPath(ctx, cardX + pad, cy, innerW, showcaseTipH, 9);
      ctx.fillStyle = THEME.cardHighlightBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = font(11.5, 600);
      ctx.fillStyle = THEME.ink;
      ctx.fillText('也可以把它放进陈列柜，腾出生态缸位置', cardX + pad + 10, cy + showcaseTipH * 0.5 + THEME.textYOffset);

      drawButton(ctx, showcaseRect, '移入陈列柜并放入新鱼', {
        variant: 'green',
        pressed: pressedId === 'modal:replaceShowcase',
        radius: 12,
        fontSize: 12.5,
        shadowOffset: 2,
      });
    }

    drawButton(ctx, cancelRect, '再想想', {
      variant: 'neutral',
      pressed: pressedId === 'modal:replaceConfirmCancel',
      radius: 12,
      fontSize: 13,
      shadowOffset: 2,
    });
    drawButton(ctx, confirmRect, '确认替换', {
      variant: 'orange',
      pressed: pressedId === 'modal:replaceConfirmOk',
      radius: 12,
      fontSize: 13,
      shadowOffset: 2,
    });
    ctx.restore();
  }

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [
    { id: 'modal:replaceConfirmCancel', rect: expandHitRect(cancelRect, 40), visualRect: cancelRect, onClick: actions.onCancel },
    { id: 'modal:replaceConfirmOk', rect: expandHitRect(confirmRect, 40), visualRect: confirmRect, onClick: actions.onConfirm },
  ];
  if (canShowcase && showcaseRect && actions.onMoveToShowcase) {
    hitTargets.unshift({
      id: 'modal:replaceShowcase',
      rect: expandHitRect(showcaseRect, 40),
      visualRect: showcaseRect,
      onClick: actions.onMoveToShowcase,
    });
  }

  return { active: true, hitTargets };
}
