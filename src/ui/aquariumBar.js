// @ts-check
import { FISH_PERSONALITIES } from '../core/fishPersonalities.js?v=e72585b2';
/**
 * 生态缸底部信息栏（折叠态 44px + 向上展开态最大 185px 可滚动列表）
 * 对齐 docs/UI_SPEC.md 7.5 节。
 */
import { AQUARIUM_AFFECTION, SHOWCASE, getSpeciesById } from '../core/catfishData.js?v=e72585b2';
import { affectionLevel } from '../core/aquariumLife.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import {
  drawDashedLine,
  fmtNum,
  drawStickerRect,
  expandHitRect,
  fitText,
  fmtCountdown,
  intersectRect,
  measureTextWidth,
  resolveButtonColors,
  roundRectPath,
  wrapText,
} from './canvasUtils.js?v=e72585b2';
import { drawUiIcon } from './icons.js?v=e72585b2';
import { drawBadge, drawButton, drawInlinePartsCentered, drawRarityBadge } from './widgets.js?v=e72585b2';

const HEAD_H = 44;
const ROW_H = 64;
const SHOWCASE_ROW_H = 48;
const BONUS_LINE_H = 20;

/**
 * 在双行投喂按钮下方绘制高对比度「整缸 / 单条」作用域小胶囊副标
 * 使用实心浅纸底（#fffaf0 / #f2eadc）+ 深棕墨字（#5c4636，对比度 > 7:1），拉开主副行层级
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {string} text
 * @param {boolean} disabled
 * @param {number} [pillW]
 * @param {number} [pillH]
 */
function drawScopeSubPill(ctx, cx, cy, text, disabled, pillW = 34, pillH = 13) {
  ctx.save();
  roundRectPath(ctx, cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, pillH * 0.5);
  ctx.fillStyle = disabled ? THEME.cardLockedBg : THEME.paper;
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(92, 70, 54, 0.28)' : 'rgba(140, 83, 25, 0.32)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.font = font(10, 700);
  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + THEME.textYOffset);
  ctx.restore();
}

/** 0.35 → "+35%" @param {number} v */
function pctText(v) {
  return `+${Math.round(v * 100)}%`;
}

/** 7.25 → "7.3"、6 → "6" @param {number} v */
function oneDecimal(v) {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * 绘制生态缸底栏
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   expanded: boolean,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   debugToolsEnabled?: boolean,
 *   adsAvailable?: boolean,
 *   keyboardAvailable?: boolean,
 *   actions: {
 *     onToggleExpand: () => void,
 *     onReleaseFish: (uid: string) => void,
 *     onFeedFish?: (uid: string) => void,
 *     onRandomNameFish?: (uid: string) => void,
 *     onCustomNameFish?: (uid: string) => void,
 *     onAdOffer?: (kind: string, arg?: any) => void,
 *     onFeedAquarium?: () => void,
 *     onUpgradeAquarium?: () => void,
 *     onShowcaseFish?: (uid: string) => void,
 *     onReturnShowcaseFish?: (uid: string) => void,
 *     onBuyShowcaseSlot?: () => void,
 *     onOpenHelp?: (topic: 'affection') => void,
 *     onOpenDebugFishPicker?: () => void,
 *   }
 * }} opts
 */
