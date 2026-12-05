import { AQUARIUM_AFFECTION, AQUARIUM_FISH_NAMES, getSizeClass, getSpeciesById } from './catfishData.js?v=e72585b2';

const sleepsAt = (fish, hour) => fish.personality === 'lazy' ? hour >= 21 || hour < 7 : hour >= 22 || hour < 6;

const TAU = Math.PI * 2;
const NEAR_POINTER = 110;
const FOLLOW_LIMIT = 2;
const POINTER_APPROACH_LIMIT = 3;
// 半径与 catfishDraw 的 72px 贴图盒及 GEM-10 的生态缸倍率对齐。
const TANK_SPRITE_RADIUS = 36;
const TANK_SIZE_SCALE = { tiny: 1.04, small: 1.2, medium: 1.36, large: 1.48, huge: 1.6 };
const CONTACT_SPEED = 85;
const CLOSE_PARTNER_STATES = new Set(['pair', 'gaze', 'sleeping']);
const SLOW_TOUCH_SPEED = 270;
const FAST_TOUCH_SPEED = 340;
const TOY_HOLD_SECONDS = 0.35;
const TOY_RANGE = 145;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** GEM-26：生态缸占边绕缸的世界蛇 id 与内缩活动范围计算（纯数据，无 DOM/Canvas 依赖） */
export const JORMUNGANDR_ID = 'jormungandr';

/**
 * 计算生态缸存在世界蛇时的蛇身占边厚度、其他鱼缩小后的活动水域及猫头角落坐标。
 * @param {{ x?: number, y?: number, width?: number, height?: number }} bounds
 */
export function getJormungandrTankLayout(bounds) {
  const x = Number.isFinite(bounds?.x) ? bounds.x : 0;
  const y = Number.isFinite(bounds?.y) ? bounds.y : 0;
  const width = Math.max(1, Number(bounds?.width) || 1);
  const height = Math.max(1, Number(bounds?.height) || 1);
  const minDim = Math.min(width, height);
  // 生态缸蛇身粗细约为猫头的 1/3（430 宽约 20~24px），内缩留出完整蛇身与背鳍空间，避免其他鱼游进蛇身
  const inset = Math.min(clamp(minDim * 0.105, 28, 42), minDim * 0.25);
  const innerBounds = {
    x: x + inset,
    y: y + inset,
    width: Math.max(1, width - inset * 2),
    height: Math.max(1, height - inset * 2),
  };
  const headMarginX = Math.min(18, width * 0.05);
  const headMarginY = Math.min(16, height * 0.045);
  const head = {
    x: x + width - inset - headMarginX,
    y: y + height - inset - headMarginY,
    facing: -1,
    hitRadius: clamp(minDim * 0.1, 26, 38),
  };
  return { inset, innerBounds, head };
}

function isBorderSerpent(fish) {
  return fish?.speciesId === JORMUNGANDR_ID;
}

export function affectionLevel(affection) {
  return AQUARIUM_AFFECTION.thresholds.filter((threshold) => threshold <= (Number(affection) || 0)).length || 1;
}

export function randomFishName(rng = Math.random) {
  return AQUARIUM_FISH_NAMES[Math.floor(clamp(rng(), 0, 1 - Number.EPSILON) * AQUARIUM_FISH_NAMES.length)];
}

export function sanitizeFishName(name) {
  if (typeof name !== 'string') return '';
  return Array.from(name.normalize('NFC').replace(/[\p{White_Space}\p{Cc}\p{Cf}]/gu, '')).slice(0, 6).join('');
}

