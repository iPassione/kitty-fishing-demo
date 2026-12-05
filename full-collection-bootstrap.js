import { GameState } from './src/core/gameState.js?v=e72585b2';
import { defaultPlatform } from './src/platform/adapter.js?v=e72585b2';
import { ACHIEVEMENTS } from './src/core/achievements.js?v=e72585b2';
import { getFishStoryRows } from './src/core/fishStories.js?v=e72585b2';
import {
  AQUARIUM_DECORS, BAITS, BASKET_UPGRADES, BIOMES, CATFISH_SPECIES,
  COLLECTION_MILESTONES, KITTY_ACCESSORIES, KITTY_SKINS, MAX_AQUARIUM_SLOTS,
  ROD_UPGRADES, SHOWCASE, getGiantCm,
} from './src/core/catfishData.js?v=e72585b2';

const saveKey = 'kitty_fishing_save_v1';
const seedKey = 'kitty_fishing_full_collection_seed_v1';
const seedVersion = 'v4';
const backupKey = 'kitty_fishing_save_v1_before_full_collection';
const upgradeBackupKey = 'kitty_fishing_save_v1_before_full_collection_v4';
const fullBalance = 999999999;

function fishRecord(species, index, prefix, golden) {
  return {
    uid: prefix + '_' + index + '_' + species.id,
    speciesId: species.id,
    cm: getGiantCm(species),
    caughtAt: Date.now() - (index + 1) * 3600000,
    fedAt: 0,
    ...(golden ? { golden: true } : {}),
  };
}

function applyFullCollection(state) {
  state.shells = Math.max(Number(state.shells) || 0, fullBalance);
  state.purrCoins = Math.max(Number(state.purrCoins) || 0, fullBalance);
  state.rodLevel = Math.max(state.rodLevel, ROD_UPGRADES.length);
  state.basketLevel = Math.max(state.basketLevel, BASKET_UPGRADES.length);
  state.totalCaught = Math.max(state.totalCaught, 1000, CATFISH_SPECIES.length);

  state.unlockedBiomes = BIOMES.map((biome) => biome.id);
  state.currentBiomeId = BIOMES[BIOMES.length - 1].id;
  state.baitInventory = Object.fromEntries(
    BAITS.filter((bait) => bait.consumable).map((bait) => [bait.id, 999]),
  );
  state.selectedBaitId = BAITS[BAITS.length - 1].id;
  state.unlockedSkins = KITTY_SKINS.map((skin) => skin.id);
  state.unlockedDecors = AQUARIUM_DECORS.map((decor) => decor.id);
  state.equippedDecorId = state.equippedDecorId && state.unlockedDecors.includes(state.equippedDecorId)
    ? state.equippedDecorId
    : (AQUARIUM_DECORS[0]?.id ?? null);

  for (const [slot, items] of Object.entries(KITTY_ACCESSORIES)) {
    const ids = items.map((item) => item.id);
    const current = state.accessories[slot];
    const equipped = ids.includes(current?.equipped)
      ? current.equipped
      : (slot === 'head' ? 'straw' : null);
    state.accessories[slot] = { equipped, unlocked: ids };
  }

  state.aquariumCapacity = MAX_AQUARIUM_SLOTS;
  state.fishFood = Math.max(state.fishFood, 999);
  state.encyclopedia = Object.fromEntries(CATFISH_SPECIES.map((species) => {
    const previous = state.encyclopedia[species.id] || {};
    return [species.id, {
      ...previous,
      count: Math.max(30, Number(previous.count) || 0),
      maxCm: Math.max(species.maxCm, Number(previous.maxCm) || 0),
      huge: true,
      giant: true,
      golden: Math.max(1, Number(previous.golden) || 0),
    }];
  }));
  state.collectionMilestones = COLLECTION_MILESTONES.length;
  state.showcaseSlots = SHOWCASE.maxSlots;

  if (!state.aquarium.length) {
    state.aquarium = CATFISH_SPECIES.slice(0, MAX_AQUARIUM_SLOTS)
      .map((species, index) => fishRecord(species, index, 'tank', index === 0));
  }
  if (!state.showcase.length) {
    state.showcase = CATFISH_SPECIES.slice(0, SHOWCASE.maxSlots)
      .map((species, index) => fishRecord(species, index, 'showcase', true));
  }

  const achievementIds = ACHIEVEMENTS.map((achievement) => achievement.id);
  state.achievements.earned = achievementIds;
  state.achievements.claimed = achievementIds;
  state.achievements.title = ACHIEVEMENTS.find((achievement) => achievement.title)?.id ?? null;
  for (const metric of Object.keys(state.achievements.counters)) {
    const target = Math.max(0, ...ACHIEVEMENTS
      .filter((achievement) => achievement.metric === metric)
      .map((achievement) => achievement.target));
    state.achievements.counters[metric] = Math.max(state.achievements.counters[metric] || 0, target);
  }
  state.achievements.dailyCaught = Math.max(state.achievements.dailyCaught, 50);
  state.achievements.dailyBest = Math.max(state.achievements.dailyBest, 50);
}

