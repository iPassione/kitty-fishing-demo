// @ts-check
import {
  AQUARIUM_BONDS,
  AQUARIUM_CAPACITY_UPGRADES,
  BASE_AQUARIUM_SLOTS,
  DEFAULT_SCARF_ID,
  DEFAULT_SKIN_ID,
  FEED_BUFF,
  FISH_FOOD_PACK,
  KITTY_SCARVES,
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
  ROD_UPGRADES,
  getBaitById,
  getBiomeById,
  getDecorById,
  getSpeciesById,
  getSpeciesForBiome,
} from './catfishData.js';
import { defaultPlatform } from '../platform/adapter.js';
import { getWeatherAt } from './weatherSystem.js';

const SAVE_KEY = 'kitty_fishing_save_v1';
/**
 * 存档结构版本，存在同一个 SAVE_KEY 下。
 * - 1（字段缺失即视为 1）：M1 原型的存档。
 * - 2：M2-02 追加 currentBiomeId / unlockedBiomes / selectedBaitId / baitInventory，原有字段不变。
 * - 3：M2-04 追加 unlockedDecors / equippedDecorId（生态缸摆件），原有字段不变。
 * - 4：M3-01 追加 aquariumCapacity / fishFood / feedBuffUntil / selectedSkin / unlockedSkins /
 *      selectedScarf / unlockedScarves，原有字段不变。
 */
export const SAVE_SCHEMA_VERSION = 4;
const MAX_OFFLINE_SECONDS = 8 * 3600;

/** @param {number} nowMs */
function todayKey(nowMs) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function createDailyQuests() {
  return [
    { id: 'q_catch_3', title: '哄起 3 条任意喵鱼', target: 3, progress: 0, rewardShells: 45, rewardPurr: 25, claimed: false },
    { id: 'q_rare_1', title: '钓起 1 条稀有以上喵鱼', target: 1, progress: 0, rewardShells: 70, rewardPurr: 45, claimed: false },
    { id: 'q_aquarium_2', title: '生态缸养 2 条以上喵鱼', target: 2, progress: 0, rewardShells: 50, rewardPurr: 40, claimed: false },
  ];
}

/**
 * 把任意版本的存档数据迁移成当前版本（纯函数，不修改入参）。
 * 只补齐与清洗 M2-02 新字段；原有字段原样保留，交给 load() 照旧容错。
 * @param {any} data
 * @returns {any}
 */
export function migrateSave(data) {
  if (!data || typeof data !== 'object') return data;
  const out = { ...data };
  const version = Number(out.schemaVersion) || 1;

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
    out.selectedScarf = DEFAULT_SCARF_ID;
    out.unlockedScarves = [DEFAULT_SCARF_ID];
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
    const n = Math.floor(Number(rawInv[bait.id]) || 0);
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

  // 生态缸：最多保留 MAX_AQUARIUM_SLOTS 条；容量取整、夹在 [4, 8]，且不小于现有鱼数
  if (Array.isArray(out.aquarium) && out.aquarium.length > MAX_AQUARIUM_SLOTS) {
    out.aquarium = out.aquarium.slice(0, MAX_AQUARIUM_SLOTS);
  }
  const fishCount = Array.isArray(out.aquarium) ? out.aquarium.length : 0;
  const cap = Math.floor(Number(out.aquariumCapacity));
  out.aquariumCapacity = Math.max(
    BASE_AQUARIUM_SLOTS,
    Math.min(MAX_AQUARIUM_SLOTS, Number.isFinite(cap) ? cap : BASE_AQUARIUM_SLOTS),
    fishCount
  );

  out.fishFood = Math.max(0, Math.floor(Number(out.fishFood) || 0));
  const until = Number(out.feedBuffUntil);
  out.feedBuffUntil = Number.isFinite(until) && until > 0 ? until : 0;

  const cleanOwned = (list, catalog, fallback) => {
    const ids = Array.isArray(list) ? list.filter((id) => typeof id === 'string' && catalog.some((c) => c.id === id)) : [];
    if (!ids.includes(fallback)) ids.unshift(fallback);
    return [...new Set(ids)];
  };
  out.unlockedSkins = cleanOwned(out.unlockedSkins, KITTY_SKINS, DEFAULT_SKIN_ID);
  if (!out.unlockedSkins.includes(out.selectedSkin)) out.selectedSkin = DEFAULT_SKIN_ID;
  out.unlockedScarves = cleanOwned(out.unlockedScarves, KITTY_SCARVES, DEFAULT_SCARF_ID);
  if (!out.unlockedScarves.includes(out.selectedScarf)) out.selectedScarf = DEFAULT_SCARF_ID;

  out.schemaVersion = SAVE_SCHEMA_VERSION;
  return out;
}

