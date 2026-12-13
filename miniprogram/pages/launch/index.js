const config = require('../../config');
const {
  getToken,
  getStoredUser,
  saveSession,
  routeByUserRole,
  getWxLoginCode,
  request,
} = require('../../utils/request');

Page({
  data: {
    appName: config.APP_NAME,
    orgName: config.ORG_NAME,
    statusText: '正在安全核验身份…',
  },

  onLoad() {
    const token = getToken();
    const user = getStoredUser();
    if (token && user && user.role) {
      routeByUserRole(user);
      return;
    }
    this.trySilentWeChatLogin();
  },

  async trySilentWeChatLogin() {
    try {
      const meta = await request({
        path: '/api/mp/auth/login',
        method: 'GET',
        skipAuthRedirect: true,
        timeout: 8000,
      });

      const wechatConfigured = Boolean(meta && meta.wechatConfigured);
      if (!wechatConfigured) {
        wx.reLaunch({
          url: '/pages/login/index?silentChecked=1&wechat=0',
        });
        return;
      }

      const wxCode = await getWxLoginCode();
      if (!wxCode) {
        wx.reLaunch({
          url: '/pages/login/index?silentChecked=1&wechat=1',
        });
        return;
      }

      const res = await request({
        path: '/api/mp/auth/login',
        method: 'POST',
        data: {
          mode: 'wechat_silent',
          wxCode,
        },
        skipAuthRedirect: true,
        timeout: 10000,
      });

      if (res && res.authenticated && res.token && res.user) {
        const userWithBind = Object.assign({}, res.user, { wechatBound: true });
        saveSession(res.token, userWithBind);
        routeByUserRole(userWithBind);
        return;
      }

      wx.reLaunch({
        url: '/pages/login/index?silentChecked=1&wechat=1',
      });
    } catch (e) {
      wx.reLaunch({
        url: '/pages/login/index?silentChecked=1',
      });
    }
  },
});