function inspectFullCollection(state) {
  const progress = state.getCollectionProgress();
  const discovered = CATFISH_SPECIES.filter((species) => state.encyclopedia[species.id]).length;
  const allUnlocked = state.unlockedBiomes.length === BIOMES.length
    && state.unlockedSkins.length === KITTY_SKINS.length
    && state.unlockedDecors.length === AQUARIUM_DECORS.length
    && Object.entries(KITTY_ACCESSORIES).every(([slot, items]) =>
      state.accessories[slot]?.unlocked.length === items.length);

  return {
    discovered,
    totalSpecies: CATFISH_SPECIES.length,
    stars: progress.stars,
    totalStars: progress.total,
    stories: CATFISH_SPECIES.flatMap((species) =>
      getFishStoryRows(species.id, state.encyclopedia[species.id]?.count).map((row) => row.remaining === 0),
    ).filter(Boolean).length,
    totalStories: CATFISH_SPECIES.reduce((total, species) =>
      total + getFishStoryRows(species.id, 0).length, 0,
    ),
    allUnlocked,
    achievements: state.achievements.claimed.length,
    totalAchievements: ACHIEVEMENTS.length,
  };
}

export function prepareFullCollectionSave() {
  if (localStorage.getItem(seedKey) === seedVersion) return;

  const previousSave = localStorage.getItem(saveKey);
  const upgradingFullSave = ['v1', 'v2', 'v3'].includes(localStorage.getItem(seedKey));
  if (previousSave && upgradingFullSave && !localStorage.getItem(upgradeBackupKey)) {
    localStorage.setItem(upgradeBackupKey, previousSave);
  } else if (previousSave && !upgradingFullSave && !localStorage.getItem(backupKey)) {
    localStorage.setItem(backupKey, previousSave);
  }

  try {
    if (!upgradingFullSave) localStorage.removeItem(saveKey);
    const state = new GameState(defaultPlatform);
    applyFullCollection(state);
    state.save();

    const restored = new GameState(defaultPlatform);
    const result = inspectFullCollection(restored);
    if (result.discovered !== result.totalSpecies
      || result.stars !== result.totalStars
      || result.stories !== result.totalStories
      || !result.allUnlocked
      || result.achievements !== result.totalAchievements) {
      throw new Error(
        'Full collection check failed: '
        + result.discovered + '/' + result.totalSpecies + ' species, '
        + result.stars + '/' + result.totalStars + ' stars, '
        + result.stories + '/' + result.totalStories + ' stories, '
        + result.achievements + '/' + result.totalAchievements + ' achievements.',
      );
    }

    localStorage.setItem(seedKey, seedVersion);
    console.info('[full-collection] Ready.', result);
  } catch (error) {
    if (previousSave === null) localStorage.removeItem(saveKey);
    else localStorage.setItem(saveKey, previousSave);
    throw error;
  }
}
