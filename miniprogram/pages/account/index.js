const { getToken, getStoredUser } = require('../../utils/request');
const { getCache } = require('../../utils/cache');
const { buildWatermarkStyle } = require('../../utils/watermark');

const ENT_REPORT_CACHE_KEY = 'etm_mp_ent_report';

Page({
  data: {
    user: {},
    company: null,
    watermarkStyle: '',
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
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }

    let company = null;
    let watermarkStyle = '';

    if (user.role === 'ENTERPRISE') {
      const cached = getCache(ENT_REPORT_CACHE_KEY);
      if (cached && cached.data && cached.data.company) {
        company = cached.data.company;
      }
    } else {
      watermarkStyle = buildWatermarkStyle(user.username || '政务监测');
    }

    this.setData({
      user,
      company,
      watermarkStyle,
    });
  },
});
