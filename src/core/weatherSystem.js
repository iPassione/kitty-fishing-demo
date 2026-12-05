// @ts-check
import { FJORD_ID } from './iceFishing.js?v=e72585b2';

/**
 * 绘本天气轮换（M2-04）。纯逻辑：不导入平台层、不碰 DOM、没有随机数，也不需要存档。
 *
 * 规则：把时间轴按 slotMinutes 切成等长时间槽，从 UTC 1970-01-01 00:00 起，
 * 按 WEATHERS 的顺序循环（晴 → 雨 → 晚霞 → 星夜 → 晴 …）。
 * 同一时刻在任何设备上算出的天气都一样；默认 15 分钟一换，所以每种天气每小时出现一次。
 */

/**
 * @typedef {Object} Weather
 * @property {'sunny'|'rainy'|'sunset'|'starry'} id
 * @property {string} name
 * @property {string} icon
 * @property {string} desc
 */

/** @type {readonly Weather[]} */
export const WEATHERS = Object.freeze([
  { id: 'sunny', name: '晴日暖阳', icon: '☀️', desc: '阳光晒得水面暖洋洋，爱晒太阳的喵鱼浮上来了。' },
  { id: 'rainy', name: '治愈毛毛雨', icon: '🌧️', desc: '细雨点点，穿雨衣的喵鱼最开心。' },
  { id: 'sunset', name: '橘子晚霞', icon: '🌇', desc: '天边一片橘子色，害羞的喵鱼趁着晚霞出来散步。' },
  { id: 'starry', name: '温柔星夜', icon: '🌙', desc: '星星亮起来，夜行喵鱼开始发光。' },
]);

/** @param {Weather} weather @param {string} biomeId */
export function getWeatherDisplayName(weather, biomeId) {
  return biomeId === FJORD_ID && weather.id === 'starry' ? '极光' : weather.name;
}

export const DEFAULT_WEATHER_SLOT_MINUTES = 15;

/** @param {string} id */
export function getWeatherById(id) {
  return WEATHERS.find((w) => w.id === id) || null;
}

/**
 * 给定时间戳的天气。
 * @param {number} nowMs 毫秒时间戳；非有限数按 0 处理
 * @param {number} [slotMinutes] 每种天气持续的分钟数；非正数或非有限数时用默认 15
 * @returns {{ weather: Weather, slotIndex: number, secondsUntilNext: number, nextWeather: Weather }}
 */
export function getWeatherAt(nowMs, slotMinutes = DEFAULT_WEATHER_SLOT_MINUTES) {
  const t = Number.isFinite(nowMs) ? nowMs : 0;
  const minutes = Number.isFinite(slotMinutes) && slotMinutes > 0 ? slotMinutes : DEFAULT_WEATHER_SLOT_MINUTES;
  const slotMs = minutes * 60 * 1000;
  const slotIndex = Math.floor(t / slotMs);
  const n = WEATHERS.length;
  const idx = ((slotIndex % n) + n) % n; // 负时间戳也落在 0..n-1
  const slotEnd = (slotIndex + 1) * slotMs;
  return {
    weather: WEATHERS[idx],
    slotIndex,
    secondsUntilNext: (slotEnd - t) / 1000,
    nextWeather: WEATHERS[(idx + 1) % n],
  };
}
