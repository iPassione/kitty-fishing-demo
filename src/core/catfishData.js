// @ts-check
/**
 * 猫猫鱼图鉴、羁绊、逗猫竿与装扮配置表
 * 方便后续交给 GPT / Claude 批量扩充 30~50 种喵鱼与新海域。
 */

export const RARITY_META = {
  common: { label: '普通', color: '#8d7b68', bg: '#f4ede2', stars: '★' },
  rare: { label: '稀有', color: '#4b86b4', bg: '#e6f2fa', stars: '★★' },
  epic: { label: '珍稀', color: '#9b6bb3', bg: '#f3e8fa', stars: '★★★' },
  legendary: { label: '传说', color: '#d98c2b', bg: '#fff4d9', stars: '★★★★' },
};

/** @typedef {'common'|'rare'|'epic'|'legendary'} Rarity */

/**
 * @typedef {Object} CatfishSpecies
 * @property {string} id
 * @property {string} name
 * @property {Rarity} rarity
 * @property {number} weight - 抽取基础权重
 * @property {number} minCm
 * @property {number} maxCm
 * @property {number} baseShells - 温柔放生可获贝壳币
 * @property {number} purrPerMin - 放入生态缸每分钟产出咕噜币
 * @property {number} difficulty - 遛鱼难度 1~5
 * @property {string[]} [preferredWeathers] - 偏好天气 id（见 weatherSystem.js）；当前天气匹配时抽取权重乘以 weatherWeightMult
 * @property {number} [weatherWeightMult] - 偏好天气下的权重倍率，省略时为 DEFAULT_WEATHER_WEIGHT_MULT
 * @property {string[]} [biomes] - 出没海域 id（见 BIOMES）；省略时视为全部海域都会出现
 * @property {Partial<import('./fishBehavior.js').FishBehavior>} [behavior] - 遛鱼移动行为；省略时为平稳游动 'glide'。
 *   只需写 type 和想覆盖的参数，其余取 fishBehavior.js 的 BEHAVIOR_DEFAULTS。
 * @property {string} quote - 绘本趣味语录
 * @property {'goldfish'|'clown'|'carp'|'koi'|'puffer'|'eel'|'jelly'|'lantern'} shape
 * @property {string} bodyColor
 * @property {string} accentColor
 * @property {string} finColor
 */

