// @ts-check
import {
  AD_REWARDS,
  AUTO_FISHING,
  BASKET_UPGRADES,
  FISHING_LUCK,
  LEGENDARY_INCENSE,
  AQUARIUM_AFFECTION,
  AQUARIUM_BONDS,
  COLLECTION_MARKS,
  COLLECTION_MILESTONES,
  GOLDEN_PURR_MULTIPLIER,
  SHOWCASE,
  getShowcaseSlotCost,
  getGoldenPity,
  getSizeTier,
  PAID_PRODUCTS,
  AQUARIUM_CAPACITY_UPGRADES,
  BASE_AQUARIUM_SLOTS,
  DEFAULT_HAT_ID,
  DEFAULT_SKIN_ID,
  FEED_BUFF,
  FISH_FOOD_PACK,
  FISH_FOOD_PACKS,
  RETURN_BONUS,
  FISH_GROWTH,
  getGiantCm,
  getGrowthCapCm,
  LEGACY_TAIL_IDS,
  KITTY_SKINS,
  LEGACY_AQUARIUM_SLOTS,
  MAX_AQUARIUM_SLOTS,
  getReleaseFoodReward,
  BAITS,
  BIOMES,
  CATFISH_SPECIES,
  DEFAULT_BAIT_ID,
  DEFAULT_BIOME_ID,
  KITTY_HATS,
  KITTY_ACCESSORIES,
  getKittyAccessory,
  ROD_UPGRADES,
  getBaitById,
  getBiomeById,
  getDecorById,
  getSpeciesById,
  getSpeciesForBiome,
  getAutoFishingProfile,
  getAutoFishingRarityWeight,
} from './catfishData.js?v=e72585b2';
import { rollFishPersonality, sanitizeFishPersonality } from './fishPersonalities.js?v=e72585b2';
import { claimDailyCheckIn, getDailyCheckIn, recoverDailyCheckInClock, sanitizeDailyCheckIn } from './dailyCheckIn.js?v=e72585b2';
import { ACHIEVEMENTS, ACHIEVEMENT_COUNTERS, achievementMetrics, awardAchievements, sanitizeAchievements } from './achievements.js?v=e72585b2';
import { affectionLevel, randomFishName, sanitizeFishName } from './aquariumLife.js?v=e72585b2';
import { getWeatherById } from './weatherSystem.js?v=e72585b2';
import { nonNegative } from './saveNumbers.js?v=e72585b2';
import {
  SEASONAL_EVENTS, createSeasonalQuestGroup, getActiveSeasonalEvent, getSeasonalWeather,
  sanitizeSeasonalQuests, seasonalEventEnded,
} from './seasonalEvents.js?v=e72585b2';
import {
  createStarterQuests,
  drawReplacementQuest,
  generateDailyQuests,
  generateWeeklyQuests,
  getQuestDef,
  questIncrement,
  sanitizeQuestList,
  weekKey,
} from './quests.js?v=e72585b2';

const SAVE_KEY = 'kitty_fishing_save_v1';
/**
 * 存档结构版本，存在同一个 SAVE_KEY 下。
 * - 1（字段缺失即视为 1）：M1 原型的存档。
 * - 2：M2-02 追加 currentBiomeId / unlockedBiomes / selectedBaitId / baitInventory，原有字段不变。
 * - 3：M2-04 追加 unlockedDecors / equippedDecorId（生态缸摆件），原有字段不变。
 * - 4：M3-01 追加 aquariumCapacity / fishFood / feedBuffUntil / selectedSkin / unlockedSkins /
 *      selectedScarf / unlockedScarves，原有字段不变。
 * - 5：M3-03 生态缸里每条鱼追加 fedAt（上次单独喂食的时间戳，0 表示没喂过），体长允许长到 maxCm × 1.25。
 * - 6：M3-05 追加 adDate / adCounts（当天各激励视频奖励已领次数）、adUnlockProgress（看广告解锁装扮的进度）、
 *      questRerolls（当天已刷新委托次数），原有字段不变。
 * - 7：M3-07 图鉴条目追加 huge / giant（是否钓到过特大、养出过巨型）和 golden（钓到金色个体的次数）；
 *      生态缸的鱼可带 golden: true；追加 collectionMilestones（已发放的收藏里程碑个数）。原有字段不变。
 * - 8：M3-08 追加 showcase（收藏陈列柜里的鱼，结构同 aquarium）和 showcaseSlots（已扩建的陈列柜格数）。原有字段不变。
 * - 9：GPT-03 为生态缸与陈列柜里的个体追加亲密度、名字、撸鱼时间与每日计数。
 * - 10：GPT-08 追加 seenHints，记录已展示的一次性提示。
 * - 11：GPT-09 追加鱼粮限购记录；在线回归奖励结束时间已由 GPT-12 废弃。
 * - 12：GPT-15 追加饰品槽位和图鉴首捕时间。
 * - 13：GPT-14 追加挂机鱼篓，rodLevel 支持 Lv.5。
 * - 18：GPT-24 追加 basketLevel，rodLevel 支持 Lv.7。
 * - 19：GPT-25 保存诱鱼香和广告加成的真实结束时间。
 * - 20：GPT-33 将颈饰和旧围巾合并迁移到尾巴槽。
 */
export const SAVE_SCHEMA_VERSION = 20;
const MAX_SEEN_HINTS = 64;
const MAX_OFFLINE_SECONDS = 8 * 3600;

/** @typedef {{ uid: string, speciesId: string, cm: number, caughtAt: number, fedAt?: number, golden?: boolean,
 *   affection?: number, petAt?: number, affectionDate?: string, affectionToday?: number, name?: string, personality?: string }} AquariumFish
 * @typedef {keyof typeof AQUARIUM_AFFECTION.gains} AffectionSource
 */

/** @param {number} nowMs */
export function todayKey(nowMs) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** 本地时间下一个零点的时间戳 @param {number} nowMs */
function nextMidnight(nowMs) {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** 新玩家第一天的新手委托（M3-04 起其余日子从委托池抽，见 quests.js） */
function createDailyQuests() {
  return createStarterQuests();
}

/**
 * 把任意版本的存档数据迁移成当前版本（纯函数，不修改入参）。
 * 未涉及迁移的字段保留原值，交给 load() 照旧容错。
 * @param {any} data
 * @param {number} [nowMs]
 * @returns {any}
 */
export function migrateSave(data, nowMs = Date.now()) {
  if (!data || typeof data !== 'object') return data;
  const out = data && typeof data === 'object' && !Array.isArray(data) ? { ...data } : {};
  const version = Math.floor(nonNegative(out.schemaVersion)) || 1;

  if (version < 2) {
    // v1 -> v2：没有海域与鱼饵，补默认值；海域会在 load() 末尾按图鉴进度自动解锁
    out.currentBiomeId = DEFAULT_BIOME_ID;
    out.unlockedBiomes = [DEFAULT_BIOME_ID];
    out.selectedBaitId = DEFAULT_BAIT_ID;
    out.baitInventory = {};
  }
  if (version < 3) {
    // v2 -> v3：还没有生态缸摆件
    out.unlockedDecors = [];
    out.equippedDecorId = null;
  }
  if (version < 4) {
    // v3 -> v4：以前生态缸固定 6 格，老玩家保留 6 格（新玩家从 4 格起步），绝不丢鱼
    out.aquariumCapacity = LEGACY_AQUARIUM_SLOTS;
    out.fishFood = 0;
    out.feedBuffUntil = 0;
    out.selectedSkin = DEFAULT_SKIN_ID;
    out.unlockedSkins = [DEFAULT_SKIN_ID];
  }
  if (version < 6) {
    // v5 -> v6：还没看过广告
    out.adDate = '';
    out.adCounts = {};
    out.adUnlockProgress = {};
    out.questRerolls = 0;
  }
  if (version < 5 && Array.isArray(out.aquarium)) {
    // v4 -> v5：缸里的鱼都还没单独喂过
    out.aquarium = out.aquarium.map((f) => (f && typeof f === 'object' ? { ...f, fedAt: 0 } : f));
  }
  if (version < 8) {
    // v7 -> v8：还没有收藏陈列柜
    out.showcase = [];
    out.showcaseSlots = 0;
  }
  if (version < 7) {
    // v6 -> v7：按图鉴纪录补上收藏星。maxCm 达到巨型线说明养出过巨型（喂大会刷新 maxCm）；
    // maxCm 达到特大档就算钓到过特大。旧存档分不清纪录是钓的还是喂出来的，这里从宽，喂大过的鱼也算特大。
    // 以前没有金色个体。
    out.collectionMilestones = 0;
    if (out.encyclopedia && typeof out.encyclopedia === 'object') {
      const dex = new Map();
      for (const [id, entry] of Object.entries(out.encyclopedia)) {
        const sp = findSpecies(id);
        if (!sp || !entry || typeof entry !== 'object') {
          dex.set(id, entry);
          continue;
        }
        const maxCm = nonNegative(entry.maxCm);
        dex.set(id, {
          ...entry,
          huge: getSizeTier(sp, maxCm).id === 'huge',
          giant: maxCm >= getGiantCm(sp),
          golden: 0,
        });
      }
      out.encyclopedia = Object.fromEntries(dex);
    }
  }

  // 清洗（对 v2 存档也生效，防止被手改或来自未来版本的脏数据）
  const unlocked = Array.isArray(out.unlockedBiomes)
    ? out.unlockedBiomes.filter((id) => typeof id === 'string' && getBiomeById(id))
    : [];
  if (!unlocked.includes(DEFAULT_BIOME_ID)) unlocked.unshift(DEFAULT_BIOME_ID);
  out.unlockedBiomes = [...new Set(unlocked)];
  if (!out.unlockedBiomes.includes(out.currentBiomeId)) out.currentBiomeId = DEFAULT_BIOME_ID;

  /** @type {Record<string, number>} */
  const inventory = {};
  const rawInv = out.baitInventory && typeof out.baitInventory === 'object' ? out.baitInventory : {};
  for (const bait of BAITS) {
    if (!bait.consumable) continue;
    const n = Math.floor(nonNegative(rawInv[bait.id]));
    if (n > 0) inventory[bait.id] = n;
  }
  out.baitInventory = inventory;
  const bait = getBaitById(out.selectedBaitId);
  if (!bait || (bait.consumable && !inventory[bait.id])) out.selectedBaitId = DEFAULT_BAIT_ID;

  const decors = Array.isArray(out.unlockedDecors)
    ? out.unlockedDecors.filter((id) => typeof id === 'string' && getDecorById(id))
    : [];
  out.unlockedDecors = [...new Set(decors)];
  if (!out.unlockedDecors.includes(out.equippedDecorId)) out.equippedDecorId = null;

  out.fishFood = Math.floor(nonNegative(out.fishFood));
  out.feedBuffUntil = Math.min(nonNegative(out.feedBuffUntil), nowMs + FEED_BUFF.maxSeconds * 1000);
  out.lastActiveAt = Math.min(nonNegative(out.lastActiveAt, nowMs), nowMs);

  const cleanOwned = (list, catalog, fallback) => {
    const ids = Array.isArray(list) ? list.filter((id) => typeof id === 'string' && catalog.some((c) => c.id === id)) : [];
    if (!ids.includes(fallback)) ids.unshift(fallback);
    return [...new Set(ids)];
  };
  out.unlockedSkins = cleanOwned(out.unlockedSkins, KITTY_SKINS, DEFAULT_SKIN_ID);
  if (!out.unlockedSkins.includes(out.selectedSkin)) out.selectedSkin = DEFAULT_SKIN_ID;

  sanitizeCoreFields(out, version, nowMs);
  sanitizeAdFields(out);
  for (const [key, maxSeconds] of Object.entries({
    legendaryIncenseUntil: LEGENDARY_INCENSE.maxSeconds,
    legendaryAdUntil: AD_REWARDS.legendary_boost.durationSeconds,
  })) {
    const until = nonNegative(out[key]);
    out[key] = version >= 19 && until > nowMs ? Math.min(until, nowMs + maxSeconds * 1000) : 0;
  }
  if (version < 19) delete out.adCounts.legendary_boost;
  const hints = version >= 10 && Array.isArray(out.seenHints) ? out.seenHints : [];
  out.seenHints = [...new Set(hints.filter((id) => typeof id === 'string' && id.length > 0))].slice(-MAX_SEEN_HINTS);

  const today = todayKey(nowMs);
  const foodCounts = version >= 11 && out.fishFoodPurchaseDate === today ? out.fishFoodPurchaseCounts : null;
  out.fishFoodPurchaseDate = foodCounts ? today : '';
  out.fishFoodPurchaseCounts = {};
  if (foodCounts && typeof foodCounts === 'object') {
    for (const pack of FISH_FOOD_PACKS) {
      if (pack.dailyLimit <= 0) continue;
      const count = Math.min(pack.dailyLimit, Math.floor(nonNegative(foodCounts[pack.id])));
      if (count > 0) out.fishFoodPurchaseCounts[pack.id] = count;
    }
  }
  delete out.returnBonusUntil;

  const accessories = version >= 12 ? out.accessories : null;
  out.accessories = sanitizeAccessories(version < 20 ? {
    ...accessories, tail: migrateTailAccessories(accessories, out),
  } : accessories, {
    head: { equipped: out.selectedHat, unlocked: out.unlockedHats },
  });
  delete out.selectedScarf;
  delete out.unlockedScarves;
  out.achievements = sanitizeAchievements(version >= 15 ? out.achievements : null);
  awardAchievements(out.achievements, achievementMetrics(out, out.achievements));
  out.dailyCheckIn = sanitizeDailyCheckIn(version >= 16 ? out.dailyCheckIn : null);
  out.seasonalQuests = sanitizeSeasonalQuests(version >= 17 ? out.seasonalQuests : null);
  out.schemaVersion = SAVE_SCHEMA_VERSION;
  return out;
}

/** @typedef {import('./catfishData.js?v=e72585b2').AccessorySlot} AccessorySlot */
/** @typedef {{ equipped: string | null, unlocked: string[] }} AccessoryState */

/** @param {unknown} id */
function tailIdFromLegacy(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_TAIL_IDS, id)
    ? LEGACY_TAIL_IDS[id] : null;
}

