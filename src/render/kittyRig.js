import { getKittyRigImage, KITTY_RIG_JSON } from './assetLoader.js';
import { DEFAULT_FACE_COLORS } from './kittyFace.js';

export const KITTY_RIG_DEFAULTS = {
  canvasSize: 512,
  seat: [256, 470],
  grip: [383, 345],
  layers: ['tail', 'body', 'scarf', 'head', 'face', 'hat', 'arm_front'],
  pivots: { body: [256, 460], tail: [150, 420], arm_front: [290, 320], head: [270, 260] },
  anchors: { eyeLeft: [253, 210], eyeRight: [327, 207], nose: [304, 233], mouth: [304, 248],
    cheekLeft: [226, 227], cheekRight: [352, 223], hat: [268, 146], scarf: [267, 286] },
  accessoryScale: { hat: 1, scarf: 1 },
};

const ATTACHMENTS = { scarf: 'body', face: 'head', hat: 'head' };
const PARTS = Object.keys(KITTY_RIG_DEFAULTS.pivots);
const HEAD_LIMIT = 8 * Math.PI / 180;

export function parseKittyRig(raw) {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (raw?.mode !== 'parts' || raw.canvasSize !== KITTY_RIG_DEFAULTS.canvasSize ||
      !raw.skins || typeof raw.skins !== 'object' || Array.isArray(raw.skins)) return null;
  const layers = KITTY_RIG_DEFAULTS.layers;
  if (!Array.isArray(raw.layers) || raw.layers.length !== layers.length ||
      !layers.every((id, index) => id === raw.layers[index])) return null;

  const defaults = KITTY_RIG_DEFAULTS;
  const validPoint = (point) => Array.isArray(point) && point.length === 2 &&
    point.every((v) => Number.isFinite(v) && v >= 0 && v <= raw.canvasSize);
  const skins = Object.fromEntries(Object.entries(raw.skins).filter(([id, skin]) =>
    /^[a-z0-9_]+$/.test(id) && skin && validPoint(skin.seat) && validPoint(skin.grip) &&
    PARTS.every((part) => validPoint(skin.pivots?.[part]))
  ).map(([id, skin]) => [id, {
    seat: skin.seat, grip: skin.grip, pivots: skin.pivots,
    anchors: Object.fromEntries(Object.entries(defaults.anchors).map(([key, point]) =>
      [key, validPoint(skin.anchors?.[key]) ? skin.anchors[key] : point])),
    accessoryScale: Object.fromEntries(Object.keys(defaults.accessoryScale).map((key) => {
      const scale = skin.accessoryScale?.[key];
      return [key, Number.isFinite(scale) && scale > 0 && scale <= 4 ? scale : 1];
    })),
    faceColors: Object.fromEntries(Object.entries(DEFAULT_FACE_COLORS).map(([key, fallback]) => {
      const color = skin.faceColors?.[key];
      return [key, typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback];
    })),
    faceEnabled: skin.faceEnabled !== false,
    partsAvailable: skin.partsAvailable === true,
  }]));
  const accessoryFits = {};
  for (const [id, fit] of Object.entries(raw.accessoryFits ?? {})) {
    if (!/^(hat|scarf)_[a-z0-9_]+$/.test(id) || !fit || typeof fit !== 'object') continue;
    const { scale, offset } = fit;
    accessoryFits[id] = {
      scale: Number.isFinite(scale) && scale > 0 && scale <= 4 ? scale : 1,
      offset: Array.isArray(offset) && offset.length === 2 &&
        offset.every((value) => Number.isFinite(value) && Math.abs(value) <= raw.canvasSize) ? offset : [0, 0],
    };
  }
  return { mode: 'parts', canvasSize: raw.canvasSize, layers, skins, accessoryFits };
}

export function kittySkinRig(rig, id) {
  if (!rig || !Object.prototype.hasOwnProperty.call(rig.skins, id)) return null;
  return { ...rig.skins[id], canvasSize: rig.canvasSize, layers: rig.layers,
    accessoryReference: rig.skins.orange_tabby?.anchors ?? KITTY_RIG_DEFAULTS.anchors,
    accessoryFits: rig.accessoryFits };
}

export function kittyAccessoryRect(rig, id, item) {
  const [x, y] = rig.anchors[id];
  const [originX, originY] = rig.accessoryReference[id];
  const baseScale = rig.accessoryScale[id];
  const fit = rig.accessoryFits?.[`${id}_${item}`];
  const scale = baseScale * (fit?.scale ?? 1);
  const [dx, dy] = fit?.offset ?? [0, 0];
  return { x: x + dx * baseScale - originX * scale, y: y + dy * baseScale - originY * scale,
    size: rig.canvasSize * scale };
}

