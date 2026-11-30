// @ts-check
/**
 * 工坊抽屉（天气预告、逗猫竿升级、童话海域、鱼饵、生态缸摆件、小猫帽子/皮肤/围巾、
 * 生态缸扩容、猫猫鱼粮、每日喵星委托）
 * 严格对齐 docs/UI_SPEC.md 7.4 节与窄屏双按钮排版规则。
 */
import {
  AD_REWARDS,
  AQUARIUM_DECORS,
  BAITS,
  BIOMES,
  FISH_FOOD_PACK,
  FISH_FOOD_PACKS,
  KITTY_HATS,
  KITTY_SCARVES,
  KITTY_SKINS,
  MAX_AQUARIUM_SLOTS,
  getSpeciesForBiome,
} from '../core/catfishData.js';
import { THEME, font } from './theme.js';
import {
  drawDashedLine,
  fmtNum,
  drawStickerRect,
  expandHitRect,
  fitText,
  fmtCountdown,
  intersectRect,
  measureInlineParts,
  measureTextWidth,
  roundRectPath,
  wrapText,
} from './canvasUtils.js';
import { drawDecorThumb, drawUiIcon } from './icons.js';
import { drawButton } from './widgets.js';

const HEADER_H = 44;

/**
 * 测量按钮内容宽度并限制在可用范围内
 * @param {CanvasRenderingContext2D} ctx
 * @param {string | import('./canvasUtils.js').InlinePart[]} content
 * @param {number} minW
 * @param {number} maxW
 * @param {number} [fontSize]
 */
function measureButtonWidth(ctx, content, minW, maxW, fontSize = 12) {
  let contentW = 0;
  if (typeof content === 'string') {
    ctx.font = font(fontSize, 700);
    contentW = measureTextWidth(ctx, content, fontSize);
  } else {
    contentW = measureInlineParts(ctx, content, fontSize, 3);
  }
  return Math.max(minW, Math.min(maxW, Math.ceil(contentW + 18)));
}

/**
 * 绘制并收集工坊抽屉点击热区
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js').GameState,
 *   layout: import('./layout.js').UiLayout,
 *   scrollView: import('./scrollView.js').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onUpgradeRod: () => void,
 *     onSwitchBiome: (id: string) => void,
 *     onUnlockBiome: (id: string) => void,
 *     onBuyBait: (id: string) => void,
 *     onSelectBait: (id: string) => void,
 *     onEquipDecor: (id: string) => void,
 *     onUnequipDecor: () => void,
 *     onHatAction: (id: string) => void,
 *     onClaimQuest: (id: string) => void,
 *     onBuySkin?: (id: string) => void,
 *     onBuyScarf?: (id: string) => void,
 *     onUpgradeAquarium?: () => void,
 *     onBuyFishFood?: () => void,
 *   }
 * }} opts
 */
