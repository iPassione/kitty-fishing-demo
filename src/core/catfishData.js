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
  mythic: { label: '神话', color: '#8c3aac', bg: '#f6e8fc', stars: '★★★★★' },
};

/** @typedef {keyof typeof RARITY_META} Rarity */
/** @typedef {'tiny'|'small'|'medium'|'large'|'huge'} SizeClass */
/** @typedef {Rarity} ArtTier */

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
 * @property {SizeClass} [sizeClass] - 鱼种的绝对体型，缺省时按 maxCm 推导
 * @property {ArtTier} [artTier] - 美术档位，缺省时使用鱼种稀有度
 * @property {Partial<import('./fishBehavior.js?v=e72585b2').FishBehavior>} [behavior] - 遛鱼移动行为；省略时为平稳游动 'glide'。
 *   只需写 type 和想覆盖的参数，其余取 fishBehavior.js 的 BEHAVIOR_DEFAULTS。
 * @property {string} quote - 绘本趣味语录
 * @property {'goldfish'|'clown'|'carp'|'koi'|'puffer'|'eel'|'jelly'|'lantern'} shape
 * @property {string} bodyColor
 * @property {string} accentColor
 * @property {string} finColor
 */

/** @type {CatfishSpecies[]} */
// ---------- GPT-16 漂流瓶纸条 ----------
export const FISHING_NOTES = Object.freeze([
  '今天的风有一点橘子味。',
  '我把晒过太阳的那一面礁石留给你。',
  '浪把脚印收走了，散步还是算数。',
  '如果今天只钓到一团云，就带它去晒晒。',
  '看见迟到的月亮了吗？我也常常睡过头。',
  '码头第三块木板记得每只猫的脚步。',
  '蟹在换一只壳。它说，旧的可以用来装盐。',
  '石头在口袋里睡着了，今天还它回海里。',
  '下雨时，一杯茶够坐很久。',
  '借你一粒星星。明晚放回去就好。',
  '不用等到退潮，你现在就可以歇会儿。',
  '海鸥闹腾了一早上，原来是在学叫妈妈。',
  '我的鱼钩空着，篮子里有两个烤红薯。',
  '海把贝壳递给我，好像它也会打招呼。',
  '猫晒暖了肚皮，才想起来今天还没钓鱼。',
  '浪花溅到鼻尖，猫以为是海在摸它。',
  '路过的鱼慢了一拍，只为看你打个哈欠。',
  '旧草帽漏下几个小圆点，正好给蚂蚁乘凉。',
  '溪边的小桥今天有点响，它在练习唱歌。',
  '今天晚饭有鱼，不过我留了一条给明天。',
  '看见水里那朵花了吗？树借给水的。',
  '我总在涨潮前回家。炉子上有人替我温着汤。',
  '鱼群转弯的时候，有一条悄悄朝我眨眼。',
  '沙滩上最小的贝壳，也能盛住一滴月光。',
  '小鱼把颠倒的树认成了家，每天绕它游一圈。',
  '水洼里的天也会放晴。',
  '岸边有两排脚印，一排是我，一排是借伞的猫。',
  '你以为风停了？芦苇尖还舍不得点头。',
  '我把想说的话写了一半，另一半留给收信的人。',
  '海面那么宽，我们刚好坐在同一块木板上。',
  '小猫等到一片落叶，认真跟它挥了挥爪。',
  '太阳下山时慢一点。岸上有人还在晾袜子。',
  '灯塔记事：我在台阶下捡到一只湿漉漉的手套，里面蹲着一只小螃蟹。——灯塔老猫',
  '灯塔记事：给小螃蟹铺了块旧毛巾。天亮一看，它把毛巾的边叠得比我还齐。——灯塔老猫',
  '灯塔记事：我在门边摆了两只碟子，一只盛水，一只盛盐。它在空碟底下睡着了。——灯塔老猫',
  '灯塔记事：雾来时，楼下总有两声轻响。是它敲锅盖，我在塔上听得见。——灯塔老猫',
  '灯塔记事：那只手套干了，拇指上绣着一颗绿星。小螃蟹拖着它往码头走。——灯塔老猫',
  '灯塔记事：码头第一条船也挂着绿星。它挨着缆绳坐了一下午，船没开。——灯塔老猫',
  '灯塔记事：开绿星船的是只灰猫。她说手套走丢那天，船舱里也少了一位小乘客。——灯塔老猫',
  '灯塔记事：灰猫来领它。我烤了三片吐司，最焦的那片留给自己。——灯塔老猫',
  '灯塔记事：绿星船今天开走了。小螃蟹把锅盖擦亮，靠在我的门后。——灯塔老猫',
  '灯塔记事：塔里又安静了。风把锅盖吹响一声，我差点下楼添水。——灯塔老猫',
  '灯塔记事：昨晚绿星船从远处绕回来，窗边亮着一小盏灯。我把塔灯调亮了一点。——灯塔老猫',
  '灯塔记事：早上门缝里多了一张纸，上面有两个钳印。看不懂，先压在碟子下。——灯塔老猫',
  '灯塔记事：我找了个小瓶子装回信，告诉它塔上的楼梯还是九十七级。——灯塔老猫',
  '灯塔记事：绿星船今天靠岸。它带来一枚小贝壳，刚好能装下给我的那一点盐。——灯塔老猫',
  '早上捞起一片荷叶，里面的露水还没来得及响。',
  '有只雀站上竿尖，我把要抛的那一竿等到了它飞走。',
  '卖茶的猫用瓶盖量茶叶，今天给雨多舀了一盖。',
  '风把信吹进水里。晒干以后，“你好”两个字还在。',
  '岸边长了三朵蘑菇。最小的那朵替蚂蚁挡了一阵雨。',
  '桨没划动的时候，倒影里的船先靠了岸。',
  '我带了把小刷子，把桥栏上的苔藓刷成了一扇窗。',
  '水蜘蛛从太阳上走过去，一圈圈的太阳碎得很慢。',
  '钓箱底下有颗去年掉的纽扣，刚好补在今天的袖子上。',
  '潮水退下去，石缝里有一尾小银鱼。等浪回来我才走。',
  '夜里去倒茶，杯底先盛了一截月亮。',
  '晒在石头上的网漏出一格格阳光，鱼在那下面睡着了。',
  '云从芦苇上飘走以后，水里的那朵还留了一会儿。',
  '这张纸的右下角皱了。那里落过一滴没擦掉的雨。',
  '隔壁的猫把鱼篓借我，里面垫着一张昨天的糕饼纸。',
  '一条小鱼跟着船去了对岸。我回程时，它已经朝别处游了。',
  '走累了就在桥上靠一会儿，木栏晒得正暖。',
  '去年没开花的水草，今早挂了两个白花苞。',
  '渔线沾着一粒蒲公英。我还没抖，它就飞了。',
  '有风的时候，把梨切薄一点，递给对面也不会滑下来。',
  '这边的潮水来得迟，足够我把一小截围巾织完。',
  '小螺在窗玻璃上走了一夜，天亮才爬到刚好能看海的地方。',
  '晚饭后的碗还暖着，我搁在窗台给飞蛾照了一会儿路。',
  '两个码头之间浮着一根草。船都转了弯，让它先过。',
  '爪子浸湿了只好把鞋脱掉，没想到木板比鞋软。',
  '如果你钓到一根红线，那是我用来系野花的。',
  '有只鱼把浮漂推正，然后从它旁边很端庄地游过去。',
  '退潮后白石头都出来了，黑石头还在海里度假。',
  '桥下积了一小窝落花，过桥的人谁也没惊动它们。',
  '我在窗边放了一颗玻璃珠，天亮时它像一盏没关的灯。',
  '烧水时听见壶盖叫了两声，窗外的青蛙回了一声。',
  '那晚水太静了。我把桨搁下，听见远处有人打开一扇门。',
  '伞破了一个小孔，雨替我在鞋尖上画了一个点。',
  '爷爷的旧鱼竿忘了带线。我们还是在水边坐到饭点。',
  '一小朵晚霞留在了贝壳里面，洗了两次也没掉色。',
  '石阶上有新扫好的叶子。风又放下来一片，扫帚没动。',
  '早起的猫把热包子掰开，先放凉有褶子的那一半。',
  '莲叶上有一圈圈水印，像鱼用尾巴写过字。',
  '水鸟把一根芦苇叼回窝里，落在路上的短穗送给了我。',
  '今天水边没什么消息，只有一根绳子在风里慢慢晒干。',
]);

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
    weight: 1.4,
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
    behavior: { type: 'pauseTurn', travel: [0.22, 0.34], pause: [0.6, 0.9] },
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
    weight: 1.2,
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
    behavior: { type: 'pauseTurn', travel: [0.18, 0.26], pause: [0.6, 0.85], moveSpeedScale: 0.85 },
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
    behavior: { type: 'pauseTurn', travel: [0.22, 0.34], pause: [0.55, 0.85] },
  },
  // ---------- DS-03 新鱼种数据录入（SPECIES_V2：18 → 30 种）----------
  // CLAUDE-02 定稿：同一稀有度里体型越大越值钱（产出、贝壳币、遛鱼难度都随体长涨）；神话鱼权重决定图鉴集齐的时间。
  // artTier 全部等于稀有度，按 getArtTier 的默认值省略；sizeClass 显式写出（GEM-01 的剪影和生态缸按它缩放）。
  {
    id: 'tabby_loach',
    name: '虎斑小泥鳅',
    rarity: 'common',
    sizeClass: 'tiny',
    weight: 30,
    minCm: 8,
    maxCm: 18,
    baseShells: 12,
    purrPerMin: 5,
    difficulty: 1.2,
    biomes: ['dandelion_creek'],
    preferredWeathers: ['rainy'],
    behavior: { type: 'glide' },
    quote: '“滑溜溜的，一被摸就咕噜咕噜打呼噜。”',
    shape: 'eel',
    bodyColor: '#b89a6a',
    accentColor: '#6a5334',
    finColor: '#e0cba6',
  },
  {
    id: 'silver_minnow',
    name: '银渐层小白条',
    rarity: 'common',
    sizeClass: 'tiny',
    weight: 28,
    minCm: 10,
    maxCm: 20,
    baseShells: 14,
    purrPerMin: 6,
    difficulty: 1.0,
    biomes: ['sakura_lake', 'misty_pool'],
    behavior: { type: 'glide' },
    quote: '“成群结队地游过，整片水面都亮起银光。”',
    shape: 'carp',
    bodyColor: '#e6ebf2',
    accentColor: '#a7b2c2',
    finColor: '#f8fafc',
  },
  {
    id: 'mandarin_tabby',
    name: '狸花鳜鱼',
    rarity: 'rare',
    sizeClass: 'medium',
    weight: 13,
    minCm: 25,
    maxCm: 50,
    baseShells: 52,
    purrPerMin: 20,
    difficulty: 2.6,
    biomes: ['dandelion_creek', 'misty_pool'],
    behavior: { type: 'pauseTurn', travel: [0.26, 0.4], pause: [0.6, 0.95] },
    quote: '“背鳍像炸毛，谁多看它一眼就要冲上来理论。”',
    shape: 'carp',
    bodyColor: '#b9a584',
    accentColor: '#5b4c3a',
    finColor: '#d8c8a9',
  },
  {
    id: 'british_pomfret',
    name: '英短蓝鲳',
    rarity: 'rare',
    sizeClass: 'small',
    weight: 12,
    minCm: 20,
    maxCm: 40,
    baseShells: 50,
    purrPerMin: 19,
    difficulty: 2.1,
    biomes: ['starlight_sea'],
    behavior: { type: 'glide' },
    quote: '“圆脸，表情永远很淡定，天塌下来也先睡一觉。”',
    shape: 'puffer',
    bodyColor: '#9aa8b8',
    accentColor: '#65758a',
    finColor: '#c6d0dc',
  },
  {
    id: 'chinchilla_butterfly',
    name: '金吉拉蝴蝶鱼',
    rarity: 'rare',
    sizeClass: 'small',
    weight: 11,
    minCm: 12,
    maxCm: 22,
    baseShells: 40,
    purrPerMin: 15,
    difficulty: 2.2,
    biomes: ['starlight_sea'],
    preferredWeathers: ['sunny'],
    behavior: { type: 'pauseTurn', travel: [0.24, 0.36], pause: [0.6, 0.9] },
    quote: '“长毛飘成彩虹色的鳍，游起来像一块会发光的绸子。”',
    shape: 'koi',
    bodyColor: '#f7f3ec',
    accentColor: '#c9b7a6',
    finColor: '#f2a7c3',
  },
  {
    id: 'devon_seahorse',
    name: '德文卷毛海马',
    rarity: 'epic',
    sizeClass: 'small',
    weight: 5,
    minCm: 15,
    maxCm: 30,
    baseShells: 92,
    purrPerMin: 34,
    difficulty: 3.3,
    biomes: ['starlight_sea'],
    preferredWeathers: ['starry'],
    behavior: { type: 'dart', cruiseSpeedScale: 0.5, dashInterval: [1.6, 2.4], telegraph: 0.35, dashDistance: [0.24, 0.34], dashRate: 7 },
    quote: '“尾巴卷着星星不放，一松开就飘走一颗。”',
    shape: 'eel',
    bodyColor: '#f2e3cd',
    accentColor: '#a98a6a',
    finColor: '#d9c0f0',
  },
  {
    id: 'forest_pike',
    name: '挪威森林狗鱼',
    rarity: 'epic',
    sizeClass: 'large',
    weight: 6,
    minCm: 60,
    maxCm: 120,
    baseShells: 130,
    purrPerMin: 46,
    difficulty: 3.9,
    biomes: ['misty_pool'],
    preferredWeathers: ['rainy'],
    behavior: { type: 'dart', dashInterval: [2.2, 3.2], telegraph: 0.4, dashDistance: [0.26, 0.38], dashRate: 7 },
    quote: '“披着一身雾气在潭底巡游，像一段会动的水草。”',
    shape: 'eel',
    bodyColor: '#8b7e69',
    accentColor: '#4d4436',
    finColor: '#cabfa8',
  },
  {
    id: 'bengal_catfish',
    name: '孟加拉虎纹鲶',
    rarity: 'epic',
    sizeClass: 'large',
    weight: 6,
    minCm: 50,
    maxCm: 110,
    baseShells: 125,
    purrPerMin: 44,
    difficulty: 3.6,
    biomes: ['misty_pool'],
    behavior: { type: 'pauseTurn', travel: [0.3, 0.44], pause: [0.6, 1.0], moveSpeedScale: 0.95 },
    quote: '“豹纹斑点，夜里眼睛会发光，胡子一抖整潭水都知道它来了。”',
    shape: 'eel',
    bodyColor: '#d9a35e',
    accentColor: '#5a4530',
    finColor: '#efd3a3',
  },
  {
    id: 'chinchilla_sturgeon',
    name: '金渐层皇冠鲟',
    rarity: 'legendary',
    sizeClass: 'huge',
    weight: 1.1,
    minCm: 150,
    maxCm: 300,
    baseShells: 250,
    purrPerMin: 84,
    difficulty: 4.4,
    biomes: ['misty_pool'],
    behavior: { type: 'pauseTurn', travel: [0.16, 0.24], pause: [0.6, 0.9], moveSpeedScale: 0.85 },
    quote: '“头顶天然的金色骨冠，游过去的时候整条潭水都亮了。”',
    shape: 'eel',
    bodyColor: '#e8c98a',
    accentColor: '#b08a3e',
    finColor: '#f7e6be',
  },
  {
    id: 'van_arowana',
    name: '梵猫银龙鱼',
    rarity: 'legendary',
    sizeClass: 'large',
    weight: 1.2,
    minCm: 60,
    maxCm: 110,
    baseShells: 195,
    purrPerMin: 70,
    difficulty: 4.2,
    biomes: ['sakura_lake'],
    preferredWeathers: ['sunset'],
    behavior: { type: 'dart', dashInterval: [2.6, 3.6], telegraph: 0.5, dashDistance: [0.3, 0.42], dashRate: 6.5 },
    quote: '“爱游泳的梵猫，鳞片张开时像花瓣落在水面上。”',
    shape: 'koi',
    bodyColor: '#f8f4ee',
    accentColor: '#d9a0a8',
    finColor: '#f3c9cf',
  },
  {
    id: 'ninelives_dragon',
    name: '九命猫龙鱼',
    rarity: 'mythic',
    sizeClass: 'huge',
    weight: 0.03,
    minCm: 120,
    maxCm: 240,
    baseShells: 600,
    purrPerMin: 160,
    difficulty: 4.8,
    biomes: ['misty_pool'],
    behavior: { type: 'dart', cruiseSpeedScale: 0.5, dashInterval: [2.0, 3.0], telegraph: 0.35, dashDistance: [0.3, 0.42], dashRate: 8 },
    quote: '“据说它有九条命，每条都很懒，只有小鱼干能让它动一下。”',
    shape: 'lantern',
    bodyColor: '#e0b552',
    accentColor: '#8a5a1e',
    finColor: '#ffe9a8',
  },
  {
    id: 'aurora_leopard_ray',
    name: '极光雪豹鳐',
    rarity: 'mythic',
    sizeClass: 'huge',
    weight: 0.03,
    minCm: 150,
    maxCm: 280,
    baseShells: 650,
    purrPerMin: 170,
    difficulty: 4.7,
    biomes: ['starlight_sea'],
    preferredWeathers: ['starry'],
    behavior: { type: 'glide' },
    quote: '“翅膀拖着极光，雪豹的花纹在星光下一闪一闪。”',
    shape: 'jelly',
    bodyColor: '#dfe7f2',
    accentColor: '#5b6b8c',
    finColor: '#9ff0d8',
  },
  // ---------- GPT-26 云梦泽 ----------
  // CLAUDE-05 定稿：体长和收益沿用 GPT-26（同稀有度里体型越大越值钱，已核对）；三条传说的权重按“叠满运气也要两天以上才能
  // 集齐 7 种传说”压到 1.0~1.1（tools/sim/luckCheck.mjs），其他鱼的权重和难度不变。
  {
    id: 'shorthair_cloud_crucian', name: '美短云纹鲫', rarity: 'common', difficulty: 1.6,
    weight: 28, minCm: 12, maxCm: 30, baseShells: 15, purrPerMin: 7,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['sunny'], behavior: { type: 'glide' },
    quote: '“今天背着三朵云，其中一朵是留给你的。”',
    shape: 'carp', bodyColor: '#d8e1df', accentColor: '#677b87', finColor: '#b9d1d3',
  },
  {
    id: 'munchkin_bitterling', name: '曼基康短鳍鳑鲏', rarity: 'common', difficulty: 1.4,
    weight: 30, minCm: 6, maxCm: 14, baseShells: 12, purrPerMin: 5,
    biomes: ['yunmeng_marsh'], behavior: { type: 'pauseTurn' },
    quote: '“鳍短也能赶上，走莲叶底下那条近路就好。”',
    shape: 'clown', bodyColor: '#dfca9f', accentColor: '#ab7980', finColor: '#f3b691',
  },
  {
    id: 'russianblue_mist_perch', name: '俄蓝雾鲈', rarity: 'rare', difficulty: 2.6,
    weight: 13, minCm: 25, maxCm: 48, baseShells: 48, purrPerMin: 18,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['rainy'], behavior: { type: 'glide' },
    quote: '“雾太厚的话，看我眼睛里的那点绿。”',
    shape: 'carp', bodyColor: '#8fa7bc', accentColor: '#52697f', finColor: '#acc8ce',
  },
  {
    id: 'lioncat_redfin', name: '狮子猫红鳍鲌', rarity: 'rare', difficulty: 2.8,
    weight: 12, minCm: 30, maxCm: 68, baseShells: 55, purrPerMin: 21,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['sunset'],
    behavior: { type: 'dart', dashInterval: [2.5, 3.5], dashDistance: [0.18, 0.28] },
    quote: '“水里一片白，水面一抹红，都是我。”',
    shape: 'koi', bodyColor: '#f3e9d8', accentColor: '#d1b9aa', finColor: '#bc6060',
  },
  {
    id: 'mau_lotus_lantern', name: '埃及猫莲灯鱼', rarity: 'epic', difficulty: 3.6,
    weight: 5.6, minCm: 28, maxCm: 55, baseShells: 110, purrPerMin: 39,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['starry'], behavior: { type: 'pauseTurn' },
    quote: '“灯芯要歇一会儿，借我一点月亮吧。”',
    shape: 'lantern', bodyColor: '#bd9b70', accentColor: '#6e5548', finColor: '#e2aabe',
  },
  {
    id: 'laperm_whisker_fish', name: '拉邦龙须鱼', rarity: 'epic', difficulty: 3.8,
    weight: 5.2, minCm: 35, maxCm: 82, baseShells: 120, purrPerMin: 43,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['rainy'], behavior: { type: 'dart' },
    quote: '“龙须天生就卷，打结那一段是今天新添的。”',
    shape: 'eel', bodyColor: '#bc9473', accentColor: '#825d55', finColor: '#ebc7a7',
  },
  {
    id: 'exotic_dragongate_carp', name: '加菲跃门金鲤', rarity: 'legendary', difficulty: 4.4,
    weight: 1.1, minCm: 55, maxCm: 105, baseShells: 218, purrPerMin: 76,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['sunny'],
    behavior: { type: 'dart', dashInterval: [2.6, 3.6], telegraph: 0.5, dashDistance: [0.24, 0.36] },
    quote: '“龙门我认得，今天想带小鲤鱼一起去。”',
    shape: 'koi', bodyColor: '#efb861', accentColor: '#b56b46', finColor: '#f9df9f',
  },
  {
    id: 'angora_moonpalace_bream', name: '安哥拉广寒鲂', rarity: 'legendary', difficulty: 4.5,
    weight: 1.1, minCm: 40, maxCm: 76, baseShells: 205, purrPerMin: 73,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['starry'],
    behavior: { type: 'glide' },
    quote: '“桂枝有一点香，月亮落水时最闻得见。”',
    shape: 'carp', bodyColor: '#f2edf7', accentColor: '#a4aec7', finColor: '#c5d7ed',
  },
  {
    id: 'somali_wenyao', name: '索马里文鳐', rarity: 'legendary', difficulty: 4.6,
    weight: 1.0, minCm: 80, maxCm: 150, baseShells: 245, purrPerMin: 82,
    biomes: ['yunmeng_marsh'], preferredWeathers: ['starry'],
    behavior: { type: 'dart', dashInterval: [2.8, 3.8], telegraph: 0.45 },
    quote: '“夜里看见我飞过，记得给米缸腾一点地方。”',
    shape: 'jelly', bodyColor: '#ca8b63', accentColor: '#637f87', finColor: '#e3cfab',
  },
  {
    id: 'siberian_kun', name: '北冥鲲猫', rarity: 'mythic', difficulty: 4.9,
    weight: 0.03, minCm: 240, maxCm: 400, baseShells: 720, purrPerMin: 180,
    biomes: ['yunmeng_marsh'], behavior: { type: 'glide' },
    quote: '“背上这一片云，原来是还没展开的翅膀。”',
    shape: 'jelly', bodyColor: '#698698', accentColor: '#344e6b', finColor: '#c9e0e4',
  },
  // ---------- GPT-37 极光峡湾 ----------
  // CLAUDE-06 定稿：体长和收益沿用 GPT-37（同稀有度里体型越大越值钱，已核对；世界蛇比北冥鲲猫更大、更值钱）。
  // 尤尔黑猫原来是不带参数的 pauseTurn，任何竿都 0% 钓得上，改成冲刺型；两条 glide 传说的难度略降，
  // 让峡湾的传说落在传说的平均水平（反应 0.35 秒、Lv.7 约 50%，全体传说约 60%）。
  {
    id: 'snowshoe_cod', name: '雪鞋鳕', rarity: 'common', difficulty: 1.6,
    weight: 28, minCm: 19, maxCm: 39, baseShells: 17, purrPerMin: 8,
    biomes: ['aurora_fjord'], preferredWeathers: ['sunny'], behavior: { type: 'glide' },
    quote: '“我没在冰上踩脚印，那四个白点是我的鳍。”',
    shape: 'carp', bodyColor: '#d9cfbf', accentColor: '#82726d', finColor: '#fff7e4',
  },
  {
    id: 'himalayan_char', name: '喜马拉雅北极鲑', rarity: 'common', difficulty: 1.8,
    weight: 25, minCm: 24, maxCm: 57, baseShells: 21, purrPerMin: 9,
    biomes: ['aurora_fjord'], preferredWeathers: ['sunset'], behavior: { type: 'glide' },
    quote: '“冰水很凉，脸上的深色是我借来的暖意。”',
    shape: 'carp', bodyColor: '#d5bcaa', accentColor: '#6b5c6b', finColor: '#da9d8d',
  },
  {
    id: 'eurasian_herring', name: '欧短鲱鱼群', rarity: 'common', difficulty: 1.7,
    weight: 26, minCm: 9, maxCm: 23, baseShells: 13, purrPerMin: 6,
    biomes: ['aurora_fjord'], preferredWeathers: ['sunny'], behavior: { type: 'pauseTurn' },
    quote: '“三张嘴数到三，只有最后那声喵算数。”',
    shape: 'clown', bodyColor: '#a5b7ba', accentColor: '#526a7f', finColor: '#cee5e7',
  },
  {
    id: 'pallas_wolffish', name: '兔狲狼鱼', rarity: 'rare', difficulty: 2.8,
    weight: 13, minCm: 48, maxCm: 91, baseShells: 63, purrPerMin: 24,
    biomes: ['aurora_fjord'], preferredWeathers: ['rainy'], behavior: { type: 'dart' },
    quote: '“天生长这张脸。贝壳要敲开吗？拿过来。”',
    shape: 'carp', bodyColor: '#aaa597', accentColor: '#5d625f', finColor: '#bfae96',
  },
  {
    id: 'curl_flounder', name: '卷耳比目鱼', rarity: 'rare', difficulty: 2.65,
    weight: 12, minCm: 22, maxCm: 47, baseShells: 50, purrPerMin: 19,
    biomes: ['aurora_fjord'], preferredWeathers: ['sunset'], behavior: { type: 'pauseTurn' },
    quote: '“我看见你啦。两只眼睛都在这一边呢。”',
    shape: 'koi', bodyColor: '#d2b494', accentColor: '#84646e', finColor: '#ce8c7b',
  },
  {
    id: 'lynx_icefish', name: '猞猁冰鱼', rarity: 'epic', difficulty: 3.7,
    weight: 5.3, minCm: 29, maxCm: 63, baseShells: 122, purrPerMin: 43,
    biomes: ['aurora_fjord'], preferredWeathers: ['starry'], behavior: { type: 'glide' },
    quote: '“看不清我时，就找耳尖那两撮黑毛。”',
    shape: 'eel', bodyColor: '#d7ebf0', accentColor: '#516378', finColor: '#a3dbeb',
  },
  {
    id: 'rex_anglerfish', name: '卷毛鮟鱇', rarity: 'epic', difficulty: 3.7,
    weight: 5.1, minCm: 35, maxCm: 72, baseShells: 133, purrPerMin: 46,
    biomes: ['aurora_fjord'], preferredWeathers: ['starry'], behavior: { type: 'glide' },
    quote: '“把灯挪近一点，你就看得见我卷起来的毛。”',
    shape: 'lantern', bodyColor: '#ad96a9', accentColor: '#615167', finColor: '#ebc994',
  },
  {
    id: 'freya_twin_salmon', name: '芙蕾雅双猫鲑', rarity: 'legendary', difficulty: 4.3,
    weight: 1.1, minCm: 57, maxCm: 105, baseShells: 219, purrPerMin: 77,
    biomes: ['aurora_fjord'], preferredWeathers: ['sunset'], behavior: { type: 'glide' },
    quote: '“铃响两声再启程，我们要等齐了才游。”',
    shape: 'koi', bodyColor: '#e1a17e', accentColor: '#9b5a67', finColor: '#ffd294',
  },
  {
    id: 'yule_black_cat', name: '尤尔黑猫', rarity: 'legendary', difficulty: 4.55,
    weight: 1.0, minCm: 65, maxCm: 128, baseShells: 245, purrPerMin: 83,
    biomes: ['aurora_fjord'], preferredWeathers: ['starry'], behavior: { type: 'dart', dashInterval: [2.6, 3.6], telegraph: 0.5, dashDistance: [0.26, 0.38], dashRate: 6.5 },
    quote: '“今年穿上新袜子了吗？我闻到一点新羊毛。”',
    shape: 'carp', bodyColor: '#55516c', accentColor: '#302c42', finColor: '#bc6a72',
  },
  {
    id: 'narwhal_cat', name: '独角鲸猫', rarity: 'legendary', difficulty: 4.4,
    weight: 1.05, minCm: 89, maxCm: 160, baseShells: 258, purrPerMin: 88,
    biomes: ['aurora_fjord'], preferredWeathers: ['starry'], behavior: { type: 'glide' },
    quote: '“这根角只接一点光，剩下的留给冰面。”',
    shape: 'jelly', bodyColor: '#a6bad6', accentColor: '#617991', finColor: '#e2daef',
  },
  {
    id: 'jormungandr', name: '世界蛇', rarity: 'mythic', difficulty: 4.95,
    weight: 0.03, minCm: 260, maxCm: 450, baseShells: 760, purrPerMin: 190,
    biomes: ['aurora_fjord'], preferredWeathers: ['starry'], behavior: { type: 'dart' },
    quote: '“栈道下这一圈请轻些踏。我还在打盹。”',
    shape: 'eel', bodyColor: '#5a938d', accentColor: '#355d64', finColor: '#b9ded7',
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
 * 或花费 costShells 贝壳币手动解锁。requiresBoth 时必须先达到图鉴门槛，再手动付费。
 * @typedef {{ id: string, name: string, desc: string, unlock: null | { discovered: number, costShells: number, requiresBoth?: boolean } }} Biome
 * @type {Biome[]}
 */
export const BIOMES = [
  { id: 'dandelion_creek', name: '晴日蒲公英溪', desc: '暖阳和蒲公英，新手小猫的第一片水。', unlock: null },
  { id: 'sakura_lake', name: '夕阳樱花湖', desc: '花瓣铺满湖面，害羞的喵鱼躲在落樱下。', unlock: { discovered: 5, costShells: 3000 } },
  { id: 'starlight_sea', name: '午夜星光海', desc: '星星掉进海里，传说喵鱼在这里发光。', unlock: { discovered: 9, costShells: 10000 } },
  { id: 'misty_pool', name: '雾林深潭', desc: '晨雾笼着森林，萤火照亮藏着大鱼的潭水。', unlock: { discovered: 20, costShells: 40000 } },
  { id: 'yunmeng_marsh', name: '云梦泽', desc: '云海浮在水面，莲叶托着淡月。古书里的喵鱼在这里出没。', unlock: { discovered: 18, costShells: 10000, requiresBoth: true } },
  // CLAUDE-06：不需要传说（旧 40 种里不算传说和神话正好 30 种，原来的“发现 30 种”等于要全部集齐）。普通玩家约第 3~4 天。
  { id: 'aurora_fjord', name: '极光峡湾', desc: '覆雪的群山之间，极光落进一排冰洞。', unlock: { discovered: 24, costShells: 12000, requiresBoth: true } },
];

export const DEFAULT_BIOME_ID = 'dandelion_creek';

/**
 * 鱼饵（M2-02）。
 * - consumable=false 的基础饵免费无限；消耗型鱼饵按 packSize 一包购买，每次抛竿出手扣 1 个。
 * - rareBonus 与羁绊、金色抛竿的稀有加成相加。
 * - biteWindowBonus 为咬钩窗口额外秒数（基础 1.9 秒）。
 * - goldenMult（可选，M3-07）：钓起金色个体的概率倍数，缺省为 1。
 * @typedef {{ id: string, name: string, desc: string, consumable: boolean, packSize: number, costShells: number, costPurr: number, rareBonus: number, biteWindowBonus: number, goldenMult?: number }} Bait
 * @type {Bait[]}
 */
export const BAITS = [
  { id: 'yarn_ball', name: '普通毛线球', desc: '免费无限，朴实无华。', consumable: false, packSize: 0, costShells: 0, costPurr: 0, rareBonus: 0, biteWindowBonus: 0 },
  { id: 'catnip_bell', name: '猫薄荷铃铛饵', desc: '稀有喵鱼概率 UP。', consumable: true, packSize: 5, costShells: 200, costPurr: 0, rareBonus: 0.15, biteWindowBonus: 0 },
  { id: 'starlight_feather', name: '星光羽毛饵', desc: '稀有概率大幅 UP，咬钩窗口 +0.5 秒。', consumable: true, packSize: 3, costShells: 0, costPurr: 30000, rareBonus: 0.35, biteWindowBonus: 0.5 },
  // M3-07：贝壳币的长期花处，和金色收集挂钩。浮漂贴图还没有，渲染层暂时走默认画法。
  { id: 'golden_lure', name: '金粉小鱼干饵', desc: '金色喵鱼概率 ×3。', consumable: true, packSize: 10, costShells: 600, costPurr: 0, rareBonus: 0, biteWindowBonus: 0, goldenMult: 3 },
];

export const DEFAULT_BAIT_ID = 'yarn_ball';

/**
 * 偏好天气下的默认权重倍率。在运气上限之外单独乘，不管稀有加成叠到多少，偏好天气都是这个倍数（见 getFishLuckMultiplier）。
 * CLAUDE-05 验收补丁：2.4 → 2.0。天气倍率不再被运气上限吃掉以后，2.4 会让反应慢的轻度玩家在偏好天气里遇到更多遛不上来的珍稀鱼，
 * 主线慢约 5 天；2.0 让他们回到修之前的节奏，普通玩家的节奏不变。
 */
export const DEFAULT_WEATHER_WEIGHT_MULT = 2.0;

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
 * - rareBonus：与羁绊、鱼饵、金色抛竿的稀有加成相加
 * - offlineHoursBonus：离线收益累计上限额外增加的小时数（基础 8 小时）
 * @typedef {{ id: string, name: string, desc: string, costShells: number, costPurr: number, purrBonus: number, rareBonus: number, offlineHoursBonus: number }} AquariumDecor
 * @type {AquariumDecor[]}
 */
export const AQUARIUM_DECORS = [
  { id: 'lotus', name: '睡莲小叶', desc: '生态缸咕噜币产出 +10%', costShells: 0, costPurr: 50000, purrBonus: 0.1, rareBonus: 0, offlineHoursBonus: 0 },
  { id: 'paper_lantern', name: '纸灯笼', desc: '稀有喵鱼概率 +5%', costShells: 0, costPurr: 120000, purrBonus: 0, rareBonus: 0.05, offlineHoursBonus: 0 },
  { id: 'shell_castle', name: '贝壳城堡', desc: '离线收益上限 +16 小时（8 → 24 小时）', costShells: 3000, costPurr: 0, purrBonus: 0, rareBonus: 0, offlineHoursBonus: 16 },
  // CLAUDE-06：纯装饰，没有加成，作为中后期的贝壳币花处。
  { id: 'igloo_lamp', name: '灯火小冰屋', desc: '窗灯亮着，给经过的喵鱼留个暖处', costShells: 6000, costPurr: 0, purrBonus: 0, rareBonus: 0, offlineHoursBonus: 0 },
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

// CLAUDE-05：容量和价格与鱼竿等级独立。第一级在买到 Lv.5 的当天就买得起；贝壳币价格压得比鱼竿低，
// 不跟 Lv.6 / Lv.7 抢后期最紧的贝壳币（模拟见 docs/ECONOMY_SIM.md）。
export const BASKET_UPGRADES = [
  { level: 1, capacity: 20, costShells: 0, costPurr: 0 },
  { level: 2, capacity: 30, costShells: 0, costPurr: 600000 },
  { level: 3, capacity: 45, costShells: 3000, costPurr: 2500000 },
  { level: 4, capacity: 60, costShells: 6000, costPurr: 5000000 },
  { level: 5, capacity: 80, costShells: 10000, costPurr: 8000000 },
];

export const AUTO_FISHING = {
  rodLevel: 5,
  idleSeconds: 20,
  legendaryWeight: 0.3,
  legendaryHint: '传说喵鱼只会咬住有人在等它的鱼线',
  byLevel: {
    5: { catchesPerMinute: 2, rarityWeights: { common: 1, rare: 1, epic: 0 } },
    6: { catchesPerMinute: 3, rarityWeights: { common: 1, rare: 1, epic: 0.5 } },
    7: { catchesPerMinute: 4, rarityWeights: { common: 1, rare: 1, epic: 1 } },
  },
};

// CLAUDE-05：稀有加成上限 0.8（最高档竿饰 + 最好的饵 + 金色抛竿刚好碰到）；传说加成上限 0.8 = 诱鱼香 0.5 + 广告 0.3。
export const FISHING_LUCK = {
  rareCap: 0.8,
  legendaryCap: 0.8,
};

export const LEGENDARY_INCENSE = {
  name: '传说诱鱼香',
  costShells: 1200,
  durationSeconds: 30 * 60,
  maxSeconds: 2 * 60 * 60,
  legendaryBonus: 0.5,
};

/** @param {number} rodLevel */
export function getAutoFishingProfile(rodLevel) {
  return AUTO_FISHING.byLevel[/** @type {keyof typeof AUTO_FISHING.byLevel} */ (rodLevel)] || null;
}

/**
 * 逗猫竿。M3-02 起主要靠 control（操控）降低遛鱼难度：
 * - control：允许负值。正操控受鱼的稀有度抵抗，影响难度、挣扎强度和掉进度速度。
 * - zoneBonus：舒适区半宽额外加宽。
 * - reelSpeed：在舒适区内的收线速度倍率。
 * 具体公式见 src/core/reelDifficulty.js。
 */
export const ROD_UPGRADES = [
  { level: 1, name: '竹制毛线竿', costShells: 0, costPurr: 0, control: -0.45, zoneBonus: -0.03, reelSpeed: 0.75 },
  { level: 2, name: '铃铛枫木竿', costShells: 300, costPurr: 5000, control: 0, zoneBonus: 0, reelSpeed: 1 },
  { level: 3, name: '樱花羽毛竿', costShells: 1500, costPurr: 500000, control: 0.15, zoneBonus: 0.02, reelSpeed: 1.15 },
  { level: 4, name: '星光逗猫竿', costShells: 5000, costPurr: 2200000, control: 0.28, zoneBonus: 0.04, reelSpeed: 1.32 },
  { level: 5, name: '招财猫竿', costShells: 30000, costPurr: 3000000, control: 0.38, zoneBonus: 0.05, reelSpeed: 1.5 },
  // CLAUDE-05：Lv.5~7 主要卡在贝壳币上（3 万 / 4.5 万 / 7 万），普通玩家大约第 11、16、25 天买到。
  { level: 6, name: '流云钓竿', costShells: 45000, costPurr: 4000000, control: 0.47, zoneBonus: 0.05, reelSpeed: 1.7 },
  { level: 7, name: '天河星竿', costShells: 70000, costPurr: 6000000, control: 0.55, zoneBonus: 0.07, reelSpeed: 1.9 },
];

/** @param {number} rodLevel @param {Rarity} rarity */
export function getAutoFishingRarityWeight(rodLevel, rarity) {
  if (rarity === 'legendary' || rarity === 'mythic') return 0;
  return getAutoFishingProfile(rodLevel)?.rarityWeights[rarity] || 0;
}

/**
 * 各稀有度的遛鱼手感档案（M3-02）。数值含义见 src/core/reelDifficulty.js。
 * - zoneBase / zonePerDifficulty：舒适区半宽 = zoneBase - 有效难度 × zonePerDifficulty + 竿的 zoneBonus
 * - gainMult：收线速度倍率；lossRate：离开舒适区（缓冲期之后）每秒掉的进度
 * - speedMult：鱼游动的难度倍率
 * - struggle：周期性挣扎（null 表示不挣扎）。挣扎前 warnSeconds 秒给预警，挣扎期间舒适区缩到 zoneScale 倍、鱼速 × speedMult。
 *   interval 是两次挣扎之间的秒数范围，duration 是每次挣扎的秒数。
 * @typedef {{ interval: [number, number], warnSeconds: number, duration: number, zoneScale: number, speedMult: number }} StruggleProfile
 * @typedef {{ controlResist: number, zoneBase: number, zonePerDifficulty: number, gainMult: number, lossRate: number, speedMult: number, struggle: StruggleProfile | null }} ReelProfile
 * @type {Record<Rarity, ReelProfile>}
 */
export const RARITY_REEL_PROFILES = {
  common: { controlResist: 0, zoneBase: 0.2, zonePerDifficulty: 0.012, gainMult: 1.1, lossRate: 0.1, speedMult: 0.9, struggle: null },
  rare: { controlResist: 0, zoneBase: 0.16, zonePerDifficulty: 0.014, gainMult: 1.0, lossRate: 0.24, speedMult: 1.05, struggle: null },
  epic: {
    controlResist: 0,
    zoneBase: 0.16,
    zonePerDifficulty: 0.014,
    gainMult: 1.1,
    lossRate: 0.32,
    speedMult: 1.05,
    struggle: { interval: [3.2, 4.5], warnSeconds: 0.8, duration: 1.5, zoneScale: 0.58, speedMult: 1.25 },
  },
  legendary: {
    controlResist: 0.85,
    zoneBase: 0.16,
    zonePerDifficulty: 0.015,
    gainMult: 0.8,
    lossRate: 0.4,
    speedMult: 1.1,
    struggle: { interval: [2.8, 4], warnSeconds: 0.8, duration: 1.7, zoneScale: 0.5, speedMult: 1.3 },
  },
  mythic: {
    controlResist: 0.85,
    zoneBase: 0.155,
    zonePerDifficulty: 0.016,
    gainMult: 1.2,
    lossRate: 0.42,
    speedMult: 1.14,
    struggle: { interval: [2.5, 3.6], warnSeconds: 0.8, duration: 1.7, zoneScale: 0.48, speedMult: 1.3 },
  },
};


const HEAD_ACCESSORIES = [
  { id: 'straw', name: '田园小草帽', costPurr: 0, desc: '晒太阳刚刚好' },
  { id: 'sailor', name: '蔚蓝水手帽', costPurr: 8000, desc: '向着喵呜海域出发！' },
  { id: 'frog', name: '青蛙小雨帽', costPurr: 30000, desc: '毛毛雨天也超开心' },
  { id: 'beret', name: '画家贝雷帽', costPurr: 20000, desc: '歪一点戴，灵感就来了' },
  { id: 'star_nightcap', name: '星星睡帽', costPurr: 0, desc: '钓到半夜也不困', premium: { ads: 6, productId: 'hat_star_nightcap' } },
  // CLAUDE-06：比前两天就买的帽子精致得多，跟着峡湾一起出现。
  { id: 'viking_horns', name: '维京小角盔', costPurr: 200000, desc: '角尖上还挂着一点雪' },
];

/**
 * 小猫皮肤（M3-01）。颜色字段供渲染层以后使用，目前渲染层还没有读取。
 * premium：珍稀装扮（M3-05），不能用咕噜币买，只能看 premium.ads 次激励视频解锁，或以后开放充值后购买 premium.productId。
 * @typedef {{ id: string, name: string, costPurr: number, desc: string, furColor: string, patchColor: string, earInnerColor: string, premium?: { ads: number, productId: string } }} KittySkin
 * @type {KittySkin[]}
 */
export const KITTY_SKINS = [
  { id: 'orange_tabby', name: '大橘', costPurr: 0, desc: '默认的橘猫小钓手', furColor: '#f4a261', patchColor: '#d97634', earInnerColor: '#f8c89a' },
  { id: 'calico', name: '三花', costPurr: 60000, desc: '三种颜色，三倍好运', furColor: '#fffaf0', patchColor: '#e76f51', earInnerColor: '#f6c6b8' },
  { id: 'tuxedo', name: '奶牛猫', costPurr: 60000, desc: '穿着燕尾服来钓鱼', furColor: '#fffaf0', patchColor: '#3d352e', earInnerColor: '#f3c6b6' },
  { id: 'black_cat', name: '黑猫', costPurr: 0, desc: '夜里只看得见两只眼睛', premium: { ads: 8, productId: 'skin_black_cat' }, furColor: '#3a3238', patchColor: '#2a2428', earInnerColor: '#7a5c66' },
];
export const DEFAULT_SKIN_ID = 'orange_tabby';

// 旧广告与商品使用原有商品标识，发货继续指向同一件装扮。
export const LEGACY_TAIL_IDS = Object.freeze({
  red_plaid: 'red_plaid_bow',
  bell_ribbon: 'bell_ribbon',
  fish_pendant: 'fish_pendant',
  brass_bell_collar: 'brass_bell',
  blue_fish_collar: 'blue_fish_charm',
});
export const DEFAULT_HAT_ID = 'straw';

/** @typedef {'head' | 'tail' | 'face' | 'back' | 'rod_charm'} AccessorySlot */
/** @typedef {{ id: string, slot: AccessorySlot, name: string, costPurr: number, costShells: number, desc: string, rareBonus?: number, eventOnly?: boolean, premium?: { ads: number, productId: string } }} KittyAccessory */

/** @type {Record<AccessorySlot, KittyAccessory[]>} */
export const KITTY_ACCESSORIES = {
  head: [
    ...HEAD_ACCESSORIES.map((item) => ({ ...item, slot: /** @type {const} */ ('head'), costShells: 0 })),
    { id: 'head_sakura_hairpin', slot: 'head', name: '樱花发夹', costPurr: 0, costShells: 0,
      desc: '樱花祭委托奖励', eventOnly: true },
  ],
  tail: [
    { id: 'red_plaid_bow', slot: 'tail', name: '红格子蝴蝶结', costPurr: 15000, costShells: 0, desc: '红格子布系在尾巴中段' },
    { id: 'bell_ribbon', slot: 'tail', name: '铃铛丝带', costPurr: 40000, costShells: 0, desc: '尾巴一甩就叮铃铃' },
    { id: 'fish_pendant', slot: 'tail', name: '小鱼挂坠', costPurr: 0, costShells: 0, desc: '细绳绕着尾巴，垂下一尾小鱼', premium: { ads: 4, productId: 'scarf_fish_pendant' } },
    { id: 'brass_bell', slot: 'tail', name: '铜铃尾环', costPurr: 300000, costShells: 0, desc: '皮质小环挂着一颗铜铃' },
    { id: 'blue_fish_charm', slot: 'tail', name: '蓝瓷小鱼尾环', costPurr: 600000, costShells: 3000, desc: '蓝色小环配一枚青花瓷小鱼' },
    { id: 'holly_tail_ring', slot: 'tail', name: '冬青尾环', costPurr: 0, costShells: 0, desc: '尤尔节委托奖励', eventOnly: true },
  ],
  face: [
    { id: 'round_glasses', slot: 'face', name: '圆框眼镜', costPurr: 250000, costShells: 0, desc: '细铜框托着透明镜片' },
    { id: 'amber_sunglasses', slot: 'face', name: '琥珀墨镜', costPurr: 500000, costShells: 2000, desc: '茶色镜片在阳光下透着暖光' },
  ],
  back: [
    { id: 'sakura_cape', slot: 'back', name: '樱瓣小披风', costPurr: 800000, costShells: 0, desc: '粉色披风从肩背露出花瓣边' },
    { id: 'canvas_backpack', slot: 'back', name: '帆布小背包', costPurr: 1200000, costShells: 5000, desc: '苔绿色背包带一片小叶徽章' },
  ],
  rod_charm: [
    { id: 'paper_star', slot: 'rod_charm', name: '纸星挂件', costPurr: 10000, costShells: 0, desc: '细绳吊着一颗折纸星星', rareBonus: 0.05 },
    { id: 'seashell', slot: 'rod_charm', name: '贝壳挂件', costPurr: 80000, costShells: 0, desc: '短绳吊着一枚淡紫扇贝壳', rareBonus: 0.10 },
    { id: 'bell_tassel', slot: 'rod_charm', name: '铃铛流苏', costPurr: 250000, costShells: 0, desc: '金色小铃下面垂着一束流苏', rareBonus: 0.15 },
    { id: 'glass_fish', slot: 'rod_charm', name: '琉璃小鱼', costPurr: 600000, costShells: 0, desc: '透光的琉璃小鱼在竿尖摇晃', rareBonus: 0.20 },
    { id: 'moon_pearl', slot: 'rod_charm', name: '月光珍珠', costPurr: 1200000, costShells: 0, desc: '圆润的珍珠泛着柔和月光', rareBonus: 0.25 },
  ],
};

export const KITTY_HATS = KITTY_ACCESSORIES.head;

/** @param {string} slot @param {string | null | undefined} id */
export function getKittyAccessory(slot, id) {
  return Object.prototype.hasOwnProperty.call(KITTY_ACCESSORIES, slot)
    ? KITTY_ACCESSORIES[/** @type {AccessorySlot} */ (slot)].find((item) => item.id === id) : undefined;
}

/**
 * 生态缸容量（M3-01）。新玩家 4 格，逐级扩到 8 格。
 * upgrades[i] 表示从 (slots - 1) 格扩到 slots 格的价格。
 */
export const BASE_AQUARIUM_SLOTS = 4;
export const MAX_AQUARIUM_SLOTS = 8;
/** v4 之前的版本生态缸固定 6 格；老存档迁移时至少保留这么多格，不让老玩家缩水 */
export const LEGACY_AQUARIUM_SLOTS = 6;
export const AQUARIUM_CAPACITY_UPGRADES = [
  { slots: 5, costShells: 500, costPurr: 20000 },
  { slots: 6, costShells: 2000, costPurr: 150000 },
  { slots: 7, costShells: 5000, costPurr: 1000000 },
  { slots: 8, costShells: 6000, costPurr: 2400000 },
];

/**
 * 猫猫鱼粮（M3-01）。
 * - 放生喵鱼按稀有度返还鱼粮；也可以在工坊买一包。
 * - 投喂 1 份：生态缸咕噜币产出 +35%，持续 10 分钟；剩余时间可叠加，最多 30 分钟。
 */
export const FISH_FOOD_REWARDS = {
  common: 0, rare: 0, epic: 1, legendary: 2,
  mythic: 3,
};
// CLAUDE-03：保持 GPT-09 的价格。小袋是每日限量的便宜货（新手第一次上线 1 分钟内就买得起），
// 一包和大桶越买越便宜。模拟里把小袋涨到 800 会让每天 5 分钟的轻度玩家主线慢 2~5 天，所以没涨。
export const FISH_FOOD_PACKS = [
  { id: 'food_small', name: '小袋鱼粮', amount: 1, costPurr: 150, costShells: 0, dailyLimit: 5 },
  { id: 'food_pack', name: '一包鱼粮', amount: 5, costPurr: 5000, costShells: 0, dailyLimit: 0 },
  { id: 'food_barrel', name: '鱼粮大桶', amount: 30, costPurr: 20000, costShells: 0, dailyLimit: 0 },
];
export const FISH_FOOD_PACK = FISH_FOOD_PACKS[1];

export const RETURN_BONUS = { minOfflineHours: 12, offlineBonus: 0.35 };
export const FEED_BUFF = { purrBonus: 0.35, durationSeconds: 10 * 60, maxSeconds: 30 * 60 };

/**
 * 变现配置（M3-05）。只描述“看完一次激励视频给什么”和“预留的充值商品”，不接任何真实广告或支付 SDK；
 * 平台接入由应用层的广告端口负责。
 *
 * 激励视频奖励（玩家主动点、看完才给）：
 * - dailyCap：每种奖励每天最多领几次（本地零点重置）
 * - double_offline：离线收益再给一份（只对这次回来的离线收益生效）
 * - skip_digest：某条鱼立刻消化完，可以马上再喂
 * - fill_feed_buff：投喂增产直接加满到 30 分钟（不耗鱼粮）
 * - rescue_fish：遛鱼时脱钩，用猫薄荷再哄回来，从 resumeProgress 的进度继续遛
 * - free_bait：每天免费领一包鱼饵
 * - reroll_quest：换掉一个还没完成的每日委托
 * - unlock_item：给“看广告解锁”的装扮攒 1 次进度（见各装扮的 premium.ads）
 * - legendary_boost：限时提高传说鱼权重
 */
export const AD_REWARDS = {
  // multiplier：看完广告后这批离线收益变成几倍（2 = 双倍）
  double_offline: { dailyCap: 3, multiplier: 3 },
  skip_digest: { dailyCap: 10 },
  fill_feed_buff: { dailyCap: 3 },
  rescue_fish: { dailyCap: 5, resumeProgress: 0.35 },
  free_bait: { dailyCap: 1, baitId: 'catnip_bell', amount: 3 },
  reroll_quest: { dailyCap: 2 },
  unlock_item: { dailyCap: 10 },
  legendary_boost: { dailyCap: 3, durationSeconds: 10 * 60, legendaryBonus: 0.3 },
};

/**
 * 充值（预留，默认关闭）。PAYMENT_ENABLED 为 false 时所有购买请求都会被拒绝，界面也不显示价格。
 * 开启前需要确认版号与平台支付资质，并接入服务端校验后再调用 GameState.grantPurchase()。
 */
export const PAYMENT_ENABLED = false;

/**
 * @typedef {{ productId: string, name: string, priceCny: number, grants: { shells?: number, purrCoins?: number, fishFood?: number, skins?: string[], hats?: string[], scarves?: string[] } }} PaidProduct
 * @type {PaidProduct[]}
 */
export const PAID_PRODUCTS = [
  { productId: 'starter_pack', name: '新手礼包', priceCny: 6, grants: { shells: 600, purrCoins: 400, fishFood: 20 } },
  { productId: 'food_pack_large', name: '一大袋猫猫鱼粮', priceCny: 6, grants: { fishFood: 60 } },
  { productId: 'skin_black_cat', name: '黑猫皮肤', priceCny: 12, grants: { skins: ['black_cat'] } },
  { productId: 'hat_star_nightcap', name: '星星睡帽', priceCny: 6, grants: { hats: ['star_nightcap'] } },
  { productId: 'scarf_fish_pendant', name: '小鱼挂坠', priceCny: 6, grants: { tailAccessories: ['fish_pendant'] } },
];

/**
 * 委托池（M3-04）。每天从 DAILY_QUEST_POOL 抽 3 个（1 个 easy + 2 个 directed），每周从 WEEKLY_QUEST_POOL 抽 2 个。
 * 新玩家第一天固定用 STARTER_QUEST_IDS 里的 3 个新手委托。
 * 字段：
 * - kind：计数方式（见 src/core/quests.js 的 QUEST_KINDS）
 * - target：目标数；minRarity / biome：kind 需要的参数
 * - requires：抽取条件（biome 已解锁、海域里还有没发现的鱼等），不满足就不会被抽到
 * - tier：每日委托里 easy 保底 1 个，其余从 directed 抽
 * 存档里只存 id、进度和是否已领取；标题、目标、奖励一律以这里为准。
 * @typedef {{ id: string, title: string, kind: string, target: number, rewardShells: number, rewardPurr: number,
 *   tier?: 'easy' | 'directed', minRarity?: Rarity, biome?: string, eventId?: string, personality?: string,
 *   requires?: { biome?: string, rarityReachable?: Rarity, undiscovered?: number, rodCharm?: boolean,
 *     incense?: boolean, autoFishing?: boolean, personality?: string } }} QuestDef
 */
/** @type {QuestDef[]} */
export const DAILY_QUEST_POOL = [
  // easy
  { id: 'q_catch_3', title: '哄起 3 条任意喵鱼', kind: 'catch_any', target: 3, rewardShells: 45, rewardPurr: 2500, tier: 'easy' },
  { id: 'q_catch_8', title: '哄起 8 条任意喵鱼', kind: 'catch_any', target: 8, rewardShells: 70, rewardPurr: 4000, tier: 'easy' },
  { id: 'q_aquarium_2', title: '生态缸养 2 条以上喵鱼', kind: 'aquarium_count', target: 2, rewardShells: 50, rewardPurr: 4000, tier: 'easy' },
  // directed
  { id: 'q_rare_1', title: '钓起 1 条稀有以上喵鱼', kind: 'catch_rarity', minRarity: 'rare', target: 1, rewardShells: 70, rewardPurr: 4500, tier: 'directed' },
  { id: 'd_epic_1', title: '钓起 1 条珍稀以上喵鱼', kind: 'catch_rarity', minRarity: 'epic', target: 1, rewardShells: 120, rewardPurr: 8000, tier: 'directed', requires: { rarityReachable: 'epic' } },
  { id: 'd_creek_4', title: '在晴日蒲公英溪钓起 4 条', kind: 'catch_in_biome', biome: 'dandelion_creek', target: 4, rewardShells: 50, rewardPurr: 3000, tier: 'directed' },
  { id: 'd_sakura_3', title: '在夕阳樱花湖钓起 3 条', kind: 'catch_in_biome', biome: 'sakura_lake', target: 3, rewardShells: 80, rewardPurr: 5000, tier: 'directed', requires: { biome: 'sakura_lake' } },
  { id: 'd_starlight_2', title: '在午夜星光海钓起 2 条', kind: 'catch_in_biome', biome: 'starlight_sea', target: 2, rewardShells: 110, rewardPurr: 7000, tier: 'directed', requires: { biome: 'starlight_sea' } },
  { id: 'd_misty_pool_2', title: '在雾林深潭钓起 2 条', kind: 'catch_in_biome', biome: 'misty_pool', target: 2, rewardShells: 140, rewardPurr: 9000, tier: 'directed', requires: { biome: 'misty_pool' } },
  { id: 'd_weather_1', title: '趁着它喜欢的天气钓到 1 条天气鱼', kind: 'catch_weather_fish', target: 1, rewardShells: 90, rewardPurr: 6000, tier: 'directed' },
  { id: 'd_big_1', title: '钓到 1 条大个子（体长达到该鱼种上限的九成）', kind: 'catch_big', target: 1, rewardShells: 80, rewardPurr: 5000, tier: 'directed' },
  { id: 'd_new_1', title: '发现 1 种新喵鱼', kind: 'discover_new', target: 1, rewardShells: 100, rewardPurr: 6000, tier: 'directed', requires: { undiscovered: 1 } },
  { id: 'd_feed_fish_3', title: '单独喂大生态缸里的喵鱼 3 次', kind: 'feed_fish', target: 3, rewardShells: 60, rewardPurr: 4000, tier: 'directed' },
  { id: 'd_feed_tank_1', title: '给生态缸撒鱼粮 1 次', kind: 'feed_tank', target: 1, rewardShells: 40, rewardPurr: 3000, tier: 'directed' },
  { id: 'd_release_3', title: '温柔放生 3 条喵鱼', kind: 'release', target: 3, rewardShells: 60, rewardPurr: 2000, tier: 'directed' },
  { id: 'd_yunmeng_3', title: '去云梦泽钓起 3 条喵鱼', kind: 'catch_in_biome', biome: 'yunmeng_marsh', target: 3, rewardShells: 140, rewardPurr: 9000, tier: 'directed', requires: { biome: 'yunmeng_marsh' } },
  { id: 'd_charm_rare_2', title: '挂着竿饰钓起 2 条稀有以上喵鱼', kind: 'catch_with_charm', minRarity: 'rare', target: 2, rewardShells: 90, rewardPurr: 6000, tier: 'directed', requires: { rodCharm: true, rarityReachable: 'rare' } },
  { id: 'd_charm_epic_1', title: '挂着竿饰钓起 1 条珍稀以上喵鱼', kind: 'catch_with_charm', minRarity: 'epic', target: 1, rewardShells: 120, rewardPurr: 8000, tier: 'directed', requires: { rodCharm: true, rarityReachable: 'epic' } },
  { id: 'd_incense_legendary_1', title: '趁诱鱼香未散，亲手钓起 1 条传说喵鱼', kind: 'catch_incense_legendary', target: 1, rewardShells: 140, rewardPurr: 9000, tier: 'directed', requires: { incense: true, rarityReachable: 'legendary' } },
  { id: 'd_basket_full_1', title: '让挂机鱼篓装满 1 次', kind: 'auto_basket_full', target: 1, rewardShells: 120, rewardPurr: 8000, tier: 'directed', requires: { autoFishing: true } },
  { id: 'd_event_any_1', title: '在水边碰见 1 次小事件', kind: 'fishing_event', target: 1, rewardShells: 70, rewardPurr: 4500, tier: 'directed' },
  { id: 'd_event_school_1', title: '等 1 群喵鱼从眼前游过', kind: 'fishing_event', eventId: 'school', target: 1, rewardShells: 90, rewardPurr: 6000, tier: 'directed' },
  { id: 'd_event_rainbow_1', title: '遇见 1 次雨后的彩虹', kind: 'fishing_event', eventId: 'rainbow', target: 1, rewardShells: 90, rewardPurr: 6000, tier: 'directed' },
  { id: 'd_event_bottle_1', title: '从水面捞起 1 只漂流瓶', kind: 'fishing_event', eventId: 'bottle_collected', target: 1, rewardShells: 90, rewardPurr: 6000, tier: 'directed' },
  { id: 'd_event_wish_1', title: '朝划过的流星许 1 个愿', kind: 'fishing_event', eventId: 'wish', target: 1, rewardShells: 90, rewardPurr: 6000, tier: 'directed' },
  { id: 'd_pet_shy_1', title: '成功轻抚害羞的喵鱼 1 次', kind: 'pet_personality', personality: 'shy', target: 1, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'shy' } },
  { id: 'd_pet_greedy_2', title: '成功轻抚贪吃的喵鱼 2 次', kind: 'pet_personality', personality: 'greedy', target: 2, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'greedy' } },
  { id: 'd_pet_playful_2', title: '成功轻抚爱玩的喵鱼 2 次', kind: 'pet_personality', personality: 'playful', target: 2, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'playful' } },
  { id: 'd_pet_lazy_1', title: '成功轻抚慵懒的喵鱼 1 次', kind: 'pet_personality', personality: 'lazy', target: 1, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'lazy' } },
  { id: 'd_pet_curious_2', title: '成功轻抚好奇的喵鱼 2 次', kind: 'pet_personality', personality: 'curious', target: 2, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'curious' } },
  { id: 'd_pet_clingy_2', title: '成功轻抚黏人的喵鱼 2 次', kind: 'pet_personality', personality: 'clingy', target: 2, rewardShells: 60, rewardPurr: 4000, tier: 'directed', requires: { personality: 'clingy' } },
];

