// @ts-check
import { getFishStoryRows } from '../core/fishStories.js?v=677b0b85';
/**
 * GEM-18：图鉴详情页弹窗与分享卡渲染
 * - 已解锁喵鱼：海域配色大图（轻柔游动摆尾）、分级稀有度边框、金色版切换、基本信息、我的记录（含首次钓到日期）、四颗收藏星及未点亮获取方式、右上角分享按钮
 * - 未解锁喵鱼：剪影 + 去哪个海域、什么天气碰运气（不剧透立绘）
 */
import {
  COLLECTION_MARKS,
  FISH_GROWTH,
  SIZE_TIERS,
  getBiomeById,
  getGoldenPity,
  getSpeciesById,
} from '../core/catfishData.js?v=677b0b85';
import { getWeatherById } from '../core/weatherSystem.js?v=677b0b85';
import { drawCatfish, resolveFishSizeClass } from '../render/catfishDraw.js?v=677b0b85';
import { THEME, font } from './theme.js?v=677b0b85';
import {
  drawDashedLine,
  drawDashedRect,
  drawStickerRect,
  expandHitRect,
  fitText,
  measureTextWidth,
  roundRectPath,
  wrapText,
} from './canvasUtils.js?v=677b0b85';
import { drawUiIcon } from './icons.js?v=677b0b85';
import { drawBadge, drawButton, drawRarityBadge, drawRarityFrame } from './widgets.js?v=677b0b85';

const BIOME_BG = {
  dandelion_creek: ['#e3f4ee', '#bfe2d6'],
  sakura_lake: ['#fcebf1', '#f4d3df'],
  coral_reef: ['#ddf2f8', '#b5dfec'],
  starlight_sea: ['#252a4a', '#181d38'],
  mist_forest_pool: ['#d7ece4', '#a8cfc1'],
};

const SIZE_CLASS_LABELS = {
  tiny: '迷你体型',
  small: '小型体型',
  medium: '中型体型',
  large: '大型体型',
  giant: '巨无霸体型',
};

const MARK_ICONS = {
  caught: 'mark_caught',
  huge: 'mark_huge',
  giant: 'mark_giant',
  golden: 'mark_golden',
};