export function drawShopDrawer(ctx, opts) {
  const { state, layout, scrollView, pressedId, paint = true, actions, adsAvailable = false } = opts;
  // M3-05：激励视频入口只在广告可用、且奖励今天还有次数时出现
  const adOk = (/** @type {any} */ kind, /** @type {any} */ arg) =>
    adsAvailable && typeof state.canUseAdReward === 'function' && state.canUseAdReward(kind, arg).ok;
  /**
   * 珍稀装扮（不能用咕噜币买）的按钮与说明；不是珍稀装扮或已拥有时返回 null
   * @param {'skin' | 'hat' | 'scarf'} kind @param {any} item @param {string} prefix
   */
  const premiumRow = (kind, item, prefix) => {
    if (!item.premium || typeof state.getPremiumProgress !== 'function') return null;
    const pg = state.getPremiumProgress(kind, item.id);
    if (!pg || pg.owned) return null;
    const arg = { kind, id: item.id };
    const can = adOk('unlock_item', arg);
    const btn = can
      ? {
          id: `shop:${prefix}:${item.id}`,
          content: `▶ 解锁 ${pg.progress}/${pg.need}`,
          variant: 'orange',
          minW: 84,
          onClick: () => actions.onAdOffer?.('unlock_item', arg),
        }
      : { id: `shop:${prefix}:${item.id}`, content: adsAvailable ? '明天再来' : '敬请期待', disabled: true, minW: 72 };
    return { desc: `${item.desc}（珍稀：看广告 ${pg.progress}/${pg.need} 次解锁）`, btn };
  };
  const d = layout.drawerRect;
  const pad = 14;
  const viewportRect = {
    x: d.x + pad,
    y: d.y + HEADER_H + 6,
    w: d.w - pad * 2,
    h: Math.max(40, d.h - HEADER_H - 16),
  };

  if (paint) {
    drawStickerRect(ctx, {
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
      r: 18,
      fill: THEME.paperDrawer,
      stroke: THEME.ink,
      lineWidth: 2,
      shadowOffset: 3,
    });

    const headCy = d.y + HEADER_H * 0.5 + 2;
    drawUiIcon(ctx, 'tab_shop', d.x + pad + 10, headCy, 20);
    ctx.font = font(16, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('逗猫竿与装扮', d.x + pad + 26, headCy + THEME.textYOffset);
    drawDashedLine(ctx, d.x + pad, d.y + HEADER_H, d.x + d.w - pad, d.y + HEADER_H, THEME.divider, 1.5);

    ctx.save();
    roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
    ctx.clip();
  }

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];

  const boxW = viewportRect.w;
  const boxPad = 10;
  const innerW = boxW - boxPad * 2;
  let y = viewportRect.y - scrollView.offset;
  const startY = y;

  /** 记录按钮热区（已裁剪到可视区） */
  const registerButton = (id, btnRect, onClick) => {
    const clipped = intersectRect(expandHitRect(btnRect, 40), viewportRect);
    if (clipped) {
      hitTargets.push({ id, rect: clipped, visualRect: btnRect, onClick });
    }
  };

  /** 绘制带图标的分组标题 */
  const drawSectionTitle = (iconId, title) => {
    y += 4;
    if (paint && y + 24 >= viewportRect.y && y <= viewportRect.y + viewportRect.h) {
      drawUiIcon(ctx, iconId, viewportRect.x + 9, y + 11, 17);
      ctx.font = font(14, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, viewportRect.x + 23, y + 11 + THEME.textYOffset);
    }
    y += 26;
  };

  // 1. 天气预告卡
  {
    const wInfo = state.getCurrentWeatherInfo();
    ctx.font = font(11, 500);
    const descLines = wrapText(ctx, wInfo.weather.desc, innerW, 2, 11);
    const subText = `${fmtCountdown(wInfo.secondsUntilNext)} 后切换为 ${wInfo.nextWeather.name}`;
    ctx.font = font(11, 600);
    const subLines = wrapText(ctx, subText, innerW - 28, 2, 11);
    const boxH = boxPad * 2 + 20 + subLines.length * 15 + 4 + descLines.length * 15;

    if (paint && y + boxH >= viewportRect.y && y <= viewportRect.y + viewportRect.h) {
      roundRectPath(ctx, viewportRect.x, y, boxW, boxH, 12);
      ctx.fillStyle = THEME.cardBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 2;
      ctx.stroke();

      drawUiIcon(ctx, wInfo.weather.id, viewportRect.x + boxPad + 11, y + boxPad + 11, 20);
      ctx.font = font(13, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`当前天气：${wInfo.weather.name}`, viewportRect.x + boxPad + 28, y + boxPad + 10 + THEME.textYOffset);

      let ty = y + boxPad + 26;
      ctx.font = font(11, 600);
      ctx.fillStyle = THEME.inkSoft;
      for (const line of subLines) {
        ctx.fillText(line, viewportRect.x + boxPad + 28, ty + THEME.textYOffset);
        ty += 15;
      }
      ty += 3;
      ctx.font = font(11, 500);
      ctx.fillStyle = THEME.inkMuted;
      for (const line of descLines) {
        ctx.fillText(line, viewportRect.x + boxPad, ty + THEME.textYOffset);
        ty += 15;
      }
    }
    y += boxH + 10;
  }

  // 2. 当前逗猫竿卡
  {
    const rod = state.getCurrentRod();
    const next = state.getNextRod();
    const boxH = boxPad * 2 + 22 + 8 + 34;

    if (paint && y + boxH >= viewportRect.y && y <= viewportRect.y + viewportRect.h) {
      roundRectPath(ctx, viewportRect.x, y, boxW, boxH, 12);
      ctx.fillStyle = THEME.cardBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 2;
      ctx.stroke();

      drawUiIcon(ctx, 'tab_fishing', viewportRect.x + boxPad + 9, y + boxPad + 10, 17);
      ctx.font = font(13, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `当前装备：${rod.name}（Lv.${rod.level}）`,
        viewportRect.x + boxPad + 24,
        y + boxPad + 10 + THEME.textYOffset
      );
    }

    const btnRect = {
      x: viewportRect.x + boxPad,
      y: y + boxPad + 28,
      w: innerW,
      h: 34,
    };
    const canUpgrade = Boolean(next && state.shells >= next.costShells && state.purrCoins >= next.costPurr);
    /** @type {import('./canvasUtils.js').InlinePart[]} */
    const rodContent = next
      ? [
          { type: 'text', text: `升级为「${next.name}」` },
          { type: 'text', text: `${fmtNum(next.costShells)}` },
          { type: 'icon', id: 'icon_shell', size: 13 },
          { type: 'text', text: `+ ${fmtNum(next.costPurr)}` },
          { type: 'icon', id: 'icon_purr', size: 13 },
        ]
      : [
          { type: 'icon', id: 'sparkle', size: 13 },
          { type: 'text', text: '已升至最高级' },
        ];

    if (paint && y + boxH >= viewportRect.y && y <= viewportRect.y + viewportRect.h) {
      drawButton(ctx, btnRect, rodContent, {
        variant: 'green',
        pressed: pressedId === 'shop:upgradeRod',
        disabled: !canUpgrade,
        radius: 10,
        fontSize: 12,
      });
    }
    if (canUpgrade) {
      registerButton('shop:upgradeRod', btnRect, actions.onUpgradeRod);
    }
    y += boxH + 10;
  }

  /** 通用卡片列表组渲染器（保证所有分组统一绘本卡片与虚线分隔） */
  const drawGroupCard = (rows, footerNote = null) => {
    // 预先测量每行高度
    const measured = rows.map((row) => {
      const thumbSize = row.decorId ? 34 : 0;
      const thumbGap = row.decorId ? 8 : 0;
      const maxActionW = row.buttons.length > 1 ? Math.min(innerW * 0.58, 176) : Math.min(innerW * 0.48, 136);
      const rawWidths = row.buttons.map((b) =>
        measureButtonWidth(ctx, b.content, b.minW || 52, row.buttons.length > 1 ? 104 : maxActionW, 12)
      );
      const rawGap = Math.max(0, row.buttons.length - 1) * 5;
      const rawTotal = rawWidths.reduce((s, w) => s + w, 0) + rawGap;
      const btnWidths =
        rawTotal > maxActionW && rawTotal > rawGap
          ? rawWidths.map((w) => Math.max(40, Math.floor((w * (maxActionW - rawGap)) / (rawTotal - rawGap))))
          : rawWidths;
      const actionW = Math.min(maxActionW, btnWidths.reduce((s, w) => s + w, 0) + rawGap);
      const textMaxW = Math.max(60, innerW - actionW - 8 - thumbSize - thumbGap);
      ctx.font = font(11, 500);
      const descLines = row.desc ? wrapText(ctx, row.desc, textMaxW, 3, 11) : [];
      const textBlockH = 18 + (descLines.length > 0 ? descLines.length * 14 + 2 : 0);
      const rowH = Math.max(44, Math.max(textBlockH, thumbSize) + 12);
      return { row, btnWidths, actionW, textMaxW, descLines, rowH, thumbSize, thumbGap };
    });

    ctx.font = font(11, 500);
    const noteLines = footerNote ? wrapText(ctx, footerNote, innerW, 2, 11) : [];
    const noteH = noteLines.length > 0 ? noteLines.length * 14 + 6 : 0;
    const totalBoxH = boxPad * 2 + measured.reduce((s, m) => s + m.rowH, 0) + noteH;

    if (paint && y + totalBoxH >= viewportRect.y && y <= viewportRect.y + viewportRect.h) {
      roundRectPath(ctx, viewportRect.x, y, boxW, totalBoxH, 12);
      ctx.fillStyle = THEME.cardBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    let ry = y + boxPad;
    for (let i = 0; i < measured.length; i++) {
      const m = measured[i];
      const { row } = m;
      const rowVisible = ry + m.rowH >= viewportRect.y && ry <= viewportRect.y + viewportRect.h;

      if (paint && rowVisible) {
        if (row.highlight) {
          roundRectPath(ctx, viewportRect.x + 4, ry + 1, boxW - 8, m.rowH - 2, 8);
          ctx.fillStyle = THEME.cardHighlightBg;
          ctx.fill();
        }
        if (i > 0) {
          drawDashedLine(
            ctx,
            viewportRect.x + boxPad,
            ry,
            viewportRect.x + boxW - boxPad,
            ry,
            THEME.divider,
            1.2
          );
        }

        let tx = viewportRect.x + boxPad;
        if (row.decorId) {
          const thumbY = ry + (m.rowH - m.thumbSize) * 0.5;
          roundRectPath(ctx, tx, thumbY, m.thumbSize, m.thumbSize, 8);
          ctx.fillStyle = THEME.decorThumbBg;
          ctx.fill();
          ctx.strokeStyle = THEME.divider;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          drawDecorThumb(ctx, row.decorId, tx + m.thumbSize * 0.5, thumbY + m.thumbSize * 0.5, m.thumbSize - 6);
          tx += m.thumbSize + m.thumbGap;
        }

        const blockH = 17 + m.descLines.length * 14;
        let textY = ry + (m.rowH - blockH) * 0.5 + 8;
        ctx.font = font(13, 700);
        ctx.fillStyle = THEME.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitText(ctx, row.title, m.textMaxW, 13), tx, textY + THEME.textYOffset);
        textY += 16;

        ctx.font = font(11, 500);
        ctx.fillStyle = THEME.inkSoft;
        for (const line of m.descLines) {
          ctx.fillText(line, tx, textY + THEME.textYOffset);
          textY += 14;
        }
      }

      // 右侧按钮（单按钮或双按钮）
      const btnH = 30;
      const btnY = ry + (m.rowH - btnH) * 0.5;
      let bx = viewportRect.x + boxPad + innerW;
      for (let bIdx = row.buttons.length - 1; bIdx >= 0; bIdx--) {
        const btn = row.buttons[bIdx];
        const bw = m.btnWidths[bIdx];
        bx -= bw;
        const btnRect = { x: bx, y: btnY, w: bw, h: btnH };

        if (paint && rowVisible) {
          drawButton(ctx, btnRect, btn.content, {
            variant: btn.variant || 'green',
            pressed: pressedId === btn.id,
            disabled: Boolean(btn.disabled),
            radius: 10,
            fontSize: 12,
          });
        }
        if (!btn.disabled && btn.onClick) {
          registerButton(btn.id, btnRect, btn.onClick);
        }
        bx -= 5;
      }

      ry += m.rowH;
    }

    if (paint && noteLines.length > 0 && ry + noteH >= viewportRect.y && ry <= viewportRect.y + viewportRect.h) {
      drawDashedLine(ctx, viewportRect.x + boxPad, ry, viewportRect.x + boxW - boxPad, ry, THEME.divider, 1.2);
      ctx.font = font(11, 500);
      ctx.fillStyle = THEME.inkMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      noteLines.forEach((line, idx) => {
        ctx.fillText(line, viewportRect.x + boxPad, ry + 11 + idx * 14 + THEME.textYOffset);
      });
    }

    y += totalBoxH + 10;
  };

  // 3. 童话海域
  drawSectionTitle('icon_map', '童话海域');
  const discovered = state.getDiscoveredCount();
  drawGroupCard(
    BIOMES.map((b) => {
      const hasSpecies = getSpeciesForBiome(b.id).length > 0;
      const unlocked = state.isBiomeUnlocked(b.id);
      const current = state.currentBiomeId === b.id;
      const desc = !hasSpecies
        ? `${b.desc}（新鱼种即将开放）`
        : unlocked || !b.unlock
          ? b.desc
          : `图鉴 ${discovered}/${b.unlock.discovered} 种自动解锁，或花贝壳币解锁`;

      let btn;
      if (!hasSpecies) {
        // GEM-04：空海域不显示解锁/前往按钮，改成灰色的“即将开放”
        btn = {
          id: `shop:biomeComingSoon:${b.id}`,
          content: '即将开放',
          variant: 'neutral',
          disabled: true,
        };
      } else if (current) {
        btn = { id: `shop:biome:${b.id}`, content: '垂钓中', disabled: true };
      } else if (unlocked) {
        btn = {
          id: `shop:biome:${b.id}`,
          content: '前往',
          variant: 'green',
          onClick: () => actions.onSwitchBiome(b.id),
        };
      } else {
        const cost = b.unlock?.costShells || 0;
        btn = {
          id: `shop:unlockBiome:${b.id}`,
          content: [
            { type: 'text', text: `解锁 ${cost}` },
            { type: 'icon', id: 'icon_shell', size: 12 },
          ],
          variant: 'green',
          disabled: state.shells < cost,
          onClick: () => actions.onUnlockBiome(b.id),
        };
      }
      return { title: b.name, desc, highlight: current && hasSpecies, buttons: [btn] };
    })
  );

  // 4. 鱼饵
  drawSectionTitle('icon_yarn', '鱼饵');
  drawGroupCard(
    BAITS.map((bait) => {
      const count = state.getBaitCount(bait.id);
      const eq = state.selectedBaitId === bait.id;
      const title = bait.consumable ? `${bait.name}（剩 ${count}）` : bait.name;
      const buttons = [];

      // 每天看一次广告免费领一包（占用“购买”按钮的位置）
      if (bait.id === AD_REWARDS.free_bait.baitId && adOk('free_bait')) {
        buttons.push({
          id: 'shop:ad:free_bait',
          content: `▶ 免费领${AD_REWARDS.free_bait.amount}个`,
          variant: 'orange',
          minW: 84,
          onClick: () => actions.onAdOffer?.('free_bait'),
        });
      }

      if (bait.consumable && buttons.length === 0) {
        const canBuy = state.shells >= bait.costShells && state.purrCoins >= bait.costPurr;
        const priceNum = bait.costShells ? bait.costShells : bait.costPurr;
        const priceIcon = bait.costShells ? 'icon_shell' : 'icon_purr';
        buttons.push({
          id: `shop:buyBait:${bait.id}`,
          content: [
            { type: 'text', text: `买${bait.packSize}个 ${fmtNum(priceNum)}` },
            { type: 'icon', id: priceIcon, size: 12 },
          ],
          variant: 'green',
          disabled: !canBuy,
          minW: 84,
          onClick: () => actions.onBuyBait(bait.id),
        });
      }

      buttons.push(
        eq
          ? { id: `shop:bait:${bait.id}`, content: '使用中', disabled: true, minW: 54 }
          : {
              id: `shop:bait:${bait.id}`,
              content: '使用',
              variant: 'green',
              disabled: count <= 0,
              minW: 48,
              onClick: () => actions.onSelectBait(bait.id),
            }
      );

      return { title, desc: bait.desc, highlight: eq, buttons };
    }),
    '消耗型鱼饵在抛竿出手时扣 1 个，用完自动换回普通毛线球。'
  );

  // 5. 生态缸摆件
  drawSectionTitle('decor', '生态缸摆件');
  drawGroupCard(
    AQUARIUM_DECORS.map((decor) => {
      const owned = state.unlockedDecors.includes(decor.id);
      const eq = state.equippedDecorId === decor.id;
      const canBuy = state.shells >= decor.costShells && state.purrCoins >= decor.costPurr;
      const priceNum = decor.costShells ? decor.costShells : decor.costPurr;
      const priceIcon = decor.costShells ? 'icon_shell' : 'icon_purr';

      const btn = eq
        ? {
            id: `shop:unequipDecor`,
            content: '收起',
            variant: 'orange',
            onClick: actions.onUnequipDecor,
          }
        : owned
          ? {
              id: `shop:decor:${decor.id}`,
              content: '摆上',
              variant: 'green',
              onClick: () => actions.onEquipDecor(decor.id),
            }
          : {
              id: `shop:decor:${decor.id}`,
              content: [
                { type: 'text', text: `解锁 ${fmtNum(priceNum)}` },
                { type: 'icon', id: priceIcon, size: 12 },
              ],
              variant: 'green',
              disabled: !canBuy,
              onClick: () => actions.onEquipDecor(decor.id),
            };

      return { title: decor.name, desc: decor.desc, highlight: eq, decorId: decor.id, buttons: [btn] };
    })
  );

  // 6. 小猫帽子
  drawSectionTitle('hat', '小猫帽子');
  drawGroupCard(
    KITTY_HATS.map((hat) => {
      const owned = state.unlockedHats.includes(hat.id);
      const eq = state.selectedHat === hat.id;
      const prem = premiumRow('hat', hat, 'hat');
      if (prem) return { title: hat.name, desc: prem.desc, highlight: false, buttons: [prem.btn] };
      const btn = eq
        ? { id: `shop:hat:${hat.id}`, content: '已佩戴', disabled: true }
        : owned
          ? {
              id: `shop:hat:${hat.id}`,
              content: '佩戴',
              variant: 'green',
              onClick: () => actions.onHatAction(hat.id),
            }
          : {
              id: `shop:hat:${hat.id}`,
              content: [
                { type: 'text', text: `解锁 ${fmtNum(hat.costPurr)}` },
                { type: 'icon', id: 'icon_purr', size: 12 },
              ],
              variant: 'green',
              disabled: state.purrCoins < hat.costPurr,
              onClick: () => actions.onHatAction(hat.id),
            };
      return { title: hat.name, desc: hat.desc, highlight: eq, buttons: [btn] };
    })
  );

  // 7. 小猫皮肤
  drawSectionTitle('sparkle', '小猫皮肤');
  drawGroupCard(
    KITTY_SKINS.map((skin) => {
      const owned = state.unlockedSkins.includes(skin.id);
      const eq = state.selectedSkin === skin.id;
      const prem = premiumRow('skin', skin, 'skin');
      if (prem) return { title: skin.name, desc: prem.desc, highlight: false, buttons: [prem.btn] };
      const btn = eq
        ? { id: `shop:skin:${skin.id}`, content: '已穿戴', disabled: true }
        : owned
          ? {
              id: `shop:skin:${skin.id}`,
              content: '换上',
              variant: 'green',
              onClick: () => actions.onBuySkin?.(skin.id),
            }
          : {
              id: `shop:skin:${skin.id}`,
              content: [
                { type: 'text', text: `解锁 ${fmtNum(skin.costPurr)}` },
                { type: 'icon', id: 'icon_purr', size: 12 },
              ],
              variant: 'green',
              disabled: state.purrCoins < skin.costPurr,
              onClick: () => actions.onBuySkin?.(skin.id),
            };
      return { title: skin.name, desc: skin.desc, highlight: eq, buttons: [btn] };
    })
  );

  // 8. 小猫围巾
  drawSectionTitle('icon_yarn', '小猫围巾');
  drawGroupCard(
    KITTY_SCARVES.map((scarf) => {
      const owned = state.unlockedScarves.includes(scarf.id);
      const eq = state.selectedScarf === scarf.id;
      const prem = premiumRow('scarf', scarf, 'scarf');
      if (prem) return { title: scarf.name, desc: prem.desc, highlight: false, buttons: [prem.btn] };
      const btn = eq
        ? { id: `shop:scarf:${scarf.id}`, content: '已佩戴', disabled: true }
        : owned
          ? {
              id: `shop:scarf:${scarf.id}`,
              content: '佩戴',
              variant: 'green',
              onClick: () => actions.onBuyScarf?.(scarf.id),
            }
          : {
              id: `shop:scarf:${scarf.id}`,
              content: [
                { type: 'text', text: `解锁 ${fmtNum(scarf.costPurr)}` },
                { type: 'icon', id: 'icon_purr', size: 12 },
              ],
              variant: 'green',
              disabled: state.purrCoins < scarf.costPurr,
              onClick: () => actions.onBuyScarf?.(scarf.id),
            };
      return { title: scarf.name, desc: scarf.desc, highlight: eq, buttons: [btn] };
    })
  );

  // 9. 生态缸扩容
  drawSectionTitle('tab_aquarium', '生态缸扩容');
  const nextCapacity =
    typeof state.getNextCapacityUpgrade === 'function' ? state.getNextCapacityUpgrade() : null;
  const capacity = Math.max(1, Math.floor(Number(state.getAquariumCapacity?.()) || 6));
  drawGroupCard([
    {
      title: `当前 ${capacity} 格`,
      desc: nextCapacity
        ? `扩容后能养 ${nextCapacity.slots} 条喵鱼，已养喵鱼不受影响`
        : `已经扩到最大的 ${MAX_AQUARIUM_SLOTS} 格，生态缸满满当当`,
      highlight: !nextCapacity,
      buttons: [
        nextCapacity
          ? {
              id: 'shop:upgradeCapacity',
              content: [
                { type: 'text', text: `扩容 ${fmtNum(nextCapacity.costShells)}` },
                { type: 'icon', id: 'icon_shell', size: 12 },
                { type: 'text', text: `${fmtNum(nextCapacity.costPurr)}` },
                { type: 'icon', id: 'icon_purr', size: 12 },
              ],
              variant: 'green',
              disabled: state.shells < nextCapacity.costShells || state.purrCoins < nextCapacity.costPurr,
              minW: 92,
              onClick: () => actions.onUpgradeAquarium?.(),
            }
          : { id: 'shop:upgradeCapacity', content: '已满级', disabled: true },
      ],
    },
  ]);

  // 10. 猫猫鱼粮（GEM-09：三档由便宜到贵排列，显示份数、价格、今日限购与置灰原因）
  drawSectionTitle('icon_fish_food', `猫猫鱼粮（剩 ${state.fishFood} 份）`);
  const foodPacks = Array.isArray(FISH_FOOD_PACKS) && FISH_FOOD_PACKS.length > 0 ? FISH_FOOD_PACKS : [FISH_FOOD_PACK];
  drawGroupCard(
    foodPacks.map((pack) => {
      const status =
        typeof state.getFishFoodPackStatus === 'function'
          ? state.getFishFoodPackStatus(pack.id)
          : {
              affordable: state.shells >= pack.costShells && state.purrCoins >= pack.costPurr,
              remainingToday: pack.dailyLimit > 0 ? pack.dailyLimit : Infinity,
            };
      const soldOut = pack.dailyLimit > 0 && status.remainingToday <= 0;
      const canBuy = status.affordable && !soldOut;
      const currencyName = pack.costPurr ? '咕噜币' : '贝壳币';
      const limitText = pack.dailyLimit > 0 ? `今天还能买 ${status.remainingToday} 袋` : '不限购';
      const desc = soldOut
        ? '今日限购已用完，明天零点刷新'
        : !status.affordable
          ? `${limitText} · ${currencyName}不足`
          : pack.dailyLimit > 0
            ? `${limitText} · 新手补粮划算`
            : `${limitText} · 撒鱼粮整缸 +35%，也可「喂大」单条鱼`;
      const btnId = pack.id === 'food_pack' ? 'shop:buyFishFood' : `shop:buyFishFood:${pack.id}`;
      return {
        title: `${pack.name}（${pack.amount} 份）`,
        desc,
        highlight: pack.id === 'food_pack' && typeof state.isFeedBuffActive === 'function' && state.isFeedBuffActive(),
        buttons: [
          soldOut
            ? { id: btnId, content: '已买满', variant: 'neutral', disabled: true, minW: 78 }
            : {
                id: btnId,
                content: [
                  { type: 'text', text: fmtNum(pack.costPurr || pack.costShells) },
                  { type: 'icon', id: pack.costPurr ? 'icon_purr' : 'icon_shell', size: 12 },
                ],
                variant: 'green',
                disabled: !canBuy,
                minW: 78,
                onClick: () => actions.onBuyFishFood?.(pack.id),
              },
        ],
      };
    })
  );

  // 11. 每日 / 每周喵星委托（M3-04：委托从委托池抽取，每周委托周一刷新）
  /** @param {import('../core/quests.js').Quest} q @param {boolean} [daily] */
  const questRow = (q, daily = false) => {
    const done = q.progress >= q.target;
    const btn = q.claimed
      ? { id: `shop:quest:${q.id}`, content: '已领取', disabled: true }
      : done
        ? {
            id: `shop:quest:${q.id}`,
            content: [
              { type: 'text', text: `领取 +${fmtNum(q.rewardShells)}` },
              { type: 'icon', id: 'icon_shell', size: 12 },
              { type: 'text', text: `${fmtNum(q.rewardPurr)}` },
              { type: 'icon', id: 'icon_purr', size: 12 },
            ],
            variant: 'green',
            onClick: () => actions.onClaimQuest(q.id),
          }
        : { id: `shop:quest:${q.id}`, content: `${q.progress}/${q.target}`, disabled: true };

    const buttons = [btn];
    // 没完成的每日委托可以看广告换一个
    if (daily && !done && !q.claimed && adOk('reroll_quest', q.id)) {
      buttons.unshift({
        id: `shop:ad:reroll:${q.id}`,
        content: '▶ 换',
        variant: 'orange',
        minW: 44,
        onClick: () => actions.onAdOffer?.('reroll_quest', q.id),
      });
    }
    return { title: q.title, desc: '', highlight: !q.claimed && done, buttons };
  };
  drawSectionTitle('quest', '每日喵星委托');
  drawGroupCard(state.dailyQuests.map((q) => questRow(q, true)));
  const weekly = Array.isArray(state.weeklyQuests) ? state.weeklyQuests : [];
  if (weekly.length > 0) {
    drawSectionTitle('quest', '每周喵星委托（周一刷新）');
    drawGroupCard(weekly.map((q) => questRow(q, false)));
  }

  const totalContentH = Math.max(0, y - startY);
  scrollView.setMetrics(viewportRect.h, totalContentH);

  if (paint) {
    ctx.restore();
    scrollView.drawScrollbar(ctx, { x: d.x, y: viewportRect.y, w: d.w, h: viewportRect.h });
  }

  return { drawerRect: d, viewportRect, hitTargets };
}
