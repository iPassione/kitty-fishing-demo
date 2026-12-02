import { eventFade } from '../core/fishingEvents.js?v=489f6f6b';
import { getMiscImage } from '../render/assetLoader.js?v=489f6f6b';

import { roundRectPath } from './canvasUtils.js?v=489f6f6b';

function paper(ctx, rect) {
  ctx.fillStyle = '#fff3d9';
  ctx.strokeStyle = '#ac7951';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.stroke();
}

export function drawFishingEventCard(ctx, { width, height }, events, paint, interact) {
  const note = events.getNote();
  if (note && paint) {
    const w = Math.min(236, width - 40);
    const h = w * 0.75;
    const x = (width - w) / 2;
    const y = Math.min(height * 0.55, height - h - 74);
    ctx.save();
    const image = getMiscImage('prop_drift_note');
    if (image) ctx.drawImage(image, x, y, w, h);
    else paper(ctx, { x, y: y + h * 0.09, w, h: h * 0.82 });
    ctx.fillStyle = '#805637';
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('瓶中纸条', width / 2, y + h * 0.32);
    ctx.font = '14px sans-serif';
    ctx.fillText(note.text, width / 2, y + h * 0.51, w - 36);
    ctx.font = '12px sans-serif';
    ctx.fillText(note.shells ? '贝壳币 +' + note.shells : '鱼粮 +' + note.food, width / 2, y + h * 0.7);
    ctx.restore();
  }

  const active = events.getActive();
  if (active?.id !== 'bottle' && active?.id !== 'meteor') return null;
  const isBottle = active.id === 'bottle';
  const center = isBottle ? width * (1.05 - 0.87 * active.elapsed / active.duration) : width * 0.73;
  const rect = { x: center - 37, y: height * (isBottle ? 0.59 : 0.28), w: 74, h: 48 };

  if (paint) {
    ctx.save();
    ctx.globalAlpha = eventFade(active);
    if (isBottle) {
      ctx.save();
      ctx.translate(center, rect.y + 16 + 2 * Math.sin(active.elapsed * 2));
      ctx.rotate(1 + 0.18 * Math.sin(active.elapsed * 1.6));
      const image = getMiscImage('prop_drift_bottle');
      if (image) ctx.drawImage(image, -20, -22, 40, 40);
      else {
        ctx.fillStyle = '#9dd7ad';
        ctx.strokeStyle = '#3d765f';
        ctx.lineWidth = 2;
        roundRectPath(ctx, -8, -12, 16, 24, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e3bf83';
        ctx.fillRect(-4, -19, 8, 8);
        ctx.fillStyle = '#fff0cc';
        ctx.fillRect(-5, -2, 10, 7);
      }
      ctx.restore();
    }
    const label = isBottle ? { x: rect.x, y: rect.y + 29, w: 74, h: 22 } : rect;
    paper(ctx, label);
    ctx.fillStyle = '#754d34';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(isBottle ? '捞漂流瓶' : '许愿', center, label.y + label.h / 2);
    ctx.restore();
  }
  return { id: 'fishing:' + active.id, rect, onClick: () => interact(active.id) };
}