/** @type {QuestDef[]} */
export const WEEKLY_QUEST_POOL = [
  { id: 'w_catch_60', title: '本周哄起 60 条喵鱼', kind: 'catch_any', target: 60, rewardShells: 400, rewardPurr: 30000 },
  { id: 'w_epic_3', title: '本周钓起 3 条珍稀以上喵鱼', kind: 'catch_rarity', minRarity: 'epic', target: 3, rewardShells: 500, rewardPurr: 35000, requires: { rarityReachable: 'epic' } },
  { id: 'w_giant_1', title: '本周把 1 条喵鱼喂成巨型个体', kind: 'grow_giant', target: 1, rewardShells: 450, rewardPurr: 30000 },
  { id: 'w_new_3', title: '本周发现 3 种新喵鱼', kind: 'discover_new', target: 3, rewardShells: 500, rewardPurr: 30000, requires: { undiscovered: 3 } },
  { id: 'w_weather_4', title: '本周趁着喜欢的天气钓到 4 条天气鱼', kind: 'catch_weather_fish', target: 4, rewardShells: 450, rewardPurr: 30000 },
  { id: 'w_feed_fish_15', title: '本周单独喂大喵鱼 15 次', kind: 'feed_fish', target: 15, rewardShells: 350, rewardPurr: 25000 },
];

