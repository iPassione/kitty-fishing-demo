// JSON 的数组和对象不应被隐式转换为有效的存档数字。
export function nonNegative(value, fallback = 0) {
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.min(n, Number.MAX_SAFE_INTEGER) : fallback;
}
