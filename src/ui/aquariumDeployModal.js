// @ts-check
import { CATFISH_SPECIES, RARITY_META } from '../core/catfishData.js?v=e72585b2';
import { drawCatfish } from '../render/catfishDraw.js?v=e72585b2';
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
import { drawButton } from './widgets.js?v=e72585b2';

const ROW_H = 56;

/**
 * 本地调试专用的全鱼种生态缸投放选择器。
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   active: boolean,
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   totalTime: number,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: { onClose: () => void, onDeploy: (speciesId: string) => void },
 * }} opts
 */
export function drawAquariumDeployModal(ctx, opts) {
  const { active, state, layout, scrollView, totalTime, pressedId, paint = true, actions } = opts;
  if (!active) return { active: false, modalRect: null, viewportRect: null, hitTargets: [] };

  const cardW = Math.min(layout.contentW - 24, 348);
  const pad = 14;
  const innerW = cardW - pad * 2;
  const headerH = 58;
  const footerH = 36;
  const maxListH = Math.max(120, Math.min(330, layout.height - 136 - headerH - footerH - pad * 2));
  const contentH = CATFISH_SPECIES.length * ROW_H;
  const listH = Math.min(maxListH, contentH);
  const cardH = pad + headerH + 8 + listH + 8 + footerH + pad;
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = Math.max(16, (layout.height - cardH) * 0.5);
  const modalRect = { x: cardX, y: cardY, w: cardW, h: cardH };
  const viewportRect = { x: cardX + pad, y: cardY + pad + headerH + 8, w: innerW, h: listH };
  const closeRect = { x: cardX + cardW - pad - 30, y: cardY + pad + 2, w: 30, h: 30 };
  const footerRect = { x: cardX + pad, y: cardY + cardH - pad - footerH, w: innerW, h: footerH };
  const tankFull = state.aquarium.length >= state.getAquariumCapacity();

  scrollView.setMetrics(listH, contentH);

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [{
    id: 'modal:deploy:close',
    rect: expandHitRect(closeRect, 40),
    visualRect: closeRect,
    onClick: actions.onClose,
  }];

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

    const headY = cardY + pad + 15;
    ctx.font = font(16, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('选择喵鱼投放', cardX + pad, headY + THEME.textYOffset);
    ctx.font = font(11, 500);
    ctx.fillStyle = THEME.inkSoft;
    ctx.fillText(`${CATFISH_SPECIES.length} 种 · 不计捕获 · 不点亮图鉴`, cardX + pad, headY + 21 + THEME.textYOffset);
    drawButton(ctx, closeRect, '×', {
      variant: 'neutral',
      pressed: pressedId === 'modal:deploy:close',
      radius: 14,
      fontSize: 15,
      shadowOffset: 1.5,
      lineWidth: 1.6,
    });
    drawDashedLine(ctx, cardX + pad, cardY + pad + headerH, cardX + cardW - pad,
      cardY + pad + headerH, THEME.divider, 1.4);

    ctx.save();
    roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
    ctx.clip();
  }

  for (let i = 0; i < CATFISH_SPECIES.length; i++) {
    const species = CATFISH_SPECIES[i];
    const rowY = viewportRect.y + i * ROW_H - scrollView.offset;
    if (rowY + ROW_H < viewportRect.y || rowY > viewportRect.y + viewportRect.h) continue;

    const artX = viewportRect.x + 3;
    const artY = rowY + 5;
    const artW = 42;
    const artH = 44;
    const buttonRect = { x: viewportRect.x + viewportRect.w - 55, y: rowY + 14, w: 52, h: 28 };
    const nameX = artX + artW + 7;
    const nameMaxW = Math.max(40, buttonRect.x - 8 - nameX);
    const cm = Math.round(((species.minCm + species.maxCm) * 0.5) * 10) / 10;
    const id = `modal:deploy:${species.id}`;

    if (paint) {
      if (i > 0) drawDashedLine(ctx, viewportRect.x, rowY, viewportRect.x + viewportRect.w, rowY,
        THEME.divider, 1.1);
      drawStickerRect(ctx, {
        x: artX,
        y: artY,
        w: artW,
        h: artH,
        r: 9,
        fill: THEME.previewWaterBg,
        stroke: THEME.divider,
        lineWidth: 1,
        shadowOffset: 0,
      });
      drawCatfish(ctx, species, artX + artW * 0.5, artY + artH * 0.52, 0.48, totalTime, 1);

      ctx.font = font(12.5, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, species.name, nameMaxW, 12.5), nameX, rowY + 18 + THEME.textYOffset);

      const metaW = Math.max(24, buttonRect.x - 6 - nameX);
      ctx.font = font(10.5, 500);
      ctx.fillStyle = THEME.inkSoft;
      ctx.fillText(fitText(ctx, `${RARITY_META[species.rarity].label} · ${cm}cm`, metaW, 10.5),
        nameX, rowY + 37 + THEME.textYOffset);

      drawButton(ctx, buttonRect, tankFull ? '缸满' : '投放', {
        variant: 'green',
        pressed: pressedId === id,
        disabled: tankFull,
        radius: 9,
        fontSize: 10.5,
        shadowOffset: 1.3,
        lineWidth: 1.5,
      });
    }

    if (!tankFull) {
      const hitRect = intersectRect(expandHitRect(buttonRect, 40), viewportRect);
      if (hitRect) hitTargets.push({ id, rect: hitRect, visualRect: buttonRect, onClick: () => actions.onDeploy(species.id) });
    }
  }

  if (paint) {
    ctx.restore();
    scrollView.drawScrollbar(ctx, { x: cardX, y: viewportRect.y, w: cardW, h: viewportRect.h });
    ctx.font = font(11, 600);
    ctx.fillStyle = tankFull ? THEME.ink : THEME.inkSoft;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tankFull ? '生态缸已满，先腾出位置' : '只写入开发版存档',
      footerRect.x + footerRect.w / 2, footerRect.y + footerRect.h / 2 + THEME.textYOffset);
    ctx.restore();
  }

  return { active: true, modalRect, viewportRect, hitTargets };
}
