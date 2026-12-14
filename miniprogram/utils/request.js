const config = require('../config');

const TOKEN_KEY = 'etm_mp_token';
const USER_KEY = 'etm_mp_user';

// 全局 401 防重入锁：并发请求同时 401 时只触发一次 clearSession + reLaunch
let _redirecting401 = false;

function syncGlobalUser(user) {
  try {
    const app = getApp();
    if (app && app.globalData) {
      app.globalData.user = user;
    }
  } catch (e) {
    // getApp may be unavailable during early launch
  }
}

function getToken() {
  try {
    return wx.getStorageSync(TOKEN_KEY) || '';
  } catch (e) {
    return '';
  }
}

function getStoredUser() {
  try {
    return wx.getStorageSync(USER_KEY) || null;
  } catch (e) {
    return null;
  }
}

function getUserScopeSignature(user) {
  if (!user || typeof user !== 'object') return '';
  const id = user.id !== undefined && user.id !== null ? String(user.id) : '';
  const username = user.username ? String(user.username) : '';
  const role = user.role ? String(user.role) : '';
  const town = user.town ? String(user.town) : '';
  if (!id && !username && !role && !town) return '';
  return `${id}|${username}|${role}|${town}`;
}

function clearScopedCaches() {
  try {
    const cache = require('./cache');
    if (cache && typeof cache.clearUserCache === 'function') {
      cache.clearUserCache();
      return;
    }
    if (cache && typeof cache.clearByPrefix === 'function') {
      cache.clearByPrefix('etm_mp_gov_');
    }
    if (cache && typeof cache.removeCache === 'function') {
      cache.removeCache('etm_mp_ent_report');
    }
  } catch (e) {
    // ignore cache clear error
  }
}

function saveSession(token, user) {
  const prevScope = getUserScopeSignature(getStoredUser());
  const nextScope = getUserScopeSignature(user);
  if (prevScope && prevScope !== nextScope) {
    clearScopedCaches();
  }
  try {
    if (token) wx.setStorageSync(TOKEN_KEY, token);
    wx.setStorageSync(USER_KEY, user || null);
  } catch (e) {
    // ignore storage write error
  }
  _redirecting401 = false;
  syncGlobalUser(user || null);
}

function updateStoredUser(patch) {
  const current = getStoredUser() || {};
  const prevScope = getUserScopeSignature(current);
  const next = Object.assign({}, current, patch || {});
  const nextScope = getUserScopeSignature(next);
  if (prevScope && nextScope && prevScope !== nextScope) {
    clearScopedCaches();
  }
  try {
    wx.setStorageSync(USER_KEY, next);
  } catch (e) {
    // ignore storage write error
  }
  syncGlobalUser(next);
  return next;
}

function clearSession() {
  try {
    wx.removeStorageSync(TOKEN_KEY);
    wx.removeStorageSync(USER_KEY);
  } catch (e) {
    // ignore storage remove error
  }
  clearScopedCaches();
  syncGlobalUser(null);
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    if (Array.isArray(pages)) {
      for (let i = 0; i < pages.length - 1; i += 1) {
        const p = pages[i];
        if (p && typeof p._onSessionCleared === 'function') {
          p._onSessionCleared();
        }
      }
    }
  } catch (e) {
    // ignore background page cleanup error
  }
}

function routeToLogin(queryString) {
  const raw = typeof queryString === 'string' ? queryString.trim() : '';
  const suffix = raw ? (raw.charAt(0) === '?' ? raw : `?${raw}`) : '';
  const url = `/pages/login/index${suffix}`;
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    if (Array.isArray(pages) && pages.length >= 1 && pages.length <= 8) {
      wx.redirectTo({
        url,
        fail() {
          wx.reLaunch({ url });
        },
      });
      return;
    }
  } catch (e) {
    // fallback to reLaunch
  }
  wx.reLaunch({ url });
}

function routeByUserRole(user) {
  if (!user || !user.role) {
    routeToLogin('silentChecked=1&skipSilent=1&tab=password');
    return;
  }
  let targetUrl = '/pages/gov/home/index';
  if (user.mustChangePassword) {
    targetUrl = '/pages/password/index?forced=1';
  } else if (user.role === 'ENTERPRISE') {
    targetUrl = '/pages/enterprise/main/index';
  }

  const targetRoute = targetUrl.split('?')[0].replace(/^\//, '');
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    if (Array.isArray(pages) && pages.length >= 1) {
      if (pages.length === 1) {
        wx.redirectTo({
          url: targetUrl,
          fail() {
            wx.reLaunch({ url: targetUrl });
          },
        });
        return;
      }
      if (!user.mustChangePassword) {
        for (let i = 0; i < pages.length - 1; i += 1) {
          const p = pages[i];
          if (p && p.route === targetRoute && typeof p._restoreForNewSession === 'function') {
            p._restoreForNewSession(user);
            wx.navigateBack({
              delta: pages.length - 1 - i,
              fail() {
                wx.reLaunch({ url: targetUrl });
              },
            });
            return;
          }
        }
      }
      if (pages.length <= 8) {
        wx.redirectTo({
          url: targetUrl,
          fail() {
            wx.reLaunch({ url: targetUrl });
          },
        });
        return;
      }
    }
  } catch (e) {
    // fallback to reLaunch
  }
  wx.reLaunch({ url: targetUrl });
}

