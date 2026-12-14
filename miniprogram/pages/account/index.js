const { getToken, getStoredUser, routeToLogin } = require('../../utils/request');
const { getCache } = require('../../utils/cache');

const ENT_REPORT_CACHE_KEY = 'etm_mp_ent_report';

Page({
  data: {
    user: {},
    company: null,
  },

  onLoad() {
    this.syncAccountContext();
  },

  onShow() {
    this.syncAccountContext();
  },

  syncAccountContext() {
    const token = getToken();
    const user = getStoredUser();
    if (!token || !user || !user.role) {
      routeToLogin('silentChecked=1&skipSilent=1&tab=password');
      return;
    }

    let company = null;
    if (user.role === 'ENTERPRISE') {
      const cached = getCache(ENT_REPORT_CACHE_KEY);
      if (cached && cached.data && cached.data.company) {
        company = cached.data.company;
      }
    }

    this.setData({
      user,
      company,
    });
  },
});
