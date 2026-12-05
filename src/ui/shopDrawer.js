// @ts-check
/**
 * 工坊抽屉（天气预告、逗猫竿升级、童话海域、鱼饵、生态缸摆件、小猫帽子/皮肤/尾巴饰品、
 * 生态缸扩容、猫猫鱼粮、每日喵星委托）
 * 严格对齐 docs/UI_SPEC.md 7.4 节与窄屏双按钮排版规则。
 */
import { getWeatherDisplayName } from '../core/weatherSystem.js?v=e72585b2';
import {
  AD_REWARDS,
  AQUARIUM_DECORS,
  AUTO_FISHING,
  BAITS,
  BIOMES,
  FISH_FOOD_PACK,
  FISH_FOOD_PACKS,
  KITTY_ACCESSORIES,
  KITTY_HATS,
  KITTY_SKINS,
  LEGENDARY_INCENSE,
  MAX_AQUARIUM_SLOTS,
  getSpeciesForBiome,
  getKittyAccessory,
  getAutoFishingProfile,
} from '../core/catfishData.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import { seasonalDaysLeft, YULE_EVENT_ID } from '../core/seasonalEvents.js?v=e72585b2';
import { drawHollySprig } from '../render/kittyRig.js?v=e72585b2';
import { getMiscImage } from '../render/assetLoader.js?v=e72585b2';
import { drawTailAccessoryThumb } from '../render/kittyRig.js?v=e72585b2';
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
} from './canvasUtils.js?v=e72585b2';
import { drawDecorThumb, drawUiIcon } from './icons.js?v=e72585b2';
import { drawButton } from './widgets.js?v=e72585b2';

const HEADER_H = 40;
const TAB_BAR_H = 34;

const ROD_CHARM_ICONS = {
  paper_star: 'star',
  seashell: 'icon_shell',
  bell_tassel: 'charm_bell',
  glass_fish: 'charm_fish',
  moon_pearl: 'charm_pearl',
};

/** @type {ReadonlyArray<{ id: 'gear' | 'biomes' | 'aquarium' | 'wardrobe' | 'quests', label: string }>} */
export const SHOP_TABS = [
  { id: 'gear', label: '钓具' },
  { id: 'biomes', label: '海域' },
  { id: 'aquarium', label: '生态缸' },
  { id: 'wardrobe', label: '装扮' },
  { id: 'quests', label: '委托' },
];

/**
 * 纯函数：计算工坊 5 个分区标签的小红点状态
 * 规则：有能领的委托、有买得起的升级/道具、或有新解锁的海域
 * @param {import('../core/gameState.js?v=e72585b2').GameState} state
 * @param {{ adsAvailable?: boolean, hasNewBiome?: boolean }} [opts]
 * @returns {{ gear: boolean, biomes: boolean, aquarium: boolean, wardrobe: boolean, quests: boolean, any: boolean }}
 */
