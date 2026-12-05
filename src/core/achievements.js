import { AQUARIUM_AFFECTION, CATFISH_SPECIES } from './catfishData.js?v=e72585b2';
import { nonNegative } from './saveNumbers.js?v=e72585b2';

export const ACHIEVEMENT_GROUPS = [
  { id: 'fishing', name: '垂钓', color: '#7899ad' },
  { id: 'collection', name: '收藏', color: '#b98b51' },
  { id: 'tank', name: '生态缸', color: '#639684' },
  { id: 'kitty', name: '小猫', color: '#c18477' },
  { id: 'events', name: '小事件', color: '#9e87aa' },
];

const DEFINITIONS = {
  fishing: [
    ['caught', 10, '第一筐小鱼', '累计钓起 % 条'],
    ['perfect', 10, '爪爪好准', '累计完美提竿 % 次'],
    ['daily', 50, '今天不空军', '一天内钓起 % 条', '码头常客'],
    ['caught', 100, '毛线球熟练工', '累计钓起 % 条'],
    ['perfect', 50, '比鱼先眨眼', '累计完美提竿 % 次'],
    ['rod', 4, '竿尖有故事', '逗猫竿升到 % 级'],
    ['caught', 500, '鱼篓装不下', '累计钓起 % 条'],
    ['caught', 1000, '猫猫不挑食', '累计钓起 % 条', '千鱼钓手'],
    ['rod', 5, '钓着钓着睡着了', '逗猫竿升到 % 级'],
  ],
  collection: [
    ['discovered', 10, '先画十张', '发现 % 种喵鱼'],
    ['golden', 5, '水里的金纽扣', '钓到 % 种金色喵鱼'],
    ['discovered', 20, '把海翻两页', '发现 % 种喵鱼'],
    ['stars', 60, '半本星星', '获得 % 颗收藏星'],
    ['golden', 15, '星星会游泳', '钓到 % 种金色喵鱼'],
    ['giant', 10, '大得刚刚好', '养成 % 种巨型喵鱼'],
    // 老成就的目标参与生成 ID，保留已有门槛与领取状态。“全册鎏金”给当前满图鉴目标。
    ['discovered', 30, '画满三十页', '发现 % 种喵鱼', '喵鱼收藏家'],
    ['golden', 30, '三十道金光', '钓到 % 种金色喵鱼'],
    ['stars', 120, '星光装订员', '获得 % 颗收藏星', '星光馆长'],
    ['discovered', 40, '从溪边画到云端', '发现 % 种喵鱼'],
    ['golden', 40, '四十缕金光', '钓到 % 种金色喵鱼'],
    ['discovered', 51, '把极光画进书里', '发现 % 种喵鱼'],
    ['golden', 51, '全册鎏金', '钓到 % 种金色喵鱼'],
  ],
  tank: [
    ['pets', 10, '摸摸小脑袋', '在生态缸撸鱼 % 次'],
    ['names', 1, '以后叫你这个', '给缸或陈列柜里的 % 条鱼起名'],
    ['tankSize', 4, '抱团住', '生态缸同时养 % 条鱼'],
    ['friends', 1, '第一位挚友', '和 % 条鱼成为挚友', '水下好朋友'],
    ['pets', 100, '熟练的摸鱼工', '在生态缸撸鱼 % 次'],
    ['names', 5, '记住每个名字', '给缸或陈列柜里的 % 条鱼起名'],
    ['friends', 5, '一缸老朋友', '和 % 条鱼成为挚友'],
    ['tankSize', 8, '一缸刚刚好', '生态缸同时养 % 条鱼'],
    ['showcase', 10, '十格珍藏', '陈列柜同时放满 % 条鱼', '贝壳策展人'],
  ],
  kitty: [
    ['kittyTouches', 5, '先闻闻你的手', '摸小猫 % 次'],
    ['hats', 2, '换顶帽子吧', '拥有 % 顶帽子'],
    ['kittyTouches', 20, '小猫准许摸头', '摸小猫 % 次'],
    ['skins', 2, '今天换个毛色', '拥有 % 种小猫皮肤'],
    ['kittyTouches', 50, '呼噜合奏', '摸小猫 % 次', '码头猫友'],
    ['hats', 5, '帽柜要关不上了', '拥有 % 顶帽子', '软帽裁缝'],
    ['equipped', 3, '出门前照照水面', '% 个饰品槽同时佩戴'],
    ['skins', 4, '四只猫轮流值班', '拥有 % 种小猫皮肤'],
    ['equipped', 5, '钓鱼也要打扮', '% 个饰品槽同时佩戴'],
  ],
  events: [
    ['school', 1, '水底有早班车', '遇到鱼群 % 次'],
    ['bottles', 1, '海寄来一封信', '捞起 % 个漂流瓶'],
    ['rainbow', 1, '雨后的彩色桥', '遇到彩虹 % 次'],
    ['meteor', 1, '星星眨眼了', '看到流星 % 次'],
    ['wish', 1, '把愿望交给夜空', '对流星许愿 % 次', '深潭夜钓客'],
    ['school', 10, '赶上鱼群的班次', '遇到鱼群 % 次'],
    ['bottles', 10, '海边收信人', '捞起 % 个漂流瓶', '潮汐邮差'],
    ['rainbow', 10, '攒齐十道晴光', '遇到彩虹 % 次'],
    ['wish', 10, '夜空记得你', '对流星许愿 % 次'],
  ],
};

