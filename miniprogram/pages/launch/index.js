const config = require('../../config');
const {
  getToken,
  getStoredUser,
  saveSession,
  routeByUserRole,
  getWxLoginCode,
  request,
} = require('../../utils/request');

function redirectFromLaunch(url) {
  wx.redirectTo({
    url,
    fail() {
      wx.reLaunch({ url });
    },
  });
}

Page({
  data: {
    appName: config.PLATFORM_FULL_NAME || config.APP_NAME,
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
        redirectFromLaunch('/pages/login/index?silentChecked=1&wechat=0');
        return;
      }

      const wxCode = await getWxLoginCode();
      if (!wxCode) {
        redirectFromLaunch('/pages/login/index?silentChecked=1&wechat=1');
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

      redirectFromLaunch('/pages/login/index?silentChecked=1&wechat=1');
    } catch (e) {
      redirectFromLaunch('/pages/login/index?silentChecked=1');
    }
  },
});