/** @type {CatfishSpecies[]} */
export const CATFISH_SPECIES = [
  {
    id: 'orange_goldfish',
    name: '大橘胖头鱼',
    rarity: 'common',
    weight: 34,
    minCm: 18,
    maxCm: 36,
    baseShells: 15,
    purrPerMin: 6,
    difficulty: 1.1,
    biomes: ['dandelion_creek'],
    behavior: { type: 'glide' },
    quote: '“浮在水面不动，全靠引力下沉。”',
    shape: 'goldfish',
    bodyColor: '#f4a261',
    accentColor: '#d97634',
    finColor: '#f8c89a',
  },
  {
    id: 'tuxedo_clown',
    name: '奶牛小丑鱼',
    rarity: 'common',
    weight: 30,
    minCm: 14,
    maxCm: 28,
    baseShells: 18,
    purrPerMin: 7,
    difficulty: 1.4,
    biomes: ['dandelion_creek', 'sakura_lake'],
    behavior: { type: 'dart', cruiseSpeedScale: 0.7, dashInterval: [2.2, 3.2], telegraph: 0.5, dashDistance: [0.22, 0.3], dashRate: 5 },
    quote: '“水里的拆家小能手，最爱追毛线球。”',
    shape: 'clown',
    bodyColor: '#fffaf0',
    accentColor: '#3d352e',
    finColor: '#f08a5d',
  },
  {
    id: 'tabby_carp',
    name: '狸花小鲫鱼',
    rarity: 'common',
    weight: 28,
    minCm: 16,
    maxCm: 32,
    baseShells: 20,
    purrPerMin: 8,
    difficulty: 1.5,
    biomes: ['dandelion_creek', 'sakura_lake'],
    behavior: { type: 'pauseTurn', pause: [0.6, 1.0] },
    quote: '“警惕性极高，但闻到猫薄荷就秒破功。”',
    shape: 'carp',
    bodyColor: '#c4b49a',
    accentColor: '#6d5d4b',
    finColor: '#dfd3be',
  },
  {
    id: 'calico_koi',
    name: '三花锦鲤',
    rarity: 'rare',
    weight: 16,
    minCm: 28,
    maxCm: 52,
    baseShells: 42,
    purrPerMin: 16,
    difficulty: 2.3,
    biomes: ['dandelion_creek', 'sakura_lake'],
    behavior: { type: 'glide' },
    quote: '“听说摸一下它的尾巴，今天会走好运。”',
    shape: 'koi',
    bodyColor: '#fff8ec',
    accentColor: '#e76f51',
    finColor: '#f4c095',
  },
  {
    id: 'sphynx_puffer',
    name: '无毛猫河豚',
    rarity: 'rare',
    weight: 14,
    minCm: 15,
    maxCm: 30,
    baseShells: 46,
    purrPerMin: 18,
    difficulty: 2.6,
    biomes: ['dandelion_creek', 'starlight_sea'],
    behavior: { type: 'pauseTurn', travel: [0.24, 0.36], pause: [0.7, 1.1], moveSpeedScale: 1.2 },
    quote: '“一被哄上岸就气鼓鼓，其实很想被摸头。”',
    shape: 'puffer',
    bodyColor: '#f3c6b6',
    accentColor: '#d99b88',
    finColor: '#fae0d6',
  },
  {
    id: 'siamese_eel',
    name: '暹罗电鳗',
    rarity: 'rare',
    weight: 12,
    minCm: 40,
    maxCm: 78,
    baseShells: 55,
    purrPerMin: 21,
    difficulty: 3.0,
    biomes: ['sakura_lake', 'starlight_sea'],
    behavior: { type: 'dart' },
    quote: '“水温越低，脸越黑。”',
    shape: 'eel',
    bodyColor: '#f2e6d0',
    accentColor: '#4e3b31',
    finColor: '#b7d5e5',
  },
  {
    id: 'ragdoll_jelly',
    name: '布偶水母',
    rarity: 'epic',
    weight: 7,
    minCm: 22,
    maxCm: 44,
    baseShells: 95,
    purrPerMin: 36,
    difficulty: 3.6,
    biomes: ['sakura_lake', 'starlight_sea'],
    behavior: { type: 'glide' },
    quote: '“在水里像一朵会飘动的奶油云。”',
    shape: 'jelly',
    bodyColor: '#fffbf2',
    accentColor: '#98c1d9',
    finColor: '#d8eef8',
  },
  {
    id: 'blackcat_lantern',
    name: '黑猫灯笼鱼',
    rarity: 'legendary',
    weight: 3.5,
    minCm: 30,
    maxCm: 66,
    baseShells: 180,
    purrPerMin: 68,
    difficulty: 4.3,
    biomes: ['starlight_sea'],
    behavior: { type: 'dart', dashInterval: [2.0, 3.0], telegraph: 0.45, dashDistance: [0.24, 0.34], dashRate: 6 },
    quote: '“夜里迷路时，跟着它的暖光就能回家。”',
    shape: 'lantern',
    bodyColor: '#3a3238',
    accentColor: '#ffd166',
    finColor: '#5c525a',
  },
  // ---- M2-02 首批扩充喵鱼：分布在樱花湖与星光海，shape 复用现有 8 种形态 ----
  {
    id: 'bluecat_trout',
    name: '蓝猫樱花鳟',
    rarity: 'common',
    weight: 26,
    minCm: 20,
    maxCm: 38,
    baseShells: 24,
    purrPerMin: 9,
    difficulty: 1.6,
    quote: '“花瓣落在头顶也懒得甩，反正很好看。”',
    shape: 'carp',
    bodyColor: '#9fb3c8',
    accentColor: '#6f849b',
    finColor: '#f6c6d0',
    biomes: ['sakura_lake'],
    behavior: { type: 'glide' },
  },
  {
    id: 'mainecoon_catfish',
    name: '缅因大胡子鲶',
    rarity: 'rare',
    weight: 13,
    minCm: 45,
    maxCm: 90,
    baseShells: 58,
    purrPerMin: 22,
    difficulty: 2.8,
    quote: '“胡子比身子还威风，其实胆子很小。”',
    shape: 'eel',
    bodyColor: '#a7825f',
    accentColor: '#5e4632',
    finColor: '#d9bc96',
    biomes: ['sakura_lake'],
    behavior: { type: 'pauseTurn', travel: [0.28, 0.4], pause: [0.7, 1.0], moveSpeedScale: 1.0 },
  },
  {
    id: 'persian_angelfish',
    name: '波斯神仙鱼',
    rarity: 'epic',
    weight: 6,
    minCm: 24,
    maxCm: 46,
    baseShells: 100,
    purrPerMin: 38,
    difficulty: 3.4,
    quote: '“只在樱花最盛的那一刻，才肯赏脸露面。”',
    shape: 'koi',
    bodyColor: '#fff4f6',
    accentColor: '#e8a1b4',
    finColor: '#fbd9e2',
    biomes: ['sakura_lake'],
    behavior: { type: 'pauseTurn', pause: [0.6, 0.9] },
  },
  {
    id: 'fold_moonfish',
    name: '折耳月光鱼',
    rarity: 'common',
    weight: 26,
    minCm: 16,
    maxCm: 30,
    baseShells: 30,
    purrPerMin: 11,
    difficulty: 1.8,
    quote: '“耳朵折起来，是为了把月光藏好。”',
    shape: 'puffer',
    bodyColor: '#dfe3ee',
    accentColor: '#8f97b5',
    finColor: '#f3f0d8',
    biomes: ['starlight_sea'],
    behavior: { type: 'glide' },
  },
  {
    id: 'abyssinian_comet',
    name: '阿比彗星鳗',
    rarity: 'epic',
    weight: 6,
    minCm: 50,
    maxCm: 96,
    baseShells: 110,
    purrPerMin: 40,
    difficulty: 3.8,
    quote: '“一眨眼就窜过半个夜空，尾巴还在发光。”',
    shape: 'eel',
    bodyColor: '#c98a4b',
    accentColor: '#7a4a24',
    finColor: '#ffe3a3',
    biomes: ['starlight_sea'],
    behavior: { type: 'dart', dashInterval: [2.0, 3.0], telegraph: 0.45, dashDistance: [0.24, 0.34], dashRate: 6 },
  },
  {
    id: 'silver_star_whale',
    name: '银渐层星鲸',
    rarity: 'legendary',
    weight: 3,
    minCm: 80,
    maxCm: 150,
    baseShells: 200,
    purrPerMin: 72,
    difficulty: 4.5,
    quote: '“它打一个哈欠，海面就落下一场流星雨。”',
    shape: 'goldfish',
    bodyColor: '#c9ccd6',
    accentColor: '#7d8294',
    finColor: '#eef1f8',
    biomes: ['starlight_sea'],
    behavior: { type: 'pauseTurn', travel: [0.26, 0.38], pause: [0.55, 0.8], moveSpeedScale: 0.95 },
  },
  // ---- M2-04 天气特色喵鱼：平时也能钓到，偏好天气时出现率约 ×2.4 ----
  {
    id: 'frog_raincoat_cat',
    name: '青蛙雨衣喵鱼',
    rarity: 'rare',
    weight: 9,
    minCm: 18,
    maxCm: 34,
    baseShells: 45,
    purrPerMin: 17,
    difficulty: 2.2,
    quote: '“雨衣是新买的，一定要在下雨天穿出来给大家看。”',
    shape: 'puffer',
    bodyColor: '#a5d36f',
    accentColor: '#4e7d32',
    finColor: '#f2d16b',
    biomes: ['dandelion_creek', 'sakura_lake'],
    preferredWeathers: ['rainy'],
    behavior: { type: 'pauseTurn', travel: [0.24, 0.36], pause: [0.6, 0.9] },
  },
  {
    id: 'sunflower_ginger',
    name: '向日葵橘猫鱼',
    rarity: 'common',
    weight: 14,
    minCm: 20,
    maxCm: 38,
    baseShells: 22,
    purrPerMin: 9,
    difficulty: 1.3,
    quote: '“哪边太阳大，就把肚皮翻向哪边。”',
    shape: 'goldfish',
    bodyColor: '#f6c445',
    accentColor: '#d98c2b',
    finColor: '#fff0b3',
    biomes: ['dandelion_creek'],
    preferredWeathers: ['sunny'],
    behavior: { type: 'glide' },
  },
  {
    id: 'milktea_sunset_carp',
    name: '晚霞奶茶鲤',
    rarity: 'rare',
    weight: 9,
    minCm: 26,
    maxCm: 48,
    baseShells: 52,
    purrPerMin: 20,
    difficulty: 2.6,
    quote: '“晚霞一出来就变甜，太阳一落山就变回原味。”',
    shape: 'carp',
    bodyColor: '#e9c39b',
    accentColor: '#b07a4f',
    finColor: '#f7a072',
    biomes: ['sakura_lake'],
    preferredWeathers: ['sunset'],
    behavior: { type: 'dart', cruiseSpeedScale: 0.7, telegraph: 0.45, dashDistance: [0.22, 0.32], dashRate: 6 },
  },
  {
    id: 'nebula_bombay',
    name: '星云孟买鱼',
    rarity: 'epic',
    weight: 5,
    minCm: 30,
    maxCm: 60,
    baseShells: 120,
    purrPerMin: 42,
    difficulty: 3.7,
    quote: '“黑得看不见，只有眼睛里装着一整片星云。”',
    shape: 'lantern',
    bodyColor: '#2f2a3f',
    accentColor: '#b39ddb',
    finColor: '#6a5f8c',
    biomes: ['starlight_sea'],
    preferredWeathers: ['starry'],
    behavior: { type: 'pauseTurn', pause: [0.55, 0.85] },
  },
];