/**
 * GameState 需要的平台能力：存储必需，now 可选（缺省用 Date.now）。
 * @typedef {Pick<import('../platform/adapter.js').PlatformPort, 'loadStorage' | 'saveStorage'> & { now?: () => number }} StatePlatform
 */

export class GameState {
  /** @param {StatePlatform} [platform] 不传时使用浏览器 / 小游戏的默认平台端口 */
  constructor(platform = defaultPlatform) {
    this.platform = platform;
    this.shells = 30;
    this.purrCoins = 0;
    this.pendingPurr = 0;
    this.offlineEarned = 0;
    this.rodLevel = 1;
    this.selectedHat = 'straw';
    this.unlockedHats = ['straw'];
    /** @type {Array<{uid: string, speciesId: string, cm: number, caughtAt: number}>} */
    this.aquarium = [];
    /** @type {Record<string, {count: number, maxCm: number}>} */
    this.encyclopedia = {};
    this.questDate = todayKey(this.now());
    this.dailyQuests = createDailyQuests();
    this.lastActiveAt = this.now();
    this.totalCaught = 0;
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
    this.selectedScarf = DEFAULT_SCARF_ID;
    /** @type {string[]} */
    this.unlockedScarves = [DEFAULT_SCARF_ID];

    this.load();
  }

  /** 当前时间戳（毫秒），来自平台端口 */
  now() {
    return typeof this.platform.now === 'function' ? this.platform.now() : Date.now();
  }

  load() {
    const raw = this.platform.loadStorage(SAVE_KEY);
    if (!raw || typeof raw !== 'object') return;
    const data = migrateSave(raw);
    this.shells = Number(data.shells) || 0;
    this.purrCoins = Number(data.purrCoins) || 0;
    this.pendingPurr = Number(data.pendingPurr) || 0;
    this.rodLevel = Math.max(1, Math.min(ROD_UPGRADES.length, Number(data.rodLevel) || 1));
    this.selectedHat = data.selectedHat || 'straw';
    this.unlockedHats = Array.isArray(data.unlockedHats) ? data.unlockedHats : ['straw'];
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
    this.selectedScarf = data.selectedScarf;
    this.unlockedScarves = data.unlockedScarves;

    const nowMs = this.now();
    if (data.questDate === todayKey(nowMs) && Array.isArray(data.dailyQuests)) {
      this.questDate = data.questDate;
      this.dailyQuests = data.dailyQuests;
    } else {
      this.questDate = todayKey(nowMs);
      this.dailyQuests = createDailyQuests();
    }

    // 投喂 Buff 最多比现在晚 30 分钟（防止手改存档或系统时钟回拨带来超长 Buff）
    this.feedBuffUntil = Math.min(data.feedBuffUntil, nowMs + FEED_BUFF.maxSeconds * 1000);

    const last = Number(data.lastActiveAt) || nowMs;
    const elapsedSec = Math.min(this.getOfflineCapSeconds(), Math.max(0, (nowMs - last) / 1000));
    const ratePerSec = this.computePurrPerMinute(false) / 60;
    if (elapsedSec > 15 && ratePerSec > 0) {
      // 离线时段按 [last, last + elapsedSec] 计算；其中与投喂 Buff 重叠的部分按增产后的速率结算。
      // 没有 Buff 时与 M3-01 之前的公式完全一致。
      const buffSec = Math.min(elapsedSec, Math.max(0, (this.feedBuffUntil - last) / 1000));
      const buffRatePerSec = this.computePurrPerMinute(true) / 60;
      this.offlineEarned = Math.floor((elapsedSec - buffSec) * ratePerSec + buffSec * buffRatePerSec);
      this.pendingPurr += this.offlineEarned;
    }
    this.lastActiveAt = nowMs;
    this.syncAquariumQuest();
    // 老玩家的图鉴进度已达标时，读档即解锁对应海域
    this.refreshBiomeUnlocks();
  }