export function computeShopTabBadges(state, opts = {}) {
  const adsAvailable = Boolean(opts.adsAvailable);
  const hasNewBiome = Boolean(opts.hasNewBiome);
  const shells = Number(state?.shells) || 0;
  const purr = Number(state?.purrCoins) || 0;

  // 1. 钓具：买得起下一级逗猫竿，或今天有免费鱼饵广告可领
  const nextRod = typeof state?.getNextRod === 'function' ? state.getNextRod() : null;
  const canUpgradeRod = Boolean(nextRod && shells >= nextRod.costShells && purr >= nextRod.costPurr);
  const hasFreeBaitAd = Boolean(
    adsAvailable && typeof state?.canUseAdReward === 'function' && state.canUseAdReward('free_bait').ok
  );
  const gear = canUpgradeRod || hasFreeBaitAd;

  // 2. 海域：有新解锁的海域，或有未解锁且带鱼种、贝壳币买得起的海域
  const canUnlockBiome = BIOMES.some((b) => state?.canUnlockBiomeWithShells?.(b.id));
  const biomes = hasNewBiome || canUnlockBiome;

  // 3. 生态缸：买得起扩容 / 陈列柜扩建 / 未拥有的摆件
  const nextCap = typeof state?.getNextCapacityUpgrade === 'function' ? state.getNextCapacityUpgrade() : null;
  const canUpgradeCap = Boolean(nextCap && shells >= nextCap.costShells && purr >= nextCap.costPurr);
  const nextShowcaseCost = typeof state?.getNextShowcaseSlotCost === 'function' ? state.getNextShowcaseSlotCost() : null;
  const canBuyShowcase = Boolean(nextShowcaseCost !== null && purr >= nextShowcaseCost);
  const unlockedDecors = Array.isArray(state?.unlockedDecors) ? state.unlockedDecors : [];
  const canBuyDecor = AQUARIUM_DECORS.some(
    (d) => !unlockedDecors.includes(d.id) && shells >= (d.costShells || 0) && purr >= (d.costPurr || 0)
  );
  const aquarium = canUpgradeCap || canBuyShowcase || canBuyDecor;

  // 4. 装扮：买得起未拥有的非珍稀帽子 / 皮肤 / 尾巴饰品
  const unlockedHats = Array.isArray(state?.unlockedHats) ? state.unlockedHats : [];
  const unlockedSkins = Array.isArray(state?.unlockedSkins) ? state.unlockedSkins : [];
  const unlockedTail = state?.accessories?.tail?.unlocked ?? [];
  const canBuyHat = KITTY_HATS.some((h) => !h.eventOnly && !h.premium && !unlockedHats.includes(h.id) && purr >= (h.costPurr || 0));
  const canBuySkin = KITTY_SKINS.some((s) => !s.premium && !unlockedSkins.includes(s.id) && purr >= (s.costPurr || 0));
  const canBuyTail = KITTY_ACCESSORIES.tail.some(
    (item) => !item.eventOnly && !item.premium && !unlockedTail.includes(item.id) && purr >= item.costPurr && shells >= item.costShells
  );
  const wardrobe = canBuyHat || canBuySkin || canBuyTail;

  // 5. 委托：有已完成未领取的每日或每周委托
  const daily = Array.isArray(state?.dailyQuests) ? state.dailyQuests : [];
  const weekly = Array.isArray(state?.weeklyQuests) ? state.weeklyQuests : [];
  const quests = [...daily, ...weekly, ...(state?.getSeasonalQuests?.() || [])].some((q) => !q.claimed && q.progress >= q.target);

  return {
    gear,
    biomes,
    aquarium,
    wardrobe,
    quests,
    any: gear || biomes || aquarium || wardrobe || quests,
  };
}

