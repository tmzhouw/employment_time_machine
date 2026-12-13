const { request, getStoredUser, updateStoredUser, haptic, hideHomeButton } = require('../../../utils/request');
const { getCache, setCache, touchCache, getUserScope } = require('../../../utils/cache');
const { buildWatermarkStyle } = require('../../../utils/watermark');
const { buildGovTabs } = require('../../../utils/tab-icons');

const TAB_TITLES = {
  brief: '总体概况',
  panorama: '全景分析',
  report: '分析报告',
  dispatch: '直报调度',
};

const IDLE_PREFETCH_DELAY_MS = 500;
const IDLE_PREFETCH_THROTTLE_MS = 60 * 1000;

// 预取目标的请求路径与本地缓存键必须与 gov-panorama / gov-report 组件内 100% 一致
const IDLE_PREFETCH_TARGETS = [
  {
    name: 'panorama_trends',
    path: '/api/mp/gov/analysis?dim=trends',
    cacheKey: 'etm_mp_gov_panorama_v2_trends',
  },
  {
    name: 'report_latest',
    path: '/api/mp/gov/report',
    cacheKey: 'etm_mp_gov_report_v3',
    buildExtraCacheKey(payload) {
      if (!payload || typeof payload !== 'object') return '';
      const y = payload.activeYear || '';
      const p = payload.activePeriod || '';
      if (!y && !p) return '';
      return `etm_mp_gov_report_v3_${y || 'latest'}_${p || 'default'}`;
    },
  },
];

// 模块级去重与节流表（按 userScope::cacheKey 隔离，避免重复并发或跨账号串联）
const _prefetchInFlight = Object.create(null);
const _prefetchLastAt = Object.create(null);

function isAdminUser(user) {
  if (!user || typeof user !== 'object') return false;
  if (typeof user.canAccessAdmin === 'boolean') return user.canAccessAdmin;
  return user.role === 'SUPER_ADMIN' || user.role === 'TOWN_ADMIN';
}

function getTabsForUser(canAdmin) {
  return buildGovTabs(canAdmin);
}

