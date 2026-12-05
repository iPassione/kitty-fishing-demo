// @ts-check
/**
 * 委托系统（M3-04）：从委托池按日期抽每日 / 每周委托，按游戏事件推进进度。
 * 纯逻辑：不导入平台层、不碰 DOM。委托池数据在 catfishData.js。
 *
 * 抽取规则：
 * - 每日 3 个：1 个 easy + 2 个 directed（尽量不同 kind），每周 2 个。
 * - 用日期（或周一日期）做随机种子：同一天怎么重进都是同一批，不能靠重启刷委托。
 * - 不满足 requires 的委托不会被抽到（海域没解锁、够不到珍稀、没有没发现的鱼等）。
 */
import { nonNegative } from './saveNumbers.js?v=e72585b2';
import {
  CATFISH_SPECIES,
  DAILY_QUEST_POOL,
  RARITY_META,
  STARTER_QUEST_IDS,
  WEEKLY_QUEST_POOL,
  getSpeciesForBiome,
} from './catfishData.js?v=e72585b2';

/** 稀有度高低，用于“稀有以上”这类判断 */
export const RARITY_RANK = Object.fromEntries(
  Object.entries(RARITY_META).map(([rarity, meta]) => [rarity, meta.stars.length - 1])
);

/**
 * 支持的计数方式：
 * - catch_any：钓起任意喵鱼
 * - catch_rarity：钓起 minRarity 及以上
 * - catch_in_biome：在指定海域钓起
 * - catch_weather_fish：钓起的鱼正好偏好当时的天气
 * - catch_big：钓起的鱼体长 ≥ 该鱼种 maxCm × 0.9
 * - discover_new：钓到图鉴里还没有的鱼
 * - aquarium_count：生态缸里的鱼数（直接同步，不累加）
 * - feed_fish：单独喂大喵鱼的次数
 * - feed_tank：给整缸投喂的次数
 * - release：放生次数（钓起后放生或从缸里放生）
 * - grow_giant：把一条鱼喂成巨型个体的次数
 */
export const QUEST_KINDS = [
  'catch_any',
  'catch_rarity',
  'catch_in_biome',
  'catch_weather_fish',
  'catch_big',
  'discover_new',
  'aquarium_count',
  'feed_fish',
  'feed_tank',
  'release',
  'grow_giant',
  'catch_with_charm',
  'catch_incense_legendary',
  'auto_basket_full',
  'fishing_event',
  'pet_personality',
];
const ENCOUNTER_EVENTS = new Set(['school', 'rainbow', 'bottle', 'meteor']);

/**
 * @typedef {import('./catfishData.js?v=e72585b2').QuestDef} QuestDef
 * @typedef {{ id: string, title: string, kind: string, target: number, progress: number, rewardShells: number, rewardPurr: number, claimed: boolean }} Quest
 * @typedef {{ unlockedBiomes: string[], discoveredIds: Set<string>, rodCharm?: boolean,
 *   incense?: boolean, autoFishing?: boolean, personalities?: Set<string> }} QuestContext
 * @typedef {{ type: 'catch', speciesId: string, cm: number, isNew: boolean, biomeId: string, weatherId: string,
 *   manual?: boolean, rodCharm?: boolean, incense?: boolean }
 *   | { type: 'feed_fish', becameGiant: boolean } | { type: 'feed_tank' } | { type: 'release' }
 *   | { type: 'auto_basket_full' } | { type: 'pet_personality', personality: string }
 *   | { type: 'fishing_event', id: string }} QuestEvent
 */

/** @param {string} id @returns {QuestDef | null} */
export function getQuestDef(id) {
  return DAILY_QUEST_POOL.find((d) => d.id === id) || WEEKLY_QUEST_POOL.find((d) => d.id === id) || null;
}

/**
 * 由定义生成一条委托实例（标题、目标、奖励都取自定义）
 * @param {QuestDef} def @param {number} [progress] @param {boolean} [claimed]
 * @returns {Quest}
 */
export function makeQuest(def, progress = 0, claimed = false) {
  return {
    id: def.id,
    title: def.title,
    kind: def.kind,
    target: def.target,
    progress: Math.min(def.target, Math.max(0, Math.floor(progress))),
    rewardShells: def.rewardShells,
    rewardPurr: def.rewardPurr,
    claimed,
  };
}

