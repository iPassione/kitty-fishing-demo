// @ts-check
/**
 * 钓起结算弹窗（全屏暖棕色遮罩 + 居中绘本卡片 + 实时鱼类动态预览 + 放入生态缸/温柔放生双按钮）
 * 对齐 docs/UI_SPEC.md 7.2 节。
 */
import { GOLDEN_PURR_MULTIPLIER, SIZE_TIERS, getBiomeById } from '../core/catfishData.js?v=e72585b2';
import { getCatfishImage, getJormungandrHeadImage, preloadJormungandrParts } from '../render/assetLoader.js?v=e72585b2';
import { drawCatfish } from '../render/catfishDraw.js?v=e72585b2';
import {
  JORMUNGANDR_CUTSCENE_DURATION,
  JORMUNGANDR_ID,
  computeJormungandrCutsceneState,
  drawJormungandrCatchCutscene,
} from '../render/jormungandr.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import {
  drawDashedRect,
  drawStickerRect,
  fitText,
  roundRectPath,
  wrapText,
} from './canvasUtils.js?v=e72585b2';
import { drawUiIcon } from './icons.js?v=e72585b2';
import { drawBadge, drawButton, drawRarityBadge, drawRarityFrame } from './widgets.js?v=e72585b2';

// M3-07 金色个体徽章配色（暖金底 + 深棕字）
const GOLDEN_BADGE_BG = '#ffe08a';
const GOLDEN_BADGE_TEXT = '#7a4a00';

/** 记录每次钓起结算的起始时刻，用于传说慢动作与神话全屏演出 @type {WeakMap<object, number>} */
const revealStartMap = new WeakMap();

const KUN_WING_DURATION = 1.5;

/** 鲲猫身后的鹏翼从背脊向两侧展开，并在结算画面中消散。 */
function drawKunWings(ctx, x, y, previewWidth, elapsed) {
  if (elapsed >= KUN_WING_DURATION) return;
  const unfold = 1 - (1 - Math.min(1, elapsed / 0.42)) ** 3;
  const opacity = Math.min(1, elapsed / 0.12) * (1 - Math.max(0, (elapsed - 0.55) / 0.95));
  if (opacity <= 0) return;

  const unit = previewWidth / 200;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= opacity;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side * (0.32 + unfold * 0.68) * unit, unit);
    ctx.rotate(-0.32 * (1 - unfold));
    const light = ctx.createLinearGradient(1, 16, 97, -39);
    light.addColorStop(0, 'rgba(87, 139, 174, 0.64)');
    light.addColorStop(0.54, 'rgba(124, 180, 208, 0.55)');
    light.addColorStop(1, 'rgba(255, 249, 222, 0.14)');
    ctx.fillStyle = light;
    ctx.strokeStyle = 'rgba(248, 247, 225, 0.8)';
    ctx.lineWidth = 0.9;
    for (let feather = 0; feather < 6; feather++) {
      const tipX = 95 - feather * 8;
      const tipY = -45 + feather * 9;
      ctx.beginPath();
      ctx.moveTo(2, 16);
      ctx.bezierCurveTo(26, -18, tipX - 15, tipY - 6, tipX, tipY);
      ctx.bezierCurveTo(tipX - 8, tipY + 15, 35, 28 + feather * 2, 2, 16);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 神话钓起全屏演出：暗场 + 纵贯光柱 + 上升流光粒子
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} elapsed
 * @param {number} totalTime
 */
