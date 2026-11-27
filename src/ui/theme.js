// @ts-check
/**
 * 《Kitty Fishing!》Canvas UI 设计令牌（严格对齐 docs/UI_SPEC.md 第 2~3 节）
 * 风格：彩铅水粉绘本贴纸风，全场景（晴日溪 / 樱花湖 / 暗夜星光海）高可读性。
 */

export const FONT_FAMILY =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

/** 字体栈构造函数 */
export function font(size, weight = 600) {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

export const THEME = Object.freeze({
  // 2.1 基础绘本纸色与墨线
  ink: '#5c4636',
  inkSoft: '#7a6654',
  inkMuted: '#9b8773',
  paper: '#fffaf0',
  paperAlpha: 'rgba(255, 250, 240, 0.94)',
  paperDrawer: 'rgba(255, 250, 240, 0.97)',
  paperSoft: 'rgba(255, 250, 240, 0.88)',
  cardBg: '#fffdf8',
  cardLockedBg: '#f2eadc',
  cardHighlightBg: '#fff3d6',
  borderSubtle: '#d8c8b1',
  borderDisabled: 'rgba(92, 70, 54, 0.45)',
  divider: '#dfd3be',
  scrim: 'rgba(58, 42, 31, 0.54)',
  shadow: 'rgba(74, 52, 36, 0.18)',
  scrollbar: 'rgba(92, 70, 54, 0.25)',

  // 2.2 功能与交互强调色
  accentOrange: '#f4a261',
  accentOrangePress: '#e08c4a',
  accentGreen: '#7ec088',
  accentGreenPress: '#69ab74',
  accentGold: '#ffe599',
  accentGoldPress: '#f1cf70',
  accentCoral: '#f28482',
  badgeNewBg: '#ffe599',
  badgeNewText: '#8c5319',
  badgeRecBg: '#ffd8d6',
  badgeRecText: '#a63d3d',
  btnDisabledBg: '#d8cdbc',
  btnDisabledText: '#7f6e5f',
  btnNeutralBg: '#f3ece0',
  btnNeutralPress: '#e4dac9',
  btnTextLight: '#fffdf7',
  previewWaterBg: '#e8f5f3',
  previewWaterBorder: '#b6d3ce',
  decorThumbBg: '#f6efe2',

  // 3.3 部分平台中文基线微调（逻辑 px）
  textYOffset: 0.5,
});

/** 稀有度星级数量（与 core/catfishData.js RARITY_META 对应，用矢量五角星绘制） */
export const RARITY_STARS = Object.freeze({
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
});