/** 新玩家第一天的新手委托（与 M3-04 之前的固定三项相同） */
export const STARTER_QUEST_IDS = ['q_catch_3', 'q_rare_1', 'q_aquarium_2'];

/**
 * 喵鱼成长（M3-03）：单独给生态缸里的某条鱼喂 1 份猫猫鱼粮，它会长大一点。
 * - 体长上限 = 鱼种 maxCm × capRatio；长到 maxCm × giantRatio 及以上算“巨型个体”
 *   （钓上来的鱼最大就是 maxCm，所以巨型一定是喂出来的，刚钓到的大鱼也要喂好几次）
 * - 每次长 stepRatio × (上限 - 当前体长)，至少 minStepCm（不超过上限）；越接近上限长得越慢
 * - 喂完要消化 cooldownSeconds 秒才能再喂这条鱼
 * 体长变大后体型系数随之变大，产出也会提高；长过图鉴纪录会刷新纪录。
 */
export const FISH_GROWTH = { capRatio: 1.25, giantRatio: 1.15, stepRatio: 0.12, minStepCm: 0.2, cooldownSeconds: 20 * 60, foodCost: 1 };

/**
 * 某个鱼种在生态缸里能长到的最大体长（保留 1 位小数）
 * @param {{ maxCm: number }} sp
 */