// 按组从低到高分档；称号成就的同档货币奖励提高 50%。
const REWARDS = {
  fishing_caught_10: { shells: 75 },
  fishing_perfect_10: { purr: 7500 },
  fishing_daily_50: { purr: 22500 },
  fishing_caught_100: { shells: 150 },
  fishing_perfect_50: { purr: 30000 },
  fishing_rod_4: { purr: 30000 },
  fishing_caught_500: { shells: 300 },
  fishing_caught_1000: { purr: 90000 },
  fishing_rod_5: { purr: 60000 },
  collection_discovered_10: { purr: 8500 },
  collection_golden_5: { shells: 85 },
  collection_discovered_20: { purr: 17000 },
  collection_stars_60: { shells: 170 },
  collection_golden_15: { shells: 340 },
  collection_giant_10: { purr: 34000 },
  collection_discovered_30: { purr: 51000 },
  collection_golden_30: { shells: 680 },
  collection_stars_120: { purr: 102000 },
  // CLAUDE-05：按收藏组的阶梯（发现 10 种 8,500 咕噜币，每多 10 种加一档）给；金色 40 种比金色 30 种多一档。
  collection_discovered_40: { purr: 68000 },
  collection_golden_40: { shells: 900 },
  collection_discovered_51: { purr: 85000 },
  collection_golden_51: { shells: 1100 },
  tank_pets_10: { food: 1 },
  tank_names_1: { purr: 5500 },
  tank_tankSize_4: { shells: 200 },
  tank_friends_1: { purr: 16500 },
  tank_pets_100: { purr: 22000 },
  tank_names_5: { shells: 400 },
  tank_friends_5: { purr: 22000 },
  tank_tankSize_8: { purr: 44000 },
  tank_showcase_10: { shells: 1200 },
  kitty_kittyTouches_5: { food: 1 },
  kitty_hats_2: { shells: 220 },
  kitty_kittyTouches_20: { purr: 56000 },
  kitty_skins_2: { shells: 440 },
  kitty_kittyTouches_50: { purr: 168000 },
  kitty_hats_5: { purr: 168000 },
  kitty_equipped_3: { shells: 880 },
  kitty_skins_4: { purr: 224000 },
  kitty_equipped_5: { purr: 224000 },
  events_school_1: { food: 1 },
  events_bottles_1: { shells: 275 },
  events_rainbow_1: { purr: 28500 },
  events_meteor_1: { shells: 275 },
  events_wish_1: { purr: 85500 },
  events_school_10: { shells: 1100 },
  events_bottles_10: { purr: 171000 },
  events_rainbow_10: { shells: 2200 },
  events_wish_10: { purr: 228000 },
};

export const ACHIEVEMENTS = Object.entries(DEFINITIONS).flatMap(([group, definitions]) =>
  definitions.map(([metric, target, name, explanation, title]) => {
    const id = group + '_' + metric + '_' + target;
    return {
      id, group, metric, target, name, explanation: explanation.replace('%', String(target)),
      title, reward: REWARDS[id],
    };
  }));

const VALID_IDS = new Set(ACHIEVEMENTS.map(({ id }) => id));
export const ACHIEVEMENT_COUNTERS = ['perfect', 'pets', 'kittyTouches', 'school', 'bottles', 'rainbow', 'meteor', 'wish'];

export function sanitizeAchievements(raw) {
  const safeCount = (value) => Math.min(Number.MAX_SAFE_INTEGER, Math.floor(nonNegative(value)));
  const earned = Array.isArray(raw?.earned) ? [...new Set(raw.earned.filter(id => VALID_IDS.has(id)))] : [];
  const claimed = Array.isArray(raw?.claimed) ? [...new Set(raw.claimed.filter(id => earned.includes(id)))] : [];
  const title = ACHIEVEMENTS.find(def => def.id === raw?.title && def.title && earned.includes(def.id));
  return {
    earned, claimed, title: title?.id ?? null,
    counters: Object.fromEntries(ACHIEVEMENT_COUNTERS.map(key => [key, safeCount(raw?.counters?.[key])])),
    day: typeof raw?.day === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(raw.day) ? raw.day : '',
    dailyCaught: safeCount(raw?.dailyCaught),
    dailyBest: safeCount(raw?.dailyBest),
  };
}

export function achievementMetrics(state, progress = state.achievements) {
  const fish = [...(state.aquarium || []), ...(state.showcase || [])];
  const records = CATFISH_SPECIES.map(sp => state.encyclopedia?.[sp.id]).filter(Boolean);
  const gear = Object.values(state.accessories || {});
  return {
    ...progress.counters,
    daily: progress.dailyBest,
    caught: state.totalCaught || records.reduce((sum, rec) => sum + (rec.count || 0), 0),
    rod: state.rodLevel || 1,
    discovered: records.length,
    golden: records.filter(rec => rec.golden > 0).length,
    giant: records.filter(rec => rec.giant).length,
    stars: records.reduce((sum, rec) => sum + 1 + Number(Boolean(rec.huge)) + Number(Boolean(rec.giant)) + Number(rec.golden > 0), 0),
    names: fish.filter(entry => entry.name).length,
    friends: fish.filter(entry => entry.affection >= AQUARIUM_AFFECTION.thresholds[AQUARIUM_AFFECTION.bestFriendLevel - 1]).length,
    tankSize: state.aquarium?.length || 0,
    showcase: state.showcase?.length || 0,
    hats: state.accessories?.head?.unlocked?.length || 0,
    skins: state.unlockedSkins?.length || 0,
    equipped: gear.filter(slot => slot.equipped && slot.equipped !== 'none').length,
  };
}

export function awardAchievements(progress, metrics) {
  const earned = new Set(progress.earned);
  const added = ACHIEVEMENTS.filter(def => !earned.has(def.id) && metrics[def.metric] >= def.target);
  progress.earned.push(...added.map(def => def.id));
  return added;
}