/** @param {any} accessories @param {any} save */
function migrateTailAccessories(accessories, save) {
  const neck = accessories?.neck;
  const tail = accessories?.tail;
  const unlocked = new Set([
    ...(Array.isArray(neck?.unlocked) ? neck.unlocked.map(tailIdFromLegacy) : []),
    ...(Array.isArray(save.unlockedScarves) ? save.unlockedScarves.map(tailIdFromLegacy) : []),
    ...(Array.isArray(tail?.unlocked) ? tail.unlocked : []),
  ].filter(id => getKittyAccessory('tail', id)));
  // 以新槽、旧槽、最旧的围巾字段为序；明确卸下时不恢复过时的佩戴项。
  const neckEquipped = neck?.equipped;
  const equipped = [tail?.equipped, neckEquipped === null || neckEquipped === 'none' ? null : tailIdFromLegacy(neckEquipped) ?? undefined,
    tailIdFromLegacy(save.selectedScarf)].find(id => id === null || unlocked.has(id)) ?? null;
  return { equipped, unlocked: [...unlocked] };
}

/** @param {any} raw @param {Partial<Record<AccessorySlot, AccessoryState>>} [legacy]
 * @returns {Record<AccessorySlot, AccessoryState>}
 */
function sanitizeAccessories(raw, legacy = {}) {
  const slots = /** @type {AccessorySlot[]} */ (Object.keys(KITTY_ACCESSORIES));
  return /** @type {Record<AccessorySlot, AccessoryState>} */ (Object.fromEntries(slots.map((slot) => {
    const entry = raw?.[slot] ?? legacy[slot];
    const unlocked = new Set(slot === 'head' ? [DEFAULT_HAT_ID] : []);
    if (Array.isArray(entry?.unlocked)) {
      for (const id of entry.unlocked) if (getKittyAccessory(slot, id)) unlocked.add(id);
    }
    const equipped = unlocked.has(entry?.equipped) ? entry.equipped
      : slot === 'head' && entry?.equipped !== null ? DEFAULT_HAT_ID : null;
    return [slot, { equipped, unlocked: [...unlocked] }];
  })));
}

/**
 * GameState 的可选端口。未提供存储时，状态只留在当前实例里。
 * @typedef {{ loadStorage?: (key: string) => any, saveStorage?: (key: string, value: any) => void, now?: () => number }} StatePlatform
 */

// 依照实际持有顺序保留合法记录，同一 UID 只在一个容器里出现。
function takeDistinctFish(list, usedUids, limit) {
  const result = [];
  for (const fish of list) {
    if (result.length >= limit) break;
    if (usedUids.has(fish.uid)) continue;
    usedUids.add(fish.uid);
    result.push(fish);
  }
  return result;
}

/**
 * 清洗 M1 起就有的字段（各版本通用，原地修改）。
 * 目标是一条坏数据不会让游戏崩溃或把货币算成 NaN，同时尽量保住玩家数据。
 * - 货币、计数：非负有限数，否则 0（Infinity、负数、字符串都算坏）。
 * - 生态缸：丢掉不是对象或鱼种 id 不认识的条目（注意：以后若重命名鱼种 id，需要在这里加映射，否则老存档里的这条鱼会被丢掉）；
 *   体长不是有限数时取该鱼种最小体长，并夹在 [minCm, 成长上限]；缺 uid 时补一个；fedAt 取非负数。
 * - 每日 / 每周委托：按委托池定义重建，去掉未知 id，只沿用进度（夹在 [0, target]）与是否已领取；奖励与目标一律以定义为准。
 * - 帽子：去掉未知 id，保证有草帽；戴着的帽子没解锁就换回草帽。
 * @param {any} out
 * @param {number} version
 * @param {number} nowMs
 */
function sanitizeCoreFields(out, version, nowMs) {
  for (const key of ['shells', 'purrCoins', 'pendingPurr', 'totalCaught']) {
    if (key in out) out[key] = nonNegative(out[key]);
  }

  const usedUids = new Set();
  out.aquarium = takeDistinctFish(sanitizeFishList(out.aquarium, 'restored', version, nowMs), usedUids, MAX_AQUARIUM_SLOTS);
  const cap = Math.floor(nonNegative(out.aquariumCapacity, BASE_AQUARIUM_SLOTS));
  out.aquariumCapacity = Math.max(BASE_AQUARIUM_SLOTS, out.aquarium.length, Math.min(MAX_AQUARIUM_SLOTS, cap));

  // M3-08 收藏陈列柜：每条鱼按生态缸同样的规则清洗；只留巨型或金色个体；最多 maxSlots 条；
  // 格数取整夹在 [0, maxSlots]，且不小于展出的鱼数（绝不丢鱼）
  if ('showcase' in out || 'showcaseSlots' in out) {
    const list = sanitizeFishList(out.showcase, 'showcase', version, nowMs);
    out.showcase = takeDistinctFish(list.filter(isShowcaseEligible), usedUids, SHOWCASE.maxSlots);
    const slots = Math.floor(nonNegative(out.showcaseSlots));
    out.showcaseSlots = Math.max(out.showcase.length, Math.min(SHOWCASE.maxSlots, slots));
  }

  const maxRod = version < 13 ? 4 : version < 18 ? 5 : ROD_UPGRADES.length;
  out.rodLevel = Math.max(1, Math.min(maxRod, Math.floor(nonNegative(out.rodLevel, 1))));
  const autoFishing = getAutoFishingProfile(out.rodLevel);
  const basketLevel = version >= 18 && autoFishing ? Math.floor(nonNegative(out.basketLevel)) : 1;
  out.basketLevel = Math.max(1, Math.min(BASKET_UPGRADES.length, basketLevel));
  const basketCapacity = BASKET_UPGRADES[out.basketLevel - 1].capacity;

  const dataFishBasket = out.fishBasket;

  // 图鉴：认识的鱼种清洗次数（至少 1）、纪录体长（非负）和 M3-07 收藏星字段；
  // 不认识的条目原样保留（以后若重命名鱼种 id 还能映射回来），它们不计入已发现数和收藏星。
  if ('encyclopedia' in out) {
    /** @type {Record<string, any>} */
    const dex = new Map();
    const raw = out.encyclopedia && typeof out.encyclopedia === 'object' && !Array.isArray(out.encyclopedia) ? out.encyclopedia : {};
    for (const [id, entry] of Object.entries(raw)) {
      if (!findSpecies(id)) {
        dex.set(id, entry);
        continue;
      }
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const clean = {
        ...entry,
        count: Math.max(1, Math.floor(nonNegative(entry.count))),
        maxCm: nonNegative(entry.maxCm),
        huge: entry.huge === true,
        giant: entry.giant === true,
        golden: Math.floor(nonNegative(entry.golden)),
      };
      if (!Number.isFinite(entry.firstCaughtAt) || entry.firstCaughtAt < 0) delete clean.firstCaughtAt;
      else clean.firstCaughtAt = Math.min(entry.firstCaughtAt, nowMs);
      dex.set(id, clean);
    }
    out.encyclopedia = Object.fromEntries(dex);
  }
  const eligibleBasketFish = autoFishing ? sanitizeFishList(dataFishBasket, 'basket', version, nowMs).filter((fish) => {
    const species = getSpeciesById(fish.speciesId);
    // 已入篓的传说在诱鱼香到期后仍要保留。
    const knownLegendary = version >= 19 && species.rarity === 'legendary' && out.encyclopedia?.[species.id]?.count > 0;
    return knownLegendary || getAutoFishingRarityWeight(out.rodLevel, species.rarity) > 0;
  }) : [];
  out.fishBasket = takeDistinctFish(eligibleBasketFish, usedUids, basketCapacity);
  if ('collectionMilestones' in out) {
    out.collectionMilestones = Math.min(COLLECTION_MILESTONES.length, Math.floor(nonNegative(out.collectionMilestones)));
  }

  // 委托：按委托池定义重建，去掉未知 id；只沿用进度（夹到 [0, target]）与是否已领取，奖励与目标以定义为准
  if ('dailyQuests' in out) out.dailyQuests = sanitizeQuestList(out.dailyQuests);
  if ('weeklyQuests' in out) out.weeklyQuests = sanitizeQuestList(out.weeklyQuests);


  const hats = Array.isArray(out.unlockedHats)
    ? out.unlockedHats.filter((id) => typeof id === 'string' && KITTY_HATS.some((h) => h.id === id))
    : [];
  if (!hats.includes('straw')) hats.unshift('straw');
  out.unlockedHats = [...new Set(hats)];
  if (!out.unlockedHats.includes(out.selectedHat)) out.selectedHat = 'straw';
}

/**
 * 清洗一组鱼（生态缸 / 陈列柜 / 鱼篓）：丢掉不是对象或鱼种 id 不认识的条目；体长夹在 [minCm, 成长上限]；
 * 缺 uid 时补一个（前缀 + 序号 + 鱼种 id）；fedAt、caughtAt 取非负数；golden 只在为 true 时保留。
 * @param {any} list
 * @param {string} uidPrefix
 * @param {number} version
 * @param {number} nowMs
 */
function sanitizeFishList(list, uidPrefix, version, nowMs) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((f) => f && typeof f === 'object' && typeof f.speciesId === 'string' && findSpecies(f.speciesId))
    .map((f, i) => {
      const sp = /** @type {import('./catfishData.js?v=e72585b2').CatfishSpecies} */ (findSpecies(f.speciesId));
      const cm = nonNegative(f.cm, sp.minCm);
      const { golden, name, affection, petAt, affectionDate, affectionToday, ...rest } = f;
      const uid = typeof f.uid === 'string' && f.uid ? f.uid : `${uidPrefix}_${i}_${sp.id}`;
      const personality = sanitizeFishPersonality(version >= 14 ? f.personality : null, uid, sp.rarity);
      const value = version >= 9 ? Math.min(AQUARIUM_AFFECTION.max, Math.floor(nonNegative(affection))) : 0;
      const cleanName = affectionLevel(value) >= AQUARIUM_AFFECTION.nameLevel ? sanitizeFishName(name) : '';
      const date = version >= 9 && typeof affectionDate === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(affectionDate)
        ? affectionDate : '';
      return {
        ...rest,
        // M3-07 金色个体只在为 true 时存这个字段
        ...(golden === true ? { golden: true } : {}),
        uid,
        personality,
        // M3-03 起缸里的鱼能长到 maxCm × 1.25
        cm: Number.isFinite(cm) ? Math.min(getGrowthCapCm(sp), Math.max(sp.minCm, cm)) : sp.minCm,
        caughtAt: Math.min(nonNegative(f.caughtAt), nowMs),
        fedAt: Math.min(nonNegative(f.fedAt), nowMs),
        affection: value,
        petAt: version >= 9 ? Math.min(nonNegative(petAt), nowMs) : 0,
        affectionDate: date,
        affectionToday: date ? Math.min(value, AQUARIUM_AFFECTION.dailyMax, Math.floor(nonNegative(affectionToday))) : 0,
        ...(cleanName ? { name: cleanName } : {}),
      };
    });
}

