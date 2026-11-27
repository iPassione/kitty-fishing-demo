// @ts-check
/**
 * 生态缸底部信息栏（折叠态 44px + 向上展开态最大 185px 可滚动列表）
 * 对齐 docs/UI_SPEC.md 7.5 节。
 */
import { getSpeciesById } from '../core/catfishData.js';
import { THEME, font } from './theme.js';
import {
  drawDashedLine,
  drawStickerRect,
  expandHitRect,
  fitText,
  fmtCountdown,
  intersectRect,
  measureTextWidth,
  roundRectPath,
  wrapText,
} from './canvasUtils.js';
import { drawUiIcon } from './icons.js';
import { drawBadge, drawButton } from './widgets.js';

const HEAD_H = 44;
const ROW_H = 34;

/**
 * 绘制生态缸底栏
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js').GameState,
 *   layout: import('./layout.js').UiLayout,
 *   expanded: boolean,
 *   scrollView: import('./scrollView.js').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onToggleExpand: () => void,
 *     onReleaseFish: (uid: string) => void,
 *     onFeedAquarium?: () => void,
 *     onUpgradeAquarium?: () => void,
 *   }
 * }} opts
 */
export function drawAquariumBar(ctx, opts) {
  const { state, layout, expanded, scrollView, pressedId, paint = true, actions } = opts;

  const barX = layout.innerX;
  const barW = layout.innerW;
  const barBottom = layout.tabBarY - 10;
  const maxBodyH = Math.min(185, Math.max(76, barBottom - layout.drawerTop - HEAD_H));

  // 预排版展开态内容以确定精确高度
  const padX = 12;
  const bodyInnerW = barW - padX * 2;
  const decor = state.getEquippedDecor();
  const bonds = state.getActiveBonds();

  /** @type {Array<{ text: string, iconId: string | null, x: number, y: number, w: number, h: number }>} */
  const tagChips = [];
  let tagBlockH = 0;

  if (expanded) {
    /** @type {Array<{ text: string, iconId: string | null }>} */
    const rawTags = [];
    if (decor) {
      rawTags.push({ text: `摆件：${decor.name}（${decor.desc}）`, iconId: 'decor' });
    }
    for (const b of bonds) {
      rawTags.push({ text: `${b.name}：${b.desc}`, iconId: 'sparkle' });
    }
    if (rawTags.length > 0) {
      let cx = 0;
      let cy = 0;
      for (const item of rawTags) {
        const size = drawBadge(ctx, 0, 0, item.text, {
          iconId: item.iconId,
          maxWidth: bodyInnerW,
          paint: false,
        });
        if (cx > 0 && cx + size.w > bodyInnerW) {
          cx = 0;
          cy += 24;
        }
        tagChips.push({ text: item.text, iconId: item.iconId, x: cx, y: cy, w: size.w, h: size.h });
        cx += size.w + 6;
      }
      tagBlockH = cy + 20;
    } else {
      ctx.font = font(11, 500);
      const hintLines = wrapText(ctx, '放入特定喵鱼组合可激活羁绊（如大橘+三花）', bodyInnerW, 2, 11);
      tagBlockH = Math.max(18, hintLines.length * 15);
    }
  }

  // DEV-04：投喂猫猫鱼粮 + 生态缸扩容操作行
  const ACTION_H = 32;
  const feedStatus =
    typeof state.canFeedAquarium === 'function' ? state.canFeedAquarium() : { ok: false, reason: 'no_food' };
  const buffActive = typeof state.isFeedBuffActive === 'function' ? state.isFeedBuffActive() : false;
  const buffRemaining =
    typeof state.getFeedBuffRemainingSeconds === 'function' ? state.getFeedBuffRemainingSeconds() : 0;
  const nextUpgrade = typeof state.getNextCapacityUpgrade === 'function' ? state.getNextCapacityUpgrade() : null;
  const capacity = Math.max(1, Math.floor(Number(state.getAquariumCapacity?.()) || 6));
  const canUpgrade = Boolean(
    nextUpgrade && state.shells >= nextUpgrade.costShells && state.purrCoins >= nextUpgrade.costPurr
  );
  const actionBlockH = expanded ? ACTION_H + 20 : 0;
  const statusText = buffActive
    ? `饱腹增产 +35% · 剩余 ${fmtCountdown(buffRemaining)}`
    : feedStatus.ok
      ? '投喂 1 份猫猫鱼粮：产出 +35%，持续 10 分钟'
      : feedStatus.reason === 'empty_tank'
        ? '生态缸里还没有喵鱼，先钓一条再来投喂'
        : feedStatus.reason === 'buff_full'
          ? '饱腹增产还剩很久，等快结束再投喂更划算'
          : '鱼粮不足，去工坊买一包猫猫鱼粮吧';

  const listTopOffset = actionBlockH + tagBlockH + 10;
  const fishCount = state.aquarium.length;
  const listH = fishCount > 0 ? fishCount * ROW_H : 32;
  const totalContentH = expanded ? 8 + listTopOffset + listH + 6 : 0;
  const bodyH = expanded ? Math.min(maxBodyH, totalContentH) : 0;
  const barH = HEAD_H + bodyH;
  const barY = barBottom - barH;
  const barRect = { x: barX, y: barY, w: barW, h: barH };

  scrollView.setMetrics(bodyH, totalContentH);

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];

  if (paint) {
    drawStickerRect(ctx, {
      x: barRect.x,
      y: barRect.y,
      w: barRect.w,
      h: barRect.h,
      r: 16,
      fill: THEME.paperAlpha,
      stroke: THEME.ink,
      lineWidth: 2,
      shadowOffset: 2.5,
    });
  }

  // 头部栏（44px）
  const headCy = barY + HEAD_H * 0.5;
  const toggleLabel = expanded ? '收起' : '详情';
  const toggleW = 64;
  const toggleH = 26;
  const toggleRect = {
    x: barX + barW - padX - toggleW,
    y: headCy - toggleH * 0.5,
    w: toggleW,
    h: toggleH,
  };

  if (paint) {
    const iconSize = 18;
    drawUiIcon(ctx, 'tab_aquarium', barX + padX + iconSize * 0.5, headCy, iconSize);

    const rateText = `${state.getPurrPerMinute()}/分`;
    ctx.font = font(12, 700);
    const rateW = measureTextWidth(ctx, rateText, 12);
    const rateX = toggleRect.x - 8 - rateW;

    const titleX = barX + padX + iconSize + 6;
    const titleMaxW = Math.max(40, rateX - 8 - titleX);
    ctx.font = font(13, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      fitText(ctx, `生态缸 (${state.aquarium.length}/${capacity})`, titleMaxW, 13),
      titleX,
      headCy + THEME.textYOffset
    );

    ctx.font = font(12, 700);
    ctx.fillStyle = THEME.inkSoft;
    ctx.fillText(rateText, rateX, headCy + THEME.textYOffset);

    drawButton(
      ctx,
      toggleRect,
      [
        { type: 'text', text: toggleLabel, weight: 700 },
        { type: 'icon', id: expanded ? 'chevron_down' : 'chevron_up', size: 11, color: THEME.ink },
      ],
      {
        variant: 'neutral',
        pressed: pressedId === 'aq:toggle',
        radius: 13,
        fontSize: 11,
        shadowOffset: 1.5,
        lineWidth: 1.6,
      }
    );
  }

  hitTargets.push({
    id: 'aq:toggle',
    rect: expandHitRect(toggleRect, 40, barRect),
    visualRect: toggleRect,
    onClick: actions.onToggleExpand,
  });

  const viewportRect = {
    x: barX + padX,
    y: barY + HEAD_H,
    w: barW - padX * 2,
    h: bodyH,
  };

  if (expanded && bodyH > 0) {
    if (paint) {
      drawDashedLine(ctx, barX + padX, barY + HEAD_H, barX + barW - padX, barY + HEAD_H, THEME.divider, 1.5);
      ctx.save();
      roundRectPath(ctx, barX + 2, viewportRect.y, barW - 4, viewportRect.h - 2, 12);
      ctx.clip();
    }

    const baseY = viewportRect.y + 8 - scrollView.offset;

    // 操作行：投喂猫猫鱼粮 / 生态缸扩容
    const actionY = baseY;
    const actionGap = 8;
    const actionW = (viewportRect.w - actionGap) * 0.5;
    const feedRect = { x: viewportRect.x, y: actionY, w: actionW, h: ACTION_H };
    const upgradeRect = {
      x: viewportRect.x + actionW + actionGap,
      y: actionY,
      w: actionW,
      h: ACTION_H,
    };

    if (paint) {
      drawButton(
        ctx,
        feedRect,
        [
          { type: 'text', text: `投喂 ×${state.fishFood}` },
          { type: 'icon', id: 'icon_fish_food', size: 13 },
        ],
        {
          variant: 'orange',
          pressed: pressedId === 'aq:feed',
          disabled: !feedStatus.ok,
          radius: 10,
          fontSize: 11,
          shadowOffset: 1.5,
          lineWidth: 1.8,
        }
      );
      drawButton(
        ctx,
        upgradeRect,
        nextUpgrade
          ? [
              { type: 'text', text: `扩容 ${nextUpgrade.costShells}` },
              { type: 'icon', id: 'icon_shell', size: 12 },
              { type: 'text', text: `${nextUpgrade.costPurr}` },
              { type: 'icon', id: 'icon_purr', size: 12 },
            ]
          : '已满 8 格',
        {
          variant: 'green',
          pressed: pressedId === 'aq:upgrade',
          disabled: !canUpgrade,
          radius: 10,
          fontSize: 11,
          shadowOffset: 1.5,
          lineWidth: 1.8,
        }
      );

      ctx.font = font(11, 500);
      ctx.fillStyle = buffActive ? THEME.badgeNewText : THEME.inkMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        fitText(ctx, statusText, viewportRect.w, 11),
        viewportRect.x,
        actionY + ACTION_H + 11 + THEME.textYOffset
      );
    }

    const feedHit = intersectRect(expandHitRect(feedRect, 40), viewportRect);
    if (feedHit && feedStatus.ok) {
      hitTargets.push({
        id: 'aq:feed',
        rect: feedHit,
        visualRect: feedRect,
        onClick: () => actions.onFeedAquarium?.(),
      });
    }
    const upgradeHit = intersectRect(expandHitRect(upgradeRect, 40), viewportRect);
    if (upgradeHit && canUpgrade) {
      hitTargets.push({
        id: 'aq:upgrade',
        rect: upgradeHit,
        visualRect: upgradeRect,
        onClick: () => actions.onUpgradeAquarium?.(),
      });
    }

    if (paint) {
      const tagsY = baseY + actionBlockH;
      if (tagChips.length > 0) {
        for (const chip of tagChips) {
          drawBadge(ctx, viewportRect.x + chip.x, tagsY + chip.y, chip.text, {
            bg: THEME.badgeNewBg,
            color: THEME.badgeNewText,
            iconId: chip.iconId,
            iconColor: THEME.badgeNewText,
          });
        }
      } else {
        ctx.font = font(11, 500);
        const hintLines = wrapText(ctx, '放入特定喵鱼组合可激活羁绊（如大橘+三花）', bodyInnerW, 2, 11);
        ctx.fillStyle = THEME.inkMuted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        hintLines.forEach((line, idx) => {
          ctx.fillText(line, viewportRect.x, tagsY + 8 + idx * 15 + THEME.textYOffset);
        });
      }
    }

    const listStartY = baseY + listTopOffset;
    if (fishCount === 0) {
      if (paint) {
        ctx.font = font(12, 500);
        ctx.fillStyle = THEME.inkMuted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          fitText(ctx, '生态缸还是空的，快去垂钓哄几只喵鱼进来吧~', bodyInnerW, 12),
          viewportRect.x,
          listStartY + 14 + THEME.textYOffset
        );
      }
    } else {
      for (let i = 0; i < fishCount; i++) {
        const fish = state.aquarium[i];
        const rowY = listStartY + i * ROW_H;
        if (rowY + ROW_H < viewportRect.y || rowY > viewportRect.y + viewportRect.h) continue;

        const btnW = 52;
        const btnH = 26;
        const btnRect = {
          x: viewportRect.x + viewportRect.w - btnW - 4,
          y: rowY + (ROW_H - btnH) * 0.5,
          w: btnW,
          h: btnH,
        };
        const hitId = `aq:release:${fish.uid}`;

        if (paint) {
          drawDashedLine(ctx, viewportRect.x, rowY, viewportRect.x + viewportRect.w, rowY, THEME.divider, 1.2);
          const sp = getSpeciesById(fish.speciesId);
          const nameStr = `${sp.name} (${fish.cm}cm)`;
          const maxTextW = Math.max(40, btnRect.x - 8 - viewportRect.x);
          ctx.font = font(12, 600);
          ctx.fillStyle = THEME.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            fitText(ctx, nameStr, maxTextW, 12),
            viewportRect.x,
            rowY + ROW_H * 0.5 + THEME.textYOffset
          );

          drawButton(ctx, btnRect, '放生', {
            variant: 'green',
            pressed: pressedId === hitId,
            radius: 9,
            fontSize: 11,
            shadowOffset: 1.5,
            lineWidth: 1.8,
          });
        }

        const clipped = intersectRect(expandHitRect(btnRect, 40), viewportRect);
        if (clipped) {
          hitTargets.push({
            id: hitId,
            rect: clipped,
            visualRect: btnRect,
            onClick: () => actions.onReleaseFish(fish.uid),
          });
        }
      }
    }

    if (paint) {
      ctx.restore();
      scrollView.drawScrollbar(ctx, { x: barX, y: viewportRect.y, w: barW, h: viewportRect.h });
    }
  }

  return { barRect, viewportRect, hitTargets };
}