/** 缓入缓出曲线（0..1） @param {number} p */
function easeInOutQuad(p) {
  const t = Math.max(0, Math.min(1, p));
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** @param {number} v */
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/** @param {{ catchesPerMinute: number, rarityWeights: { common: number, rare: number, epic: number } } | null} profile */
function formatAutoTierLabel(profile) {
  if (!profile) return '';
  const epic = Number(profile.rarityWeights?.epic) || 0;
  if (epic >= 1) return '普通、稀有、珍稀';
  if (epic > 0) return '普通、稀有、珍稀(半权)';
  return '普通、稀有';
}

/**
 * 纯函数：生成工坊鱼竿“现在 → 下一级”三条进度条与挂机对比数据（GEM-21）
 * @param {any} rod 当前鱼竿
 * @param {any | null} next 下一级鱼竿（满级时为 null）
 */
export function buildRodComparison(rod, next) {
  const curControl = Number(rod?.control) || 0;
  const curZone = Number(rod?.zoneBonus) || 0;
  const curSpeed = Number(rod?.reelSpeed) || 1;

  const nextControl = next ? Number(next.control) || 0 : curControl;
  const nextZone = next ? Number(next.zoneBonus) || 0 : curZone;
  const nextSpeed = next ? Number(next.reelSpeed) || 1 : curSpeed;

  const signed = (value) => (value > 0 ? `+${value}%` : value < 0 ? `−${-value}%` : '不变');

  const diffDelta = next ? Math.round(((1 - nextControl) / Math.max(0.05, 1 - curControl) - 1) * 100) : 0;
  const zoneDelta = next ? Math.round((nextZone - curZone) * 100) : 0;
  const speedDelta = next ? Math.round((nextSpeed / Math.max(0.05, curSpeed) - 1) * 100) : 0;

  const bars = [
    {
      id: 'difficulty',
      label: '遛鱼难度',
      currentRatio: clamp01((1 - curControl) / 1.35),
      nextRatio: clamp01((1 - nextControl) / 1.35),
      lowerIsBetter: true,
      deltaText: next ? signed(diffDelta) : `${Math.round((1 - curControl) * 100)}%`,
      changed: Boolean(next && diffDelta !== 0),
    },
    {
      id: 'zone',
      label: '舒适区',
      currentRatio: clamp01((curZone + 0.05) / 0.12),
      nextRatio: clamp01((nextZone + 0.05) / 0.12),
      lowerIsBetter: false,
      deltaText: next ? signed(zoneDelta) : `${curZone >= 0 ? '+' : '−'}${Math.abs(Math.round(curZone * 100))}%`,
      changed: Boolean(next && zoneDelta !== 0),
    },
    {
      id: 'speed',
      label: '收线速度',
      currentRatio: clamp01((curSpeed - 0.7) / 0.85),
      nextRatio: clamp01((nextSpeed - 0.7) / 0.85),
      lowerIsBetter: false,
      deltaText: next ? signed(speedDelta) : `×${curSpeed.toFixed(2)}`,
      changed: Boolean(next && speedDelta !== 0),
    },
  ];

  const currentAuto = getAutoFishingProfile(rod?.level || 1);
  const nextAuto = next ? getAutoFishingProfile(next.level) : null;
  let autoLine = '';
  if (currentAuto && nextAuto) {
    autoLine = `挂机：${currentAuto.catchesPerMinute}→${nextAuto.catchesPerMinute} 条/分 · 可钓${formatAutoTierLabel(nextAuto)}`;
  } else if (!currentAuto && nextAuto) {
    autoLine = `升级解锁挂机：每分钟 ${nextAuto.catchesPerMinute} 条 · 可钓${formatAutoTierLabel(nextAuto)}`;
  } else if (currentAuto) {
    autoLine = `挂机：每分钟 ${currentAuto.catchesPerMinute} 条 · 可钓${formatAutoTierLabel(currentAuto)}`;
  }

  return {
    title: next ? `Lv.${rod.level} ${rod.name} → Lv.${next.level} ${next.name}` : `当前装备：${rod.name}（Lv.${rod.level}）`,
    bars,
    autoLine,
  };
}

/**
 * 测量按钮内容宽度并限制在可用范围内
 * @param {CanvasRenderingContext2D} ctx
 * @param {string | import('./canvasUtils.js?v=e72585b2').InlinePart[]} content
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
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onUpgradeRod: () => void,
 *     onUpgradeBasket?: () => void,
 *     onSwitchBiome: (id: string) => void,
 *     onUnlockBiome: (id: string) => void,
 *     onBuyBait: (id: string) => void,
 *     onBuyLegendaryIncense?: () => void,
 *     onRodCharmAction?: (id: string) => void,
 *     onSelectBait: (id: string) => void,
 *     onEquipDecor: (id: string) => void,
 *     onUnequipDecor: () => void,
 *     onHatAction: (id: string) => void,
 *     onClaimQuest: (id: string) => void,
 *     onOpenSeasonalQuests?: () => void,
 *     onBuySkin?: (id: string) => void,
 *     onBuyTailAccessory?: (id: string) => void,
 *     onUpgradeAquarium?: () => void,
 *     onBuyFishFood?: () => void,
 *   }
 * }} opts
 */
export function drawShopDrawer(ctx, opts) {
  const {
    state,
    layout,
    scrollView,
    pressedId,
    paint = true,
    actions,
    adsAvailable = false,
    shopTab = 'gear',
    transitionProgress = 1,
    transitionDir = 1,
    hasNewBiome = false,
  } = opts;
  const activeShopTab = SHOP_TABS.some((t) => t.id === shopTab) ? shopTab : 'gear';
  const badges = computeShopTabBadges(state, { adsAvailable, hasNewBiome });
  // M3-05：激励视频入口只在广告可用、且奖励今天还有次数时出现
  const adOk = (/** @type {any} */ kind, /** @type {any} */ arg) =>
    adsAvailable && typeof state.canUseAdReward === 'function' && state.canUseAdReward(kind, arg).ok;
  /**
   * 珍稀装扮（不能用咕噜币买）的按钮与说明；不是珍稀装扮或已拥有时返回 null
   * @param {'skin' | 'hat' | 'tail'} kind @param {any} item @param {string} prefix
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
  const seasonal = state.getSeasonalEvent?.();
  const seasonalQuests = state.getSeasonalQuests?.() || [];
  const bannerWidth = d.w - pad * 2;
  const bannerH = seasonal ? Math.round(bannerWidth * 200 / 640) : 0;
  const tabBarRect = {
    x: d.x + pad,
    y: d.y + HEADER_H + 4 + (seasonal ? bannerH + 10 : 0),
    w: d.w - pad * 2,
    h: TAB_BAR_H,
  };
  const viewportRect = {
    x: d.x + pad,
    y: tabBarRect.y + tabBarRect.h + 6,
    w: d.w - pad * 2,
    h: Math.max(40, d.y + d.h - (tabBarRect.y + tabBarRect.h + 6) - 10),
  };

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];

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

    const headCy = d.y + HEADER_H * 0.5 + 1;
    drawUiIcon(ctx, 'tab_shop', d.x + pad + 10, headCy, 19);
    ctx.font = font(15.5, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('逗猫竿与装扮', d.x + pad + 26, headCy + THEME.textYOffset);
    drawDashedLine(ctx, d.x + pad, d.y + HEADER_H, d.x + d.w - pad, d.y + HEADER_H, THEME.divider, 1.5);
  }

  if (seasonal) {
    const banner = { x: d.x + pad, y: d.y + HEADER_H + 5, w: bannerWidth, h: bannerH };
    if (paint) {
      const yule = seasonal.id === YULE_EVENT_ID;
      const y = drawStickerRect(ctx, { ...banner, r: 12, fill: yule ? '#dbece9' : '#fbdce5', stroke: yule ? '#4c786c' : '#9d5d76',
        lineWidth: 1.5, shadowOffset: 1, pressed: pressedId === 'shop:seasonal' });
      const image = seasonal.id === 'sakura_festival_2027' ? getMiscImage('event_sakura_banner') : null;
      if (image) {
        ctx.save();
        roundRectPath(ctx, banner.x + 1, y + 1, banner.w - 2, banner.h - 2, 11);
        ctx.clip();
        ctx.drawImage(image, banner.x, y, banner.w, banner.h);
        ctx.restore();
      }
      if (yule) {
        drawHollySprig(ctx, banner.x + banner.w * 0.80, y + banner.h * 0.57, banner.h * 0.024);
      }
      const textX = banner.x + 12;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = yule ? '#274f47' : '#713f55';
      ctx.font = font(17, 700);
      ctx.fillText(seasonal.name, textX, y + banner.h * 0.24);
      ctx.font = font(11, 700);
      ctx.fillText(`剩余 ${seasonalDaysLeft(seasonal, state.now())} 天`, textX, y + banner.h * 0.44);
      ctx.font = font(11, 600);
      wrapText(ctx, seasonal.banner, banner.w * (yule ? 0.58 : 0.47) - 12, 2, 11)
        .forEach((line, index) => ctx.fillText(line, textX, y + banner.h * 0.65 + index * 13));
    }
    if (seasonalQuests.length && actions.onOpenSeasonalQuests) hitTargets.push({
      id: 'shop:seasonal', rect: banner, visualRect: banner, onClick: actions.onOpenSeasonalQuests,
    });
  }

  // 顶部分区标签栏（钓具 / 海域 / 生态缸 / 装扮 / 委托）+ 红点提示
  const tabGap = 5;
  const tabW = (tabBarRect.w - tabGap * (SHOP_TABS.length - 1)) / SHOP_TABS.length;
  const tabH = 28;
  const tabY = tabBarRect.y + (tabBarRect.h - tabH) * 0.5;
  for (let i = 0; i < SHOP_TABS.length; i++) {
    const tab = SHOP_TABS[i];
    const tx = tabBarRect.x + i * (tabW + tabGap);
    const tRect = { x: tx, y: tabY, w: tabW, h: tabH };
    const isActive = activeShopTab === tab.id;
    const hitId = `shop:tab:${tab.id}`;
    if (paint) {
      const oy = drawStickerRect(ctx, {
        x: tRect.x,
        y: tRect.y,
        w: tRect.w,
        h: tRect.h,
        r: 11,
        fill: isActive
          ? pressedId === hitId
            ? THEME.accentOrangePress
            : THEME.accentOrange
          : pressedId === hitId
            ? THEME.cardHighlightBg
            : THEME.cardBg,
        stroke: THEME.ink,
        lineWidth: isActive ? 2 : 1.5,
        shadowOffset: isActive ? 1.8 : 1,
        pressed: pressedId === hitId && !isActive,
      });
      ctx.font = font(11.5, 700);
      ctx.fillStyle = isActive ? THEME.btnTextLight : THEME.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tab.label, tRect.x + tRect.w * 0.5, oy + tRect.h * 0.5 + THEME.textYOffset);

      if (badges[tab.id]) {
        ctx.save();
        ctx.fillStyle = '#e5534b';
        ctx.strokeStyle = THEME.paper;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(tRect.x + tRect.w - 4, oy + 4, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    hitTargets.push({
      id: hitId,
      rect: expandHitRect(tRect, 36, { x: d.x, y: d.y, w: d.w, h: HEADER_H + bannerH + TAB_BAR_H + 10 }),
      visualRect: tRect,
      onClick: () => actions.onSelectShopTab?.(tab.id),
    });
  }

  const eased = easeInOutQuad(transitionProgress);
  const slideOffsetX = (1 - eased) * 18 * (transitionDir >= 0 ? 1 : -1);
  if (paint) {
    drawDashedLine(
      ctx,
      d.x + pad,
      tabBarRect.y + tabBarRect.h + 2,
      d.x + d.w - pad,
      tabBarRect.y + tabBarRect.h + 2,
      THEME.divider,
      1.2
    );
    ctx.save();
    roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
    ctx.clip();
    if (eased < 1) {
      ctx.globalAlpha = 0.25 + 0.75 * eased;
      ctx.translate(slideOffsetX, 0);
    }
  }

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

  // 1. 天气预告卡（海域分区顶部，方便按天气挑海域）
  if (activeShopTab === 'biomes') {
    const wInfo = state.getCurrentWeatherInfo();
    ctx.font = font(11, 500);
    const weatherName = getWeatherDisplayName(wInfo.weather, state.currentBiomeId);
    const forecast = getWeatherDisplayName(wInfo.nextWeather, state.currentBiomeId);
    const weatherDesc = weatherName === '极光' ? '绿与淡紫的光掠过冰面，远洞也亮了起来。' : wInfo.weather.desc;
    const descLines = wrapText(ctx, weatherDesc, innerW, 2, 11);
    const subText = `${fmtCountdown(wInfo.secondsUntilNext)} 后切换为 ${forecast}`;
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
      ctx.fillText(`当前天气：${weatherName}`, viewportRect.x + boxPad + 28, y + boxPad + 10 + THEME.textYOffset);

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

  // 2. 当前逗猫竿卡（钓具分区；GEM-21 “现在 → 下一级”三条对比进度条 + 变化高亮 + Lv.5+ 挂机行）
  if (activeShopTab === 'gear') {
    const rod = state.getCurrentRod();
    const next = state.getNextRod();
    const upgradeStatus =
      typeof state.getRodUpgradeStatus === 'function'
        ? state.getRodUpgradeStatus()
        : {
            ok: Boolean(next && state.shells >= next.costShells && state.purrCoins >= next.costPurr),
            reason: !next ? 'max' : 'funds',
          };
    const cmp = buildRodComparison(rod, next);
    const currentAuto = getAutoFishingProfile(rod.level);
    const nextAuto = next && getAutoFishingProfile(next.level);
    const needTankCap = Boolean(next && next.level === AUTO_FISHING.rodLevel && upgradeStatus.reason === 'aquarium_capacity');

    const noteLines = [];
    ctx.font = font(11, 500);
    if (needTankCap) noteLines.push(`解锁条件：先将生态缸扩至 ${MAX_AQUARIUM_SLOTS} 格（当前 ${state.getAquariumCapacity()} 格）`);
    if (currentAuto || nextAuto) noteLines.push(`停在钓鱼页 ${AUTO_FISHING.idleSeconds} 秒不操作，开始挂机`);

    const subHeaderH = next ? 16 : 0;
    const barsBlockH = cmp.bars.length * 20 + 4;
    const autoRowH = cmp.autoLine ? 22 : 0;
    const noteH = noteLines.length > 0 ? noteLines.length * 14 + 4 : 0;
    const boxH = boxPad * 2 + 22 + subHeaderH + barsBlockH + autoRowH + 8 + 34 + noteH;

    const btnRect = {
      x: viewportRect.x + boxPad,
      y: y + boxPad + 22 + subHeaderH + barsBlockH + autoRowH + 8,
      w: innerW,
      h: 34,
    };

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

      let cy = y + boxPad + 24;
      if (next) {
        ctx.font = font(11, 700);
        ctx.fillStyle = THEME.inkSoft;
        ctx.fillText(fitText(ctx, cmp.title, innerW, 11), viewportRect.x + boxPad, cy + 6 + THEME.textYOffset);
        cy += subHeaderH;
      }

      // 三条对比进度条（遛鱼难度、舒适区、收线速度），变化段高亮
      const labelW = 54;
      const deltaW = 46;
      const barX = viewportRect.x + boxPad + labelW;
      const barW = Math.max(60, innerW - labelW - deltaW - 8);
      const barH = 9;
      for (const bar of cmp.bars) {
        const rowCy = cy + 10;
        ctx.font = font(11, 600);
        ctx.fillStyle = THEME.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(bar.label, viewportRect.x + boxPad, rowCy + THEME.textYOffset);

        const barY = rowCy - barH * 0.5;
        roundRectPath(ctx, barX, barY, barW, barH, 4.5);
        ctx.fillStyle = '#e7decb';
        ctx.fill();

        if (bar.lowerIsBetter) {
          // 遛鱼难度：条越短越轻松；保留段为暖棕，降低的部分用薄荷绿高亮标出
          const remainW = Math.max(4, barW * bar.nextRatio);
          const curW = Math.max(remainW, barW * bar.currentRatio);
          roundRectPath(ctx, barX, barY, remainW, barH, 4.5);
          ctx.fillStyle = '#d49a6a';
          ctx.fill();
          if (bar.changed && curW > remainW + 1) {
            roundRectPath(ctx, barX + remainW - 2, barY, curW - remainW + 2, barH, 4);
            ctx.fillStyle = '#6cc07e';
            ctx.fill();
          }
        } else {
          // 舒适区 / 收线速度：条越长越好；现有为青绿，提升段用暖金高亮
          const baseW = Math.max(4, barW * bar.currentRatio);
          const nextW = Math.max(baseW, barW * bar.nextRatio);
          roundRectPath(ctx, barX, barY, baseW, barH, 4.5);
          ctx.fillStyle = '#7bb896';
          ctx.fill();
          if (bar.changed && nextW > baseW + 1) {
            roundRectPath(ctx, barX + baseW - 2, barY, nextW - baseW + 2, barH, 4);
            ctx.fillStyle = '#f4b942';
            ctx.fill();
          }
        }

        ctx.font = font(11, 700);
        ctx.fillStyle = bar.changed ? (bar.lowerIsBetter ? '#3e8e56' : '#c97a16') : THEME.inkMuted;
        ctx.textAlign = 'right';
        ctx.fillText(bar.deltaText, viewportRect.x + boxPad + innerW, rowCy + THEME.textYOffset);
        cy += 20;
      }

      // Lv.5+ 挂机信息行
      if (cmp.autoLine) {
        cy += 2;
        roundRectPath(ctx, viewportRect.x + boxPad, cy, innerW, 20, 6);
        ctx.fillStyle = THEME.cardHighlightBg;
        ctx.fill();
        ctx.font = font(10.5, 700);
        ctx.fillStyle = '#8b5a1e';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitText(ctx, cmp.autoLine, innerW - 12, 10.5), viewportRect.x + boxPad + 6, cy + 10 + THEME.textYOffset);
      }
    }

    const canUpgrade = Boolean(next && upgradeStatus.ok);
    /** @type {import('./canvasUtils.js?v=e72585b2').InlinePart[]} */
    const rodContent = next
      ? needTankCap
        ? [{ type: 'text', text: `需先将生态缸扩至 ${MAX_AQUARIUM_SLOTS} 格` }]
        : [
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
      if (noteLines.length > 0) {
        ctx.font = font(11, 500);
        ctx.fillStyle = needTankCap ? '#b85c2e' : THEME.inkSoft;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < noteLines.length; i++) {
          ctx.fillText(noteLines[i], viewportRect.x + boxPad, btnRect.y + btnRect.h + 12 + i * 14 + THEME.textYOffset);
        }
      }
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
      const thumbSize = row.decorId || row.tailId ? 34 : row.iconId ? 26 : 0;
      const thumbGap = thumbSize ? 8 : 0;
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
        if (m.thumbSize > 0) {
          const thumbY = ry + (m.rowH - m.thumbSize) * 0.5;
          roundRectPath(ctx, tx, thumbY, m.thumbSize, m.thumbSize, 8);
          ctx.fillStyle = THEME.decorThumbBg;
          ctx.fill();
          ctx.strokeStyle = THEME.divider;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          const cx = tx + m.thumbSize * 0.5;
          const cy = thumbY + m.thumbSize * 0.5;
          if (row.decorId) drawDecorThumb(ctx, row.decorId, cx, cy, m.thumbSize - 6);
          else if (row.tailId) drawTailAccessoryThumb(ctx, row.tailId, cx, cy, m.thumbSize - 6);
          else drawUiIcon(ctx, row.iconId, cx, cy, m.thumbSize - 6);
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

  if (activeShopTab === 'gear' && getAutoFishingProfile(state.rodLevel)) {
    const next = state.getNextBasketUpgrade();
    drawSectionTitle('icon_yarn', '挂机鱼篓');
    drawGroupCard([{
      title: `Lv.${state.basketLevel} · 容量 ${state.getBasketCapacity()} 条`,
      desc: next ? `扩至 ${next.capacity} 条 · ${fmtNum(next.costPurr)} 咕噜币${next.costShells ? ` + ${fmtNum(next.costShells)} 贝壳币` : ''}` : '已升至最高级',
      buttons: next ? [{
        id: 'shop:upgradeBasket',
        content: '升级鱼篓',
        disabled: state.purrCoins < next.costPurr || state.shells < next.costShells,
        onClick: actions.onUpgradeBasket,
      }] : [],
    }], AUTO_FISHING.legendaryHint);
  }

  // 3. 童话海域（海域分区）
  if (activeShopTab === 'biomes') {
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
          : b.unlock.requiresBoth
            ? `图鉴 ${discovered}/${b.unlock.discovered} 种，且需 ${fmtNum(b.unlock.costShells)} 贝壳币`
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
          disabled: !state.canUnlockBiomeWithShells(b.id),
          onClick: () => actions.onUnlockBiome(b.id),
        };
      }
      return { title: b.name, desc, highlight: current && hasSpecies, buttons: [btn] };
    })
  );

  // 4. 鱼饵（钓具分区）
  }
  if (activeShopTab === 'gear') {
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
  const incenseSeconds = state.getLegendaryIncenseSeconds();
  const incenseFull = incenseSeconds >= LEGENDARY_INCENSE.maxSeconds;
  drawGroupCard([{
    title: LEGENDARY_INCENSE.name,
    iconId: 'legendary_incense',
    desc: incenseSeconds > 0
      ? `生效中 ${fmtCountdown(incenseSeconds)} · 传说加成 +${Math.round(LEGENDARY_INCENSE.legendaryBonus * 100)}%`
      : `${LEGENDARY_INCENSE.durationSeconds / 60} 分钟 · 传说加成 +${Math.round(LEGENDARY_INCENSE.legendaryBonus * 100)}%`,
    highlight: incenseSeconds > 0,
    buttons: [{
      id: 'shop:buyLegendaryIncense',
      content: incenseFull ? '时长已满' : [
        { type: 'text', text: `${incenseSeconds > 0 ? '续香' : '点香'} ${fmtNum(LEGENDARY_INCENSE.costShells)}` },
        { type: 'icon', id: 'icon_shell', size: 12 },
      ],
      disabled: incenseFull || state.shells < LEGENDARY_INCENSE.costShells,
      onClick: actions.onBuyLegendaryIncense,
    }],
  }], `生效时可挂机钓到已发现的传说 · 最多累计 ${LEGENDARY_INCENSE.maxSeconds / 3600} 小时`);

  drawSectionTitle('star', '竿饰');
  const charms = state.accessories.rod_charm;
  drawGroupCard(KITTY_ACCESSORIES.rod_charm.map(charm => {
    const equipped = charms.equipped === charm.id;
    const owned = charms.unlocked.includes(charm.id);
    const price = [{ type: 'text', text: fmtNum(charm.costPurr) }, { type: 'icon', id: 'icon_purr', size: 12 }];
    if (charm.costShells > 0) price.push({ type: 'text', text: fmtNum(charm.costShells) }, { type: 'icon', id: 'icon_shell', size: 12 });
    return {
      title: charm.name,
      iconId: ROD_CHARM_ICONS[charm.id],
      desc: `稀有加成 +${Math.round(charm.rareBonus * 100)}%`,
      highlight: equipped,
      buttons: [{
        id: `shop:rodCharm:${charm.id}`,
        content: equipped ? '取下' : owned ? '挂上' : price,
        variant: equipped ? 'neutral' : 'green',
        disabled: !owned && (state.purrCoins < charm.costPurr || state.shells < charm.costShells),
        onClick: () => actions.onRodCharmAction?.(charm.id),
      }],
    };
  }));

  // 5. 生态缸摆件（生态缸分区）
  }
  if (activeShopTab === 'aquarium') {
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

  // 6. 小猫帽子（装扮分区）
  }
  if (activeShopTab === 'wardrobe') {
  drawSectionTitle('hat', '小猫帽子');
  drawGroupCard(
    KITTY_HATS.filter(hat => !hat.eventOnly || state.unlockedHats.includes(hat.id)).map((hat) => {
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

  drawSectionTitle('icon_yarn', '尾巴');
  const tail = state.accessories.tail;
  drawGroupCard(KITTY_ACCESSORIES.tail.filter(item => !item.eventOnly || tail.unlocked.includes(item.id)).map((item) => {
    const equipped = tail.equipped === item.id;
    const owned = tail.unlocked.includes(item.id);
    const prem = premiumRow('tail', item, 'tail');
    if (prem) return { title: item.name, tailId: item.id, desc: prem.desc, highlight: false, buttons: [prem.btn] };
    const price = [{ type: 'text', text: fmtNum(item.costPurr) }, { type: 'icon', id: 'icon_purr', size: 12 }];
    if (item.costShells > 0) price.push({ type: 'text', text: fmtNum(item.costShells) }, { type: 'icon', id: 'icon_shell', size: 12 });
    return { title: item.name, tailId: item.id, desc: item.desc, highlight: equipped, buttons: [{
      id: `shop:tail:${item.id}`,
      content: equipped ? '取下' : owned ? '佩戴' : price,
      variant: equipped ? 'neutral' : 'green',
      disabled: !owned && (state.purrCoins < item.costPurr || state.shells < item.costShells),
      onClick: () => actions.onBuyTailAccessory?.(equipped ? 'none' : item.id),
    }] };
  }));

  // 9. 生态缸扩容 & 收藏陈列柜（生态缸分区）
  }
  if (activeShopTab === 'aquarium') {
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

  // 9b. 收藏陈列柜（生态缸分区）
  const showcaseSlots = Number(state.showcaseSlots) || 0;
  const showcaseCount = Array.isArray(state.showcase) ? state.showcase.length : 0;
  const nextShowcaseCost =
    typeof state.getNextShowcaseSlotCost === 'function' ? state.getNextShowcaseSlotCost() : null;
  drawSectionTitle('sparkle', '收藏陈列柜');
  drawGroupCard([
    {
      title: showcaseSlots > 0 ? `陈列柜 ${showcaseCount}/${showcaseSlots} 格` : '尚未扩建陈列柜',
      desc:
        nextShowcaseCost !== null
          ? '只收巨型或金色个体，按一半产出计入且不占生态缸位置'
          : '收藏陈列柜已扩建至满格，珍藏满满当当',
      highlight: nextShowcaseCost === null && showcaseSlots > 0,
      buttons: [
        nextShowcaseCost !== null
          ? {
              id: 'shop:buyShowcaseSlot',
              content: [
                { type: 'text', text: `扩建 ${fmtNum(nextShowcaseCost)}` },
                { type: 'icon', id: 'icon_purr', size: 12 },
              ],
              variant: 'green',
              disabled: state.purrCoins < nextShowcaseCost,
              minW: 84,
              onClick: () => actions.onBuyShowcaseSlot?.(),
            }
          : { id: 'shop:buyShowcaseSlot', content: '已满格', disabled: true },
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

  // 11. 每日 / 每周喵星委托（委托分区；M3-04：委托从委托池抽取，每周委托周一刷新）
  }
  if (activeShopTab === 'quests') {
  /** @param {import('../core/quests.js?v=e72585b2').Quest} q @param {boolean} [daily] */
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
  if (seasonalQuests.length) {
    drawSectionTitle('quest', seasonal.name + '委托');
    drawGroupCard(seasonalQuests.map(q => {
      const accessory = seasonal.quests?.find(def => def.id === q.id)?.accessory;
      const item = accessory && getKittyAccessory(accessory.slot, accessory.id);
      return { ...questRow(q), desc: item ? `额外奖励：${item.name}` : '' };
    }));
  }
  drawSectionTitle('quest', '每日喵星委托');
  drawGroupCard(state.dailyQuests.map((q) => questRow(q, true)));
  const weekly = Array.isArray(state.weeklyQuests) ? state.weeklyQuests : [];
  if (weekly.length > 0) {
    drawSectionTitle('quest', '每周喵星委托（周一刷新）');
    drawGroupCard(weekly.map((q) => questRow(q, false)));
  }
  }

  const totalContentH = Math.max(0, y - startY);
  scrollView.setMetrics(viewportRect.h, totalContentH);

  if (paint) {
    ctx.restore();
    scrollView.drawScrollbar(ctx, { x: d.x, y: viewportRect.y, w: d.w, h: viewportRect.h });
  }

  return { drawerRect: d, viewportRect, tabBarRect, hitTargets, badges, shopTab: activeShopTab };
}