/**
 * M3-08：能放进收藏陈列柜的鱼——巨型（体长达到 maxCm × 1.15）或金色个体。
 * @param {{ speciesId: string, cm: number, golden?: boolean }} fish
 */
export function isShowcaseEligible(fish) {
  const sp = findSpecies(fish.speciesId);
  if (!sp) return false;
  return fish.golden === true || fish.cm >= getGiantCm(sp);
}

/**
 * 一条鱼不含加成的产出：鱼种基础产出 × 体型系数（0.85 ~ 1.2）× 金色系数（金色个体 2，否则 1）。
 * @param {{ speciesId: string, cm: number, golden?: boolean, affection?: number }} fish
 */
function fishBasePurr(fish) {
  const sp = getSpeciesById(fish.speciesId);
  const sizeFactor = 0.85 + 0.35 * ((fish.cm - sp.minCm) / Math.max(1, sp.maxCm - sp.minCm));
  // M3-07 金色个体产出翻倍
  const goldenFactor = fish.golden === true ? GOLDEN_PURR_MULTIPLIER : 1;
  const affectionFactor = 1 + (affectionLevel(fish.affection) - 1) * AQUARIUM_AFFECTION.purrPerLevel;
  return { basePurr: sp.purrPerMin, sizeFactor, goldenFactor, affectionFactor,
    raw: sp.purrPerMin * sizeFactor * goldenFactor * affectionFactor };
}

/** @param {AquariumFish} fish @param {AffectionSource} source @param {number} now */
function applyAffectionGain(fish, source, now) {
  const config = AQUARIUM_AFFECTION;
  if (!Object.prototype.hasOwnProperty.call(config.gains, source)) return 0;
  if (source === 'pet' && fish.petAt && now - fish.petAt < config.petCooldownMs) return 0;
  const today = todayKey(now);
  const earned = fish.affectionDate === today ? fish.affectionToday || 0 : 0;
  const before = fish.affection || 0;
  const traitBonus = fish.personality === 'clingy' || (source === 'pet' && fish.personality === 'shy') ? 1 : 0;
  const added = Math.max(0, Math.min(config.gains[source] + traitBonus, config.dailyMax - earned, config.max - before));
  if (added === 0) return 0;
  fish.affection = before + added;
  fish.affectionDate = today;
  fish.affectionToday = earned + added;
  if (source === 'pet') fish.petAt = Math.max(1, now);
  if (affectionLevel(fish.affection) >= config.nameLevel && !fish.name) fish.name = randomFishName();
  return added;
}

/**
 * 清洗变现相关字段：只保留已知奖励的非负整数次数、已知珍稀装扮的进度。
 * @param {any} out
 */
function sanitizeAdFields(out) {
  out.adDate = typeof out.adDate === 'string' ? out.adDate : '';
  /** @type {Record<string, number>} */
  const counts = {};
  const rawCounts = out.adCounts && typeof out.adCounts === 'object' ? out.adCounts : {};
  for (const kind of Object.keys(AD_REWARDS)) {
    const n = Math.floor(nonNegative(rawCounts[kind]));
    if (n > 0) counts[kind] = n;
  }
  out.adCounts = counts;
  /** @type {Record<string, number>} */
  const progress = {};
  const rawProg = out.adUnlockProgress && typeof out.adUnlockProgress === 'object' ? out.adUnlockProgress : {};
  for (const item of premiumItems()) {
    // v20 旧版和更早的广告进度都曾使用围巾分类。
    const legacy = item.key === 'tail:fish_pendant' ? rawProg['scarf:fish_pendant'] : 0;
    const n = Math.floor(Math.max(nonNegative(rawProg[item.key]), nonNegative(legacy)));
    if (n > 0) progress[item.key] = Math.min(n, item.premium.ads);
  }
  out.adUnlockProgress = progress;
  out.questRerolls = Math.floor(nonNegative(out.questRerolls));
}

/**
 * 所有珍稀装扮：key 形如 "skin:black_cat"
 * @returns {Array<{ key: string, kind: 'skin' | 'hat' | 'tail', id: string, premium: { ads: number, productId: string } }>}
 */
function premiumItems() {
  /** @type {Array<{ key: string, kind: 'skin' | 'hat' | 'tail', id: string, premium: { ads: number, productId: string } }>} */
  const out = [];
  const add = (/** @type {'skin' | 'hat' | 'tail'} */ kind, /** @type {any[]} */ list) => {
    for (const it of list) if (it.premium) out.push({ key: `${kind}:${it.id}`, kind, id: it.id, premium: it.premium });
  };
  add('skin', KITTY_SKINS);
  add('hat', KITTY_HATS);
  add('tail', KITTY_ACCESSORIES.tail);
  return out;
}

/** @param {string} id */
function findSpecies(id) {
  return CATFISH_SPECIES.find((sp) => sp.id === id) || null;
}

export class GameState {
  /** @param {StatePlatform} [platform] */
  constructor(platform = {}) {
    this.platform = platform;
    this.shells = 30;
    this.purrCoins = 0;
    this.pendingPurr = 0;
    this.offlineEarned = 0;
    this.offlineReturnBonus = 0;
    this.rodLevel = 1;
    this.basketLevel = 1;
    this.accessories = sanitizeAccessories(null);
    /** @type {string[]} */
    this.seenHints = [];
    this.fishFoodPurchaseDate = '';
    /** @type {Record<string, number>} */
    this.fishFoodPurchaseCounts = {};
    /** @type {AquariumFish[]} */
    this.aquarium = [];
    /** @type {AquariumFish[]} */
    this.fishBasket = [];
    /** @type {Record<string, {count: number, maxCm: number, huge?: boolean, giant?: boolean, golden?: number, firstCaughtAt?: number}>} */
    this.encyclopedia = {};
    /** M3-07 已发放的收藏里程碑个数（COLLECTION_MILESTONES 的前几个） */
    this.collectionMilestones = 0;
    /** M3-08 收藏陈列柜里的鱼（结构同 aquarium）和已扩建的格数 */
    /** @type {AquariumFish[]} */
    this.showcase = [];
    this.showcaseSlots = 0;
    this.questDate = todayKey(this.now());
    /** 下一次检查每日委托换日的时刻（本地零点），不存档 */
    this.questRolloverAt = nextMidnight(this.now());
    // M3-05 激励视频：当天各奖励已领次数、看广告解锁装扮的进度、当天已刷新委托次数
    this.adDate = '';
    this.legendaryIncenseUntil = 0;
    this.legendaryAdUntil = 0;
    /** @type {Record<string, number>} */
    this.adCounts = {};
    /** @type {Record<string, number>} */
    this.adUnlockProgress = {};
    this.questRerolls = 0;
    /** 这次回来的离线收益是否已经看广告翻倍过（不存档） */
    this.offlineDoubled = false;
    // M3-04 每周委托（周一刷新）；内容在构造末尾、海域等字段初始化之后再抽
    this.weeklyKey = weekKey(this.now());
    /** @type {import('./quests.js?v=e72585b2').Quest[]} */
    this.weeklyQuests = [];
    this.dailyQuests = createDailyQuests();
    this.lastActiveAt = this.now();
    /** 最近一次 suspend() 的时刻；不在后台时为 null（不存档） */
    /** @type {number | null} */
    this.suspendedAt = null;
    this.totalCaught = 0;
    this.achievements = sanitizeAchievements(null);
    this.dailyCheckIn = sanitizeDailyCheckIn(null);
    this.seasonalQuests = sanitizeSeasonalQuests(null);
    this.achievementNotices = [];
    // M2-02 海域与鱼饵
    this.currentBiomeId = DEFAULT_BIOME_ID;
    /** @type {string[]} */
    this.unlockedBiomes = [DEFAULT_BIOME_ID];
    this.selectedBaitId = DEFAULT_BAIT_ID;
    /** @type {Record<string, number>} 消耗型鱼饵剩余数量 */
    this.baitInventory = {};
    // M2-04 生态缸摆件（单选）
    /** @type {string[]} */
    this.unlockedDecors = [];
    /** @type {string | null} */
    this.equippedDecorId = null;
    // M3-01 生态缸容量、鱼粮投喂、皮肤与配饰
    this.aquariumCapacity = BASE_AQUARIUM_SLOTS;
    this.fishFood = 0;
    /** 投喂增产 Buff 结束的绝对时间戳（毫秒）；0 表示没有 */
    this.feedBuffUntil = 0;
    this.selectedSkin = DEFAULT_SKIN_ID;
    /** @type {string[]} */
    this.unlockedSkins = [DEFAULT_SKIN_ID];

    this.weeklyQuests = generateWeeklyQuests(this.weeklyKey, this.questContext());

    this.load();
  }

  /** 当前时间戳（毫秒），来自平台端口 */
  now() {
    return typeof this.platform.now === 'function' ? this.platform.now() : Date.now();
  }

  load(raw = this.platform.loadStorage?.(SAVE_KEY)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const nowMs = this.now();
    const data = migrateSave(raw, nowMs);
    this.seenHints = data.seenHints;
    this.achievements = data.achievements;
    this.dailyCheckIn = data.dailyCheckIn;
    const recoveredCheckIn = recoverDailyCheckInClock(this.dailyCheckIn, nowMs);
    this.seasonalQuests = data.seasonalQuests;
    this.fishFoodPurchaseDate = data.fishFoodPurchaseDate;
    this.fishFoodPurchaseCounts = data.fishFoodPurchaseCounts;
    this.shells = Number(data.shells) || 0;
    this.purrCoins = Number(data.purrCoins) || 0;
    this.pendingPurr = Number(data.pendingPurr) || 0;
    this.rodLevel = data.rodLevel;
    this.basketLevel = data.basketLevel;
    this.fishBasket = data.fishBasket;
    this.accessories = data.accessories;
    this.aquarium = Array.isArray(data.aquarium) ? data.aquarium.slice(0, MAX_AQUARIUM_SLOTS) : [];
    this.aquariumCapacity = Math.max(data.aquariumCapacity, this.aquarium.length);
    this.encyclopedia = data.encyclopedia && typeof data.encyclopedia === 'object' ? data.encyclopedia : {};
    this.totalCaught = Number(data.totalCaught) || 0;
    this.currentBiomeId = data.currentBiomeId;
    this.unlockedBiomes = data.unlockedBiomes;
    this.selectedBaitId = data.selectedBaitId;
    this.baitInventory = data.baitInventory;
    this.unlockedDecors = data.unlockedDecors;
    this.equippedDecorId = data.equippedDecorId;
    this.fishFood = data.fishFood;
    this.selectedSkin = data.selectedSkin;
    this.unlockedSkins = data.unlockedSkins;
    this.adDate = data.adDate;
    this.legendaryIncenseUntil = data.legendaryIncenseUntil;
    this.legendaryAdUntil = data.legendaryAdUntil;
    this.adCounts = data.adCounts;
    this.adUnlockProgress = data.adUnlockProgress;
    this.questRerolls = data.questRerolls;
    this.collectionMilestones = data.collectionMilestones || 0;
    this.showcase = Array.isArray(data.showcase) ? data.showcase : [];
    this.showcaseSlots = Number(data.showcaseSlots) || 0;

    this.questDate = data.questDate;
    this.dailyQuests = Array.isArray(data.dailyQuests) ? data.dailyQuests : [];
    this.weeklyKey = data.weeklyKey;
    this.weeklyQuests = Array.isArray(data.weeklyQuests) ? data.weeklyQuests : [];
    this.refreshDailyQuests(nowMs);

    // 投喂 Buff 最多比现在晚 30 分钟（防止手改存档或系统时钟回拨带来超长 Buff）
    this.feedBuffUntil = Math.min(data.feedBuffUntil, nowMs + FEED_BUFF.maxSeconds * 1000);

    const sinceMs = Number(data.lastActiveAt) || nowMs;
    const earned = this.settleOfflineEarnings(sinceMs, nowMs);
    this.lastActiveAt = nowMs;
    this.syncAquariumQuest();
    // 老玩家的图鉴进度已达标时，读档即解锁对应海域
    this.refreshBiomeUnlocks();
    const settledSeason = this.settleSeasonalQuests(nowMs);
    if (earned > 0 || settledSeason || recoveredCheckIn) this.save();
  }

