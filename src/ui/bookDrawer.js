// @ts-check
/**
 * 猫猫鱼绘本图鉴抽屉（2 列网格卡片、虚拟裁剪、零 Emoji、支持贴图与手绘双轨缩略图）
 * 对齐 docs/UI_SPEC.md 7.3 节。
 */
import { AQUARIUM_AFFECTION, BIOMES, CATFISH_SPECIES, COLLECTION_MARKS, getBiomeById, getSpeciesForBiome } from '../core/catfishData.js?v=e72585b2';
import { affectionLevel } from '../core/aquariumLife.js?v=e72585b2';
import { getWeatherById } from '../core/weatherSystem.js?v=e72585b2';
import { drawCatfish } from '../render/catfishDraw.js?v=e72585b2';
import { drawTrophy } from './achievementModal.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import {
  drawDashedLine,
  drawDashedRect,
  drawStickerRect,
  expandHitRect,
  fitText,
  intersectRect,
  measureTextWidth,
  roundRectPath,
  wrapText,
} from './canvasUtils.js?v=e72585b2';
import { drawUiIcon } from './icons.js?v=e72585b2';
import { drawButton, drawRarityBadge, drawRarityFrame, resolveRarityMeta } from './widgets.js?v=e72585b2';

const HEADER_H = 44;
const CARD_H = 198;
const GRID_GAP = 8;
const TAB_H = 51;
const TAB_GAP = 6;
const SHORT_BIOME_NAMES = {
  dandelion_creek: '蒲公英溪',
  sakura_lake: '樱花湖',
  starlight_sea: '星光海',
};
const BOOK_PAGES = [
  { id: 'all', name: '全部', species: CATFISH_SPECIES },
  ...BIOMES.map(({ id, name }) => ({
    id, name: SHORT_BIOME_NAMES[id] || name, species: getSpeciesForBiome(id),
  })),
];
const cardTextByContext = new WeakMap();
const biographyBySpecies = new WeakMap();

/** 收藏星在卡片上对应的图标 id（GEM-01 / IMG-04，贴图未到时由 icons.js 矢量绘制） @type {Record<string, string>} */
const MARK_ICONS = {
  caught: 'mark_caught',
  huge: 'mark_huge',
  giant: 'mark_giant',
  golden: 'mark_golden',
};

/** @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp */
function speciesBiomeWeatherText(sp) {
  const biomes = Array.isArray(sp.biomes)
    ? sp.biomes.map((id) => getBiomeById(id)?.name || id).join('、')
    : '全部海域';
  if (!Array.isArray(sp.preferredWeathers) || sp.preferredWeathers.length === 0) {
    return `出没：${biomes}`;
  }
  const weathers = sp.preferredWeathers
    .map((id) => getWeatherById(id)?.name || id)
    .join('、');
  return `出没：${biomes} · 偏好 ${weathers}`;
}

// Static card text changes only with the species, discovery status, or layout width.
function bookCardText(ctx, sp, width, discovered) {
  let cache = cardTextByContext.get(ctx);
  if (cache?.width !== width) {
    cache = { width, cards: new Map() };
    cardTextByContext.set(ctx, cache);
  }
  const key = sp.id + ':' + discovered;
  let text = cache.cards.get(key);
  if (!text) {
    let biography = biographyBySpecies.get(sp);
    if (biography === undefined) {
      biography = speciesBiomeWeatherText(sp);
      biographyBySpecies.set(sp, biography);
    }
    ctx.font = font(11, 500);
    const quote = wrapText(ctx, discovered ? sp.quote : '去水边甩毛线球碰碰运气吧~', width, 2, 11);
    ctx.font = font(10.5, 600);
    text = { quote, bio: wrapText(ctx, biography, width, 2, 10.5) };
    cache.cards.set(key, text);
  }
  return text;
}

