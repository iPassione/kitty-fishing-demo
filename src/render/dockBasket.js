export const DOCK_BASKET_DROP_SECONDS = 0.56;
export const DOCK_BASKET_CATCH_SECONDS = 0.78;
const ART_SIDE = 56;
const ART_TOP = -54.5;

export function getDockBasketFill(count, capacity) {
  if (count <= 0) return 'empty';
  return count <= capacity / 2 ? 'half' : 'full';
}

export function getDockBasketPose(width, pierRight, deckY, dropAge, catchAge, image) {
  const size = Math.max(40, Math.min(52, width * 0.127));
  const x = pierRight - size * 0.55;
  const t = dropAge / DOCK_BASKET_DROP_SECONDS;
  const lift = t < 0.62 ? 31 * (1 - (t / 0.62) ** 2) :
    t < 1 ? 5 * Math.sin(Math.PI * (t - 0.62) / 0.38) : 0;
  const angle = catchAge < 0.45 ? Math.sin(catchAge * 33) * 0.16 * (1 - catchAge / 0.45) : 0;
  const y = deckY + 2 - lift;
  // The illustrated basket has a higher opening than the procedural one.
  const fromFoot = (localY) => ({
    x: x - Math.sin(angle) * localY * size / 48,
    y: y + Math.cos(angle) * localY * size / 48,
  });
  return {
    x, y, size, angle, image,
    ground: deckY + 2,
    mouth: fromFoot(image ? ART_TOP + ART_SIDE * 50 / 256 : -26),
    inside: fromFoot(image ? ART_TOP + ART_SIDE * 117 / 256 : -9),
  };
}

export function drawDockBasket(ctx, basket, fill) {
  const { x, ground, size } = basket;
  ctx.save();
  ctx.fillStyle = 'rgba(92, 64, 40, 0.21)';
  ctx.beginPath();
  ctx.ellipse(x, ground + 1, size * 0.48, size * 0.105, 0, 0, Math.PI * 2);
  ctx.fill();
  positionBasket(ctx, basket);
  if (basket.image) {
    ctx.drawImage(basket.image, -ART_SIDE / 2, ART_TOP, ART_SIDE, ART_SIDE);
  } else {
    drawWovenBasket(ctx, fill);
  }
  ctx.restore();
}

export function drawDockBasketForeground(ctx, basket, fill) {
  ctx.save();
  positionBasket(ctx, basket);
  ctx.beginPath();
  if (basket.image) {
    ctx.translate(-ART_SIDE / 2, ART_TOP);
    ctx.scale(ART_SIDE / 256, ART_SIDE / 256);
    // Follow the inner edge of the near rim in the shared 256 px artwork.
    ctx.moveTo(0, 38);
    ctx.lineTo(33, 54);
    ctx.bezierCurveTo(51, 72, 90, 85, 128, 85);
    ctx.bezierCurveTo(166, 85, 202, 73, 221, 52);
    ctx.lineTo(256, 35);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(basket.image, 0, 0, 256, 256);
  } else {
    ctx.moveTo(24, -26);
    ctx.ellipse(0, -26, 22, 6.4, 0, 0, Math.PI);
    ctx.lineTo(-24, -26);
    ctx.lineTo(-24, 4);
    ctx.lineTo(24, 4);
    ctx.closePath();
    ctx.clip();
    drawWovenBasket(ctx, fill);
  }
  ctx.restore();
}

function positionBasket(ctx, { x, y, size, angle }) {
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size / 48, size / 48);
}

function drawWovenBasket(ctx, fill) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#65412c';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-22, -26);
  ctx.quadraticCurveTo(-21, -10, -15, -3);
  ctx.quadraticCurveTo(0, 3, 15, -3);
  ctx.quadraticCurveTo(21, -10, 22, -26);
  ctx.closePath();
  const weave = ctx.createLinearGradient(-22, -26, 21, -2);
  weave.addColorStop(0, '#ebbc77');
  weave.addColorStop(0.54, '#c99050');
  weave.addColorStop(1, '#a36b3f');
  ctx.fillStyle = weave;
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(105, 65, 41, 0.62)';
  ctx.lineWidth = 1;
  for (const x of [-13, -6, 0, 6, 13]) {
    ctx.beginPath();
    ctx.moveTo(x * 1.42, -22);
    ctx.quadraticCurveTo(x * 1.17, -10, x, -2.5);
    ctx.stroke();
  }
  for (const [y, radius] of [[-17, 19], [-12, 18], [-7, 16]]) {
    ctx.beginPath();
    ctx.moveTo(-radius, y);
    ctx.quadraticCurveTo(0, y + 8, radius, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 223, 166, 0.60)';
    ctx.moveTo(-radius + 1, y + 1.5);
    ctx.quadraticCurveTo(0, y + 9, radius - 1, y + 1.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(105, 65, 41, 0.62)';
  }
  ctx.beginPath();
  ctx.ellipse(0, -26, 22, 7.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#70503a';
  ctx.fill();
  ctx.strokeStyle = '#eabe83';
  ctx.lineWidth = 3.3;
  ctx.stroke();
  if (fill !== 'empty') {
    const tails = fill === 'half' ? [[-7, -24, -0.42], [7, -24, 0.48]] :
      [[-14, -25, -0.53], [-5, -27, -0.22], [6, -26, 0.34], [14, -24, 0.87]];
    for (const [x, y, angle] of tails) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = '#9db6a6';
      ctx.strokeStyle = '#586e65';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-2.5, 2);
      ctx.quadraticCurveTo(-2, -3, -7, -9);
      ctx.quadraticCurveTo(-3, -10, 0, -7);
      ctx.quadraticCurveTo(4, -11, 7, -10);
      ctx.quadraticCurveTo(3, -4, 2, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.beginPath();
  ctx.ellipse(0, -26, 22, 7.7, 0, 0, Math.PI);
  ctx.strokeStyle = '#eabe83';
  ctx.lineWidth = 3.3;
  ctx.stroke();
}

export function drawDockBasketCatch(ctx, basket, age) {
  if (age >= DOCK_BASKET_CATCH_SECONDS) return;
  const { mouth, size } = basket;
  ctx.save();
  const splash = age / 0.32;
  if (splash < 1) {
    ctx.globalAlpha *= 1 - splash;
    ctx.fillStyle = '#e8fbff';
    ctx.strokeStyle = '#72a3aa';
    ctx.lineWidth = 0.8;
    for (const side of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.ellipse(mouth.x + side * (4 + 11 * splash), mouth.y - 4 - splash * (1 - splash) * 58,
        2, 3.1, side * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = Math.min(1, (DOCK_BASKET_CATCH_SECONDS - age) * 4);
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#935329';
  ctx.strokeStyle = '#fff3d3';
  ctx.lineWidth = 2.7;
  const x = mouth.x + size * 0.65;
  const y = mouth.y - 6 - age * 15;
  ctx.strokeText('+1', x, y);
  ctx.fillText('+1', x, y);
  ctx.restore();
}
