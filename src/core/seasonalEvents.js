import { dayKey, makeQuest } from './quests.js?v=677b0b85';
import { nonNegative } from './saveNumbers.js?v=677b0b85';
import { getWeatherAt, getWeatherById } from './weatherSystem.js?v=677b0b85';

export const SAKURA_HAIRPIN_ID = 'head_sakura_hairpin';

/** @typedef {import('./catfishData.js?v=677b0b85').QuestDef & { accessory?: { slot: import('./catfishData.js?v=677b0b85').AccessorySlot, id: string } }} SeasonalQuestDef */
/** @type {{ id: string, name: string, start: string, end: string, biomeBoost?: Record<string, number>,
 * featuredSpecies?: string[], weatherBias?: { id: string, chance: number }, decorTint?: string,
 * petals?: boolean, banner: string, quests?: SeasonalQuestDef[] }[]} */
export const SEASONAL_EVENTS = [
  {
    id: 'sakura_festival_2027',
    name: '樱花祭',
    start: '2027-04-01',
    end: '2027-04-07',
    biomeBoost: { sakura_lake: 2 },
    featuredSpecies: ['bluecat_trout', 'persian_angelfish', 'van_arowana'],
    weatherBias: { id: 'sunset', chance: 0.32 },
    petals: true,
    decorTint: 'rgba(245, 144, 178, .12)',
    banner: '吹着花瓣去钓鱼，完成委托赢取樱花发夹',
    quests: [
      { id: 'sakura_lake_catch_6', title: '在夕阳樱花湖钓起 6 条', kind: 'catch_in_biome',
        biome: 'sakura_lake', target: 6, rewardShells: 160, rewardPurr: 2000, tier: 'directed',
        accessory: { slot: 'head', id: SAKURA_HAIRPIN_ID } },
      { id: 'sakura_weather_3', title: '钓到 3 条偏好当时天气的鱼', kind: 'catch_weather_fish',
        target: 3, rewardShells: 100, rewardPurr: 1500, tier: 'directed' },
      { id: 'sakura_release_4', title: '放生 4 条喵鱼', kind: 'release',
        target: 4, rewardShells: 70, rewardPurr: 1100, tier: 'easy' },
    ],
  },
];

function localIsoDay(nowMs) {
  const [year, month, day] = dayKey(nowMs).split('-');
  return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
}

export function getActiveSeasonalEvent(nowMs) {
  if (!Number.isFinite(nowMs)) return null;
  const day = localIsoDay(nowMs);
  return SEASONAL_EVENTS.find(event => event.start <= day && day <= event.end) || null;
}

export function seasonalDaysLeft(event, nowMs) {
  const asUtc = (day) => Date.parse(day + 'T00:00:00Z');
  return Math.max(0, 1 + Math.round((asUtc(event.end) - asUtc(localIsoDay(nowMs))) / 86400000));
}

export function seasonalSpeciesMultiplier(event, biomeId, speciesId) {
  if (!event?.featuredSpecies?.includes(speciesId)) return 1;
  return event.biomeBoost?.[biomeId] || 1;
}

function biasedWeather(weather, slot, nowMs) {
  const bias = getActiveSeasonalEvent(nowMs)?.weatherBias;
  if (!bias) return weather;
  const roll = (Math.imul(slot, 2654435761) >>> 0) / 4294967296;
  return roll < bias.chance ? getWeatherById(bias.id) || weather : weather;
}

export function getSeasonalWeather(nowMs) {
  const baseline = getWeatherAt(nowMs);
  return {
    ...baseline,
    weather: biasedWeather(baseline.weather, baseline.slotIndex, nowMs),
    nextWeather: biasedWeather(baseline.nextWeather, baseline.slotIndex + 1,
      nowMs + baseline.secondsUntilNext * 1000),
  };
}

export function createSeasonalQuestGroup(event, saved) {
  const rows = Array.isArray(saved?.quests) ? saved.quests : [];
  return {
    settled: saved?.settled === true,
    quests: (event.quests || []).map(def => {
      const stored = rows.find(row => row?.id === def.id);
      return makeQuest(def, nonNegative(stored?.progress), stored?.claimed === true);
    }),
  };
}

export function sanitizeSeasonalQuests(raw) {
  const groups = {};
  for (const event of SEASONAL_EVENTS) {
    if (raw?.[event.id]) groups[event.id] = createSeasonalQuestGroup(event, raw[event.id]);
  }
  return groups;
}

export function seasonalEventEnded(event, nowMs) {
  return Number.isFinite(nowMs) && event.end < localIsoDay(nowMs);
}