function drawMythicCutsceneBackdrop(ctx, width, height, centerX, centerY, elapsed, totalTime) {
  ctx.save();
  // 1. 深邃暗场遮罩
  const darkAlpha = Math.min(0.84, 0.58 + elapsed * 0.45);
  ctx.fillStyle = `rgba(18, 12, 34, ${darkAlpha})`;
  ctx.fillRect(0, 0, width, height);

  // 2. 纵贯全屏的流光光柱
  const beamPulse = 0.88 + 0.12 * Math.sin(totalTime * 3.2);
  const outerW = Math.min(width * 0.72, 240) * beamPulse;
  if (typeof ctx.createLinearGradient === 'function') {
    const outerGrad = ctx.createLinearGradient(centerX - outerW * 0.5, 0, centerX + outerW * 0.5, 0);
    outerGrad.addColorStop(0, 'rgba(216, 75, 143, 0)');
    outerGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.24)');
    outerGrad.addColorStop(0.5, 'rgba(255, 242, 198, 0.44)');
    outerGrad.addColorStop(0.72, 'rgba(125, 211, 252, 0.24)');
    outerGrad.addColorStop(1, 'rgba(216, 75, 143, 0)');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(centerX - outerW * 0.5, 0, outerW, height);

    const coreW = outerW * 0.36;
    const coreGrad = ctx.createLinearGradient(centerX - coreW * 0.5, 0, centerX + coreW * 0.5, 0);
    coreGrad.addColorStop(0, 'rgba(255, 250, 232, 0)');
    coreGrad.addColorStop(0.5, 'rgba(255, 252, 238, 0.52)');
    coreGrad.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(centerX - coreW * 0.5, 0, coreW, height);
  }

  // 3. 卡片中心扩散光晕
  if (typeof ctx.createRadialGradient === 'function') {
    const burstR = Math.min(width, height) * (0.42 + 0.05 * Math.sin(totalTime * 2.6));
    const halo = ctx.createRadialGradient(centerX, centerY, 16, centerX, centerY, burstR);
    halo.addColorStop(0, 'rgba(255, 236, 179, 0.42)');
    halo.addColorStop(0.5, 'rgba(232, 121, 249, 0.18)');
    halo.addColorStop(1, 'rgba(125, 211, 252, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(centerX, centerY, burstR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. 全屏上升流光星粒
  const colors = ['#fff5c2', '#fbcfe8', '#bae6fd', '#e9d5ff'];
  for (let i = 0; i < 24; i++) {
    const speed = 28 + (i % 5) * 14;
    const py = height - (((totalTime * speed + i * 67) % (height + 40)) - 20);
    const px = ((i * 79 + 23) % Math.max(40, width - 20)) + 10 + Math.sin(totalTime * 1.8 + i) * 10;
    const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(totalTime * 4.5 + i * 1.3));
    ctx.globalAlpha = tw * 0.85;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(px, py, 1.5 + (i % 3) * 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 传说钓起慢动作背景光晕
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} elapsed
 * @param {number} totalTime
 */
function drawLegendaryBackdrop(ctx, width, height, centerX, centerY, elapsed, totalTime) {
  ctx.save();
  ctx.fillStyle = 'rgba(46, 32, 20, 0.64)';
  ctx.fillRect(0, 0, width, height);
  if (typeof ctx.createRadialGradient === 'function') {
    const slowPhase = Math.min(1, elapsed / 0.9);
    const rad = Math.min(width, height) * (0.34 + 0.12 * slowPhase + 0.03 * Math.sin(totalTime * 2.2));
    const glow = ctx.createRadialGradient(centerX, centerY, 18, centerX, centerY, rad);
    glow.addColorStop(0, 'rgba(255, 224, 130, 0.42)');
    glow.addColorStop(0.55, 'rgba(245, 184, 65, 0.16)');
    glow.addColorStop(1, 'rgba(245, 184, 65, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(centerX, centerY, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 弹窗数据行：体长、体型档位（特大时标出），生态缸产出（金色个体按翻倍后显示）。
 * @param {any} res engine.caughtResult
 * @param {import('../core/catfishData.js?v=e72585b2').CatfishSpecies} sp
 */
export function catchStatsText(res, sp) {
  const tier = SIZE_TIERS.find((t) => t.id === res.sizeTier);
  const tierText = tier && tier.id === 'huge' ? ` · ${tier.name}` : '';
  const purr = Math.round(sp.purrPerMin * (res.golden ? GOLDEN_PURR_MULTIPLIER : 1) * 10) / 10;
  return `体长 ${res.cm} cm${tierText} · 生态缸产出 ${purr}/分`;
}

/**
 * 绘制钓起结算弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   state: import('../core/gameState.js?v=e72585b2').GameState,
 *   engine: import('../core/fishingEngine.js?v=e72585b2').FishingEngine,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   totalTime: number,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   actions: {
 *     onKeepTank: () => void,
 *     onStartReplaceTank?: () => void,
 *     onReleaseShells: () => void,
 *   }
 * }} opts
 */
export function drawCatchModal(ctx, opts) {
  const { state, engine, layout, totalTime, pressedId, paint = true, actions } = opts;
  const res = engine.caughtResult;
  if (engine.phase !== 'caught' || !res) {
    return { active: false, modalRect: null, hitTargets: [] };
  }

  const sp = res.species;
  const isJormungandr = sp?.id === JORMUNGANDR_ID;
  if (isJormungandr) {
    // 演出第 0 帧即预热盘蛇、猫头与全部蛇身部件贴图，避免切结算卡瞬间闪占位鱼
    getCatfishImage(JORMUNGANDR_ID);
    getJormungandrHeadImage();
    preloadJormungandrParts();
  }
  if (!revealStartMap.has(res)) {
    revealStartMap.set(res, totalTime);
  }
  const startTime = revealStartMap.get(res) ?? totalTime;
  const elapsed = Number.isFinite(opts.cutsceneElapsed)
    ? Math.max(0, Number(opts.cutsceneElapsed))
    : Math.max(0, totalTime - startTime);
  const jormState = isJormungandr ? computeJormungandrCutsceneState(elapsed) : null;

  // GEM-26：世界蛇钓起时先播 2.6 秒全屏绕屏 + 咬尾 + 托尔抬爪彩蛋演出，结束后切结算卡
  if (jormState && jormState.inCutscene) {
    if (paint) {
      drawJormungandrCatchCutscene(ctx, {
        width: layout.width,
        height: layout.height,
        elapsed,
        totalTime,
        golden: Boolean(res.golden),
      });
    }
    const fullRect = { x: 0, y: 0, w: layout.width, h: layout.height };
    const skipHits = elapsed >= 0.45
      ? [{
          id: 'modal:jormCutsceneSkip',
          rect: fullRect,
          visualRect: fullRect,
          onClick: () => {
            revealStartMap.set(res, totalTime - JORMUNGANDR_CUTSCENE_DURATION);
          },
        }]
      : [];
    return { active: true, modalRect: fullRect, hitTargets: skipHits, cutscene: true };
  }

  const cardW = Math.min(layout.contentW - 36, 340);
  const pad = 16;
  const innerW = cardW - pad * 2;
  const previewW = Math.min(200, innerW);
  const previewH = 120;

  ctx.font = font(13, 500);
  const quoteLines = wrapText(ctx, sp.quote, innerW, 2, 13);

  const hasNewBiome = Array.isArray(res.newlyUnlockedBiomes) && res.newlyUnlockedBiomes.length > 0;
  let biomeLines = [];
  if (hasNewBiome) {
    const names = res.newlyUnlockedBiomes.map((id) => getBiomeById(id)?.name || id).join('、');
    ctx.font = font(11, 600);
    biomeLines = wrapText(ctx, `解锁新海域：${names}（去工坊切换）`, innerW - 34, 2, 11);
  }
  const biomeBannerH = hasNewBiome ? 14 + biomeLines.length * 15 : 0;
  const legendaryNote = typeof opts.firstLegendaryNote === 'string' && opts.firstLegendaryNote ? opts.firstLegendaryNote : '';
  const legendaryNoteH = legendaryNote ? 20 : 0;

  // 自上而下精准测量卡片总高度
  const cardH =
    pad +
    previewH +
    12 +
    20 + // 徽章行
    10 +
    24 + // 鱼名 H1
    6 +
    18 + // 数据行
    8 +
    quoteLines.length * 18 +
    legendaryNoteH +
    (hasNewBiome ? 10 + biomeBannerH : 0) +
    14 +
    42 + // 按钮行
    pad;

  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = Math.max(18, (layout.height - cardH) * 0.5);
  const modalRect = { x: cardX, y: cardY, w: cardW, h: cardH };

  if (paint) {
    const artTier = /** @type {any} */ (sp).artTier || sp.rarity || 'common';
    const cardCx = cardX + cardW * 0.5;
    const cardCy = cardY + cardH * 0.5;

    ctx.save();
    if (isJormungandr) {
      drawJormungandrCatchCutscene(ctx, {
        width: layout.width,
        height: layout.height,
        elapsed,
        totalTime,
        golden: Boolean(res.golden),
      });
    } else if (artTier === 'mythic') {
      drawMythicCutsceneBackdrop(ctx, layout.width, layout.height, cardCx, cardCy, elapsed, totalTime);
    } else if (artTier === 'legendary') {
      drawLegendaryBackdrop(ctx, layout.width, layout.height, cardCx, cardCy, elapsed, totalTime);
    } else {
      // 暖棕色全屏遮罩
      ctx.fillStyle = THEME.scrim;
      ctx.fillRect(0, 0, layout.width, layout.height);
    }

    if (jormState && (jormState.cardAlpha < 0.999 || jormState.cardScale < 0.999)) {
      ctx.globalAlpha *= jormState.cardAlpha;
      ctx.translate(cardCx, cardCy);
      ctx.scale(jormState.cardScale, jormState.cardScale);
      ctx.translate(-cardCx, -cardCy);
    }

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

    // GEM-01 稀有度分级边框与光效（蓝细边 / 紫边+缓光斑 / 金边+环绕光晕 / 神话流光边+粒子）
    drawRarityFrame(ctx, modalRect, 20, artTier, totalTime, { isModal: true });

    // 1. 鱼预览画布区（200×120，实时呼吸摆尾；传说钓起前 0.9 秒采用慢动作表现）
    const pvX = cardX + (cardW - previewW) * 0.5;
    const pvY = cardY + pad;
    drawDashedRect(
      ctx,
      pvX,
      pvY,
      previewW,
      previewH,
      14,
      THEME.previewWaterBorder,
      THEME.previewWaterBg,
      2,
      [6, 4]
    );
    ctx.save();
    roundRectPath(ctx, pvX + 2, pvY + 2, previewW - 4, previewH - 4, 12);
    ctx.clip();
    if (sp.id === 'siberian_kun') {
      drawKunWings(ctx, pvX + previewW * 0.5, pvY + previewH * 0.5, previewW, elapsed);
    }
    const fishAnimTime =
      artTier === 'legendary' && elapsed < 0.9
        ? startTime + elapsed * 0.32
        : artTier === 'legendary'
          ? startTime + 0.9 * 0.32 + (elapsed - 0.9)
          : totalTime;
    drawCatfish(ctx, sp, pvX + previewW * 0.5, pvY + previewH * 0.5, 1.55, fishAnimTime, 1, {
      golden: Boolean(res.golden),
    });
    ctx.restore();

    // 2. 徽章行（居中横排，间距 6px）
    let cy = pvY + previewH + 12;
    /** @type {Array<{ kind: 'rarity' | 'new' | 'rec' | 'golden', w: number }>} */
    const badges = [
      { kind: 'rarity', w: drawRarityBadge(ctx, 0, 0, sp.rarity, { paint: false }).w },
    ];
    // M3-07 金色个体
    if (res.golden) {
      badges.push({ kind: 'golden', w: drawBadge(ctx, 0, 0, '金色!', { bg: GOLDEN_BADGE_BG, color: GOLDEN_BADGE_TEXT, paint: false }).w });
    }
    if (res.isNew) {
      badges.push({ kind: 'new', w: drawBadge(ctx, 0, 0, 'NEW 图鉴!', { paint: false }).w });
    }
    if (res.isRecord) {
      badges.push({
        kind: 'rec',
        w: drawBadge(ctx, 0, 0, '破纪录!', { bg: THEME.badgeRecBg, color: THEME.badgeRecText, paint: false }).w,
      });
    }
    const badgesW = badges.reduce((s, b) => s + b.w, 0) + Math.max(0, badges.length - 1) * 6;
    let bx = cardX + (cardW - badgesW) * 0.5;
    for (const b of badges) {
      if (b.kind === 'rarity') {
        drawRarityBadge(ctx, bx, cy, sp.rarity);
      } else if (b.kind === 'golden') {
        drawBadge(ctx, bx, cy, '金色!', { bg: GOLDEN_BADGE_BG, color: GOLDEN_BADGE_TEXT });
      } else if (b.kind === 'new') {
        drawBadge(ctx, bx, cy, 'NEW 图鉴!', { bg: THEME.badgeNewBg, color: THEME.badgeNewText });
      } else {
        drawBadge(ctx, bx, cy, '破纪录!', { bg: THEME.badgeRecBg, color: THEME.badgeRecText });
      }
      bx += b.w + 6;
    }

    // 3. 喵鱼名（20px 700）
    cy += 20 + 22;
    ctx.font = font(20, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, sp.name, innerW, 20), cardX + cardW * 0.5, cy + THEME.textYOffset);

    // 4. 数据行（13px 600）
    cy += 21;
    ctx.font = font(13, 600);
    ctx.fillStyle = THEME.ink;
    ctx.fillText(
      fitText(ctx, catchStatsText(res, sp), innerW, 13),
      cardX + cardW * 0.5,
      cy + THEME.textYOffset
    );

    // 5. 绘本语录（最多 2 行居中）
    cy += 20;
    ctx.font = font(13, 500);
    ctx.fillStyle = THEME.inkSoft;
    for (let i = 0; i < quoteLines.length; i++) {
      ctx.fillText(quoteLines[i], cardX + cardW * 0.5, cy + i * 18 + THEME.textYOffset);
    }
    cy += quoteLines.length * 18;

    // GEM-24 #8：首次钓起传说时的世界观小字（不作为弹出提示）
    if (legendaryNote) {
      cy += 4;
      ctx.font = font(11, 500);
      ctx.fillStyle = THEME.inkMuted;
      ctx.fillText(fitText(ctx, legendaryNote, innerW, 11), cardX + cardW * 0.5, cy + 6 + THEME.textYOffset);
      cy += 16;
    }

    // 6. 新海域解锁提示条
    if (hasNewBiome) {
      cy += 6;
      roundRectPath(ctx, cardX + pad, cy, innerW, biomeBannerH, 10);
      ctx.fillStyle = THEME.cardHighlightBg;
      ctx.fill();
      ctx.strokeStyle = THEME.borderSubtle;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawUiIcon(ctx, 'icon_map', cardX + pad + 16, cy + biomeBannerH * 0.5, 16);
      ctx.font = font(11, 600);
      ctx.fillStyle = THEME.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < biomeLines.length; i++) {
        ctx.fillText(biomeLines[i], cardX + pad + 28, cy + 12 + i * 15 + THEME.textYOffset);
      }
      cy += biomeBannerH;
    }
    ctx.restore();
  }

  // 7. 双操作按钮（等宽 2 列，间距 10px，高 42px）
  const btnY = cardY + cardH - pad - 42;
  const btnGap = 10;
  const btnW = (innerW - btnGap) * 0.5;
  const keepRect = { x: cardX + pad, y: btnY, w: btnW, h: 42 };
  const releaseRect = { x: cardX + pad + btnW + btnGap, y: btnY, w: btnW, h: 42 };

  // M3-01 / GEM-19：缸未满时放进生态缸；缸满时按钮变为“替换”
  const capacity = Math.max(1, Math.floor(Number(state.getAquariumCapacity?.()) || 6));
  const tankFull = state.aquarium.length >= capacity;
  const keepLabel = tankFull
    ? `替换 (${state.aquarium.length}/${capacity})`
    : `放进生态缸 (${state.aquarium.length}/${capacity})`;
  const foodValue = Math.max(0, Math.floor(Number(res.foodValue) || 0));

  /** @type {import('./canvasUtils.js?v=e72585b2').InlinePart[]} */
  // 窄屏按钮宽度不足时省略“温柔”二字，保证贝壳与鱼粮数字不溢出
  const releaseVerb = btnW < 130 ? '放生' : '温柔放生';
  const releaseContent = [
    { type: 'text', text: `${releaseVerb} +${res.shellValue}` },
    { type: 'icon', id: 'icon_shell', size: 12 },
  ];
  if (foodValue > 0) {
    releaseContent.push({ type: 'text', text: ` +${foodValue}` }, { type: 'icon', id: 'icon_fish_food', size: 12 });
  }

  const keepHitId = tankFull ? 'modal:replace' : 'modal:keep';
  if (paint) {
    drawButton(ctx, keepRect, keepLabel, {
      variant: 'green',
      pressed: pressedId === keepHitId,
      disabled: false,
      radius: 12,
      fontSize: 11,
    });
    drawButton(ctx, releaseRect, releaseContent, {
      variant: 'orange',
      pressed: pressedId === 'modal:release',
      radius: 12,
      fontSize: 11,
    });
  }

  /** @type {Array<{ id: string, rect: { x: number, y: number, w: number, h: number }, visualRect: { x: number, y: number, w: number, h: number }, onClick: () => void }>} */
  const hitTargets = [];
  if (tankFull) {
    hitTargets.push({
      id: 'modal:replace',
      rect: keepRect,
      visualRect: keepRect,
      onClick: () => (actions.onStartReplaceTank ? actions.onStartReplaceTank() : actions.onKeepTank()),
    });
  } else {
    hitTargets.push({
      id: 'modal:keep',
      rect: keepRect,
      visualRect: keepRect,
      onClick: actions.onKeepTank,
    });
  }
  hitTargets.push({
    id: 'modal:release',
    rect: releaseRect,
    visualRect: releaseRect,
    onClick: actions.onReleaseShells,
  });

  return { active: true, modalRect, hitTargets };
}