Page({
  data: {
    activeTab: 'brief',
    panoramaSubTab: '',
    canAdmin: false,
    tabs: [],
    user: {},
    watermarkStyle: '',
    pendingReviewCount: 0,
    pendingReviewBadge: '',
    adminPendingCount: 0,
  },

  onLoad(options) {
    hideHomeButton();
    this._pageVisible = true;
    this._briefReady = false;
    this._prefetchTimer = null;
    this._prefetchEpoch = 0;
    this._userScope = getUserScope();

    const cachedUser = getStoredUser() || {};
    const canAdmin = isAdminUser(cachedUser);
    const tabs = getTabsForUser(canAdmin);

    let initialTab = 'brief';
    if (options && options.tab) {
      const requested =
        options.tab === 'enterprise' ? (canAdmin ? 'dispatch' : 'panorama') : options.tab;
      if (TAB_TITLES[requested] && (requested !== 'dispatch' || canAdmin)) {
        initialTab = requested;
      }
    }

    this.setData({
      activeTab: initialTab,
      canAdmin,
      tabs,
      user: cachedUser,
      watermarkStyle: buildWatermarkStyle(cachedUser.username || ''),
    });

    if (initialTab !== 'brief') {
      this._syncPageBg(initialTab);
    }
  },

  onShow() {
    hideHomeButton();
    this._pageVisible = true;
    const stored = getStoredUser();
    const nextScope = getUserScope();
    let userChanged = false;

    if (this._userScope && nextScope && this._userScope !== nextScope) {
      userChanged = true;
      this._userScope = nextScope;
      this._cancelIdlePrefetch({ invalidate: true });
    } else if (nextScope && !this._userScope) {
      this._userScope = nextScope;
    }

    if (stored && stored.username) {
      const current = this.data.user || {};
      const nextCanAdmin = isAdminUser(stored);
      if (
        stored.username !== current.username ||
        stored.role !== current.role ||
        stored.town !== current.town ||
        nextCanAdmin !== this.data.canAdmin
      ) {
        userChanged = true;
        this._cancelIdlePrefetch({ invalidate: true });
        const updates = {
          user: stored,
          canAdmin: nextCanAdmin,
          tabs: getTabsForUser(nextCanAdmin),
          watermarkStyle: buildWatermarkStyle(stored.username),
        };
        if (!nextCanAdmin && this.data.activeTab === 'dispatch') {
          updates.activeTab = 'brief';
          this._syncPageBg('brief');
        }
        this.setData(updates);
      }
    }

    if (!userChanged && this.data.activeTab === 'brief' && this._briefReady) {
      this._scheduleIdlePrefetch();
    }
  },

  onHide() {
    this._pageVisible = false;
    this._cancelIdlePrefetch();
  },

  onUnload() {
    this._pageVisible = false;
    this._cancelIdlePrefetch({ invalidate: true });
  },

  onBriefReady() {
    this._briefReady = true;
    if (this._pageVisible && this.data.activeTab === 'brief') {
      this._scheduleIdlePrefetch();
    }
  },

  _cancelIdlePrefetch(opts) {
    if (this._prefetchTimer) {
      clearTimeout(this._prefetchTimer);
      this._prefetchTimer = null;
    }
    if (opts && opts.invalidate) {
      this._prefetchEpoch = (this._prefetchEpoch || 0) + 1;
    }
  },

  _scheduleIdlePrefetch() {
    if (!this._pageVisible || this.data.activeTab !== 'brief') return;
    const startScope = getUserScope();
    if (!startScope) return;

    this._cancelIdlePrefetch();
    const scheduledEpoch = this._prefetchEpoch || 0;
    this._prefetchTimer = setTimeout(() => {
      this._prefetchTimer = null;
      if (!this._pageVisible || this.data.activeTab !== 'brief') return;
      if ((this._prefetchEpoch || 0) !== scheduledEpoch) return;
      if (getUserScope() !== startScope) return;
      this._runIdlePrefetch(startScope, scheduledEpoch);
    }, IDLE_PREFETCH_DELAY_MS);
  },

  _runIdlePrefetch(startScope, startEpoch) {
    for (let i = 0; i < IDLE_PREFETCH_TARGETS.length; i += 1) {
      this._prefetchSingleTarget(IDLE_PREFETCH_TARGETS[i], startScope, startEpoch);
    }
  },

  _prefetchSingleTarget(target, startScope, startEpoch) {
    if (!target || !target.path || !target.cacheKey) return;
    const dedupKey = `${startScope}::${target.cacheKey}`;
    if (_prefetchInFlight[dedupKey]) return;

    const now = Date.now();
    if (_prefetchLastAt[dedupKey] && now - _prefetchLastAt[dedupKey] < IDLE_PREFETCH_THROTTLE_MS) {
      return;
    }

    const cached = getCache(target.cacheKey);
    if (
      cached &&
      cached.data &&
      cached.updatedAt &&
      now - cached.updatedAt < IDLE_PREFETCH_THROTTLE_MS
    ) {
      _prefetchLastAt[dedupKey] = cached.updatedAt;
      return;
    }

    const reqEtag = cached && cached.data && cached.etag ? cached.etag : '';
    const task = request({
      path: target.path,
      method: 'GET',
      etag: reqEtag,
      withMeta: true,
      skipAuthRedirect: true,
      timeout: 12000,
    })
      .then((resp) => {
        if ((this._prefetchEpoch || 0) !== startEpoch) return;
        if (getUserScope() !== startScope) return;
        if (!resp) return;

        if (resp.__notModified) {
          touchCache(target.cacheKey, resp.etag);
          _prefetchLastAt[dedupKey] = Date.now();
          return;
        }

        const payload = resp.data;
        if (payload && typeof payload === 'object') {
          const nextEtag = resp.etag || '';
          setCache(target.cacheKey, payload, nextEtag);
          if (typeof target.buildExtraCacheKey === 'function') {
            const extraKey = target.buildExtraCacheKey(payload);
            if (extraKey && extraKey !== target.cacheKey) {
              setCache(extraKey, payload, nextEtag);
            }
          }
          _prefetchLastAt[dedupKey] = Date.now();
        }
      })
      .catch(() => {
        // 后台闲时预取静默吞掉网络异常，绝不弹 Toast 干扰前台
      })
      .finally(() => {
        if (_prefetchInFlight[dedupKey] === task) {
          delete _prefetchInFlight[dedupKey];
        }
      });

    _prefetchInFlight[dedupKey] = task;
  },

  onUserLoaded(e) {
    const nextUser = e && e.detail && e.detail.user;
    if (!nextUser || typeof nextUser !== 'object') return;
    const merged = Object.assign({}, this.data.user || {}, nextUser);
    const nextCanAdmin = isAdminUser(merged);
    const updates = { user: merged };

    if (merged.username) {
      updates.watermarkStyle = buildWatermarkStyle(merged.username);
    }
    if (nextCanAdmin !== this.data.canAdmin || !this.data.tabs.length) {
      updates.canAdmin = nextCanAdmin;
      updates.tabs = getTabsForUser(nextCanAdmin);
      if (!nextCanAdmin && this.data.activeTab === 'dispatch') {
        updates.activeTab = 'brief';
        this._syncPageBg('brief');
      }
    }

    this.setData(updates);
    if (typeof updateStoredUser === 'function') {
      updateStoredUser(nextUser);
    }
    const nextScope = getUserScope();
    if (this._userScope && nextScope && this._userScope !== nextScope) {
      this._userScope = nextScope;
      this._cancelIdlePrefetch({ invalidate: true });
    } else if (nextScope) {
      this._userScope = nextScope;
    }
  },

  onDispatchBadge(e) {
    const detail = (e && e.detail) || {};
    const reviewCnt = Math.max(0, Number(detail.pendingReviewCount) || 0);
    const pendingCnt = Math.max(0, Number(detail.pending) || 0);
    const badgeText = reviewCnt > 99 ? '99+' : reviewCnt > 0 ? String(reviewCnt) : '';
    this.setData({
      pendingReviewCount: reviewCnt,
      pendingReviewBadge: badgeText,
      adminPendingCount: pendingCnt,
    });
  },

  onTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    this.switchTab(tab);
  },

  onChildSwitchTab(e) {
    const detail = (e && e.detail) || {};
    const rawTab = detail.tab;
    if (!rawTab) return;
    const mapped =
      rawTab === 'enterprise'
        ? this.data.canAdmin
          ? 'dispatch'
          : 'panorama'
        : rawTab;
    const subTab = detail.subTab || '';
    if (mapped === 'panorama' && subTab) {
      if (this.data.panoramaSubTab === subTab) {
        this.setData({ panoramaSubTab: '' }, () => {
          this.setData({ panoramaSubTab: subTab });
        });
      } else {
        this.setData({ panoramaSubTab: subTab });
      }
    }
    this.switchTab(mapped);
  },

  _syncPageBg(tab) {
    if (typeof wx.setBackgroundColor !== 'function') return;
    try {
      wx.setBackgroundColor({
        backgroundColorTop: tab === 'report' ? '#1E3A5F' : '#1E3A8A',
        backgroundColorBottom: tab === 'report' ? '#F0F4FF' : '#F8FAFC',
      });
    } catch (e) {
      // ignore
    }
  },

  switchTab(tab) {
    if (!tab || !TAB_TITLES[tab]) return;
    if (tab === 'dispatch' && !this.data.canAdmin) {
      tab = 'panorama';
    }
    if (tab === this.data.activeTab) return;

    this._cancelIdlePrefetch();
    haptic('light');
    this.setData({ activeTab: tab });
    this._syncPageBg(tab);
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onPullDownRefresh() {
    const tab = this.data.activeTab;
    const compMap = {
      brief: '#govBrief',
      panorama: '#govPanorama',
      report: '#govReport',
      dispatch: '#govDispatch',
    };
    const selector = compMap[tab];
    const comp = selector ? this.selectComponent(selector) : null;

    if (comp && typeof comp.refresh === 'function') {
      Promise.resolve(comp.refresh()).finally(() => {
        wx.stopPullDownRefresh();
      });
      return;
    }

    wx.stopPullDownRefresh();
  },
});
