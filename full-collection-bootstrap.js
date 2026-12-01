import { GameState } from './src/core/gameState.js';
import {
  AQUARIUM_DECORS,
  BAITS,
  BIOMES,
  CATFISH_SPECIES,
  COLLECTION_MILESTONES,
  KITTY_HATS,
  KITTY_SCARVES,
  KITTY_SKINS,
  MAX_AQUARIUM_SLOTS,
  ROD_UPGRADES,
  SHOWCASE,
  getGiantCm,
} from './src/core/catfishData.js';

const saveKey = 'kitty_fishing_save_v1';
const seedKey = 'kitty_fishing_full_collection_seed_v1';
const backupKey = 'kitty_fishing_save_v1_before_full_collection';

function inspectFullCollection(state) {
  const progress = state.getCollectionProgress();
  const discovered = CATFISH_SPECIES.filter((species) => state.encyclopedia[species.id]).length;
  const allUnlocked = state.unlockedBiomes.length === BIOMES.length
    && state.unlockedSkins.length === KITTY_SKINS.length
    && state.unlockedHats.length === KITTY_HATS.length
    && state.unlockedScarves.length === KITTY_SCARVES.length
    && state.unlockedDecors.length === AQUARIUM_DECORS.length;

  return {
    discovered,
    totalSpecies: CATFISH_SPECIES.length,
    stars: progress.stars,
    totalStars: progress.total,
    allUnlocked,
  };
}

export function prepareFullCollectionSave() {
  if (localStorage.getItem(seedKey) === 'v1') return;

  const previousSave = localStorage.getItem(saveKey);
  if (previousSave && !localStorage.getItem(backupKey)) {
    localStorage.setItem(backupKey, previousSave);
  }

  try {
    localStorage.removeItem(saveKey);
    const state = new GameState();
    const now = Date.now();
    const fishRecord = (species, index, prefix, golden) => ({
      uid: `${prefix}_${index}_${species.id}`,
      speciesId: species.id,
      cm: getGiantCm(species),
      caughtAt: now - (index + 1) * 3_600_000,
      fedAt: 0,
      ...(golden ? { golden: true } : {}),
    });

    state.shells = 999_999_999;
    state.purrCoins = 999_999_999;
    state.pendingPurr = 0;
    state.totalCaught = CATFISH_SPECIES.length;
    state.rodLevel = ROD_UPGRADES.length;
    state.unlockedBiomes = BIOMES.map((item) => item.id);
    state.currentBiomeId = BIOMES[BIOMES.length - 1].id;
    state.baitInventory = Object.fromEntries(
      BAITS.filter((item) => item.consumable).map((item) => [item.id, 999]),
    );
    state.selectedBaitId = BAITS[BAITS.length - 1].id;
    state.unlockedHats = KITTY_HATS.map((item) => item.id);
    state.selectedHat = KITTY_HATS[0].id;
    state.unlockedSkins = KITTY_SKINS.map((item) => item.id);
    state.selectedSkin = KITTY_SKINS[0].id;
    state.unlockedScarves = KITTY_SCARVES.map((item) => item.id);
    state.selectedScarf = KITTY_SCARVES[0].id;
    state.unlockedDecors = AQUARIUM_DECORS.map((item) => item.id);
    state.equippedDecorId = AQUARIUM_DECORS[0].id;
    state.aquariumCapacity = MAX_AQUARIUM_SLOTS;
    state.fishFood = 999;
    state.encyclopedia = Object.fromEntries(CATFISH_SPECIES.map((species) => [species.id, {
      count: 1,
      maxCm: species.maxCm,
      huge: true,
      giant: true,
      golden: 1,
    }]));
    state.collectionMilestones = COLLECTION_MILESTONES.length;
    state.aquarium = CATFISH_SPECIES.slice(0, MAX_AQUARIUM_SLOTS)
      .map((species, index) => fishRecord(species, index, 'tank', index === 0));
    state.showcaseSlots = SHOWCASE.maxSlots;
    state.showcase = CATFISH_SPECIES.slice(0, SHOWCASE.maxSlots)
      .map((species, index) => fishRecord(species, index, 'showcase', true));
    state.save();

    const restored = new GameState();
    const result = inspectFullCollection(restored);
    if (result.discovered !== result.totalSpecies
      || result.stars !== result.totalStars
      || !result.allUnlocked) {
      throw new Error(
        `Full collection check failed: ${result.discovered}/${result.totalSpecies} species, `
        + `${result.stars}/${result.totalStars} stars.`,
      );
    }

    localStorage.setItem(seedKey, 'v1');
    console.info('[full-collection] Ready.', result);
  } catch (error) {
    if (previousSave === null) localStorage.removeItem(saveKey);
    else localStorage.setItem(saveKey, previousSave);
    throw error;
  }
}
