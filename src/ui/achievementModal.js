import { ACHIEVEMENTS, ACHIEVEMENT_GROUPS, achievementMetrics } from '../core/achievements.js?v=489f6f6b';
import { getUiImage } from '../render/assetLoader.js?v=489f6f6b';
import { drawStickerRect, fitText, roundRectPath } from './canvasUtils.js?v=489f6f6b';
import { THEME, font } from './theme.js?v=489f6f6b';
import { drawButton } from './widgets.js?v=489f6f6b';

function label(ctx, text, x, y, size = 12, weight = 600, color = THEME.ink, max = Infinity) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.fillText(Number.isFinite(max) ? fitText(ctx, text, max, size) : text, x, y + THEME.textYOffset);
}

export function drawTrophy(ctx, x, y, scale = 1, color = '#c19147', icon = 'icon_trophy') {
  const image = getUiImage(icon);
  if (image) {
    const half = 14 * scale;
    ctx.drawImage(image, x - half, y - half, half * 2, half * 2);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-5, -6);
  ctx.lineTo(-9, -6);
  ctx.quadraticCurveTo(-9, 0, -4, 0);
  ctx.moveTo(5, -6);
  ctx.lineTo(9, -6);
  ctx.quadraticCurveTo(9, 0, 4, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.lineTo(6, -8);
  ctx.quadraticCurveTo(5, 1, 1, 2);
  ctx.lineTo(1, 6);
  ctx.lineTo(5, 6);
  ctx.lineTo(5, 8);
  ctx.lineTo(-5, 8);
  ctx.lineTo(-5, 6);
  ctx.lineTo(-1, 6);
  ctx.lineTo(-1, 2);
  ctx.quadraticCurveTo(-5, 1, -6, -8);
  ctx.fill();
  ctx.restore();
}

export function drawAchievementNotice(ctx, layout, notice, paint, onClick, fishingPage) {
  if (!notice) return null;
  const w = Math.min(layout.contentW - 28, 300);
  const rect = { x: layout.contentX + (layout.contentW - w) / 2, y: fishingPage ? layout.tabBarY - 82 : layout.hudTopY + layout.hudRowH + 58, w, h: 40 };
  if (paint) {
    drawButton(ctx, rect, '', { variant: 'gold', radius: 13 });
    drawTrophy(ctx, rect.x + 20, rect.y + 20, 0.8);
    label(ctx, '成就达成 · ' + notice.name, rect.x + 35, rect.y + 20, 13, 700, THEME.ink, w - 48);
  }
  return { id: 'hud:achievementNotice', rect, onClick };
}

export function drawAchievementModal(ctx, { state, layout, group, page, paint, pressedId, actions }) {
  const category = ACHIEVEMENT_GROUPS.find(entry => entry.id === group);
  const badge = group === 'tank' ? 'badge_aquarium' : 'badge_' + group;
  const earned = new Set(state.achievements.earned);
  const claimed = new Set(state.achievements.claimed);
  const metrics = achievementMetrics(state);
  const entries = ACHIEVEMENTS.filter(def => def.group === group)
    .sort((a, b) => Number(earned.has(b.id)) - Number(earned.has(a.id)));
  const w = Math.min(374, layout.contentW - 24);
  const rowsPerPage = Math.max(2, Math.min(5, Math.floor((layout.height - 148) / 78)));
  const h = 116 + rowsPerPage * 78;
  const x = layout.contentX + (layout.contentW - w) / 2;
  const y = (layout.height - h) / 2;
  const pad = 12;
  const pages = Math.ceil(entries.length / rowsPerPage);
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const hits = [];
  const button = (id, rect, text, action, opts = {}) => {
    if (!opts.disabled) hits.push({ id, rect, onClick: action });
    if (paint) drawButton(ctx, rect, text, { radius: 9, fontSize: 11, pressed: pressedId === id, ...opts });
  };
  if (paint) {
    ctx.save();
    ctx.fillStyle = THEME.scrim;
    ctx.fillRect(0, 0, layout.width, layout.height);
    drawStickerRect(ctx, { x, y, w, h, r: 18, fill: THEME.paper, stroke: THEME.ink, lineWidth: 2, shadowOffset: 3 });
    drawTrophy(ctx, x + 23, y + 25);
    label(ctx, '成就与称号', x + 38, y + 25, 16, 700);
  }
  button('modal:achClose', { x: x + w - 41, y: y + 11, w: 29, h: 28 }, '×', actions.close);
  const groupW = (w - pad * 2 - 4 * 4) / ACHIEVEMENT_GROUPS.length;
  ACHIEVEMENT_GROUPS.forEach((item, i) => {
    button('modal:achGroup:' + item.id, { x: x + pad + i * (groupW + 4), y: y + 48, w: groupW, h: 28 },
      item.name, () => actions.group(item.id), { variant: group === item.id ? 'active' : 'neutral' });
  });
  entries.slice(safePage * rowsPerPage, (safePage + 1) * rowsPerPage).forEach((def, i) => {
    const ry = y + 84 + i * 78;
    const unlocked = earned.has(def.id);
    const amount = unlocked ? def.target : Math.min(def.target, metrics[def.metric] || 0);
    const textX = x + 40;
    const claimText = claimed.has(def.id) ? '已领取' : unlocked ? '领取' : '待达成';
    const reward = def.reward;
    const rewardText = reward.food ? '鱼粮 +' + reward.food : reward.shells ? '贝壳币 +' + reward.shells : '咕噜币 +' + reward.purr;
    if (paint) {
      roundRectPath(ctx, x + 10, ry, w - 20, 70, 11);
      ctx.fillStyle = i % 2 ? '#f8ecd9' : '#f4e6cf';
      ctx.fill();
      drawTrophy(ctx, x + 25, ry + 20, 0.95, unlocked ? category.color : '#b3a590', unlocked ? badge : 'badge_locked');
      label(ctx, def.name, textX, ry + 13, 13, 700, THEME.ink, w - 102);
      label(ctx, def.explanation, textX, ry + 30, 11, 500, THEME.inkSoft, w - 102);
      const progressW = w - 115;
      ctx.fillStyle = '#e5d6ba';
      ctx.fillRect(textX, ry + 43, progressW, 4);
      ctx.fillStyle = category.color;
      ctx.fillRect(textX, ry + 43, progressW * amount / def.target, 4);
      label(ctx, amount + '/' + def.target + '  ·  ' + rewardText, textX, ry + 57, 10, 600, THEME.inkSoft, progressW);
    }
    button('modal:achClaim:' + def.id, { x: x + w - 65, y: ry + 12, w: 49, h: 25 },
      claimText, () => actions.claim(def.id), { disabled: !unlocked || claimed.has(def.id), variant: 'green' });
    if (unlocked && def.title) {
      const selected = state.achievements.title === def.id;
      button('modal:achTitle:' + def.id, { x: x + w - 99, y: ry + 42, w: 83, h: 22 },
        selected ? '卸下称号' : def.title, () => actions.title(def.id), { variant: selected ? 'green' : 'neutral', fontSize: 10 });
    }
  });
  const fy = y + h - 31;
  button('modal:achPrev', { x: x + pad, y: fy, w: 58, h: 23 }, '上一页', () => actions.page(safePage - 1), { disabled: safePage === 0 });
  button('modal:achNext', { x: x + w - pad - 58, y: fy, w: 58, h: 23 }, '下一页',
    () => actions.page(safePage + 1), { disabled: safePage === pages - 1 });
  if (paint) {
    label(ctx, (safePage + 1) + ' / ' + pages, x + w / 2 - 13, fy + 12);
    ctx.restore();
  }
  return hits;
}