export const AQUARIUM_BONDS = [
  {
    id: 'lucky_chonks',
    name: '招财双胖',
    requiredIds: ['orange_goldfish', 'calico_koi'],
    desc: '生态缸咕噜币产出 +25%',
    purrBonus: 0.25,
    rareBonus: 0,
    shellBonus: 0,
  },
  {
    id: 'midnight_glow',
    name: '午夜星光',
    requiredIds: ['blackcat_lantern', 'ragdoll_jelly'],
    desc: '稀有喵鱼出现概率 +12%',
    purrBonus: 0,
    rareBonus: 0.12,
    shellBonus: 0,
  },
  {
    id: 'drama_duo',
    name: '戏精搭档',
    requiredIds: ['sphynx_puffer', 'tuxedo_clown'],
    desc: '温柔放生贝壳币 +20%',
    purrBonus: 0,
    rareBonus: 0,
    shellBonus: 0.2,
  },
  {
    id: 'sakura_tea_party',
    name: '樱花下午茶',
    requiredIds: ['bluecat_trout', 'persian_angelfish'],
    desc: '生态缸咕噜币产出 +20%',
    purrBonus: 0.2,
    rareBonus: 0,
    shellBonus: 0,
  },
  {
    id: 'starlit_lullaby',
    name: '星夜摇篮曲',
    requiredIds: ['fold_moonfish', 'silver_star_whale'],
    desc: '温柔放生贝壳币 +25%',
    purrBonus: 0,
    rareBonus: 0,
    shellBonus: 0.25,
  },
];

