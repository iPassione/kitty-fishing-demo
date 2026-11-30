// @ts-check
/**
 * 轻量说明弹窗（GEM-08）：亲密度规则、双货币说明、图鉴四颗收藏星说明。
 * 所有亲密度数值直接从 core/catfishData.js 的 AQUARIUM_AFFECTION 读取，不写死。
 */
import { AQUARIUM_AFFECTION } from '../core/catfishData.js';
import { THEME, font } from './theme.js';
import { drawDashedLine, drawStickerRect, expandHitRect, wrapText } from './canvasUtils.js';
import { drawUiIcon } from './icons.js';
import { drawButton } from './widgets.js';

/**
 * 构建三类说明弹窗的标题与段落文案
 * @param {'affection'|'currency'|'collection_stars'} topic
 */
export function buildHelpContent(topic) {
  if (topic === 'affection') {
    const cfg = AQUARIUM_AFFECTION;
    const cooldownSec = Math.round((cfg.petCooldownMs || 30000) / 1000);
    const purrPct = Math.round((cfg.purrPerLevel || 0.02) * 100);
    const maxPct = purrPct * Math.max(0, cfg.thresholds.length - 1);
    return {
      title: '亲密度说明',
      iconId: 'heart',
      sections: [
        {
          heading: '怎么涨亲密度',
          lines: [
            `• 用手指在鱼身上慢慢来回摸：+${cfg.gains.pet}（每条鱼每 ${cooldownSec} 秒计 1 次）`,
            `• 撒鱼粮时它吃到鱼粮：+${cfg.gains.eat}`,
            `• 单独「喂大」这条鱼：+${cfg.gains.grow}`,
            `• 每条鱼每天最多涨 ${cfg.dailyMax} 点，上限 ${cfg.max} 点，不会下降。`,
          ],
        },
        {
          heading: `升级好处（${cfg.labels.join(' / ')}）`,
          lines: [
            `• 每升 1 级，这条鱼的咕噜币产出 +${purrPct}%（满级 +${maxPct}%）`,
            `• ${cfg.nameLevel} 级起可以给它起名字，显示在缸里和列表中`,
            `• ${cfg.approachLevel} 级起会主动游向你点击的位置`,
            `• ${cfg.bestFriendLevel} 级成为挚友，解锁专属撒娇动作与图鉴爱心`,
          ],
        },
      ],
    };
  }

  if (topic === 'currency') {
    return {
      title: '贝壳币 & 咕噜币',
      iconId: 'icon_shell',
      sections: [
        {
          heading: '贝壳币',
          lines: [
            '• 来源：钓起猫猫鱼后放生、完成每日委托。',
            '• 用途：解锁新海域、购买高级鱼饵、生态缸扩容。',
          ],
        },
        {
          heading: '咕噜币',
          lines: [
            '• 来源：养在生态缸和陈列柜里的猫猫鱼每分钟自动产出（离线也会累积；离线超过 12 小时回来，当批离线收益额外 +35% 回归加成）。',
            '• 用途：升级逗猫竿、购买三档猫猫鱼粮（小袋 / 一包 / 大桶）、生态缸摆件、小猫装扮与陈列柜。',
          ],
        },
      ],
    };
  }

  return {
    title: '图鉴四颗收藏星',
    iconId: 'mark_golden',
    sections: [
      {
        heading: '如何点亮每颗星',
        lines: [
          '• 钓到：首次成功钓起该品种即可点亮。',
          '• 特大：钓起时体长达到该品种前 10%（靠钓起时的运气）。',
          '• 巨型：在生态缸里用猫猫鱼粮「喂大」到超大体型（靠用心养成）。',
          '• 金色：钓起时随机出现的金色个体（用金粉小鱼干饵更容易遇见）。',
        ],
      },
    ],
  };
}

/**
 * 绘制说明弹窗
 * @param {CanvasRenderingContext2D} ctx
 * @param {{
 *   topic: 'affection' | 'currency' | 'collection_stars' | null,
 *   layout: import('./layout.js').UiLayout,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   onClose: () => void,
 * }} opts
 */
export function drawHelpModal(ctx, opts) {
  const { topic, layout, pressedId, paint = true, onClose } = opts;
  if (!topic) return { active: false, hitTargets: [] };

  const content = buildHelpContent(topic);
  const cardW = Math.min(324, layout.innerW - 8);
  const pad = 16;
  const textW = cardW - pad * 2;

  /** @type {Array<{ heading: string, wrapped: string[] }>} */
  const blocks = content.sections.map((sec) => {
    const wrapped = [];
    ctx.font = font(11.5, 500);
    for (const raw of sec.lines) {
      const ls = wrapText(ctx, raw, textW, 3, 11.5);
      for (const l of ls) wrapped.push(l);
    }
    return { heading: sec.heading, wrapped };
  });

  const bodyH = blocks.reduce((sum, b) => sum + 20 + b.wrapped.length * 16 + 8, 0);
  const headH = 42;
  const footH = 48;
  const cardH = Math.min(layout.height - 80, headH + bodyH + footH + 12);
  const cardX = layout.contentX + (layout.contentW - cardW) * 0.5;
  const cardY = (layout.height - cardH) * 0.5;
  const btnW = Math.min(160, cardW - pad * 2);
  const btnH = 34;
  const btnRect = {
    x: cardX + (cardW - btnW) * 0.5,
    y: cardY + cardH - pad - btnH,
    w: btnW,
    h: btnH,
  };

  if (paint) {
    ctx.save();
    ctx.fillStyle = 'rgba(54, 42, 34, 0.46)';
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

    const headCy = cardY + headH * 0.5 + 2;
    drawUiIcon(ctx, content.iconId, cardX + pad + 9, headCy, 17, { active: true });
    ctx.font = font(15, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(content.title, cardX + pad + 24, headCy + THEME.textYOffset);
    drawDashedLine(ctx, cardX + pad, cardY + headH, cardX + cardW - pad, cardY + headH, THEME.divider, 1.4);

    let cy = cardY + headH + 12;
    for (const blk of blocks) {
      ctx.font = font(12, 700);
      ctx.fillStyle = THEME.ink;
      ctx.fillText(blk.heading, cardX + pad, cy + THEME.textYOffset);
      cy += 18;
      ctx.font = font(11.5, 500);
      ctx.fillStyle = THEME.inkSoft;
      for (const line of blk.wrapped) {
        ctx.fillText(line, cardX + pad, cy + THEME.textYOffset);
        cy += 16;
      }
      cy += 8;
    }

    drawButton(ctx, btnRect, '我知道了', {
      variant: 'green',
      pressed: pressedId === 'modal:helpClose',
      radius: 12,
      fontSize: 13,
      shadowOffset: 2,
    });
    ctx.restore();
  }

  return {
    active: true,
    hitTargets: [
      {
        id: 'modal:helpClose',
        rect: expandHitRect(btnRect, 40),
        visualRect: btnRect,
        onClick: onClose,
      },
    ],
  };
}