export function getGrowthCapCm(sp) {
  return Math.round(sp.maxCm * FISH_GROWTH.capRatio * 10) / 10;
}

/**
 * 体长达到多少算巨型个体
 * @param {{ maxCm: number }} sp
 */
export function getGiantCm(sp) {
  return Math.round(sp.maxCm * FISH_GROWTH.giantRatio * 10) / 10;
}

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

// ---------- M3-07 长线收集：体型档位、巨型、金色个体 ----------

/**
 * 体型档位，按 (体长 - minCm) / (maxCm - minCm) 划分；超过 maxCm（喂大的鱼）也算“特大”。
 * 钓起时体长在 [minCm, maxCm] 里均匀随机，所以每次钓起约有 5% 是特大。
 */
export const SIZE_TIERS = [
  { id: 'small', name: '小只', minRatio: 0 },
  { id: 'medium', name: '标准', minRatio: 0.3 },
  { id: 'large', name: '大只', minRatio: 0.7 },
  { id: 'huge', name: '特大', minRatio: 0.9 },
];

/**
 * @param {CatfishSpecies} sp
 * @param {number} cm
 */
export function getSizeTier(sp, cm) {
  const ratio = (cm - sp.minCm) / Math.max(0.1, sp.maxCm - sp.minCm);
  let tier = SIZE_TIERS[0];
  for (const t of SIZE_TIERS) if (ratio >= t.minRatio - 1e-9) tier = t;
  return tier;
}