/**
 * 童话海域（M2-02）。
 * unlock 为 null 表示默认解锁；否则满足任一条件即可：图鉴种类数达到 discovered（自动解锁），
 * 或花费 costShells 贝壳币手动解锁。海域之间没有前后置要求。
 * @typedef {{ id: string, name: string, desc: string, unlock: null | { discovered: number, costShells: number } }} Biome
 * @type {Biome[]}
 */
export const BIOMES = [
  { id: 'dandelion_creek', name: '晴日蒲公英溪', desc: '暖阳和蒲公英，新手小猫的第一片水。', unlock: null },
  { id: 'sakura_lake', name: '夕阳樱花湖', desc: '花瓣铺满湖面，害羞的喵鱼躲在落樱下。', unlock: { discovered: 5, costShells: 300 } },
  { id: 'starlight_sea', name: '午夜星光海', desc: '星星掉进海里，传说喵鱼在这里发光。', unlock: { discovered: 9, costShells: 900 } },
];

export const DEFAULT_BIOME_ID = 'dandelion_creek';

/**
 * 鱼饵（M2-02）。
 * - consumable=false 的基础饵免费无限；消耗型鱼饵按 packSize 一包购买，每次抛竿出手扣 1 个。
 * - rareBonus 与逗猫竿、羁绊、金色抛竿的稀有加成相加。
 * - biteWindowBonus 为咬钩窗口额外秒数（基础 1.9 秒）。
 * @typedef {{ id: string, name: string, desc: string, consumable: boolean, packSize: number, costShells: number, costPurr: number, rareBonus: number, biteWindowBonus: number }} Bait
 * @type {Bait[]}
 */