/** 新玩家第一天的新手委托 */
export function createStarterQuests() {
  return STARTER_QUEST_IDS.map((id) => makeQuest(/** @type {QuestDef} */ (getQuestDef(id))));
}

/**
 * 按定义重建存档里的委托列表：去掉未知 id 和重复项，进度夹到 [0, target]，标题/目标/奖励以定义为准。
 * @param {any} list
 * @returns {Quest[]}
 */
export function sanitizeQuestList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  /** @type {Quest[]} */
  const out = [];
  for (const q of list) {
    if (!q || typeof q !== 'object' || typeof q.id !== 'string' || seen.has(q.id)) continue;
    const def = getQuestDef(q.id);
    if (!def) continue;
    seen.add(q.id);
    out.push(makeQuest(def, nonNegative(q.progress), q.claimed === true));
  }
  return out;
}

/** 本地日期 key，例如 2026-11-27 @param {number} nowMs */
export function dayKey(nowMs) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** 本地时间所在周的周一日期 key，例如 W2026-11-23 @param {number} nowMs */
export function weekKey(nowMs) {
  const d = new Date(nowMs);
  const offset = (d.getDay() + 6) % 7; // 周一 = 0
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
  return `W${monday.getFullYear()}-${monday.getMonth() + 1}-${monday.getDate()}`;
}

/** 已解锁海域里能钓到的鱼种 id @param {QuestContext} ctx */
function reachableSpecies(ctx) {
  const ids = new Set();
  for (const b of ctx.unlockedBiomes) for (const sp of getSpeciesForBiome(b)) ids.add(sp.id);
  return CATFISH_SPECIES.filter((sp) => ids.has(sp.id));
}

/**
 * 这条委托现在能不能被抽到
 * @param {QuestDef} def @param {QuestContext} ctx
 */
export function isQuestEligible(def, ctx) {
  const req = def.requires;
  if (!req) return true;
  if (req.rodCharm && !ctx.rodCharm) return false;
  if (req.incense && !ctx.incense) return false;
  if (req.autoFishing && !ctx.autoFishing) return false;
  if (req.personality && !ctx.personalities?.has(req.personality)) return false;
  if (req.biome && (!ctx.unlockedBiomes.includes(req.biome) || getSpeciesForBiome(req.biome).length === 0)) return false;
  const reachable = reachableSpecies(ctx);
  if (req.rarityReachable && !reachable.some((sp) => RARITY_RANK[sp.rarity] >= RARITY_RANK[req.rarityReachable])) return false;
  if (req.undiscovered && reachable.filter((sp) => !ctx.discoveredIds.has(sp.id)).length < req.undiscovered) return false;
  return true;
}

/** 字符串哈希成 32 位种子（FNV-1a） @param {string} str */
function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** @param {number} seed */
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 从候选里不放回地抽 n 个，优先选 kind 还没出现过的
 * @param {QuestDef[]} candidates @param {number} n @param {() => number} rng @param {Set<string>} usedKinds
 */
function drawDistinct(candidates, n, rng, usedKinds) {
  const pool = [...candidates];
  /** @type {QuestDef[]} */
  const picked = [];
  while (picked.length < n && pool.length > 0) {
    const fresh = pool.filter((d) => !usedKinds.has(d.kind));
    const from = fresh.length > 0 ? fresh : pool;
    const def = from[Math.floor(rng() * from.length)];
    picked.push(def);
    usedKinds.add(def.kind);
    pool.splice(pool.indexOf(def), 1);
  }
  return picked;
}

/**
 * 某一天的每日委托：1 个 easy + 2 个 directed
 * @param {string} key dayKey @param {QuestContext} ctx
 * @returns {Quest[]}
 */
export function generateDailyQuests(key, ctx) {
  const rng = seededRng(hashSeed(`daily:${key}`));
  const eligible = DAILY_QUEST_POOL.filter((d) => isQuestEligible(d, ctx));
  const used = new Set();
  const easy = drawDistinct(eligible.filter((d) => d.tier === 'easy'), 1, rng, used);
  const directed = drawDistinct(eligible.filter((d) => d.tier !== 'easy'), 2, rng, used);
  return [...easy, ...directed].map((d) => makeQuest(d));
}

