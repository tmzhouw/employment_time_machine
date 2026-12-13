const { getStoredUser, updateStoredUser, haptic, hideHomeButton } = require('../../../utils/request');
const { buildWatermarkStyle } = require('../../../utils/watermark');
const { buildGovTabs } = require('../../../utils/tab-icons');

const TAB_TITLES = {
  brief: '总体概况',
  panorama: '全景分析',
  report: '分析报告',
  dispatch: '直报调度',
};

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
    const stored = getStoredUser();
    if (stored && stored.username) {
      const current = this.data.user || {};
      const nextCanAdmin = isAdminUser(stored);
      if (
        stored.username !== current.username ||
        stored.role !== current.role ||
        nextCanAdmin !== this.data.canAdmin
      ) {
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