  /**
   * 日期变了就从委托池换一批新的每日委托；跨周（周一）就换每周委托。列表为空时也会补上。
   * @param {number} nowMs
   * @returns {boolean} 是否刷新了
   */
  refreshDailyQuests(nowMs) {
    this.questRolloverAt = nextMidnight(nowMs);
    let changed = false;
    const today = todayKey(nowMs);
    if (this.questDate !== today || this.dailyQuests.length === 0) {
      if (this.questDate !== today) this.questRerolls = 0;
      this.questDate = today;
      this.dailyQuests = generateDailyQuests(today, this.questContext());
      changed = true;
    }
    const week = weekKey(nowMs);
    if (this.weeklyKey !== week || this.weeklyQuests.length === 0) {
      this.weeklyKey = week;
      this.weeklyQuests = generateWeeklyQuests(week, this.questContext());
      changed = true;
    }
    if (changed) this.syncAquariumQuest();
    return changed;
  }

  /** 抽委托用的上下文：已解锁海域、已发现鱼种 @returns {import('./quests.js?v=e72585b2').QuestContext} */
  questContext() {
    return {
      unlockedBiomes: this.unlockedBiomes,
      discoveredIds: new Set(Object.keys(this.encyclopedia)),
      rodCharm: this.accessories.rod_charm.unlocked.length > 0,
      incense: this.shells >= LEGENDARY_INCENSE.costShells || this.getLegendaryIncenseSeconds() > 0,
      autoFishing: Boolean(getAutoFishingProfile(this.rodLevel)),
      personalities: new Set(this.aquarium.map((fish) => fish.personality).filter(Boolean)),
    };
  }

  /** 全部委托（每日在前、每周在后） */
  getAllQuests() {
    return [...this.dailyQuests, ...this.weeklyQuests, ...this.getSeasonalQuests()];
  }

  /**
   * 按游戏事件推进每日与每周委托的进度
   * @param {import('./quests.js?v=e72585b2').QuestEvent} ev
   */
  applyQuestEvent(ev) {
    const seasonalDefs = this.getSeasonalEvent()?.quests;
    let changed = false;
    for (const q of this.getAllQuests()) {
      const def = getQuestDef(q.id) || seasonalDefs?.find(item => item.id === q.id);
      if (!def || q.claimed || q.progress >= q.target) continue;
      const inc = questIncrement(def, ev, getSpeciesById);
      if (inc <= 0) continue;
      q.progress = Math.min(q.target, q.progress + inc);
      changed = true;
    }
    return changed;
  }


  /**
   * 结算 [sinceMs, nowMs] 这段不在前台的时间的生态缸收益：封顶 getOfflineCapSeconds()，
   * 不足 15 秒不算；与投喂 Buff 重叠的部分按增产后的速率结算（没有 Buff 时与 M3-01 之前的公式一致）。
   * 实际离开超过回归门槛时，对封顶后的收益加成。待领取金额累加，离线明细只记录本批。
   * @param {number} sinceMs
   * @param {number} nowMs
   * @returns {number} 本次结算的咕噜币
   */
  settleOfflineEarnings(sinceMs, nowMs) {
    const offlineSec = (nowMs - sinceMs) / 1000;
    const elapsedSec = Math.min(this.getOfflineCapSeconds(), Math.max(0, offlineSec));
    const ratePerSec = this.computePurrPerMinute(false) / 60;
    if (!(elapsedSec > 15 && ratePerSec > 0)) return 0;
    const buffSec = Math.min(elapsedSec, Math.max(0, (this.feedBuffUntil - sinceMs) / 1000));
    const buffRatePerSec = this.computePurrPerMinute(true) / 60;
    const base = Math.floor((elapsedSec - buffSec) * ratePerSec + buffSec * buffRatePerSec);
    if (base <= 0) return 0;
    const earned = offlineSec > RETURN_BONUS.minOfflineHours * 3600
      ? Math.floor(base * (1 + RETURN_BONUS.offlineBonus)) : base;
    this.offlineEarned = earned;
    this.offlineReturnBonus = earned - base;
    this.pendingPurr = nonNegative(this.pendingPurr + earned);
    this.offlineDoubled = false;
    return earned;
  }

  /**
   * 切到后台时调用：存档并记下离开时刻。之后由 resumeFromBackground() 结算这段时间。
   */
  suspend() {
    this.save();
    this.suspendedAt = this.lastActiveAt;
  }

  /**
   * 回到前台时调用：结算后台期间的生态缸收益（规则同冷启动的离线收益），日期变了就刷新每日委托。
   * 只有先调用过 suspend() 才会结算，避免把前台已经按帧累计过的时间再算一遍。
   * @returns {number} 本次结算的咕噜币
   */
  resumeFromBackground() {
    if (this.suspendedAt == null) return 0;
    const since = this.suspendedAt;
    this.suspendedAt = null;
    const nowMs = this.now();
    const earned = this.settleOfflineEarnings(since, nowMs);
    this.refreshDailyQuests(nowMs);
    this.settleSeasonalQuests(nowMs);
    this.save();
    return earned;
  }

  save() {
    this.achievementNotices.push(...awardAchievements(this.achievements, achievementMetrics(this)));
    this.lastActiveAt = this.now();
    this.platform.saveStorage?.(SAVE_KEY, this.getSaveSnapshot());
  }