export const BAITS = [
  { id: 'yarn_ball', name: '普通毛线球', desc: '免费无限，朴实无华。', consumable: false, packSize: 0, costShells: 0, costPurr: 0, rareBonus: 0, biteWindowBonus: 0 },
  { id: 'catnip_bell', name: '猫薄荷铃铛饵', desc: '稀有喵鱼概率 UP。', consumable: true, packSize: 5, costShells: 60, costPurr: 0, rareBonus: 0.15, biteWindowBonus: 0 },
  { id: 'starlight_feather', name: '星光羽毛饵', desc: '稀有概率大幅 UP，咬钩窗口 +0.5 秒。', consumable: true, packSize: 3, costShells: 0, costPurr: 120, rareBonus: 0.35, biteWindowBonus: 0.5 },
];

export const DEFAULT_BAIT_ID = 'yarn_ball';

/** 偏好天气下的默认权重倍率 */
export const DEFAULT_WEATHER_WEIGHT_MULT = 2.4;

/**
 * 鱼种在某天气下的权重倍率：没有偏好天气、或天气不匹配时为 1。
 * @param {CatfishSpecies} sp
 * @param {string | null | undefined} weatherId
 */
export function getWeatherWeightMult(sp, weatherId) {
  if (!weatherId || !Array.isArray(sp.preferredWeathers) || !sp.preferredWeathers.includes(weatherId)) return 1;
  const mult = Number(sp.weatherWeightMult);
  return Number.isFinite(mult) && mult > 0 ? mult : DEFAULT_WEATHER_WEIGHT_MULT;
}

/**
 * 生态缸摆件（M2-04）。一次只能摆一件（单选），买过的可以随时换。
 * - purrBonus：与羁绊的咕噜币加成相加
 * - rareBonus：与逗猫竿、羁绊、鱼饵、金色抛竿的稀有加成相加
 * - offlineHoursBonus：离线收益累计上限额外增加的小时数（基础 8 小时）
 * @typedef {{ id: string, name: string, desc: string, costShells: number, costPurr: number, purrBonus: number, rareBonus: number, offlineHoursBonus: number }} AquariumDecor
 * @type {AquariumDecor[]}
 */
export const AQUARIUM_DECORS = [
  { id: 'lotus', name: '睡莲小叶', desc: '生态缸咕噜币产出 +10%', costShells: 0, costPurr: 150, purrBonus: 0.1, rareBonus: 0, offlineHoursBonus: 0 },
  { id: 'paper_lantern', name: '纸灯笼', desc: '稀有喵鱼概率 +5%', costShells: 0, costPurr: 220, purrBonus: 0, rareBonus: 0.05, offlineHoursBonus: 0 },
  { id: 'shell_castle', name: '贝壳城堡', desc: '离线收益上限 +2 小时（8 → 10 小时）', costShells: 350, costPurr: 0, purrBonus: 0, rareBonus: 0, offlineHoursBonus: 2 },
];

/** @param {string} id */
export function getDecorById(id) {
  return AQUARIUM_DECORS.find((d) => d.id === id) || null;
}

/** @param {string} id */
export function getBiomeById(id) {
  return BIOMES.find((b) => b.id === id) || null;
}

/** @param {string} id */
export function getBaitById(id) {
  return BAITS.find((b) => b.id === id) || null;
}

/**
 * 某海域可钓的喵鱼；未标注 biomes 的鱼种视为全海域出没。
 * @param {string} biomeId
 */
export function getSpeciesForBiome(biomeId) {
  return CATFISH_SPECIES.filter((sp) => !Array.isArray(sp.biomes) || sp.biomes.includes(biomeId));
}

export const ROD_UPGRADES = [
  { level: 1, name: '竹制毛线竿', costShells: 0, costPurr: 0, zoneBonus: 0, reelSpeed: 1.0, rareBonus: 0 },
  { level: 2, name: '铃铛枫木竿', costShells: 80, costPurr: 40, zoneBonus: 0.04, reelSpeed: 1.18, rareBonus: 0.06 },
  { level: 3, name: '樱花羽毛竿', costShells: 220, costPurr: 140, zoneBonus: 0.08, reelSpeed: 1.38, rareBonus: 0.14 },
  { level: 4, name: '星光逗猫竿', costShells: 520, costPurr: 360, zoneBonus: 0.13, reelSpeed: 1.65, rareBonus: 0.25 },
];

