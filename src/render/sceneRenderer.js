// @ts-check
import { getSpeciesById } from '../core/catfishData.js';
import {
  getBobberImage,
  getDecorImage,
  getPierImage,
  getSceneImage,
  getSceneImageForBiome,
  getWeatherSkyImage,
} from './assetLoader.js';
import { KITTY_SEAT_Y, drawCatfish, drawFishingKitty, drawKittyGripPaws } from './catfishDraw.js';

const INK = '#5c4636';

/**
 * ART-06 绘本木码头贴图参数。
 * - PIER_DECK_TOP：贴图内「小猫落座线」的归一化高度。美术实测甲板上沿在 0.238（y=38/160）；
 *   这里取 0.34，等于让小猫坐在甲板靠后的板面中段（比上沿低约 11px 的视觉深度），
 *   而不是骑在最上沿的板缝上。0.34 已通过 127.0.0.1:8080 实机 snapshot 视觉验收；
 *   换成 0.238 会让猫退到甲板最上沿，属于「落座深度」选择而非 bug，勿当成算错改回去。
 * - PIER_LEFT / PIER_WIDTH：靠左延伸，宽度按画面宽度比例，避免压到右侧浮漂区。
 */
const PIER_DECK_TOP = 0.34;
const PIER_LEFT = -14;
const PIER_WIDTH = 0.56;

/**
 * 兼容无原生 ctx.roundRect 环境（如部分抖音/低版本 iOS 基础库）的圆角矩形路径
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const rad = Math.max(0, Math.min(r, safeW * 0.5, safeH * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
  ctx.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
  ctx.arcTo(x, y + safeH, x, y, rad);
  ctx.arcTo(x, y, x + safeW, y, rad);
  ctx.closePath();
}

/** 不同海域水下剪影的色调，让三片水域一眼可辨 */
const SHADOW_COLORS = {
  dandelion_creek: 'rgba(38, 86, 92, 0.24)',
  sakura_lake: 'rgba(104, 61, 76, 0.2)',
  starlight_sea: 'rgba(178, 222, 255, 0.16)',
};

/** 4 级逗猫竿的材质配色与竿尖挂件（DEV-03） */
const ROD_STYLES = {
  1: { grip: '#8d6e5a', body: '#b5835a', tip: '#d9a878', trim: '#7f5539', trinket: 'yarn' },
  2: { grip: '#7d5b41', body: '#a9714b', tip: '#d7a06e', trim: '#e3b23c', trinket: 'bell' },
  3: { grip: '#a06d84', body: '#c98aa3', tip: '#e8b3c4', trim: '#f3c6d0', trinket: 'petal' },
  4: { grip: '#4f4b78', body: '#6d689c', tip: '#9b95c9', trim: '#ffe4a0', trinket: 'star' },
};

/**
 * 鱼竿握把中段在竿身曲线上的参数位置（0~1）。
 * drawRod 会把该点锁定到 kittyRig.grip，t 小于该值的部分即「竿尾沿反切线伸出」的一小截。
 */
const ROD_GRIP_T = 0.12;

/**
 * 按 CSS object-fit: cover 等比绘制背景图，避免拉伸变形
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} img
 * @param {number} w
 * @param {number} h
 */