  save() {
    this.lastActiveAt = this.now();
    this.platform.saveStorage(SAVE_KEY, {
      schemaVersion: SAVE_SCHEMA_VERSION,
      shells: this.shells,
      purrCoins: this.purrCoins,
      pendingPurr: this.pendingPurr,
      rodLevel: this.rodLevel,
      selectedHat: this.selectedHat,
      unlockedHats: this.unlockedHats,
      aquarium: this.aquarium,
      encyclopedia: this.encyclopedia,
      questDate: this.questDate,
      dailyQuests: this.dailyQuests,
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
      selectedScarf: this.selectedScarf,
      unlockedScarves: this.unlockedScarves,
    });
  }

  getCurrentRod() {
    return ROD_UPGRADES[this.rodLevel - 1] || ROD_UPGRADES[0];
  }

  getNextRod() {
    return ROD_UPGRADES[this.rodLevel] || null;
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
    if (this.aquarium.length === 0) return 0;
    let base = 0;
    for (const fish of this.aquarium) {
      const sp = getSpeciesById(fish.speciesId);
      const sizeFactor = 0.85 + 0.35 * ((fish.cm - sp.minCm) / Math.max(1, sp.maxCm - sp.minCm));
      base += sp.purrPerMin * sizeFactor;
    }
    const bonus =
      this.getActiveBonds().reduce((sum, b) => sum + b.purrBonus, 0) +
      (this.getEquippedDecor()?.purrBonus || 0) +
      (withFeedBuff ? FEED_BUFF.purrBonus : 0);
    return Math.round(base * (1 + bonus));
  }

  getRareChanceBonus() {
    const rodBonus = this.getCurrentRod().rareBonus;
    const bondBonus = this.getActiveBonds().reduce((sum, b) => sum + b.rareBonus, 0);
    return rodBonus + bondBonus + (this.getEquippedDecor()?.rareBonus || 0);
  }

  getShellBonus() {
    return this.getActiveBonds().reduce((sum, b) => sum + b.shellBonus, 0);
  }

  /** @param {number} dtSeconds */
  tickPassivePurr(dtSeconds) {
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
    this.save();
    return amount;
  }

  /**
   * 登记一条刚钓起的猫猫鱼到图鉴和每日任务
   * @param {string} speciesId
   * @param {number} cm
   */
  recordCatch(speciesId, cm) {
    const sp = getSpeciesById(speciesId);
    const prev = this.encyclopedia[speciesId];
    const isNew = !prev;
    const isRecord = !prev || cm > prev.maxCm;
    this.encyclopedia[speciesId] = {
      count: (prev?.count || 0) + 1,
      maxCm: Math.max(prev?.maxCm || 0, cm),
    };
    this.totalCaught += 1;

    for (const q of this.dailyQuests) {
      if (q.id === 'q_catch_3') q.progress = Math.min(q.target, q.progress + 1);
      if (q.id === 'q_rare_1' && sp.rarity !== 'common') q.progress = Math.min(q.target, q.progress + 1);
    }

    const shellValue = Math.round(
      sp.baseShells * (0.9 + 0.3 * ((cm - sp.minCm) / Math.max(1, sp.maxCm - sp.minCm))) * (1 + this.getShellBonus())
    );
    const newlyUnlockedBiomes = this.refreshBiomeUnlocks();
    this.save();
    const foodValue = getReleaseFoodReward(sp.rarity);
    return { isNew, isRecord, shellValue, foodValue, newlyUnlockedBiomes };
  }

