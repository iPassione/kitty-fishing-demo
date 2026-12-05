import { getKittyRigImage, KITTY_RIG_JSON } from './assetLoader.js?v=e72585b2';
import { DEFAULT_FACE_COLORS } from './kittyFace.js?v=e72585b2';
import { getKittyAccessory } from '../core/catfishData.js?v=e72585b2';
import { createOffscreenCanvas } from './catfishDraw.js?v=e72585b2';
import { KITTY_IDLE } from '../core/fishingEngine.js?v=e72585b2';

const TAIL_ACCESSORY_X = 139;
const TAIL_ACCESSORY_Y = 286;

export const KITTY_RIG_DEFAULTS = {
  canvasSize: 512,
  seat: [256, 470],
  grip: [383, 345],
  layers: ['back', 'tail', 'tail_accessory', 'body', 'head', 'face', 'face_accessory', 'hat', 'arm_front'],
  pivots: { body: [256, 460], tail: [150, 420], arm_front: [290, 320], head: [270, 260] },
  anchors: { eyeLeft: [253, 210], eyeRight: [327, 207], nose: [304, 233], mouth: [304, 248],
    cheekLeft: [226, 227], cheekRight: [352, 223], hat: [268, 146],
    face_accessory: [290, 209], back: [200, 310] },
  accessoryScale: { hat: 1, face_accessory: 1, back: 1 },
};

const ATTACHMENTS = { back: 'body', tail_accessory: 'tail', face: 'head', face_accessory: 'head', hat: 'head' };
const ACCESSORY_LAYERS = { face: 'face_accessory', back: 'back' };
const PARTS = Object.keys(KITTY_RIG_DEFAULTS.pivots);
const HEAD_LIMIT = 8 * Math.PI / 180;
// 四种皮肤共用的安全范围。向身体内侧的截口比向外摆更早露出来。
export const KITTY_TAIL_SWING = Object.freeze({ outward: -0.58, inward: 0.20 });
const SLOW_TOUCH_SPEED = 270;
const FAST_TOUCH_SPEED = 340;
const STROKE_SECONDS = 0.19;
const INTERACTIVE_PHASES = new Set(['idle', 'waiting', 'escaped']);
// 方案 C 原画坐标中的宽松椭圆，和上一帧可见部件使用同一变换。
const HIT_REGIONS = { head: [269, 165, 140, 116], body: [254, 375, 115, 120], tail: [123, 334, 44, 121] };
// 把绘制时确定的命中区域写回产出该姿态的小猫，免去接线方重复计算布局。
const INTERACTION_FRAMES = new WeakMap();
const JOINT_LIMITS = {
  body: [-0.4, 0.4], head: [-HEAD_LIMIT, HEAD_LIMIT], tail: [KITTY_TAIL_SWING.outward, KITTY_TAIL_SWING.inward],
  arm_front: [-1, 1], lift: [-8, 18], shift: [-7, 7], squash: [-0.16, 0.14],
  headLift: [-2.5, 2], nuzzle: [-2.6, 2.6],
};
const IDLE_DURATIONS = {
  yawn: 0.95, ear_flick: 0.35, lick_paw: 1.35, chase_tail: 1.45, splash: 0.78,
  stretch: 1.42, curl: 1.8, reach_petal: 1.1, watch_stars: 1.65,
};

export function setKittyInteractionFrame(pose, frame) {
  const animator = INTERACTION_FRAMES.get(pose);
  if (animator) animator.hitFrame = frame;
}

