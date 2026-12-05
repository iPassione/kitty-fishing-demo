import { FISHING_NOTES } from './catfishData.js?v=e72585b2';

const EVENTS = {
  school: { duration: 90, message: '鱼群经过，等鱼的时间减半！' },
  rainbow: { duration: 180, message: '雨停了，彩虹下更容易遇见稀有喵鱼。' },
  bottle: { duration: 20, message: '水面漂来一个瓶子，点一下捞起来。' },
  meteor: { duration: 4, message: '流星划过了，快许个愿！' },
};

export function createFishingEvents({ rng = Math.random, announce = () => {}, onEvent = () => {} } = {}) {
  let active = null;
  let day = '';
  let bottles = 0;
  let lastWeather = null;
  let starrySeconds = 0;
  let wish = false;
  let noteSeconds = 0;
  let foundNote = null;
  let noteDeck = [];
  let lastNote = null;

  function begin(id) {
    active = { id, elapsed: 0, duration: EVENTS[id].duration };
    announce(EVENTS[id].message);
    onEvent(id);
  }

  function update(dt, { online, weather, date }) {
    if (!online) {
      lastWeather = null;
      starrySeconds = 0;
      return;
    }
    if (date !== day) {
      day = date;
      bottles = 0;
    }
    if (active) {
      active.elapsed += dt;
      if (active.elapsed >= active.duration) active = null;
    }
    if (foundNote) {
      noteSeconds -= dt;
      if (noteSeconds <= 0) foundNote = null;
    }
    // The normal cycle clears at sunset. Explicit sunny transitions count too.
    if (!active && lastWeather === 'rainy' && (weather === 'sunny' || weather === 'sunset') && rng() < 0.60) {
      begin('rainbow');
    }
    lastWeather = weather;
    if (weather !== 'starry') {
      starrySeconds = 0;
      return;
    }
    starrySeconds += dt;
    if (starrySeconds >= 60) {
      starrySeconds %= 60;
      if (!active && rng() < 0.15) begin('meteor');
    }
  }

  function finishCast() {
    if (active) return;
    // A single draw gives both events their advertised unconditional odds.
    const roll = rng();
    if (roll < 0.04) begin('school');
    else if (roll < 0.07 && bottles < 3) {
      bottles += 1;
      begin('bottle');
    }
  }

  function drawNote() {
    if (!noteDeck.length) noteDeck = [...FISHING_NOTES];
    let index = Math.floor(rng() * noteDeck.length);
    if (noteDeck[index] === lastNote && noteDeck.length > 1) index = (index + 1) % noteDeck.length;
    [lastNote] = noteDeck.splice(index, 1);
    return lastNote;
  }

  function interact(id) {
    if (active?.id !== id) return null;
    if (id === 'meteor') {
      if (wish) return null;
      active = null;
      wish = true;
      announce('愿望寄给星星啦，下一竿必遇稀有喵鱼。');
      onEvent('wish');
      return { id };
    }
    if (id !== 'bottle') return null;
    active = null;
    const reward = rng() < 0.5
      ? { shells: 50 + Math.floor(rng() * 251), food: 0 }
      : { shells: 0, food: 1 + Math.floor(rng() * 2) };
    foundNote = { ...reward, text: drawNote() };
    noteSeconds = 7;
    onEvent('bottle_collected');
    return { id, ...reward };
  }

  return {
    update,
    finishCast,
    forceEvent(id) {
      if (!Object.prototype.hasOwnProperty.call(EVENTS, id)) return false;
      begin(id);
      return true;
    },
    interact,
    getActive: () => active,
    getNote: () => foundNote,
    waitMult: () => active?.id === 'school' ? 0.5 : 1,
    rareBonus: () => active?.id === 'rainbow' ? 0.08 : 0,
    takeWish() {
      const pending = wish;
      wish = false;
      return pending;
    },
  };
}

export function eventFade(event) {
  return Math.min(1, event.elapsed / 0.65, (event.duration - event.elapsed) / (event.id === 'meteor' ? 0.7 : 2));
}
