import { dayKey } from './quests.js?v=e72585b2';
import { nonNegative } from './saveNumbers.js?v=e72585b2';

export const CHECK_IN_REWARDS = [
  { food: 1 },
  { bait: { catnip_bell: 2 } },
  { shells: 65 },
  { food: 2 },
  { bait: { catnip_bell: 3 } },
  { shells: 110 },
  { food: 5, bait: { golden_lure: 3 } },
];

function dayOrdinal(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{1,2}-\d{1,2}$/.test(value)) return -1;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) return -1;
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? year * 10000 + month * 100 + day : -1;
}

export function sanitizeDailyCheckIn(raw) {
  const validDate = dayOrdinal(raw?.lastDate) >= 0;
  const safeNumber = (value, cap) => Math.min(cap, Math.floor(nonNegative(value)));
  return {
    progress: validDate ? safeNumber(raw.progress, CHECK_IN_REWARDS.length - 1) : 0,
    rounds: validDate ? safeNumber(raw.rounds, Number.MAX_SAFE_INTEGER) : 0,
    lastDate: validDate ? raw.lastDate : '',
    lastPromptDate: dayOrdinal(raw?.lastPromptDate) >= 0 ? raw.lastPromptDate : '',
  };
}

export function getDailyCheckIn(checkIn, nowMs) {
  const today = dayKey(nowMs);
  const current = dayOrdinal(today);
  const previous = dayOrdinal(checkIn.lastDate);
  return {
    today,
    canClaim: current >= 0 && current > previous,
    shouldPrompt: current >= 0 && current > previous && current > dayOrdinal(checkIn.lastPromptDate),
    doneToday: current === previous && previous >= 0,
    clockBehind: current < previous,
  };
}

export function recoverDailyCheckInClock(checkIn, nowMs) {
  const today = dayKey(nowMs);
  const current = dayOrdinal(today);
  if (current < 0) return false;

  if (dayOrdinal(checkIn.lastDate) > current) {
    // Reserve the recovery day without granting a reward. The next local day can advance the same slot.
    checkIn.lastDate = today;
    checkIn.lastPromptDate = today;
    return true;
  }
  if (dayOrdinal(checkIn.lastPromptDate) > current) {
    checkIn.lastPromptDate = '';
    return true;
  }
  return false;
}

export function claimDailyCheckIn(checkIn, nowMs) {
  const { today, canClaim } = getDailyCheckIn(checkIn, nowMs);
  if (!canClaim) return null;
  const reward = CHECK_IN_REWARDS[checkIn.progress];
  checkIn.lastDate = today;
  checkIn.progress += 1;
  if (checkIn.progress === CHECK_IN_REWARDS.length) {
    checkIn.progress = 0;
    checkIn.rounds += 1;
  }
  return reward;
}
