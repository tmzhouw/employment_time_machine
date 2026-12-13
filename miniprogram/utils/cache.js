const PREFIX = 'etm_mp_cache_';
const USER_KEY = 'etm_mp_user';

function pad(n) {
  return String(n).padStart(2, '0');
}

function toTimeLabel(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 计算当前登录用户的缓存作用域标识（按 id/username/role/town 隔离，防止切号/跨角色串读）
 * @returns {string}
 */
function getUserScope() {
  try {
    const user = wx.getStorageSync(USER_KEY);
    if (!user || typeof user !== 'object') return '';
    const id = user.id !== undefined && user.id !== null ? String(user.id) : '';
    const username = user.username ? String(user.username) : '';
    const role = user.role ? String(user.role) : '';
    const town = user.town ? String(user.town) : '';
    if (!id && !username && !role && !town) return '';
    return `${id}|${username}|${role}|${town}`;
  } catch (e) {
    return '';
  }
}

function normalizeEtag(metaOrEtag) {
  if (typeof metaOrEtag === 'string') return metaOrEtag.trim();
  if (metaOrEtag && typeof metaOrEtag === 'object' && typeof metaOrEtag.etag === 'string') {
    return metaOrEtag.etag.trim();
  }
  return '';
}

/** @returns {{ data: any, etag: string, updatedAt: number, timeLabel: string, scope: string } | null} */
function getCache(key) {
  if (!key) return null;
  try {
    const raw = wx.getStorageSync(PREFIX + key);
    if (!raw || typeof raw !== 'object' || !('data' in raw)) return null;

    const storedScope = typeof raw.scope === 'string' ? raw.scope : '';
    const currentScope = getUserScope();
    if (storedScope && (!currentScope || storedScope !== currentScope)) {
      if (currentScope && storedScope !== currentScope) {
        try {
          wx.removeStorageSync(PREFIX + key);
        } catch (e) {
          // ignore cleanup failure
        }
      }
      return null;
    }

    const updatedAt = Number(raw.updatedAt) || 0;
    const etag = typeof raw.etag === 'string' ? raw.etag : '';
    return {
      data: raw.data,
      etag,
      updatedAt,
      timeLabel: updatedAt ? toTimeLabel(updatedAt) : '',
      scope: storedScope,
    };
  } catch (e) {
    return null;
  }
}

/**
 * 写入本地 SWR 缓存（兼容旧版 2 参数调用，支持第 3 参数传入 etag 字符串或 { etag }）
 * @param {string} key
 * @param {any} data
 * @param {string | { etag?: string }} [metaOrEtag]
 */
function setCache(key, data, metaOrEtag) {
  if (!key) return;
  try {
    const etag = normalizeEtag(metaOrEtag);
    const scope = getUserScope();
    wx.setStorageSync(PREFIX + key, {
      data,
      etag,
      updatedAt: Date.now(),
      scope,
    });
  } catch (e) {
    // storage quota exceeded or unavailable; ignore
  }
}

/**
 * 命中 304 Not Modified 时刷新既有 SWR 缓存的时间戳（并可选更新 etag），避免重复序列化解析
 * @param {string} key
 * @param {string} [nextEtag]
 * @returns {{ data: any, etag: string, updatedAt: number, timeLabel: string, scope: string } | null}
 */
function touchCache(key, nextEtag) {
  if (!key) return null;
  const existing = getCache(key);
  if (!existing) return null;
  const updatedAt = Date.now();
  const etag = normalizeEtag(nextEtag) || existing.etag || '';
  const scope = getUserScope() || existing.scope || '';
  try {
    wx.setStorageSync(PREFIX + key, {
      data: existing.data,
      etag,
      updatedAt,
      scope,
    });
  } catch (e) {
    // ignore storage write error
  }
  return {
    data: existing.data,
    etag,
    updatedAt,
    timeLabel: toTimeLabel(updatedAt),
    scope,
  };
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

/**
 * 清理当前用户相关的所有业务缓存（切换账号 / 退出登录时调用）
 */
function clearUserCache() {
  clearByPrefix('etm_mp_gov_');
  removeCache('etm_mp_ent_report');
}

module.exports = {
  getCache,
  setCache,
  touchCache,
  removeCache,
  clearByPrefix,
  clearUserCache,
  getUserScope,
};
