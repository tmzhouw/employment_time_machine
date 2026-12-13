const PREFIX = 'etm_mp_cache_';

function pad(n) {
  return String(n).padStart(2, '0');
}

function toTimeLabel(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** @returns {{ data: any, updatedAt: number, timeLabel: string } | null} */
function getCache(key) {
  if (!key) return null;
  try {
    const raw = wx.getStorageSync(PREFIX + key);
    if (!raw || typeof raw !== 'object' || !('data' in raw)) return null;
    const updatedAt = Number(raw.updatedAt) || 0;
    return { data: raw.data, updatedAt, timeLabel: updatedAt ? toTimeLabel(updatedAt) : '' };
  } catch (e) {
    return null;
  }
}

function setCache(key, data) {
  if (!key) return;
  try {
    wx.setStorageSync(PREFIX + key, { data, updatedAt: Date.now() });
  } catch (e) {
    // storage quota exceeded or unavailable; ignore
  }
}

function removeCache(key) {
  if (!key) return;
  try {
    wx.removeStorageSync(PREFIX + key);
  } catch (e) {
    // ignore
  }
}

/**
 * 按缓存键前缀批量清理（仅清理 PREFIX 下的缓存项，不影响企业草稿与会话存储）
 * @param {string} prefix
 * @returns {number} 实际清理条数
 */
function clearByPrefix(prefix) {
  if (!prefix || typeof prefix !== 'string') return 0;
  const fullPrefix = PREFIX + prefix;
  let removed = 0;
  try {
    const info = wx.getStorageInfoSync();
    const keys = (info && Array.isArray(info.keys) && info.keys) || [];
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof k === 'string' && k.indexOf(fullPrefix) === 0) {
        try {
          wx.removeStorageSync(k);
          removed += 1;
        } catch (e) {
          // ignore single-key remove failure
        }
      }
    }
  } catch (e) {
    // ignore storage info failure
  }
  return removed;
}

module.exports = { getCache, setCache, removeCache, clearByPrefix };
