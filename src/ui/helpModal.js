// @ts-check
/**
 * 轻量说明弹窗：玩法、亲密度、双货币和图鉴收藏星。
 * 所有亲密度数值直接从 core/catfishData.js 的 AQUARIUM_AFFECTION 读取，不写死。
 */
import { AQUARIUM_AFFECTION } from '../core/catfishData.js?v=e72585b2';
import { THEME, font } from './theme.js?v=e72585b2';
import { drawDashedLine, drawStickerRect, expandHitRect, wrapText } from './canvasUtils.js?v=e72585b2';
import { drawUiIcon } from './icons.js?v=e72585b2';
import { drawButton } from './widgets.js?v=e72585b2';

/** @typedef {'affection'|'currency'|'collection_stars'|'gameplay'} HelpTopic */

const GAMEPLAY_PAGES = [
  {
    tab: '钓具',
    sections: [
      { heading: '鱼竿和鱼篓', lines: ['升级鱼竿会让遛鱼更轻松。Lv.5 起停在垂钓页 20 秒不动就会自动挂机，鱼篓要另外升级才能装更多鱼。'] },
      { heading: '竿饰和运气', lines: ['挂上竿饰，稀有喵鱼更容易上钩。越精致的竿饰，稀有加成越高。'] },
      { heading: '传说诱鱼香', lines: ['点香或看广告可暂时提高遇到传说的机会，重复购买可延长时长。传说喵鱼只会咬住有人在等它的鱼线。', '诱鱼香生效时，挂机只可能遇到已经见过的传说。挂机一直钓不到神话。'] },
    ],
  },
  {
    tab: '水边',
    sections: [
      { heading: '新海域与天气偏好', lines: ['解锁新海域后，点顶部海域胶囊或去工坊海域列表切换。图鉴会写每种鱼喜欢的天气，挑它喜欢的天气去钓，更容易碰见它。'] },
      { heading: '四种水边小事', lines: ['鱼群路过，等鱼的时间会缩短。雨后遇见彩虹，稀有喵鱼更容易上钩。', '漂流瓶可以捞起来读纸条。点一下流星许愿，下一竿会遇到稀有喵鱼。'] },
      { heading: '生态缸互动与鱼粮', lines: ['生态缸右上拿出逗猫棒后，在水中长按并拖动即可挥动羽毛逗鱼。', '「撒鱼粮」让整缸产出 +35%，「喂大」只让单条鱼长大并加亲密度。同种喵鱼的性格也可能不同，摸一摸就能发现它们各自的反应。'] },
    ],
  },
  {
    tab: '日常',
    sections: [
      { heading: '成就和称号', lines: ['从图鉴里的奖杯打开成就。完成后记得领奖，有些成就还能领取和佩戴称号。'] },
      { heading: '每日签到', lines: ['点顶部的小日历，今天可以领一份。中间漏几天，回来还是接着领下一份。'] },
      { heading: '季节活动', lines: ['活动期间去工坊看横幅和委托。完成限时委托，可以拿到平时买不到的装扮。'] },
    ],
  },
];

export const GAMEPLAY_HINTS = Object.freeze({
  auto_fishing_intro: '停在钓鱼页 20 秒不动就会开始挂机',
  legendary_incense_intro: '诱鱼香会暂时提高遇到传说的机会，重复购买可以延长时间。',
  yunmeng_marsh_intro: '云梦泽开了，去海域列表切换。挑喵鱼偏爱的天气来试一竿吧。',
  first_legendary_catch: '传说喵鱼只会咬住有人在等它的鱼线。',
});

export function drawGameplayHint(ctx, layout, hint, remaining) {
  const w = Math.min(320, layout.innerW - 8);
  const x = layout.innerX + (layout.innerW - w) / 2;
  const y = layout.hudTopY + layout.hudRowH + 46;
  ctx.save();
  ctx.globalAlpha = Math.min(1, remaining * 2);
  ctx.font = font(12, 700);
  const lines = wrapText(ctx, hint, w - 24, 3, 12);
  const h = 16 + lines.length * 18;
  drawStickerRect(ctx, { x, y, w, h, r: 13, fill: THEME.paper, stroke: THEME.ink, lineWidth: 1.5, shadowOffset: 2 });
  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, x + w / 2, y + 17 + i * 18));
  ctx.restore();
}

/**
 * @param {HelpTopic} topic
 * @param {number} [page]
 */
export function buildHelpContent(topic, page = 0) {
  if (topic === 'gameplay') {
    return { title: '玩法说明', iconId: 'icon_shell', sections: (GAMEPLAY_PAGES[page] ?? GAMEPLAY_PAGES[0]).sections };
  }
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
 *   topic: HelpTopic | null,
 *   page?: number,
 *   onPage?: (page: number) => void,
 *   layout: import('./layout.js?v=e72585b2').UiLayout,
 *   pressedId: string | null,
 *   paint?: boolean,
 *   onClose: () => void,
 * }} opts
 */
export function drawHelpModal(ctx, opts) {
  const { topic, page = 0, onPage, layout, pressedId, paint = true, onClose } = opts;
  if (!topic) return { active: false, hitTargets: [] };

  const content = buildHelpContent(topic, page);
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
  const pageTabs = topic === 'gameplay' ? GAMEPLAY_PAGES : [];
  const headH = pageTabs.length ? 76 : 42;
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
  const hitTargets = [{
    id: 'modal:helpClose',
    rect: expandHitRect(btnRect, 40),
    visualRect: btnRect,
    onClick: onClose,
  }];
  const tabW = (cardW - 2 * pad - 12) / 3;
  const tabs = pageTabs.map(({ tab }, i) => {
    const rect = { x: cardX + pad + i * (tabW + 6), y: cardY + 40, w: tabW, h: 28 };
    const id = `modal:helpPage:${i}`;
    hitTargets.push({ id, rect, visualRect: rect, onClick: () => onPage?.(i) });
    return { rect, id, tab };
  });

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

    const headCy = cardY + 23;
    drawUiIcon(ctx, content.iconId, cardX + pad + 9, headCy, 17, { active: true });
    ctx.font = font(15, 700);
    ctx.fillStyle = THEME.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(content.title, cardX + pad + 24, headCy + THEME.textYOffset);
    tabs.forEach(({ rect, id, tab }, i) => drawButton(ctx, rect, tab, {
      variant: page === i ? 'green' : 'neutral', pressed: pressedId === id, fontSize: 12, radius: 9,
    }));
    drawDashedLine(ctx, cardX + pad, cardY + headH, cardX + cardW - pad, cardY + headH, THEME.divider, 1.4);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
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

  return { active: true, hitTargets };
}