function readKittyRig() {
  const fs = globalThis.tt?.getFileSystemManager?.() ?? globalThis.wx?.getFileSystemManager?.();
  if (fs?.readFile) {
    return new Promise((resolve) => fs.readFile({
      filePath: KITTY_RIG_JSON, encoding: 'utf8', success: ({ data }) => resolve(data), fail: () => resolve(null),
    }));
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);
  return fetch(KITTY_RIG_JSON).then((response) => response.ok ? response.text() : null);
}

let rigRequest;
export function loadKittyRig() {
  if (rigRequest == null) rigRequest = Promise.resolve().then(readKittyRig).then(parseKittyRig).catch(() => null);
  return rigRequest;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));
}

const PHASE_FACE = {
  charging: ['half', 'strain'], casting: ['wide', 'open'],
  nibble: ['wide', 'neutral'], biting: ['wide', 'open'],
  reeling: ['half', 'strain'], caught: ['happy', 'open'],
  escaped: ['sad', 'neutral'],
};

export class KittyAnimator {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.phase = '';
    this.elapsed = 0;
    this.idleTime = 0;
    this.nextBlink = 3 + rng() * 3;
    this.nextIdle = 5 + rng() * 3;
    this.blink = 0;
    this.gesture = '';
    this.gestureTime = 0;
    this.events = [];
    this.joints = Object.fromEntries([...PARTS, 'lift', 'shift', 'squash'].map((id) => [id, { value: 0, speed: 0 }]));
  }

  emit(type) {
    if (this.events.length >= 32) this.events.shift();
    this.events.push(type);
  }

  drainEvents() {
    return this.events.splice(0);
  }

  update(engine, dt) {
    const step = clamp(dt, 0, 0.05);
    const phase = engine.phase === 'waiting' && engine.nibblePulse > 0.4 ? 'nibble' : engine.phase;
    if (phase !== this.phase) {
      this.phase = phase;
      this.elapsed = 0;
      this.gestureTime = 0;
      this.blink = 0;
      if (phase === 'caught') this.emit('cheer');
    }
    this.elapsed += step;
    const calm = phase === 'idle' || phase === 'waiting';
    if (calm) {
      this.idleTime += step;
      if (this.idleTime >= this.nextBlink) {
        this.nextBlink = this.idleTime + 3 + this.rng() * 3;
        this.blink = 0.15;
        this.emit('blink');
      }
      if (this.idleTime >= this.nextIdle) {
        this.gesture = phase === 'waiting' && this.rng() < 0.5 ? 'yawn' : 'ear_flick';
        this.gestureTime = this.gesture === 'yawn' ? 0.95 : 0.35;
        this.nextIdle = this.idleTime + 5 + this.rng() * 4;
        this.emit(this.gesture);
      }
    }
    this.blink = Math.max(0, this.blink - step);
    this.gestureTime = Math.max(0, this.gestureTime - step);
    const t = Number.isFinite(engine.time) ? engine.time : this.elapsed;
    const [eyes, mouth] = PHASE_FACE[phase] ?? ['open', 'w'];
    const targets = { body: 0, tail: Math.sin(t * 2.2) * 0.12, arm_front: 0,
      head: 0, lift: Math.sin(t * 2.8) * 1.4, shift: 0, squash: 0 };
    const force = clamp(engine.pullForce ?? engine.lineTension, 0, 1);
    const pull = clamp(engine.pullDir, -1, 1);
    switch (phase) {
      case 'charging': {
        const power = clamp(engine.chargePower, 0, 1);
        Object.assign(targets, { body: -0.16 * power, head: 0.14 * power, arm_front: -0.55 * power,
          tail: -0.25 * power, squash: -0.035 * power });
        break;
      }
      case 'casting': {
        const progress = clamp(engine.castProgress, 0, 1);
        const throwArc = (offset) => Math.sin(Math.PI * clamp(progress + offset, 0, 1));
        Object.assign(targets, { body: 0.22 * throwArc(-0.05), head: 0.12 * throwArc(-0.11),
          arm_front: 0.83 * throwArc(0.24), tail: -0.38 * throwArc(-0.14) });
        break;
      }
      case 'nibble':
        Object.assign(targets, { body: 0.12, head: 0.1, tail: Math.sin(t * 30) * 0.18 });
        break;
      case 'biting':
        Object.assign(targets, { head: -0.17, tail: 0.34, lift: 7 * Math.exp(-this.elapsed * 2), squash: 0.06 });
        break;
      case 'reeling':
        Object.assign(targets, { body: -0.07 - force * 0.1, head: 0.08, tail: -0.32 - force * 0.1,
          arm_front: -0.16 + 0.24 * pull + Math.sin(t * 18) * force * 0.12,
          shift: pull * 2 + Math.sin(t * 24) * force });
        break;
      case 'caught':
        Object.assign(targets, { body: -0.1, head: -0.14, arm_front: -0.55,
          tail: Math.sin(t * 17) * 0.22, lift: 12 * Math.abs(Math.sin(this.elapsed * 8)) * Math.exp(-this.elapsed * 0.65) });
        break;
      case 'escaped':
        Object.assign(targets, { body: 0.05, head: 0.25, tail: 0.42, arm_front: 0.56, squash: -0.08 });
        break;
    }
    if (this.gestureTime > 0) {
      targets.head = this.gesture === 'yawn' ? -0.13 : 0.1 * Math.sin(this.gestureTime * Math.PI / 0.35);
    }
    const pose = {};
    for (const [id, joint] of Object.entries(this.joints)) {
      const fast = id === 'arm_front';
      // 半隐式积分。前爪和身体用不同频率，甩竿时会先出手再带动上身。
      joint.speed += (targets[id] - joint.value) * (fast ? 420 : 180) * step;
      joint.speed *= Math.exp(-(fast ? 15 : 13) * step);
      joint.value += joint.speed * step;
      pose[id] = id === 'head' ? clamp(joint.value, -HEAD_LIMIT, HEAD_LIMIT) : joint.value;
    }
    const yawn = this.gesture === 'yawn' && this.gestureTime > 0;
    return { ...pose, phase, time: t,
      eyes: this.blink > 0 || (phase === 'reeling' && engine.struggleRemaining > 0) ? 'closed' : yawn ? 'half' : eyes,
      mouth: yawn ? 'open' : mouth,
      blush: Boolean((engine.isGoldenCast && ['casting', 'waiting', 'nibble'].includes(phase)) ||
        (engine.isPerfectReel && phase === 'reeling') || (phase === 'caught' && engine.caughtResult?.golden)),
    };
  }
}

