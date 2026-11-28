import { AQUARIUM_AFFECTION, AQUARIUM_FISH_NAMES, getSpeciesById } from './catfishData.js';

const TAU = Math.PI * 2;
const NEAR_POINTER = 110;
const FOLLOW_LIMIT = 2;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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

  function emit(type, swimmer, extra = {}) {
    if (events.length >= 128) events.shift();
    events.push({ type, uid: swimmer.uid, x: swimmer.x, y: swimmer.y, ...extra });
  }

  function within(point, inset = 0) {
    const px = Math.min(inset, tank.width / 2);
    const py = Math.min(inset, tank.height / 2);
    return { x: clamp(point.x, tank.x + px, tank.x + tank.width - px),
      y: clamp(point.y, tank.y + py, tank.y + tank.height - py) };
  }

  function randomPoint(radius) {
    return within({ x: tank.x + (0.12 + rng() * 0.76) * tank.width,
      y: tank.y + (0.14 + rng() * 0.69) * tank.height }, radius);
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
    const ids = new Set(list.map((fish) => fish.uid));
    for (const uid of swimmers.keys()) if (!ids.has(uid)) swimmers.delete(uid);
    for (const fish of list) {
      const radius = clamp(12 + (getSpeciesById(fish.speciesId).maxCm - 15) * 0.1, 12, 31);
      let swimmer = swimmers.get(fish.uid);
      if (!swimmer) {
        const at = randomPoint(radius);
        swimmer = {
          uid: fish.uid, ...at, radius, vx: 0, vy: 0, angle: rng() * TAU, turn: 0, facing: 1,
          state: 'wander', mood: 'calm', nextWander: time, goal: at, restUntil: 0, awakeUntil: 0,
          actionUntil: 0, action: null, returnTo: null, returnUntil: 0, partner: null, pairUntil: 0,
          hideUntil: 0, event: null, eventUntil: 0, orbit: rng() * TAU, blinkAt: time + 3 + rng() * 5,
          blinkUntil: 0,
        };
        swimmers.set(fish.uid, swimmer);
      } else if (resized) {
        Object.assign(swimmer, within({ x: tank.x + ((swimmer.x - previous.x) / previous.width) * tank.width,
          y: tank.y + ((swimmer.y - previous.y) / previous.height) * tank.height }, radius));
        swimmer.goal = randomPoint(radius);
        swimmer.nextWander = time + 1;
      }
      swimmer.speciesId = fish.speciesId;
      swimmer.affection = affectionLevel(fish.affection);
      swimmer.name = fish.name;
    }
    if (resized) for (const crumb of food) Object.assign(crumb, within(crumb, 3));
  }

  function nearest(point, range) {
    return [...swimmers.values()].map((fish) => ({ fish, distance: distance(fish, point) }))
      .filter((item) => item.distance <= range).sort((a, b) => a.distance - b.distance).map((item) => item.fish);
  }

  function awake(fish) {
    if (fish.state !== 'sleeping') return false;
    fish.awakeUntil = time + 14;
    fish.state = 'wander';
    emit('woke', fish);
    return true;
  }

  function reactToFastMove(fish, point) {
    if (awake(fish) || (fish.action && time < fish.actionUntil)) return;
    const away = Math.atan2(fish.y - point.y, fish.x - point.x);
    fish.returnTo = { x: fish.x, y: fish.y };
    if (fish.event === 'cuddle') fish.event = null;
    fish.goal = within({ x: fish.x + Math.cos(away) * 88, y: fish.y + Math.sin(away) * 72 }, fish.radius);
    fish.action = 'startled';
    fish.actionUntil = time + 2;
    fish.returnUntil = time + 4;
    emit('startled', fish);
  }

  function pointerDown(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    pointer = { x, y, since: time, movedAt: time, speed: 0, travel: 0, direction: null, rubbing: null, turns: 0, petted: new Set() };
  }

  function pointerMove(x, y) {
    if (!pointer || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const to = { x, y };
    const d = distance(pointer, to);
    if (d < 2) return;
    const speed = d / Math.max(1 / 60, time - pointer.movedAt);
    const dir = Math.atan2(y - pointer.y, x - pointer.x);
    if (speed > 340) {
      for (const fish of swimmers.values()) {
        if (distanceToStroke(fish, pointer, to) <= fish.radius + 8) reactToFastMove(fish, to);
      }
      pointer.rubbing = null;
      pointer.turns = 0;
    } else {
      const fish = nearest(to, 42).find((item) => distance(item, to) <= item.radius + 8);
      if (fish?.uid !== pointer.rubbing) {
        pointer.rubbing = fish?.uid ?? null;
        pointer.turns = 0;
      } else if (fish && pointer.direction !== null && Math.abs(angleDelta(dir, pointer.direction)) > 1.9) {
        pointer.turns += 1;
      }
      if (fish && pointer.turns >= 2 && !pointer.petted.has(fish.uid)) {
        awake(fish);
        pointer.petted.add(fish.uid);
        fish.action = 'petted';
        fish.actionUntil = time + 1.35;
        fish.goal = within(to, fish.radius);
        emit('petted', fish);
      }
    }
    Object.assign(pointer, { x, y, speed, direction: dir, movedAt: time, travel: pointer.travel + d });
  }

  function pointerUp(x = pointer?.x, y = pointer?.y) {
    if (!pointer) return;
    const point = { x, y };
    if (time - pointer.since < 0.22 && pointer.travel + distance(pointer, point) < 9) {
      const hit = nearest(point, 40).find((fish) => distance(fish, point) <= fish.radius + 9);
      if (hit && !awake(hit) && hit.affection < AQUARIUM_AFFECTION.approachLevel) reactToFastMove(hit, point);
      for (const fish of nearest(point, NEAR_POINTER).filter((item) => item.affection >= AQUARIUM_AFFECTION.approachLevel).slice(0, 2)) {
        awake(fish);
        fish.returnTo = within(point, fish.radius);
        fish.returnUntil = time + 2.6;
        if (fish.affection >= AQUARIUM_AFFECTION.bestFriendLevel) fish.event = 'cuddle';
      }
    }
    pointer = null;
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
    const eligible = [...swimmers.values()].filter((fish) => fish.state === 'wander');
    if (decor?.id === 'shell_castle') {
      const small = eligible.filter((fish) => fish.radius <= 17);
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
    const eligible = [...swimmers.values()].filter((fish) => ['wander', 'pair', 'hide'].includes(fish.state));
    if (!eligible.length) return;
    nextEvent = time + 60 + rng() * 60;
    const fish = eligible[Math.floor(rng() * eligible.length)];
    const types = ['bubble_ring', 'chase_tail', 'meow'];
    if (decor?.id === 'lotus') types.push('lotus_shade');
    fish.event = types[Math.floor(rng() * types.length)];
    fish.eventUntil = time + 3.6;
    emit('event', fish, { event: fish.event });
  }

  function orbit(point, fish, radius, speed) {
    return { x: point.x + Math.cos(fish.orbit + time * speed) * radius,
      y: point.y + Math.sin(fish.orbit + time * speed) * radius * 0.65 };
  }

  function chooseMotion(fish, nearby, followers, night) {
    if (time < fish.actionUntil) {
      return { state: fish.action, goal: fish.goal,
        speed: fish.action === 'petted' ? 8 : fish.actionUntil - time > 1.84 ? 0 : 88, mood: fish.action === 'petted' ? 'happy' : 'alarmed' };
    }
    if (food.length) {
      const crumb = food.reduce((a, b) => distance(fish, a) <= distance(fish, b) ? a : b);
      return { state: 'eating', goal: crumb, speed: 54, mood: 'excited', crumb };
    }
    if (pointer && followers.has(fish.uid)) return { state: 'follow', goal: pointer, speed: 59, mood: 'curious' };
    if (pointer && nearby.has(fish.uid) && time - pointer.since >= 0.24 && time - pointer.movedAt > 0.16) {
      return { state: 'curious', goal: orbit(pointer, fish, 28, 1.25), speed: 33, mood: 'curious' };
    }
    if (time < fish.returnUntil && fish.returnTo) {
      return { state: 'curious', goal: orbit(fish.returnTo, fish, 19, 1.05), speed: 34,
        mood: fish.event === 'cuddle' ? 'happy' : 'curious' };
    }
    if (night && time >= fish.awakeUntil) {
      return { state: 'sleeping', goal: { x: fish.x + Math.sin(time * 0.7 + fish.orbit) * 8, y: tank.y + tank.height * 0.84 },
        speed: 14, mood: 'sleepy' };
    }
    if (time < fish.eventUntil) {
      if (fish.event === 'lotus_shade' && decor?.id === 'lotus') {
        return { state: 'event', goal: decor, speed: 36, mood: 'happy' };
      }
      if (fish.event === 'chase_tail') {
        return { state: 'event', goal: orbit(fish.goal, fish, 22, 2.6), speed: 37, mood: 'happy' };
      }
      return { state: 'event', goal: fish, speed: 0, mood: 'happy' };
    }
    if (time < fish.pairUntil && swimmers.has(fish.partner)) {
      return { state: 'pair', goal: orbit(swimmers.get(fish.partner), fish, 35, 1.6), speed: 47, mood: 'happy' };
    }
    if (time < fish.hideUntil && decor?.id === 'shell_castle') {
      return { state: 'hide', goal: decor, speed: 42, mood: 'curious' };
    }
    if (time >= fish.nextWander || (time >= fish.restUntil && distance(fish, fish.goal) < 9)) {
      fish.goal = randomPoint(fish.radius);
      fish.nextWander = time + 2 + rng() * 3;
      if (rng() < 0.22) fish.restUntil = time + 0.35 + rng() * 0.6;
    }
    return { state: 'wander', goal: fish.goal, speed: time < fish.restUntil ? 0 : 58 - fish.radius * 0.96, mood: 'calm' };
  }

  function stepFish(fish, motion, dt) {
    fish.state = motion.state;
    fish.mood = motion.mood;
    const target = within(motion.goal, fish.radius);
    const dist = distance(fish, target);
    const maxTurn = motion.state === 'startled' ? 4.8 : 2.7;
    const wanted = dist > 1 ? angleDelta(Math.atan2(target.y - fish.y, target.x - fish.x), fish.angle) : 0;
    fish.turn += (clamp(wanted * 3, -maxTurn, maxTurn) - fish.turn) * (1 - Math.exp(-dt * 9));
    fish.angle = (fish.angle + fish.turn * dt + TAU) % TAU;
    const speed = Math.min(motion.speed, dist * 2.6);
    const ease = 1 - Math.exp(-dt * 5);
    fish.vx += (Math.cos(fish.angle) * speed - fish.vx) * ease;
    fish.vy += (Math.sin(fish.angle) * speed - fish.vy) * ease;
    const x = fish.x + fish.vx * dt;
    const y = fish.y + fish.vy * dt;
    Object.assign(fish, within({ x, y }, fish.radius));
    if (x !== fish.x) fish.vx = 0;
    if (y !== fish.y) fish.vy = 0;
    if (Math.abs(fish.vx) > 2) fish.facing = fish.vx >= 0 ? 1 : -1;
    if (time >= fish.blinkAt) {
      fish.blinkUntil = time + 0.16;
      fish.blinkAt = time + 3 + rng() * 5;
    }
    if (motion.crumb && distance(fish, motion.crumb) <= fish.radius + 4) {
      food.splice(food.indexOf(motion.crumb), 1);
      emit('ate', fish, { foodId: motion.crumb.id });
    }
  }

  function update(dt, { hourOfDay = new Date(now()).getHours(), activeBonds = [], decor: item = null } = {}) {
    const step = clamp(dt, 0, 0.1);
    if (!step) return;
    time += step;
    const night = hourOfDay >= 22 || hourOfDay < 6;
    const decorId = typeof item === 'string' ? item : item?.id;
    decor = decorId ? { id: decorId, x: item?.x ?? tank.x + tank.width * 0.74, y: item?.y ?? tank.y + tank.height * 0.78 } : null;
    for (let i = food.length - 1; i >= 0; i -= 1) {
      if (food[i].expire <= time) food.splice(i, 1);
      else food[i].y = Math.min(tank.y + tank.height - Math.min(4, tank.height / 2), food[i].y + 25 * step);
    }
    const close = pointer ? nearest(pointer, NEAR_POINTER) : [];
    const follow = pointer && time - pointer.movedAt < 0.2 && pointer.speed >= 12 && pointer.speed <= 270;
    const nearby = new Set(close.map((fish) => fish.uid));
    const followers = new Set(follow ? close.slice(0, FOLLOW_LIMIT).map((fish) => fish.uid) : []);
    if (!night) {
      startSocial(activeBonds);
      startEvent();
    }
    for (const fish of swimmers.values()) stepFish(fish, chooseMotion(fish, nearby, followers, night), step);
  }

  function getFishView(uid) {
    const f = swimmers.get(uid);
    if (!f) return null;
    return { uid, speciesId: f.speciesId, name: f.name, x: f.x, y: f.y, vx: f.vx, vy: f.vy, radius: f.radius,
      facing: f.facing, angle: f.angle, state: f.state, mood: f.mood,
      affectionLevel: f.affection, bestFriend: f.affection >= AQUARIUM_AFFECTION.bestFriendLevel,
      sleeping: f.state === 'sleeping', blink: f.state === 'sleeping' || time < f.blinkUntil,
      hidden: f.state === 'hide' && decor !== null && distance(f, decor) < 19,
      partnerUid: f.state === 'pair' ? f.partner : null,
      event: f.state === 'event' || (f.state === 'curious' && time < f.returnUntil && f.event === 'cuddle') ? f.event : null,
    };
  }

  return {
    sync, update, pointerDown, pointerMove, pointerUp, dropFood, getFishView,
    pointerCancel() { pointer = null; },
    getFishViews: () => [...swimmers.keys()].map(getFishView),
    getFood: () => food.map(({ id, x, y }) => ({ id, x, y })),
    drainEvents: () => events.splice(0),
  };
}