export function drawAquariumBar(ctx, opts) {
  const {
    state,
    layout,
    expanded,
    scrollView,
    pressedId,
    paint = true,
    debugToolsEnabled = false,
    actions,
    adsAvailable = false,
    keyboardAvailable = true,
  } = opts;
  // M3-05：广告可用且奖励今天还有次数时，置灰的按钮换成“看广告”入口
  const adOk = (/** @type {any} */ kind, /** @type {any} */ arg) =>
    adsAvailable && typeof state.canUseAdReward === 'function' && state.canUseAdReward(kind, arg).ok;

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

  // DEV-04 / GEM-24：投喂猫猫鱼粮（带高对比度「整缸」胶囊副标）+ 生态缸扩容操作行
  const ACTION_H = 40;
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
      ? '撒 1 份猫猫鱼粮：整缸产出 +35%，持续 10 分钟'
      : feedStatus.reason === 'empty_tank'
        ? '生态缸里还没有喵鱼，先钓一条再来撒鱼粮'
        : feedStatus.reason === 'buff_full'
          ? '饱腹增产还剩很久，等快结束再撒鱼粮更划算'
          : '鱼粮不足，去工坊买一包猫猫鱼粮吧';

  const fishCount = state.aquarium.length;
  // 每条鱼的产出明细与共用加成（M3：生态缸详情页标注每条鱼的产出）
  const breakdown = typeof state.getAquariumPurrBreakdown === 'function' ? state.getAquariumPurrBreakdown() : [];
  const bonus = typeof state.getPurrBonusBreakdown === 'function' ? state.getPurrBonusBreakdown() : null;
  const bonusParts = bonus
    ? [
        bonus.bonds > 0 ? `羁绊 ${pctText(bonus.bonds)}` : '',
        bonus.decor > 0 ? `摆件 ${pctText(bonus.decor)}` : '',
        bonus.feed > 0 ? `撒鱼粮 ${pctText(bonus.feed)}` : '',
      ].filter(Boolean)
    : [];
  const bonusText =
    bonus && bonus.total > 0 ? `产出加成 ${pctText(bonus.total)}（${bonusParts.join(' · ')}）` : '当前没有产出加成';
  const bonusLineH = expanded && fishCount > 0 && bonus ? BONUS_LINE_H : 0;
  const listTopOffset = actionBlockH + tagBlockH + 10 + bonusLineH;
  const listH = fishCount > 0 ? fishCount * ROW_H : 32;
  // M3-08 收藏陈列柜：标题行 + 展出的鱼 + 扩建按钮行（扩满后没有）
  const showcase = Array.isArray(state.showcase) ? state.showcase : [];
  const showcaseSlots = Number(state.showcaseSlots) || 0;
  const nextSlotCost = typeof state.getNextShowcaseSlotCost === 'function' ? state.getNextShowcaseSlotCost() : null;
  const showcaseRows = typeof state.getShowcasePurrBreakdown === 'function' ? state.getShowcasePurrBreakdown() : [];
  const SHOWCASE_HEAD_H = 30;
  const SHOWCASE_BUY_H = 40;
  const showcaseH = SHOWCASE_HEAD_H + showcase.length * SHOWCASE_ROW_H + (nextSlotCost !== null ? SHOWCASE_BUY_H : 0);
  const totalContentH = expanded ? 8 + listTopOffset + listH + 6 + showcaseH : 0;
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
  const deployW = 54;
  const deployGap = 6;
  const deployRect = debugToolsEnabled
    ? { x: toggleRect.x - deployGap - deployW, y: headCy - toggleH * 0.5, w: deployW, h: toggleH }
    : null;

  if (paint) {
    const iconSize = 18;
    drawUiIcon(ctx, 'tab_aquarium', barX + padX + iconSize * 0.5, headCy, iconSize);

    const rateText = `${state.getPurrPerMinute()}/分`;
    ctx.font = font(12, 700);
    const rateW = measureTextWidth(ctx, rateText, 12);
    const showRate = !(debugToolsEnabled && barW < 310);
    const rateRight = deployRect ? deployRect.x - 8 : toggleRect.x - 8;
    const rateX = rateRight - (showRate ? rateW : 0);

    const titleX = barX + padX + iconSize + 6;
    const titleMaxW = Math.max(40, rateX - (showRate ? 8 : 0) - titleX);
    ctx.font = font(13, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      fitText(ctx, `生态缸 (${state.aquarium.length}/${capacity})`, titleMaxW, 13),
      titleX,
      headCy + THEME.textYOffset
    );

    if (showRate) {
      ctx.font = font(12, 700);
      ctx.fillStyle = THEME.inkSoft;
      ctx.fillText(rateText, rateX, headCy + THEME.textYOffset);
    }

    if (deployRect) {
      drawButton(ctx, deployRect, '投放', {
        variant: 'green',
        pressed: pressedId === 'aq:debugDeploy',
        radius: 13,
        fontSize: 11,
        shadowOffset: 1.5,
        lineWidth: 1.6,
      });
    }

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
  if (deployRect) {
    hitTargets.push({
      id: 'aq:debugDeploy',
      rect: expandHitRect(deployRect, 40, barRect),
      visualRect: deployRect,
      onClick: () => actions.onOpenDebugFishPicker?.(),
    });
  }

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

    // 不能投喂（没鱼粮、增产快满）时，可以看广告直接加满到 30 分钟；全状态保留“整缸”副标
    const fillByAd = !feedStatus.ok && adOk('fill_feed_buff');
    if (paint) {
      const feedPressed = pressedId === (fillByAd ? 'aq:ad:fill_feed_buff' : 'aq:feed');
      const feedDisabled = !feedStatus.ok && !fillByAd;
      drawButton(ctx, feedRect, '', {
        variant: 'orange',
        pressed: feedPressed,
        disabled: feedDisabled,
        radius: 10,
        fontSize: 11,
        shadowOffset: 1.5,
        lineWidth: 1.8,
      });
      const { text: feedColor } = resolveButtonColors('orange', feedPressed, feedDisabled);
      const pressDy = feedPressed && !feedDisabled ? 1.5 : 0;
      if (fillByAd) {
        ctx.save();
        ctx.font = font(10.5, 700);
        ctx.fillStyle = feedColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          fitText(ctx, '▶ 看广告加满增产', feedRect.w - 10, 10.5),
          feedRect.x + feedRect.w * 0.5,
          feedRect.y + 12 + pressDy + THEME.textYOffset
        );
        ctx.restore();
      } else {
        drawInlinePartsCentered(
          ctx,
          [
            { type: 'text', text: `撒鱼粮 ×${state.fishFood}` },
            { type: 'icon', id: 'icon_fish_food', size: 12 },
          ],
          feedRect.x + feedRect.w * 0.5,
          feedRect.y + 12 + pressDy,
          11,
          feedColor,
          3,
          700
        );
      }
      drawScopeSubPill(ctx, feedRect.x + feedRect.w * 0.5, feedRect.y + 28.5 + pressDy, '整缸', feedDisabled, 34, 13);
      drawButton(
        ctx,
        upgradeRect,
        nextUpgrade
          ? [
              { type: 'text', text: `扩容 ${fmtNum(nextUpgrade.costShells)}` },
              { type: 'icon', id: 'icon_shell', size: 12 },
              { type: 'text', text: `${fmtNum(nextUpgrade.costPurr)}` },
              { type: 'icon', id: 'icon_purr', size: 12 },
            ]
          : `已满 ${capacity} 格`,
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
    } else if (feedHit && fillByAd) {
      hitTargets.push({
        id: 'aq:ad:fill_feed_buff',
        rect: feedHit,
        visualRect: feedRect,
        onClick: () => actions.onAdOffer?.('fill_feed_buff'),
      });
    }
    const upgradeHit = intersectRect(expandHitRect(upgradeRect, 40), viewportRect);
    if (upgradeHit && nextUpgrade) {
      hitTargets.push({
        id: 'aq:upgrade',
        rect: upgradeHit,
        visualRect: upgradeRect,
        onClick: () => (canUpgrade ? actions.onUpgradeAquarium?.() : actions.onOpenShopTab?.('aquarium')),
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
    if (paint && bonusLineH > 0) {
      ctx.font = font(11, 600);
      ctx.fillStyle = bonus && bonus.total > 0 ? THEME.ink : THEME.inkMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        fitText(ctx, bonusText, bodyInnerW, 11),
        viewportRect.x,
        listStartY - bonusLineH * 0.5 + THEME.textYOffset
      );
    }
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

        const btnW = 48;
        const btnH = 24;
        const btnY = rowY + 6;
        const btnRect = {
          x: viewportRect.x + viewportRect.w - btnW - 2,
          y: btnY,
          w: btnW,
          h: btnH,
        };
        const hitId = `aq:release:${fish.uid}`;
        // M3-03 / GEM-24：单独喂这条鱼让它长大。全状态（可喂/消化中/跳过广告/缺鱼粮/已最大）常驻高对比度“单条”胶囊副标
        const feedId = `aq:feed:${fish.uid}`;
        const fishFeedRect = { x: btnRect.x - 62, y: rowY + 4, w: 58, h: 34 };
        // M3-08：巨型 / 金色个体且陈列柜有空位时，多一个“展出”按钮
        const showcaseOk = typeof state.canShowcase === 'function' && state.canShowcase(fish.uid).ok;
        const showcaseId = `aq:showcase:${fish.uid}`;
        const showcaseRect = { x: fishFeedRect.x - 46, y: btnY, w: 42, h: btnH };
        // GEM-02：亲密度 2 级以上可起名（随机名 + 可选平台键盘输入）
        const affLvl = affectionLevel(fish.affection);
        const affLabel = AQUARIUM_AFFECTION.labels[Math.max(0, Math.min(AQUARIUM_AFFECTION.labels.length - 1, affLvl - 1))] || '陌生';
        const canName = affLvl >= AQUARIUM_AFFECTION.nameLevel;
        const randomNameId = `aq:randomName:${fish.uid}`;
        const customNameId = `aq:rename:${fish.uid}`;
        const subBtnH = 21;
        const subBtnY = rowY + 40;
        const randomNameRect = {
          x: viewportRect.x + viewportRect.w - 50,
          y: subBtnY,
          w: 48,
          h: subBtnH,
        };
        const customNameRect = {
          x: randomNameRect.x - 48,
          y: subBtnY,
          w: 44,
          h: subBtnH,
        };

        const growth = typeof state.getFishGrowthInfo === 'function' ? state.getFishGrowthInfo(fish.uid) : null;
        const feedCheck = typeof state.canFeedFish === 'function' ? state.canFeedFish(fish.uid) : null;
        // 消化中且能看广告时，按钮变成“▶ 跳过”（看完立刻消化完）
        const skipByAd = feedCheck?.reason === 'cooldown' && adOk('skip_digest', fish.uid);
        const feedLabel = !feedCheck
          ? ''
          : skipByAd
            ? '▶ 跳过'
            : feedCheck.reason === 'cooldown'
              ? `饱 ${fmtCountdown(feedCheck.cooldownSeconds)}`
            : feedCheck.reason === 'max_size'
              ? '最大'
              : '喂大';

        if (paint) {
          drawDashedLine(ctx, viewportRect.x, rowY, viewportRect.x + viewportRect.w, rowY, THEME.divider, 1.2);
          const sp = getSpeciesById(fish.speciesId);
          const displayTitle = fish.name
            ? `${fish.name}·${fish.golden ? '金' : ''}${sp.name} (${fish.cm}cm)`
            : `${fish.golden ? '金色 ' : ''}${sp.name} (${fish.cm}cm)${growth?.isGiant ? ' 巨型' : ''}`;
          const maxTextW = Math.max(40, (showcaseOk ? showcaseRect.x : feedLabel ? fishFeedRect.x : btnRect.x) - 6 - viewportRect.x);
          const raritySize = drawRarityBadge(ctx, 0, 0, sp.rarity, { compact: true, paint: false });
          const rarityGap = 5;
          const trait = FISH_PERSONALITIES[fish.personality];
          const traitStyle = { iconId: 'trait_' + fish.personality, bg: '#e6e7d3', color: '#4e6247' };
          const traits = trait ? drawBadge(ctx, 0, 0, trait, { ...traitStyle, paint: false }).w + rarityGap : 0;
          const nameMaxW = Math.max(24, maxTextW - raritySize.w - rarityGap - traits);
          ctx.font = font(12, 600);
          const fittedTitle = fitText(ctx, displayTitle, nameMaxW, 12);
          ctx.fillStyle = THEME.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(fittedTitle, viewportRect.x, rowY + 17 + THEME.textYOffset);
          const traitX = viewportRect.x + measureTextWidth(ctx, fittedTitle, 12) + rarityGap;
          if (trait) drawBadge(ctx, traitX, rowY + 7, trait, traitStyle);
          const badgeX = traitX + traits;
          if (badgeX + raritySize.w <= viewportRect.x + maxTextW + 2) {
            drawRarityBadge(ctx, badgeX, rowY + 17 - raritySize.h * 0.5, sp.rarity, { compact: true });
          }

          // 第二行：亲密度小爱心 + 等级称呼 + 每分钟产出
          const heartY = rowY + 50;
          const heartSize = 10;
          const heartGap = 11;
          for (let hIdx = 0; hIdx < AQUARIUM_AFFECTION.thresholds.length; hIdx++) {
            const lit = hIdx < affLvl;
            drawUiIcon(ctx, lit ? 'heart' : 'heart_outline', viewportRect.x + 5 + hIdx * heartGap, heartY, heartSize, {
              color: lit ? '#f28482' : '#c9baa6',
              active: lit,
            });
          }
          const info = breakdown.find((b) => b.uid === fish.uid);
          const affX = viewportRect.x + AQUARIUM_AFFECTION.thresholds.length * heartGap + 4;
          ctx.font = font(10.5, 600);
          ctx.fillStyle = affLvl >= AQUARIUM_AFFECTION.bestFriendLevel ? '#c95c68' : THEME.inkSoft;
          ctx.fillText(affLabel, affX, heartY + THEME.textYOffset);

          if (info) {
            const affW = measureTextWidth(ctx, affLabel, 10.5);
            const detailX = affX + affW + 6;
            const subRightX = canName
              ? (keyboardAvailable ? customNameRect.x : randomNameRect.x) - 6
              : viewportRect.x + viewportRect.w;
            const maxDetailW = Math.max(30, subRightX - detailX);
            const detail = `+${oneDecimal(info.perMinute)}/分 · 基础 ${oneDecimal(info.basePurr)} × 体型 ${info.sizeFactor.toFixed(2)}${info.goldenFactor > 1 ? ` × 金色 ${info.goldenFactor}` : ''}`;
            ctx.font = font(10.5, 500);
            ctx.fillStyle = THEME.inkMuted;
            ctx.fillText(fitText(ctx, detail, maxDetailW, 10.5), detailX, heartY + THEME.textYOffset);
          }

          if (feedLabel) {
            const singleFeedPressed = pressedId === feedId || pressedId === `aq:ad:skip:${fish.uid}`;
            const singleFeedDisabled = !feedCheck?.ok && !skipByAd;
            drawButton(ctx, fishFeedRect, '', {
              variant: 'orange',
              pressed: singleFeedPressed,
              disabled: singleFeedDisabled,
              radius: 9,
              fontSize: 10,
              shadowOffset: 1.5,
              lineWidth: 1.6,
            });
            const { text: singleColor } = resolveButtonColors('orange', singleFeedPressed, singleFeedDisabled);
            const pressDy = singleFeedPressed && !singleFeedDisabled ? 1.5 : 0;
            ctx.save();
            ctx.fillStyle = singleColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = font(10.5, 700);
            ctx.fillText(
              fitText(ctx, feedLabel, fishFeedRect.w - 6, 10.5),
              fishFeedRect.x + fishFeedRect.w * 0.5,
              fishFeedRect.y + 10.5 + pressDy + THEME.textYOffset
            );
            ctx.restore();
            drawScopeSubPill(
              ctx,
              fishFeedRect.x + fishFeedRect.w * 0.5,
              fishFeedRect.y + 24.5 + pressDy,
              '单条',
              singleFeedDisabled,
              32,
              12.5
            );
          }
          if (showcaseOk) {
            drawButton(ctx, showcaseRect, '展出', {
              variant: 'neutral',
              pressed: pressedId === showcaseId,
              radius: 9,
              fontSize: 10.5,
              shadowOffset: 1.5,
              lineWidth: 1.6,
            });
          }
          drawButton(ctx, btnRect, '放生', {
            variant: 'green',
            pressed: pressedId === hitId,
            radius: 9,
            fontSize: 10.5,
            shadowOffset: 1.5,
            lineWidth: 1.6,
          });
          if (canName) {
            if (keyboardAvailable) {
              drawButton(ctx, customNameRect, fish.name ? '改名' : '起名', {
                variant: 'neutral',
                pressed: pressedId === customNameId,
                radius: 8,
                fontSize: 10,
                shadowOffset: 1.2,
                lineWidth: 1.5,
              });
            }
            drawButton(
              ctx,
              randomNameRect,
              [
                { type: 'icon', id: 'dice', size: 10 },
                { type: 'text', text: '随机', weight: 700 },
              ],
              {
                variant: 'neutral',
                pressed: pressedId === randomNameId,
                radius: 8,
                fontSize: 10,
                shadowOffset: 1.2,
                lineWidth: 1.5,
              }
            );
          }
        }

        // GEM-08：点击每条鱼的小爱心与亲密度称呼，弹出亲密度规则说明
        const affHitRect = intersectRect(
          { x: viewportRect.x, y: rowY + 30, w: AQUARIUM_AFFECTION.thresholds.length * 11 + 36, h: 24 },
          viewportRect
        );
        if (affHitRect) {
          hitTargets.push({
            id: `aq:affectionHelp:${fish.uid}`,
            rect: affHitRect,
            visualRect: affHitRect,
            onClick: () => actions.onOpenHelp?.('affection'),
          });
        }

        if (canName) {
          if (keyboardAvailable) {
            const customClipped = intersectRect(expandHitRect(customNameRect, 36), viewportRect);
            if (customClipped) {
              hitTargets.push({
                id: customNameId,
                rect: customClipped,
                visualRect: customNameRect,
                onClick: () => actions.onCustomNameFish?.(fish.uid),
              });
            }
          }
          const randomClipped = intersectRect(expandHitRect(randomNameRect, 36), viewportRect);
          if (randomClipped) {
            hitTargets.push({
              id: randomNameId,
              rect: randomClipped,
              visualRect: randomNameRect,
              onClick: () => actions.onRandomNameFish?.(fish.uid),
            });
          }
        }

        if (feedLabel && (feedCheck?.ok || skipByAd)) {
          const feedClipped = intersectRect(expandHitRect(fishFeedRect, 40), viewportRect);
          if (feedClipped) {
            hitTargets.push(
              skipByAd
                ? {
                    id: `aq:ad:skip:${fish.uid}`,
                    rect: feedClipped,
                    visualRect: fishFeedRect,
                    onClick: () => actions.onAdOffer?.('skip_digest', fish.uid),
                  }
                : {
                    id: feedId,
                    rect: feedClipped,
                    visualRect: fishFeedRect,
                    onClick: () => actions.onFeedFish?.(fish.uid),
                  }
            );
          }
        }
        if (showcaseOk) {
          const showClipped = intersectRect(expandHitRect(showcaseRect, 40), viewportRect);
          if (showClipped) {
            hitTargets.push({
              id: showcaseId,
              rect: showClipped,
              visualRect: showcaseRect,
              onClick: () => actions.onShowcaseFish?.(fish.uid),
            });
          }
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

    // ---------- M3-08 收藏陈列柜 ----------
    const scY = listStartY + listH + 6;
    const scPurr = showcaseRows.reduce((a, r) => a + r.perMinute, 0);
    if (paint && scY + SHOWCASE_HEAD_H >= viewportRect.y && scY <= viewportRect.y + viewportRect.h) {
      drawDashedLine(ctx, viewportRect.x, scY, viewportRect.x + viewportRect.w, scY, THEME.divider, 1.5);
      const head =
        showcaseSlots > 0
          ? `收藏陈列柜 ${showcase.length}/${showcaseSlots} · +${oneDecimal(scPurr)}/分（按 ${Math.round(SHOWCASE.purrShare * 100)}% 计入）`
          : '收藏陈列柜：只收巨型或金色个体，按一半产出计入';
      ctx.font = font(12, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, head, bodyInnerW, 12), viewportRect.x, scY + SHOWCASE_HEAD_H * 0.5 + 2 + THEME.textYOffset);
    }
    const tankFull = state.aquarium.length >= state.getAquariumCapacity();
    for (let i = 0; i < showcase.length; i++) {
      const fish = showcase[i];
      const rowY = scY + SHOWCASE_HEAD_H + i * SHOWCASE_ROW_H;
      if (rowY + SHOWCASE_ROW_H < viewportRect.y || rowY > viewportRect.y + viewportRect.h) continue;
      const btnRect = { x: viewportRect.x + viewportRect.w - 56, y: rowY + (SHOWCASE_ROW_H - 26) * 0.5, w: 52, h: 26 };
      const id = `aq:showcaseReturn:${fish.uid}`;
      if (paint) {
        const sp = getSpeciesById(fish.speciesId);
        const info = showcaseRows.find((r) => r.uid === fish.uid);
        const affLvl = affectionLevel(fish.affection);
        const affLabel = AQUARIUM_AFFECTION.labels[Math.max(0, Math.min(AQUARIUM_AFFECTION.labels.length - 1, affLvl - 1))] || '陌生';
        const maxTextW = Math.max(40, btnRect.x - 8 - viewportRect.x);
        const label = fish.name
          ? `${fish.name}·${fish.golden ? '金' : ''}${sp.name} (${fish.cm}cm)`
          : `${fish.golden ? '金色 ' : ''}${sp.name} (${fish.cm}cm)`;
        const raritySize = drawRarityBadge(ctx, 0, 0, sp.rarity, { compact: true, paint: false });
        const rarityGap = 5;
        const trait = FISH_PERSONALITIES[fish.personality];
        const traitStyle = { iconId: 'trait_' + fish.personality, bg: '#e6e7d3', color: '#4e6247' };
        const traits = trait ? drawBadge(ctx, 0, 0, trait, { ...traitStyle, paint: false }).w + rarityGap : 0;
        const nameMaxW = Math.max(24, maxTextW - raritySize.w - rarityGap - traits);
        ctx.font = font(12, 600);
        const fittedLabel = fitText(ctx, label, nameMaxW, 12);
        ctx.fillStyle = THEME.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fittedLabel, viewportRect.x, rowY + 15 + THEME.textYOffset);
        const traitX = viewportRect.x + measureTextWidth(ctx, fittedLabel, 12) + rarityGap;
        if (trait) drawBadge(ctx, traitX, rowY + 5, trait, traitStyle);
        const badgeX = traitX + traits;
        if (badgeX + raritySize.w <= viewportRect.x + maxTextW + 2) {
          drawRarityBadge(ctx, badgeX, rowY + 15 - raritySize.h * 0.5, sp.rarity, { compact: true });
        }
        if (info) {
          ctx.font = font(11, 500);
          ctx.fillStyle = THEME.inkMuted;
          ctx.fillText(
            fitText(ctx, `${affLabel} · +${oneDecimal(info.perMinute)}/分`, maxTextW, 11),
            viewportRect.x,
            rowY + 33 + THEME.textYOffset
          );
        }
        drawButton(ctx, btnRect, '收回', {
          variant: 'neutral',
          pressed: pressedId === id,
          disabled: tankFull,
          radius: 9,
          fontSize: 11,
          shadowOffset: 1.5,
          lineWidth: 1.8,
        });
      }
      const clipped = !tankFull && intersectRect(expandHitRect(btnRect, 40), viewportRect);
      if (clipped) {
        hitTargets.push({ id, rect: clipped, visualRect: btnRect, onClick: () => actions.onReturnShowcaseFish?.(fish.uid) });
      }
    }
    if (nextSlotCost !== null) {
      const rowY = scY + SHOWCASE_HEAD_H + showcase.length * SHOWCASE_ROW_H;
      const label = `扩建陈列柜 ${fmtNum(nextSlotCost)} 咕噜币`;
      ctx.font = font(12, 700);
      const w = Math.min(bodyInnerW, measureTextWidth(ctx, label, 12) + 28);
      const rect = { x: viewportRect.x, y: rowY + 4, w, h: 30 };
      const affordable = state.purrCoins >= nextSlotCost;
      if (paint && rowY + SHOWCASE_BUY_H >= viewportRect.y && rowY <= viewportRect.y + viewportRect.h) {
        drawButton(ctx, rect, fitText(ctx, label, w - 16, 12), {
          variant: 'green',
          pressed: pressedId === 'aq:showcaseBuy',
          disabled: !affordable,
          radius: 10,
          fontSize: 12,
          shadowOffset: 1.5,
          lineWidth: 1.8,
        });
      }
      const clipped = affordable && intersectRect(expandHitRect(rect, 40), viewportRect);
      if (clipped) {
        hitTargets.push({ id: 'aq:showcaseBuy', rect: clipped, visualRect: rect, onClick: () => actions.onBuyShowcaseSlot?.() });
      }
    }

    if (paint) {
      ctx.restore();
      scrollView.drawScrollbar(ctx, { x: barX, y: viewportRect.y, w: barW, h: viewportRect.h });
    }
  }

  return { barRect, viewportRect, hitTargets };
}

/**
 * 放生挚友前的二次确认弹窗（GEM-02 / AQUARIUM_LIFE.md）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   fish: any | null,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onCancel: () => void,
 *     onConfirm: () => void,
 *   }
 * }} opts
 */
export function drawReleaseConfirmModal(ctx, opts) {
  const { fish, layout, pressedId, paint = true, actions } = opts;
  if (!fish) return { active: false, hitTargets: [] };

  const cardW = Math.min(300, layout.innerW - 12);
  const cardH = 176;
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = (layout.height - cardH) * 0.5;
  const pad = 16;
  const gap = 10;
  const btnW = (cardW - pad * 2 - gap) * 0.5;
  const btnH = 36;
  const btnY = cardY + cardH - pad - btnH;
  const cancelRect = { x: cardX + pad, y: btnY, w: btnW, h: btnH };
  const confirmRect = { x: cardX + pad + btnW + gap, y: btnY, w: btnW, h: btnH };

  if (paint) {
    ctx.save();
    ctx.fillStyle = 'rgba(54, 42, 34, 0.44)';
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

    const sp = getSpeciesById(fish.speciesId);
    const nameText = fish.name ? `「${fish.name}」（${sp.name}）` : sp.name;
    drawUiIcon(ctx, 'heart', cardX + pad + 10, cardY + 28, 16, { color: '#f28482', active: true });
    ctx.font = font(15, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('它和你是挚友哦！', cardX + pad + 24, cardY + 28 + THEME.textYOffset);

    ctx.font = font(12, 500);
    ctx.fillStyle = THEME.inkSoft;
    const msg = `放生 ${nameText} 后，亲密度与名字都会一起告别，确定要温柔放生吗？`;
    const lines = wrapText(ctx, msg, cardW - pad * 2, 3, 12);
    lines.forEach((line, idx) => {
      ctx.fillText(line, cardX + pad, cardY + 62 + idx * 18 + THEME.textYOffset);
    });

    drawButton(ctx, cancelRect, '再想想', {
      variant: 'neutral',
      pressed: pressedId === 'modal:releaseCancel',
      radius: 12,
      fontSize: 13,
      shadowOffset: 2,
    });
    drawButton(ctx, confirmRect, '确认放生', {
      variant: 'orange',
      pressed: pressedId === 'modal:releaseConfirm',
      radius: 12,
      fontSize: 13,
      shadowOffset: 2,
    });
    ctx.restore();
  }

  return {
    active: true,
    hitTargets: [
      { id: 'modal:releaseCancel', rect: expandHitRect(cancelRect, 40), visualRect: cancelRect, onClick: actions.onCancel },
      { id: 'modal:releaseConfirm', rect: expandHitRect(confirmRect, 40), visualRect: confirmRect, onClick: actions.onConfirm },
    ],
  };
}