/** 在未变形的整张画布坐标系里组合父变换和局部转轴。 */
export function placeKittyRig(rig, pose, x, y, size = 114) {
  const scale = size / rig.canvasSize;
  const root = { x: x + pose.shift, y: y - pose.lift, angle: 0, sx: scale / (1 + pose.squash), sy: scale * (1 + pose.squash) };
  function point(tf, px, py) {
    const c = Math.cos(tf.angle);
    const s = Math.sin(tf.angle);
    return { x: tf.x + (c * px - s * py) * tf.sx, y: tf.y + (s * px + c * py) * tf.sy };
  }
  const transforms = {};
  const local = { ...root, x: root.x - rig.seat[0] * root.sx, y: root.y - rig.seat[1] * root.sy };
  for (const id of PARTS) {
    const pivot = rig.pivots[id];
    const parent = id === 'body' ? local : transforms.body;
    const at = point(parent, ...pivot);
    const angle = parent.angle + pose[id];
    const offset = point({ ...root, x: 0, y: 0, angle }, ...pivot);
    transforms[id] = { ...root, x: at.x - offset.x, y: at.y - offset.y, angle };
  }
  const layers = Object.fromEntries(rig.layers.map((id) => [id, transforms[ATTACHMENTS[id] ?? id]]));
  return { layers, grip: point(transforms.arm_front, ...rig.grip) };
}

export function kittyRigImages(skin, hat, scarf, readImage = getKittyRigImage) {
  const images = Object.fromEntries(PARTS.map((part) => [part, readImage(skin, `${part}.png`)]));
  if (images.body && images.head && images.tail && images.arm_front) {
    if (hat && hat !== 'none') images.hat = readImage('accessories', `hat_${hat}.png`);
    if (scarf && scarf !== 'none') images.scarf = readImage('accessories', `scarf_${scarf}.png`);
  }
  return images;
}

export function drawKittyLayer(ctx, transform, draw) {
  ctx.save();
  ctx.translate(transform.x, transform.y);
  ctx.scale(transform.sx, transform.sy);
  ctx.rotate(transform.angle);
  draw();
  ctx.restore();
}