/** 台词数据本身可能已经带了引号，避免再包一层 @param {string} q */
function quoteText(q) {
  const t = String(q || '').trim();
  return /^[“"「]/.test(t) ? t : `“${t}”`;
}

/** 格式化首捕时间戳为 YYYY-MM-DD；旧存档缺失时返回“早期记录” @param {number | null | undefined} ts */
export function formatFirstCaughtDate(ts) {
  if (!Number.isFinite(ts) || Number(ts) <= 0) return '早期记录';
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '早期记录';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * 构建四颗收藏星的状态与未点亮获取说明
 * @param {import('../core/gameState.js?v=677b0b85').GameState} state
 * @param {import('../core/catfishData.js?v=677b0b85').CatfishSpecies} sp
 */
export function buildDexStarRows(state, sp) {
  const rec = state.encyclopedia?.[sp.id] || null;
  const marks = rec && typeof state.getSpeciesMarks === 'function' ? state.getSpeciesMarks(sp.id) : [];
  const hugeTier = SIZE_TIERS.find((t) => t.id === 'huge');
  const hugeRatio = hugeTier ? hugeTier.minRatio : 0.85;
  const hugeCm = Math.ceil(sp.minCm + (sp.maxCm - sp.minCm) * hugeRatio);
  const giantCm = Math.ceil(sp.maxCm * (FISH_GROWTH?.giantRatio || 1.25));
  const pity = getGoldenPity(sp.rarity);

  /** @type {Record<string, string>} */
  const hints = {
    caught: '钓起任意一条即可点亮',
    huge: `钓到 ≥ ${hugeCm} cm 即为特大`,
    giant: `在生态缸喂到 ≥ ${giantCm} cm 即为巨型`,
    golden: `钓起金色个体（累计第 ${pity} 条必出）`,
  };

  return COLLECTION_MARKS.map((m) => {
    const lit = marks.includes(m.id);
    return {
      id: m.id,
      label: m.name,
      iconId: MARK_ICONS[m.id] || 'star',
      lit,
      text: lit ? `${m.name} · 已点亮` : `${m.name} · ${hints[m.id] || ''}`,
    };
  });
}

/** @param {import('../core/catfishData.js?v=677b0b85').CatfishSpecies} sp */
function lockedHintText(sp) {
  const biomes = Array.isArray(sp.biomes) && sp.biomes.length > 0
    ? sp.biomes.map((id) => getBiomeById(id)?.name || id).join('、')
    : '任意海域';
  const weathers = Array.isArray(sp.preferredWeathers) && sp.preferredWeathers.length > 0
    ? `${sp.preferredWeathers.map((id) => getWeatherById(id)?.name || id).join('、')}天气时`
    : '任意天气';
  return `去 ${biomes}，${weathers}碰碰运气吧~`;
}

/**
 * 绘制图鉴详情页弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   speciesId: string | null,
 *   goldenPreview: boolean,
 *   state: import('../core/gameState.js?v=677b0b85').GameState,
 *   layout: import('./layout.js?v=677b0b85').UiLayout,
 *   totalTime: number,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onClose: () => void,
 *     onToggleGolden: () => void,
 *     onShare: (speciesId: string, golden: boolean) => void,
 *   }
 * }} opts
 */
const openStoryPages = new WeakMap();

function drawStoryRows(ctx, rows, { x, y, w, h }) {
  const headings = ['初见', '小习惯', '小秘密'];
  rows.forEach((row, i) => {
    const top = y + i * (h / rows.length);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(13, 700);
    ctx.fillText(headings[i], x, top);
    ctx.font = font(12, 500);
    ctx.fillStyle = row.text ? THEME.inkSoft : THEME.inkMuted;
    if (!row.text) {
      ctx.fillText(`再钓 ${row.remaining} 条解锁`, x, top + 21);
      return;
    }
    const lines = wrapText(ctx, row.text, w, 20, 12);
    lines.forEach((line, j) => ctx.fillText(line, x, top + 21 + j * 17));
  });
}

export function drawBookDetailModal(ctx, opts) {
  const { speciesId, goldenPreview, state, layout, totalTime, pressedId, paint = true, actions } = opts;
  if (!speciesId) {
    openStoryPages.delete(state);
    return { active: false, modalRect: null, hitTargets: [] };
  }

  const sp = getSpeciesById(speciesId);
  if (!sp) return { active: false, modalRect: null, hitTargets: [] };
  const rec = state.encyclopedia?.[sp.id] || null;
  const unlocked = Boolean(rec);
  const storyRows = getFishStoryRows(speciesId, rec?.count ?? 0);
  const showStory = openStoryPages.get(state) === speciesId;
  const hasGolden = Boolean(rec && (rec.golden || 0) > 0);
  const showGolden = unlocked && hasGolden && Boolean(goldenPreview);
  const artTier = /** @type {any} */ (sp).artTier || sp.rarity || 'common';
  const sizeClass = resolveFishSizeClass(sp);
  const sizeLabel = SIZE_CLASS_LABELS[sizeClass] || '中型体型';
  const starRows = buildDexStarRows(state, sp);

  const cardW = Math.min(layout.contentW - 24, 348);
  const pad = 14;
  const innerW = cardW - pad * 2;
  const headerH = 34;

  ctx.font = font(12, 500);
  const quoteLines = unlocked ? wrapText(ctx, quoteText(sp.quote), innerW, 2, 12) : wrapText(ctx, lockedHintText(sp), innerW, 2, 12);
  const biomesText = (Array.isArray(sp.biomes) ? sp.biomes : []).map((id) => getBiomeById(id)?.name || id).join('、') || '全部海域';
  const weatherText =
    Array.isArray(sp.preferredWeathers) && sp.preferredWeathers.length > 0
      ? sp.preferredWeathers.map((id) => getWeatherById(id)?.name || id).join('、')
      : '全天候';

  const recordBlockH = unlocked ? 54 : 0;
  const starsBlockH = 18 + starRows.length * 18;
  const storyFooterH = storyRows.length ? 39 : 0;
  const cardMaxH = layout.height - 28;
  const fixedH = storyFooterH + pad * 2 + headerH + 6 + 10 + 22 + 6 + 32 + 6
    + quoteLines.length * 16 + (unlocked ? 8 + recordBlockH : 0) + 10 + starsBlockH;
  const previewH = Math.min(128, Math.max(42, cardMaxH - fixedH));
  const cardH = Math.min(cardMaxH, showStory ? 405 : fixedH + previewH);
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = Math.max(14, (layout.height - cardH) * 0.5);
  const modalRect = { x: cardX, y: cardY, w: cardW, h: cardH };

  const closeSize = 28;
  const closeRect = { x: cardX + cardW - pad - closeSize, y: cardY + pad + 2, w: closeSize, h: closeSize };
  const shareRect = unlocked && !showStory
    ? { x: closeRect.x - 6 - 58, y: cardY + pad + 2, w: 58, h: closeSize }
    : null;
  const pvX = cardX + pad;
  const pvY = cardY + pad + headerH + 6;
  const goldenBtnRect =
    unlocked && hasGolden && !showStory
      ? { x: pvX + innerW - 92, y: pvY + previewH - 28, w: 86, h: 22 }
      : null;

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [
    { id: 'modal:dexClose', rect: expandHitRect(closeRect, 40), visualRect: closeRect, onClick: actions.onClose },
  ];
  if (shareRect) {
    hitTargets.push({
      id: 'modal:dexShare',
      rect: expandHitRect(shareRect, 40),
      visualRect: shareRect,
      onClick: () => actions.onShare(sp.id, showGolden),
    });
  }
  if (goldenBtnRect) {
    hitTargets.push({
      id: 'modal:dexToggleGolden',
      rect: expandHitRect(goldenBtnRect, 36),
      visualRect: goldenBtnRect,
      onClick: actions.onToggleGolden,
    });
  }

  const storyRect = { x: cardX + pad, y: cardY + cardH - 38, w: cardW - pad * 2, h: 28 };
  if (storyRows.length) {
    hitTargets.push({
      id: 'modal:dexStories',
      rect: storyRect,
      visualRect: storyRect,
      onClick: () => {
        if (showStory) openStoryPages.delete(state);
        else openStoryPages.set(state, speciesId);
      },
    });
  }

  if (!paint) {
    return { active: true, modalRect, hitTargets };
  }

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
  if (unlocked) {
    drawRarityFrame(ctx, modalRect, 20, artTier, totalTime, { isModal: true });
  }

  if (storyRows.length) {
    drawButton(ctx, storyRect, showStory ? '返回图鉴详情' : '小故事', {
      variant: 'green', radius: 10, fontSize: 12, pressed: pressedId === 'modal:dexStories',
    });
  }

  // 头部：标题 + 分享按钮 + 关闭按钮
  const headCy = cardY + pad + 16;
  const titleMaxW = Math.max(60, (shareRect ? shareRect.x : closeRect.x) - 8 - (cardX + pad));
  ctx.font = font(17, 700);
  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, showStory ? '小故事' : unlocked ? sp.name : '未解锁喵鱼', titleMaxW, 17), cardX + pad, headCy + THEME.textYOffset);

  if (shareRect) {
    drawButton(
      ctx,
      shareRect,
      [
        { type: 'icon', id: 'camera', size: 12 },
        { type: 'text', text: '分享', weight: 700 },
      ],
      {
        variant: 'green',
        pressed: pressedId === 'modal:dexShare',
        radius: 11,
        fontSize: 11,
        shadowOffset: 1.5,
        lineWidth: 1.6,
      }
    );
  }
  drawButton(ctx, closeRect, '×', {
    variant: 'neutral',
    pressed: pressedId === 'modal:dexClose',
    radius: 14,
    fontSize: 15,
    shadowOffset: 1.5,
    lineWidth: 1.6,
  });
  if (showStory) {
    drawStoryRows(ctx, storyRows, { x: pvX, y: pvY + 11, w: innerW, h: storyRect.y - pvY - 14 });
    ctx.restore();
    return { active: true, modalRect, hitTargets };
  }

  // 1. 海域配色大图区
  const primaryBiome = Array.isArray(sp.biomes) && sp.biomes[0] ? sp.biomes[0] : 'dandelion_creek';
  const [bgTop, bgBot] = /** @type {any} */ (BIOME_BG)[primaryBiome] || BIOME_BG.dandelion_creek;
  ctx.save();
  roundRectPath(ctx, pvX, pvY, innerW, previewH, 14);
  if (unlocked && typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(pvX, pvY, pvX, pvY + previewH);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = unlocked ? bgTop : '#ede4d4';
  }
  ctx.fill();
  ctx.clip();

  const swimY = pvY + previewH * 0.5 + Math.sin(totalTime * 2.2) * 3;
  if (unlocked) {
    drawCatfish(ctx, sp, pvX + innerW * 0.5, swimY, 1.75, totalTime, 1, { golden: showGolden });
  } else {
    // 未解锁：剪影 + 问号，不剧透立绘
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#5c4636';
    ctx.beginPath();
    ctx.ellipse(pvX + innerW * 0.48, swimY, 44, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pvX + innerW * 0.48 + 38, swimY);
    ctx.lineTo(pvX + innerW * 0.48 + 62, swimY - 16);
    ctx.lineTo(pvX + innerW * 0.48 + 62, swimY + 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = font(26, 700);
    ctx.fillStyle = '#9c8b76';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('？', pvX + innerW * 0.5, swimY + THEME.textYOffset);
  }
  ctx.restore();

  if (unlocked) {
    roundRectPath(ctx, pvX, pvY, innerW, previewH, 14);
    ctx.strokeStyle = THEME.borderSubtle;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    drawDashedRect(ctx, pvX, pvY, innerW, previewH, 14, THEME.borderSubtle, 'transparent', 1.8, [5, 4]);
  }

  if (goldenBtnRect) {
    drawButton(ctx, goldenBtnRect, showGolden ? '金色版·切回' : '切金色版', {
      variant: showGolden ? 'orange' : 'neutral',
      pressed: pressedId === 'modal:dexToggleGolden',
      radius: 11,
      fontSize: 10,
      shadowOffset: 1.2,
      lineWidth: 1.4,
    });
  }

  // 2. 徽章 + 体型
  let cy = pvY + previewH + 10;
  const rSize = drawRarityBadge(ctx, pvX, cy, sp.rarity);
  drawBadge(ctx, pvX + rSize.w + 6, cy, sizeLabel, { bg: THEME.cardBg, color: THEME.inkSoft });
  if (showGolden) {
    const sW = drawBadge(ctx, 0, 0, sizeLabel, { paint: false }).w;
    drawBadge(ctx, pvX + rSize.w + 6 + sW + 6, cy, '金色个体', { bg: '#ffe08a', color: '#7a4a00' });
  }
  cy += 26;

  // 3. 出没海域 & 偏好天气
  ctx.font = font(11.5, 600);
  ctx.fillStyle = THEME.inkSoft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, `出没海域：${biomesText}`, innerW, 11.5), pvX, cy + 6 + THEME.textYOffset);
  ctx.fillText(fitText(ctx, `偏好天气：${weatherText}`, innerW, 11.5), pvX, cy + 22 + THEME.textYOffset);
  cy += 34;

  // 4. 台词 / 未解锁提示
  ctx.font = font(12, 500);
  ctx.fillStyle = unlocked ? THEME.ink : THEME.inkMuted;
  for (let i = 0; i < quoteLines.length; i++) {
    ctx.fillText(quoteLines[i], pvX, cy + i * 16 + 6 + THEME.textYOffset);
  }
  cy += quoteLines.length * 16 + 6;

  // 5. 我的记录（仅已解锁）
  if (unlocked && rec) {
    roundRectPath(ctx, pvX, cy, innerW, recordBlockH, 10);
    ctx.fillStyle = THEME.cardBg;
    ctx.fill();
    ctx.strokeStyle = THEME.borderSubtle;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const firstDate = formatFirstCaughtDate(rec.firstCaughtAt);
    ctx.font = font(11.5, 600);
    ctx.fillStyle = THEME.ink;
    ctx.fillText(`钓起次数：${rec.count || 0} 条`, pvX + 10, cy + 16 + THEME.textYOffset);
    ctx.fillText(`最大体长：${rec.maxCm || 0} cm`, pvX + innerW * 0.5, cy + 16 + THEME.textYOffset);
    ctx.fillStyle = THEME.inkSoft;
    ctx.fillText(`金色个体：${rec.golden || 0} 条`, pvX + 10, cy + 38 + THEME.textYOffset);
    ctx.fillText(`首次钓到：${firstDate}`, pvX + innerW * 0.5, cy + 38 + THEME.textYOffset);
    cy += recordBlockH + 8;
  }

  // 6. 四颗收藏星状态
  drawDashedLine(ctx, pvX, cy, pvX + innerW, cy, THEME.divider, 1.2);
  cy += 12;
  ctx.font = font(11.5, 700);
  ctx.fillStyle = THEME.ink;
  ctx.fillText('四颗收藏星', pvX, cy + THEME.textYOffset);
  cy += 16;

  for (let i = 0; i < starRows.length; i++) {
    const row = starRows[i];
    const ry = cy + i * 18;
    ctx.save();
    if (!row.lit) ctx.globalAlpha = 0.4;
    drawUiIcon(ctx, row.iconId, pvX + 7, ry, 12, {
      color: row.lit ? (row.id === 'golden' ? '#c98a00' : THEME.ink) : '#b5a792',
      active: row.lit,
    });
    ctx.restore();
    ctx.font = font(11, row.lit ? 600 : 500);
    ctx.fillStyle = row.lit ? THEME.ink : THEME.inkMuted;
    ctx.fillText(fitText(ctx, row.text, innerW - 20, 11), pvX + 18, ry + THEME.textYOffset);
  }

  ctx.restore();
  return { active: true, modalRect, hitTargets };
}