function drawImageCover(ctx, img, w, h) {
  const raw = /** @type {any} */ (img);
  const iw = raw.naturalWidth ?? raw.width ?? 0;
  const ih = raw.naturalHeight ?? raw.height ?? 0;
  if (iw <= 0 || ih <= 0) return;
  const imgRatio = iw / Math.max(1, ih);
  const canvasRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (imgRatio > canvasRatio) {
    sw = ih * canvasRatio;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / canvasRatio;
    sy = (ih - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/**
 * 垂钓主场景 + 喵鱼生态缸 Canvas 2D 渲染器（风格 A 暖色调绘本风）
 */
export class SceneRenderer {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.width = 390;
    this.height = 680;
    // 水下漫游的猫猫鱼剪影
    this.shadows = Array.from({ length: 4 }, (_, i) => ({
      x: 70 + i * 75,
      y: 440 + (i % 3) * 58,
      vx: (i % 2 === 0 ? 1 : -1) * (14 + i * 5),
      scale: 0.72 + (i % 2) * 0.25,
    }));
    // 生态缸游动状态缓存
    /** @type {Map<string, {x:number, y:number, vx:number, vy:number, heartTimer:number}>} */
    this.tankSwimmers = new Map();
    // 星光海背景的确定性星点（相对坐标，随画面尺寸缩放）
    this.stars = Array.from({ length: 34 }, (_, i) => ({
      fx: ((i * 73 + 19) % 100) / 100,
      fy: ((i * 41 + 7) % 100) / 100,
      phase: (i * 1.73) % (Math.PI * 2),
      size: 0.9 + (i % 3) * 0.55,
    }));
    // 生态缸羁绊微光粒子
    /** @type {Array<{x:number, y:number, vy:number, phase:number, life:number, maxLife:number, size:number, kind:'heart'|'star'}>} */
    this.bondParticles = [];
    this.bondSpawnTimer = 0;
    // DEV-04：猫猫鱼粮饱腹增产 Buff 的暖光气泡
    /** @type {Array<{x:number, y:number, vy:number, drift:number, life:number, maxLife:number, r:number}>} */
    this.feedBubbles = [];
    this.feedSpawnTimer = 0;
    // DEV-03：竿身弹簧阻尼与小猫姿态的渲染层平滑状态（核心层 rodBend 缺失时兜底）
    this.rodBendDamped = 0;
    this.rodBendVel = 0;
    this.kittyPose = { lean: 0, bounce: 0, shake: 0 };
  }

  resize(w, h, explicitDpr) {
    const g = /** @type {any} */ (globalThis);
    const rawDpr = Number.isFinite(explicitDpr) && explicitDpr > 0 ? explicitDpr : (g.devicePixelRatio || 1);
    const dpr = Math.min(rawDpr, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  getBobberCoords(engine) {
    const waterTop = this.height * 0.44;
    const targetX = this.width * 0.56;
    const targetY = waterTop + (this.height - waterTop) * (engine.bobberDepth - 0.15);
    const rodTipX = this.width * 0.45;
    const rodTipY = this.height * 0.28;
    if (engine.phase === 'casting') {
      // castEase 是核心层 easeOutCubic(castProgress)：出手快、落点柔和，弧线比线性进度更自然
      const t = Number.isFinite(engine.castEase) ? engine.castEase : engine.castProgress;
      const x = rodTipX + (targetX - rodTipX) * t;
      const y = rodTipY + (targetY - rodTipY) * t - Math.sin(t * Math.PI) * 90;
      return { x, y, rodTipX, rodTipY };
    }
    const bobOffset =
      engine.phase === 'biting'
        ? 9 + Math.sin(engine.time * 28) * 3
        : engine.nibblePulse * 7 + Math.sin(engine.time * 3.2) * 2.5;
    return { x: targetX, y: targetY + bobOffset, rodTipX, rodTipY };
  }

  /** @param {import('../core/fishingEngine.js').FishingEngine} engine @param {import('../core/gameState.js').GameState} state @param {number} dt */
  renderFishing(engine, state, dt) {
    const { ctx, width: w, height: h } = this;
    const waterTop = h * 0.44;
    const biomeId = state?.currentBiomeId || 'dandelion_creek';
    const bgImg = getSceneImageForBiome(biomeId);
    const weatherId = typeof state?.getCurrentWeather === 'function' ? state.getCurrentWeather().id : 'sunny';

    if (bgImg) {
      drawImageCover(ctx, bgImg, w, h);
    } else if (biomeId === 'sakura_lake') {
      // 夕阳樱花湖：暖橘粉晚霞 + 粉青湖水 + 轻飘樱花瓣（花瓣在天空层之后绘制）
      this.drawSakuraBackdrop(engine.time, w, h, waterTop);
    } else if (biomeId === 'starlight_sea') {
      // 午夜星光海：深蓝星夜 + 闪烁星点 + 幽蓝微光海面
      this.drawStarlightBackdrop(engine.time, w, h, waterTop);
      this.drawStarlightPlankton(w, h, waterTop, engine.time);
    } else {
      // 晴日蒲公英溪：保持现有暖阳青绿绘本氛围
      this.drawCreekBackdrop(engine.time, w, h, waterTop);
      this.drawCreekDecor(w, waterTop);
    }

    // 天气天空分层：雨 / 晚霞 / 星夜用独立天空图羽化融入上半部（缺失时保持原背景）
    // 樱花湖远山、蒲公英溪远岸属于前景剪影，天空只铺到它们上方，避免把岸线盖掉
    if (weatherId === 'rainy' || weatherId === 'sunset' || weatherId === 'starry') {
      const skyInset = biomeId === 'sakura_lake' ? 44 : biomeId === 'starlight_sea' ? 0 : 36;
      this.drawWeatherSky(weatherId, w, h, waterTop - skyInset);
    }

    // 樱花瓣飘在天气天空层之上（仅在程序化背景回退时绘制，保持原有触发条件）
    if (!bgImg && biomeId === 'sakura_lake') {
      this.drawSakuraPetals(w, h, waterTop, engine.time);
    }

    // 水下猫猫鱼剪影（色调随海域变化）
    ctx.fillStyle = SHADOW_COLORS[biomeId] || SHADOW_COLORS.dandelion_creek;
    for (const sh of this.shadows) {
      sh.x += sh.vx * dt;
      if (sh.x < 35 || sh.x > w - 35) sh.vx *= -1;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.scale(sh.vx > 0 ? sh.scale : -sh.scale, sh.scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
      ctx.moveTo(-18, 0); ctx.lineTo(-29, -8); ctx.lineTo(-29, 8);
      ctx.fill();
      ctx.restore();
    }

    // 3. 绘本风木质码头（ART-06）：优先 assets/scenes/pier_wood.png，缺失时回退带木纹的手绘码头。
    //    甲板顶面 deckY 就是小猫坐垫线，木纹和码头前沿都按这条线定位，小猫因此不悬空。
    const deckY = waterTop + 16;
    this.drawPier(deckY, w);

    // 4. 岸边小猫 + 逗猫竿（皮肤 / 配饰分层 + 2.5D 微动画）
    const kittyX = w * 0.22;
    const kittyY = deckY - KITTY_SEAT_Y + 2;
    // 坐垫接触阴影：把小猫「压」在木板面上，进一步消除贴图透明边的悬浮感
    ctx.save();
    ctx.fillStyle = 'rgba(92, 70, 54, 0.18)';
    ctx.beginPath();
    ctx.ellipse(kittyX, deckY + 1.5, 30, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const pose = this.updateKittyPose(engine, dt);
    // M3-01 存档字段：selectedSkin / selectedScarf（'none' 表示不戴）
    const scarfId = state.selectedScarf && state.selectedScarf !== 'none' ? state.selectedScarf : null;
    const kittyRig = drawFishingKitty(ctx, kittyX, kittyY, engine.time, engine.phase, state.selectedHat, {
      skinId: state.selectedSkin || 'orange_tabby',
      scarfId,
      lean: pose.lean,
      bounce: pose.bounce,
      shake: pose.shake,
    });

    const { x: bobX, y: bobY, rodTipX, rodTipY } = this.getBobberCoords(engine);
    const rod = this.resolveRod(engine, dt, rodTipX, rodTipY);
    const rodGrip = this.drawRod(ctx, kittyRig.grip, rod, state.rodLevel || 1, engine.time);
    // 前爪握竿遮挡层：必须在鱼竿之后绘制，让爪子真正压住握柄，避免竿子悬空（DEV-05）
    drawKittyGripPaws(ctx, kittyRig, rodGrip.gripAngle);

    // 鱼线 + 浮漂（线随张力绷紧 / 松弛）
    if (engine.phase !== 'idle' && engine.phase !== 'charging') {
      const sag = 18 - rod.tension * 12 + Math.sin(engine.time * 1.7) * 1.5;
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
      ctx.lineWidth = 1.7 - rod.tension * 0.3;
      ctx.beginPath();
      ctx.moveTo(rod.tipX, rod.tipY);
      ctx.quadraticCurveTo((rod.tipX + bobX) * 0.5, (rod.tipY + bobY) * 0.5 + sag, bobX, bobY);
      ctx.stroke();

      // 涟漪
      for (const rp of engine.ripples) {
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = Math.max(0, rp.alpha);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 浮漂：优先按本竿锁定的鱼饵绘制贴图，无图时差异化手绘
      const baitId = engine.castBait?.id || state.selectedBaitId || 'yarn_ball';
      this.drawBobber(bobX, bobY, baitId, engine);
    }

    // 咬钩感叹号
    if (engine.phase === 'biting') {
      ctx.save();
      ctx.translate(bobX, bobY - 34);
      ctx.fillStyle = '#ffbe5c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
      ctx.restore();
    }

    // 水花粒子
    for (const pt of engine.particles) {
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, pt.life * 1.4);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4.5 天气整体氛围滤镜 + 水面细节（雨点涟漪 / 金色水波 / 星芒倒影）
    this.drawWeatherOverlay(weatherId, engine.time, w, h, waterTop);

    // 5. 蓄力条 / 遛鱼张力条 / 提示语
    if (engine.phase === 'charging') {
      this.drawChargeBar(ctx, w * 0.5, h * 0.78, engine.chargePower);
    } else if (engine.phase === 'reeling') {
      this.drawReelingHud(ctx, w * 0.5, h * 0.78, engine);
    }

    if (engine.feedbackTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.feedbackTimer * 1.5);
      ctx.fillStyle = 'rgba(92, 70, 54, 0.86)';
      roundRectPath(ctx, w * 0.5 - 115, h * 0.2, 230, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#fff9ee';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(engine.feedbackText, w * 0.5, h * 0.2 + 17);
      ctx.restore();
    }
  }

  // ---------- ART-06：绘本风木质码头 ----------

  /**
   * 垂钓场景的木质码头。
   * 优先绘制 assets/scenes/pier_wood.png：按 PIER_DECK_TOP 把贴图里的甲板顶面对齐 deckY，
   * 小猫坐垫线也落在 deckY，所以贴图透明边不会让小猫悬空。贴图未就绪时回退手绘码头。
   * @param {number} deckY 甲板顶面 y（= 小猫坐垫线）
   * @param {number} w
   */
  drawPier(deckY, w) {
    const { ctx } = this;
    const img = getPierImage();
    if (img) {
      const raw = /** @type {any} */ (img);
      const iw = raw.naturalWidth ?? raw.width ?? 0;
      const ih = raw.naturalHeight ?? raw.height ?? 0;
      if (iw > 0 && ih > 0) {
        const destW = w * PIER_WIDTH;
        const destH = destW * (ih / Math.max(1, iw));
        ctx.drawImage(img, PIER_LEFT, deckY - destH * PIER_DECK_TOP, destW, destH);
        return;
      }
    }
    this.drawProceduralPier(deckY, w);
  }

  /**
   * 手绘回退码头：暖棕渐变板面 + 板缝 + 木纹弧线 + 木桩 + 水下投影，
   * 和彩铅绘本背景同一套暖棕描边语言，不再是纯色扁平矩形。坐标与贴图版完全一致。
   * @param {number} deckY 甲板顶面 y（= 小猫坐垫线）
   * @param {number} w
   */
  drawProceduralPier(deckY, w) {
    const { ctx } = this;
    const left = PIER_LEFT;
    const span = w * PIER_WIDTH;
    const right = left + span;
    const rimY = deckY - 9;
    const frontH = 30;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 水下投影：码头「浮」在水面上，而不是贴在画面上
    ctx.fillStyle = 'rgba(38, 86, 92, 0.16)';
    ctx.beginPath();
    ctx.ellipse(left + span * 0.5, deckY + frontH * 0.8, span * 0.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // 木桩（先画，被板面压住上半截）
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    for (const px of [left + span * 0.2, left + span * 0.68]) {
      const postGrad = ctx.createLinearGradient(px - 5, 0, px + 6, 0);
      postGrad.addColorStop(0, '#8a6141');
      postGrad.addColorStop(0.45, '#a97b52');
      postGrad.addColorStop(1, '#7a5438');
      ctx.fillStyle = postGrad;
      roundRectPath(ctx, px - 5, rimY + 12, 11, 46, 3.5);
      ctx.fill();
      ctx.stroke();
    }

    // 板面：上缘受光、前立面渐暗
    const deck = ctx.createLinearGradient(0, rimY, 0, deckY + frontH);
    deck.addColorStop(0, '#e5bb8f');
    deck.addColorStop(0.26, '#d3a578');
    deck.addColorStop(0.34, '#c39668');
    deck.addColorStop(1, '#9a6f49');
    ctx.fillStyle = deck;
    roundRectPath(ctx, left, rimY, span, frontH + 9, 8);
    ctx.fill();

    // 板缝：略带透视，从前沿向左收一点
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.3)';
    ctx.lineWidth = 1.3;
    for (let i = 1; i < 5; i++) {
      const px = left + (span * i) / 5 + Math.sin(i * 2.1) * 2;
      ctx.beginPath();
      ctx.moveTo(px, rimY + 1.5);
      ctx.lineTo(px - 1.5, deckY + frontH - 1);
      ctx.stroke();
    }

    // 木纹：每块板上两道手绘弧线
    ctx.strokeStyle = 'rgba(122, 82, 50, 0.24)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 5; i++) {
      const px = left + (span * (i + 0.5)) / 5;
      for (const [gy, gl] of [[deckY + 5, 12], [deckY + 16, 15]]) {
        ctx.beginPath();
        ctx.moveTo(px - gl, gy);
        ctx.quadraticCurveTo(px, gy - 2.6, px + gl * 0.8, gy + 0.8);
        ctx.stroke();
      }
    }

    // 甲板顶面高光 + 整块描边
    ctx.strokeStyle = 'rgba(255, 240, 214, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 6, rimY + 3);
    ctx.lineTo(right - 6, rimY + 3);
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, left, rimY, span, frontH + 9, 8);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 海域背景（贴图未就绪时的程序化绘本回退） ----------

  /**
   * 晴日蒲公英溪：暖阳天空、柔和云朵、远岸草坡与青绿湖水
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawCreekBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#cfe8e3');
    sky.addColorStop(0.65, '#f6ebd4');
    sky.addColorStop(1, '#fbe6c4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    ctx.fillStyle = 'rgba(255, 252, 244, 0.85)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * 8 + i * 155) % (w + 120)) - 60;
      const cy = 78 + i * 32;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.arc(cx + 22, cy - 6, 26, 0, Math.PI * 2);
      ctx.arc(cx + 46, cy + 2, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#b9d4a6';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    ctx.quadraticCurveTo(w * 0.3, waterTop - 36, w * 0.65, waterTop - 10);
    ctx.quadraticCurveTo(w * 0.85, waterTop - 28, w, waterTop - 14);
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#8ec9c2');
    water.addColorStop(0.5, '#69b1ad');
    water.addColorStop(1, '#4c8e90');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);
  }

  /** 蒲公英溪的睡莲叶点缀（仅程序化回退时绘制） */
  drawCreekDecor(w, waterTop) {
    const { ctx } = this;
    for (const [lx, ly, r] of [[w * 0.82, waterTop + 55, 22], [w * 0.16, waterTop + 145, 18]]) {
      ctx.fillStyle = '#89b87c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0.2, Math.PI * 1.9);
      ctx.lineTo(lx, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  /**
   * 夕阳樱花湖：暖橘粉晚霞、低垂夕阳、远山剪影与粉青湖水
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawSakuraBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#f2b3bb');
    sky.addColorStop(0.5, '#f9cbb6');
    sky.addColorStop(1, '#ffe4c4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    // 低垂的夕阳与暖光晕
    const sunX = w * 0.76;
    const sunY = waterTop * 0.6;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 96);
    sunGlow.addColorStop(0, 'rgba(255, 242, 208, 0.95)');
    sunGlow.addColorStop(0.4, 'rgba(255, 214, 172, 0.5)');
    sunGlow.addColorStop(1, 'rgba(255, 198, 160, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(sunX - 96, sunY - 96, 192, 192);
    ctx.fillStyle = '#fff1d2';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 25, 0, Math.PI * 2);
    ctx.fill();

    // 粉橘晚霞云带
    ctx.fillStyle = 'rgba(255, 248, 240, 0.5)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * 6 + i * 180) % (w + 160)) - 80;
      const cy = 54 + i * 36;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 远山剪影
    ctx.fillStyle = '#c98f9e';
    ctx.beginPath();
    ctx.moveTo(0, waterTop);
    ctx.quadraticCurveTo(w * 0.28, waterTop - 44, w * 0.55, waterTop - 12);
    ctx.quadraticCurveTo(w * 0.8, waterTop - 34, w, waterTop - 8);
    ctx.lineTo(w, waterTop);
    ctx.closePath();
    ctx.fill();

    // 粉青湖水
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#b7dcd4');
    water.addColorStop(0.45, '#8ac4bc');
    water.addColorStop(1, '#5c9ba0');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);

    // 湖面晚霞倒影
    const reflect = ctx.createLinearGradient(0, waterTop, 0, h * 0.72);
    reflect.addColorStop(0, 'rgba(255, 205, 190, 0.5)');
    reflect.addColorStop(1, 'rgba(255, 205, 190, 0)');
    ctx.fillStyle = reflect;
    ctx.fillRect(0, waterTop, w, h * 0.72 - waterTop);

    // 落樱湖岸的粉色花瓣堆
    ctx.fillStyle = 'rgba(255, 214, 224, 0.5)';
    for (const [px, py, rx, ry] of [
      [w * 0.09, waterTop + 24, 30, 7],
      [w * 0.9, waterTop + 58, 24, 6],
      [w * 0.68, waterTop + 140, 18, 5],
    ]) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * 轻飘樱花瓣（按时间确定性循环，切换海域立即稳定可见）
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   * @param {number} time
   */
  drawSakuraPetals(w, h, waterTop, time) {
    const { ctx } = this;
    for (let i = 0; i < 10; i++) {
      const speed = 16 + (i % 4) * 7;
      const y = ((time * speed + i * 97) % (h + 80)) - 40;
      const sway = Math.sin(time * 1.1 + i * 1.7) * 18;
      const x = ((i * 61 + time * (10 + (i % 3) * 6)) % (w + 80)) - 40 + sway;
      const size = 2.6 + (i % 3) * 0.9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(time * 1.6 + i) * 1.1 + i * 0.6);
      ctx.globalAlpha = y > waterTop ? 0.55 : 0.9;
      ctx.fillStyle = i % 2 === 0 ? '#ffdbe4' : '#ffeef2';
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * 午夜星光海：深蓝星夜、闪烁星点、月亮与幽蓝微光海面
   * @param {number} time
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawStarlightBackdrop(time, w, h, waterTop) {
    const { ctx } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, '#141f36');
    sky.addColorStop(0.6, '#1e3354');
    sky.addColorStop(1, '#2c4a6b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterTop);

    // 月亮与月晕
    const moonX = w * 0.74;
    const moonY = waterTop * 0.42;
    const halo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 108);
    halo.addColorStop(0, 'rgba(255, 244, 214, 0.5)');
    halo.addColorStop(0.4, 'rgba(215, 232, 255, 0.16)');
    halo.addColorStop(1, 'rgba(180, 210, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(moonX - 108, moonY - 108, 216, 216);
    ctx.fillStyle = '#fff4d8';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(214, 200, 168, 0.32)';
    ctx.beginPath();
    ctx.arc(moonX - 7, moonY - 4, 5, 0, Math.PI * 2);
    ctx.arc(moonX + 8, moonY + 7, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 闪烁星点
    for (const st of this.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(time * 2.4 + st.phase);
      ctx.globalAlpha = 0.35 + twinkle * 0.65;
      ctx.fillStyle = '#eaf4ff';
      ctx.beginPath();
      ctx.arc(st.fx * w, st.fy * Math.max(40, waterTop - 16), st.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 幽蓝微光海面
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, '#245a74');
    water.addColorStop(0.5, '#1a4059');
    water.addColorStop(1, '#102a41');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterTop, w, h - waterTop);

    // 月光海面倒影
    const beam = ctx.createLinearGradient(0, waterTop, 0, h);
    beam.addColorStop(0, 'rgba(214, 238, 255, 0.3)');
    beam.addColorStop(1, 'rgba(214, 238, 255, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(moonX - 16, waterTop);
    ctx.lineTo(moonX + 16, waterTop);
    ctx.lineTo(moonX + 74, h);
    ctx.lineTo(moonX - 74, h);
    ctx.closePath();
    ctx.fill();

    // 海面微光波纹
    ctx.strokeStyle = 'rgba(190, 228, 255, 0.22)';
    ctx.lineWidth = 1.4;
    const step = (h - waterTop) / 7;
    for (let i = 0; i < 7; i++) {
      const baseY = waterTop + 18 + i * step;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const y = baseY + Math.sin(x * 0.045 + time * 1.6 + i) * (1.4 + (i % 3));
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  /**
   * 星光海水中微光浮游
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   * @param {number} time
   */
  drawStarlightPlankton(w, h, waterTop, time) {
    const { ctx } = this;
    const waterH = h - waterTop;
    for (let i = 0; i < 9; i++) {
      const x = ((i * 97 + time * (10 + (i % 3) * 5)) % (w + 50)) - 25;
      const y = waterTop + 34 + ((i * 71) % Math.max(40, waterH - 70));
      const twinkle = 0.5 + 0.5 * Math.sin(time * 2.2 + i * 1.3);
      ctx.fillStyle = `rgba(178, 229, 255, ${0.16 + twinkle * 0.34})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.4 + (i % 3) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawChargeBar(ctx, cx, cy, power) {
    const bw = 210, bh = 18;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, cx - bw / 2, cy, bw, bh, 9);
    ctx.fill();
    // 金色最佳区间
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - bw / 2 + bw * 0.72, cy + 2, bw * 0.18, bh - 4);
    // 当前蓄力
    ctx.fillStyle = '#f28482';
    roundRectPath(ctx, cx - bw / 2 + 2, cy + 2, Math.max(8, (bw - 4) * power), bh - 4, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawReelingHud(ctx, cx, cy, engine) {
    const bw = 236, bh = 24;
    ctx.save();
    // 进度条
    ctx.fillStyle = 'rgba(255, 249, 238, 0.92)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    roundRectPath(ctx, cx - bw / 2, cy - 28, bw, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#84c38e';
    roundRectPath(ctx, cx - bw / 2 + 1, cy - 27, (bw - 2) * engine.reelProgress, 10, 5);
    ctx.fill();
    ctx.stroke();

    // 张力主槽
    ctx.fillStyle = 'rgba(255, 249, 238, 0.95)';
    roundRectPath(ctx, cx - bw / 2, cy, bw, bh, 12);
    ctx.fill();
    // 绿色舒适区
    const zx = cx - bw / 2 + (engine.targetPos - engine.zoneHalfWidth) * bw;
    const zw = engine.zoneHalfWidth * 2 * bw;
    ctx.fillStyle = engine.inZone ? 'rgba(132, 195, 142, 0.85)' : 'rgba(244, 162, 97, 0.55)';
    roundRectPath(ctx, zx, cy + 3, zw, bh - 6, 8);
    ctx.fill();
    ctx.stroke();

    // 玩家毛线球指示标
    const px = cx - bw / 2 + engine.tensionPos * bw;
    ctx.fillStyle = '#f28482';
    ctx.beginPath();
    ctx.arc(px, cy + bh / 2, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 渲染「喵鱼生态缸」场景
   * @param {import('../core/gameState.js').GameState} state
   * @param {number} dt
   * @param {number} time
   */
  renderAquarium(state, dt, time) {
    const { ctx, width: w, height: h } = this;
    const bgImg = getSceneImage('bg_aquarium');

    if (bgImg) {
      drawImageCover(ctx, bgImg, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#c6e9e4');
      bg.addColorStop(0.75, '#7cbdb8');
      bg.addColorStop(1, '#e6d3a7');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 水草与底部细沙
      ctx.fillStyle = '#e8d5ac';
      ctx.beginPath();
      ctx.moveTo(0, h - 78);
      ctx.quadraticCurveTo(w * 0.5, h - 98, w, h - 72);
      ctx.lineTo(w, h); ctx.lineTo(0, h);
      ctx.fill();

      ctx.strokeStyle = '#6da67b';
      ctx.lineWidth = 6;
      for (const sx of [48, 72, w - 60, w - 82]) {
        ctx.beginPath();
        ctx.moveTo(sx, h - 74);
        ctx.quadraticCurveTo(sx + Math.sin(time * 2 + sx) * 12, h - 130, sx + 4, h - 180);
        ctx.stroke();
      }
    }

    // 生态缸已装备摆件（睡莲小叶 / 纸灯笼 / 贝壳城堡）
    this.drawAquariumDecor(state.equippedDecorId, time, w, h);

    // 羁绊激活时，水里周期飘出轻柔星光与小爱心
    this.renderBondBubbles(state.getActiveBonds(), dt, time, w, h);

    // 投喂 Buff 生效时，叠加暖金色饱腹增产光点 / 气泡
    this.renderFeedBuffVisual(state, dt, time, w, h);

    // 同步并渲染每只生态缸里的猫猫鱼
    const activeIds = new Set(state.aquarium.map((f) => f.uid));
    for (const key of this.tankSwimmers.keys()) {
      if (!activeIds.has(key)) this.tankSwimmers.delete(key);
    }

    for (const fish of state.aquarium) {
      let sw = this.tankSwimmers.get(fish.uid);
      if (!sw) {
        sw = {
          x: 70 + Math.random() * (w - 140),
          y: 160 + Math.random() * (h - 320),
          vx: (Math.random() > 0.5 ? 1 : -1) * (24 + Math.random() * 20),
          vy: (Math.random() - 0.5) * 12,
          heartTimer: 0,
        };
        this.tankSwimmers.set(fish.uid, sw);
      }
      sw.x += sw.vx * dt;
      sw.y += sw.vy * dt;
      if (sw.x < 55 || sw.x > w - 55) sw.vx *= -1;
      if (sw.y < 140 || sw.y > h - 150) sw.vy *= -1;
      if (sw.heartTimer > 0) sw.heartTimer -= dt;

      const sp = getSpeciesById(fish.speciesId);
      drawCatfish(ctx, sp, sw.x, sw.y, 1.05, time, sw.vx >= 0 ? 1 : -1);
      if (sw.heartTimer > 0) {
        ctx.fillStyle = '#f28482';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText('♥ 喵~', sw.x - 16, sw.y - 28 - (1 - sw.heartTimer) * 18);
      }
    }
  }

  /**
   * 生态缸羁绊微表现：有激活羁绊时，水里周期飘出轻柔星光与小爱心
   * @param {Array<{id: string, name: string}>} bonds
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  renderBondBubbles(bonds, dt, time, w, h) {
    const { ctx } = this;
    if (bonds.length > 0) {
      this.bondSpawnTimer -= dt;
      if (this.bondSpawnTimer <= 0) {
        this.bondSpawnTimer = 0.7 + Math.random() * 0.55;
        this.bondParticles.push({
          x: 46 + Math.random() * Math.max(1, w - 92),
          y: h - 96 - Math.random() * 70,
          vy: -(13 + Math.random() * 9),
          phase: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 3.0 + Math.random() * 1.5,
          size: 2.6 + Math.random() * 1.8,
          kind: Math.random() < 0.5 ? 'heart' : 'star',
        });
      }
    }

    for (const p of this.bondParticles) {
      p.life += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(time * 1.3 + p.phase) * 7 * dt;
    }
    this.bondParticles = this.bondParticles.filter((p) => p.life < p.maxLife && p.y > 92);

    for (const p of this.bondParticles) {
      const t = Math.min(1, Math.max(0, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * t) * 0.8;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(time + p.phase) * 0.2);
      if (p.kind === 'heart') this.drawMiniHeart(ctx, p.size, '#f6a6b7');
      else this.drawMiniStar(ctx, p.size, '#ffe4a0');
      ctx.restore();
    }
  }

  /**
   * 投喂 Buff（咕噜币 +35%）生效期间：缸底泛起暖金色柔光，并周期飘起饱腹光点气泡。
   * 未投喂时完全不绘制，与 M3-01 之前的生态缸画面一致。
   * @param {import('../core/gameState.js').GameState} state
   * @param {number} dt
   * @param {number} time
   * @param {number} w
   * @param {number} h
   */
  renderFeedBuffVisual(state, dt, time, w, h) {
    const active =
      typeof state.isFeedBuffActive === 'function' ? state.isFeedBuffActive() : false;
    const { ctx } = this;

    if (active) {
      // 缸底柔和暖光，提示「吃饱饱」状态
      const glow = ctx.createLinearGradient(0, h - 170, 0, h);
      glow.addColorStop(0, 'rgba(255, 214, 138, 0)');
      glow.addColorStop(1, 'rgba(255, 206, 120, 0.14)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, h - 170, w, 170);

      this.feedSpawnTimer -= dt;
      if (this.feedSpawnTimer <= 0) {
        this.feedSpawnTimer = 0.26 + Math.random() * 0.24;
        this.feedBubbles.push({
          x: 42 + Math.random() * Math.max(1, w - 84),
          y: h - 88 - Math.random() * 20,
          vy: -(15 + Math.random() * 13),
          drift: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 2.4 + Math.random() * 1.4,
          r: 2 + Math.random() * 2.6,
        });
      }
    }

    for (const b of this.feedBubbles) {
      b.life += dt;
      b.y += b.vy * dt;
      b.x += Math.sin(time * 1.8 + b.drift) * 9 * dt;
    }
    this.feedBubbles = this.feedBubbles.filter((b) => b.life < b.maxLife && b.y > 100);

    for (const b of this.feedBubbles) {
      const t = Math.min(1, Math.max(0, b.life / b.maxLife));
      const alpha = Math.sin(Math.PI * t);
      ctx.save();
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = '#ffe0a0';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 1.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.34, Math.max(0.6, b.r * 0.26), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} r @param {string} color */
  drawMiniHeart(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.95);
    ctx.bezierCurveTo(-r * 1.7, -r * 0.15, -r * 0.65, -r * 1.35, 0, -r * 0.42);
    ctx.bezierCurveTo(r * 0.65, -r * 1.35, r * 1.7, -r * 0.15, 0, r * 0.95);
    ctx.fill();
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} r @param {string} color */
  drawMiniStar(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 === 0 ? r : r * 0.36;
      const angle = -Math.PI / 2 + (i * Math.PI) / 4;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  /**
   * 天气天空分层：把 sky_<weather>.jpg 以垂直多带羽化叠到 0 ~ waterTop 天空区。
   * 上段接近不透明，底部 38% 渐隐到原背景，再补一层海平线轻霭柔化接缝。
   * @param {'rainy'|'sunset'|'starry'} weatherId
   * @param {number} w
   * @param {number} h
   * @param {number} waterTop
   */
  drawWeatherSky(weatherId, w, h, waterTop) {
    const img = getWeatherSkyImage(weatherId);
    if (!img) return false;
    const raw = /** @type {any} */ (img);
    const iw = raw.naturalWidth ?? raw.width ?? 0;
    const ih = raw.naturalHeight ?? raw.height ?? 0;
    if (iw <= 0 || ih <= 0) return false;

    const { ctx } = this;
    const destH = Math.max(1, waterTop);
    const scale = w / iw;
    const srcH = Math.min(ih, destH / scale);
    const bands = 18;
    ctx.save();
    for (let i = 0; i < bands; i++) {
      const t0 = i / bands;
      const t1 = (i + 1) / bands;
      // 上 62% 保持接近不透明，底部 38% 平滑羽化到 0
      const feather = t0 <= 0.62 ? 1 : 1 - (t0 - 0.62) / 0.38;
      const alpha = 0.95 * Math.pow(Math.max(0, feather), 0.9);
      if (alpha <= 0.012) continue;
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        img,
        0,
        t0 * srcH,
        iw,
        Math.max(1, (t1 - t0) * srcH),
        0,
        t0 * destH,
        w,
        (t1 - t0) * destH + 0.5
      );
    }
    ctx.globalAlpha = 1;
    // 海平线轻霭，把天空与海面接缝再柔化一次
    const haze = ctx.createLinearGradient(0, destH - 34, 0, destH + 12);
    haze.addColorStop(0, 'rgba(255, 250, 242, 0)');
    haze.addColorStop(0.6, 'rgba(255, 250, 242, 0.16)');
    haze.addColorStop(1, 'rgba(255, 250, 242, 0.05)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, destH - 34, w, 46);
    ctx.restore();
    return true;
  }

  /**
   * 2.5D 小猫姿态：弹簧平滑，消除 phase 切换时的瞬跳
   * @param {import('../core/fishingEngine.js').FishingEngine} engine
   * @param {number} dt
   */
  updateKittyPose(engine, dt) {
    const pose = this.kittyPose;
    const phase = engine?.phase;
    const t = engine?.time || 0;
    let targetLean = Math.sin(t * 1.6) * 0.012;
    let targetBounce = 0;

    if (phase === 'charging') {
      // 蓄力后仰
      targetLean = -0.085 * Math.max(0, Math.min(1, engine.chargePower || 0));
    } else if (phase === 'casting') {
      // 抛竿前倾再回正
      targetLean = 0.14 * Math.sin(Math.PI * Math.max(0, Math.min(1, engine.castProgress || 0)));
    } else if (phase === 'reeling') {
      targetLean = 0.05;
    } else if (phase === 'biting') {
      targetBounce = Math.abs(Math.sin(t * 9)) * 2.5;
    } else if (phase === 'caught') {
      // 钓起雀跃弹跳
      targetBounce = Math.abs(Math.sin(t * 7.5)) * 10;
    } else if (phase === 'escaped') {
      targetLean = -0.05;
    }

    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    pose.lean += (targetLean - pose.lean) * (1 - Math.exp(-12 * safeDt));
    pose.bounce += (targetBounce - pose.bounce) * (1 - Math.exp(-16 * safeDt));
    if (phase === 'reeling') {
      // 遛鱼弹性抖动
      pose.shake = Math.sin(t * 26) * 1.5 + Math.sin(t * 41) * 0.7;
    } else {
      pose.shake *= Math.exp(-12 * safeDt);
    }
    return pose;
  }

  /**
   * 竿身弯曲与鱼线张力。
   * 优先读取核心层 engine.rodBend（M3-01），缺失时用内部弹簧阻尼推导，避免瞬切。
   * 量纲兼容：|rodBend| ≤ 1.5 视为归一化弯曲，更大视为像素偏移。
   * @param {import('../core/fishingEngine.js').FishingEngine} engine
   * @param {number} dt
   * @param {number} rodTipX
   * @param {number} rodTipY
   */
  resolveRod(engine, dt, rodTipX, rodTipY) {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
    const core = /** @type {any} */ (engine);
    const ext = Number(core?.rodBend);
    if (Number.isFinite(ext)) {
      const normalized = Math.abs(ext) <= 1.5 ? ext : Math.max(-1.5, Math.min(1.5, ext / 24));
      this.rodBendDamped += (normalized - this.rodBendDamped) * (1 - Math.exp(-20 * safeDt));
      this.rodBendVel = 0;
    } else {
      const target = this.getPhaseBendTarget(engine);
      this.rodBendVel += (target - this.rodBendDamped) * 110 * safeDt;
      this.rodBendVel *= Math.exp(-10 * safeDt);
      this.rodBendDamped += this.rodBendVel * safeDt;
      this.rodBendDamped = Math.max(-1.4, Math.min(1.4, this.rodBendDamped));
    }

    return {
      tipX: rodTipX + this.rodBendDamped * 4,
      tipY: rodTipY + this.rodBendDamped * 26,
      bend: this.rodBendDamped,
      tension: this.resolveLineTension(engine),
    };
  }

  /** 核心层没有 rodBend 时，按 phase 推导的弯曲目标 */
  getPhaseBendTarget(engine) {
    const t = engine?.time || 0;
    switch (engine?.phase) {
      case 'charging':
        return -0.7 * Math.max(0, Math.min(1, engine.chargePower || 0));
      case 'casting':
        return 0.9 * Math.sin(Math.PI * Math.max(0, Math.min(1, engine.castProgress || 0)));
      case 'waiting':
        return Math.sin(t * 2.1) * 0.05;
      case 'biting':
        return 0.2 + Math.sin(t * 22) * 0.08;
      case 'reeling':
        return 0.6 + (engine.inZone ? 0 : 0.2) + Math.sin(t * 9) * 0.05;
      case 'caught':
        return 0.35;
      case 'escaped':
        return -0.15;
      default:
        return 0;
    }
  }

  /**
   * 鱼线张力 0~1：优先读 engine.lineTension（M3-01），否则按 phase 推导。
   * @param {import('../core/fishingEngine.js').FishingEngine} engine
   */
  resolveLineTension(engine) {
    const ext = Number(/** @type {any} */ (engine)?.lineTension);
    if (Number.isFinite(ext)) return Math.max(0, Math.min(1, ext > 1.5 ? ext / 100 : ext));
    switch (engine?.phase) {
      case 'reeling':
        return 0.85;
      case 'biting':
        return 0.6;
      case 'casting':
        return 0.35;
      case 'waiting':
        return 0.18;
      default:
        return 0.08;
    }
  }

  /**
   * 4 级逗猫竿：材质分层 + 竿身节点细节 + 竿尖挂件。
   * 握把中段锁定小猫骨架的握竿点 kittyRig.grip：竿尾沿反切线方向略微伸出，
   * 因此小猫呼吸 / 后仰 / 抛竿前倾 / 弹跳 / 遛鱼抖动时，小猫、鱼竿、前爪三者同源联动。
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x: number, y: number }} grip 握竿手心（屏幕坐标，来自 kittyRig.grip）
   * @param {{ tipX: number, tipY: number, bend: number }} rod
   * @param {number} rodLevel
   * @param {number} time
   * @returns {{ gripAngle: number }} 握把处竿身切线方向（屏幕空间弧度），供前爪遮挡层沿竿握持
   */
  drawRod(ctx, grip, rod, rodLevel, time) {
    const style = ROD_STYLES[rodLevel] || ROD_STYLES[1];
    // 名义竿形以握点为参照：起点在握点后下方（竿尾），控制点在握点前上方
    let startX = grip.x - 11;
    let startY = grip.y + 7;
    let midX = grip.x + 40;
    let midY = grip.y - 62 + rod.bend * 10;
    const tipX = rod.tipX;
    const tipY = rod.tipY;

    /** @param {number} t */
    const qp = (t) => {
      const mt = 1 - t;
      return {
        x: mt * mt * startX + 2 * mt * t * midX + t * t * tipX,
        y: mt * mt * startY + 2 * mt * t * midY + t * t * tipY,
      };
    };
    /** @param {number} t */
    const dq = (t) => {
      const mt = 1 - t;
      return {
        x: 2 * mt * (midX - startX) + 2 * t * (tipX - midX),
        y: 2 * mt * (midY - startY) + 2 * t * (tipY - midY),
      };
    };

    // 锁定握把：同时平移起点与控制点，使 t=ROD_GRIP_T 处精确落在握竿手心（竿尖仍指向竿尖坐标）
    const lockAt = qp(ROD_GRIP_T);
    const mtG = 1 - ROD_GRIP_T;
    const lockK = mtG * mtG + 2 * mtG * ROD_GRIP_T;
    const shiftX = (grip.x - lockAt.x) / lockK;
    const shiftY = (grip.y - lockAt.y) / lockK;
    startX += shiftX;
    startY += shiftY;
    midX += shiftX;
    midY += shiftY;

    // 柔和投影
    ctx.strokeStyle = 'rgba(92, 70, 54, 0.3)';
    ctx.lineWidth = 6.6;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY, tipX, tipY);
    ctx.stroke();

    // 主杆身
    ctx.strokeStyle = style.body;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY, tipX, tipY);
    ctx.stroke();

    // 竿尖细段（更轻盈）
    const p55 = qp(0.55);
    const p78 = qp(0.78);
    ctx.strokeStyle = style.tip;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p55.x, p55.y);
    ctx.quadraticCurveTo(p78.x, p78.y, tipX, tipY);
    ctx.stroke();

    // 握把：以握竿手心为中心覆盖握把中段，两端各留一小截竿尾 / 竿身
    const gA = qp(Math.max(0, ROD_GRIP_T - 0.09));
    const gCenter = qp(ROD_GRIP_T);
    const gB = qp(ROD_GRIP_T + 0.09);
    ctx.strokeStyle = style.grip;
    ctx.lineWidth = 6.4;
    ctx.beginPath();
    ctx.moveTo(gA.x, gA.y);
    ctx.quadraticCurveTo(gCenter.x, gCenter.y, gB.x, gB.y);
    ctx.stroke();

    // 材质细节
    if (rodLevel === 1) {
      // 竹节
      ctx.strokeStyle = style.trim;
      ctx.lineWidth = 2;
      for (const t of [0.32, 0.5, 0.68]) {
        const pt = qp(t);
        const d = dq(t);
        const len = Math.hypot(d.x, d.y) || 1;
        const nx = -d.y / len;
        const ny = d.x / len;
        ctx.beginPath();
        ctx.moveTo(pt.x - nx * 3.2, pt.y - ny * 3.2);
        ctx.lineTo(pt.x + nx * 3.2, pt.y + ny * 3.2);
        ctx.stroke();
      }
    } else if (rodLevel === 2) {
      // 枫木金环
      ctx.fillStyle = style.trim;
      for (const t of [0.3, 0.5, 0.7]) {
        const pt = qp(t);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (rodLevel === 3) {
      // 樱花瓣缠绕
      ctx.fillStyle = 'rgba(255, 214, 224, 0.92)';
      for (const t of [0.26, 0.4, 0.54]) {
        const pt = qp(t);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 3.4, 2.2, -0.5 + t, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 星光微粒
      ctx.fillStyle = style.trim;
      for (let i = 0; i < 4; i++) {
        const pt = qp(0.32 + i * 0.13);
        ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * 3 + i * 1.7));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    this.drawRodTrinket(ctx, style.trinket, tipX, tipY, time);

    // 握把处竿身切线方向（取握点处导数），供前爪遮挡层沿竿身握持（DEV-05）
    const gDir = dq(ROD_GRIP_T);
    return { gripAngle: Math.atan2(gDir.y, gDir.x) };
  }

  /**
   * 竿尖挂件：毛线球 / 金铃 / 樱花瓣 / 星光
   * @param {CanvasRenderingContext2D} ctx
   * @param {'yarn'|'bell'|'petal'|'star'} kind
   * @param {number} x
   * @param {number} y
   * @param {number} time
   */
  drawRodTrinket(ctx, kind, x, y, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(time * 3.1) * 0.18);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    if (kind === 'bell') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 5);
      ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.quadraticCurveTo(-5, 5, 0, 5);
      ctx.quadraticCurveTo(5, 5, 5, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath();
      ctx.arc(0, 13, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'petal') {
      ctx.fillStyle = '#ffd7e2';
      ctx.beginPath();
      ctx.ellipse(0, 7, 4.4, 7, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(0, 13);
      ctx.stroke();
    } else if (kind === 'star') {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffe4a0';
      this.drawSparkle(ctx, 0, 8, 10);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff4d0';
      this.drawSparkle(ctx, 0, 8, 6.5);
    } else {
      // 毛线球
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 4);
      ctx.stroke();
      ctx.fillStyle = '#f28482';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 11, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3e6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 11, 3.6, 0.4, 2.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 四角星芒（填充使用当前 fillStyle）
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   */
  drawSparkle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
    ctx.fill();
  }

  /**
   * 浮漂：优先按鱼饵贴图绘制，无图时回退差异化手绘
   * @param {number} x
   * @param {number} y
   * @param {string} baitId
   * @param {import('../core/fishingEngine.js').FishingEngine} engine
   */
  drawBobber(x, y, baitId, engine) {
    const { ctx } = this;
    const time = engine.time;
    const wobble = Math.sin(time * 2.6) * 0.12 + (engine.phase === 'biting' ? Math.sin(time * 26) * 0.3 : 0);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(wobble);

    const img = getBobberImage(baitId);
    if (img) {
      const raw = /** @type {any} */ (img);
      const iw = raw.naturalWidth ?? raw.width ?? 0;
      const ih = raw.naturalHeight ?? raw.height ?? 0;
      if (iw > 0 && ih > 0) {
        const size = 30;
        const drawW = size * (iw / ih);
        ctx.drawImage(img, -drawW / 2, -size / 2, drawW, size);
        ctx.restore();
        return;
      }
    }

    if (baitId === 'catnip_bell') {
      // 猫薄荷铃铛饵：金铃 + 薄荷叶
      ctx.fillStyle = '#8ec07c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -12, 3.4, 5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f4c95d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, 1);
      ctx.quadraticCurveTo(0, -12, 7, 1);
      ctx.quadraticCurveTo(7, 5, 0, 5);
      ctx.quadraticCurveTo(-7, 5, -7, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b07a2a';
      ctx.beginPath();
      ctx.arc(0, 7, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-2.2, -2.4, 3.6, 3.5, 5.1);
      ctx.stroke();
    } else if (baitId === 'starlight_feather') {
      // 星光羽毛饵：柔光 + 羽毛 + 星芒
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      glow.addColorStop(0, 'rgba(255, 244, 214, 0.55)');
      glow.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff4d0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(2, 0, 4.6, 11, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 222, 160, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-1, 8);
      ctx.quadraticCurveTo(3, 0, 5, -8);
      ctx.stroke();
      ctx.fillStyle = '#ffe4a0';
      this.drawSparkle(ctx, 6, -10, 3.4);
    } else {
      // 普通毛线球：红球 + 螺旋线 + 小线头
      ctx.fillStyle = '#f28482';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff3e6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0.3, 2.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-1, 1, 2.6, 2.6, 4.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 243, 230, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.quadraticCurveTo(-13, -12, -9, -17);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-3, -4, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 天气整体氛围滤镜 + 水面细节（纯 Canvas 渐变，不依赖 ctx.filter，兼容小游戏）
   * 雨天冷调 + 雨点涟漪 / 晚霞暖调 + 金色水波 / 星夜深蓝 + 星芒倒影
   */
  drawWeatherOverlay(weatherId, time, w, h, waterTop) {
    const { ctx } = this;
    ctx.save();
    if (weatherId === 'rainy') {
      // 冷调薄雾
      ctx.fillStyle = 'rgba(124, 164, 188, 0.12)';
      ctx.fillRect(0, 0, w, h);
      // 两层雨线
      for (let layer = 0; layer < 2; layer++) {
        ctx.strokeStyle = layer === 0 ? 'rgba(235, 246, 252, 0.5)' : 'rgba(235, 246, 252, 0.26)';
        ctx.lineWidth = layer === 0 ? 1.3 : 1;
        const count = layer === 0 ? 22 : 16;
        const speed = layer === 0 ? 55 : 38;
        for (let i = 0; i < count; i++) {
          const x = ((i * 53 + layer * 29 + time * speed) % (w + 40)) - 20;
          const y = ((i * 89 + layer * 41 + time * 290) % (h + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 5, y + 14);
          ctx.stroke();
        }
      }
      // 水面雨点涟漪
      for (let i = 0; i < 16; i++) {
        const cycle = (time * 0.85 + i * 0.37) % 1;
        const rx = ((i * 71 + 31) % Math.max(1, w - 40)) + 20;
        const ry = waterTop + 26 + ((i * 53) % Math.max(40, h - waterTop - 70));
        const r = 2.5 + cycle * 12;
        ctx.strokeStyle = `rgba(238, 249, 255, ${(1 - cycle) * 0.4})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(rx, ry, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (weatherId === 'sunset') {
      // 橘子晚霞整体暖调
      const wash = ctx.createLinearGradient(0, 0, 0, h);
      wash.addColorStop(0, 'rgba(255, 156, 104, 0.2)');
      wash.addColorStop(0.45, 'rgba(255, 188, 136, 0.12)');
      wash.addColorStop(1, 'rgba(255, 138, 96, 0.09)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);
      // 金色水波
      ctx.strokeStyle = 'rgba(255, 216, 146, 0.32)';
      ctx.lineWidth = 1.6;
      const rows = 6;
      const waterH = Math.max(30, h - waterTop);
      for (let i = 0; i < rows; i++) {
        const baseY = waterTop + 20 + (i * waterH) / rows;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 12) {
          const y = baseY + Math.sin(x * 0.05 + time * 1.4 + i * 1.2) * (1.2 + (i % 3) * 0.8);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (weatherId === 'starry') {
      // 深蓝夜调
      ctx.fillStyle = 'rgba(22, 34, 66, 0.18)';
      ctx.fillRect(0, 0, w, h);
      // 天空星点
      for (let i = 0; i < 12; i++) {
        const x = ((i * 83 + 29) % Math.max(1, w - 40)) + 20;
        const y = 64 + ((i * 47) % Math.max(60, waterTop - 50));
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.6 + i));
        ctx.fillStyle = `rgba(255, 245, 204, ${a})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // 水面星芒倒影
      const waterH = Math.max(30, h - waterTop);
      for (let i = 0; i < 8; i++) {
        const x = ((i * 97 + 13) % Math.max(1, w - 50)) + 25;
        const y = waterTop + 34 + ((i * 67) % Math.max(30, waterH - 70));
        const tw = 0.5 + 0.5 * Math.sin(time * 3.1 + i * 1.4);
        ctx.globalAlpha = 0.25 + tw * 0.55;
        ctx.fillStyle = '#fff6d8';
        this.drawSparkle(ctx, x, y, 2.6 + tw * 1.6);
        ctx.globalAlpha = 0.1 + tw * 0.18;
        ctx.strokeStyle = '#fff6d8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + 3);
        ctx.lineTo(x, y + 10 + tw * 6);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else {
      // 晴日：右上柔光，保持通透
      const warm = ctx.createLinearGradient(w * 0.55, 0, w, waterTop * 1.2);
      warm.addColorStop(0, 'rgba(255, 240, 190, 0)');
      warm.addColorStop(1, 'rgba(255, 236, 170, 0.12)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, w, waterTop);
    }
    ctx.restore();
  }

  /** 生态缸摆件绘制（优先使用绘本贴图，未就绪时回退程序化绘制） */
  drawAquariumDecor(decorId, time, w, h) {
    if (!decorId) return;
    const { ctx } = this;
    const decorImg = getDecorImage(decorId);
    ctx.save();
    if (decorImg) {
      if (decorId === 'lotus') {
        const lx = w - 68 + Math.sin(time * 1.4) * 4;
        const ly = 114 + Math.cos(time * 1.1) * 1.5;
        const size = 90;
        ctx.drawImage(decorImg, lx - size / 2, ly - size / 2, size, size);
      } else if (decorId === 'paper_lantern') {
        const lx = 62;
        const ly = 124 + Math.sin(time * 1.8) * 3;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, 56);
        ctx.lineTo(lx, ly - 32);
        ctx.stroke();
        const glow = ctx.createRadialGradient(lx, ly, 6, lx, ly, 54);
        glow.addColorStop(0, 'rgba(255, 224, 138, 0.5)');
        glow.addColorStop(1, 'rgba(255, 224, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, ly, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(lx, ly);
        ctx.rotate(Math.sin(time * 1.3) * 0.04);
        const size = 84;
        ctx.drawImage(decorImg, -size / 2, -size / 2, size, size);
      } else if (decorId === 'shell_castle') {
        const cx = w * 0.5;
        const cy = h - 122;
        const size = 128;
        ctx.drawImage(decorImg, cx - size / 2, cy - size / 2, size, size);
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    if (decorId === 'lotus') {
      const lx = w - 66 + Math.sin(time * 1.4) * 4;
      const ly = 112;
      ctx.fillStyle = '#89b87c';
      ctx.beginPath();
      ctx.arc(lx, ly, 24, 0.3, Math.PI * 1.9);
      ctx.lineTo(lx, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8c4d0';
      for (const a of [-0.6, 0, 0.6]) {
        ctx.beginPath();
        ctx.ellipse(lx - 4 + a * 8, ly - 8, 6, 11, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (decorId === 'paper_lantern') {
      const lx = 58;
      const ly = 116 + Math.sin(time * 1.8) * 3;
      ctx.beginPath();
      ctx.moveTo(lx, 56); ctx.lineTo(lx, ly - 16);
      ctx.stroke();
      const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 44);
      glow.addColorStop(0, 'rgba(255, 224, 138, 0.55)');
      glow.addColorStop(1, 'rgba(255, 224, 138, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffcb77';
      ctx.beginPath(); ctx.ellipse(lx, ly, 15, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (decorId === 'shell_castle') {
      const cx = w * 0.5;
      const cy = h - 108;
      ctx.fillStyle = '#f7e1d7';
      roundRectPath(ctx, cx - 32, cy - 28, 64, 34, 8);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4b8c5';
      for (const dx of [-22, 0, 22]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx - 11, cy - 28);
        ctx.lineTo(cx + dx, cy - 48);
        ctx.lineTo(cx + dx + 11, cy - 28);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#8b6f5c';
      ctx.beginPath(); ctx.arc(cx, cy + 6, 10, Math.PI, 0); ctx.fill();
    }
    ctx.restore();
  }

  /** 点击生态缸逗猫猫鱼 */
  pokeAquarium(x, y) {
    for (const sw of this.tankSwimmers.values()) {
      if (Math.hypot(sw.x - x, sw.y - y) < 38) {
        sw.heartTimer = 1.0;
        sw.vx *= -1;
        return true;
      }
    }
    return false;
  }
}