function getWxLoginCode() {
  return new Promise((resolve) => {
    wx.login({
      timeout: 5000,
      success(res) {
        resolve((res && res.code) || '');
      },
      fail() {
        resolve('');
      },
    });
  });
}

function handle401(payload) {
  if (_redirecting401) return;
  _redirecting401 = true;
  clearSession();
  wx.showToast({ title: (payload && payload.error) || '登录已过期，请重新登录', icon: 'none' });
  setTimeout(() => {
    routeToLogin('silentChecked=1&skipSilent=1&tab=password');
    setTimeout(() => {
      _redirecting401 = false;
    }, 800);
  }, 260);
}

function extractHeaderCaseInsensitive(headerObj, targetName) {
  if (!headerObj || typeof headerObj !== 'object') return '';
  const target = String(targetName || '').toLowerCase();
  const keys = Object.keys(headerObj);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (String(k).toLowerCase() === target) {
      const val = headerObj[k];
      if (val === undefined || val === null) return '';
      return String(val).trim();
    }
  }
  return '';
}

/**
 * @param {{
 *   path: string,
 *   method?: string,
 *   data?: any,
 *   headers?: object,
 *   timeout?: number,
 *   skipAuthRedirect?: boolean,
 *   etag?: string,
 *   ifNoneMatch?: string,
 *   withMeta?: boolean
 * }} options
 * @returns {Promise<any>}
 */
function request(options) {
  const opts = options || {};
  const token = getToken();
  const url = `${config.API_BASE_URL}${opts.path || ''}`;
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const rawEtag =
    typeof opts.etag === 'string' && opts.etag.trim()
      ? opts.etag.trim()
      : typeof opts.ifNoneMatch === 'string' && opts.ifNoneMatch.trim()
        ? opts.ifNoneMatch.trim()
        : '';
  if (rawEtag && !headers['If-None-Match'] && !headers['if-none-match']) {
    headers['If-None-Match'] = rawEtag;
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: opts.method || 'GET',
      data: opts.data,
      header: headers,
      timeout: opts.timeout || 15000,
      success(res) {
        const status = res.statusCode || 500;
        const resEtag = extractHeaderCaseInsensitive(res.header, 'etag');
        const payload = res.data || {};
        if (status === 401 && !opts.skipAuthRedirect) {
          handle401(payload);
          const err = new Error(payload.error || '登录已过期，请重新登录');
          err.status = 401;
          reject(err);
          return;
        }
        if (status === 304) {
          resolve({
            __notModified: true,
            notModified: true,
            statusCode: 304,
            etag: resEtag || rawEtag || '',
            data: null,
          });
          return;
        }
        if (status >= 200 && status < 300) {
          if (opts.withMeta) {
            resolve({
              __notModified: false,
              notModified: false,
              statusCode: status,
              etag: resEtag,
              data: payload,
            });
            return;
          }
          if (resEtag && payload && typeof payload === 'object') {
            try {
              Object.defineProperty(payload, '__etag', {
                value: resEtag,
                enumerable: false,
                configurable: true,
              });
            } catch (e) {
              // ignore non-extensible payload
            }
          }
          resolve(payload);
        } else {
          const err = new Error(payload.error || `请求失败 (${status})`);
          err.status = status;
          err.payload = payload;
          reject(err);
        }
      },
      fail(err) {
        const e = new Error(
          err && err.errMsg && err.errMsg.indexOf('url not in domain list') !== -1
            ? '域名未加入合法列表，本地调试请在开发者工具勾选“不校验合法域名”'
            : '网络连接异常，请检查服务器地址或网络状态'
        );
        e.status = 0;
        e.network = true;
        reject(e);
      },
    });
  });
}

/**
 * 触感反馈：政务场景按用户反馈关闭震动（亦避免开发者工具模拟器画面晃动）。
 * 保留函数签名供各页调用，内部为静默空实现。
 */
// eslint-disable-next-line no-unused-vars
function haptic(type = 'light') {}

/** 隐藏一级页左上角微信自动注入的「返回首页」圆钮 */
function hideHomeButton() {
  try {
    if (typeof wx.hideHomeButton === 'function') wx.hideHomeButton();
  } catch (e) {
    // ignore
  }
}

module.exports = {
  API_BASE_URL: config.API_BASE_URL,
  getToken,
  getStoredUser,
  saveSession,
  updateStoredUser,
  clearSession,
  routeToLogin,
  routeByUserRole,
  getWxLoginCode,
  request,
  haptic,
  hideHomeButton,
};