export function parseKittyRig(raw) {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (raw?.mode !== 'parts' || raw.canvasSize !== KITTY_RIG_DEFAULTS.canvasSize ||
      !raw.skins || typeof raw.skins !== 'object' || Array.isArray(raw.skins)) return null;
  const layers = KITTY_RIG_DEFAULTS.layers;
  const matchesLayers = (order) => Array.isArray(raw.layers) && raw.layers.length === order.length &&
    order.every((id, index) => id === raw.layers[index]);
  if (!matchesLayers(layers)) return null;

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
    if (!/^(hat|tail|face|back)_[a-z0-9_]+$/.test(id) || !fit || typeof fit !== 'object') continue;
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
  const prefix = id === 'face_accessory' ? 'face' : id;
  const fit = rig.accessoryFits?.[`${prefix}_${item}`];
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
let tailFits = {};
export function loadKittyRig() {
  if (rigRequest == null) {
    rigRequest = Promise.resolve().then(readKittyRig).then(parseKittyRig).then((rig) => {
      tailFits = rig?.accessoryFits ?? {};
      return rig;
    }).catch(() => null);
  }
  return rigRequest;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));
}

function applyIdleGesture(gesture, progress, targets) {
  const arc = Math.sin(Math.PI * progress);
  const wave = Math.sin(progress * Math.PI * 4);
  switch (gesture) {
    case 'yawn':
      targets.head = -0.12 * arc;
      targets.squash = 0.035 * arc;
      break;
    case 'ear_flick':
      targets.head = 0.10 * wave;
      break;
    case 'lick_paw':
      targets.head = 0.1 * arc;
      targets.arm_front = (-0.64 + 0.06 * wave) * arc;
      break;
    case 'chase_tail':
      targets.head = 0.13 * arc;
      targets.body = 0.13 * arc;
      targets.tail = 0.7 * wave;
      targets.shift = -3 * arc;
      break;
    case 'splash':
      targets.arm_front = 0.72 * arc;
      targets.body = 0.12 * arc;
      break;
    case 'stretch':
      targets.arm_front = 0.55 * arc;
      targets.head = -0.10 * arc;
      targets.squash = 0.105 * arc;
      targets.lift += 2.6 * arc;
      break;
    case 'curl':
      targets.head = 0.14 * arc;
      targets.tail = -0.53 * arc;
      targets.squash = -0.12 * arc;
      targets.lift -= 2.6 * arc;
      break;
    case 'reach_petal':
      targets.arm_front = -0.66 * arc;
      targets.head = -0.12 * arc;
      targets.lift += 5 * arc;
      break;
    case 'watch_stars':
      targets.head = -0.13 * arc;
      targets.lift += 1.8 * arc;
      break;
  }
  return arc;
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
    this.clock = 0;
    this.hitFrame = null;
    this.pointer = null;
    this.enjoyment = 0;
    this.purring = false;
    this.annoyance = 0;
    this.reaction = null;
    this.sadTime = 0;
    this.cheerTime = 0;
    this.events = [];
    this.joints = Object.fromEntries(Object.keys(JOINT_LIMITS).map((id) => [id, { value: 0, speed: 0 }]));
  }

  emit(type) {
    if (this.events.length >= 32) this.events.shift();
    this.events.push(type);
  }

  drainEvents() {
    return this.events.splice(0);
  }

  /** 上一帧的画布坐标。返回 head / body / tail，没点到时返回 null。 */
  hitTest(x, y) {
    if (!this.hitFrame || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    for (const [part, [cx, cy, rx, ry]] of Object.entries(HIT_REGIONS)) {
      const tf = this.hitFrame[part];
      if (!tf) continue;
      const dx = (x - tf.x) / tf.sx;
      const dy = (y - tf.y) / tf.sy;
      const cos = Math.cos(tf.angle);
      const sin = Math.sin(tf.angle);
      const nx = (cos * dx + sin * dy - cx) / rx;
      const ny = (cos * dy - sin * dx - cy) / ry;
      if (nx * nx + ny * ny <= 1) return part;
    }
    return null;
  }

  canInteract(phase = this.phase) {
    return INTERACTIVE_PHASES.has(phase) && INTERACTIVE_PHASES.has(this.phase);
  }

  pointerDown(x, y, phase = this.phase) {
    if (this.pointer || !this.canInteract(phase)) return false;
    const part = this.hitTest(x, y);
    if (!part) return false;
    this.gestureTime = 0;
    this.pointer = { part, x, y, since: this.clock, at: this.clock, strokeUntil: 0, travel: 0 };
    return true;
  }

  pointerMove(x, y, phase = this.phase) {
    if (!this.pointer) return false;
    if (!this.canInteract(phase)) {
      this.cancelInteraction();
      return false;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const pointer = this.pointer;
    const gap = Math.hypot(x - pointer.x, y - pointer.y);
    if (gap < 0.75) return true;
    const speed = gap / Math.max(1 / 60, this.clock - pointer.at);
    const onHead = this.hitTest(x, y) === 'head';
    pointer.travel += gap;
    Object.assign(pointer, { x, y, at: this.clock, strokeUntil: 0 });
    if (pointer.part === 'head') {
      if (onHead && speed <= SLOW_TOUCH_SPEED) pointer.strokeUntil = this.clock + STROKE_SECONDS;
      else if (speed > FAST_TOUCH_SPEED && !this.reactionIs('recoil')) {
        this.enjoyment *= 0.45;
        this.setPurring(false);
        this.reaction = { kind: 'recoil', until: this.clock + 0.38 };
        this.emit('startled');
      }
    }
    return true;
  }

  pointerUp(x, y, phase = this.phase) {
    const pointer = this.pointer;
    if (!pointer) return false;
    const accepted = this.canInteract(phase);
    this.cancelInteraction();
    if (!accepted) return false;
    if (this.hitTest(x, y) !== pointer.part || pointer.travel + Math.hypot(x - pointer.x, y - pointer.y) > 9 ||
        this.clock - pointer.since > 0.45) return true;
    const direction = this.lookDirection(x);
    this.annoyance = Math.min(5, this.annoyance + 1);
    if (this.annoyance >= 3.25) {
      this.reaction = { kind: 'annoyed', direction, until: this.clock + 0.85 };
      this.emit('annoyed');
    } else {
      const tail = pointer.part === 'tail';
      this.reaction = { kind: tail ? 'tail_dodge' : 'greet', direction, until: this.clock + 0.55 };
      this.emit('meow');
      if (tail) this.emit('tail_dodge');
    }
    return true;
  }

  cancelInteraction() {
    this.pointer = null;
    this.setPurring(false);
  }

  setPurring(active) {
    if (active === this.purring) return;
    this.purring = active;
    this.emit(active ? 'purr_start' : 'purr_end');
  }

  reactionIs(kind) {
    return this.reaction?.kind === kind && this.clock < this.reaction.until;
  }

  lookDirection(x) {
    const head = this.hitFrame?.head;
    if (!head) return 0;
    const [cx, cy] = HIT_REGIONS.head;
    const centerX = head.x + (Math.cos(head.angle) * cx - Math.sin(head.angle) * cy) * head.sx;
    return clamp((x - centerX) / 22, -1, 1);
  }

  chooseIdleGesture(engine, phase) {
    const state = engine.gameState;
    const weather = state?.getCurrentWeather?.()?.id ?? engine.castWeatherId;
    const biome = state?.currentBiomeId ?? engine.castBiomeId;
    const first = weather === 'rainy' ? 'curl' : biome === 'sakura_lake' ? 'reach_petal'
      : biome === 'starlight_sea' ? 'watch_stars' : phase === 'waiting' ? 'yawn' : 'ear_flick';
    const choices = [first, 'yawn', 'lick_paw', 'chase_tail', 'splash', 'stretch'];
    return choices[Math.min(choices.length - 1, Math.floor(this.rng() * choices.length))];
  }

  update(engine, dt) {
    const step = clamp(dt, 0, 0.05);
    const phase = engine.phase === 'waiting' && engine.nibblePulse > 0.4 ? 'nibble' : engine.phase;
    this.clock += step;
    this.annoyance = Math.max(0, this.annoyance - step * 0.7);
    this.sadTime = Math.max(0, this.sadTime - step);
    this.cheerTime = Math.max(0, this.cheerTime - step);
    if (phase !== this.phase) {
      this.phase = phase;
      this.elapsed = 0;
      this.gestureTime = 0;
      this.blink = 0;
      if (phase === 'caught') {
        const rarity = engine.caughtResult?.species?.rarity;
        this.cheerTime = rarity && rarity !== 'common' ? 2.8 : 1.15;
        this.sadTime = 0;
        if (!engine.autoLift) this.emit('cheer');
      }
      if (phase === 'escaped') {
        this.sadTime = 3.2;
        this.cheerTime = 0;
        this.emit('sad');
      }
      if (!INTERACTIVE_PHASES.has(phase)) {
        this.cancelInteraction();
        this.enjoyment = 0;
        this.reaction = null;
        if (phase !== 'caught') this.cheerTime = 0;
        this.sadTime = 0;
      }
    }
    this.elapsed += step;
    const calm = phase === 'idle' || phase === 'waiting';
    const pointer = this.pointer;
    const rubbing = Boolean(pointer && pointer.strokeUntil > this.clock && !this.reactionIs('recoil'));
    this.enjoyment = clamp(this.enjoyment + step * (rubbing ? 1.45 : -0.9), 0, 1);
    this.setPurring(rubbing && this.enjoyment >= (this.purring ? 0.62 : 0.78));
    if (this.sadTime > 0 && rubbing && this.enjoyment >= 0.28) {
      this.sadTime = 0;
      this.emit('soothed');
    }
    if (calm && !engine.kittyIdle && !engine.autoLift && !pointer && this.sadTime === 0 && this.cheerTime === 0) {
      this.idleTime += step;
      if (this.idleTime >= this.nextBlink) {
        this.nextBlink = this.idleTime + 3 + this.rng() * 3;
        this.blink = 0.15;
        this.emit('blink');
      }
      if (!engine.autoFishing && this.idleTime >= this.nextIdle) {
        this.gesture = this.chooseIdleGesture(engine, phase);
        this.gestureTime = IDLE_DURATIONS[this.gesture];
        this.nextIdle = this.idleTime + 5 + this.rng() * 4;
        this.emit(this.gesture);
      }
    }
    this.blink = Math.max(0, this.blink - step);
    this.gestureTime = Math.max(0, this.gestureTime - step);
    const t = Number.isFinite(engine.time) ? engine.time : this.elapsed;
    let [eyes, mouth] = PHASE_FACE[phase] ?? ['open', 'w'];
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
      case 'escaped':
        [eyes, mouth] = ['open', 'w'];
        break;
    }
    if (this.cheerTime > 0) {
      [eyes, mouth] = PHASE_FACE.caught;
      const strength = Math.min(1, this.cheerTime * 2);
      Object.assign(targets, { body: -0.1 * strength, head: -0.14 * strength, arm_front: -0.55 * strength,
        tail: Math.sin(t * 17) * 0.22 * strength, lift: 12 * Math.abs(Math.sin(t * 8)) * strength });
    } else if (this.sadTime > 0) {
      [eyes, mouth] = PHASE_FACE.escaped;
      const strength = Math.min(1, this.sadTime * 2);
      Object.assign(targets, { body: 0.05 * strength, head: 0.14 * strength,
        tail: 0.42 * strength, arm_front: 0.56 * strength, squash: -0.08 * strength });
    }

    const gesture = this.gestureTime > 0 ? this.gesture : null;
    if (gesture) {
      const progress = 1 - this.gestureTime / IDLE_DURATIONS[gesture];
      const arc = applyIdleGesture(gesture, progress, targets);
      if (gesture === 'yawn') [eyes, mouth] = ['half', 'open'];
      if (gesture === 'lick_paw' && arc > 0.55) [eyes, mouth] = ['half', 'lick'];
      if (gesture === 'curl') eyes = 'half';
      if (gesture === 'reach_petal' || gesture === 'watch_stars') eyes = 'wide';
    }

    let look = 0;
    let headLift = 0;
    let nuzzle = 0;
    const reaction = this.reaction;
    if (reaction?.until > this.clock) {
      const fade = clamp((reaction.until - this.clock) * 4, 0, 1);
      if (reaction.kind === 'greet' || reaction.kind === 'tail_dodge') {
        look = reaction.direction * fade;
        targets.head += look * 0.11;
        headLift = 1.4 * fade;
        eyes = 'wide';
        if (reaction.kind === 'tail_dodge') targets.tail -= 0.62 * fade;
      } else if (reaction.kind === 'annoyed') {
        const away = reaction.direction > 0 ? -1 : 1;
        look = away * fade;
        targets.head += away * 0.14 * fade;
        targets.body += away * 0.12 * fade;
        targets.tail = Math.sin(t * 35) * 0.65 * fade;
        [eyes, mouth] = ['half', 'neutral'];
      } else if (reaction.kind === 'recoil') {
        targets.head -= 0.12 * fade;
        targets.squash -= 0.1 * fade;
        targets.shift -= 3 * fade;
        headLift = -2 * fade;
        eyes = 'wide';
      }
    }
    if (this.enjoyment > 0 && this.sadTime === 0 && !this.reactionIs('recoil')) {
      if (rubbing) look = this.lookDirection(pointer.x);
      targets.head += look * 0.06 * this.enjoyment;
      nuzzle = look * 2.3 * this.enjoyment;
      if (this.purring || this.enjoyment >= 0.82) eyes = 'closed';
      else if (this.enjoyment >= 0.16) eyes = 'half';
    }
    targets.headLift = headLift;
    targets.nuzzle = nuzzle;
    let earStretch = 0;
    let sleepBubble = 0;
    let bubblePop = 0;
    const idle = engine.kittyIdle;
    if (idle?.phase === 'doze') {
      const settle = clamp(idle.elapsed / 1.2, 0, 1);
      const breath = (1 - Math.cos(idle.elapsed * Math.PI / 2)) / 2;
      const popCycle = idle.elapsed % 12;
      const restarted = idle.elapsed >= 12 ? clamp(popCycle / 0.8, 0, 1) : 1;
      bubblePop = idle.elapsed >= 12 ? Math.max(0, 1 - popCycle / 0.22) : 0;
      sleepBubble = settle * restarted * (0.55 + 0.45 * breath);
      Object.assign(targets, { body: 0.065 * settle, head: 0.065 * settle, arm_front: 0.1 * settle,
        lift: -(1.5 + breath * 3.5) * settle, squash: (breath - 0.7) * 0.12 * settle,
        headLift: -2.3 * settle, nuzzle: 0, tail: 0.04 * Math.sin(idle.elapsed * 1.5) });
      [eyes, mouth] = [settle < 0.35 ? 'half' : 'closed', 'neutral'];
    } else if (idle?.phase === 'wake') {
      const p = idle.elapsed / KITTY_IDLE.wakeSeconds;
      const jump = Math.sin(Math.PI * Math.min(1, p * 1.2)) * (1 - p * 0.45);
      earStretch = 0.13 * jump;
      bubblePop = Math.max(0, 1 - idle.elapsed / 0.22);
      Object.assign(targets, { body: -0.045 * jump, head: -0.088 * jump, lift: 15 * jump,
        squash: 0.08 * jump, headLift: 2 * jump, nuzzle: 0, tail: 0.4 * jump });
      [eyes, mouth] = [p < 0.82 ? 'wide' : 'open', p < 0.6 ? 'open' : 'w'];
    }
    if (engine.autoLift) {
      const lift = engine.autoLift.progress;
      const pull = Math.sin(Math.PI * Math.min(1, lift * 1.25));
      Object.assign(targets, { body: -0.12 * pull, head: -0.12 * pull, arm_front: -0.82 * pull,
        tail: 0.22 * Math.sin(t * 12) * pull, lift: 8 * pull });
      [eyes, mouth] = PHASE_FACE.caught;
    }
    const pose = {};
    for (const [id, joint] of Object.entries(this.joints)) {
      const fast = id === 'arm_front';
      // 半隐式积分。前爪和身体用不同频率，甩竿时会先出手再带动上身。
      joint.speed += (targets[id] - joint.value) * (fast ? 420 : 180) * step;
      joint.speed *= Math.exp(-(fast ? 15 : 13) * step);
      joint.value += joint.speed * step;
      if (id === 'tail') {
        const limit = joint.value < 0 ? -KITTY_TAIL_SWING.outward : KITTY_TAIL_SWING.inward;
        // 压缩接近端点的位移，保留弹簧阻尼和接近中位时的灵敏度。
        pose.tail = limit * Math.tanh(joint.value / limit);
      } else {
        pose[id] = clamp(joint.value, ...JOINT_LIMITS[id]);
      }
    }
    Object.assign(pose, { phase, time: t, look, gesture, earStretch, sleepBubble, bubblePop,
      enjoyment: this.enjoyment, purring: this.purring,
      eyes: !idle && !engine.autoLift && (this.blink > 0 || (phase === 'reeling' && engine.struggleRemaining > 0)) ? 'closed' : eyes,
      mouth, blushLevel: clamp((this.enjoyment - 0.30) / 0.55, 0, 1),
      blush: Boolean((engine.isGoldenCast && ['casting', 'waiting', 'nibble'].includes(phase)) ||
        (engine.isPerfectReel && phase === 'reeling') || (phase === 'caught' && engine.caughtResult?.golden)),
    });
    INTERACTION_FRAMES.set(pose, this);
    return pose;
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
  transforms.head.x += pose.nuzzle ?? 0;
  transforms.head.y -= pose.headLift ?? 0;
  if (pose.earStretch) {
    const head = transforms.head;
    const pivot = point(head, ...rig.pivots.head);
    head.sy *= 1 + pose.earStretch;
    head.y += pivot.y - point(head, ...rig.pivots.head).y;
  }
  const layers = Object.fromEntries(rig.layers.map((id) => [id, transforms[ATTACHMENTS[id] ?? id]]));
  return { layers, grip: point(transforms.arm_front, ...rig.grip) };
}

const TAIL_PALETTES = {
  red_plaid_bow: ['#b84749', '#f2a289'], bell_ribbon: ['#7b9967', '#fadb83'],
  fish_pendant: ['#9f7454', '#7eb6af'], brass_bell: ['#86523b', '#e3a654'],
  blue_fish_charm: ['#5378a6', '#c3def1'], holly_tail_ring: ['#95634a', '#b64154'],
};

export function drawTailPlaceholder(ctx, id, x, y, scale) {
  const [ribbon, charm] = TAIL_PALETTES[id];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.22);
  ctx.fillStyle = ribbon;
  ctx.fillRect(-31, -9, 62, 18);
  ctx.fillStyle = charm;
  if (id === 'red_plaid_bow') {
    ctx.fillRect(-25, -18, 20, 32);
    ctx.fillRect(5, -18, 20, 32);
    ctx.fillStyle = ribbon;
    ctx.fillRect(-8, -10, 16, 20);
  } else if (id === 'holly_tail_ring') {
    drawHollySprig(ctx, 11, 2, 1);
  } else {
    ctx.beginPath();
    ctx.ellipse(23, 19, 12, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawHollySprig(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (const direction of [-1, 1]) {
    ctx.save();
    ctx.scale(direction, 1);
    ctx.fillStyle = direction > 0 ? '#326b5a' : '#4c8665';
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(7, -8);
    ctx.lineTo(11, -7);
    ctx.lineTo(15, -13);
    ctx.lineTo(22, -15);
    ctx.lineTo(20, -6);
    ctx.lineTo(15, -3);
    ctx.lineTo(16, 2);
    ctx.lineTo(9, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const [dx, dy] of [[-4, 1], [4, 1], [0, 7]]) {
    ctx.fillStyle = '#bb4a57';
    ctx.beginPath();
    ctx.arc(dx, dy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function readTailImage(id, readImage) {
  return id === 'holly_tail_ring' ? null : readImage('accessories', 'tail_' + id + '.png');
}

const tailSprites = new Map();

function tailAccessorySprite(id, image) {
  const fit = tailFits[`tail_${id}`];
  if (image && !fit) return image;
  const cached = tailSprites.get(id);
  if (cached && cached.image === image) return cached.canvas;
  const size = KITTY_RIG_DEFAULTS.canvasSize;
  const canvas = createOffscreenCanvas(size, size);
  const ctx = canvas?.getContext('2d');
  if (!ctx) return image;
  if (image) {
    const { scale, offset: [dx, dy] } = fit;
    ctx.drawImage(image, dx + TAIL_ACCESSORY_X * (1 - scale), dy + TAIL_ACCESSORY_Y * (1 - scale), size * scale, size * scale);
  } else {
    drawTailPlaceholder(ctx, id, TAIL_ACCESSORY_X, TAIL_ACCESSORY_Y, 1);
  }
  tailSprites.set(id, { image, canvas });
  return canvas;
}

const accessoryBounds = new WeakMap();

function getKittyAccessoryBounds(image) {
  if (accessoryBounds.has(image)) return accessoryBounds.get(image);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  let bounds = null;
  if (width > 0 && height > 0) {
    const ctx = createOffscreenCanvas(width, height)?.getContext('2d');
    if (typeof ctx?.getImageData === 'function') {
      try {
        ctx.drawImage(image, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        let left = width, top = height, right = -1, bottom = -1;
        for (let y = 0, alpha = 3; y < height; y++) {
          for (let x = 0; x < width; x++, alpha += 4) {
            if (data[alpha] === 0) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = y;
          }
        }
        if (right >= left) bounds = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
      } catch {
        // 平台无法读取像素时，继续显示程序占位。
      }
    }
  }
  accessoryBounds.set(image, bounds);
  return bounds;
}

export function drawCroppedKittyAccessory(ctx, image, x, y, size) {
  const bounds = image && getKittyAccessoryBounds(image);
  if (!bounds) return false;
  const scale = size / Math.max(bounds.width, bounds.height);
  const width = bounds.width * scale;
  const height = bounds.height * scale;
  ctx.drawImage(image, bounds.x, bounds.y, bounds.width, bounds.height, x - width / 2, y - height / 2, width, height);
  return true;
}

export function drawTailAccessoryThumb(ctx, id, x, y, size) {
  const image = readTailImage(id, getKittyRigImage);
  if (!drawCroppedKittyAccessory(ctx, image, x, y, size)) drawTailPlaceholder(ctx, id, x, y, size / 78);
}

export function kittyRigImages(skin, hat, accessories = {}, readImage = getKittyRigImage) {
  const images = Object.fromEntries(PARTS.map((part) => [part, readImage(skin, `${part}.png`)]));
  if (images.body && images.head && images.tail && images.arm_front) {
    if (hat && hat !== 'none') images.hat = readImage('accessories', `hat_${hat}.png`);
    const tail = accessories.tail?.equipped;
    if (getKittyAccessory('tail', tail)) {
      images.tail_accessory = tailAccessorySprite(tail, readTailImage(tail, readImage));
    }
    for (const [slot, layer] of Object.entries(ACCESSORY_LAYERS)) {
      const id = accessories[slot]?.equipped;
      if (getKittyAccessory(slot, id)) {
        images[layer] = readImage('accessories', `${slot}_${id}.png`);
      }
    }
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
