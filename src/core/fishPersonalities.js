export const FISH_PERSONALITIES = Object.freeze({
  shy: '害羞',
  greedy: '贪吃',
  playful: '爱玩',
  lazy: '慵懒',
  curious: '好奇',
  clingy: '黏人',
});

const IDS = Object.keys(FISH_PERSONALITIES);
const RARITY_TIER = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };

export function rollFishPersonality(rarity, rng = Math.random) {
  const tier = RARITY_TIER[rarity] ?? 0;
  const weights = [24, 22, 19, 17, 12 + tier * 3, 6 + tier * 4];
  let roll = rng() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return IDS[i];
  }
  return IDS[IDS.length - 1];
}

export function sanitizeFishPersonality(value, uid, rarity) {
  if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(FISH_PERSONALITIES, value)) return value;
  let hash = 2166136261;
  for (const char of uid) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  return rollFishPersonality(rarity, () => (hash >>> 0) / 4294967296);
}
