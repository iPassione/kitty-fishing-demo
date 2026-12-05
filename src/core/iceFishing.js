export const FJORD_ID = 'aurora_fjord';
export const ICE_SLIDE_SECONDS = 0.28;
/**
 * 冰钓数值（CLAUDE-06）：每钓一竿这个洞冻一级（最多 maxLevel 级）；不钓的洞每 thawSeconds 秒化开一级；
 * 落水时洞口每冻一级，等鱼时间 × (1 + waitPerLevel)。远洞的珍稀以上权重见 ICE_HOLES[].rareWeight。
 * 目标：一直钓同一个洞，比三个洞换着钓的效率低约 20~30%（tools/sim/iceCheck.mjs）。
 */
export const ICE_FEEL = Object.freeze({ maxLevel: 3, thawSeconds: 22, waitPerLevel: 0.35 });
const THAW_SECONDS = ICE_FEEL.thawSeconds;

export const ICE_HOLES = Object.freeze([
  Object.freeze({ distance: 0.18, x: 0.61, y: 0.69, width: 0.152, rareWeight: 1 }),
  Object.freeze({ distance: 0.49, x: 0.84, y: 0.61, width: 0.125, rareWeight: 1.13 }),
  Object.freeze({ distance: 0.82, x: 0.69, y: 0.51, width: 0.099, rareWeight: 1.28 }),
]);

export function getIceHoleIndex(distance) {
  return ICE_HOLES.reduce((nearest, hole, index) =>
    Math.abs(distance - hole.distance) < Math.abs(distance - ICE_HOLES[nearest].distance) ? index : nearest, 0);
}

export function getIceLevel(hole, time) {
  if (!hole) return 0;
  return Math.max(0, hole.level - Math.floor(Math.max(0, time - hole.lastCast) / THAW_SECONDS));
}

export function chillIceHole(hole, time) {
  const previousLevel = getIceLevel(hole, time);
  return { level: Math.min(ICE_FEEL.maxLevel, previousLevel + 1), previousLevel, lastCast: time };
}

export function getIceWaitMultiplier(level) {
  return 1 + level * ICE_FEEL.waitPerLevel;
}

export function getIceSpeciesMultiplier(index, rarity) {
  if (['epic', 'legendary', 'mythic'].includes(rarity)) return ICE_HOLES[index]?.rareWeight ?? 1;
  return 1;
}