  getSaveSnapshot() {
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      seenHints: this.seenHints,
      achievements: this.achievements,
      dailyCheckIn: this.dailyCheckIn,
      seasonalQuests: this.seasonalQuests,
      fishFoodPurchaseDate: this.fishFoodPurchaseDate,
      fishFoodPurchaseCounts: this.fishFoodPurchaseCounts,
      shells: this.shells,
      purrCoins: this.purrCoins,
      pendingPurr: this.pendingPurr,
      rodLevel: this.rodLevel,
      basketLevel: this.basketLevel,
      accessories: this.accessories,
      selectedHat: this.selectedHat,
      unlockedHats: this.unlockedHats,
      aquarium: this.aquarium,
      fishBasket: this.fishBasket,
      encyclopedia: this.encyclopedia,
      questDate: this.questDate,
      dailyQuests: this.dailyQuests,
      weeklyKey: this.weeklyKey,
      weeklyQuests: this.weeklyQuests,
      lastActiveAt: this.lastActiveAt,
      totalCaught: this.totalCaught,
      currentBiomeId: this.currentBiomeId,
      unlockedBiomes: this.unlockedBiomes,
      selectedBaitId: this.selectedBaitId,
      baitInventory: this.baitInventory,
      unlockedDecors: this.unlockedDecors,
      equippedDecorId: this.equippedDecorId,
      aquariumCapacity: this.aquariumCapacity,
      fishFood: this.fishFood,
      feedBuffUntil: this.feedBuffUntil,
      selectedSkin: this.selectedSkin,
      unlockedSkins: this.unlockedSkins,
      adDate: this.adDate,
      legendaryIncenseUntil: this.legendaryIncenseUntil,
      legendaryAdUntil: this.legendaryAdUntil,
      adCounts: this.adCounts,
      adUnlockProgress: this.adUnlockProgress,
      questRerolls: this.questRerolls,
      collectionMilestones: this.collectionMilestones,
      showcase: this.showcase,
      showcaseSlots: this.showcaseSlots,
    };
  }

  trackAchievement(metric, { save = true } = {}) {
    if (!ACHIEVEMENT_COUNTERS.includes(metric)) return;
    this.achievements.counters[metric] += 1;
    if (save) this.save();
  }

  trackDailyCatch() {
    const progress = this.achievements;
    const today = todayKey(this.now());
    if (progress.day !== today) {
      progress.day = today;
      progress.dailyCaught = 0;
    }
    progress.dailyCaught += 1;
    progress.dailyBest = Math.max(progress.dailyBest, progress.dailyCaught);
  }

  claimAchievement(id) {
    const def = ACHIEVEMENTS.find(entry => entry.id === id);
    if (!def || !this.achievements.earned.includes(id) || this.achievements.claimed.includes(id)) return false;
    this.achievements.claimed.push(id);
    this.shells += def.reward.shells || 0;
    this.purrCoins += def.reward.purr || 0;
    this.fishFood += def.reward.food || 0;
    this.save();
    return true;
  }

  getDailyCheckInStatus() {
    const nowMs = this.now();
    if (recoverDailyCheckInClock(this.dailyCheckIn, nowMs)) this.save();
    return getDailyCheckIn(this.dailyCheckIn, nowMs);
  }

  markDailyCheckInPrompted() {
    const status = this.getDailyCheckInStatus();
    if (!status.shouldPrompt) return false;
    this.dailyCheckIn.lastPromptDate = status.today;
    this.save();
    return true;
  }

  claimDailyCheckIn() {
    const reward = claimDailyCheckIn(this.dailyCheckIn, this.now());
    if (!reward) return null;
    this.shells += reward.shells || 0;
    this.fishFood += reward.food || 0;
    for (const [id, count] of Object.entries(reward.bait || {})) {
      this.baitInventory[id] = (this.baitInventory[id] || 0) + count;
    }
    this.save();
    return reward;
  }

  equipAchievementTitle(id) {
    const def = ACHIEVEMENTS.find(entry => entry.id === id && entry.title);
    if (!def || !this.achievements.earned.includes(id)) return false;
    this.achievements.title = this.achievements.title === id ? null : id;
    this.save();
    return true;
  }

  getAchievementTitle() {
    return ACHIEVEMENTS.find(def => def.id === this.achievements.title)?.title ?? '';
  }

  /** @param {string} id */
  hasSeenHint(id) {
    return this.seenHints.includes(id);
  }

  /** @param {string} id */
  markHintSeen(id) {
    if (typeof id !== 'string' || this.hasSeenHint(id)) return false;
    this.seenHints = [...this.seenHints, id].slice(-MAX_SEEN_HINTS);
    this.save();
    return true;
  }

  getCurrentRod() {
    return ROD_UPGRADES[this.rodLevel - 1] || ROD_UPGRADES[0];
  }

  getNextRod() {
    return ROD_UPGRADES[this.rodLevel] || null;
  }

  getRodUpgradeStatus() {
    const next = this.getNextRod();
    if (!next) return { ok: false, reason: 'max_level' };
    if (next.level === AUTO_FISHING.rodLevel && this.getAquariumCapacity() < MAX_AQUARIUM_SLOTS) {
      return { ok: false, reason: 'aquarium_capacity' };
    }
    if (this.shells < next.costShells || this.purrCoins < next.costPurr) {
      return { ok: false, reason: 'funds' };
    }
    return { ok: true, reason: null };
  }

  getBasketCapacity() {
    return (BASKET_UPGRADES[this.basketLevel - 1] || BASKET_UPGRADES[0]).capacity;
  }

  getNextBasketUpgrade() {
    return getAutoFishingProfile(this.rodLevel) ? BASKET_UPGRADES[this.basketLevel] || null : null;
  }

  upgradeBasket() {
    const next = this.getNextBasketUpgrade();
    if (!next || this.shells < next.costShells || this.purrCoins < next.costPurr) return false;
    this.shells -= next.costShells;
    this.purrCoins -= next.costPurr;
    this.basketLevel = next.level;
    this.save();
    return true;
  }

  getActiveBonds() {
    const idsInTank = new Set(this.aquarium.map((f) => f.speciesId));
    return AQUARIUM_BONDS.filter((bond) => bond.requiredIds.every((id) => idsInTank.has(id)));
  }

  /** 当前每分钟咕噜币产出（含投喂 Buff，按 this.now() 判断 Buff 是否生效） */
  getPurrPerMinute() {
    return this.computePurrPerMinute(this.isFeedBuffActive());
  }

  /**
   * @param {boolean} withFeedBuff 是否计入投喂增产
   */
  computePurrPerMinute(withFeedBuff) {
    if (this.aquarium.length === 0 && this.showcase.length === 0) return 0;
    const base =
      this.aquarium.reduce((sum, fish) => sum + fishBasePurr(fish).raw, 0) +
      this.showcase.reduce((sum, fish) => sum + fishBasePurr(fish).raw * SHOWCASE.purrShare, 0);
    return Math.round(base * (1 + this.getPurrBonusBreakdown(withFeedBuff).total));
  }

  /**
   * 生态缸咕噜币加成的组成（所有鱼共用同一套加成）。
   * @param {boolean} [withFeedBuff] 是否计入投喂；省略时按当前是否在 Buff 中
   * @returns {{ bonds: number, decor: number, feed: number, total: number }}
   */
  getPurrBonusBreakdown(withFeedBuff = this.isFeedBuffActive()) {
    const bonds = this.getActiveBonds().reduce((sum, b) => sum + b.purrBonus, 0);
    const decor = this.getEquippedDecor()?.purrBonus || 0;
    const feed = withFeedBuff ? FEED_BUFF.purrBonus : 0;
    return { bonds, decor, feed, total: bonds + decor + feed };
  }

  /**
   * 每条鱼的产出明细（按当前加成），顺序与 aquarium 相同。供生态缸详情页显示。
   * - basePurr：鱼种基础产出（purrPerMin）
   * - sizeFactor：体型系数 0.85~1.2，体长越接近该鱼种上限越高
   * - goldenFactor：金色个体 2，否则 1（M3-07）
   * - affectionFactor：个体亲密度倍率
   * - perMinute：这条鱼计入全部加成后的每分钟产出（未取整）；生态缸和陈列柜（getShowcasePurrBreakdown）
   *   所有鱼的 perMinute 之和取整就是 getPurrPerMinute()
   * @returns {Array<{ uid: string, speciesId: string, cm: number, basePurr: number, sizeFactor: number, goldenFactor: number, affectionFactor: number, perMinute: number }>}
   */
  getAquariumPurrBreakdown() {
    const mult = 1 + this.getPurrBonusBreakdown().total;
    return this.aquarium.map((fish) => {
      const { basePurr, sizeFactor, goldenFactor, affectionFactor, raw } = fishBasePurr(fish);
      return { uid: fish.uid, speciesId: fish.speciesId, cm: fish.cm, basePurr, sizeFactor, goldenFactor, affectionFactor, perMinute: raw * mult };
    });
  }

  // ---------- GPT-03 生态缸亲密度 ----------

  /** @param {string} uid @param {AffectionSource} source @returns {number} 本次实际增加的亲密度 */
  addAffection(uid, source) {
    const fish = this.aquarium.find((item) => item.uid === uid);
    if (!fish) return 0;
    const added = applyAffectionGain(fish, source, this.now());
    const petProgress = source === 'pet' && this.applyQuestEvent({ type: 'pet_personality', personality: fish.personality });
    if (added > 0 || petProgress) this.save();
    return added;
  }

  /** @param {string} uid @returns {number} 1~5；鱼不存在时为 0 */
  getAffectionLevel(uid) {
    const fish = this.aquarium.find((item) => item.uid === uid) || this.showcase.find((item) => item.uid === uid);
    return fish ? affectionLevel(fish.affection) : 0;
  }

  /** @param {string} uid @param {string} name */
  setFishName(uid, name) {
    const fish = this.aquarium.find((item) => item.uid === uid) || this.showcase.find((item) => item.uid === uid);
    const clean = sanitizeFishName(name);
    if (!fish || !clean || affectionLevel(fish.affection) < AQUARIUM_AFFECTION.nameLevel) return false;
    fish.name = clean;
    this.save();
    return true;
  }

  randomFishName(rng = Math.random) {
    return randomFishName(rng);
  }
  // ---------- M3-08 收藏陈列柜 ----------

  /**
   * 陈列柜里每条鱼的产出明细：share 是计入比例（SHOWCASE.purrShare），其余同 getAquariumPurrBreakdown。
   * @returns {Array<{ uid: string, speciesId: string, cm: number, basePurr: number, sizeFactor: number, goldenFactor: number, affectionFactor: number, share: number, perMinute: number }>}
   */
  getShowcasePurrBreakdown() {
    const mult = 1 + this.getPurrBonusBreakdown().total;
    return this.showcase.map((fish) => {
      const { basePurr, sizeFactor, goldenFactor, affectionFactor, raw } = fishBasePurr(fish);
      return {
        uid: fish.uid,
        speciesId: fish.speciesId,
        cm: fish.cm,
        basePurr,
        sizeFactor,
        goldenFactor,
        affectionFactor,
        share: SHOWCASE.purrShare,
        perMinute: raw * SHOWCASE.purrShare * mult,
      };
    });
  }

  /** 下一格陈列柜的价格；已经扩满返回 null */
  getNextShowcaseSlotCost() {
    return getShowcaseSlotCost(this.showcaseSlots + 1);
  }

  /** 花咕噜币扩建一格陈列柜 */
  buyShowcaseSlot() {
    const cost = this.getNextShowcaseSlotCost();
    if (cost === null || this.purrCoins < cost) return false;
    this.purrCoins -= cost;
    this.showcaseSlots += 1;
    this.save();
    return true;
  }

  /**
   * 生态缸里这条鱼能不能放进陈列柜。
   * @param {string} uid
   * @returns {{ ok: boolean, reason?: 'not_found' | 'not_eligible' | 'full' }}
   */
  canShowcase(uid) {
    const fish = this.aquarium.find((f) => f.uid === uid);
    if (!fish) return { ok: false, reason: 'not_found' };
    if (!isShowcaseEligible(fish)) return { ok: false, reason: 'not_eligible' };
    if (this.showcase.length >= this.showcaseSlots) return { ok: false, reason: 'full' };
    return { ok: true };
  }

  /** 把生态缸里的巨型 / 金色个体放进陈列柜 @param {string} uid */
  moveToShowcase(uid) {
    if (!this.canShowcase(uid).ok) return false;
    const idx = this.aquarium.findIndex((f) => f.uid === uid);
    const [fish] = this.aquarium.splice(idx, 1);
    this.showcase.push(fish);
    this.syncAquariumQuest();
    this.save();
    return true;
  }

  /** 把陈列柜里的鱼放回生态缸（生态缸要有空位） @param {string} uid */
  returnFromShowcase(uid) {
    const idx = this.showcase.findIndex((f) => f.uid === uid);
    if (idx === -1 || this.aquarium.length >= this.getAquariumCapacity()) return false;
    const [fish] = this.showcase.splice(idx, 1);
    this.aquarium.push(fish);
    this.syncAquariumQuest();
    this.save();
    return true;
  }



  getRareChanceBonus() {
    const bondBonus = this.getActiveBonds().reduce((sum, b) => sum + b.rareBonus, 0);
    const charm = getKittyAccessory('rod_charm', this.accessories.rod_charm.equipped);
    return bondBonus + (this.getEquippedDecor()?.rareBonus || 0) + (charm?.rareBonus || 0);
  }

  getLegendaryIncenseSeconds(now = this.now()) {
    return Math.max(0, (this.legendaryIncenseUntil - now) / 1000);
  }

  getLegendaryAdSeconds(now = this.now()) {
    return Math.max(0, (this.legendaryAdUntil - now) / 1000);
  }

  getLegendaryChanceBonus(now = this.now()) {
    const incense = this.getLegendaryIncenseSeconds(now) > 0 ? LEGENDARY_INCENSE.legendaryBonus : 0;
    const ad = this.getLegendaryAdSeconds(now) > 0 ? AD_REWARDS.legendary_boost.legendaryBonus : 0;
    return Math.min(FISHING_LUCK.legendaryCap, incense + ad);
  }

  buyLegendaryIncense() {
    const now = this.now();
    const { costShells, durationSeconds, maxSeconds } = LEGENDARY_INCENSE;
    const maxUntil = now + maxSeconds * 1000;
    if (this.shells < costShells || this.legendaryIncenseUntil >= maxUntil) return false;
    this.shells -= costShells;
    this.legendaryIncenseUntil = Math.min(maxUntil, Math.max(now, this.legendaryIncenseUntil) + durationSeconds * 1000);
    this.save();
    return true;
  }

  getShellBonus() {
    return this.getActiveBonds().reduce((sum, b) => sum + b.shellBonus, 0);
  }

  /** @param {number} dtSeconds */
  tickPassivePurr(dtSeconds) {
    // 一直开着玩到过零点时也换一批新委托（每帧只比较一次时间戳）
    const nowMs = this.now();
    const refreshed = nowMs >= this.questRolloverAt && this.refreshDailyQuests(nowMs);
    const settled = this.settleSeasonalQuests(nowMs);
    if (refreshed || settled) this.save();
    const perMin = this.getPurrPerMinute();
    if (perMin <= 0) return;
    this.pendingPurr += (perMin / 60) * dtSeconds;
  }

  collectPurr() {
    const amount = Math.floor(this.pendingPurr);
    if (amount <= 0) return 0;
    this.purrCoins += amount;
    this.pendingPurr -= amount;
    this.offlineEarned = 0;
    this.offlineReturnBonus = 0;
    this.offlineDoubled = false;
    this.save();
    return amount;
  }

  /**
   * 登记一条刚钓起的猫猫鱼到图鉴和每日任务
   * @param {string} speciesId
   * @param {number} cm
   * @param {{ golden?: boolean, biomeId?: string | null }} [opts] golden：是不是金色个体（由 FishingEngine 掷出来）；
   *   这种鱼还没金色、且累计条数达到保底（GOLDEN_PITY）时也算金色，返回值里的 golden 以这里为准
   */
  recordCatch(speciesId, cm, opts = {}) {
    const result = this._recordCatch(speciesId, cm, opts);
    this.lastManualCatch = { speciesId, cm, personality: result.personality };
    return result;
  }

  /**
   * @param {string} speciesId
   * @param {number} cm
   * @param {{ golden?: boolean, biomeId?: string | null }} opts
   * @param {AquariumFish} [basketFish]
   * @private
   */
  _recordCatch(speciesId, cm, opts, basketFish) {
    const sp = getSpeciesById(speciesId);
    const prev = this.encyclopedia[speciesId];
    const isNew = !prev;
    const isRecord = !prev || cm > prev.maxCm;
    const count = (prev?.count || 0) + 1;
    // M3-07 金色保底：这种鱼还没金色时，第 N 条必定是金色
    const pity = !(prev?.golden > 0) && count >= getGoldenPity(sp.rarity);
    const golden = opts.golden === true || pity;
    const sizeTier = getSizeTier(sp, cm);
    const starsBefore = this.getCollectionStars();
    this.encyclopedia[speciesId] = {
      ...prev,
      ...(isNew ? { firstCaughtAt: this.now() } : {}),
      count,
      maxCm: Math.max(prev?.maxCm || 0, cm),
      huge: Boolean(prev?.huge) || sizeTier.id === 'huge',
      giant: Boolean(prev?.giant),
      golden: (prev?.golden || 0) + (golden ? 1 : 0),
    };
    const newMarks = this.diffMarks(speciesId, prev);
    const milestones = this.grantCollectionMilestones();
    this.totalCaught += 1;
    this.trackDailyCatch();

    this.applyQuestEvent({
      type: 'catch',
      speciesId,
      cm,
      isNew,
      biomeId: opts.biomeId ?? this.currentBiomeId,
      weatherId: this.getCurrentWeather().id,
      manual: !basketFish,
      rodCharm: Boolean(this.accessories.rod_charm.equipped),
      incense: this.getLegendaryIncenseSeconds() > 0,
    });

    const { shellValue, foodValue } = this._catchReleaseValue(sp, cm);
    const newlyUnlockedBiomes = this.refreshBiomeUnlocks();
    if (basketFish) {
      if (golden) basketFish.golden = true;
      this.fishBasket.push(basketFish);
      if (this.fishBasket.length === this.getBasketCapacity()) this.applyQuestEvent({ type: 'auto_basket_full' });
    }
    this.save();
    return {
      personality: basketFish?.personality ?? rollFishPersonality(sp.rarity),
      isNew,
      isRecord,
      shellValue,
      foodValue,
      newlyUnlockedBiomes,
      golden,
      sizeTier: sizeTier.id,
      newMarks,
      starsGained: this.getCollectionStars() - starsBefore,
      milestones,
    };
  }

  // ---------- M3-07 长线收集 ----------

  /**
   * 某种鱼已经点亮的收藏星（COLLECTION_MARKS 的 id）。
   * @param {string} speciesId
   * @returns {string[]}
   */
  getSpeciesMarks(speciesId) {
    const e = this.encyclopedia[speciesId];
    if (!e || !findSpecies(speciesId)) return [];
    /** @type {Record<string, boolean>} */
    const lit = { caught: true, huge: Boolean(e.huge), giant: Boolean(e.giant), golden: (e.golden || 0) > 0 };
    return COLLECTION_MARKS.filter((m) => lit[m.id]).map((m) => m.id);
  }

  /** 全部收藏星数（最多 鱼种数 × 4） */
  getCollectionStars() {
    let n = 0;
    for (const id of Object.keys(this.encyclopedia)) n += this.getSpeciesMarks(id).length;
    return n;
  }

  /**
   * 收集进度：星数、总星数、各类已点亮的鱼种数、下一个里程碑。
   */
  getCollectionProgress() {
    const total = CATFISH_SPECIES.length * COLLECTION_MARKS.length;
    /** @type {Record<string, number>} */
    const byMark = Object.fromEntries(COLLECTION_MARKS.map((m) => [m.id, 0]));
    for (const id of Object.keys(this.encyclopedia)) for (const m of this.getSpeciesMarks(id)) byMark[m] += 1;
    return {
      stars: this.getCollectionStars(),
      total,
      byMark,
      next: COLLECTION_MILESTONES[this.collectionMilestones] || null,
    };
  }

  /**
   * 和更新前的图鉴条目比，这种鱼新点亮了哪些星。
   * @param {string} speciesId
   * @param {any} prev
   */
  diffMarks(speciesId, prev) {
    const before = new Set(
      prev ? ['caught', prev.huge && 'huge', prev.giant && 'giant', (prev.golden || 0) > 0 && 'golden'].filter(Boolean) : []
    );
    return this.getSpeciesMarks(speciesId).filter((m) => !before.has(m));
  }

  /**
   * 星数达到的里程碑按顺序发奖励（咕噜币直接到账、鱼粮），每个只发一次。
   * @returns {Array<{ stars: number, rewardPurr: number, rewardFood: number }>} 这次发了的里程碑
   */
  grantCollectionMilestones() {
    const stars = this.getCollectionStars();
    const granted = [];
    while (this.collectionMilestones < COLLECTION_MILESTONES.length) {
      const m = COLLECTION_MILESTONES[this.collectionMilestones];
      if (stars < m.stars) break;
      this.purrCoins += m.rewardPurr;
      this.fishFood += m.rewardFood;
      this.collectionMilestones += 1;
      granted.push(m);
    }
    return granted;
  }

  /** @param {string} speciesId @param {number} cm @param {{ golden?: boolean }} [opts] */
  addToAquarium(speciesId, cm, opts = {}) {
    if (this.aquarium.length >= this.getAquariumCapacity()) return false;
    const caught = this.lastManualCatch;
    const personality = caught?.speciesId === speciesId && caught.cm === cm ? caught.personality : undefined;
    if (personality) this.lastManualCatch = null;
    this.aquarium.push(this._createFish(speciesId, cm, opts.golden, personality));
    this.syncAquariumQuest();
    this.save();
    return true;
  }

  /** @private @param {string} speciesId @param {number} cm @param {boolean} [golden] @param {string} [personality] */
  _createFish(speciesId, cm, golden, personality) {
    const nowMs = this.now();
    const baseUid = `${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
    const usedUids = new Set([...this.aquarium, ...this.showcase, ...this.fishBasket].map((fish) => fish.uid));
    let uid = baseUid;
    for (let i = 1; usedUids.has(uid); i++) uid = `${baseUid}_${i}`;
    return {
      uid,
      speciesId,
      personality: personality ?? sanitizeFishPersonality(null, uid, getSpeciesById(speciesId).rarity),
      cm,
      caughtAt: nowMs,
      fedAt: 0,
      affection: 0,
      petAt: 0,
      affectionDate: '',
      affectionToday: 0,
      ...(golden === true ? { golden: true } : {}),
    };
  }

  canAutoFish() {
    return Boolean(getAutoFishingProfile(this.rodLevel)) && this.fishBasket.length < this.getBasketCapacity();
  }

  /** @param {import('./catfishData.js?v=e72585b2').CatfishSpecies} species */
  getAutoFishingSpeciesWeight(species, now = this.now()) {
    if (species.rarity === 'legendary' && getAutoFishingProfile(this.rodLevel) &&
        this.getLegendaryIncenseSeconds(now) > 0 && this.encyclopedia[species.id]?.count > 0) {
      return AUTO_FISHING.legendaryWeight;
    }
    return getAutoFishingRarityWeight(this.rodLevel, species.rarity);
  }

  /** @param {string} speciesId @param {number} cm @param {{ golden?: boolean }} [opts] */
  recordAutoCatch(speciesId, cm, opts = {}, now = this.now()) {
    const sp = this.getCurrentSpeciesPool().find((species) => species.id === speciesId);
    if (!this.canAutoFish() || !sp || !this.getAutoFishingSpeciesWeight(sp, now) ||
        !Number.isFinite(cm) || cm < sp.minCm || cm > sp.maxCm) return null;
    const fish = this._createFish(speciesId, cm);
    const meta = this._recordCatch(speciesId, cm, opts, fish);
    return { fish, ...meta };
  }

  /** @param {string} uid */
  moveBasketFishToAquarium(uid) {
    const idx = this.fishBasket.findIndex((fish) => fish.uid === uid);
    if (idx === -1 || this.aquarium.length >= this.getAquariumCapacity()) return false;
    const [fish] = this.fishBasket.splice(idx, 1);
    this.aquarium.push(fish);
    this.syncAquariumQuest();
    this.save();
    return true;
  }

  /** @param {string} uid */
  releaseBasketFish(uid) {
    const idx = this.fishBasket.findIndex((fish) => fish.uid === uid);
    return this._releaseBasketFish(idx === -1 ? [] : this.fishBasket.splice(idx, 1));
  }

  releaseAllBasketFish() {
    return this._releaseBasketFish(this.fishBasket.splice(0));
  }

  /** @private @param {AquariumFish[]} fishList */
  _releaseBasketFish(fishList) {
    let shells = 0;
    let food = 0;
    for (const fish of fishList) {
      const value = this._catchReleaseValue(getSpeciesById(fish.speciesId), fish.cm);
      const reward = this._creditCatchRelease(value);
      shells += reward.shells;
      food += reward.food;
    }
    if (fishList.length) this.save();
    return { count: fishList.length, shells, food };
  }

  /** @private @param {import('./catfishData.js?v=e72585b2').CatfishSpecies} sp @param {number} cm */
  _catchReleaseValue(sp, cm) {
    const shellValue = Math.round(
      sp.baseShells * (0.9 + 0.3 * ((cm - sp.minCm) / Math.max(1, sp.maxCm - sp.minCm))) * (1 + this.getShellBonus())
    );
    return { shellValue, foodValue: getReleaseFoodReward(sp.rarity) };
  }

  /**
   * 把生态缸里的鱼放生：返还贝壳币（返回值，签名不变）和鱼粮（直接加到 fishFood）。
   * @param {string} uid
   */
  releaseFromAquarium(uid) {
    const idx = this.aquarium.findIndex((f) => f.uid === uid);
    if (idx === -1) return 0;
    const [fish] = this.aquarium.splice(idx, 1);
    const sp = getSpeciesById(fish.speciesId);
    const shells = Math.round(sp.baseShells * (1 + this.getShellBonus()));
    this.shells += shells;
    this.fishFood += getReleaseFoodReward(sp.rarity);
    this.applyQuestEvent({ type: 'release' });
    this.syncAquariumQuest();
    this.save();
    return shells;
  }

  /** @param {number} amount */
  addShells(amount) {
    this.shells += amount;
    this.save();
  }

  syncAquariumQuest() {
    for (const q of this.getAllQuests()) {
      if (q.kind === 'aquarium_count') q.progress = Math.min(q.target, this.aquarium.length);
    }
  }

  upgradeRod() {
    const next = this.getNextRod();
    if (!next || !this.getRodUpgradeStatus().ok) return false;
    this.shells -= next.costShells;
    this.purrCoins -= next.costPurr;
    this.rodLevel = next.level;
    this.save();
    return true;
  }

  /** @param {string} hatId */
  buyOrEquipHat(hatId) {
    return this.buyOrEquipAccessory('head', hatId);
  }

  getSeasonalEvent(nowMs = this.now()) {
    return getActiveSeasonalEvent(nowMs);
  }

  getSeasonalQuests() {
    const event = this.getSeasonalEvent();
    if (!event?.quests?.length) return [];
    const group = this.seasonalQuests[event.id] || (this.seasonalQuests[event.id] = createSeasonalQuestGroup(event));
    return group.settled ? [] : group.quests;
  }

  settleSeasonalQuests(nowMs) {
    let changed = false;
    for (const event of SEASONAL_EVENTS) {
      const group = this.seasonalQuests[event.id];
      if (!group || group.settled || !seasonalEventEnded(event, nowMs)) continue;
      for (const quest of group.quests) this.awardQuest(quest, event.quests?.find(def => def.id === quest.id));
      group.settled = true;
      changed = true;
    }
    return changed;
  }

  awardQuest(q, def) {
    if (!q || q.claimed || q.progress < q.target) return false;
    q.claimed = true;
    this.shells += q.rewardShells;
    this.purrCoins += q.rewardPurr;
    if (def?.accessory) {
      const { slot, id } = def.accessory;
      const owned = this.accessories[slot].unlocked;
      if (!owned.includes(id)) owned.push(id);
    }
    return true;
  }

  /** @param {string} questId */
  claimQuest(questId) {
    const q = this.getAllQuests().find((item) => item.id === questId);
    const def = this.getSeasonalEvent()?.quests?.find(item => item.id === questId);
    if (!this.awardQuest(q, def)) return false;
    this.save();
    return true;
  }

  /** 图鉴里已发现的种数；只数认识的鱼种，存档里多出来的未知 key 不算（也不删） */
  getDiscoveredCount() {
    return Object.keys(this.encyclopedia).filter((id) => findSpecies(id)).length;
  }

  getTotalSpeciesCount() {
    return CATFISH_SPECIES.length;
  }

  // ---------- M2-02 海域 ----------

  getCurrentBiome() {
    return getBiomeById(this.currentBiomeId) || BIOMES[0];
  }

  /** @param {string} biomeId */
  isBiomeUnlocked(biomeId) {
    return this.unlockedBiomes.includes(biomeId);
  }

  /** 当前海域可钓的喵鱼池 */
  getCurrentSpeciesPool() {
    return getSpeciesForBiome(this.currentBiomeId);
  }

  /**
   * 按图鉴进度自动解锁海域（不花钱）。返回本次新解锁的海域 id，不自动存档。
   * @returns {string[]}
   */
  refreshBiomeUnlocks() {
    const discovered = this.getDiscoveredCount();
    /** @type {string[]} */
    const added = [];
    for (const biome of BIOMES) {
      if (!biome.unlock || biome.unlock.requiresBoth || this.isBiomeUnlocked(biome.id)) continue;
      if (discovered >= biome.unlock.discovered && getSpeciesForBiome(biome.id).length > 0) {
        this.unlockedBiomes.push(biome.id);
        added.push(biome.id);
      }
    }
    return added;
  }

  /**
   * 判断海域是否可以付费解锁。双门槛海域还需达到图鉴目标。
   * @param {string} biomeId
   */
  canUnlockBiomeWithShells(biomeId) {
    const biome = getBiomeById(biomeId);
    if (!biome || !biome.unlock || this.isBiomeUnlocked(biomeId)) return false;
    if (this.shells < biome.unlock.costShells) return false;
    if (biome.unlock.requiresBoth && this.getDiscoveredCount() < biome.unlock.discovered) return false;
    return getSpeciesForBiome(biomeId).length > 0;
  }

  /** @param {string} biomeId */
  unlockBiomeWithShells(biomeId) {
    const biome = getBiomeById(biomeId);
    if (!biome?.unlock || !this.canUnlockBiomeWithShells(biomeId)) return false;
    this.shells -= biome.unlock.costShells;
    this.unlockedBiomes.push(biomeId);
    this.save();
    return true;
  }

  /**
   * 切换到已解锁的海域。
   * @param {string} biomeId
   */
  switchBiome(biomeId) {
    if (!this.isBiomeUnlocked(biomeId)) return false;
    this.currentBiomeId = biomeId;
    this.save();
    return true;
  }

  // ---------- M2-02 鱼饵 ----------

  getSelectedBait() {
    return getBaitById(this.selectedBaitId) || /** @type {import('./catfishData.js?v=e72585b2').Bait} */ (getBaitById(DEFAULT_BAIT_ID));
  }

  /** @param {string} baitId 基础饵返回 Infinity */
  getBaitCount(baitId) {
    const bait = getBaitById(baitId);
    if (!bait) return 0;
    if (!bait.consumable) return Infinity;
    return this.baitInventory[baitId] || 0;
  }

  /**
   * 买一包消耗型鱼饵（packSize 个）。
   * @param {string} baitId
   */
  buyBait(baitId) {
    const bait = getBaitById(baitId);
    if (!bait || !bait.consumable) return false;
    if (this.shells < bait.costShells || this.purrCoins < bait.costPurr) return false;
    this.shells -= bait.costShells;
    this.purrCoins -= bait.costPurr;
    this.baitInventory[baitId] = this.getBaitCount(baitId) + bait.packSize;
    this.save();
    return true;
  }

  /**
   * 装备鱼饵；消耗型鱼饵库存为 0 时不能装备。
   * @param {string} baitId
   */
  selectBait(baitId) {
    const bait = getBaitById(baitId);
    if (!bait || this.getBaitCount(baitId) <= 0) return false;
    this.selectedBaitId = baitId;
    this.save();
    return true;
  }

  /**
   * 抛竿出手时调用：返回本竿生效的鱼饵，并扣除 1 个消耗型鱼饵。
   * 用完最后一个时自动切回基础毛线球（本竿仍按刚用掉的鱼饵生效）。
   */
  consumeBaitForCast() {
    const bait = this.getSelectedBait();
    if (bait.consumable && this.getBaitCount(bait.id) <= 0) {
      // 防御：库存为 0 却仍装备着（不应发生），按基础饵处理，不白给加成
      this.selectedBaitId = DEFAULT_BAIT_ID;
      this.save();
      return this.getSelectedBait();
    }
    if (bait.consumable) {
      const left = this.getBaitCount(bait.id) - 1;
      if (left > 0) this.baitInventory[bait.id] = left;
      else delete this.baitInventory[bait.id];
      if (left <= 0) this.selectedBaitId = DEFAULT_BAIT_ID;
      this.save();
    }
    return bait;
  }

  // ---------- M2-04 天气 ----------

  /** 当前天气（由注入时钟决定，见 weatherSystem.js） */
  getCurrentWeather() {
    return this.getCurrentWeatherInfo().weather;
  }

  /** 当前天气及距离下次切换的秒数、下一个天气 */
  getCurrentWeatherInfo() {
    const info = getSeasonalWeather(this.now());
    return this.weatherOverride ? { ...info, weather: this.weatherOverride, nextWeather: this.weatherOverride } : info;
  }

  setWeatherOverride(id) {
    this.weatherOverride = getWeatherById(id);
  }

  // ---------- M2-04 生态缸摆件 ----------

  /** 当前摆放的摆件，没有则为 null */
  getEquippedDecor() {
    return this.equippedDecorId ? getDecorById(this.equippedDecorId) : null;
  }

  /** 离线收益累计上限（秒）：基础 8 小时 + 摆件加成 */
  getOfflineCapSeconds() {
    return MAX_OFFLINE_SECONDS + (this.getEquippedDecor()?.offlineHoursBonus || 0) * 3600;
  }

  /**
   * 已拥有则直接摆上；未拥有则付费购买并摆上。已拥有时不会再次扣费。
   * 一次只能摆一件，摆新的会替换旧的。
   * @param {string} decorId
   */
  buyOrEquipDecor(decorId) {
    const decor = getDecorById(decorId);
    if (!decor) return false;
    if (!this.unlockedDecors.includes(decorId)) {
      if (this.shells < decor.costShells || this.purrCoins < decor.costPurr) return false;
      this.shells -= decor.costShells;
      this.purrCoins -= decor.costPurr;
      this.unlockedDecors.push(decorId);
    }
    this.equippedDecorId = decorId;
    this.save();
    return true;
  }

  /** 收起摆件（不退款，之后可以免费再摆） */
  unequipDecor() {
    if (!this.equippedDecorId) return false;
    this.equippedDecorId = null;
    this.save();
    return true;
  }

  // ---------- 小猫皮肤与饰品 ----------

  /**
   * 通用的“已拥有就换上，没有就花咕噜币买下并换上”。
   * @param {{ id: string, costPurr: number }[]} catalog
   * @param {'unlockedSkins'} ownedKey
   * @param {'selectedSkin'} selectedKey
   * @param {string} id
   */
  buyOrEquipCosmetic(catalog, ownedKey, selectedKey, id) {
    const item = /** @type {any} */ (catalog.find((c) => c.id === id));
    if (!item) return false;
    if (!this[ownedKey].includes(id)) {
      // 珍稀装扮不能用咕噜币买，只能看广告解锁或以后充值
      if (item.premium) return false;
      if (this.purrCoins < item.costPurr) return false;
      this.purrCoins -= item.costPurr;
      this[ownedKey].push(id);
    }
    this[selectedKey] = id;
    this.save();
    return true;
  }

  /** @param {string} skinId */
  buyOrEquipSkin(skinId) {
    return this.buyOrEquipCosmetic(KITTY_SKINS, 'unlockedSkins', 'selectedSkin', skinId);
  }

  /** 供现有工坊回调使用。@param {string} id */
  buyOrEquipTailAccessory(id) {
    if (id === 'none') return this.unequipAccessory('tail');
    return this.buyOrEquipAccessory('tail', id);
  }

  /** @param {AccessorySlot} slot @param {string} id */
  buyOrEquipAccessory(slot, id) {
    const item = getKittyAccessory(slot, id);
    if (!item) return false;
    const entry = this.accessories[slot];
    if (!entry.unlocked.includes(id)) {
      if (item.eventOnly || item.premium || this.purrCoins < item.costPurr || this.shells < item.costShells) return false;
      this.purrCoins -= item.costPurr;
      this.shells -= item.costShells;
      entry.unlocked.push(id);
    }
    entry.equipped = id;
    this.save();
    return true;
  }

  /** @param {AccessorySlot} slot */
  unequipAccessory(slot) {
    if (!Object.prototype.hasOwnProperty.call(this.accessories, slot)) return false;
    this.accessories[slot].equipped = null;
    this.save();
    return true;
  }

  // 旧工坊和存档导出使用的兼容视图。
  get selectedHat() { return this.accessories.head.equipped; }
  get unlockedHats() { return this.accessories.head.unlocked; }
  getSelectedSkin() {
    return KITTY_SKINS.find((k) => k.id === this.selectedSkin) || KITTY_SKINS[0];
  }

  // ---------- M3-01 生态缸扩容 ----------

  getAquariumCapacity() {
    return this.aquariumCapacity;
  }

  /** 下一级扩容的配置；已满 8 格时为 null */
  getNextCapacityUpgrade() {
    return AQUARIUM_CAPACITY_UPGRADES.find((u) => u.slots === this.aquariumCapacity + 1) || null;
  }

  upgradeAquariumCapacity() {
    const next = this.getNextCapacityUpgrade();
    if (!next) return false;
    if (this.shells < next.costShells || this.purrCoins < next.costPurr) return false;
    this.shells -= next.costShells;
    this.purrCoins -= next.costPurr;
    this.aquariumCapacity = next.slots;
    this.save();
    return true;
  }

  // ---------- M3-01 猫猫鱼粮与投喂 ----------

  /** @param {string} rarity */
  getReleaseFoodReward(rarity) {
    return getReleaseFoodReward(rarity);
  }

  /**
   * 放生刚钓起的鱼：加贝壳币和鱼粮。同一个结果只结算一次。
   * 传入 FishingEngine 的 caughtResult（含 shellValue / foodValue）。
   * @param {{ shellValue?: number, foodValue?: number, released?: boolean } | null | undefined} result
   * @returns {{ shells: number, food: number }}
   */
  releaseCatchWithFood(result) {
    if (!result || result.released) return { shells: 0, food: 0 };
    this.lastManualCatch = null;
    result.released = true;
    const reward = this._creditCatchRelease(result);
    this.save();
    return reward;
  }

  /** @private @param {{ shellValue?: number, foodValue?: number }} result */
  _creditCatchRelease(result) {
    const shells = Math.max(0, Math.floor(Number(result.shellValue) || 0));
    const food = Math.max(0, Math.floor(Number(result.foodValue) || 0));
    this.shells += shells;
    this.fishFood += food;
    this.applyQuestEvent({ type: 'release' });
    return { shells, food };
  }

  /** 无限购时 remainingToday 为 Infinity；无效档位为 0。 */
  getFishFoodPackStatus(packId = FISH_FOOD_PACK.id, nowMs = this.now()) {
    const pack = FISH_FOOD_PACKS.find(({ id }) => id === packId);
    if (!pack) return { affordable: false, remainingToday: 0 };
    const bought = this.fishFoodPurchaseDate === todayKey(nowMs) ? this.fishFoodPurchaseCounts[packId] || 0 : 0;
    return {
      affordable: this.shells >= pack.costShells && this.purrCoins >= pack.costPurr,
      remainingToday: pack.dailyLimit > 0 ? Math.max(0, pack.dailyLimit - bought) : Infinity,
    };
  }

  buyFishFood(packId = FISH_FOOD_PACK.id) {
    const pack = FISH_FOOD_PACKS.find(({ id }) => id === packId);
    if (!pack) return false;
    const nowMs = this.now();
    const { affordable, remainingToday } = this.getFishFoodPackStatus(packId, nowMs);
    if (!affordable || remainingToday <= 0) return false;
    if (pack.dailyLimit > 0) {
      const date = todayKey(nowMs);
      if (this.fishFoodPurchaseDate !== date) {
        this.fishFoodPurchaseDate = date;
        this.fishFoodPurchaseCounts = {};
      }
      this.fishFoodPurchaseCounts[packId] = pack.dailyLimit - remainingToday + 1;
    }
    this.shells -= pack.costShells;
    this.purrCoins -= pack.costPurr;
    this.fishFood += pack.amount;
    this.save();
    return true;
  }

  /** @deprecated 旧界面兼容，回归奖励已改为离线结算。 */
  getReturnBonusRemainingSeconds() {
    return 0;
  }

  getFeedBuffRemainingSeconds() {
    return Math.max(0, (this.feedBuffUntil - this.now()) / 1000);
  }

  isFeedBuffActive() {
    return this.feedBuffUntil > this.now();
  }

  /**
   * 能否投喂：有鱼粮、缸里有鱼、且剩余 Buff 不超过 (30 - 10) 分钟，保证这一份能完整加满 10 分钟不浪费。
   * @returns {{ ok: boolean, reason: 'ok' | 'no_food' | 'empty_tank' | 'buff_full' }}
   */
  canFeedAquarium() {
    if (this.fishFood <= 0) return { ok: false, reason: 'no_food' };
    if (this.aquarium.length === 0) return { ok: false, reason: 'empty_tank' };
    if (this.getFeedBuffRemainingSeconds() > FEED_BUFF.maxSeconds - FEED_BUFF.durationSeconds) {
      return { ok: false, reason: 'buff_full' };
    }
    return { ok: true, reason: 'ok' };
  }

  /** 投喂 1 份鱼粮：Buff 剩余时间 +10 分钟（从现在或现有结束时间起算），最多 30 分钟 */
  feedAquarium() {
    if (!this.canFeedAquarium().ok) return false;
    const nowMs = this.now();
    const start = Math.max(nowMs, this.feedBuffUntil);
    this.feedBuffUntil = Math.min(start + FEED_BUFF.durationSeconds * 1000, nowMs + FEED_BUFF.maxSeconds * 1000);
    this.fishFood -= 1;
    this.applyQuestEvent({ type: 'feed_tank' });
    this.save();
    return true;
  }

  // ---------- M3-03 喵鱼成长 ----------

  /**
   * 生态缸里某条鱼的成长状态。
   * @param {string} uid
   * @returns {null | { cm: number, capCm: number, maxCm: number, minCm: number, progress: number, isGiant: boolean, cooldownSeconds: number, atCap: boolean }}
   *   progress：从鱼种最小体长到成长上限走了多少（0~1）；isGiant：体长达到 maxCm × 1.15（巨型个体）
   */
  getFishGrowthInfo(uid) {
    const fish = this.aquarium.find((f) => f.uid === uid);
    if (!fish) return null;
    const sp = getSpeciesById(fish.speciesId);
    const capCm = getGrowthCapCm(sp);
    const elapsed = (this.now() - (Number(fish.fedAt) || 0)) / 1000;
    const cooldown = FISH_GROWTH.cooldownSeconds / (fish.personality === 'greedy' ? 1.1 : 1);
    return {
      cm: fish.cm,
      capCm,
      maxCm: sp.maxCm,
      minCm: sp.minCm,
      progress: Math.min(1, Math.max(0, (fish.cm - sp.minCm) / Math.max(0.1, capCm - sp.minCm))),
      isGiant: fish.cm >= getGiantCm(sp),
      cooldownSeconds: fish.fedAt ? Math.max(0, cooldown - elapsed) : 0,
      atCap: capCm - fish.cm < 0.05,
    };
  }

  /**
   * 能否单独喂这条鱼。
   * @param {string} uid
   * @returns {{ ok: boolean, reason: 'ok' | 'missing' | 'max_size' | 'cooldown' | 'no_food', cooldownSeconds: number }}
   */
  canFeedFish(uid) {
    const info = this.getFishGrowthInfo(uid);
    if (!info) return { ok: false, reason: 'missing', cooldownSeconds: 0 };
    if (info.atCap) return { ok: false, reason: 'max_size', cooldownSeconds: 0 };
    if (info.cooldownSeconds > 0) return { ok: false, reason: 'cooldown', cooldownSeconds: info.cooldownSeconds };
    if (this.fishFood < FISH_GROWTH.foodCost) return { ok: false, reason: 'no_food', cooldownSeconds: 0 };
    return { ok: true, reason: 'ok', cooldownSeconds: 0 };
  }

  /**
   * 单独喂一条鱼 1 份猫猫鱼粮，让它长大。长过图鉴纪录时刷新纪录。
   * @param {string} uid
   * @returns {null | { grownCm: number, cm: number, isRecord: boolean, isGiant: boolean }} 不能喂时返回 null
   */
  feedFish(uid) {
    if (!this.canFeedFish(uid).ok) return null;
    const fish = /** @type {AquariumFish} */ (
      this.aquarium.find((f) => f.uid === uid)
    );
    const sp = getSpeciesById(fish.speciesId);
    const capCm = getGrowthCapCm(sp);
    const gap = capCm - fish.cm;
    const step = Math.min(gap, Math.max(FISH_GROWTH.minStepCm, gap * FISH_GROWTH.stepRatio));
    const before = fish.cm;
    fish.cm = Math.min(capCm, Math.round((fish.cm + step) * 10) / 10);
    const giantCm = getGiantCm(sp);
    this.applyQuestEvent({ type: 'feed_fish', becameGiant: before < giantCm && fish.cm >= giantCm });
    fish.fedAt = this.now();
    this.fishFood -= FISH_GROWTH.foodCost;
    applyAffectionGain(fish, 'grow', fish.fedAt);

    const rec = this.encyclopedia[fish.speciesId];
    const isRecord = Boolean(rec) && fish.cm > (Number(rec.maxCm) || 0);
    if (isRecord) rec.maxCm = fish.cm;
    // M3-07 养出巨型点亮“巨型”收藏星。“特大”只认钓起时的体长，喂大不算。
    let newMarks = /** @type {string[]} */ ([]);
    let milestones = /** @type {Array<{ stars: number, rewardPurr: number, rewardFood: number }>} */ ([]);
    if (rec) {
      const prev = { ...rec };
      if (fish.cm >= giantCm) rec.giant = true;
      newMarks = this.diffMarks(fish.speciesId, prev);
      milestones = this.grantCollectionMilestones();
    }
    this.save();
    return {
      grownCm: Math.round((fish.cm - before) * 10) / 10,
      cm: fish.cm,
      isRecord,
      isGiant: fish.cm >= giantCm,
      newMarks,
      milestones,
    };
  }

  // ---------- M3-05 激励视频与预留充值 ----------

  /** 本地零点后把当天的广告次数清零 */
  ensureAdDay() {
    const today = todayKey(this.now());
    if (this.adDate !== today) {
      this.adDate = today;
      this.adCounts = {};
    }
  }

  /**
   * 某种激励视频奖励今天领了几次、上限多少
   * @param {keyof typeof AD_REWARDS} kind
   */
  getAdRewardUsage(kind) {
    this.ensureAdDay();
    const cfg = AD_REWARDS[kind];
    return { used: this.adCounts[kind] || 0, cap: cfg ? cfg.dailyCap : 0 };
  }

  /**
   * 现在能不能为这个奖励去看广告（看之前先问，避免看完了却发不了）。
   * @param {keyof typeof AD_REWARDS} kind
   * @param {any} [arg] skip_digest 传鱼的 uid；reroll_quest 传委托 id；unlock_item 传 { kind, id }
   * @returns {{ ok: boolean, reason: 'ok' | 'unknown' | 'cap' | 'not_applicable' }}
   */
  canUseAdReward(kind, arg) {
    if (!AD_REWARDS[kind]) return { ok: false, reason: 'unknown' };
    const { used, cap } = this.getAdRewardUsage(kind);
    if (used >= cap) return { ok: false, reason: 'cap' };
    let applicable = true;
    switch (kind) {
      case 'double_offline':
        applicable = this.offlineEarned > 0 && !this.offlineDoubled;
        break;
      case 'skip_digest':
        applicable = this.canFeedFish(arg).reason === 'cooldown';
        break;
      case 'fill_feed_buff':
        applicable = this.aquarium.length > 0 && this.getFeedBuffRemainingSeconds() < FEED_BUFF.maxSeconds - 1;
        break;
      case 'legendary_boost':
        applicable = this.getLegendaryAdSeconds() === 0;
        break;
      case 'reroll_quest': {
        const q = this.dailyQuests.find((x) => x.id === arg);
        applicable = Boolean(q) && !q.claimed && q.progress < q.target;
        break;
      }
      case 'unlock_item': {
        const item = premiumItems().find((it) => it.kind === arg?.kind && it.id === arg?.id);
        applicable = Boolean(item) && !this.ownsCosmetic(arg.kind, arg.id);
        break;
      }
      default:
        break; // free_bait、rescue_fish 只受次数限制（rescue_fish 能否救由引擎判断）
    }
    return applicable ? { ok: true, reason: 'ok' } : { ok: false, reason: 'not_applicable' };
  }

  /**
   * 广告看完之后调用：记 1 次并发奖励。不满足条件时返回 null、不记次数。
   * rescue_fish 只记次数并返回 { resumeProgress }，真正把鱼救回来由 FishingEngine.rescueEscaped() 做。
   * @param {keyof typeof AD_REWARDS} kind
   * @param {any} [arg]
   * @returns {null | Record<string, any>}
   */
  applyAdReward(kind, arg) {
    if (!this.canUseAdReward(kind, arg).ok) return null;
    const cfg = /** @type {any} */ (AD_REWARDS[kind]);
    /** @type {Record<string, any>} */
    let result = {};
    switch (kind) {
      case 'double_offline': {
        // 这批离线收益变成 multiplier 倍：额外发 (multiplier - 1) 份
        const multiplier = Math.max(1, Number(cfg.multiplier) || 2);
        const bonus = this.offlineEarned * (multiplier - 1);
        this.pendingPurr += bonus;
        this.offlineEarned += bonus;
        this.offlineReturnBonus *= multiplier;
        this.offlineDoubled = true;
        result = { bonusPurr: bonus };
        break;
      }
      case 'skip_digest': {
        const fish = this.aquarium.find((f) => f.uid === arg);
        if (fish) fish.fedAt = 0;
        result = { uid: arg };
        break;
      }
      case 'fill_feed_buff':
        this.feedBuffUntil = this.now() + FEED_BUFF.maxSeconds * 1000;
        result = { seconds: FEED_BUFF.maxSeconds };
        break;
      case 'rescue_fish':
        result = { resumeProgress: cfg.resumeProgress };
        break;
      case 'free_bait':
        this.baitInventory[cfg.baitId] = this.getBaitCount(cfg.baitId) + cfg.amount;
        result = { baitId: cfg.baitId, amount: cfg.amount };
        break;
      case 'legendary_boost':
        this.legendaryAdUntil = this.now() + cfg.durationSeconds * 1000;
        result = { seconds: cfg.durationSeconds };
        break;
      case 'reroll_quest': {
        const idx = this.dailyQuests.findIndex((q) => q.id === arg);
        const next = drawReplacementQuest(this.dailyQuests, arg, this.questContext(), `${this.questDate}:${this.questRerolls}`);
        if (idx < 0 || !next) return null;
        this.dailyQuests[idx] = next;
        this.questRerolls += 1;
        this.syncAquariumQuest();
        result = { questId: next.id };
        break;
      }
      case 'unlock_item': {
        const item = /** @type {{ key: string, kind: 'skin' | 'hat' | 'tail', id: string, premium: { ads: number } }} */ (
          premiumItems().find((it) => it.kind === arg.kind && it.id === arg.id)
        );
        const n = (this.adUnlockProgress[item.key] || 0) + 1;
        this.adUnlockProgress[item.key] = Math.min(n, item.premium.ads);
        const unlocked = n >= item.premium.ads;
        if (unlocked) this.grantCosmetic(item.kind, item.id, true);
        result = { progress: Math.min(n, item.premium.ads), need: item.premium.ads, unlocked };
        break;
      }
      default:
        return null;
    }
    this.adCounts[kind] = (this.adCounts[kind] || 0) + 1;
    this.save();
    return result;
  }

  /**
   * 珍稀装扮的看广告进度
   * @param {'skin' | 'hat' | 'tail'} kind @param {string} id
   * @returns {null | { progress: number, need: number, owned: boolean, productId: string }}
   */
  getPremiumProgress(kind, id) {
    const item = premiumItems().find((it) => it.kind === kind && it.id === id);
    if (!item) return null;
    return {
      progress: this.adUnlockProgress[item.key] || 0,
      need: item.premium.ads,
      owned: this.ownsCosmetic(kind, id),
      productId: item.premium.productId,
    };
  }

  /** @param {'skin' | 'hat' | 'tail'} kind @param {string} id */
  ownsCosmetic(kind, id) {
    const list = kind === 'skin' ? this.unlockedSkins : kind === 'hat' ? this.unlockedHats : this.accessories.tail.unlocked;
    return list.includes(id);
  }

  /**
   * 直接获得一件装扮（看广告解锁完成、或充值发货）；equip 为 true 时顺便换上。
   * @param {'skin' | 'hat' | 'tail'} kind @param {string} id @param {boolean} [equip]
   */
  grantCosmetic(kind, id, equip = false) {
    if (kind === 'skin') {
      if (!this.unlockedSkins.includes(id)) this.unlockedSkins.push(id);
      if (equip) this.selectedSkin = id;
      return;
    }
    const slot = kind === 'hat' ? 'head' : 'tail';
    if (!getKittyAccessory(slot, id)) return;
    const entry = this.accessories[slot];
    if (!entry.unlocked.includes(id)) entry.unlocked.push(id);
    if (equip) entry.equipped = id;
  }

  /**
   * 充值发货（预留）。只应在平台支付成功且服务端校验通过后调用；目前 PAYMENT_ENABLED 为 false，界面不会走到这里。
   * @param {string} productId
   * @returns {boolean} 商品存在并已发货
   */
  grantPurchase(productId) {
    const product = PAID_PRODUCTS.find((p) => p.productId === productId);
    if (!product) return false;
    const g = product.grants;
    this.shells += g.shells || 0;
    this.purrCoins += g.purrCoins || 0;
    this.fishFood += g.fishFood || 0;
    for (const id of g.skins || []) this.grantCosmetic('skin', id);
    for (const id of g.hats || []) this.grantCosmetic('hat', id);
    for (const id of g.tailAccessories || []) this.grantCosmetic('tail', id);
    this.save();
    return true;
  }
}