function bookTabs(ctx, state, viewport, scroll, selectedId, pressedId, paint, onSelect) {
  const hits = [];
  const widths = BOOK_PAGES.map(page => Math.max(66, page.name.length * 13 + 32));
  const contentWidth = widths.reduce((sum, w) => sum + w, 0) + TAB_GAP * (widths.length - 1);
  scroll?.setMetrics(viewport.w, contentWidth);
  let x = viewport.x - (scroll?.offset || 0);
  if (paint) {
    ctx.save();
    roundRectPath(ctx, viewport.x, viewport.y, viewport.w, viewport.h, 8);
    ctx.clip();
  }
  BOOK_PAGES.forEach((page, i) => {
    const rect = { x, y: viewport.y + 2, w: widths[i], h: 42 };
    x += rect.w + TAB_GAP;
    const visible = intersectRect(rect, viewport);
    if (!visible) return;
    const id = `book:biome:${page.id}`;
    hits.push({
      id,
      rect: visible,
      onClick: () => {
        if (rect.x < viewport.x) scroll?.wheel(rect.x - viewport.x);
        else if (rect.x + rect.w > viewport.x + viewport.w) {
          scroll?.wheel(rect.x + rect.w - viewport.x - viewport.w);
        }
        onSelect?.(page.id);
      },
    });
    if (!paint) return;
    const selected = page.id === selectedId;
    const locked = page.id !== 'all' && !state.isBiomeUnlocked(page.id);
    const total = page.species.length;
    const found = page.species.filter(sp => state.encyclopedia[sp.id]).length;
    drawButton(ctx, rect, '', {
      variant: selected ? 'orange' : 'neutral', pressed: pressedId === id, radius: 9, shadowOffset: 1,
    });
    const cx = rect.x + rect.w / 2;
    const badgeX = rect.x + rect.w - 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = locked && !selected ? THEME.inkMuted : THEME.ink;
    ctx.font = font(13, 700);
    ctx.fillText(page.name, cx - (locked ? 4 : 0), rect.y + 14);
    ctx.font = font(11, 600);
    ctx.fillText(`${found}/${total}`, cx, rect.y + 30);
    if (locked) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(badgeX, rect.y + 14, 2.5, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(badgeX - 3.5, rect.y + 14, 7, 5);
    }
    if (total > 0 && found === total) {
      drawUiIcon(ctx, 'star', badgeX, rect.y + 30, 10, { color: '#c28324', active: true });
    }
  });
  if (paint) {
    ctx.restore();
    if (scroll?.maxOffset() > 0) {
      const thumbW = viewport.w * (viewport.w / contentWidth);
      const progress = Math.min(1, Math.max(0, scroll.offset / scroll.maxOffset()));
      ctx.fillStyle = THEME.divider;
      ctx.fillRect(viewport.x, viewport.y + TAB_H - 3, viewport.w, 2);
      ctx.fillStyle = THEME.scrollbar;
      ctx.fillRect(viewport.x + (viewport.w - thumbW) * progress, viewport.y + TAB_H - 3, thumbW, 2);
    }
  }
  return hits;
}

/**
 * 绘制图鉴抽屉
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   scrollView: import('./scrollView.js?v=e72585b2').ScrollView,
 *   tabScroll?: import('./scrollView.js?v=e72585b2').ScrollView,
 *   selectedPageId?: string,
 *   getSilhouette?: (species: any) => HTMLCanvasElement | null,
 *   totalTime: number,
 *   pressedId?: string | null,
 *   paint?: boolean,
 *   actions?: { onOpenHelp?: (topic: 'collection_stars') => void, onOpenAchievements?: () => void,
 *     onOpenBookDetail?: (id: string) => void, onSelectBookPage?: (id: string) => void },
 * }} opts
 */
