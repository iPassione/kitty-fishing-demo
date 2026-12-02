const INK = '#533729';
const PINK = '#d88274';

export const DEFAULT_FACE_COLORS = Object.freeze({
  stroke: INK, eye: INK, highlight: '#fff4db', mouth: INK, blush: '#ee978c',
});

export function drawKittyFace(ctx, pose, anchors, skinId, colors = DEFAULT_FACE_COLORS) {
  const darkFur = skinId === 'black_cat';
  const { stroke, eye, highlight, mouth: mouthInk, blush } = colors;
  const { eyeLeft, eyeRight, nose, mouth, cheekLeft, cheekRight } = anchors;
  const scale = Math.max(0.45, Math.min(1.8, Math.hypot(eyeRight[0] - eyeLeft[0], eyeRight[1] - eyeLeft[1]) / 80));
  const oval = (x, y, rx, ry, color, angle = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx * scale, ry * scale, angle, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3.8 * scale;

  for (const [side, [x, y]] of [[-1, cheekLeft], [1, cheekRight]]) {
    const opacity = pose.blush ? 204 : Math.round(80 + 124 * (pose.blushLevel ?? 0));
    oval(x, y + 8 * scale, 14, 7, blush + opacity.toString(16), side * 0.15);
    for (const offset of [-6, 7]) {
      ctx.beginPath();
      ctx.moveTo(x + side * 4 * scale, y + offset * scale);
      ctx.quadraticCurveTo(x + side * 19 * scale, y + (offset - 5) * scale,
        x + side * 32 * scale, y + (offset + (side < 0 ? 4 : -9)) * scale);
      ctx.stroke();
    }
  }

  for (const [index, [x, y]] of [eyeLeft, eyeRight].entries()) {
    const far = index === 1 ? 0.84 : 1;
    const tuxedoPatch = skinId === 'tuxedo' && index === 1;
    const eyeRim = tuxedoPatch ? '#dfba9f' : stroke;
    ctx.strokeStyle = eyeRim;
    if (['closed', 'happy', 'sad'].includes(pose.eyes)) {
      const height = { closed: 6, happy: -17, sad: 11 }[pose.eyes] * scale;
      const rise = pose.eyes === 'sad' ? (index ? -6 : 6) * scale : 0;
      ctx.beginPath();
      ctx.moveTo(x - 10 * scale * far, y + rise);
      ctx.quadraticCurveTo(x, y + height, x + 10 * scale * far, y - rise);
      ctx.stroke();
    } else {
      const wide = pose.eyes === 'wide';
      const half = pose.eyes === 'half';
      const rx = (wide ? 11 : 8) * far;
      const ry = (half ? 5 : wide ? 16 : 13) * far;
      const rotation = half ? (index ? -0.22 : 0.22) : -0.12;
      const gaze = (pose.look ?? 0) * 3 * scale;
      if (darkFur || tuxedoPatch) oval(x, y, rx + 2, ry + 2, eyeRim, rotation);
      oval(x, y, rx, ry, tuxedoPatch && eye === INK ? '#2c201b' : eye, rotation);
      if (darkFur) oval(x + scale + gaze, y, rx * 0.4, ry * 0.65, '#2c201b', rotation);
      oval(x - 2 * scale + gaze, y - (half ? 1 : 4) * scale, 2.2 * far, 2.5 * far, highlight);
      if (wide && pose.blush) oval(x + 3 * scale, y + 4 * scale, 2, 2, '#ffe3a3');
    }
  }

  ctx.strokeStyle = stroke;
  const [nx, ny] = nose;
  ctx.beginPath();
  ctx.moveTo(nx - 8 * scale, ny - 2 * scale);
  ctx.quadraticCurveTo(nx, ny - 9 * scale, nx + 8 * scale, ny - 2 * scale);
  ctx.quadraticCurveTo(nx, ny + 12 * scale, nx - 8 * scale, ny - 2 * scale);
  ctx.fillStyle = PINK;
  ctx.fill();
  ctx.stroke();

  const [x, y] = mouth;
  ctx.strokeStyle = mouthInk;
  ctx.beginPath();
  ctx.moveTo(nx, ny + 5 * scale);
  ctx.lineTo(x, y - 2 * scale);
  ctx.stroke();
  if (pose.mouth === 'lick') {
    oval(x - 5 * scale, y + 8 * scale, 8, 10, PINK, 0.3);
  } else if (pose.mouth === 'open' || pose.mouth === 'strain') {
    const strain = pose.mouth === 'strain';
    const rx = strain ? 13 : 14;
    const ry = strain ? 6 : 12;
    if (darkFur) oval(x, y + 6 * scale, rx + 1.5, ry + 1.5, mouthInk);
    oval(x, y + 6 * scale, rx, ry, darkFur ? '#2c201b' : INK);
    oval(x, y + (strain ? 4 : 10) * scale, strain ? 10 : 8, strain ? 2 : 5, strain ? '#fff1d9' : PINK);
  } else {
    ctx.beginPath();
    if (pose.mouth === 'neutral') {
      ctx.moveTo(x - 11 * scale, y + 3 * scale);
      ctx.quadraticCurveTo(x, y + (pose.eyes === 'sad' ? -7 : 1) * scale, x + 11 * scale, y + 3 * scale);
    } else {
      ctx.moveTo(x - 19 * scale, y + 2 * scale);
      ctx.quadraticCurveTo(x - 13 * scale, y + 16 * scale, x, y);
      ctx.quadraticCurveTo(x + 12 * scale, y + 13 * scale, x + 20 * scale, y - 1 * scale);
    }
    ctx.stroke();
  }
  drawKittySleepBubble(ctx, nx, ny, pose, scale);
}

export function drawKittySleepBubble(ctx, nx, ny, pose, scale = 1) {
  const { sleepBubble, bubblePop } = pose;
  if (!sleepBubble && !bubblePop) return;
  ctx.save();
  if (sleepBubble > 0) {
    const radius = (7 + 25 * sleepBubble) * scale;
    const x = nx + radius * 0.84;
    const y = ny + radius * 0.42;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.84, -0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(205, 241, 248, 0.54)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 151, 168, 0.78)';
    ctx.lineWidth = 3.2 * scale;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.28, y - radius * 0.32, radius * 0.29, radius * 0.14, -0.46, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.fill();
  }
  if (bubblePop > 0) {
    ctx.globalAlpha *= bubblePop;
    ctx.fillStyle = '#ddf6ff';
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI * 2 * i / 5;
      const distance = (27 + 34 * (1 - bubblePop)) * scale;
      ctx.beginPath();
      ctx.arc(nx + 20 * scale + Math.cos(angle) * distance, ny + Math.sin(angle) * distance, 4.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
