// @ts-check
/**
 * GEM-17：招财猫自动钓鱼鱼篓界面（可滚动列表：稀有度/体长/金色/特大标记，单条放入生态缸或放生，底部全部放生）
 */
import { AUTO_FISHING, getSizeTier, getSpeciesById } from '../core/catfishData.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import {
  drawDashedLine,
  drawStickerRect,
  expandHitRect,
  fitText,
  intersectRect,
  measureTextWidth,
  roundRectPath,
} from './canvasUtils.js?v=e72585b2';
import { drawBadge, drawButton, drawRarityBadge } from './widgets.js?v=e72585b2';

const ROW_H = 58;
const GOLDEN_BG = '#ffe08a';
const GOLDEN_TEXT = '#7a4a00';
const HUGE_BG = '#e4f0ff';
const HUGE_TEXT = '#275dad';

/**
 * 绘制鱼篓弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   active: boolean,
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onClose: () => void,
 *     onKeepFish: (uid: string) => void,
 *     onReleaseFish: (uid: string) => void,
 *     onReleaseAll: () => void,
 *   }
 * }} opts
 */
export function drawBasketModal(ctx, opts) {
  const { active, state, layout, scrollView, pressedId, paint = true, actions } = opts;
  if (!active) {
    return { active: false, modalRect: null, viewportRect: null, hitTargets: [] };
  }

  const basket = Array.isArray(state.fishBasket) ? state.fishBasket : [];
  const cap = state.getBasketCapacity();
  const tankFull = state.aquarium.length >= state.getAquariumCapacity();

  const cardW = Math.min(layout.contentW - 24, 348);
  const pad = 14;
  const innerW = cardW - pad * 2;
  const headerH = 56;
  const footerH = basket.length > 0 ? 46 : 0;
  const maxListH = Math.max(120, Math.min(320, layout.height - 130 - headerH - footerH - pad * 2));
  const contentH = basket.length > 0 ? basket.length * ROW_H : 88;
  const listH = Math.min(maxListH, contentH);
  const cardH = pad + headerH + 6 + listH + (footerH > 0 ? 8 + footerH : 0) + pad;
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = Math.max(16, (layout.height - cardH) * 0.5);
  const modalRect = { x: cardX, y: cardY, w: cardW, h: cardH };
  const viewportRect = { x: cardX + pad, y: cardY + pad + headerH + 6, w: innerW, h: listH };

  scrollView.setMetrics(listH, contentH);

  const closeSize = 28;
  const closeRect = { x: cardX + cardW - pad - closeSize, y: cardY + pad + 4, w: closeSize, h: closeSize };
  const releaseAllRect =
    basket.length > 0
      ? { x: cardX + pad, y: cardY + cardH - pad - 38, w: innerW, h: 38 }
      : null;

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [
    { id: 'modal:basketClose', rect: expandHitRect(closeRect, 40), visualRect: closeRect, onClick: actions.onClose },
  ];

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

    const headCy = cardY + pad + 19;
    ctx.font = font(16, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`挂机鱼篓 (${basket.length}/${cap})`, cardX + pad, headCy + THEME.textYOffset);
    ctx.font = font(11, 600);
    ctx.fillStyle = THEME.inkSoft;
    ctx.fillText(AUTO_FISHING.legendaryHint, cardX + pad, headCy + 24 + THEME.textYOffset);

    drawButton(ctx, closeRect, '×', {
      variant: 'neutral',
      pressed: pressedId === 'modal:basketClose',
      radius: 14,
      fontSize: 15,
      shadowOffset: 1.5,
      lineWidth: 1.6,
    });
    drawDashedLine(ctx, cardX + pad, cardY + pad + headerH, cardX + cardW - pad, cardY + pad + headerH, THEME.divider, 1.4);

    ctx.save();
    roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
    ctx.clip();
  }

  if (basket.length === 0) {
    if (paint) {
      ctx.font = font(12.5, 500);
      ctx.fillStyle = THEME.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `鱼篓空空如也，停在钓鱼页 ${AUTO_FISHING.idleSeconds} 秒不操作会自动钓鱼`,
        viewportRect.x + viewportRect.w * 0.5,
        viewportRect.y + viewportRect.h * 0.5 + THEME.textYOffset
      );
    }
  } else {
    for (let i = 0; i < basket.length; i++) {
      const fish = basket[i];
      const rowY = viewportRect.y + i * ROW_H - scrollView.offset;
      if (rowY + ROW_H < viewportRect.y || rowY > viewportRect.y + viewportRect.h) continue;

      const sp = getSpeciesById(fish.speciesId);
      const isHuge = getSizeTier(sp, fish.cm).id === 'huge';
      const relW = 48;
      const keepW = 68;
      const btnH = 28;
      const btnY = rowY + (ROW_H - btnH) * 0.5;
      const relRect = { x: viewportRect.x + viewportRect.w - relW, y: btnY, w: relW, h: btnH };
      const keepRect = { x: relRect.x - 6 - keepW, y: btnY, w: keepW, h: btnH };
      const keepId = `modal:basketKeep:${fish.uid}`;
      const relId = `modal:basketRelease:${fish.uid}`;

      if (paint) {
        if (i > 0) {
          drawDashedLine(ctx, viewportRect.x, rowY, viewportRect.x + viewportRect.w, rowY, THEME.divider, 1.2);
        }
        const maxLeftW = Math.max(60, keepRect.x - 8 - viewportRect.x);
        const rSize = drawRarityBadge(ctx, 0, 0, sp.rarity, { compact: true, paint: false });
        ctx.font = font(12.5, 700);
        const fittedName = fitText(ctx, sp.name, Math.max(40, maxLeftW - rSize.w - 5), 12.5);
        ctx.fillStyle = THEME.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fittedName, viewportRect.x, rowY + 18 + THEME.textYOffset);
        const badgeX = viewportRect.x + measureTextWidth(ctx, fittedName, 12.5) + 5;
        if (badgeX + rSize.w <= viewportRect.x + maxLeftW + 2) {
          drawRarityBadge(ctx, badgeX, rowY + 18 - rSize.h * 0.5, sp.rarity, { compact: true });
        }

        // 第二行：体长 + 金色 / 特大标记
        let metaX = viewportRect.x;
        const line2Y = rowY + 42;
        const cmStr = `${fish.cm} cm`;
        ctx.font = font(11, 600);
        ctx.fillStyle = THEME.inkSoft;
        ctx.fillText(cmStr, metaX, line2Y + THEME.textYOffset);
        metaX += measureTextWidth(ctx, cmStr, 11) + 6;
        if (fish.golden) {
          const gSize = drawBadge(ctx, 0, 0, '金色', { bg: GOLDEN_BG, color: GOLDEN_TEXT, paint: false });
          if (metaX + gSize.w <= viewportRect.x + maxLeftW) {
            drawBadge(ctx, metaX, line2Y - gSize.h * 0.5, '金色', { bg: GOLDEN_BG, color: GOLDEN_TEXT });
            metaX += gSize.w + 4;
          }
        }
        if (isHuge) {
          const hSize = drawBadge(ctx, 0, 0, '特大', { bg: HUGE_BG, color: HUGE_TEXT, paint: false });
          if (metaX + hSize.w <= viewportRect.x + maxLeftW) {
            drawBadge(ctx, metaX, line2Y - hSize.h * 0.5, '特大', { bg: HUGE_BG, color: HUGE_TEXT });
          }
        }

        drawButton(ctx, keepRect, tankFull ? '缸已满' : '放入缸', {
          variant: 'green',
          pressed: pressedId === keepId,
          disabled: tankFull,
          radius: 9,
          fontSize: 10.5,
          shadowOffset: 1.4,
          lineWidth: 1.5,
        });
        drawButton(ctx, relRect, '放生', {
          variant: 'orange',
          pressed: pressedId === relId,
          radius: 9,
          fontSize: 10.5,
          shadowOffset: 1.4,
          lineWidth: 1.5,
        });
      }

      if (!tankFull) {
        const keepClip = intersectRect(expandHitRect(keepRect, 36), viewportRect);
        if (keepClip) {
          hitTargets.push({
            id: keepId,
            rect: keepClip,
            visualRect: keepRect,
            onClick: () => actions.onKeepFish(fish.uid),
          });
        }
      }
      const relClip = intersectRect(expandHitRect(relRect, 36), viewportRect);
      if (relClip) {
        hitTargets.push({
          id: relId,
          rect: relClip,
          visualRect: relRect,
          onClick: () => actions.onReleaseFish(fish.uid),
        });
      }
    }
  }

  if (paint) {
    ctx.restore();
    scrollView.drawScrollbar(ctx, { x: cardX, y: viewportRect.y, w: cardW, h: viewportRect.h });
    if (releaseAllRect) {
      drawButton(ctx, releaseAllRect, `全部放生 (${basket.length} 条)`, {
        variant: 'orange',
        pressed: pressedId === 'modal:basketReleaseAll',
        radius: 12,
        fontSize: 13,
        shadowOffset: 2,
      });
    }
    ctx.restore();
  }

  if (releaseAllRect) {
    hitTargets.push({
      id: 'modal:basketReleaseAll',
      rect: releaseAllRect,
      visualRect: releaseAllRect,
      onClick: actions.onReleaseAll,
    });
  }

  return { active: true, modalRect, viewportRect, hitTargets };
}