export const KITTY_HATS = [
  { id: 'straw', name: '田园小草帽', costPurr: 0, desc: '晒太阳刚刚好' },
  { id: 'sailor', name: '蔚蓝水手帽', costPurr: 80, desc: '向着喵呜海域出发！' },
  { id: 'frog', name: '青蛙小雨帽', costPurr: 180, desc: '毛毛雨天也超开心' },
  // M3-01 新增；渲染层还没有这两顶帽子的画法，佩戴后暂时不显示
  { id: 'beret', name: '画家贝雷帽', costPurr: 140, desc: '歪一点戴，灵感就来了' },
  { id: 'star_nightcap', name: '星星睡帽', costPurr: 260, desc: '钓到半夜也不困' },
];

/**
 * 小猫皮肤（M3-01）。颜色字段供渲染层以后使用，目前渲染层还没有读取。
 * @typedef {{ id: string, name: string, costPurr: number, desc: string, furColor: string, patchColor: string, earInnerColor: string }} KittySkin
 * @type {KittySkin[]}
 */
export const KITTY_SKINS = [
  { id: 'orange_tabby', name: '大橘', costPurr: 0, desc: '默认的橘猫小钓手', furColor: '#f4a261', patchColor: '#d97634', earInnerColor: '#f8c89a' },
  { id: 'calico', name: '三花', costPurr: 200, desc: '三种颜色，三倍好运', furColor: '#fffaf0', patchColor: '#e76f51', earInnerColor: '#f6c6b8' },
  { id: 'tuxedo', name: '奶牛猫', costPurr: 200, desc: '穿着燕尾服来钓鱼', furColor: '#fffaf0', patchColor: '#3d352e', earInnerColor: '#f3c6b6' },
  { id: 'black_cat', name: '黑猫', costPurr: 320, desc: '夜里只看得见两只眼睛', furColor: '#3a3238', patchColor: '#2a2428', earInnerColor: '#7a5c66' },
];
export const DEFAULT_SKIN_ID = 'orange_tabby';

/**
 * 小猫配饰（围巾槽，M3-01）。`none` 表示不戴，免费。渲染层目前还没有画配饰。
 * @typedef {{ id: string, name: string, costPurr: number, desc: string }} KittyScarf
 * @type {KittyScarf[]}
 */
export const KITTY_SCARVES = [
  { id: 'none', name: '不戴', costPurr: 0, desc: '清清爽爽' },
  { id: 'red_plaid', name: '红格围巾', costPurr: 90, desc: '冬天钓鱼也暖和' },
  { id: 'bell_ribbon', name: '铃铛领结', costPurr: 150, desc: '一动就叮铃铃' },
  { id: 'fish_pendant', name: '小鱼挂坠', costPurr: 220, desc: '喵鱼们看了会好奇地游过来' },
];
export const DEFAULT_SCARF_ID = 'none';

/**
 * 生态缸容量（M3-01）。新玩家 4 格，逐级扩到 8 格。
 * upgrades[i] 表示从 (slots - 1) 格扩到 slots 格的价格。
 */
export const BASE_AQUARIUM_SLOTS = 4;
export const MAX_AQUARIUM_SLOTS = 8;
/** v4 之前的版本生态缸固定 6 格；老存档迁移时至少保留这么多格，不让老玩家缩水 */
export const LEGACY_AQUARIUM_SLOTS = 6;
export const AQUARIUM_CAPACITY_UPGRADES = [
  { slots: 5, costShells: 120, costPurr: 60 },
  { slots: 6, costShells: 240, costPurr: 140 },
  { slots: 7, costShells: 420, costPurr: 260 },
  { slots: 8, costShells: 680, costPurr: 420 },
];

/**
 * 猫猫鱼粮（M3-01）。
 * - 放生喵鱼按稀有度返还鱼粮；也可以在工坊买一包。
 * - 投喂 1 份：生态缸咕噜币产出 +35%，持续 10 分钟；剩余时间可叠加，最多 30 分钟。
 */
export const FISH_FOOD_REWARDS = { common: 1, rare: 2, epic: 4, legendary: 6 };
export const FISH_FOOD_PACK = { amount: 5, costShells: 50, costPurr: 0 };
export const FEED_BUFF = { purrBonus: 0.35, durationSeconds: 10 * 60, maxSeconds: 30 * 60 };

/**
 * 放生一条该稀有度的喵鱼返还的鱼粮份数；未知稀有度为 0。
 * @param {string} rarity
 */
export function getReleaseFoodReward(rarity) {
  return /** @type {Record<string, number>} */ (FISH_FOOD_REWARDS)[rarity] || 0;
}

export function getSpeciesById(id) {
  return CATFISH_SPECIES.find((s) => s.id === id) || CATFISH_SPECIES[0];
}
