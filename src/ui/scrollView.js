// @ts-check
/**
 * 通用垂直触摸/鼠标拖拽滚动控制器（对齐 docs/UI_SPEC.md 5.5 节）：
 * - 拖拽位移 <= 8px 视为点击，> 8px 取消抬手点击；
 * - 惯性阻尼 0.92（按 60fps 归一化）；
 * - 越界橡皮筋回弹；
 * - 仅在内容溢出时绘制 3px 滚动条。
 */
import { THEME } from './theme.js?v=e72585b2';
import { roundRectPath } from './canvasUtils.js?v=e72585b2';

export const TAP_MOVE_THRESHOLD = 8;

export class ScrollView {
  constructor() {
    this.offset = 0;
    this.contentHeight = 0;
    this.viewportHeight = 0;
    this.velocity = 0;

    this.dragging = false;
    this.dragDist = 0;
    this.lastY = 0;
    this.lastTimeMs = 0;
  }

  maxOffset() {
    return Math.max(0, this.contentHeight - this.viewportHeight);
  }

  /** @param {number} viewportH @param {number} contentH */
  setMetrics(viewportH, contentH) {
    this.viewportHeight = Math.max(0, viewportH);
    this.contentHeight = Math.max(0, contentH);
    if (!this.dragging) this.clamp();
  }

  clamp() {
    const max = this.maxOffset();
    if (this.offset < 0) this.offset = 0;
    else if (this.offset > max) this.offset = max;
  }

  /** @param {number} y @param {number} [nowMs] */
  beginDrag(y, nowMs = 0) {
    this.dragging = true;
    this.dragDist = 0;
    this.velocity = 0;
    this.lastY = y;
    this.lastTimeMs = nowMs;
  }

  /** @param {number} y @param {number} [nowMs] */
  moveDrag(y, nowMs = 0) {
    if (!this.dragging) return;
    const dy = y - this.lastY;
    this.dragDist += Math.abs(dy);
    const max = this.maxOffset();

    // 越界橡皮筋阻力
    const overscrolling = (this.offset < 0 && dy > 0) || (this.offset > max && dy < 0);
    const factor = overscrolling ? 0.35 : 1;
    if (max > 0 || overscrolling) {
      this.offset -= dy * factor;
    }

    const dtMs = nowMs - this.lastTimeMs;
    if (dtMs > 0 && dtMs < 150) {
      const instVel = (-dy / dtMs) * 1000;
      this.velocity = this.velocity * 0.45 + instVel * 0.55;
    }
    this.lastY = y;
    this.lastTimeMs = nowMs;
  }

  /** @returns {{ wasTap: boolean }} */
  endDrag() {
    const wasTap = this.dragDist <= TAP_MOVE_THRESHOLD;
    this.dragging = false;
    if (wasTap) this.velocity = 0;
    return { wasTap };
  }

  /** @param {number} deltaY */
  wheel(deltaY) {
    if (this.maxOffset() <= 0) return;
    this.velocity = 0;
    this.offset += deltaY;
    this.clamp();
  }

  /** @param {number} dt */
  step(dt) {
    if (this.dragging || dt <= 0) return;
    const max = this.maxOffset();

    if (Math.abs(this.velocity) > 6) {
      const overscrolling = this.offset < 0 || this.offset > max;
      this.offset += this.velocity * dt * (overscrolling ? 0.35 : 1);
      const damping = Math.pow(0.92, dt * 60);
      this.velocity *= damping;
      if (overscrolling) this.velocity *= 0.65;
    } else {
      this.velocity = 0;
    }

    // 越界回弹
    if (this.offset < 0) {
      this.offset += (0 - this.offset) * Math.min(1, dt * 14);
      if (Math.abs(this.offset) < 0.4) this.offset = 0;
    } else if (this.offset > max) {
      this.offset += (max - this.offset) * Math.min(1, dt * 14);
      if (Math.abs(this.offset - max) < 0.4) this.offset = max;
    }
  }

  /**
   * 仅当内容超过可视高度时，在右侧距边 4px 绘制 3px 细滚动条
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x: number, y: number, w: number, h: number }} viewportRect
   */
  drawScrollbar(ctx, viewportRect) {
    const max = this.maxOffset();
    if (max <= 2 || this.viewportHeight <= 0 || this.contentHeight <= 0) return;
    const ratio = Math.min(1, this.viewportHeight / this.contentHeight);
    const trackH = Math.max(8, viewportRect.h - 8);
    const thumbH = Math.max(24, trackH * ratio);
    const progress = Math.max(0, Math.min(1, this.offset / max));
    const thumbY = viewportRect.y + 4 + (trackH - thumbH) * progress;
    const thumbX = viewportRect.x + viewportRect.w - 4 - 3;

    ctx.save();
    ctx.fillStyle = THEME.scrollbar;
    roundRectPath(ctx, thumbX, thumbY, 3, thumbH, 1.5);
    ctx.fill();
    ctx.restore();
  }
}
