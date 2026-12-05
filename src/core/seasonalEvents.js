import { dayKey, makeQuest } from './quests.js?v=e72585b2';
import { nonNegative } from './saveNumbers.js?v=e72585b2';
import { getWeatherAt, getWeatherById } from './weatherSystem.js?v=e72585b2';

export const YULE_EVENT_ID = 'yule_festival_2026';
export const HOLLY_TAIL_RING_ID = 'holly_tail_ring';
export const SAKURA_HAIRPIN_ID = 'head_sakura_hairpin';

/** @typedef {import('./catfishData.js?v=e72585b2').QuestDef & { accessory?: { slot: import('./catfishData.js?v=e72585b2').AccessorySlot, id: string } }} SeasonalQuestDef */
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
  {
    id: YULE_EVENT_ID,
    name: '尤尔节',
    start: '2026-12-21',
    end: '2027-01-06',
    biomeBoost: { aurora_fjord: 1.8 },
    featuredSpecies: ['yule_black_cat'],
    banner: '完成节日委托，赢取冬青尾环',
    quests: [
      // CLAUDE-06：节日委托每个节日只领一次，奖励按节日礼物给（樱花祭那组是早期数值，没动）。
      // 冬青尾环放在“任意海域钓 6 条”上：轻度玩家第 22~27 天才开峡湾，节日只有 17 天，挂在峡湾委托上很多人拿不到。
      // “在峡湾钓 3 条”保留“去峡湾看看”的引导，只给货币。原来的“放生 4 条”去掉，委托总数仍是 3 个。
      // 节日 12 月 21 日才开始，改委托 id 不影响任何存档里的进度。
      { id: 'yule_catch_6', title: '节日里钓起 6 条喵鱼', kind: 'catch_any',
        target: 6, rewardShells: 1500, rewardPurr: 150000, tier: 'easy',
        accessory: { slot: 'tail', id: HOLLY_TAIL_RING_ID } },
      { id: 'yule_fjord_3', title: '在极光峡湾钓起 3 条喵鱼', kind: 'catch_in_biome',
        biome: 'aurora_fjord', target: 3, rewardShells: 600, rewardPurr: 60000, tier: 'directed' },
      { id: 'yule_weather_3', title: '钓到 3 条偏好当时天气的鱼', kind: 'catch_weather_fish',
        target: 3, rewardShells: 1000, rewardPurr: 100000, tier: 'directed' },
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