/**
 * 金色个体：每次钓起时按稀有度掷一次。金色鱼放进生态缸后产出 × GOLDEN_PURR_MULTIPLIER。
 * CLAUDE-02 按 30 种鱼重调：普通玩家 45~60 天集满收藏星，每天 5 分钟的轻度玩家 120 天内集齐一半金色。
 * 轻度玩家主要靠保底（GOLDEN_PITY），所以普通 / 稀有 / 珍稀的保底条数压得比概率低很多。
 */
export const GOLDEN_CHANCE = {
  common: 1 / 600, rare: 1 / 500, epic: 1 / 400, legendary: 1 / 300,
  mythic: 1 / 250,
};
export const GOLDEN_PURR_MULTIPLIER = 2;
/**
 * 金色保底：某种鱼还没钓到过金色时，累计钓到第 N 条（含这一条）必定是金色。
 * 只对这种鱼的第一条金色生效，用来压住“最后一两种总也不出”的运气尾巴。
 */
export const GOLDEN_PITY = {
  common: 40, rare: 25, epic: 15, legendary: 6,
  mythic: 1,
};

/**
 * 特大保底（CLAUDE-02）：某种鱼还没钓到过特大时，累计钓到第 N 条（含这一条）体长必定落在特大档。
 * 和金色保底一样只管第一次，用来让很少能钓到的神话 / 传说鱼也能在合理时间里点亮“特大”星。
 * 由 FishingEngine 在掷体长时处理，不改存档格式（用的是图鉴已有的 count 和 huge）。
 */