/**
 * 渲染图鉴分享卡片（用于右上角分享按钮生成离线卡片图）
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   speciesId: string,
 *   golden: boolean,
 *   state: import('../core/gameState.js?v=677b0b85').GameState,
 *   width?: number,
 *   height?: number,
 *   totalTime?: number,
 * }} opts
 */
export function renderDexShareCard(ctx, opts) {
  const { speciesId, golden, state, width = 360, height = 460, totalTime = 0 } = opts;
  const sp = getSpeciesById(speciesId);
  const rec = state.encyclopedia?.[speciesId];
  if (!sp || !rec) return false;
  const showGolden = Boolean(golden && (rec.golden || 0) > 0);
  const artTier = /** @type {any} */ (sp).artTier || sp.rarity || 'common';
  const primaryBiome = Array.isArray(sp.biomes) && sp.biomes[0] ? sp.biomes[0] : 'dandelion_creek';
  const [bgTop, bgBot] = /** @type {any} */ (BIOME_BG)[primaryBiome] || BIOME_BG.dandelion_creek;

  ctx.save();
  ctx.fillStyle = THEME.paper;
  ctx.fillRect(0, 0, width, height);
  drawRarityFrame(ctx, { x: 10, y: 10, w: width - 20, h: height - 20 }, 18, artTier, totalTime, { isModal: true });

  const pvX = 24;
  const pvY = 26;
  const pvW = width - 48;
  const pvH = 190;
  ctx.save();
  roundRectPath(ctx, pvX, pvY, pvW, pvH, 14);
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(pvX, pvY, pvX, pvY + pvH);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = bgTop;
  }
  ctx.fill();
  ctx.clip();
  drawCatfish(ctx, sp, pvX + pvW * 0.5, pvY + pvH * 0.5, 2.1, totalTime, 1, { golden: showGolden });
  ctx.restore();

  let cy = pvY + pvH + 22;
  ctx.font = font(20, 700);
  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(showGolden ? `金色 · ${sp.name}` : sp.name, width * 0.5, cy);

  cy += 24;
  const rW = drawRarityBadge(ctx, 0, 0, sp.rarity, { paint: false }).w;
  drawRarityBadge(ctx, (width - rW) * 0.5, cy - 10, sp.rarity);

  cy += 28;
  ctx.font = font(13, 600);
  ctx.fillStyle = THEME.inkSoft;
  ctx.fillText(
    `钓起 ${rec.count || 0} 条 · 最大 ${rec.maxCm || 0} cm · 首捕 ${formatFirstCaughtDate(rec.firstCaughtAt)}`,
    width * 0.5,
    cy
  );

  cy += 28;
  ctx.font = font(12.5, 500);
  ctx.fillStyle = THEME.ink;
  const lines = wrapText(ctx, quoteText(sp.quote), width - 56, 2, 12.5);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width * 0.5, cy + i * 18);
  }

  ctx.font = font(11, 600);
  ctx.fillStyle = THEME.inkMuted;
  ctx.fillText('《喵星垂钓》猫猫鱼绘本图鉴', width * 0.5, height - 28);
  ctx.restore();
  return true;
}