/**
 * 某一周的每周委托：2 个
 * @param {string} key weekKey @param {QuestContext} ctx
 * @returns {Quest[]}
 */
export function generateWeeklyQuests(key, ctx) {
  const rng = seededRng(hashSeed(`weekly:${key}`));
  const eligible = WEEKLY_QUEST_POOL.filter((d) => isQuestEligible(d, ctx));
  return drawDistinct(eligible, 2, rng, new Set()).map((d) => makeQuest(d));
}

/**
 * 某个事件给这条委托加多少进度（0 表示不相关）。aquarium_count 不走事件，由 GameState 直接同步。
 * @param {QuestDef} def
 * @param {QuestEvent} ev
 * @param {(id: string) => { rarity: string, maxCm: number, preferredWeathers?: string[] }} speciesOf
 */
export function questIncrement(def, ev, speciesOf) {
  switch (def.kind) {
    case 'feed_fish':
      return ev.type === 'feed_fish' ? 1 : 0;
    case 'grow_giant':
      return ev.type === 'feed_fish' && ev.becameGiant ? 1 : 0;
    case 'feed_tank':
      return ev.type === 'feed_tank' ? 1 : 0;
    case 'release':
      return ev.type === 'release' ? 1 : 0;
    case 'auto_basket_full':
      return ev.type === 'auto_basket_full' ? 1 : 0;
    case 'fishing_event':
      return ev.type === 'fishing_event' && (def.eventId ? ev.id === def.eventId : ENCOUNTER_EVENTS.has(ev.id)) ? 1 : 0;
    case 'pet_personality':
      return ev.type === 'pet_personality' && ev.personality === def.personality ? 1 : 0;
    default:
      break;
  }
  if (ev.type !== 'catch') return 0;
  const sp = speciesOf(ev.speciesId);
  switch (def.kind) {
    case 'catch_any':
      return 1;
    case 'catch_rarity':
      return RARITY_RANK[sp.rarity] >= RARITY_RANK[def.minRarity || 'rare'] ? 1 : 0;
    case 'catch_with_charm':
      return ev.manual && ev.rodCharm && RARITY_RANK[sp.rarity] >= RARITY_RANK[def.minRarity || 'rare'] ? 1 : 0;
    case 'catch_incense_legendary':
      return ev.manual && ev.incense && sp.rarity === 'legendary' ? 1 : 0;
    case 'catch_in_biome':
      return ev.biomeId === def.biome ? 1 : 0;
    case 'catch_weather_fish':
      return Array.isArray(sp.preferredWeathers) && sp.preferredWeathers.includes(ev.weatherId) ? 1 : 0;
    case 'catch_big':
      return ev.cm >= sp.maxCm * 0.9 ? 1 : 0;
    case 'discover_new':
      return ev.isNew ? 1 : 0;
    default:
      return 0;
  }
}

/**
 * 换一个每日委托（看广告刷新用）：从同一 tier 里抽一个当前列表没有的、符合条件的委托，尽量换个 kind。
 * 用日期 + 已换次数做种子，结果可复现。
 * @param {Quest[]} current 当前的每日委托
 * @param {string} replaceId 要换掉的委托
 * @param {QuestContext} ctx
 * @param {string} seedKey 例如 `${dayKey}:${已换次数}`
 * @returns {Quest | null} 没有可换的就返回 null
 */
export function drawReplacementQuest(current, replaceId, ctx, seedKey) {
  const old = getQuestDef(replaceId);
  if (!old) return null;
  const tier = old.tier || 'directed';
  const taken = new Set(current.map((q) => q.id));
  const candidates = DAILY_QUEST_POOL.filter(
    (d) => (d.tier || 'directed') === tier && !taken.has(d.id) && isQuestEligible(d, ctx)
  );
  if (candidates.length === 0) return null;
  const otherKinds = new Set(current.filter((q) => q.id !== replaceId).map((q) => q.kind));
  const rng = seededRng(hashSeed(`reroll:${seedKey}`));
  const picked = drawDistinct(candidates, 1, rng, otherKinds)[0];
  return makeQuest(picked);
}