export const HUGE_PITY = { common: 8, rare: 6, epic: 4, legendary: 2, mythic: 1 };

/**
 * 神话鱼初遇（CLAUDE-03）：还没发现的神话鱼，抽取权重随累计钓起条数线性上涨：
 *   有效权重 = weight × (1 + totalCaught / rampCatches)
 * 钓过一次就恢复原权重。用途：让“第一次遇见神话鱼”跟钓了多少条挂钩，而不是纯看运气，
 * 普通玩家（钓得多）大约第 5 天、每天 5 分钟的轻度玩家大约第 25 天遇见。不改存档格式（用的是已有的 totalCaught）。
 */
export const MYTHIC_ENCOUNTER = { rampCatches: 60 };

/** @param {string} rarity */
export function getHugePity(rarity) {
  return /** @type {Record<string, number>} */ (HUGE_PITY)[rarity] ?? Infinity;
}

/** @param {string} rarity */
export function getGoldenPity(rarity) {
  return /** @type {Record<string, number>} */ (GOLDEN_PITY)[rarity] ?? Infinity;
}

/** @param {string} rarity */
export function getGoldenChance(rarity) {
  return /** @type {Record<string, number>} */ (GOLDEN_CHANCE)[rarity] ?? 0;
}

/**
 * 图鉴每种鱼的收藏星：钓到、钓到特大个体、在生态缸养出巨型、钓到金色个体，各 1 颗。
 * 总数按鱼种数乘以每种鱼的收藏标记数计算。
 */