function angleDelta(target, current) {
  const d = target - current;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

function distanceToStroke(fish, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const t = clamp(((fish.x - from.x) * dx + (fish.y - from.y) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(fish.x - from.x - dx * t, fish.y - from.y - dy * t);
}

/** 以逻辑像素推进。静态资料跟随 sync，行为计时和坐标只保存在当前生态缸实例。 */
export function createAquariumLife({ rng = Math.random, now = Date.now } = {}) {
  let sleepOverride = null;
  const swimmers = new Map();
  const events = [];
  const food = [];
  let foodId = 0;
  let tank = { x: 0, y: 0, width: 1, height: 1 };
  let time = 0;
  let pointer = null;
  let nextSocial = 6 + rng() * 8;
  let nextEvent = 60 + rng() * 60;
  let decor = null;
  let nextActivity = 12 + rng() * 6;
  let activity = null;
  let sleepingPair = null;
  let toyMode = false;
  let jormLayout = null;

  function activeBounds() {
    return jormLayout ? jormLayout.innerBounds : tank;
  }

  function emit(type, swimmer, extra = {}) {
    if (events.length >= 128) events.shift();
    events.push({ type, uid: swimmer.uid, x: swimmer.x, y: swimmer.y, ...extra });
  }

  function within(point, inset = 0) {
    const b = activeBounds();
    const px = Math.min(inset, b.width / 2);
    const py = Math.min(inset, b.height / 2);
    return { x: clamp(point.x, b.x + px, b.x + b.width - px),
      y: clamp(point.y, b.y + py, b.y + b.height - py) };
  }

  function randomPoint(radius) {
    const b = activeBounds();
    return within({ x: b.x + (0.12 + rng() * 0.76) * b.width,
      y: b.y + (0.14 + rng() * 0.69) * b.height }, radius);
  }

  function sync(list, bounds) {
    const previous = tank;
    tank = {
      x: Number.isFinite(bounds?.x) ? bounds.x : 0,
      y: Number.isFinite(bounds?.y) ? bounds.y : 0,
      width: Math.max(1, Number(bounds?.width) || 1),
      height: Math.max(1, Number(bounds?.height) || 1),
    };
    if (!Number.isFinite(tank.width)) tank.width = 1;
    if (!Number.isFinite(tank.height)) tank.height = 1;
    const resized = ['x', 'y', 'width', 'height'].some((key) => previous[key] !== tank[key]);
    const hadJorm = Boolean(jormLayout);
    const hasJorm = list.some((fish) => fish.speciesId === JORMUNGANDR_ID);
    jormLayout = hasJorm ? getJormungandrTankLayout(tank) : null;
    const borderChanged = hadJorm !== hasJorm;
    const ids = new Set(list.map((fish) => fish.uid));
    for (const uid of swimmers.keys()) if (!ids.has(uid)) swimmers.delete(uid);
    let borderSerpentIndex = 0;
    for (const fish of list) {
      const species = getSpeciesById(fish.speciesId);
      const { maxCm } = species;
      const growth = clamp((Number(fish.cm) || maxCm) / Math.max(1, maxCm), 0.92, 1.18);
      const radius = TANK_SPRITE_RADIUS * TANK_SIZE_SCALE[getSizeClass(species)] * growth;
      // 触摸、鱼粮和玩具继续使用原来的交互距离，避免放大立绘改变判定手感。
      const hitRadius = clamp(12 + (maxCm - 15) * 0.1, 12, 31);
      const isBorder = fish.speciesId === JORMUNGANDR_ID;
      let swimmer = swimmers.get(fish.uid);
      if (!swimmer) {
        const at = isBorder && jormLayout
          ? { x: jormLayout.head.x, y: jormLayout.head.y }
          : randomPoint(radius);
        swimmer = {
          uid: fish.uid, ...at, radius, vx: 0, vy: 0, angle: rng() * TAU, turn: 0, facing: isBorder ? -1 : 1,
          state: isBorder ? 'rest' : 'wander', mood: 'calm', nextWander: time, goal: at, restUntil: 0, awakeUntil: 0,
          actionUntil: 0, action: null, returnTo: null, returnUntil: 0, partner: null, pairUntil: 0,
          hideUntil: 0, event: null, eventUntil: 0, orbit: rng() * TAU, blinkAt: time + 3 + rng() * 5,
          blinkUntil: 0, enjoyment: 0, petSpeed: 0, petDirection: null, fastTouchUntil: 0,
          interaction: null, interactionPartner: null, foodRedirectUntil: 0, toyHitAt: 0, toyHitOrigin: null,
          yawnAt: time + 3.5 + rng() * 4.5, yawnUntil: 0, yawn: 0, eatMouthUntil: 0,
        };
        swimmers.set(fish.uid, swimmer);
      } else if (resized && !isBorder) {
        Object.assign(swimmer, within({ x: tank.x + ((swimmer.x - previous.x) / previous.width) * tank.width,
          y: tank.y + ((swimmer.y - previous.y) / previous.height) * tank.height }, radius));
        swimmer.goal = randomPoint(radius);
        swimmer.nextWander = time + 1;
      } else if (borderChanged && !isBorder) {
        Object.assign(swimmer, within(swimmer, radius));
        swimmer.goal = within(swimmer.goal, radius);
      }
      if (isBorder && jormLayout) {
        const altCorner = borderSerpentIndex > 0;
        borderSerpentIndex += 1;
        swimmer.x = altCorner ? tank.x + jormLayout.inset + 26 : jormLayout.head.x;
        swimmer.y = jormLayout.head.y;
        swimmer.vx = 0;
        swimmer.vy = 0;
        swimmer.facing = altCorner ? 1 : jormLayout.head.facing;
        swimmer.radius = radius;
        swimmer.hitRadius = jormLayout.head.hitRadius;
      } else {
        swimmer.radius = radius;
        swimmer.hitRadius = hitRadius;
      }
      swimmer.speciesId = fish.speciesId;
      swimmer.size = Number.isFinite(fish.cm) && fish.cm > 0 ? fish.cm : maxCm;
      swimmer.affection = affectionLevel(fish.affection);
      swimmer.name = fish.name;
      swimmer.personality = fish.personality;
      swimmer.affectionPoints = Number(fish.affection) || 0;
    }
    if (resized || borderChanged) {
      activity = null;
      sleepingPair = null;
      for (const crumb of food) Object.assign(crumb, within(crumb, 3));
    }
  }

  function nearest(point, range, includeBorder = false) {
    return [...swimmers.values()]
      .filter((fish) => includeBorder || !isBorderSerpent(fish))
      .map((fish) => ({ fish, distance: distance(fish, point) }))
      .filter((item) => item.distance <= range).sort((a, b) => a.distance - b.distance).map((item) => item.fish);
  }

  function awake(fish) {
    if (fish.state !== 'sleeping') return false;
    fish.awakeUntil = time + 14;
    fish.state = 'wander';
    emit('woke', fish);
    return true;
  }

  function reactToFastMove(fish, point, swipe = false) {
    if (awake(fish) || (fish.action === 'startled' && time < fish.actionUntil) ||
      (!swipe && fish.action && time < fish.actionUntil)) return;
    const away = Math.atan2(fish.y - point.y, fish.x - point.x);
    fish.returnTo = { x: fish.x, y: fish.y };
    if (fish.event === 'cuddle') fish.event = null;
    const retreat = swipe ? 48 : 88;
    fish.goal = within({ x: fish.x + Math.cos(away) * retreat, y: fish.y + Math.sin(away) * retreat * 0.82 }, fish.radius);
    fish.action = 'startled';
    fish.startledAt = time;
    fish.startledSpeed = swipe ? 56 : 88;
    fish.actionUntil = time + (swipe ? 1 : 2);
    fish.returnUntil = fish.actionUntil + 2;
    emit('startled', fish);
  }

  function pointerDown(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (toyMode) for (const fish of swimmers.values()) fish.toyHitOrigin = null;
    pointer = { x, y, since: time, movedAt: time, speed: 0, travel: 0, toyTravel: 0, direction: null,
      rubbing: null, turns: 0, petted: new Set() };
  }

  function pointerMove(x, y) {
    if (!pointer || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const to = { x, y };
    const d = distance(pointer, to);
    if (d < 2) return;
    const speed = d / Math.max(1 / 60, time - pointer.movedAt);
    const dir = Math.atan2(y - pointer.y, x - pointer.x);
    if (toyMode) {
      if (time - pointer.since >= TOY_HOLD_SECONDS) pointer.toyTravel += d;
      Object.assign(pointer, to);
      return;
    }
    if (speed > FAST_TOUCH_SPEED) {
      for (const fish of swimmers.values()) {
        if (isBorderSerpent(fish)) continue;
        if (distanceToStroke(fish, pointer, to) > fish.hitRadius + 8) continue;
        fish.fastTouchUntil = time + 0.2;
        fish.fastTouchSpeed = speed;
        fish.fastTouchDirection = dir;
        reactToFastMove(fish, to, true);
      }
      pointer.rubbing = null;
      pointer.turns = 0;
    } else if (speed <= SLOW_TOUCH_SPEED) {
      const fish = nearest(to, 48, true).find((item) => distance(item, to) <= item.hitRadius + 8);
      if (fish?.uid !== pointer.rubbing) {
        pointer.rubbing = fish?.uid ?? null;
        pointer.turns = 0;
      } else if (fish && pointer.direction !== null && Math.abs(angleDelta(dir, pointer.direction)) > 1.9) {
        pointer.turns += 1;
      }
      const turnsToRelax = fish?.personality === 'shy' ? 4 : 2;
      if (fish && pointer.turns >= turnsToRelax && !pointer.petted.has(fish.uid)) {
        awake(fish);
        pointer.petted.add(fish.uid);
        fish.action = 'petted';
        fish.actionUntil = time + 1.35;
        if (!isBorderSerpent(fish)) fish.goal = within(to, fish.radius);
        emit('petted', fish, { personality: fish.personality });
      }
    } else {
      pointer.rubbing = null;
      pointer.turns = 0;
    }
    Object.assign(pointer, { x, y, speed, direction: dir, movedAt: time, travel: pointer.travel + d });
  }

  function pointerUp(x = pointer?.x, y = pointer?.y) {
    if (!pointer) return;
    const point = { x, y };
    if (!toyMode && time - pointer.since < 0.22 && pointer.travel + distance(pointer, point) < 9) {
      const hit = nearest(point, 48, true).find((fish) => distance(fish, point) <= fish.hitRadius + 9);
      if (hit && !awake(hit) && !isBorderSerpent(hit) && hit.affection < AQUARIUM_AFFECTION.approachLevel) {
        reactToFastMove(hit, point);
      }
      for (const fish of nearest(point, NEAR_POINTER).filter((item) => item.affection >= AQUARIUM_AFFECTION.approachLevel).slice(0, 2)) {
        awake(fish);
        fish.returnTo = within(point, fish.radius);
        fish.returnUntil = time + 2.6;
        if (fish.affection >= AQUARIUM_AFFECTION.bestFriendLevel) fish.event = 'cuddle';
      }
    }
    pointer = null;
  }

  function setToyMode(enabled) {
    const next = Boolean(enabled);
    if (next === toyMode) return;
    toyMode = next;
    pointer = null;
  }

  function getToyView() {
    return toyMode && pointer && pointer.toyTravel >= 6
      ? within(pointer) : null;
  }

  function dropFood(x, y, count = 1) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
    const created = [];
    const amount = Math.min(20 - food.length, Math.floor(clamp(count, 0, 20)));
    for (let i = 0; i < amount; i += 1) {
      const crumb = { id: ++foodId, ...within({ x: x + (i ? (rng() - 0.5) * 56 : 0), y }, 4), expire: time + 14 };
      food.push(crumb);
      created.push(crumb.id);
    }
    return created;
  }

  function startSocial(activeBonds) {
    if (time < nextSocial) return;
    nextSocial = time + 10 + rng() * 10;
    const eligible = [...swimmers.values()].filter((fish) => !isBorderSerpent(fish) && fish.state === 'wander');
    if (decor?.id === 'shell_castle') {
      const small = eligible.filter((fish) => fish.hitRadius <= 17);
      if (small.length) small[Math.floor(rng() * small.length)].hideUntil = time + 8;
    }
    for (const bond of activeBonds) {
      const pair = bond.requiredIds.map((id) => eligible.find((fish) => fish.speciesId === id && fish.hideUntil <= time));
      const [a, b] = pair;
      if (!a || !b || pair.some((fish) => !fish)) continue;
      a.partner = b.uid;
      b.partner = a.uid;
      a.pairUntil = b.pairUntil = time + 6;
      break;
    }
  }

  function startEvent() {
    if (time < nextEvent) return;
    const eligible = [...swimmers.values()].filter((fish) => !isBorderSerpent(fish) && ['wander', 'pair', 'hide'].includes(fish.state));
    if (!eligible.length) return;
    nextEvent = time + 60 + rng() * 60;
    const fish = eligible[Math.floor(rng() * eligible.length)];
    const types = ['bubble_ring', 'chase_tail', 'meow'];
    fish.event = types[Math.floor(rng() * types.length)];
    fish.eventUntil = time + 3.6;
    emit('event', fish, { event: fish.event });
  }

  function startActivity() {
    if (activity || time < nextActivity) return;
    nextActivity = time + 16 + rng() * 12;
    const eligible = [...swimmers.values()].filter((fish) => !isBorderSerpent(fish) && fish.state === 'wander' &&
      fish.pairUntil <= time && fish.hideUntil <= time && fish.eventUntil <= time);
    const choices = [];
    if (eligible.length >= 2) {
      const bySize = [...eligible].sort((a, b) => a.size - b.size);
      const small = bySize[0];
      const leader = bySize[bySize.length - 1];
      if (small.size * 1.45 <= leader.size && distance(small, leader) < 190) {
        choices.push({ kind: 'trail', a: small.uid, b: leader.uid, until: time + 6.5 });
      }
      const [left, right] = [...eligible].sort((a, b) => a.x - b.x);
      const meanX = (left.x + right.x) * 0.5;
      const x = tank.x + tank.width * (meanX < tank.x + tank.width / 2 ? 0.26 : 0.74);
      const y = clamp((left.y + right.y) * 0.5, tank.y + tank.height * 0.35, tank.y + tank.height * 0.72);
      choices.push({ kind: 'gaze', a: left.uid, b: right.uid, until: time + 12,
        spots: pairSpots(left, right, { x, y }, 0.69), met: false });
    }
    if (eligible.length && (decor?.id === 'lotus' || decor?.id === 'paper_lantern')) {
      const visitor = eligible.reduce((a, b) => distance(a, decor) <= distance(b, decor) ? a : b);
      choices.push({ kind: decor.id === 'lotus' ? 'lotus_shade' : 'lantern_orbit',
        a: visitor.uid, decorId: decor.id, until: time + 12, met: false });
    }
    if (!choices.length) return;
    activity = choices[Math.floor(clamp(rng(), 0, 1 - Number.EPSILON) * choices.length)];
    if (activity.kind === 'trail' || activity.kind === 'lantern_orbit') emit('interaction', swimmers.get(activity.a), {
      interaction: activity.kind, partnerUid: activity.b ?? null,
    });
  }

  function pairSpots(left, right, center, spacing) {
    const offset = (left.radius + right.radius) * spacing;
    return new Map([
      [left.uid, { ...within({ x: center.x - offset, y: center.y }, left.radius), partnerUid: right.uid }],
      [right.uid, { ...within({ x: center.x + offset, y: center.y }, right.radius), partnerUid: left.uid }],
    ]);
  }

  function updateSleepingPair(night) {
    if (!night) {
      sleepingPair = null;
      return;
    }
    const canSleepTogether = (fish) => fish && !isBorderSerpent(fish) && fish.affection >= AQUARIUM_AFFECTION.approachLevel && time >= fish.awakeUntil;
    if (sleepingPair && [sleepingPair.a, sleepingPair.b].every((uid) => canSleepTogether(swimmers.get(uid)))) return;
    sleepingPair = null;
    const eligible = [...swimmers.values()].filter(canSleepTogether);
    const first = eligible.shift();
    if (!first || !eligible.length) return;
    const second = eligible.reduce((a, b) => distance(first, a) <= distance(first, b) ? a : b);
    const [left, right] = first.x <= second.x ? [first, second] : [second, first];
    // 结伴的鱼在底部浅一层打盹，给它们留出靠拢的水域。
    const anchor = within({ x: (left.x + right.x) * 0.5, y: tank.y + tank.height * 0.68 },
      (left.radius + right.radius) * 1.25);
    sleepingPair = { kind: 'sleep_together', a: left.uid, b: right.uid, met: false,
      spots: pairSpots(left, right, anchor, 0.47) };
  }

  function activityMotion(fish) {
    if (!activity || (fish.uid !== activity.a && fish.uid !== activity.b)) return null;
    const kind = activity.kind;
    if (kind === 'trail') {
      if (fish.uid !== activity.a) return null;
      const leader = swimmers.get(activity.b);
      const gap = fish.radius + leader.radius + 10;
      return { state: kind, goal: { x: leader.x - Math.cos(leader.angle) * gap, y: leader.y - Math.sin(leader.angle) * gap },
        speed: 48, mood: 'curious', interaction: kind, partnerUid: leader.uid };
    }
    if (kind === 'gaze') {
      const spot = activity.spots.get(fish.uid);
      const partner = swimmers.get(spot.partnerUid);
      return { state: kind, goal: spot, lookAt: partner, speed: 42, mood: 'curious',
        interaction: activity.met ? kind : null, partnerUid: partner.uid };
    }
    if (kind === 'lotus_shade') {
      const goal = { x: decor.x, y: decor.y + fish.radius + 12 };
      const arrived = distance(fish, within(goal, fish.radius)) < 13;
      if (arrived && !activity.met) {
        activity.met = true;
        activity.until = time + 3.6;
        emit('interaction', fish, { interaction: kind, partnerUid: null });
      }
      return { state: kind, goal, speed: 39, mood: 'calm', interaction: arrived ? kind : null };
    }
    const b = activeBounds();
    const center = within(decor, fish.radius);
    const rx = Math.min(42, center.x - b.x - fish.radius, b.x + b.width - center.x - fish.radius);
    const ry = Math.min(31, center.y - b.y - fish.radius, b.y + b.height - center.y - fish.radius);
    const theta = fish.orbit + time * 0.95;
    return { state: kind, goal: { x: center.x + Math.cos(theta) * Math.max(0, rx),
      y: center.y + Math.sin(theta) * Math.max(0, ry) }, speed: 47, mood: 'curious', interaction: kind };
  }

  function observePair(pair, expectedState) {
    if (!pair || pair.met) return;
    const a = swimmers.get(pair.a);
    const b = swimmers.get(pair.b);
    if (a?.state !== expectedState || b?.state !== expectedState ||
      distance(a, pair.spots.get(a.uid)) > 10 || distance(b, pair.spots.get(b.uid)) > 10) return;
    pair.met = true;
    if (expectedState === 'gaze') pair.until = time + 2.8;
    emit('interaction', a, { interaction: pair.kind, partnerUid: b.uid });
  }

  function updateTouch(fish, dt) {
    const slow = !toyMode && pointer?.rubbing === fish.uid && time - pointer.movedAt < 0.24 &&
      !(fish.action === 'startled' && time < fish.actionUntil);
    const fast = !toyMode && time < fish.fastTouchUntil;
    fish.touch = fast ? 'fast' : slow ? 'slow' : null;
    const speed = fast ? fish.fastTouchSpeed : slow ? pointer.speed : 0;
    fish.petSpeed += (speed - fish.petSpeed) * (1 - Math.exp(-dt * 11));
    if (fish.petSpeed < 0.1) fish.petSpeed = 0;
    if (fish.touch) fish.petDirection = fast ? fish.fastTouchDirection : pointer.direction;
    else if (!fish.petSpeed) fish.petDirection = null;
    const target = slow ? 1 : 0;
    fish.enjoyment += (target - fish.enjoyment) * (1 - Math.exp(-dt * (slow ? 2 : 2.7)));
  }

  function resolveFood(crumb, contenders) {
    let winner = null;
    let bestDistance = Infinity;
    for (const fish of contenders) {
      const gap = distance(fish, crumb);
      const priority = gap - (fish.personality === 'greedy' ? 10 : 0);
      if (gap <= fish.hitRadius + 4 && priority < bestDistance) {
        winner = fish;
        bestDistance = priority;
      }
    }
    if (!winner) return;
    food.splice(food.indexOf(crumb), 1);
    emit('ate', winner, { foodId: crumb.id });
    const losers = contenders.filter((fish) => fish !== winner);
    if (!losers.length) return;
    for (const fish of losers) {
      fish.foodRedirectUntil = time + 0.75;
      fish.interaction = 'food_redirect';
      fish.goal = randomPoint(fish.radius);
    }
    emit('food_contest', winner, { foodId: crumb.id, loserUids: losers.map((fish) => fish.uid) });
  }

  function tryHitToy(fish, toy) {
    if (fish.state !== 'toy_chase' || distance(fish, toy) > fish.hitRadius + 4 || time < fish.toyHitAt ||
      (fish.toyHitOrigin && distance(fish.toyHitOrigin, toy) < 36)) return;
    fish.toyHitAt = time + 1.1;
    fish.toyHitOrigin = toy;
    emit('toy_hit', fish, { toyX: toy.x, toyY: toy.y });
  }

  function orbit(point, fish, radius, speed) {
    return { x: point.x + Math.cos(fish.orbit + time * speed) * radius,
      y: point.y + Math.sin(fish.orbit + time * speed) * radius * 0.65 };
  }

  function chooseMotion(fish, nearby, followers, night, toy, chasers) {
    if (time < fish.actionUntil) {
      const petting = fish.action === 'petted';
      return { state: fish.action, goal: petting && fish.touch === 'slow' ? pointer : fish.goal,
        speed: petting ? 8 : time - fish.startledAt < 0.12 ? 0 : fish.startledSpeed, mood: petting ? 'happy' : 'alarmed' };
    }
    if (food.length) {
      const crumb = food.reduce((a, b) => distance(fish, a) <= distance(fish, b) ? a : b);
      const redirecting = time < fish.foodRedirectUntil;
      return { state: 'eating', goal: crumb, speed: fish.personality === 'greedy' ? 76 : 54, mood: 'excited', crumb,
        interaction: redirecting ? 'food_redirect' : null };
    }
    if (time < fish.foodRedirectUntil) {
      return { state: 'wander', goal: fish.goal, speed: 27, mood: 'curious', interaction: 'food_redirect' };
    }
    if (toy && chasers.has(fish.uid)) {
      awake(fish);
      const close = distance(toy, fish) <= fish.hitRadius + 28;
      return { state: 'toy_chase', goal: toy, speed: (close ? 84 : 63) * (fish.personality === 'playful' ? 1.3 : 1), mood: 'excited',
        interaction: close ? 'toy_pounce' : 'toy_chase' };
    }
    if (!toyMode && pointer && fish.personality === 'shy' && distance(fish, pointer) < NEAR_POINTER) {
      const held = time - pointer.since;
      if (held < 0.85) {
        const angle = Math.atan2(fish.y - pointer.y, fish.x - pointer.x);
        const goal = { x: fish.x + Math.cos(angle) * 48, y: fish.y + Math.sin(angle) * 42 };
        return { state: 'shy_retreat', goal, speed: 47, mood: 'alarmed' };
      }
      if (nearby.has(fish.uid)) {
        return { state: 'curious', goal: orbit(pointer, fish, 44, 0.8), speed: 21, mood: 'curious' };
      }
    }
    if (pointer && followers.has(fish.uid)) return { state: 'follow', goal: pointer, speed: 59, mood: 'curious' };
    if (!toyMode && pointer && nearby.has(fish.uid) && time - pointer.since >= (fish.personality === 'curious' ? 0.08 : 0.24) && time - pointer.movedAt > (fish.personality === 'curious' ? 0.06 : 0.16)) {
      return { state: 'curious', goal: orbit(pointer, fish, 28, 1.25), speed: fish.personality === 'curious' ? 49 : 33, mood: 'curious' };
    }
    if (time < fish.returnUntil && fish.returnTo) {
      return { state: 'curious', goal: orbit(fish.returnTo, fish, 19, 1.05), speed: 34,
        mood: fish.event === 'cuddle' ? 'happy' : 'curious' };
    }
    if (night && time >= fish.awakeUntil) {
      const spot = sleepingPair?.spots.get(fish.uid);
      const partner = spot && swimmers.get(spot.partnerUid);
      if (partner && time >= partner.awakeUntil) {
        return { state: 'sleeping', goal: spot, speed: 24, mood: 'sleepy',
          interaction: 'sleep_together', partnerUid: partner.uid };
      }
      return { state: 'sleeping', goal: { x: fish.x + Math.sin(time * 0.7 + fish.orbit) * 8, y: activeBounds().y + activeBounds().height * 0.84 },
        speed: 14, mood: 'sleepy' };
    }
    const ambient = !night && activityMotion(fish);
    if (ambient) return ambient;
    if (time < fish.eventUntil) {
      if (fish.event === 'chase_tail') {
        return { state: 'event', goal: orbit(fish.goal, fish, 22, 2.6), speed: 37, mood: 'happy' };
      }
      return { state: 'event', goal: fish, speed: 0, mood: 'happy' };
    }
    if (time < fish.pairUntil && swimmers.has(fish.partner)) {
      const partner = swimmers.get(fish.partner);
      return { state: 'pair', goal: orbit(partner, fish, Math.max(35, (fish.radius + partner.radius) * 0.85), 1.6),
        speed: 47, mood: 'happy', partnerUid: partner.uid };
    }
    if (time < fish.hideUntil && decor?.id === 'shell_castle') {
      return { state: 'hide', goal: decor, speed: 42, mood: 'curious' };
    }
    const cycle = (time + fish.orbit) % 13;
    if (fish.personality === 'playful' && cycle >= 10) {
      return { state: 'event', goal: orbit(fish.goal, fish, 24, 3.2), speed: 56, mood: 'happy', event: 'chase_tail' };
    }
    if (fish.personality === 'curious' && cycle >= 9) {
      const b = activeBounds();
      const edge = fish.uid.length % 2 ? b.x : b.x + b.width;
      return { state: 'curious', goal: within({ x: edge, y: fish.goal.y }, fish.radius),
        lookAt: { x: edge, y: fish.y }, speed: 38, mood: 'curious' };
    }
    if (fish.personality === 'clingy') {
      const leader = [...swimmers.values()].reduce((best, other) =>
        other !== fish && !isBorderSerpent(other) && other.affectionPoints >= 30 && other.affectionPoints > (best?.affectionPoints ?? -1)
          ? other : best, null);
      if (leader) {
        const gap = fish.radius + leader.radius + 10;
        const goal = { x: leader.x - Math.cos(leader.angle) * gap, y: leader.y - Math.sin(leader.angle) * gap };
        return { state: 'trail', goal, speed: 42, mood: 'happy', interaction: 'trail', partnerUid: leader.uid };
      }
    }
    if (fish.personality === 'lazy' && cycle >= 7) {
      return { state: 'wander', goal: { x: fish.goal.x, y: activeBounds().y + activeBounds().height * 0.88 }, speed: 18, mood: 'sleepy' };
    }
    if (time >= fish.nextWander || (time >= fish.restUntil && distance(fish, fish.goal) < 9)) {
      fish.goal = randomPoint(fish.radius);
      fish.nextWander = time + 2 + rng() * 3;
      if (rng() < 0.22) fish.restUntil = time + 0.35 + rng() * 0.6;
    }
    return { state: 'wander', goal: fish.goal, speed: time < fish.restUntil ? 0 : (58 - fish.hitRadius * 0.96) * (fish.personality === 'lazy' ? 0.66 : 1), mood: 'calm' };
  }

  function separationPairs(plans) {
    const pairs = [];
    for (let i = 0; i < plans.length; i++) {
      const a = plans[i];
      for (let j = i + 1; j < plans.length; j++) {
        const b = plans[j];
        const closePartners = CLOSE_PARTNER_STATES.has(a.motion.state) && a.motion.state === b.motion.state &&
          a.motion.partnerUid === b.fish.uid && b.motion.partnerUid === a.fish.uid;
        const combinedRadius = a.fish.radius + b.fish.radius;
        // 重合时用稳定的成对方向打破对称，不消耗随机数也不偏向同一侧。
        const fallback = (i * plans.length + j) * 2.39996323;
        const pair = { a, b, fallback, contact: combinedRadius * (closePartners ? 0.55 : 0.77) };
        pairs.push(pair);
        const dx = a.fish.x - b.fish.x;
        const dy = a.fish.y - b.fish.y;
        const gap = Math.hypot(dx, dy);
        const range = combinedRadius * (closePartners ? 0.72 : 1);
        if (gap >= range) continue;
        const strength = 118 * (1 - gap / range);
        const x = (gap > 0.001 ? dx / gap : Math.cos(fallback)) * strength;
        const y = (gap > 0.001 ? dy / gap : Math.sin(fallback)) * strength;
        a.steerX += x;
        a.steerY += y;
        b.steerX -= x;
        b.steerY -= y;
      }
    }
    return pairs;
  }

  function resolveContacts(pairs) {
    // 极近距离用少量侧向位移抵消惯性穿插，位移有每帧预算，朝向仍由 stepFish 缓动。
    for (let pass = 0; pass < 3; pass++) {
      for (const { a, b, fallback, contact } of pairs) {
        const dx = a.fish.x - b.fish.x;
        const dy = a.fish.y - b.fish.y;
        const gap = Math.hypot(dx, dy);
        if (gap >= contact) continue;
        const ux = gap > 0.001 ? dx / gap : Math.cos(fallback);
        const uy = gap > 0.001 ? dy / gap : Math.sin(fallback);
        for (const [plan, direction] of [[a, 1], [b, -1]]) {
          const fish = plan.fish;
          const shift = Math.min((contact - gap) * 0.52, plan.contactBudget);
          if (shift <= 0) continue;
          const next = within({ x: fish.x + direction * ux * shift, y: fish.y + direction * uy * shift }, fish.radius);
          plan.contactBudget -= distance(fish, next);
          Object.assign(fish, next);
        }
      }
    }
  }

  function stepFish({ fish, motion, steerX, steerY }, dt) {
    fish.state = motion.state;
    fish.mood = motion.mood;
    fish.interaction = motion.interaction ?? null;
    fish.interactionPartner = motion.partnerUid ?? null;
    const target = within(motion.goal, fish.radius);
    const dist = distance(fish, target);
    const maxTurn = motion.state === 'startled' ? 4.8 : 2.7;
    const glance = !motion.lookAt && dist < 8 && motion.glanceAt;
    const heading = dist < 8 && motion.lookAt ? motion.lookAt : glance || target;
    const goalAngle = dist > 1 || motion.lookAt || glance
      ? Math.atan2(heading.y - fish.y, heading.x - fish.x) : fish.angle;
    const goalSpeed = motion.lookAt && dist < 5 ? 0 : Math.min(motion.speed, dist * 2.6);
    const separating = Math.abs(steerX) + Math.abs(steerY) > 0.001;
    const vx = Math.cos(goalAngle) * goalSpeed + steerX;
    const vy = Math.sin(goalAngle) * goalSpeed + steerY;
    const wanted = angleDelta(separating ? Math.atan2(vy, vx) : goalAngle, fish.angle);
    fish.turn += (clamp(wanted * 3, -maxTurn, maxTurn) - fish.turn) * (1 - Math.exp(-dt * 9));
    fish.angle = (fish.angle + fish.turn * dt + TAU) % TAU;
    const speed = separating
      ? Math.min(65, Math.hypot(vx, vy)) * Math.max(0.15, Math.cos(wanted)) : goalSpeed;
    const ease = 1 - Math.exp(-dt * 5);
    fish.vx += (Math.cos(fish.angle) * speed - fish.vx) * ease;
    fish.vy += (Math.sin(fish.angle) * speed - fish.vy) * ease;
    const x = fish.x + fish.vx * dt;
    const y = fish.y + fish.vy * dt;
    Object.assign(fish, within({ x, y }, fish.radius));
    if (x !== fish.x) fish.vx = 0;
    if (y !== fish.y) fish.vy = 0;
    if ((motion.lookAt || glance) && dist < 8 && !separating) {
      const horizontal = Math.cos(fish.angle);
      if (Math.abs(horizontal) > 0.25) fish.facing = horizontal >= 0 ? 1 : -1;
    } else if (Math.abs(fish.vx) > 2) fish.facing = fish.vx >= 0 ? 1 : -1;
    if (time >= fish.blinkAt) {
      fish.blinkUntil = time + 0.16;
      fish.blinkAt = time + 3 + rng() * 5;
    }
  }

  function stepBorderSerpent(fish, dt, isNight, hasNormalSwimmers) {
    updateTouch(fish, dt);
    fish.vx = 0;
    fish.vy = 0;
    fish.interaction = null;
    fish.interactionPartner = null;

    if (time >= fish.blinkAt) {
      fish.blinkUntil = time + 0.18;
      fish.blinkAt = time + 3.4 + rng() * 4.8;
    }

    const petting = time < fish.actionUntil && fish.action === 'petted';
    const hasFood = food.length > 0;
    if (hasFood) {
      fish.eatMouthUntil = Math.max(fish.eatMouthUntil || 0, time + 0.45);
      // 鱼粮落到猫头附近，或缸里只有世界蛇且鱼粮沉到底部时吃掉一颗并发出 ate 事件
      for (let i = food.length - 1; i >= 0; i -= 1) {
        const crumb = food[i];
        const nearHead = distance(fish, crumb) <= fish.hitRadius + 24;
        const soloCatch = !hasNormalSwimmers && crumb.expire - time <= 11.5;
        if (nearHead || soloCatch) {
          food.splice(i, 1);
          fish.eatMouthUntil = time + 0.85;
          emit('ate', fish, { foodId: crumb.id });
          break;
        }
      }
    }

    const eating = hasFood || time < (fish.eatMouthUntil || 0);
    if (petting) {
      fish.state = 'petted';
      fish.mood = 'happy';
      fish.yawn = 0;
      fish.yawnUntil = 0;
    } else if (eating) {
      fish.state = 'eating';
      fish.mood = 'excited';
      fish.yawn = 0;
      fish.yawnUntil = 0;
    } else if (isNight && time >= fish.awakeUntil) {
      fish.state = 'sleeping';
      fish.mood = 'sleepy';
      fish.yawn = 0;
      fish.yawnUntil = 0;
    } else {
      fish.state = 'rest';
      fish.mood = 'calm';
      // 慢慢打哈欠（约每 7~11 秒打一次 2.4 秒的舒缓哈欠）
      if (time >= (fish.yawnAt || 0) && time >= (fish.yawnUntil || 0)) {
        fish.yawnUntil = time + 2.4;
        fish.yawnAt = fish.yawnUntil + 7 + rng() * 4;
      }
      if (time < (fish.yawnUntil || 0)) {
        const p = clamp(1 - (fish.yawnUntil - time) / 2.4, 0, 1);
        fish.yawn = Math.sin(p * Math.PI);
      } else {
        fish.yawn = 0;
      }
    }
  }

  function update(dt, { hourOfDay = new Date(now()).getHours(), activeBonds = [], decor: item = null } = {}) {
    const step = clamp(dt, 0, 0.1);
    if (!step) return;
    time += step;
    const night = hourOfDay >= 22 || hourOfDay < 6;
    const b = activeBounds();
    const decorId = typeof item === 'string' ? item : item?.id;
    decor = decorId ? { id: decorId, x: item?.x ?? b.x + b.width * 0.74, y: item?.y ?? b.y + b.height * 0.78 } : null;
    for (let i = food.length - 1; i >= 0; i -= 1) {
      if (food[i].expire <= time) food.splice(i, 1);
      else food[i].y = Math.min(b.y + b.height - Math.min(4, b.height / 2), food[i].y + 25 * step);
    }
    const close = pointer && !toyMode ? nearest(pointer, NEAR_POINTER) : [];
    const follow = pointer && time - pointer.movedAt < 0.2 && pointer.speed >= 12 && pointer.speed <= SLOW_TOUCH_SPEED;
    // 小幅移动手指时，已围过来的鱼有一点优先权，减少进出状态的抖动。
    const approachDistance = (fish) => distance(fish, pointer) - (pointer.approached?.has(fish.uid) ? 12 : 0);
    const priorityDistance = (fish) => approachDistance(fish) - (fish.personality === 'curious' ? 24 : 0);
    if (close.length > POINTER_APPROACH_LIMIT || close.some((fish) => fish.personality === 'curious')) {
      close.sort((a, b) => priorityDistance(a) - priorityDistance(b));
    }
    const approached = close.slice(0, POINTER_APPROACH_LIMIT);
    const nearby = new Set(approached.map((fish) => fish.uid));
    if (pointer && !toyMode) pointer.approached = nearby;
    const glance = pointer && time - pointer.since < 0.7
      ? new Set(close.slice(POINTER_APPROACH_LIMIT).map((fish) => fish.uid)) : null;
    const followers = new Set(follow ? approached.slice(0, FOLLOW_LIMIT).map((fish) => fish.uid) : []);
    const toy = getToyView();
    const chasers = new Set(toy ? nearest(toy, TOY_RANGE)
      .sort((a, b) => Number(b.personality === 'playful') - Number(a.personality === 'playful') ||
        Number(b.state === 'toy_chase') - Number(a.state === 'toy_chase'))
      .slice(0, FOLLOW_LIMIT).map((fish) => fish.uid) : []);
    if (activity && (night || activity.until <= time || !swimmers.has(activity.a) ||
      (activity.b && !swimmers.has(activity.b)) || (activity.decorId && activity.decorId !== decor?.id))) activity = null;
    if (!night) {
      startSocial(activeBonds);
      startEvent();
      if (!pointer && !food.length) startActivity();
    }
    updateSleepingPair(night);

    // 所有鱼先选目标再移动，同一颗饵在本帧只结算一次。世界蛇沿四边盘绕，不参与普通鱼游动与碰撞。
    const contenders = new Map();
    const motions = [];
    const borderSerpents = [];
    for (const fish of swimmers.values()) {
      if (isBorderSerpent(fish)) {
        borderSerpents.push(fish);
        continue;
      }
      updateTouch(fish, step);
      const motion = chooseMotion(fish, nearby, followers, sleepOverride ?? sleepsAt(fish, hourOfDay), toy, chasers);
      fish.personalityEvent = motion.event;
      if (motion.state === 'wander' && glance?.has(fish.uid)) motion.glanceAt = pointer;
      motions.push({ fish, motion, steerX: 0, steerY: 0, contactBudget: CONTACT_SPEED * step });
      if (motion.crumb) {
        if (!contenders.has(motion.crumb)) contenders.set(motion.crumb, []);
        contenders.get(motion.crumb).push(fish);
      }
    }
    const pairs = separationPairs(motions);
    for (const plan of motions) stepFish(plan, step);
    resolveContacts(pairs);
    if (toy) for (const { fish } of motions) tryHitToy(fish, toy);
    for (const [crumb, group] of contenders) resolveFood(crumb, group);
    for (const serpent of borderSerpents) {
      stepBorderSerpent(serpent, step, sleepOverride ?? sleepsAt(serpent, hourOfDay), motions.length > 0);
    }
    if (activity?.kind === 'gaze') observePair(activity, 'gaze');
    observePair(sleepingPair, 'sleeping');
  }

  function getFishView(uid) {
    const f = swimmers.get(uid);
    if (!f) return null;
    const base = { uid, speciesId: f.speciesId, name: f.name, x: f.x, y: f.y, vx: f.vx, vy: f.vy, radius: f.radius,
      facing: f.facing, angle: f.angle, state: f.state, mood: f.mood,
      affectionLevel: f.affection, bestFriend: f.affection >= AQUARIUM_AFFECTION.bestFriendLevel,
      sleeping: f.state === 'sleeping', blink: f.state === 'sleeping' || time < f.blinkUntil,
      hidden: f.state === 'hide' && decor !== null && distance(f, decor) < 19,
      partnerUid: f.interactionPartner ?? (f.state === 'pair' ? f.partner : null),
      interaction: f.interaction, enjoyment: f.enjoyment, touch: f.touch ?? null,
      petSpeed: f.petSpeed, petDirection: f.petDirection,
      event: f.interaction === 'lotus_shade' ? f.interaction
        : f.personalityEvent || (f.state === 'event' || (f.state === 'curious' && time < f.returnUntil && f.event === 'cuddle') ? f.event : null),
      personality: f.personality,
    };
    if (isBorderSerpent(f)) {
      return { ...base, borderSerpent: true, yawn: f.yawn || 0, tankInset: jormLayout ? jormLayout.inset : 0 };
    }
    return base;
  }

  return {
    setSleepOverride(value) {
      sleepOverride = typeof value === 'boolean' ? value : null;
      for (const fish of swimmers.values()) fish.awakeUntil = 0;
    },
    sync, update, pointerDown, pointerMove, pointerUp, dropFood, getFishView, setToyMode, getToyView,
    getSwimBounds: () => ({ ...activeBounds() }),
    isToyMode: () => toyMode,
    pointerCancel() { pointer = null; },
    getFishViews: () => [...swimmers.keys()].map(getFishView),
    getFood: () => food.map(({ id, x, y }) => ({ id, x, y })),
    drainEvents: () => events.splice(0),
  };
}
