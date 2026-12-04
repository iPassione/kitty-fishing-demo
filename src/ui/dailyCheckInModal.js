import { CHECK_IN_REWARDS } from '../core/dailyCheckIn.js?v=677b0b85';
import { KITTY_SKINS } from '../core/catfishData.js?v=677b0b85';
import { drawFishingKitty } from '../render/catfishDraw.js?v=677b0b85';
import { getMiscImage, getUiImage } from '../render/assetLoader.js?v=677b0b85';
import { roundRectPath } from './canvasUtils.js?v=677b0b85';
import { THEME, font } from './theme.js?v=677b0b85';
import { drawButton } from './widgets.js?v=677b0b85';

function box(ctx, x, y, w, h, radius, fill) {
  ctx.fillStyle = fill;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
}

export function drawCheckInCalendarIcon(ctx, x, y, available) {
  ctx.save();
  const image = getUiImage('icon_calendar');
  if (image) {
    ctx.drawImage(image, x - 12, y - 12, 24, 24);
    if (available) box(ctx, x + 6, y - 10, 5, 5, 2.5, '#bc582f');
    ctx.restore();
    return;
  }
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  roundRectPath(ctx, x - 7, y - 6, 14, 13, 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 4, y - 8);
  ctx.lineTo(x - 4, y - 4);
  ctx.moveTo(x + 4, y - 8);
  ctx.lineTo(x + 4, y - 4);
  ctx.moveTo(x - 6, y - 2);
  ctx.lineTo(x + 6, y - 2);
  ctx.stroke();
  if (available) box(ctx, x - 2, y, 4, 4, 2, '#c77b39');
  ctx.restore();
}

function label(ctx, text, x, y, size, color = THEME.ink, maxWidth) {
  ctx.fillStyle = color;
  ctx.font = font(size, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (maxWidth) ctx.fillText(text, x, y, maxWidth);
  else ctx.fillText(text, x, y);
}

function rewardLines(reward) {
  if (reward.bait?.golden_lure) return ['鱼粮 ×5', '金粉饵 ×3'];
  if (reward.food) return [`鱼粮 ×${reward.food}`];
  if (reward.shells) return [`贝壳 ×${reward.shells}`];
  return [`猫薄荷 ×${reward.bait.catnip_bell}`];
}

export function drawDailyCheckInModal(ctx, { state, layout, time, pressedId, paint, actions }) {
  const status = state.getDailyCheckInStatus();
  const { progress, rounds } = state.dailyCheckIn;
  const w = Math.min(layout.innerW, 364);
  const h = Math.min(370, layout.height - 40);
  const x = (layout.width - w) / 2;
  const y = (layout.height - h) / 2;
  const close = { x: x + w - 44, y: y + 10, w: 34, h: 34 };
  const claim = { x: x + 34, y: y + h - 51, w: w - 68, h: 37 };
  const hits = [{ id: 'checkIn:close', rect: close, onClick: actions.close }];
  if (status.canClaim) hits.push({ id: 'checkIn:claim', rect: claim, onClick: actions.claim });
  else hits.push({ id: 'checkIn:done', rect: claim, onClick: actions.close });
  if (!paint) return hits;

  ctx.save();
  ctx.fillStyle = 'rgba(51, 41, 33, .55)';
  ctx.fillRect(0, 0, layout.width, layout.height);
  box(ctx, x, y, w, h, 20, '#fff4dc');
  box(ctx, x + 10, y + 56, w - 20, 80, 14, '#ffdfb4');
  label(ctx, '每日签到', x + w / 2, y + 29, 21);
  drawButton(ctx, close, '×', { pressed: pressedId === 'checkIn:close', radius: 10 });
  ctx.save();
  ctx.translate(x + w / 2, y + 109);
  ctx.scale(0.65, 0.65);
  drawFishingKitty(ctx, 0, 0, time, 'idle', 'none', { skinId: KITTY_SKINS[rounds % KITTY_SKINS.length].id });
  ctx.restore();
  const gift = getMiscImage('prop_checkin_gift');
  const stamp = progress > 0 || rounds > 0 ? getMiscImage('prop_checkin_stamp') : null;

  const top = y + 147;
  const tileW = (w - 53) / 4;
  const tileH = Math.min(61, Math.max(32, (h - 224) / 2));
  CHECK_IN_REWARDS.forEach((reward, i) => {
    const row = i < 4 ? 0 : 1;
    const count = row ? 3 : 4;
    const column = i - row * 4;
    const tx = x + (w - count * tileW - (count - 1) * 7) / 2 + column * (tileW + 7);
    const ty = top + row * (tileH + 7);
    const isGift = i === 6;
    const claimed = i < progress || (isGift && progress === 0 && rounds > 0 && status.doneToday);
    box(ctx, tx, ty, tileW, tileH, 10, claimed ? '#d4e4ba' : i === progress && !status.doneToday ? '#ffd279' : '#f5e5cc');
    label(ctx, claimed ? `第 ${i + 1} 天 已领` : `第 ${i + 1} 天`, tx + tileW / 2, ty + 14, 11);
    if (isGift) {
      if (gift) ctx.drawImage(gift, tx + 4, ty + 24, 20, 20);
      else {
        box(ctx, tx + 6, ty + 28, 16, 14, 3, '#c8775d');
        box(ctx, tx + 13, ty + 28, 2, 14, 1, '#ffe398');
        box(ctx, tx + 6, ty + 33, 16, 2, 1, '#ffe398');
      }
    }
    const rewardX = tx + tileW / 2 + (isGift ? 11 : 0);
    rewardLines(reward).forEach((line, index) =>
      label(ctx, line, rewardX, ty + 32 + index * 13, 10, THEME.ink, tileW - (isGift ? 28 : 8)));
    if (claimed && stamp) {
      const stampY = isGift ? ty + 2 : ty + tileH - 19;
      const stampSize = isGift ? 13 : 18;
      ctx.drawImage(stamp, tx + tileW - stampSize - 1, stampY, stampSize, stampSize);
    }
  });
  const hint = status.clockBehind ? '日期回拨，等到新的签到日可继续' :
    status.doneToday ? '今天已签到，明天再来' : '漏签也会保留进度';
  label(ctx, hint, x + w / 2, claim.y - 11, 11, '#765b49');
  drawButton(ctx, claim, status.canClaim ? '领取今天奖励' : '关闭签到卡', {
    variant: status.canClaim ? 'gold' : 'secondary',
    pressed: pressedId === 'checkIn:claim',
    radius: 12,
  });
  ctx.restore();
  return hits;
}