export const COLLECTION_MARKS = [
  { id: 'caught', name: '钓到' },
  { id: 'huge', name: '特大' },
  { id: 'giant', name: '巨型' },
  { id: 'golden', name: '金色' },
];

/** 收藏星达到 stars 时自动发奖励（咕噜币和鱼粮，不发贝壳币：贝壳币后期已经过剩） */
export const COLLECTION_MILESTONES = [
  { stars: 30, rewardPurr: 50000, rewardFood: 10 },
  { stars: 45, rewardPurr: 200000, rewardFood: 15 },
  { stars: 60, rewardPurr: 600000, rewardFood: 20 },
  { stars: 75, rewardPurr: 1500000, rewardFood: 30 },
  { stars: 90, rewardPurr: 3000000, rewardFood: 40 },
  { stars: 105, rewardPurr: 6000000, rewardFood: 50 },
  { stars: 120, rewardPurr: 10000000, rewardFood: 80 },
  { stars: 160, rewardPurr: 12000000, rewardFood: 90 }, // CLAUDE-05：保留 GPT-26 的值，比 120 星多一档
  { stars: 204, rewardPurr: 15000000, rewardFood: 100 }, // CLAUDE-06：保留 GPT-37 的值，比 160 星多一档
];

// ---------- M3-08 收藏陈列柜 ----------