  /** @param {string} speciesId @param {number} cm */
  addToAquarium(speciesId, cm) {
    if (this.aquarium.length >= this.getAquariumCapacity()) return false;
    const nowMs = this.now();
    this.aquarium.push({
      uid: `${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      speciesId,
      cm,
      caughtAt: nowMs,
    });
    this.syncAquariumQuest();
    this.save();
    return true;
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
    const q = this.dailyQuests.find((item) => item.id === 'q_aquarium_2');
    if (q) q.progress = Math.min(q.target, this.aquarium.length);
  }

  upgradeRod() {
    const next = this.getNextRod();
    if (!next) return false;
    if (this.shells < next.costShells || this.purrCoins < next.costPurr) return false;
    this.shells -= next.costShells;
    this.purrCoins -= next.costPurr;
    this.rodLevel = next.level;
    this.save();
    return true;
  }

  /** @param {string} hatId */
  buyOrEquipHat(hatId) {
    const hat = KITTY_HATS.find((h) => h.id === hatId);
    if (!hat) return false;
    if (this.unlockedHats.includes(hatId)) {
      this.selectedHat = hatId;
      this.save();
      return true;
    }
    if (this.purrCoins < hat.costPurr) return false;
    this.purrCoins -= hat.costPurr;
    this.unlockedHats.push(hatId);
    this.selectedHat = hatId;
    this.save();
    return true;
  }

  /** @param {string} questId */
  claimQuest(questId) {
    const q = this.dailyQuests.find((item) => item.id === questId);
    if (!q || q.claimed || q.progress < q.target) return false;
    q.claimed = true;
    this.shells += q.rewardShells;
    this.purrCoins += q.rewardPurr;
    this.save();
    return true;
  }

  getDiscoveredCount() {
    return Object.keys(this.encyclopedia).length;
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
      if (!biome.unlock || this.isBiomeUnlocked(biome.id)) continue;
      if (discovered >= biome.unlock.discovered) {
        this.unlockedBiomes.push(biome.id);
        added.push(biome.id);
      }
    }
    return added;
  }

  /**
   * 花贝壳币解锁海域。已解锁、id 无效或贝壳币不足时返回 false。
   * @param {string} biomeId
   */
  unlockBiomeWithShells(biomeId) {
    const biome = getBiomeById(biomeId);
    if (!biome || !biome.unlock || this.isBiomeUnlocked(biomeId)) return false;
    if (this.shells < biome.unlock.costShells) return false;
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
    return getBaitById(this.selectedBaitId) || /** @type {import('./catfishData.js').Bait} */ (getBaitById(DEFAULT_BAIT_ID));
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
    return getWeatherAt(this.now()).weather;
  }

  /** 当前天气及距离下次切换的秒数、下一个天气 */
  getCurrentWeatherInfo() {
    return getWeatherAt(this.now());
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

  // ---------- M3-01 小猫皮肤与配饰 ----------

  /**
   * 通用的“已拥有就换上，没有就花咕噜币买下并换上”。
   * @param {{ id: string, costPurr: number }[]} catalog
   * @param {'unlockedSkins' | 'unlockedScarves'} ownedKey
   * @param {'selectedSkin' | 'selectedScarf'} selectedKey
   * @param {string} id
   */
  buyOrEquipCosmetic(catalog, ownedKey, selectedKey, id) {
    const item = catalog.find((c) => c.id === id);
    if (!item) return false;
    if (!this[ownedKey].includes(id)) {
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

  /** @param {string} scarfId `none` 表示摘下配饰 */
  buyOrEquipScarf(scarfId) {
    return this.buyOrEquipCosmetic(KITTY_SCARVES, 'unlockedScarves', 'selectedScarf', scarfId);
  }

  getSelectedSkin() {
    return KITTY_SKINS.find((k) => k.id === this.selectedSkin) || KITTY_SKINS[0];
  }

  getSelectedScarf() {
    return KITTY_SCARVES.find((k) => k.id === this.selectedScarf) || KITTY_SCARVES[0];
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
    const shells = Math.max(0, Math.floor(Number(result.shellValue) || 0));
    const food = Math.max(0, Math.floor(Number(result.foodValue) || 0));
    result.released = true;
    this.shells += shells;
    this.fishFood += food;
    this.save();
    return { shells, food };
  }

  /** 花贝壳币买一包鱼粮 */
  buyFishFood() {
    if (this.shells < FISH_FOOD_PACK.costShells || this.purrCoins < FISH_FOOD_PACK.costPurr) return false;
    this.shells -= FISH_FOOD_PACK.costShells;
    this.purrCoins -= FISH_FOOD_PACK.costPurr;
    this.fishFood += FISH_FOOD_PACK.amount;
    this.save();
    return true;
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
    this.save();
    return true;
  }
}