export function drawBookDrawer(ctx, opts) {
  const { state, layout, scrollView, tabScroll, selectedPageId = 'all', getSilhouette,
    totalTime, pressedId = null, paint = true, actions } = opts;
  const d = layout.drawerRect;
  const pad = 14;
  const achievementTitle = state.getAchievementTitle?.() || '';
  const headerH = HEADER_H + (achievementTitle ? 20 : 0);
  const tabRect = { x: d.x + pad, y: d.y + headerH + 3, w: d.w - pad * 2, h: TAB_H };
  const page = BOOK_PAGES.find(({ id }) => id === selectedPageId) || BOOK_PAGES[0];
  const { species } = page;
  const locked = page.id !== 'all' && !state.isBiomeUnlocked(page.id);
  const lockNoteH = locked ? 22 : 0;
  const cardH = locked ? 96 : CARD_H;
  const viewportRect = {
    x: d.x + pad,
    y: tabRect.y + TAB_H + lockNoteH + 5,
    w: d.w - pad * 2,
    h: Math.max(40, d.h - headerH - TAB_H - lockNoteH - 18),
  };

  const totalRows = Math.ceil(species.length / 2);
  const contentH = totalRows > 0 ? totalRows * cardH + (totalRows - 1) * GRID_GAP + 6 : 0;
  scrollView.setMetrics(viewportRect.h, contentH);

  // GEM-08：图鉴标题右侧的“？”说明按钮（解释四颗收藏星）
  const headCy = d.y + HEADER_H * 0.5 + 2;
  const helpSize = 24;
  const helpRect = {
    x: d.x + d.w - pad - helpSize,
    y: headCy - helpSize * 0.5,
    w: helpSize,
    h: helpSize,
  };
  const trophyRect = { x: helpRect.x - 38, y: helpRect.y - 2, w: 29, h: 28 };
  const hitTargets = [
    { id: 'book:achievements', rect: trophyRect, visualRect: trophyRect, onClick: () => actions?.onOpenAchievements?.() },
    {
      id: 'book:starsHelp',
      rect: expandHitRect(helpRect, 40, d),
      visualRect: helpRect,
      onClick: () => actions?.onOpenHelp?.('collection_stars'),
    },
  ];

  const colW = (viewportRect.w - GRID_GAP) * 0.5;
  const stepY = cardH + GRID_GAP;
  const startRow = Math.max(0, Math.floor(scrollView.offset / stepY));
  const endRow = Math.min(totalRows - 1, Math.floor((scrollView.offset + viewportRect.h) / stepY));

  for (let row = startRow; !locked && row <= endRow; row++) {
    for (let col = 0; col < 2; col++) {
      const idx = row * 2 + col;
      if (idx >= species.length) break;
      const sp = species[idx];
      const cx = viewportRect.x + col * (colW + GRID_GAP);
      const cy = viewportRect.y + row * stepY - scrollView.offset;
      const cardRect = { x: cx, y: cy, w: colW, h: CARD_H };
      const clipped = intersectRect(cardRect, viewportRect);
      if (clipped) {
        hitTargets.push({
          id: `book:card:${sp.id}`,
          rect: clipped,
          visualRect: cardRect,
          onClick: () => actions?.onOpenBookDetail?.(sp.id),
        });
      }
    }
  }

  if (!paint) {
    hitTargets.push(...bookTabs(ctx, state, tabRect, tabScroll, page.id, pressedId, false, actions?.onSelectBookPage));
    return { drawerRect: d, viewportRect, tabRect, hitTargets };
  }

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

  // 吸顶标题栏
  drawUiIcon(ctx, 'tab_book', d.x + pad + 10, headCy, 20);
  const prog = state.getCollectionProgress();
  const speciesProgress = `${state.getDiscoveredCount()}/${state.getTotalSpeciesCount()}`;
  const starProgress = `${prog.stars}/${prog.total}`;
  const titleText = `猫猫鱼绘本图鉴 (${speciesProgress}) · 收藏 ${starProgress}`;
  const titleWidth = Math.max(60, trophyRect.x - 4 - (d.x + pad + 26));
  ctx.font = font(16, 700);
  if (measureTextWidth(ctx, titleText) > titleWidth) ctx.font = font(14, 700);
  const visibleTitle = measureTextWidth(ctx, titleText) <= titleWidth
    ? titleText
    : `图鉴 ${speciesProgress} · 收藏 ${starProgress}`;
  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    fitText(ctx, visibleTitle, titleWidth, 14),
    d.x + pad + 26,
    headCy + THEME.textYOffset
  );
  drawButton(ctx, trophyRect, '', { variant: 'neutral', pressed: pressedId === 'book:achievements', radius: 10 });
  drawTrophy(ctx, trophyRect.x + trophyRect.w / 2, headCy, 0.82);
  if (achievementTitle) {
    ctx.fillStyle = '#94622c';
    ctx.font = font(11, 700);
    ctx.fillText(achievementTitle, d.x + pad + 26, headCy + 20 + THEME.textYOffset);
  }
  drawButton(ctx, helpRect, '?', {
    variant: 'neutral',
    pressed: pressedId === 'book:starsHelp',
    radius: 12,
    fontSize: 13,
    shadowOffset: 1.4,
    lineWidth: 1.6,
  });
  drawDashedLine(ctx, d.x + pad, d.y + headerH, d.x + d.w - pad, d.y + headerH, THEME.divider, 1.5);
  hitTargets.push(...bookTabs(ctx, state, tabRect, tabScroll, page.id, pressedId, true, actions?.onSelectBookPage));
  if (locked) {
    ctx.font = font(11, 600);
    ctx.fillStyle = THEME.inkMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('海域未解锁', viewportRect.x + 3, viewportRect.y - 12);
  }

  // 可裁剪滚动区域 + 虚拟行裁剪
  ctx.save();
  roundRectPath(ctx, viewportRect.x - 2, viewportRect.y, viewportRect.w + 4, viewportRect.h, 10);
  ctx.clip();

  for (let row = startRow; row <= endRow; row++) {
    for (let col = 0; col < 2; col++) {
      const idx = row * 2 + col;
      if (idx >= species.length) break;
      const sp = species[idx];
      const cx = viewportRect.x + col * (colW + GRID_GAP);
      const cy = viewportRect.y + row * stepY - scrollView.offset;
      if (locked) {
        drawDashedRect(ctx, cx, cy, colW, cardH, 12, THEME.borderSubtle, THEME.cardLockedBg, 1.6, [4, 4]);
        const silhouette = getSilhouette?.(sp);
        if (silhouette) ctx.drawImage(silhouette, cx + (colW - 80) / 2, cy + 8, 80, 80);
        else drawUiIcon(ctx, 'charm_fish', cx + colW / 2, cy + cardH / 2, 36, { color: '#968574' });
        continue;
      }
      const rec = state.encyclopedia[sp.id];
      const meta = resolveRarityMeta(sp.rarity);
      const artTier = /** @type {any} */ (sp).artTier || sp.rarity;

      const cardPad = 8;
      const innerW = colW - cardPad * 2;

      ctx.save();
      if (!rec) ctx.globalAlpha = 0.78;
      roundRectPath(ctx, cx, cy, colW, CARD_H, 12);
      ctx.fillStyle = rec ? THEME.cardBg : THEME.cardLockedBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 缩略图区域（74px 高）
      const thumbX = cx + cardPad;
      const thumbY = cy + cardPad;
      const thumbW = innerW;
      const thumbH = 74;

      if (rec) {
        ctx.save();
        roundRectPath(ctx, thumbX, thumbY, thumbW, thumbH, 9);
        ctx.fillStyle = meta.bg;
        ctx.fill();
        ctx.clip();

        // 柔和底水带 + 阴影椭圆
        ctx.fillStyle = 'rgba(105, 177, 173, 0.16)';
        ctx.fillRect(thumbX, thumbY + thumbH * 0.52, thumbW, thumbH * 0.48);
        ctx.fillStyle = 'rgba(92, 70, 54, 0.08)';
        ctx.beginPath();
        ctx.ellipse(thumbX + thumbW * 0.5, thumbY + thumbH * 0.82, thumbW * 0.24, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        drawCatfish(ctx, sp, thumbX + thumbW * 0.5, thumbY + thumbH * 0.52, 0.94, totalTime, 1, {
          golden: Boolean(rec.golden),
        });
        ctx.restore();

        // GEM-02：5 级挚友在图鉴卡片缩略图右上角显示一个小爱心
        const hasBestFriend =
          (Array.isArray(state.aquarium) &&
            state.aquarium.some(
              (f) => f.speciesId === sp.id && affectionLevel(f.affection) >= AQUARIUM_AFFECTION.bestFriendLevel
            )) ||
          (Array.isArray(state.showcase) &&
            state.showcase.some(
              (f) => f.speciesId === sp.id && affectionLevel(f.affection) >= AQUARIUM_AFFECTION.bestFriendLevel
            ));
        if (hasBestFriend) {
          drawUiIcon(ctx, 'heart', thumbX + thumbW - 11, thumbY + 11, 13, { color: '#f28482', active: true });
        }

        roundRectPath(ctx, thumbX, thumbY, thumbW, thumbH, 9);
        ctx.strokeStyle = '#eadcc8';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        drawDashedRect(ctx, thumbX, thumbY, thumbW, thumbH, 9, THEME.borderSubtle, '#efe6d5', 1.8, [4, 4]);
        ctx.font = font(22, 700);
        ctx.fillStyle = '#bfb099';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('？', thumbX + thumbW * 0.5, thumbY + thumbH * 0.5 + THEME.textYOffset);
      }

      // 顶部信息行：左稀有度星级徽章 + 右最大体长/未遇见
      const infoY = thumbY + thumbH + 6;
      const compactBadge = innerW < 145;
      const badgeSize = drawRarityBadge(ctx, thumbX, infoY, sp.rarity, { compact: compactBadge });
      const rightLabel = rec ? `最大 ${rec.maxCm}cm` : '未遇见';
      ctx.font = font(11, 600);
      ctx.fillStyle = THEME.inkSoft;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const rightMaxW = Math.max(24, innerW - badgeSize.w - 4);
      ctx.fillText(
        fitText(ctx, rightLabel, rightMaxW, 11),
        thumbX + innerW,
        infoY + badgeSize.h * 0.5 + THEME.textYOffset
      );

      // 鱼名（14px 700）
      const nameY = infoY + badgeSize.h + 11;
      ctx.font = font(14, 700);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      // GEM-01 收藏星图标：钓到 / 特大 / 巨型 / 金色（优先 IMG-04 贴图，缺失时矢量图标）
      const marks = rec ? state.getSpeciesMarks(sp.id) : [];
      const markStep = 14;
      const markW = rec ? COLLECTION_MARKS.length * markStep : 0;
      ctx.fillText(fitText(ctx, rec ? sp.name : '？？？', innerW - markW - (rec ? 4 : 0), 14), thumbX, nameY + THEME.textYOffset);
      if (rec) {
        COLLECTION_MARKS.forEach((m, i) => {
          const lit = marks.includes(m.id);
          const iconId = MARK_ICONS[m.id] || 'star';
          const mx = thumbX + innerW - markW + markStep * 0.5 + i * markStep;
          ctx.save();
          if (!lit) ctx.globalAlpha = 0.36;
          drawUiIcon(ctx, iconId, mx, nameY, 12, {
            color: lit ? (m.id === 'golden' ? '#c98a00' : THEME.ink) : '#b5a792',
            active: lit,
          });
          ctx.restore();
        });
      }

      // 语录（最多 2 行 11px）
      const quoteY = nameY + 14;
      const text = bookCardText(ctx, sp, innerW, Boolean(rec));
      ctx.font = font(11, 500);
      ctx.fillStyle = THEME.inkSoft;
      const quoteLines = text.quote;
      for (let q = 0; q < quoteLines.length; q++) {
        ctx.fillText(quoteLines[q], thumbX, quoteY + q * 14 + THEME.textYOffset);
      }

      // 出没海域 / 偏好天气（最多 2 行 10.5px）
      const bioY = quoteY + 30;
      ctx.font = font(10.5, 600);
      ctx.fillStyle = THEME.inkMuted;
      const bioLines = text.bio;
      for (let b = 0; b < bioLines.length; b++) {
        ctx.fillText(bioLines[b], thumbX, bioY + b * 13 + THEME.textYOffset);
      }

      // GEM-01 稀有度分级边框与光效（已发现的卡片展示）
      if (rec) {
        drawRarityFrame(ctx, { x: cx, y: cy, w: colW, h: CARD_H }, 12, artTier, totalTime);
      }

      ctx.restore();
    }
  }

  ctx.restore();
  scrollView.drawScrollbar(ctx, { x: d.x, y: viewportRect.y, w: d.w, h: viewportRect.h });

  return { drawerRect: d, viewportRect, tabRect, hitTargets };
}