/**
 * 收藏陈列柜：只收巨型或金色个体。展出的鱼不占生态缸格子、不能喂、不参与羁绊，
 * 按 purrShare 比例计入生态缸产出（再吃同一套加成）。格子用咕噜币逐个扩建，价格按 costGrowth 指数上涨，
 * 是后期咕噜币的长期花处。
 */
export const SHOWCASE = { maxSlots: 10, firstCostPurr: 200000, costGrowth: 1.55, purrShare: 0.5 };

/**
 * 扩建第 n 格（从 1 开始）要花的咕噜币；超过上限返回 null。
 * @param {number} n
 */
export function getShowcaseSlotCost(n) {
  if (!Number.isInteger(n) || n < 1 || n > SHOWCASE.maxSlots) return null;
  return Math.round((SHOWCASE.firstCostPurr * SHOWCASE.costGrowth ** (n - 1)) / 10000) * 10000;
}

// ---------- GPT-04 鱼种绝对体型与美术档位 ----------

/** @param {Pick<CatfishSpecies, 'maxCm' | 'sizeClass'>} sp @returns {SizeClass} */
export function getSizeClass(sp) {
  if (sp.sizeClass) return sp.sizeClass;
  if (sp.maxCm <= 20) return 'tiny';
  if (sp.maxCm <= 40) return 'small';
  if (sp.maxCm <= 80) return 'medium';
  if (sp.maxCm <= 160) return 'large';
  return 'huge';
}

/** @param {Pick<CatfishSpecies, 'rarity' | 'artTier'>} sp @returns {ArtTier} */
export function getArtTier(sp) {
  return sp.artTier ?? sp.rarity;
}

// ---------- GPT-03 生态缸生命 ----------

// CLAUDE-02：保持 GPT-03 的数值。亲密度满级只多 8% 产出，是陪伴感的奖励，不是经济杠杆；
// 经济模拟里的玩家不撸鱼，所以这 8% 不在模拟结果里。
export const AQUARIUM_AFFECTION = {
  thresholds: [0, 20, 40, 60, 80],
  labels: ['陌生', '眼熟', '熟悉', '亲近', '挚友'],
  max: 100,
  dailyMax: 20,
  petCooldownMs: 30000,
  gains: { pet: 2, eat: 1, grow: 3 },
  purrPerLevel: 0.02,
  nameLevel: 2,
  approachLevel: 4,
  bestFriendLevel: 5,
};

export const AQUARIUM_FISH_NAMES = ['团子', '麻薯', '小卷', '糖豆', '泡芙', '栗仔', '米糕', '桃酥', '芝麻', '小满'];
